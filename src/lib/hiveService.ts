import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  DEFAULT_AGREEMENT_CONTENT,
  DEFAULT_AGREEMENT_ID,
  DEFAULT_AGREEMENT_TITLE,
  DEFAULT_AGREEMENT_VERSION,
} from './agreementText';
import { apiCaptureAgreementContext, apiValidateGymEntry, apiVerifyUserRole } from './api';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';
import {
  type AgreementAcceptanceRecord,
  type AgreementVersion,
  type AppSettings,
  type AttendanceRecord,
  type AuditLogRecord,
  type CheckInMethod,
  type ClientMembership,
  type ClientProfile,
  type EntryValidationOutcome,
  type ExpenseRecord,
  type FitnessProgress,
  type FollowUpRecord,
  type MedicalRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type PhysicalIdCard,
  type RoleInvite,
  SCHEMA_LIMITS,
  type StaffAttendanceRecord,
  type StaffMember,
  type StaffPermission,
  type TrainerAttendanceRecord,
  type TrainerProfile,
  type UserProfile,
  type UserRole,
  type WorkoutPlan,
  type WorkoutVideo,
} from '../types/hive';

export function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function todayDateKey(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function nowTimeIST(): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(new Date());
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  const dt = new Date(`${dateKey}T00:00:00`);
  dt.setDate(dt.getDate() + days);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function cleanStr(val: string | undefined | null, maxLen: number): string {
  if (!val) return '';
  return String(val).trim().slice(0, maxLen);
}

export function calculateBmi(weightKg: number, heightCm: number): number {
  if (!weightKg || !heightCm || heightCm <= 0) return 0;
  const hM = heightCm / 100;
  return Math.round((weightKg / (hM * hM)) * 10) / 10;
}

export function generateUniqueMemberCode(): string {
  const yr = new Date().getFullYear();
  const rand = Math.floor(1000 + Math.random() * 9000);
  const suffix = Date.now().toString().slice(-2);
  return `HF-${yr}-${rand}${suffix}`;
}

export function generateQrSecretToken(): string {
  const partA = Math.random().toString(36).slice(2, 10).toUpperCase();
  const partB = Date.now().toString(36).toUpperCase();
  return `HFQR_${partA}_${partB}`;
}

export function exportToCsv(filename: string, rows: Record<string, unknown>[]) {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escape(r[h])).join(',')),
  ].join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportJsonBackup(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function uploadMediaFile(folder: string, file: File): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storageRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file);
  return getDownloadURL(storageRef);
}

// --- User & Role Provisioning (Strict 4-Role RBAC: admin | staff | trainer | client) ---

const ROLE_DISPLAY_NAME: Record<UserRole, string> = {
  admin: 'Admin',
  staff: 'Reception Staff',
  trainer: 'Trainer',
  client: 'Member',
};

const ALL_ADMIN_PERMS: StaffPermission[] = [
  'clients',
  'memberships',
  'payments',
  'attendance',
  'id_cards',
  'follow_ups',
  'notifications',
  'manual_override',
];

export async function restoreVerifiedUserSession(uid: string): Promise<{
  profile: UserProfile | null;
  error?: string;
}> {
  try {
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      return { profile: null };
    }
    const existing = snap.data() as UserProfile & { role: string };
    if (existing.status === 'suspended') {
      return {
        profile: null,
        error: 'This account is suspended. Contact the HIGH FITNESS Administrator.',
      };
    }
    if (
      existing.role !== 'admin' &&
      existing.role !== 'staff' &&
      existing.role !== 'trainer' &&
      existing.role !== 'client'
    ) {
      return {
        profile: null,
        error: 'This account role is not permitted.',
      };
    }
    await apiVerifyUserRole(existing.role);
    return { profile: existing as UserProfile };
  } catch (err: unknown) {
    return {
      profile: null,
      error: err instanceof Error ? err.message : 'Unable to verify existing session role.',
    };
  }
}

export async function resolveOrProvisionUser(params: {
  uid: string;
  email: string;
  displayName: string;
  requestedPortalRole: UserRole;
}): Promise<{ profile: UserProfile; error?: string }> {
  const { uid, email, displayName, requestedPortalRole } = params;
  const normalizedEmail = email.trim().toLowerCase();

  try {
    try {
      await apiVerifyUserRole(requestedPortalRole);
    } catch (serverErr: unknown) {
      return {
        profile: {
          uid,
          email,
          displayName,
          role: requestedPortalRole,
          status: 'active',
          permissions: [],
        },
        error:
          serverErr instanceof Error
            ? serverErr.message
            : `Access denied for the ${ROLE_DISPLAY_NAME[requestedPortalRole]} login portal.`,
      };
    }

    const userRef = doc(db, 'users', uid);
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const existingProfile = existingSnap.data() as UserProfile & { role: string };
      if (existingProfile.status === 'suspended') {
        return {
          profile: existingProfile as UserProfile,
          error: 'This account is suspended. Contact the HIGH FITNESS Administrator.',
        };
      }
      if (
        existingProfile.role !== 'admin' &&
        existingProfile.role !== 'staff' &&
        existingProfile.role !== 'trainer' &&
        existingProfile.role !== 'client'
      ) {
        return {
          profile: existingProfile as UserProfile,
          error: 'This account does not have an active role.',
        };
      }
      if (existingProfile.role !== requestedPortalRole) {
        const actualLabel = ROLE_DISPLAY_NAME[existingProfile.role];
        const targetLabel = ROLE_DISPLAY_NAME[requestedPortalRole];
        return {
          profile: existingProfile as UserProfile,
          error: `${actualLabel} credentials cannot be used in the ${targetLabel} login portal. Use ${actualLabel} Login instead.`,
        };
      }
      return { profile: existingProfile as UserProfile };
    }

    if (normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      if (requestedPortalRole !== 'admin') {
        return {
          profile: {
            uid,
            email,
            displayName,
            role: 'admin',
            status: 'active',
            permissions: [],
          },
          error: `Admin credentials cannot be used in the ${ROLE_DISPLAY_NAME[requestedPortalRole]} login portal. Use Admin Login instead.`,
        };
      }

      const adminRef = doc(db, 'admins', uid);
      const batch = writeBatch(db);
      batch.set(adminRef, {
        uid,
        email: cleanStr(email, SCHEMA_LIMITS.EMAIL_MAX),
        createdAt: serverTimestamp(),
      });
      const adminUser: UserProfile = {
        uid,
        email: cleanStr(email, SCHEMA_LIMITS.EMAIL_MAX),
        displayName: cleanStr(displayName || 'HIGH FITNESS Admin', SCHEMA_LIMITS.NAME_MAX),
        role: 'admin',
        status: 'active',
        permissions: ALL_ADMIN_PERMS,
      };
      batch.set(userRef, {
        ...adminUser,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return { profile: adminUser };
    }

    if (requestedPortalRole === 'admin') {
      const adminGrantSnap = await getDoc(doc(db, 'admins', uid));
      if (!adminGrantSnap.exists()) {
        return {
          profile: {
            uid,
            email,
            displayName,
            role: 'admin',
            status: 'active',
            permissions: [],
          },
          error: `Unauthorized: Admin Login is restricted to ${BOOTSTRAPPED_ADMIN_EMAIL} and authorized administrators.`,
        };
      }
      const grantedAdmin: UserProfile = {
        uid,
        email: cleanStr(email, SCHEMA_LIMITS.EMAIL_MAX),
        displayName: cleanStr(displayName || 'HIGH FITNESS Admin', SCHEMA_LIMITS.NAME_MAX),
        role: 'admin',
        status: 'active',
        permissions: ALL_ADMIN_PERMS,
      };
      await setDoc(userRef, {
        ...grantedAdmin,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { profile: grantedAdmin };
    }

    if (requestedPortalRole === 'staff' || requestedPortalRole === 'trainer') {
      const invitesQ = query(
        collection(db, 'role_invites'),
        where('email', '==', normalizedEmail),
        limit(10),
      );
      const inviteSnap = await getDocs(invitesQ);
      const pendingInvite = inviteSnap.docs
        .map((d) => d.data() as RoleInvite)
        .find((inv) => inv.status === 'pending' && inv.role === requestedPortalRole);

      if (!pendingInvite) {
        return {
          profile: {
            uid,
            email,
            displayName,
            role: requestedPortalRole,
            status: 'active',
            permissions: [],
          },
          error: `No active ${ROLE_DISPLAY_NAME[requestedPortalRole]} invitation found for ${email}. Ask the Admin to invite you first.`,
        };
      }

      const newUser: UserProfile = {
        uid,
        email: cleanStr(email, SCHEMA_LIMITS.EMAIL_MAX),
        displayName: cleanStr(displayName || pendingInvite.fullName, SCHEMA_LIMITS.NAME_MAX),
        role: requestedPortalRole,
        status: 'active',
        permissions: pendingInvite.permissions,
        inviteId: pendingInvite.inviteId,
      };

      const batch = writeBatch(db);
      batch.set(userRef, {
        ...newUser,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'role_invites', pendingInvite.inviteId), {
        status: 'claimed',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      if (requestedPortalRole === 'staff') {
        const staffSnap = await getDocs(
          query(collection(db, 'staff'), where('email', '==', normalizedEmail), limit(5)),
        );
        for (const sDoc of staffSnap.docs) {
          await updateDoc(doc(db, 'staff', sDoc.id), {
            userId: uid,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        const trnSnap = await getDocs(
          query(collection(db, 'trainers'), where('email', '==', normalizedEmail), limit(5)),
        );
        for (const tDoc of trnSnap.docs) {
          await updateDoc(doc(db, 'trainers', tDoc.id), {
            userId: uid,
            updatedAt: serverTimestamp(),
          });
        }
      }

      return { profile: newUser };
    }

    // Member (client) portal — reject emails invited as staff or trainer
    const clientInviteCheck = await getDocs(
      query(collection(db, 'role_invites'), where('email', '==', normalizedEmail), limit(5)),
    );
    const matchingTeamInvite = clientInviteCheck.docs
      .map((d) => d.data() as RoleInvite)
      .find((inv) => inv.status === 'pending' || inv.status === 'claimed');

    if (matchingTeamInvite) {
      const actualRoleLabel = ROLE_DISPLAY_NAME[matchingTeamInvite.role];
      return {
        profile: {
          uid,
          email,
          displayName,
          role: matchingTeamInvite.role,
          status: 'active',
          permissions: [],
        },
        error: `${actualRoleLabel} credentials cannot be used in the Member login portal. Use ${actualRoleLabel} Login instead.`,
      };
    }

    const clientUser: UserProfile = {
      uid,
      email: cleanStr(email, SCHEMA_LIMITS.EMAIL_MAX),
      displayName: cleanStr(displayName || email.split('@')[0], SCHEMA_LIMITS.NAME_MAX),
      role: 'client',
      status: 'active',
      permissions: [],
    };
    await setDoc(userRef, {
      ...clientUser,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return { profile: clientUser };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

// --- App Settings & Branding ---

const BRAND_CACHE_KEY = 'high_fitness_brand_cache_v2';

export interface BrandConfig {
  gymName: string;
  logoUrl?: string;
}

export function readCachedBranding(): BrandConfig {
  try {
    const raw = window.localStorage.getItem(BRAND_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BrandConfig>;
      return {
        gymName: parsed.gymName && parsed.gymName.trim() ? parsed.gymName : 'HIGH FITNESS',
        logoUrl: parsed.logoUrl && parsed.logoUrl.trim() ? parsed.logoUrl : undefined,
      };
    }
  } catch {
    // Ignore localStorage errors
  }
  return { gymName: 'HIGH FITNESS' };
}

export function writeCachedBranding(gymName: string, logoUrl?: string): void {
  try {
    window.localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({
        gymName: gymName || 'HIGH FITNESS',
        logoUrl: logoUrl && logoUrl.trim() ? logoUrl.trim() : undefined,
      }),
    );
  } catch {
    // Ignore localStorage errors
  }
}

export async function fetchPublicBranding(): Promise<BrandConfig> {
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'global'));
    if (snap.exists()) {
      const data = snap.data() as AppSettings;
      const normalizedGym =
        data.gymName && data.gymName.trim() && data.gymName !== 'HIVE FITNESS'
          ? data.gymName
          : 'HIGH FITNESS';
      writeCachedBranding(normalizedGym, data.logoUrl);
      return {
        gymName: normalizedGym,
        logoUrl: data.logoUrl && data.logoUrl.trim() ? data.logoUrl : undefined,
      };
    }
  } catch {
    // Fall back silently before auth
  }
  return readCachedBranding();
}

export async function fetchAppSettings(): Promise<AppSettings> {
  const path = 'app_settings/global';
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'global'));
    if (snap.exists()) {
      const data = snap.data() as AppSettings;
      const normalizedGym =
        data.gymName && data.gymName.trim() && data.gymName !== 'HIVE FITNESS'
          ? data.gymName
          : 'HIGH FITNESS';
      const normalized: AppSettings = {
        ...data,
        gymName: normalizedGym,
        otpExpiryMinutes: Number(data.otpExpiryMinutes) || 5,
        otpMaxAttempts: Number(data.otpMaxAttempts) || 3,
        activeAgreementVersion: data.activeAgreementVersion || DEFAULT_AGREEMENT_VERSION,
      };
      writeCachedBranding(normalized.gymName, normalized.logoUrl);
      return normalized;
    }
    return {
      settingId: 'global',
      gymName: 'HIGH FITNESS',
      logoUrl: '',
      hiveAppDiscountPercent: 10,
      currencyCode: 'INR',
      expiryReminderDays: 7,
      otpExpiryMinutes: 5,
      otpMaxAttempts: 3,
      activeAgreementVersion: DEFAULT_AGREEMENT_VERSION,
      allowClientSelfRegistration: true,
      updatedBy: 'system',
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveAppSettings(settings: Omit<AppSettings, 'updatedAt'>): Promise<void> {
  const path = 'app_settings/global';
  try {
    const gymName = cleanStr(settings.gymName, 100) || 'HIGH FITNESS';
    const logoUrl = cleanStr(settings.logoUrl, SCHEMA_LIMITS.URL_MAX);
    await setDoc(doc(db, 'app_settings', 'global'), {
      settingId: 'global',
      gymName,
      logoUrl,
      hiveAppDiscountPercent: Math.min(50, Math.max(0, Number(settings.hiveAppDiscountPercent) || 10)),
      currencyCode: cleanStr(settings.currencyCode, 8) || 'INR',
      expiryReminderDays: Math.min(90, Math.max(1, Number(settings.expiryReminderDays) || 7)),
      otpExpiryMinutes: Math.min(30, Math.max(1, Number(settings.otpExpiryMinutes) || 5)),
      otpMaxAttempts: Math.min(10, Math.max(1, Number(settings.otpMaxAttempts) || 3)),
      activeAgreementVersion: cleanStr(settings.activeAgreementVersion, 40) || DEFAULT_AGREEMENT_VERSION,
      allowClientSelfRegistration: Boolean(settings.allowClientSelfRegistration),
      updatedBy: settings.updatedBy,
      updatedAt: serverTimestamp(),
    });
    writeCachedBranding(gymName, logoUrl);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Seed Default 3 Plans & Master Agreement Version ---

export async function ensureDefaultPlansAndAgreement(adminUid: string): Promise<void> {
  try {
    const existingPlansSnap = await getDocs(query(collection(db, 'membership_plans'), limit(20)));
    const existingTypes = new Set(
      existingPlansSnap.docs.map((d) => (d.data() as MembershipPlan).durationType),
    );

    const defaults: Omit<MembershipPlan, 'createdAt' | 'updatedAt'>[] = [
      {
        planId: 'plan_monthly',
        name: 'Monthly Membership',
        durationType: 'monthly',
        durationDays: 30,
        price: 2500,
        description: 'Full access to gym floor, strength equipment, cardio zone & locker facilities for 1 month.',
        hiveAppDiscountEligible: true,
        isActive: true,
      },
      {
        planId: 'plan_quarterly',
        name: 'Quarterly Membership (3 Months)',
        durationType: 'three_month',
        durationDays: 90,
        price: 6500,
        description: '3-month training pass with baseline fitness assessment, QR & ID card entry access.',
        hiveAppDiscountEligible: true,
        isActive: true,
      },
      {
        planId: 'plan_half_yearly',
        name: 'Half-Yearly Membership (6 Months)',
        durationType: 'six_month',
        durationDays: 180,
        price: 11500,
        description: '6-month transformation membership with medical freeze eligibility and priority coaching.',
        hiveAppDiscountEligible: true,
        isActive: true,
      },
    ];

    for (const plan of defaults) {
      if (!existingTypes.has(plan.durationType)) {
        await setDoc(doc(db, 'membership_plans', plan.planId), {
          ...plan,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    const agrRef = doc(db, 'agreement_versions', DEFAULT_AGREEMENT_ID);
    const agrSnap = await getDoc(agrRef);
    if (!agrSnap.exists()) {
      await setDoc(agrRef, {
        agreementId: DEFAULT_AGREEMENT_ID,
        version: DEFAULT_AGREEMENT_VERSION,
        title: DEFAULT_AGREEMENT_TITLE,
        content: DEFAULT_AGREEMENT_CONTENT,
        requiresReacceptance: false,
        isActive: true,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Default plan/agreement check skipped or deferred:', err);
  }
}

// --- Audit Logs ---

export async function writeAuditLog(params: {
  action: string;
  actorId: string;
  actorRole: string;
  targetId: string;
  targetName: string;
  method?: string;
  outcome: string;
  reason?: string;
}): Promise<void> {
  const logId = makeId('log');
  try {
    await setDoc(doc(db, 'audit_logs', logId), {
      logId,
      action: cleanStr(params.action, 80),
      actorId: params.actorId,
      actorRole: cleanStr(params.actorRole, 40),
      targetId: cleanStr(params.targetId, 128),
      targetName: cleanStr(params.targetName, SCHEMA_LIMITS.NAME_MAX),
      method: cleanStr(params.method, 40),
      outcome: cleanStr(params.outcome, 80),
      reason: cleanStr(params.reason, 300),
      dateKey: todayDateKey(),
      timeIST: nowTimeIST(),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.error('Audit log write failed:', err);
  }
}

export async function fetchAuditLogs(): Promise<AuditLogRecord[]> {
  const path = 'audit_logs';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => d.data() as AuditLogRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// --- Clients & Medical Records ---

export async function fetchClients(params: {
  role: UserRole;
  uid: string;
  email: string;
}): Promise<ClientProfile[]> {
  const path = 'clients';
  try {
    const q =
      params.role === 'admin' || params.role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(300))
        : params.role === 'trainer'
          ? query(collection(db, path), where('assignedTrainerEmail', '==', params.email.toLowerCase()), limit(100))
          : query(collection(db, path), where('userId', '==', params.uid), limit(10));
    const snap = await getDocs(q);
    let list = snap.docs.map((d) => {
      const raw = d.data() as ClientProfile;
      return {
        ...raw,
        memberCode: raw.memberCode || '',
        qrActive: Boolean(raw.qrActive),
        mobileVerificationActive: Boolean(raw.mobileVerificationActive),
        agreementAccepted: Boolean(raw.agreementAccepted),
        entryAccessActive: Boolean(raw.entryAccessActive),
      };
    });

    if (params.role === 'client' && list.length === 0) {
      const directSnap = await getDoc(doc(db, path, params.uid)).catch(() => null);
      if (directSnap?.exists()) {
        const raw = directSnap.data() as ClientProfile;
        list = [
          {
            ...raw,
            memberCode: raw.memberCode || '',
            qrActive: Boolean(raw.qrActive),
            mobileVerificationActive: Boolean(raw.mobileVerificationActive),
            agreementAccepted: Boolean(raw.agreementAccepted),
            entryAccessActive: Boolean(raw.entryAccessActive),
          },
        ];
      }
    }

    return list;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveClientAndMedical(params: {
  client: Omit<ClientProfile, 'createdAt' | 'updatedAt'>;
  medical: Omit<MedicalRecord, 'createdAt' | 'updatedAt'>;
  isNew: boolean;
  actorRole?: UserRole;
}): Promise<void> {
  const { client, medical, isNew, actorRole } = params;
  const clientPath = `clients/${client.clientId}`;
  const medicalPath = `medical_records/${medical.clientId}`;

  const clientPayload: Record<string, unknown> = {
    clientId: client.clientId,
    memberCode: cleanStr(client.memberCode, 64),
    userId: cleanStr(client.userId, 128),
    fullName: cleanStr(client.fullName, SCHEMA_LIMITS.NAME_MAX),
    dateOfBirth: cleanStr(client.dateOfBirth, 20),
    gender: client.gender,
    mobile: cleanStr(client.mobile, SCHEMA_LIMITS.PHONE_MAX),
    email: cleanStr(client.email.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX),
    address: cleanStr(client.address, SCHEMA_LIMITS.ADDRESS_MAX),
    emergencyContactName: cleanStr(client.emergencyContactName, SCHEMA_LIMITS.NAME_MAX),
    emergencyContactPhone: cleanStr(client.emergencyContactPhone, SCHEMA_LIMITS.PHONE_MAX),
    isMinor: Boolean(client.isMinor),
    guardianName: cleanStr(client.guardianName, SCHEMA_LIMITS.NAME_MAX),
    guardianPhone: cleanStr(client.guardianPhone, SCHEMA_LIMITS.PHONE_MAX),
    guardianRelation: cleanStr(client.guardianRelation, 60),
    photoUrl: cleanStr(client.photoUrl, SCHEMA_LIMITS.URL_MAX),
    heightCm: Math.min(300, Math.max(30, Number(client.heightCm) || 170)),
    weightKg: Math.min(400, Math.max(10, Number(client.weightKg) || 70)),
    fitnessGoal: cleanStr(client.fitnessGoal, 200),
    healthDeclarationSummary: cleanStr(client.healthDeclarationSummary, 600),
    assignedTrainerId: cleanStr(client.assignedTrainerId, 128),
    assignedTrainerEmail: cleanStr(client.assignedTrainerEmail?.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX),
    assignedTrainerName: cleanStr(client.assignedTrainerName, SCHEMA_LIMITS.NAME_MAX),
    qrCodeToken: cleanStr(client.qrCodeToken, 256),
    qrActive: Boolean(client.qrActive),
    mobileVerificationActive: Boolean(client.mobileVerificationActive),
    agreementAccepted: Boolean(client.agreementAccepted),
    acceptedAgreementId: cleanStr(client.acceptedAgreementId, 128),
    acceptedAgreementVersion: cleanStr(client.acceptedAgreementVersion, 40),
    agreementAcceptedAt: cleanStr(client.agreementAcceptedAt, 64),
    entryAccessActive: Boolean(client.entryAccessActive),
    currentPlanName: cleanStr(client.currentPlanName, 120),
    membershipStartDate: cleanStr(client.membershipStartDate, 30),
    membershipExpiryDate: cleanStr(client.membershipExpiryDate, 30),
    paymentStatus: client.paymentStatus || 'unpaid',
    membershipStatus: client.membershipStatus,
    updatedAt: serverTimestamp(),
  };

  const medicalPayload: Record<string, unknown> = {
    clientId: medical.clientId,
    userId: cleanStr(medical.userId, 128),
    assignedTrainerEmail: cleanStr(client.assignedTrainerEmail?.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX),
    medicalHistory: cleanStr(medical.medicalHistory, SCHEMA_LIMITS.MEDICAL_HISTORY_MAX),
    cardiovascularConditions: cleanStr(medical.cardiovascularConditions, 400),
    bloodPressure: cleanStr(medical.bloodPressure, 60),
    diabetes: cleanStr(medical.diabetes, 120),
    asthma: cleanStr(medical.asthma, 120),
    thyroidConditions: cleanStr(medical.thyroidConditions, 120),
    pcos: cleanStr(medical.pcos, 120),
    previousInjuries: cleanStr(medical.previousInjuries, 500),
    allergies: cleanStr(medical.allergies, 400),
    updatedBy: medical.updatedBy,
    updatedAt: serverTimestamp(),
  };

  const clientExists = !isNew;

  try {
    if (!clientExists) {
      await setDoc(doc(db, 'clients', client.clientId), {
        ...clientPayload,
        createdAt: serverTimestamp(),
      });
    } else {
      const updatePayload: Record<string, unknown> = { ...clientPayload };
      if (actorRole === 'client') {
        delete updatePayload.assignedTrainerId;
        delete updatePayload.assignedTrainerEmail;
        delete updatePayload.assignedTrainerName;
      }
      await updateDoc(doc(db, 'clients', client.clientId), updatePayload);
    }
  } catch (err) {
    handleFirestoreError(err, clientExists ? OperationType.UPDATE : OperationType.CREATE, clientPath);
  }

  let medExists = false;
  let existingMedData: MedicalRecord | undefined;
  if (!isNew) {
    const existingMedSnap = await getDoc(doc(db, 'medical_records', medical.clientId)).catch(() => null);
    medExists = Boolean(existingMedSnap?.exists());
    existingMedData = existingMedSnap?.data() as MedicalRecord | undefined;
  }

  if (!(medExists && actorRole === 'staff')) {
    try {
      if (!medExists) {
        await setDoc(doc(db, 'medical_records', medical.clientId), {
          ...medicalPayload,
          createdAt: serverTimestamp(),
        });
      } else {
        const medUpdatePayload: Record<string, unknown> = { ...medicalPayload };
        if (actorRole === 'client') {
          medUpdatePayload.assignedTrainerEmail = cleanStr(
            existingMedData?.assignedTrainerEmail,
            SCHEMA_LIMITS.EMAIL_MAX,
          );
        }
        await updateDoc(doc(db, 'medical_records', medical.clientId), medUpdatePayload);
      }
    } catch (err) {
      handleFirestoreError(err, medExists ? OperationType.UPDATE : OperationType.CREATE, medicalPath);
    }
  }

  if (!clientExists && client.userId) {
    try {
      const notifId = makeId('ntf');
      await setDoc(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUserId: client.userId,
        targetRole: 'client',
        category: 'registration',
        title: 'Welcome to HIGH FITNESS',
        message:
          'Your profile has been created. Complete payment and accept the HIGH FITNESS Membership Agreement to activate entry verification.',
        isRead: false,
        createdBy: medical.updatedBy,
        createdAt: serverTimestamp(),
      });
    } catch (notifErr) {
      console.warn('Welcome notification skipped:', notifErr);
    }
  }
}

export async function updateClientFields(
  clientId: string,
  fields: Partial<ClientProfile>,
): Promise<void> {
  const path = `clients/${clientId}`;
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchMedicalRecord(clientId: string): Promise<MedicalRecord | null> {
  const path = `medical_records/${clientId}`;
  try {
    const snap = await getDoc(doc(db, 'medical_records', clientId));
    return snap.exists() ? (snap.data() as MedicalRecord) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function updateMedicalRecord(
  clientId: string,
  data: Partial<MedicalRecord> & { updatedBy: string },
): Promise<void> {
  const path = `medical_records/${clientId}`;
  try {
    await updateDoc(doc(db, 'medical_records', clientId), {
      medicalHistory: cleanStr(data.medicalHistory, SCHEMA_LIMITS.MEDICAL_HISTORY_MAX),
      cardiovascularConditions: cleanStr(data.cardiovascularConditions, 400),
      bloodPressure: cleanStr(data.bloodPressure, 60),
      diabetes: cleanStr(data.diabetes, 120),
      asthma: cleanStr(data.asthma, 120),
      thyroidConditions: cleanStr(data.thyroidConditions, 120),
      pcos: cleanStr(data.pcos, 120),
      previousInjuries: cleanStr(data.previousInjuries, 500),
      allergies: cleanStr(data.allergies, 400),
      updatedBy: data.updatedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Staff & Trainers ---

export async function fetchStaffList(role: UserRole, email: string): Promise<StaffMember[]> {
  const path = 'staff';
  try {
    const q =
      role === 'admin'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
        : query(collection(db, path), where('email', '==', email.toLowerCase()), limit(5));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffMember);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchTrainersList(): Promise<TrainerProfile[]> {
  const path = 'trainers';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(100)));
    return snap.docs.map((d) => d.data() as TrainerProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchRoleInvites(): Promise<RoleInvite[]> {
  const path = 'role_invites';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(100)));
    return snap.docs.map((d) => d.data() as RoleInvite);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createStaffWithInvite(params: {
  fullName: string;
  email: string;
  mobile: string;
  designation: string;
  permissions: StaffPermission[];
  createdBy: string;
}): Promise<void> {
  const staffId = makeId('stf');
  const inviteId = makeId('inv');
  const normalizedEmail = cleanStr(params.email.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'staff', staffId), {
      staffId,
      fullName: cleanStr(params.fullName, SCHEMA_LIMITS.NAME_MAX),
      email: normalizedEmail,
      mobile: cleanStr(params.mobile, SCHEMA_LIMITS.PHONE_MAX),
      designation: cleanStr(params.designation, 80),
      permissions: params.permissions,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'role_invites', inviteId), {
      inviteId,
      email: normalizedEmail,
      fullName: cleanStr(params.fullName, SCHEMA_LIMITS.NAME_MAX),
      role: 'staff',
      permissions: params.permissions,
      status: 'pending',
      createdBy: params.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staff/${staffId}`);
  }
}

export async function updateStaffPermissions(
  staffId: string,
  userId: string | undefined,
  permissions: StaffPermission[],
  status: 'active' | 'inactive',
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'staff', staffId), {
      permissions,
      status,
      updatedAt: serverTimestamp(),
    });
    if (userId) {
      batch.update(doc(db, 'users', userId), {
        permissions,
        status: status === 'active' ? 'active' : 'suspended',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff/${staffId}`);
  }
}

export async function removeStaffRecord(staffId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'staff', staffId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `staff/${staffId}`);
  }
}

export async function createTrainerProfile(params: {
  fullName: string;
  email: string;
  mobile: string;
  specialization: string;
  scheduleSummary: string;
  workingHoursTarget: number;
  createdBy?: string;
}): Promise<void> {
  const trainerId = makeId('trn');
  const inviteId = makeId('inv');
  const normalizedEmail = cleanStr(params.email.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX);
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'trainers', trainerId), {
      trainerId,
      fullName: cleanStr(params.fullName, SCHEMA_LIMITS.NAME_MAX),
      email: normalizedEmail,
      mobile: cleanStr(params.mobile, SCHEMA_LIMITS.PHONE_MAX),
      specialization: cleanStr(params.specialization, 160),
      scheduleSummary: cleanStr(params.scheduleSummary, 240),
      workingHoursTarget: Math.min(100, Math.max(0, Number(params.workingHoursTarget) || 40)),
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (params.createdBy) {
      batch.set(doc(db, 'role_invites', inviteId), {
        inviteId,
        email: normalizedEmail,
        fullName: cleanStr(params.fullName, SCHEMA_LIMITS.NAME_MAX),
        role: 'trainer',
        permissions: [],
        status: 'pending',
        createdBy: params.createdBy,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trainers/${trainerId}`);
  }
}

// --- Membership Plans (Strictly 3 Plans: Monthly, Quarterly 3M, Half-Yearly 6M) ---

export async function fetchMembershipPlans(includeInactive: boolean): Promise<MembershipPlan[]> {
  const path = 'membership_plans';
  try {
    const q = includeInactive
      ? query(collection(db, path), orderBy('price', 'asc'), limit(50))
      : query(collection(db, path), where('isActive', '==', true), limit(50));
    const snap = await getDocs(q);
    const items = snap.docs
      .map((d) => d.data() as MembershipPlan)
      .filter(
        (p) =>
          p.durationType === 'monthly' ||
          p.durationType === 'three_month' ||
          p.durationType === 'six_month',
      );
    if (items.length === 0 && !includeInactive) {
      return [
        {
          planId: 'plan_monthly',
          name: 'Monthly Membership',
          durationType: 'monthly',
          durationDays: 30,
          price: 2500,
          description: 'Full access to gym floor, strength equipment, cardio zone & locker facilities for 1 month.',
          hiveAppDiscountEligible: true,
          isActive: true,
        },
        {
          planId: 'plan_quarterly',
          name: 'Quarterly Membership (3 Months)',
          durationType: 'three_month',
          durationDays: 90,
          price: 6500,
          description: '3-month training pass with baseline fitness assessment, QR & ID card entry access.',
          hiveAppDiscountEligible: true,
          isActive: true,
        },
        {
          planId: 'plan_half_yearly',
          name: 'Half-Yearly Membership (6 Months)',
          durationType: 'six_month',
          durationDays: 180,
          price: 11500,
          description: '6-month transformation membership with medical freeze eligibility and priority coaching.',
          hiveAppDiscountEligible: true,
          isActive: true,
        },
      ];
    }
    return items.sort((a, b) => a.durationDays - b.durationDays);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveMembershipPlan(
  plan: Omit<MembershipPlan, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `membership_plans/${plan.planId}`;
  try {
    const payload = {
      planId: plan.planId,
      name: cleanStr(plan.name, 100),
      durationType: plan.durationType,
      durationDays: Math.min(365, Math.max(1, Number(plan.durationDays) || 30)),
      price: Math.min(1000000, Math.max(0, Number(plan.price) || 0)),
      description: cleanStr(plan.description, 300),
      hiveAppDiscountEligible: Boolean(plan.hiveAppDiscountEligible),
      isActive: Boolean(plan.isActive),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'membership_plans', plan.planId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'membership_plans', plan.planId), payload);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function fetchMemberships(role: UserRole, uid: string): Promise<ClientMembership[]> {
  const path = 'memberships';
  try {
    const q =
      role === 'admin' || role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(250))
        : query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ClientMembership);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function updateMembershipStatus(
  membershipId: string,
  clientId: string,
  status: ClientMembership['status'],
  freezeReason?: string,
  isAdminOrStaffClientUpdate = true,
  actorUid?: string,
  actorRole = 'admin',
  clientName = '',
): Promise<void> {
  const path = `memberships/${membershipId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'memberships', membershipId), {
      status,
      freezeReason: cleanStr(freezeReason, 200),
      updatedAt: serverTimestamp(),
    });
    if (isAdminOrStaffClientUpdate) {
      const pauseAccess = status === 'suspended' || status === 'cancelled' || status === 'frozen' || status === 'expired';
      batch.update(doc(db, 'clients', clientId), {
        membershipStatus: status,
        ...(pauseAccess ? { entryAccessActive: false } : {}),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();

    if (actorUid) {
      await writeAuditLog({
        action: 'MEMBERSHIP_STATUS_UPDATED',
        actorId: actorUid,
        actorRole,
        targetId: clientId,
        targetName: clientName || clientId,
        outcome: status.toUpperCase(),
        reason: freezeReason || `Membership set to ${status}`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Payments & Atomic Membership Creation ---

export async function fetchPayments(role: UserRole, uid: string): Promise<PaymentRecord[]> {
  const path = 'payments';
  try {
    const q =
      role === 'admin' || role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(250))
        : query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PaymentRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function recordMembershipAndPayment(params: {
  membership: Omit<ClientMembership, 'createdAt' | 'updatedAt'>;
  payment: Omit<PaymentRecord, 'paymentId' | 'membershipId' | 'createdAt' | 'updatedAt'>;
  clientAgreementAccepted: boolean;
  updateClientMembershipStatus: boolean;
  sendNotification: boolean;
}): Promise<{ paymentId: string; membershipId: string }> {
  const { membership, payment, clientAgreementAccepted, updateClientMembershipStatus, sendNotification } = params;
  const paymentId = `pay_${membership.membershipId}`;
  const path = `payments/${paymentId}`;

  try {
    const batch = writeBatch(db);
    const paymentCompleted = payment.status === 'completed';

    batch.set(doc(db, 'memberships', membership.membershipId), {
      ...membership,
      memberCode: cleanStr(membership.memberCode, 64),
      status: paymentCompleted && clientAgreementAccepted ? 'active' : membership.status,
      freezeReason: cleanStr(membership.freezeReason, 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'payments', paymentId), {
      ...payment,
      paymentId,
      membershipId: membership.membershipId,
      memberCode: cleanStr(payment.memberCode, 64),
      transactionRef: cleanStr(payment.transactionRef, 128),
      razorpayOrderId: cleanStr(payment.razorpayOrderId, 128),
      razorpayPaymentId: cleanStr(payment.razorpayPaymentId, 128),
      notes: cleanStr(payment.notes, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (updateClientMembershipStatus) {
      batch.update(doc(db, 'clients', membership.clientId), {
        currentPlanName: cleanStr(membership.planName, 120),
        membershipStartDate: membership.startDate,
        membershipExpiryDate: membership.endDate,
        paymentStatus: paymentCompleted ? 'completed' : 'pending',
        membershipStatus: paymentCompleted && clientAgreementAccepted ? 'active' : 'pending',
        entryAccessActive: paymentCompleted && clientAgreementAccepted,
        qrActive: paymentCompleted && clientAgreementAccepted,
        mobileVerificationActive: paymentCompleted && clientAgreementAccepted,
        updatedAt: serverTimestamp(),
      });
    }

    if (sendNotification && membership.userId) {
      const notifId = makeId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUserId: membership.userId,
        targetRole: 'client',
        category: paymentCompleted ? 'payment_success' : 'payment_pending',
        title: paymentCompleted
          ? `Payment Confirmed (${payment.receiptNumber})`
          : `Pending Balance Notice (${payment.receiptNumber})`,
        message: `${membership.planName} (${membership.startDate} to ${membership.endDate}). Paid: ${payment.paidAmount}. Balance: ${payment.balanceAfter}.`,
        isRead: false,
        createdBy: payment.recordedBy,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return { paymentId, membershipId: membership.membershipId };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updatePaymentRecord(params: {
  payment: PaymentRecord;
  additionalPaid: number;
  transactionRef: string;
  notes: string;
  actorUid: string;
  actorRole: string;
  clientAgreementAccepted: boolean;
}): Promise<void> {
  const { payment, additionalPaid, transactionRef, notes, actorUid, actorRole, clientAgreementAccepted } = params;
  const newPaid = Math.min(payment.finalAmount, Math.round((payment.paidAmount + additionalPaid) * 100) / 100);
  const newBalance = Math.max(0, Math.round((payment.finalAmount - newPaid) * 100) / 100);
  const nextStatus: PaymentRecord['status'] = newBalance <= 0 ? 'completed' : 'pending';

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'payments', payment.paymentId), {
      paidAmount: newPaid,
      balanceAfter: newBalance,
      status: nextStatus,
      transactionRef: cleanStr(transactionRef || payment.transactionRef, 128),
      notes: cleanStr(notes || payment.notes, 300),
      updatedAt: serverTimestamp(),
    });

    if (payment.membershipId) {
      batch.update(doc(db, 'memberships', payment.membershipId), {
        paidAmount: newPaid,
        balanceDue: newBalance,
        status: nextStatus === 'completed' && clientAgreementAccepted ? 'active' : 'pending',
        updatedAt: serverTimestamp(),
      });
    }

    batch.update(doc(db, 'clients', payment.clientId), {
      paymentStatus: nextStatus === 'completed' ? 'completed' : 'pending',
      membershipStatus: nextStatus === 'completed' && clientAgreementAccepted ? 'active' : 'pending',
      entryAccessActive: nextStatus === 'completed' && clientAgreementAccepted,
      qrActive: nextStatus === 'completed' && clientAgreementAccepted,
      mobileVerificationActive: nextStatus === 'completed' && clientAgreementAccepted,
      updatedAt: serverTimestamp(),
    });

    if (payment.userId) {
      const notifId = makeId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUserId: payment.userId,
        targetRole: 'client',
        category: nextStatus === 'completed' ? 'payment_success' : 'payment_pending',
        title: `Payment Updated (${payment.receiptNumber})`,
        message: `Updated Paid: ${newPaid}. Remaining Balance: ${newBalance}. Status: ${nextStatus.toUpperCase()}.`,
        isRead: false,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await writeAuditLog({
      action: 'PAYMENT_UPDATED',
      actorId: actorUid,
      actorRole,
      targetId: payment.clientId,
      targetName: payment.clientName,
      method: payment.paymentMethod,
      outcome: nextStatus.toUpperCase(),
      reason: `Paid +${additionalPaid}; Balance ${newBalance}`,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `payments/${payment.paymentId}`);
  }
}

export async function refundPayment(paymentId: string): Promise<void> {
  const path = `payments/${paymentId}`;
  try {
    await updateDoc(doc(db, 'payments', paymentId), {
      status: 'refunded',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Digital Membership Agreements & Immutable Acceptance Records ---

export async function fetchAgreementVersions(): Promise<AgreementVersion[]> {
  const path = 'agreement_versions';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(50)));
    if (snap.empty) {
      return [
        {
          agreementId: DEFAULT_AGREEMENT_ID,
          version: DEFAULT_AGREEMENT_VERSION,
          title: DEFAULT_AGREEMENT_TITLE,
          content: DEFAULT_AGREEMENT_CONTENT,
          requiresReacceptance: false,
          isActive: true,
          createdBy: 'system',
        },
      ];
    }
    return snap.docs.map((d) => d.data() as AgreementVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchActiveAgreementVersion(): Promise<AgreementVersion> {
  try {
    const q = query(collection(db, 'agreement_versions'), where('isActive', '==', true), limit(5));
    const snap = await getDocs(q);
    if (!snap.empty) {
      return snap.docs[0].data() as AgreementVersion;
    }
  } catch {
    // fallback to default master text
  }
  return {
    agreementId: DEFAULT_AGREEMENT_ID,
    version: DEFAULT_AGREEMENT_VERSION,
    title: DEFAULT_AGREEMENT_TITLE,
    content: DEFAULT_AGREEMENT_CONTENT,
    requiresReacceptance: false,
    isActive: true,
    createdBy: 'system',
  };
}

export async function publishAgreementVersion(params: {
  version: string;
  title: string;
  content: string;
  requiresReacceptance: boolean;
  createdBy: string;
  previousVersions: AgreementVersion[];
}): Promise<AgreementVersion> {
  const agreementId = makeId('agr');
  const cleanVersion = cleanStr(params.version, 40);
  const cleanTitle = cleanStr(params.title, 160);
  const cleanContent = cleanStr(params.content, SCHEMA_LIMITS.AGREEMENT_TEXT_MAX);

  try {
    const batch = writeBatch(db);
    for (const prev of params.previousVersions) {
      if (prev.isActive) {
        batch.update(doc(db, 'agreement_versions', prev.agreementId), {
          isActive: false,
        });
      }
    }

    const newVer: Omit<AgreementVersion, 'createdAt'> = {
      agreementId,
      version: cleanVersion,
      title: cleanTitle,
      content: cleanContent,
      requiresReacceptance: params.requiresReacceptance,
      isActive: true,
      createdBy: params.createdBy,
    };

    batch.set(doc(db, 'agreement_versions', agreementId), {
      ...newVer,
      createdAt: serverTimestamp(),
    });

    if (params.requiresReacceptance) {
      batch.update(doc(db, 'app_settings', 'global'), {
        activeAgreementVersion: cleanVersion,
        updatedBy: params.createdBy,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    await writeAuditLog({
      action: 'AGREEMENT_VERSION_PUBLISHED',
      actorId: params.createdBy,
      actorRole: 'admin',
      targetId: agreementId,
      targetName: cleanVersion,
      outcome: params.requiresReacceptance ? 'REACCEPTANCE_REQUIRED' : 'ACTIVE',
      reason: cleanTitle,
    });
    return newVer;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `agreement_versions/${agreementId}`);
  }
}

export async function fetchAgreementAcceptances(
  role: UserRole,
  uid: string,
): Promise<AgreementAcceptanceRecord[]> {
  const path = 'agreement_acceptances';
  try {
    const q =
      role === 'admin' || role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(300))
        : query(collection(db, path), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AgreementAcceptanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function activateMemberWithAgreement(params: {
  client: ClientProfile;
  membershipId?: string;
  membershipPlanName: string;
  startDate: string;
  expiryDate: string;
  paymentConfirmed: boolean;
  agreement: AgreementVersion;
  digitalSignature: string;
  agreed: boolean;
  actorUid: string;
  actorRole: UserRole;
  issueIdCard?: boolean;
}): Promise<{
  memberCode: string;
  qrCodeToken: string;
  acceptanceRecord: AgreementAcceptanceRecord;
  idCard?: PhysicalIdCard;
}> {
  const {
    client,
    membershipId,
    membershipPlanName,
    startDate,
    expiryDate,
    paymentConfirmed,
    agreement,
    digitalSignature,
    agreed,
    actorUid,
    actorRole,
    issueIdCard = true,
  } = params;

  if (!agreed) {
    throw new Error('You must check "I Agree" before activating membership.');
  }
  const cleanSig = cleanStr(digitalSignature, 200);
  if (cleanSig.length < 2) {
    throw new Error('Digital Signature is required to accept the Membership Agreement.');
  }

  const ctx = await apiCaptureAgreementContext();
  const acceptanceId = makeId('acc');
  const memberCode = client.memberCode && client.memberCode.trim() ? client.memberCode : generateUniqueMemberCode();
  const qrCodeToken =
    client.qrCodeToken && client.qrCodeToken.length >= 8 ? client.qrCodeToken : generateQrSecretToken();

  const acceptanceRecord: AgreementAcceptanceRecord = {
    acceptanceId,
    clientId: client.clientId,
    memberCode,
    userId: client.userId || '',
    memberFullName: client.fullName,
    mobileNumber: client.mobile,
    membershipPlan: membershipPlanName || client.currentPlanName || 'Monthly Membership',
    agreementId: agreement.agreementId,
    agreementVersion: agreement.version,
    agreementSnapshot: agreement.content,
    acceptanceStatus: 'accepted',
    acceptanceDateIST: ctx.acceptanceDateIST,
    acceptanceTimeIST: ctx.acceptanceTimeIST,
    timeZone: ctx.timeZone,
    serverTimestampUtc: ctx.serverTimestampUtc,
    digitalSignature: cleanSig,
    ipAddress: ctx.ipAddress,
  };

  let issuedCard: PhysicalIdCard | undefined;

  try {
    const batch = writeBatch(db);

    // 1. Save immutable Digital Acceptance Record
    batch.set(doc(db, 'agreement_acceptances', acceptanceId), {
      ...acceptanceRecord,
      createdAt: serverTimestamp(),
    });

    // 2. Update Member Profile: Member Code, Agreement Acceptance & Entry Verification Credentials
    // Entry verification (QR + Mobile OTP + Entry Access) is activated ONLY when paymentConfirmed && agreementAccepted
    const allowFullEntry = Boolean(paymentConfirmed);

    batch.update(doc(db, 'clients', client.clientId), {
      memberCode,
      qrCodeToken,
      qrActive: allowFullEntry,
      mobileVerificationActive: allowFullEntry,
      agreementAccepted: true,
      acceptedAgreementId: agreement.agreementId,
      acceptedAgreementVersion: agreement.version,
      agreementAcceptedAt: ctx.serverTimestampUtc,
      entryAccessActive: allowFullEntry,
      currentPlanName: membershipPlanName,
      membershipStartDate: startDate,
      membershipExpiryDate: expiryDate,
      paymentStatus: allowFullEntry ? 'completed' : client.paymentStatus || 'pending',
      membershipStatus: allowFullEntry ? 'active' : 'pending',
      updatedAt: serverTimestamp(),
    });

    // 3. Sync Membership record if linked
    if (membershipId) {
      batch.update(doc(db, 'memberships', membershipId), {
        memberCode,
        status: allowFullEntry ? 'active' : 'pending',
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Generate Physical ID Card record ONLY after Agreement acceptance + payment confirmation
    if (allowFullEntry && issueIdCard) {
      const cardId = makeId('card');
      const cardNumber = `HFC-${memberCode.replace(/^HF-/, '')}`;
      issuedCard = {
        cardId,
        cardNumber,
        clientId: client.clientId,
        memberCode,
        userId: client.userId || '',
        memberName: client.fullName,
        photoUrl: cleanStr(client.photoUrl, SCHEMA_LIMITS.URL_MAX),
        planName: membershipPlanName,
        expiryDate,
        qrCodeToken,
        issuedDate: ctx.dateKey,
        issuedBy: actorUid,
        status: 'active',
        reason: 'Initial activation issuance',
      };
      batch.set(doc(db, 'physical_id_cards', cardId), {
        ...issuedCard,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // 5. Automated notifications
    if (client.userId) {
      const ntfAgr = makeId('ntf');
      batch.set(doc(db, 'notifications', ntfAgr), {
        notificationId: ntfAgr,
        targetUserId: client.userId,
        targetRole: 'client',
        category: 'agreement',
        title: `Membership Agreement Accepted (${agreement.version})`,
        message: `Member ID ${memberCode} activated on ${ctx.acceptanceDateIST} at ${ctx.acceptanceTimeIST} IST. Acceptance Ref: ${acceptanceId}.`,
        isRead: false,
        createdBy: actorUid,
        createdAt: serverTimestamp(),
      });

      if (issuedCard) {
        const ntfCard = makeId('ntf');
        batch.set(doc(db, 'notifications', ntfCard), {
          notificationId: ntfCard,
          targetUserId: client.userId,
          targetRole: 'client',
          category: 'id_card',
          title: `Physical ID Card Ready (${issuedCard.cardNumber})`,
          message: `Your HIGH FITNESS Physical ID Card & QR Pass for ${membershipPlanName} (valid until ${expiryDate}) are now active.`,
          isRead: false,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    await writeAuditLog({
      action: 'AGREEMENT_ACCEPTED_AND_ACTIVATED',
      actorId: actorUid,
      actorRole,
      targetId: client.clientId,
      targetName: `${client.fullName} (${memberCode})`,
      method: 'digital_signature',
      outcome: allowFullEntry ? 'ENTRY_CREDENTIALS_ACTIVATED' : 'AGREEMENT_RECORDED_PAYMENT_PENDING',
      reason: `Version ${agreement.version} · Acceptance ${acceptanceId}`,
    });

    return {
      memberCode,
      qrCodeToken,
      acceptanceRecord,
      idCard: issuedCard,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `agreement_acceptances/${acceptanceId}`);
  }
}

// --- Physical ID Cards & QR Token Security ---

export async function fetchPhysicalIdCards(role: UserRole, uid: string): Promise<PhysicalIdCard[]> {
  const path = 'physical_id_cards';
  try {
    const q =
      role === 'admin' || role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(250))
        : query(collection(db, path), where('userId', '==', uid), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PhysicalIdCard);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function issuePhysicalIdCard(params: {
  client: ClientProfile;
  actorUid: string;
  actorRole: string;
  reason?: string;
}): Promise<PhysicalIdCard> {
  const { client, actorUid, actorRole, reason } = params;
  if (!client.agreementAccepted) {
    throw new Error('Agreement Not Accepted: Physical ID Card cannot be issued before agreement acceptance.');
  }
  const cardId = makeId('card');
  const memberCode = client.memberCode || generateUniqueMemberCode();
  const cardNumber = `HFC-${memberCode.replace(/^HF-/, '')}-${Date.now().toString().slice(-3)}`;
  const card: PhysicalIdCard = {
    cardId,
    cardNumber,
    clientId: client.clientId,
    memberCode,
    userId: client.userId || '',
    memberName: client.fullName,
    photoUrl: cleanStr(client.photoUrl, SCHEMA_LIMITS.URL_MAX),
    planName: client.currentPlanName || 'Active Membership',
    expiryDate: client.membershipExpiryDate || todayDateKey(),
    qrCodeToken: client.qrCodeToken,
    issuedDate: todayDateKey(),
    issuedBy: actorUid,
    status: 'active',
    reason: cleanStr(reason || 'Issued at reception', 240),
  };

  try {
    await setDoc(doc(db, 'physical_id_cards', cardId), {
      ...card,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'ID_CARD_ISSUED',
      actorId: actorUid,
      actorRole,
      targetId: client.clientId,
      targetName: `${client.fullName} (${cardNumber})`,
      outcome: 'ACTIVE',
      reason: card.reason,
    });
    return card;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `physical_id_cards/${cardId}`);
  }
}

export async function reissuePhysicalIdCard(params: {
  oldCard: PhysicalIdCard;
  client: ClientProfile;
  actorUid: string;
  actorRole: string;
  reason: string;
}): Promise<PhysicalIdCard> {
  const { oldCard, client, actorUid, actorRole, reason } = params;
  if (!client.agreementAccepted) {
    throw new Error('Agreement Not Accepted: cannot reissue Physical ID Card.');
  }
  const newQrToken = generateQrSecretToken();
  const cardId = makeId('card');
  const memberCode = client.memberCode || oldCard.memberCode;
  const cardNumber = `HFC-${memberCode.replace(/^HF-/, '')}-R${Date.now().toString().slice(-2)}`;

  const newCard: PhysicalIdCard = {
    cardId,
    cardNumber,
    clientId: client.clientId,
    memberCode,
    userId: client.userId || '',
    memberName: client.fullName,
    photoUrl: cleanStr(client.photoUrl, SCHEMA_LIMITS.URL_MAX),
    planName: client.currentPlanName || oldCard.planName,
    expiryDate: client.membershipExpiryDate || oldCard.expiryDate,
    qrCodeToken: newQrToken,
    issuedDate: todayDateKey(),
    issuedBy: actorUid,
    status: 'active',
    reason: cleanStr(reason || 'Reissued replacement card', 240),
  };

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'physical_id_cards', oldCard.cardId), {
      status: 'replaced',
      reason: cleanStr(reason || 'Replaced by newly issued ID card', 240),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'clients', client.clientId), {
      qrCodeToken: newQrToken,
      qrActive: client.paymentStatus === 'completed',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'physical_id_cards', cardId), {
      ...newCard,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await writeAuditLog({
      action: 'ID_CARD_REISSUED_QR_ROTATED',
      actorId: actorUid,
      actorRole,
      targetId: client.clientId,
      targetName: `${client.fullName} (${cardNumber})`,
      outcome: 'REPLACED',
      reason: reason || 'Lost/damaged card replaced and old QR revoked',
    });
    return newCard;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `physical_id_cards/${cardId}`);
  }
}

export async function updatePhysicalIdCardStatus(params: {
  cardId: string;
  clientId: string;
  memberName: string;
  status: PhysicalIdCard['status'];
  reason: string;
  actorUid: string;
  actorRole: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'physical_id_cards', params.cardId), {
      status: params.status,
      reason: cleanStr(params.reason, 240),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'ID_CARD_STATUS_UPDATED',
      actorId: params.actorUid,
      actorRole: params.actorRole,
      targetId: params.clientId,
      targetName: params.memberName,
      outcome: params.status.toUpperCase(),
      reason: params.reason,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `physical_id_cards/${params.cardId}`);
  }
}

export async function revokeAndRenewMemberQr(params: {
  client: ClientProfile;
  actorUid: string;
  actorRole: string;
  reason: string;
}): Promise<string> {
  const newToken = generateQrSecretToken();
  try {
    await updateDoc(doc(db, 'clients', params.client.clientId), {
      qrCodeToken: newToken,
      qrActive: params.client.agreementAccepted && params.client.paymentStatus === 'completed',
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'QR_TOKEN_REVOKED_AND_RENEWED',
      actorId: params.actorUid,
      actorRole: params.actorRole,
      targetId: params.client.clientId,
      targetName: `${params.client.fullName} (${params.client.memberCode || params.client.clientId})`,
      outcome: 'QR_RENEWED',
      reason: params.reason || 'QR rotated by administrator',
    });
    return newToken;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clients/${params.client.clientId}`);
  }
}

// --- Attendance & 4-Method Reception Check-In ---

export async function fetchAttendanceRecords(role: UserRole, uid: string): Promise<AttendanceRecord[]> {
  const path = 'attendance';
  try {
    const q =
      role === 'admin' || role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(250))
        : query(collection(db, path), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function executeValidatedCheckIn(params: {
  client: ClientProfile;
  method: CheckInMethod;
  staffUid: string;
  staffName: string;
  staffRole: UserRole;
  qrPayload?: string;
  cardId?: string;
  reason?: string;
}): Promise<{
  allowed: boolean;
  action?: 'checked_in' | 'checked_out';
  outcome: EntryValidationOutcome;
  message: string;
  record?: AttendanceRecord;
}> {
  const { client, method, staffUid, staffName, staffRole, qrPayload, cardId, reason } = params;

  const validation = await apiValidateGymEntry({
    clientId: client.clientId,
    method,
    qrPayload,
    cardId,
    reason,
  });

  if (!validation.allowed) {
    await writeAuditLog({
      action: 'GYM_ENTRY_BLOCKED',
      actorId: staffUid,
      actorRole: staffRole,
      targetId: client.clientId,
      targetName: `${client.fullName}${client.memberCode ? ` (${client.memberCode})` : ''}`,
      method,
      outcome: validation.outcome,
      reason: validation.message,
    });
    return {
      allowed: false,
      outcome: validation.outcome,
      message: validation.message,
    };
  }

  const dateKey = validation.dateKey;
  const timeStr = validation.acceptanceTimeIST;

  const todayQ = query(collection(db, 'attendance'), where('clientId', '==', client.clientId), limit(25));
  const existingSnap = await getDocs(todayQ);
  const todayRecords = existingSnap.docs
    .map((d) => d.data() as AttendanceRecord)
    .filter((r) => r.dateKey === dateKey);

  const openSession = todayRecords.find((r) => r.status === 'checked_in');
  if (openSession) {
    await updateDoc(doc(db, 'attendance', openSession.attendanceId), {
      checkOutTime: timeStr,
      status: 'checked_out',
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'GYM_CHECKOUT',
      actorId: staffUid,
      actorRole: staffRole,
      targetId: client.clientId,
      targetName: `${client.fullName}${client.memberCode ? ` (${client.memberCode})` : ''}`,
      method,
      outcome: 'Entry Allowed',
      reason: `Checked out at ${timeStr} IST`,
    });
    return {
      allowed: true,
      action: 'checked_out',
      outcome: 'Entry Allowed',
      message: `${client.fullName} checked out at ${timeStr} IST.`,
      record: { ...openSession, checkOutTime: timeStr, status: 'checked_out' },
    };
  }

  if (todayRecords.some((r) => r.status === 'checked_out') && method !== 'manual') {
    const blockedMsg = `Duplicate check-in blocked: ${client.fullName} already completed check-in and check-out on ${dateKey}.`;
    await writeAuditLog({
      action: 'DUPLICATE_CHECKIN_BLOCKED',
      actorId: staffUid,
      actorRole: staffRole,
      targetId: client.clientId,
      targetName: client.fullName,
      method,
      outcome: 'Verification Failed',
      reason: blockedMsg,
    });
    return {
      allowed: false,
      outcome: 'Verification Failed',
      message: blockedMsg,
    };
  }

  const attendanceId = makeId('att');
  const newRecord: AttendanceRecord = {
    attendanceId,
    clientId: client.clientId,
    memberCode: client.memberCode || '',
    userId: client.userId || '',
    clientName: client.fullName,
    dateKey,
    checkInTime: timeStr,
    checkInMethod: method,
    staffId: staffUid,
    staffName: cleanStr(staffName, SCHEMA_LIMITS.NAME_MAX),
    reason: cleanStr(reason || `${method.replace('_', ' ').toUpperCase()} verified`, 240),
    resultStatus: 'Entry Allowed',
    status: 'checked_in',
    verifiedBy: staffUid,
    qrVerified: method === 'qr' || method === 'id_card',
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'attendance', attendanceId), {
      ...newRecord,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (client.userId) {
      const notifId = makeId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUserId: client.userId,
        targetRole: 'client',
        category: 'attendance',
        title: 'HIGH FITNESS Check-In Confirmed',
        message: `Entry Allowed on ${dateKey} at ${timeStr} IST (${method.replace('_', ' ').toUpperCase()}).`,
        isRead: false,
        createdBy: staffUid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();

    await writeAuditLog({
      action: method === 'manual' ? 'MANUAL_RECEPTION_CHECKIN' : 'GYM_ENTRY_ALLOWED',
      actorId: staffUid,
      actorRole: staffRole,
      targetId: client.clientId,
      targetName: `${client.fullName}${client.memberCode ? ` (${client.memberCode})` : ''}`,
      method,
      outcome: 'Entry Allowed',
      reason: newRecord.reason,
    });

    return {
      allowed: true,
      action: 'checked_in',
      outcome: 'Entry Allowed',
      message: `Entry Allowed — ${client.fullName} checked in at ${timeStr} IST.`,
      record: newRecord,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `attendance/${attendanceId}`);
  }
}

// --- Workout Plans, Videos & Progress ---

export async function fetchWorkoutPlans(params: {
  role: UserRole;
  uid: string;
  email: string;
}): Promise<WorkoutPlan[]> {
  const path = 'workout_plans';
  try {
    const q =
      params.role === 'admin' || params.role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
        : params.role === 'trainer'
          ? query(collection(db, path), where('trainerEmail', '==', params.email.toLowerCase()), limit(100))
          : query(collection(db, path), where('clientUserId', '==', params.uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WorkoutPlan);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveWorkoutPlan(plan: Omit<WorkoutPlan, 'createdAt' | 'updatedAt'>): Promise<void> {
  const path = `workout_plans/${plan.planId}`;
  try {
    await setDoc(doc(db, 'workout_plans', plan.planId), {
      ...plan,
      title: cleanStr(plan.title, 140),
      goal: cleanStr(plan.goal, 200),
      scheduleDays: cleanStr(plan.scheduleDays, 160),
      exercisesText: cleanStr(plan.exercisesText, SCHEMA_LIMITS.EXERCISES_MAX),
      trainerEmail: cleanStr(plan.trainerEmail?.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchWorkoutVideos(role: UserRole, uid: string): Promise<WorkoutVideo[]> {
  const path = 'workout_videos';
  try {
    const q =
      role === 'admin' || role === 'staff' || role === 'trainer'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
        : query(collection(db, path), where('targetClientId', 'in', ['all', uid]), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WorkoutVideo);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveWorkoutVideo(video: Omit<WorkoutVideo, 'createdAt'>): Promise<void> {
  const path = `workout_videos/${video.videoId}`;
  try {
    await setDoc(doc(db, 'workout_videos', video.videoId), {
      ...video,
      title: cleanStr(video.title, 140),
      category: cleanStr(video.category, 60),
      videoUrl: cleanStr(video.videoUrl, SCHEMA_LIMITS.URL_MAX),
      thumbnailUrl: cleanStr(video.thumbnailUrl, SCHEMA_LIMITS.URL_MAX),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchFitnessProgress(params: {
  role: UserRole;
  uid: string;
  email: string;
}): Promise<FitnessProgress[]> {
  const path = 'fitness_progress';
  try {
    const q =
      params.role === 'admin' || params.role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
        : params.role === 'trainer'
          ? query(collection(db, path), where('assignedTrainerEmail', '==', params.email.toLowerCase()), limit(100))
          : query(collection(db, path), where('userId', '==', params.uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as FitnessProgress);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveFitnessProgress(
  entry: Omit<FitnessProgress, 'createdAt'>,
): Promise<void> {
  const path = `fitness_progress/${entry.progressId}`;
  try {
    const payload: Record<string, unknown> = {
      progressId: entry.progressId,
      clientId: entry.clientId,
      userId: entry.userId,
      assignedTrainerEmail: cleanStr(entry.assignedTrainerEmail?.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX),
      dateKey: entry.dateKey,
      weightKg: Math.min(400, Math.max(10, Number(entry.weightKg) || 70)),
      heightCm: Math.min(300, Math.max(30, Number(entry.heightCm) || 170)),
      bmi: Math.min(100, Math.max(5, Number(entry.bmi) || 22)),
      workoutCompleted: Boolean(entry.workoutCompleted),
      photoUrl: cleanStr(entry.photoUrl, SCHEMA_LIMITS.URL_MAX),
      notes: cleanStr(entry.notes, 400),
      loggedBy: entry.loggedBy,
      createdAt: serverTimestamp(),
    };
    if (typeof entry.chestCm === 'number' && entry.chestCm > 0) payload.chestCm = entry.chestCm;
    if (typeof entry.waistCm === 'number' && entry.waistCm > 0) payload.waistCm = entry.waistCm;
    if (typeof entry.hipsCm === 'number' && entry.hipsCm > 0) payload.hipsCm = entry.hipsCm;
    if (typeof entry.armCm === 'number' && entry.armCm > 0) payload.armCm = entry.armCm;
    if (typeof entry.thighCm === 'number' && entry.thighCm > 0) payload.thighCm = entry.thighCm;

    await setDoc(doc(db, 'fitness_progress', entry.progressId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Follow-Ups, Notifications, Staff/Trainer Attendance, Expenses ---

export async function fetchFollowUps(): Promise<FollowUpRecord[]> {
  const path = 'follow_ups';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(150)));
    return snap.docs.map((d) => d.data() as FollowUpRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveFollowUp(
  item: Omit<FollowUpRecord, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `follow_ups/${item.followUpId}`;
  try {
    if (isNew) {
      await setDoc(doc(db, 'follow_ups', item.followUpId), {
        ...item,
        leadName: cleanStr(item.leadName, SCHEMA_LIMITS.NAME_MAX),
        phone: cleanStr(item.phone, SCHEMA_LIMITS.PHONE_MAX),
        email: cleanStr(item.email, SCHEMA_LIMITS.EMAIL_MAX),
        clientId: cleanStr(item.clientId, 128),
        notes: cleanStr(item.notes, SCHEMA_LIMITS.NOTES_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'follow_ups', item.followUpId), {
        status: item.status,
        followUpDate: item.followUpDate,
        notes: cleanStr(item.notes, SCHEMA_LIMITS.NOTES_MAX),
        category: item.category,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function fetchNotifications(role: UserRole, uid: string): Promise<NotificationItem[]> {
  const path = 'notifications';
  try {
    const q =
      role === 'admin' || role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
        : query(collection(db, path), where('targetUserId', 'in', [uid, 'all']), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as NotificationItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function sendNotification(
  notif: Omit<NotificationItem, 'notificationId' | 'isRead' | 'createdAt'>,
): Promise<void> {
  const notificationId = makeId('ntf');
  try {
    await setDoc(doc(db, 'notifications', notificationId), {
      notificationId,
      targetUserId: notif.targetUserId,
      targetRole: notif.targetRole,
      category: notif.category,
      title: cleanStr(notif.title, 140),
      message: cleanStr(notif.message, 500),
      isRead: false,
      createdBy: notif.createdBy,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${notificationId}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { isRead: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function fetchStaffAttendance(role: UserRole, uid: string): Promise<StaffAttendanceRecord[]> {
  const path = 'staff_attendance';
  try {
    const q =
      role === 'admin'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(150))
        : query(collection(db, path), where('userId', '==', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffAttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createStaffAttendance(
  record: Omit<StaffAttendanceRecord, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  try {
    await setDoc(doc(db, 'staff_attendance', record.recordId), {
      ...record,
      staffName: cleanStr(record.staffName, SCHEMA_LIMITS.NAME_MAX),
      checkInTime: cleanStr(record.checkInTime, 40),
      checkOutTime: cleanStr(record.checkOutTime, 40),
      leaveReason: cleanStr(record.leaveReason, 240),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staff_attendance/${record.recordId}`);
  }
}

export async function checkOutStaffAttendance(
  recordId: string,
  checkOutTime: string,
  hoursWorked: number,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'staff_attendance', recordId), {
      checkOutTime,
      hoursWorked: Math.min(24, Math.max(0, hoursWorked)),
      status: 'checked_out',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff_attendance/${recordId}`);
  }
}

export async function fetchTrainerAttendance(role: UserRole, uid: string): Promise<TrainerAttendanceRecord[]> {
  const path = 'trainer_attendance';
  try {
    const q =
      role === 'admin'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(150))
        : query(collection(db, path), where('userId', '==', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TrainerAttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createTrainerAttendance(
  record: Omit<TrainerAttendanceRecord, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  try {
    await setDoc(doc(db, 'trainer_attendance', record.recordId), {
      ...record,
      trainerName: cleanStr(record.trainerName, SCHEMA_LIMITS.NAME_MAX),
      checkInTime: cleanStr(record.checkInTime, 40),
      checkOutTime: cleanStr(record.checkOutTime, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trainer_attendance/${record.recordId}`);
  }
}

export async function checkOutTrainerAttendance(
  recordId: string,
  checkOutTime: string,
  hoursWorked: number,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'trainer_attendance', recordId), {
      checkOutTime,
      hoursWorked: Math.min(24, Math.max(0, hoursWorked)),
      status: 'checked_out',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trainer_attendance/${recordId}`);
  }
}

export async function fetchExpenses(): Promise<ExpenseRecord[]> {
  const path = 'expenses';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(150)));
    return snap.docs.map((d) => d.data() as ExpenseRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveExpense(expense: Omit<ExpenseRecord, 'createdAt'>): Promise<void> {
  try {
    await setDoc(doc(db, 'expenses', expense.expenseId), {
      ...expense,
      title: cleanStr(expense.title, 140),
      category: cleanStr(expense.category, 60),
      notes: cleanStr(expense.notes, 300),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `expenses/${expense.expenseId}`);
  }
}
