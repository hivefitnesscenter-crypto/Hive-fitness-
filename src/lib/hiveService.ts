import { deleteApp, initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  sendEmailVerification,
  signOut,
  updateProfile,
} from 'firebase/auth';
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
import firebaseConfig from '../../firebase-applet-config.json';
import {
  DEFAULT_AGREEMENT_CONTENT,
  DEFAULT_AGREEMENT_ID,
  DEFAULT_AGREEMENT_TITLE,
  DEFAULT_AGREEMENT_VERSION,
} from './agreementText';
import {
  apiCaptureAgreementContext,
  apiGetStaffAttendanceServerContext,
  apiValidateClientGpsCheckIn,
  apiValidateClientGpsCheckOut,
  apiValidateGymEntry,
  apiValidateWeightWindowContext,
  apiVerifyUserRole,
} from './api';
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
  type ClientRosterItem,
  type DailyWeightEntry,
  type DiscountOffer,
  type EntryValidationOutcome,
  type ExpenseRecord,
  type FinancialAuditLogRecord,
  type FitnessProgress,
  type FollowUpRecord,
  type LeavePermissionRequest,
  type LoginPortalChoice,
  type MedicalQuestionAnswer,
  type MedicalRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type PhysicalIdCard,
  type RevenueRecord,
  type ReviewComplaintItem,
  type RoleInvite,
  SCHEMA_LIMITS,
  type StaffAttendanceRecord,
  type StaffMember,
  type StaffPermission,
  type TrainerAttendanceRecord,
  type TrainerProfile,
  type UserProfile,
  type UserRole,
  type WeightCorrectionRecord,
  type WorkoutBatch,
  type WorkoutPlan,
  type WorkoutSessionRecord,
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

export function normalizeBrandName(val?: string | null): string {
  const trimmed = (val || '').trim();
  if (!trimmed || trimmed.toUpperCase() === 'HIGH FITNESS') {
    return 'HiveFitness';
  }
  return trimmed;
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

export function normalizeMobileValue(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

export async function hashLockKey(kind: 'email' | 'mobile', value: string): Promise<string> {
  const normalized =
    kind === 'email' ? value.trim().toLowerCase() : normalizeMobileValue(value);
  const raw = `${kind}:${normalized}`;
  try {
    const encoded = new TextEncoder().encode(raw);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .slice(0, 48);
    return `lk_${kind}_${hex}`;
  } catch {
    const safe = normalized.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48);
    return `lk_${kind}_${safe}`;
  }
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

// --- User & Role Provisioning (Strict 2-Portal Separation: Client vs Admin/Staff/Trainer) ---

const ALL_ADMIN_PERMS: StaffPermission[] = [
  'clients',
  'memberships',
  'payments',
  'attendance',
  'id_cards',
  'workouts',
  'leave_requests',
  'reviews_view',
  'follow_ups',
  'notifications',
  'manual_override',
];

function normalizeStoredProfile(raw: Omit<UserProfile, 'role'> & { role: string }): UserProfile {
  const rawRole = String(raw.role || '');
  const mappedRole: UserRole =
    rawRole === 'admin'
      ? 'admin'
      : rawRole === 'staff' || rawRole === 'trainer'
        ? 'staff'
        : 'client';

  return {
    ...raw,
    role: mappedRole,
    designation:
      raw.designation || (rawRole === 'trainer' ? 'Trainer' : mappedRole === 'staff' ? 'Staff' : undefined),
    permissions: Array.isArray(raw.permissions) ? raw.permissions : [],
  };
}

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
    const raw = snap.data() as Omit<UserProfile, 'role'> & { role: string };
    const rawRole = String(raw.role || '');
    if (raw.status === 'suspended') {
      return {
        profile: null,
        error: 'This account is suspended. Contact the HiveFitness Administrator.',
      };
    }
    if (
      rawRole !== 'admin' &&
      rawRole !== 'staff' &&
      rawRole !== 'trainer' &&
      rawRole !== 'client'
    ) {
      return {
        profile: null,
        error: 'This account role is not permitted.',
      };
    }
    const normalized = normalizeStoredProfile(raw);
    const portalChoice: LoginPortalChoice =
      normalized.role === 'client' ? 'client' : 'staff_portal';
    await apiVerifyUserRole(portalChoice);
    return { profile: normalized };
  } catch (err: unknown) {
    return {
      profile: null,
      error: err instanceof Error ? err.message : 'Unable to verify existing session role.',
    };
  }
}

export async function checkAndReserveRegistryLocks(params: {
  uid: string;
  email: string;
  mobile: string;
}): Promise<void> {
  const { uid, email, mobile } = params;
  const emailKey = await hashLockKey('email', email);
  const mobileKey = normalizeMobileValue(mobile)
    ? await hashLockKey('mobile', mobile)
    : '';

  const emailLockSnap = await getDoc(doc(db, 'registry_locks', emailKey)).catch(() => null);
  if (emailLockSnap?.exists() && emailLockSnap.data().uid !== uid) {
    throw new Error('This Email ID is already registered to another HiveFitness account.');
  }

  if (mobileKey) {
    const mobileLockSnap = await getDoc(doc(db, 'registry_locks', mobileKey)).catch(() => null);
    if (mobileLockSnap?.exists() && mobileLockSnap.data().uid !== uid) {
      throw new Error('This Mobile Number is already registered to another HiveFitness account.');
    }
  }

  const batch = writeBatch(db);
  if (!emailLockSnap?.exists()) {
    batch.set(doc(db, 'registry_locks', emailKey), {
      lockKey: emailKey,
      kind: 'email',
      uid,
      createdAt: serverTimestamp(),
    });
  }
  if (mobileKey) {
    const mobileLockSnap = await getDoc(doc(db, 'registry_locks', mobileKey)).catch(() => null);
    if (!mobileLockSnap?.exists()) {
      batch.set(doc(db, 'registry_locks', mobileKey), {
        lockKey: mobileKey,
        kind: 'mobile',
        uid,
        createdAt: serverTimestamp(),
      });
    }
  }
  await batch.commit();
}

export async function resolveOrProvisionUser(params: {
  uid: string;
  email: string;
  displayName: string;
  requestedPortal: LoginPortalChoice;
  mobile?: string;
  mobileVerified?: boolean;
}): Promise<{ profile: UserProfile; error?: string }> {
  const { uid, email, displayName, requestedPortal, mobile, mobileVerified } = params;
  const normalizedEmail = email.trim().toLowerCase();

  try {
    const serverCheck = await apiVerifyUserRole(requestedPortal).catch((err: unknown) => ({
      error: err instanceof Error ? err.message : 'Access denied by server.',
    }));
    if ('error' in serverCheck) {
      return {
        profile: {
          uid,
          email,
          displayName,
          role: requestedPortal === 'client' ? 'client' : 'staff',
          status: 'active',
          permissions: [],
        },
        error: serverCheck.error,
      };
    }

    const userRef = doc(db, 'users', uid);
    const existingSnap = await getDoc(userRef);

    if (existingSnap.exists()) {
      const existing = normalizeStoredProfile(existingSnap.data() as UserProfile & { role: string });
      if (existing.status === 'suspended') {
        return {
          profile: existing,
          error: 'This account is suspended. Contact the HiveFitness Administrator.',
        };
      }
      if (requestedPortal === 'client' && existing.role !== 'client') {
        return {
          profile: existing,
          error: 'Admin / Staff / Trainer accounts cannot sign in on the Client portal. Use Admin / Staff Login instead.',
        };
      }
      if (requestedPortal === 'staff_portal' && existing.role === 'client') {
        return {
          profile: existing,
          error: 'Client credentials cannot be used in Admin / Staff Login. Use Client Login / Registration instead.',
        };
      }
      return { profile: existing };
    }

    // Bootstrapped Admin
    if (normalizedEmail === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
      if (requestedPortal !== 'staff_portal') {
        return {
          profile: {
            uid,
            email,
            displayName,
            role: 'admin',
            status: 'active',
            permissions: [],
          },
          error: 'Admin credentials must use the Admin / Staff Login option.',
        };
      }

      const batch = writeBatch(db);
      batch.set(doc(db, 'admins', uid), {
        uid,
        email: cleanStr(normalizedEmail, SCHEMA_LIMITS.EMAIL_MAX),
        createdAt: serverTimestamp(),
      });
      const adminUser: UserProfile = {
        uid,
        email: cleanStr(normalizedEmail, SCHEMA_LIMITS.EMAIL_MAX),
        displayName: cleanStr(displayName || 'HiveFitness Admin', SCHEMA_LIMITS.NAME_MAX),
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

    if (requestedPortal === 'staff_portal') {
      const adminGrantSnap = await getDoc(doc(db, 'admins', uid));
      if (adminGrantSnap.exists()) {
        const grantedAdmin: UserProfile = {
          uid,
          email: cleanStr(normalizedEmail, SCHEMA_LIMITS.EMAIL_MAX),
          displayName: cleanStr(displayName || 'HiveFitness Admin', SCHEMA_LIMITS.NAME_MAX),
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

      const invitesQ = query(
        collection(db, 'role_invites'),
        where('email', '==', normalizedEmail),
        limit(10),
      );
      const inviteSnap = await getDocs(invitesQ);
      const pendingInvite = inviteSnap.docs
        .map((d) => d.data() as RoleInvite)
        .find((inv) => inv.status === 'pending' && (inv.role === 'staff' || inv.role === 'trainer'));

      if (!pendingInvite) {
        return {
          profile: {
            uid,
            email,
            displayName,
            role: 'staff',
            status: 'active',
            permissions: [],
          },
          error: `No active Staff or Trainer account found for ${email}. Ask the HiveFitness Admin to create your credentials.`,
        };
      }

      const designation =
        pendingInvite.designation || (pendingInvite.role === 'trainer' ? 'Trainer' : 'Staff');
      const newStaffUser: UserProfile = {
        uid,
        email: cleanStr(normalizedEmail, SCHEMA_LIMITS.EMAIL_MAX),
        displayName: cleanStr(displayName || pendingInvite.fullName, SCHEMA_LIMITS.NAME_MAX),
        role: 'staff',
        status: 'active',
        permissions: pendingInvite.permissions || [],
        designation,
        staffIdCode: cleanStr(pendingInvite.staffIdCode, 64),
        canViewMedicalHistory: Boolean(pendingInvite.canViewMedicalHistory),
        inviteId: pendingInvite.inviteId,
      };

      const batch = writeBatch(db);
      batch.set(userRef, {
        ...newStaffUser,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'role_invites', pendingInvite.inviteId), {
        status: 'claimed',
        updatedAt: serverTimestamp(),
      });
      await batch.commit();

      const staffSnap = await getDocs(
        query(collection(db, 'staff'), where('email', '==', normalizedEmail), limit(5)),
      );
      for (const sDoc of staffSnap.docs) {
        await updateDoc(doc(db, 'staff', sDoc.id), {
          userId: uid,
          updatedAt: serverTimestamp(),
        });
      }

      return { profile: newStaffUser };
    }

    // Client login / registration — reject staff/trainer invite emails
    const clientInviteCheck = await getDocs(
      query(collection(db, 'role_invites'), where('email', '==', normalizedEmail), limit(5)),
    );
    const matchingTeamInvite = clientInviteCheck.docs
      .map((d) => d.data() as RoleInvite)
      .find((inv) => inv.status === 'pending' || inv.status === 'claimed');

    if (matchingTeamInvite) {
      return {
        profile: {
          uid,
          email,
          displayName,
          role: 'staff',
          status: 'active',
          permissions: [],
        },
        error: 'Staff / Trainer credentials cannot be used on the Client Login portal. Use Admin / Staff Login instead.',
      };
    }

    const clientUser: UserProfile = {
      uid,
      email: cleanStr(normalizedEmail, SCHEMA_LIMITS.EMAIL_MAX),
      displayName: cleanStr(displayName || email.split('@')[0], SCHEMA_LIMITS.NAME_MAX),
      role: 'client',
      status: 'active',
      permissions: [],
      mobile: cleanStr(mobile, SCHEMA_LIMITS.PHONE_MAX),
      mobileVerified: Boolean(mobileVerified),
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

export async function updateUserSelfFields(
  uid: string,
  fields: Partial<Pick<UserProfile, 'displayName' | 'mobile' | 'mobileVerified' | 'passwordResetRequired'>>,
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function ensureClientProfileOnVerifiedLogin(params: {
  userProfile: UserProfile;
  existingClients: ClientProfile[];
}): Promise<ClientProfile> {
  if (params.existingClients.length > 0) {
    return params.existingClients[0];
  }
  const clientId = makeId('cli');
  const memberCode = generateUniqueMemberCode();
  const qrCodeToken = generateQrSecretToken();
  const clientPayload: Omit<ClientProfile, 'createdAt' | 'updatedAt'> = {
    clientId,
    memberCode,
    userId: params.userProfile.uid,
    fullName: params.userProfile.displayName || 'HiveFitness Member',
    dateOfBirth: '1996-01-01',
    gender: 'prefer_not_to_say',
    mobile: params.userProfile.mobile || '0000000000',
    email: params.userProfile.email.toLowerCase(),
    address: 'Member Address Pending',
    emergencyContactName: 'Emergency Contact Pending',
    emergencyContactPhone: params.userProfile.mobile || '0000000000',
    isMinor: false,
    heightCm: 170,
    weightKg: 70,
    startingWeightKg: 70,
    currentWeightKg: 70,
    fitnessGoal: 'General Fitness & Fat Loss',
    healthDeclarationSummary: 'Pending 10-question medical questionnaire',
    qrCodeToken,
    qrActive: false,
    mobileVerificationActive: false,
    mobileVerified: Boolean(params.userProfile.mobileVerified),
    emailVerified: true,
    medicalCompleted: false,
    termsAccepted: false,
    agreementAccepted: false,
    entryAccessActive: false,
    paymentStatus: 'unpaid',
    membershipStatus: 'pending',
  };

  const medicalPayload: Omit<MedicalRecord, 'createdAt' | 'updatedAt'> = {
    clientId,
    userId: params.userProfile.uid,
    heightCm: 170,
    startingWeightKg: 70,
    questionnaireAnswers: [],
    questionnaireDetails: [],
    medicalHistory: 'Pending medical questionnaire completion.',
    cardiovascularConditions: 'Pending',
    bloodPressure: 'Pending',
    diabetes: 'Pending',
    asthma: 'Pending',
    thyroidConditions: 'Pending',
    pcos: 'Pending',
    previousInjuries: 'Pending',
    allergies: 'Pending',
    updatedBy: params.userProfile.uid,
  };

  await saveClientAndMedical({
    client: clientPayload,
    medical: medicalPayload,
    isNew: true,
    actorRole: 'client',
  });

  return clientPayload;
}

// --- App Settings & Branding ---

const BRAND_CACHE_KEY = 'hive_fitness_brand_cache_v3';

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
        gymName: normalizeBrandName(parsed.gymName),
        logoUrl: parsed.logoUrl && parsed.logoUrl.trim() ? parsed.logoUrl : undefined,
      };
    }
  } catch {
    // Ignore localStorage errors
  }
  return { gymName: 'HiveFitness' };
}

export function writeCachedBranding(gymName: string, logoUrl?: string): void {
  try {
    window.localStorage.setItem(
      BRAND_CACHE_KEY,
      JSON.stringify({
        gymName: normalizeBrandName(gymName),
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
      const normalizedGym = normalizeBrandName(data.gymName);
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

export function getDefaultAppSettings(): AppSettings {
  return {
    settingId: 'global',
    gymName: 'HiveFitness',
    logoUrl: '',
    gymAddress: 'HiveFitness Center, Chennai, Tamil Nadu',
    gymLat: 13.0827,
    gymLng: 80.2707,
    gymRadiusMeters: 10,
    morningWeightStartHour: 5,
    morningWeightEndHour: 12,
    upiId: 'hivefitness@okicici',
    upiMerchantName: 'HiveFitness Club',
    paymentGatewayEnabled: true,
    gatewayProviderLabel: 'UPI / Razorpay Secure Checkout',
    hiveAppDiscountPercent: 10,
    currencyCode: 'INR',
    expiryReminderDays: 7,
    otpExpiryMinutes: 5,
    otpMaxAttempts: 3,
    activeAgreementVersion: DEFAULT_AGREEMENT_VERSION,
    allowClientSelfRegistration: true,
    updatedBy: 'system',
  };
}

export async function fetchAppSettings(): Promise<AppSettings> {
  const path = 'app_settings/global';
  const defaults = getDefaultAppSettings();
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'global'));
    if (snap.exists()) {
      const data = snap.data() as AppSettings;
      const normalizedGym = normalizeBrandName(data.gymName);
      const normalized: AppSettings = {
        ...defaults,
        ...data,
        gymName: normalizedGym,
        gymRadiusMeters: Number(data.gymRadiusMeters) || 10,
        morningWeightStartHour:
          typeof data.morningWeightStartHour === 'number' ? data.morningWeightStartHour : 5,
        morningWeightEndHour:
          typeof data.morningWeightEndHour === 'number' ? data.morningWeightEndHour : 12,
        otpExpiryMinutes: Number(data.otpExpiryMinutes) || 5,
        otpMaxAttempts: Number(data.otpMaxAttempts) || 3,
        activeAgreementVersion: data.activeAgreementVersion || DEFAULT_AGREEMENT_VERSION,
      };
      writeCachedBranding(normalized.gymName, normalized.logoUrl);
      return normalized;
    }
    return defaults;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveAppSettings(settings: Omit<AppSettings, 'updatedAt'>): Promise<void> {
  const path = 'app_settings/global';
  try {
    const gymName = normalizeBrandName(cleanStr(settings.gymName, 100));
    const logoUrl = cleanStr(settings.logoUrl, SCHEMA_LIMITS.URL_MAX);
    const payload: Record<string, unknown> = {
      settingId: 'global',
      gymName,
      logoUrl,
      gymAddress: cleanStr(settings.gymAddress, 300),
      gymRadiusMeters: Math.min(5000, Math.max(5, Number(settings.gymRadiusMeters) || 10)),
      morningWeightStartHour: Math.min(
        23,
        Math.max(0, Number(settings.morningWeightStartHour ?? 5)),
      ),
      morningWeightEndHour: Math.min(23, Math.max(0, Number(settings.morningWeightEndHour ?? 12))),
      upiId: cleanStr(settings.upiId, 120),
      upiMerchantName: cleanStr(settings.upiMerchantName, 120),
      paymentGatewayEnabled: Boolean(settings.paymentGatewayEnabled ?? true),
      gatewayProviderLabel: cleanStr(settings.gatewayProviderLabel || 'UPI & Card Gateway', 80),
      hiveAppDiscountPercent: Math.min(50, Math.max(0, Number(settings.hiveAppDiscountPercent) || 10)),
      currencyCode: cleanStr(settings.currencyCode, 8) || 'INR',
      expiryReminderDays: Math.min(90, Math.max(1, Number(settings.expiryReminderDays) || 7)),
      otpExpiryMinutes: Math.min(30, Math.max(1, Number(settings.otpExpiryMinutes) || 5)),
      otpMaxAttempts: Math.min(10, Math.max(1, Number(settings.otpMaxAttempts) || 3)),
      activeAgreementVersion:
        cleanStr(settings.activeAgreementVersion, 40) || DEFAULT_AGREEMENT_VERSION,
      allowClientSelfRegistration: Boolean(settings.allowClientSelfRegistration),
      updatedBy: settings.updatedBy,
      updatedAt: serverTimestamp(),
    };
    if (typeof settings.gymLat === 'number' && !Number.isNaN(settings.gymLat)) {
      payload.gymLat = settings.gymLat;
    }
    if (typeof settings.gymLng === 'number' && !Number.isNaN(settings.gymLng)) {
      payload.gymLng = settings.gymLng;
    }
    await setDoc(doc(db, 'app_settings', 'global'), payload);
    writeCachedBranding(gymName, logoUrl);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Seed Default 4 Plans & Master Agreement Version ---

export async function ensureDefaultPlansAndAgreement(adminUid: string): Promise<void> {
  try {
    const existingPlansSnap = await getDocs(query(collection(db, 'membership_plans'), limit(25)));
    const existingTypes = new Set(
      existingPlansSnap.docs.map((d) => (d.data() as MembershipPlan).durationType),
    );

    const defaults: Omit<MembershipPlan, 'createdAt' | 'updatedAt'>[] = [
      {
        planId: 'plan_monthly',
        name: '1 Month Plan (Monthly)',
        durationType: 'monthly',
        durationDays: 30,
        price: 2500,
        originalPrice: 2500,
        discountPercent: 0,
        offerLabel: 'Starter Pass',
        benefits: ['Full gym floor access', 'Cardio & strength zones', 'Daily GPS & weight tracking'],
        description:
          'Flexible 1-month access to HiveFitness floor, cardio & strength equipment with weight tracking.',
        hiveAppDiscountEligible: true,
        isActive: true,
      },
      {
        planId: 'plan_quarterly',
        name: '3 Months Plan (Quarterly)',
        durationType: 'three_month',
        durationDays: 90,
        price: 6500,
        originalPrice: 7500,
        discountPercent: 13,
        offerLabel: 'Save ₹1,000',
        benefits: ['All Monthly features', 'Group workout batches', 'Trainer guidance & progress chart'],
        description:
          '3-month transformation pass with batch workout coaching and weekly weight analytics.',
        hiveAppDiscountEligible: true,
        isActive: true,
      },
      {
        planId: 'plan_half_yearly',
        name: '6 Months Plan (Half-Yearly)',
        durationType: 'six_month',
        durationDays: 180,
        price: 11500,
        originalPrice: 15000,
        discountPercent: 23,
        offerLabel: 'Popular Choice',
        benefits: ['Priority group coaching', 'Membership hold request eligible', 'QR & Physical ID Card'],
        description:
          '6-month body transformation pass with priority batch scheduling and hold eligibility.',
        hiveAppDiscountEligible: true,
        isActive: true,
      },
      {
        planId: 'plan_yearly',
        name: '12 Months Plan (Yearly)',
        durationType: 'yearly',
        durationDays: 365,
        price: 19999,
        originalPrice: 30000,
        discountPercent: 33,
        offerLabel: 'Best Value · 33% Off',
        benefits: ['Full 365-day club access', 'All seasonal challenges', 'Priority hold & extension'],
        description:
          'Complete 1-year HiveFitness transformation pass with maximum savings and full coach support.',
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

export async function logMedicalHistoryAccess(params: {
  actorUid: string;
  actorRole: string;
  clientId: string;
  clientName: string;
}): Promise<void> {
  await writeAuditLog({
    action: 'MEDICAL_HISTORY_VIEWED',
    actorId: params.actorUid,
    actorRole: params.actorRole,
    targetId: params.clientId,
    targetName: params.clientName,
    outcome: 'AUTHORIZED_READ',
    reason: 'Restricted safety coaching view of client medical record',
  });
}

// --- Privacy-Safe Client Roster & Clients ---

export async function syncClientRosterDoc(params: {
  client: Pick<
    ClientProfile,
    'clientId' | 'memberCode' | 'userId' | 'fullName' | 'weightKg' | 'startingWeightKg' | 'currentWeightKg' | 'membershipStatus'
  >;
  attendanceStatus?: ClientRosterItem['attendanceStatus'];
  leaveStatus?: ClientRosterItem['leaveStatus'];
  lastWeightDateKey?: string;
}): Promise<void> {
  const { client } = params;
  if (!client.userId || !client.memberCode) return;
  const rosterRef = doc(db, 'client_roster', client.clientId);
  const existing = await getDoc(rosterRef).catch(() => null);
  const prev = existing?.exists() ? (existing.data() as ClientRosterItem) : null;

  const rosterPayload: ClientRosterItem = {
    clientId: client.clientId,
    memberCode: client.memberCode,
    userId: client.userId,
    fullName: cleanStr(client.fullName, SCHEMA_LIMITS.NAME_MAX),
    startingWeightKg:
      Number(client.startingWeightKg) || prev?.startingWeightKg || Number(client.weightKg) || 70,
    currentWeightKg:
      Number(client.currentWeightKg) || prev?.currentWeightKg || Number(client.weightKg) || 70,
    lastWeightDateKey: params.lastWeightDateKey || prev?.lastWeightDateKey || '',
    attendanceStatus: params.attendanceStatus || prev?.attendanceStatus || 'none',
    leaveStatus: params.leaveStatus || prev?.leaveStatus || 'active',
    membershipStatus: client.membershipStatus,
    updatedAt: serverTimestamp(),
  };

  await setDoc(rosterRef, rosterPayload);
}

export async function fetchClientRoster(): Promise<ClientRosterItem[]> {
  const path = 'client_roster';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('updatedAt', 'desc'), limit(400)));
    return snap.docs.map((d) => d.data() as ClientRosterItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchClients(params: {
  role: UserRole;
  uid: string;
}): Promise<ClientProfile[]> {
  const path = 'clients';
  try {
    const q =
      params.role === 'admin' || params.role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(300))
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

  const memberCode =
    cleanStr(client.memberCode, 64) || generateUniqueMemberCode();

  const clientPayload: Record<string, unknown> = {
    clientId: client.clientId,
    memberCode,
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
    startingWeightKg: Math.min(
      400,
      Math.max(10, Number(client.startingWeightKg) || Number(client.weightKg) || 70),
    ),
    currentWeightKg: Math.min(
      400,
      Math.max(10, Number(client.currentWeightKg) || Number(client.weightKg) || 70),
    ),
    fitnessGoal: cleanStr(client.fitnessGoal, 200),
    healthDeclarationSummary: cleanStr(client.healthDeclarationSummary, 600),
    assignedTrainerId: cleanStr(client.assignedTrainerId, 128),
    assignedTrainerEmail: cleanStr(client.assignedTrainerEmail?.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX),
    assignedTrainerName: cleanStr(client.assignedTrainerName, SCHEMA_LIMITS.NAME_MAX),
    qrCodeToken: cleanStr(client.qrCodeToken, 256),
    qrActive: Boolean(client.qrActive),
    mobileVerificationActive: Boolean(client.mobileVerificationActive),
    mobileVerified: Boolean(client.mobileVerified),
    emailVerified: Boolean(client.emailVerified),
    medicalCompleted: Boolean(client.medicalCompleted),
    termsAccepted: Boolean(client.termsAccepted),
    termsAcceptedAt: cleanStr(client.termsAcceptedAt, 64),
    termsVersion: cleanStr(client.termsVersion, 40),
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
    heightCm: Math.min(300, Math.max(30, Number(medical.heightCm || client.heightCm) || 170)),
    startingWeightKg: Math.min(
      400,
      Math.max(10, Number(medical.startingWeightKg || client.startingWeightKg || client.weightKg) || 70),
    ),
    questionnaireAnswers: Array.isArray(medical.questionnaireAnswers)
      ? medical.questionnaireAnswers.slice(0, 12)
      : [],
    questionnaireDetails: Array.isArray(medical.questionnaireDetails)
      ? medical.questionnaireDetails.slice(0, 12)
      : [],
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

  if (client.userId) {
    try {
      await syncClientRosterDoc({
        client: {
          clientId: client.clientId,
          memberCode,
          userId: client.userId,
          fullName: client.fullName,
          weightKg: client.weightKg,
          startingWeightKg: Number(clientPayload.startingWeightKg),
          currentWeightKg: Number(clientPayload.currentWeightKg),
          membershipStatus: client.membershipStatus,
        },
      });
    } catch (rosterErr) {
      console.warn('Client roster sync skipped:', rosterErr);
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
        title: 'Welcome to HiveFitness',
        message:
          'Run for your health! Complete your 10-question medical screening, accept the membership terms, and pick your plan to begin.',
        isRead: false,
        createdBy: medical.updatedBy,
        createdAt: serverTimestamp(),
      });
    } catch (notifErr) {
      console.warn('Welcome notification skipped:', notifErr);
    }
  }
}

export async function saveClientMedicalQuestionnaire(params: {
  client: ClientProfile;
  answers: MedicalQuestionAnswer[];
  details: string[];
  heightCm: number;
  startingWeightKg: number;
  actorUid: string;
}): Promise<void> {
  const { client, answers, details, heightCm, startingWeightKg, actorUid } = params;
  const cleanHeight = Math.min(300, Math.max(50, Number(heightCm) || 170));
  const cleanWeight = Math.min(400, Math.max(15, Number(startingWeightKg) || 70));

  const summaryParts: string[] = [];
  answers.forEach((ans, idx) => {
    if (ans === 'yes') {
      const detail = cleanStr(details[idx], 160);
      summaryParts.push(`Q${idx + 1}: Yes${detail ? ` (${detail})` : ''}`);
    }
  });
  const summaryText =
    summaryParts.length > 0 ? summaryParts.join(' · ').slice(0, 600) : 'All 10 screening items: No';

  try {
    const medRef = doc(db, 'medical_records', client.clientId);
    const existingMed = await getDoc(medRef).catch(() => null);

    const medData: Record<string, unknown> = {
      clientId: client.clientId,
      userId: client.userId,
      heightCm: cleanHeight,
      startingWeightKg: cleanWeight,
      questionnaireAnswers: answers.slice(0, 10),
      questionnaireDetails: details.slice(0, 10).map((d) => cleanStr(d, 250)),
      medicalHistory: cleanStr(summaryText, SCHEMA_LIMITS.MEDICAL_HISTORY_MAX),
      cardiovascularConditions:
        answers[1] === 'yes' ? cleanStr(details[1] || 'Yes', 400) : 'No',
      bloodPressure: answers[2] === 'yes' ? cleanStr(details[2] || 'Yes', 60) : 'Normal',
      diabetes: answers[3] === 'yes' ? cleanStr(details[3] || 'Yes', 120) : 'No',
      asthma: answers[4] === 'yes' ? cleanStr(details[4] || 'Yes', 120) : 'No',
      thyroidConditions: existingMed?.exists() ? existingMed.data().thyroidConditions || 'No' : 'No',
      pcos: answers[8] === 'yes' ? cleanStr(details[8] || 'Yes', 120) : answers[8] || 'N/A',
      previousInjuries:
        answers[6] === 'yes' || answers[7] === 'yes'
          ? cleanStr([details[6], details[7]].filter(Boolean).join('; ') || 'Yes', 500)
          : 'None',
      allergies: answers[9] === 'yes' ? cleanStr(details[9] || 'See notes', 400) : 'None',
      updatedBy: actorUid,
      updatedAt: serverTimestamp(),
    };

    if (existingMed?.exists()) {
      await updateDoc(medRef, medData);
    } else {
      await setDoc(medRef, { ...medData, createdAt: serverTimestamp() });
    }

    const nextCurrentWeight = client.currentWeightKg || cleanWeight;
    await updateDoc(doc(db, 'clients', client.clientId), {
      heightCm: cleanHeight,
      weightKg: nextCurrentWeight,
      startingWeightKg: cleanWeight,
      currentWeightKg: nextCurrentWeight,
      healthDeclarationSummary: cleanStr(summaryText, 600),
      medicalCompleted: true,
      updatedAt: serverTimestamp(),
    });

    await syncClientRosterDoc({
      client: {
        ...client,
        startingWeightKg: cleanWeight,
        currentWeightKg: nextCurrentWeight,
      },
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `medical_records/${client.clientId}`);
  }
}

export async function acceptClientTermsAndRules(params: {
  client: ClientProfile;
  version: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'clients', params.client.clientId), {
      termsAccepted: true,
      termsAcceptedAt: new Date().toISOString(),
      termsVersion: cleanStr(params.version, 40),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `clients/${params.client.clientId}`);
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

// --- Daily Append-Only Weights & Admin Corrections ---

export async function fetchDailyWeights(params: {
  role: UserRole;
  uid: string;
  clientId?: string;
}): Promise<DailyWeightEntry[]> {
  const path = 'daily_weights';
  try {
    let q;
    if (params.role === 'client') {
      q = query(collection(db, path), where('userId', '==', params.uid), limit(180));
    } else if (params.clientId) {
      q = query(collection(db, path), where('clientId', '==', params.clientId), limit(180));
    } else {
      q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(350));
    }
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DailyWeightEntry)
      .sort((a, b) => (b.dateKey > a.dateKey ? 1 : -1));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchWeightCorrections(params: {
  role: UserRole;
  uid: string;
  clientId?: string;
}): Promise<WeightCorrectionRecord[]> {
  const path = 'weight_corrections';
  try {
    let q;
    if (params.role === 'client') {
      q = query(collection(db, path), where('clientUserId', '==', params.uid), limit(100));
    } else if (params.clientId) {
      q = query(collection(db, path), where('clientId', '==', params.clientId), limit(100));
    } else {
      q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(200));
    }
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WeightCorrectionRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface MergedWeightRow {
  entryId: string;
  clientId: string;
  clientName: string;
  dateKey: string;
  slot: 'check_in' | 'check_out';
  originalWeightKg: number;
  effectiveWeightKg: number;
  recordedTimeIST: string;
  editedByAdmin: boolean;
  correctionReason?: string;
  correctedByName?: string;
}

export function mergeDailyWeightsWithCorrections(
  entries: DailyWeightEntry[],
  corrections: WeightCorrectionRecord[],
): MergedWeightRow[] {
  const corrMap = new Map<string, WeightCorrectionRecord>();
  for (const c of corrections) {
    if (!corrMap.has(c.originalEntryId)) {
      corrMap.set(c.originalEntryId, c);
    }
  }
  return entries.map((e) => {
    const corr = corrMap.get(e.entryId);
    return {
      entryId: e.entryId,
      clientId: e.clientId,
      clientName: e.clientName,
      dateKey: e.dateKey,
      slot: e.slot,
      originalWeightKg: e.weightKg,
      effectiveWeightKg: corr ? corr.correctedWeightKg : e.weightKg,
      recordedTimeIST: e.recordedTimeIST,
      editedByAdmin: Boolean(corr),
      correctionReason: corr?.reason,
      correctedByName: corr?.correctedByName,
    };
  });
}

export async function recordDailyWeightEntry(params: {
  client: ClientProfile;
  slot: 'check_in' | 'check_out';
  weightKg: number;
  notes?: string;
}): Promise<DailyWeightEntry> {
  const { client, slot, weightKg, notes } = params;
  const cleanWeight = Number(weightKg);
  if (!Number.isFinite(cleanWeight) || cleanWeight < 15 || cleanWeight > 350) {
    throw new Error('Weight must be between 15 kg and 350 kg.');
  }

  const ctx = await apiValidateWeightWindowContext(slot);
  const entryId = `dw_${client.clientId}_${ctx.dateKey}_${slot}`;
  const docRef = doc(db, 'daily_weights', entryId);

  const existingSnap = await getDoc(docRef).catch(() => null);
  if (existingSnap?.exists()) {
    throw new Error(
      `Your ${slot === 'check_in' ? 'Morning Check-In' : 'Check-Out'} weight for today (${ctx.dateKey}) is already saved and cannot be overwritten.`,
    );
  }

  const payload: DailyWeightEntry = {
    entryId,
    clientId: client.clientId,
    userId: client.userId,
    clientName: client.fullName,
    dateKey: ctx.dateKey,
    slot,
    weightKg: Math.round(cleanWeight * 10) / 10,
    recordedTimeIST: ctx.timeIST,
    serverTimestampUtc: ctx.serverTimestampUtc,
    notes: cleanStr(notes, 300),
  };

  try {
    await setDoc(docRef, {
      ...payload,
      createdAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'clients', client.clientId), {
      weightKg: payload.weightKg,
      currentWeightKg: payload.weightKg,
      updatedAt: serverTimestamp(),
    });

    await syncClientRosterDoc({
      client: {
        ...client,
        currentWeightKg: payload.weightKg,
      },
      lastWeightDateKey: ctx.dateKey,
    });

    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `daily_weights/${entryId}`);
  }
}

export async function submitAdminWeightCorrection(params: {
  entry: DailyWeightEntry;
  client: ClientProfile;
  correctedWeightKg: number;
  reason: string;
  adminUid: string;
  adminName: string;
}): Promise<void> {
  const { entry, client, correctedWeightKg, reason, adminUid, adminName } = params;
  const cleanReason = cleanStr(reason, 300);
  if (cleanReason.length < 3) {
    throw new Error('Please enter a brief audit reason for the weight correction.');
  }
  const cleanWeight = Math.round(Number(correctedWeightKg) * 10) / 10;
  const correctionId = makeId('wcor');

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'weight_corrections', correctionId), {
      correctionId,
      originalEntryId: entry.entryId,
      clientId: entry.clientId,
      clientUserId: entry.userId,
      dateKey: entry.dateKey,
      slot: entry.slot,
      previousWeightKg: entry.weightKg,
      correctedWeightKg: cleanWeight,
      reason: cleanReason,
      correctedBy: adminUid,
      correctedByName: cleanStr(adminName, SCHEMA_LIMITS.NAME_MAX),
      createdAt: serverTimestamp(),
    });

    batch.update(doc(db, 'clients', client.clientId), {
      currentWeightKg: cleanWeight,
      weightKg: cleanWeight,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    await syncClientRosterDoc({
      client: {
        ...client,
        currentWeightKg: cleanWeight,
      },
      lastWeightDateKey: entry.dateKey,
    });

    await writeAuditLog({
      action: 'ADMIN_WEIGHT_CORRECTION',
      actorId: adminUid,
      actorRole: 'admin',
      targetId: client.clientId,
      targetName: client.fullName,
      outcome: `${entry.weightKg}kg -> ${cleanWeight}kg`,
      reason: cleanReason,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `weight_corrections/${correctionId}`);
  }
}

// --- Staff & Trainers (Unified Staff Role with Designation) ---

export async function fetchStaffList(role: UserRole, email: string): Promise<StaffMember[]> {
  const path = 'staff';
  try {
    const q =
      role === 'admin'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(150))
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

export async function provisionStaffAccountByAdmin(params: {
  fullName: string;
  staffIdCode: string;
  mobile: string;
  email: string;
  designation: 'Staff' | 'Trainer';
  permissions: StaffPermission[];
  canViewMedicalHistory: boolean;
  initialPassword: string;
  createdBy: string;
}): Promise<{ authCreated: boolean; note: string }> {
  const staffId = makeId('stf');
  const inviteId = makeId('inv');
  const normalizedEmail = cleanStr(params.email.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX);
  const cleanName = cleanStr(params.fullName, SCHEMA_LIMITS.NAME_MAX);
  const cleanCode = cleanStr(params.staffIdCode, 64);
  const cleanMobile = cleanStr(params.mobile, SCHEMA_LIMITS.PHONE_MAX);

  let createdUid = '';
  let authCreated = false;
  let note = 'Staff account & Firebase Auth credentials created.';

  if (params.initialPassword && params.initialPassword.length >= 6) {
    const tempAppName = `hf_staff_creator_${Date.now()}`;
    const secondaryApp = initializeApp(firebaseConfig, tempAppName);
    try {
      const secAuth = getAuth(secondaryApp);
      const cred = await createUserWithEmailAndPassword(
        secAuth,
        normalizedEmail,
        params.initialPassword,
      );
      await updateProfile(cred.user, { displayName: cleanName });
      await sendEmailVerification(cred.user).catch(() => {});
      createdUid = cred.user.uid;
      authCreated = true;
      await signOut(secAuth);
    } catch (authErr: unknown) {
      const msg = authErr instanceof Error ? authErr.message : String(authErr);
      if (msg.includes('auth/email-already-in-use')) {
        note =
          'Email already has a Firebase login. Created Staff invitation so they can sign in with their existing password or Google.';
      } else if (msg.includes('auth/operation-not-allowed')) {
        note =
          'Email/Password sign-in is disabled in Firebase Console. Staff invitation saved for Google Sign-In.';
      } else {
        note = `Staff invitation saved (${msg}).`;
      }
    } finally {
      await deleteApp(secondaryApp).catch(() => {});
    }
  } else {
    note = 'Staff invitation saved. Employee can claim via Google Sign-In.';
  }

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'staff', staffId), {
      staffId,
      staffIdCode: cleanCode,
      ...(createdUid ? { userId: createdUid } : {}),
      fullName: cleanName,
      email: normalizedEmail,
      mobile: cleanMobile,
      designation: params.designation,
      canViewMedicalHistory: Boolean(params.canViewMedicalHistory),
      passwordResetRequired: authCreated,
      permissions: params.permissions,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'role_invites', inviteId), {
      inviteId,
      email: normalizedEmail,
      fullName: cleanName,
      role: 'staff',
      designation: params.designation,
      staffIdCode: cleanCode,
      canViewMedicalHistory: Boolean(params.canViewMedicalHistory),
      permissions: params.permissions,
      status: authCreated ? 'claimed' : 'pending',
      createdBy: params.createdBy,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (createdUid) {
      batch.set(doc(db, 'users', createdUid), {
        uid: createdUid,
        email: normalizedEmail,
        displayName: cleanName,
        role: 'staff',
        status: 'active',
        permissions: params.permissions,
        designation: params.designation,
        staffIdCode: cleanCode,
        canViewMedicalHistory: Boolean(params.canViewMedicalHistory),
        mobile: cleanMobile,
        passwordResetRequired: true,
        inviteId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();

    await writeAuditLog({
      action: 'STAFF_ACCOUNT_CREATED',
      actorId: params.createdBy,
      actorRole: 'admin',
      targetId: staffId,
      targetName: `${cleanName} (${params.designation})`,
      outcome: authCreated ? 'CREDENTIALS_ACTIVE' : 'INVITE_PENDING',
      reason: `Medical Access: ${params.canViewMedicalHistory ? 'Yes' : 'No'}`,
    });

    return { authCreated, note };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staff/${staffId}`);
  }
}

export async function updateStaffPermissions(
  staffId: string,
  userId: string | undefined,
  permissions: StaffPermission[],
  status: 'active' | 'inactive',
  canViewMedicalHistory?: boolean,
): Promise<void> {
  try {
    const batch = writeBatch(db);
    const staffPatch: Record<string, unknown> = {
      permissions,
      status,
      updatedAt: serverTimestamp(),
    };
    if (typeof canViewMedicalHistory === 'boolean') {
      staffPatch.canViewMedicalHistory = canViewMedicalHistory;
    }
    batch.update(doc(db, 'staff', staffId), staffPatch);
    if (userId) {
      const userPatch: Record<string, unknown> = {
        permissions,
        status: status === 'active' ? 'active' : 'suspended',
        updatedAt: serverTimestamp(),
      };
      if (typeof canViewMedicalHistory === 'boolean') {
        userPatch.canViewMedicalHistory = canViewMedicalHistory;
      }
      batch.update(doc(db, 'users', userId), userPatch);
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
  await provisionStaffAccountByAdmin({
    fullName: params.fullName,
    staffIdCode: `TRN-${Date.now().toString().slice(-4)}`,
    mobile: params.mobile,
    email: params.email,
    designation: 'Trainer',
    permissions: ['clients', 'workouts', 'leave_requests', 'reviews_view'],
    canViewMedicalHistory: false,
    initialPassword: '',
    createdBy: params.createdBy || 'admin',
  });
}

// --- Membership Plans (4 Official Plans: Monthly, Quarterly, Half-Yearly, Yearly) ---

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
          p.durationType === 'six_month' ||
          p.durationType === 'yearly',
      );
    if (items.length === 0 && !includeInactive) {
      return [
        {
          planId: 'plan_monthly',
          name: '1 Month Plan (Monthly)',
          durationType: 'monthly',
          durationDays: 30,
          price: 2500,
          originalPrice: 2500,
          discountPercent: 0,
          offerLabel: 'Starter Pass',
          benefits: ['Full gym floor access', 'Cardio & strength zones', 'Daily GPS & weight tracking'],
          description: '1-month access to HiveFitness floor, strength equipment & weight analytics.',
          hiveAppDiscountEligible: true,
          isActive: true,
        },
        {
          planId: 'plan_quarterly',
          name: '3 Months Plan (Quarterly)',
          durationType: 'three_month',
          durationDays: 90,
          price: 6500,
          originalPrice: 7500,
          discountPercent: 13,
          offerLabel: 'Save ₹1,000',
          benefits: ['Group workout batches', 'Weekly progress trend', 'QR & ID Card entry'],
          description: '3-month training pass with group coaching & weekly transformation trend.',
          hiveAppDiscountEligible: true,
          isActive: true,
        },
        {
          planId: 'plan_half_yearly',
          name: '6 Months Plan (Half-Yearly)',
          durationType: 'six_month',
          durationDays: 180,
          price: 11500,
          originalPrice: 15000,
          discountPercent: 23,
          offerLabel: 'Popular Choice',
          benefits: ['Priority group coaching', 'Hold request eligible', 'Full floor access'],
          description: '6-month transformation membership with priority coaching & hold support.',
          hiveAppDiscountEligible: true,
          isActive: true,
        },
        {
          planId: 'plan_yearly',
          name: '12 Months Plan (Yearly)',
          durationType: 'yearly',
          durationDays: 365,
          price: 19999,
          originalPrice: 30000,
          discountPercent: 33,
          offerLabel: 'Best Value · 33% Off',
          benefits: ['365-day club access', 'All challenges included', 'Priority hold & extension'],
          description: 'Complete 1-year HiveFitness transformation pass with maximum savings.',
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
    const payload: Record<string, unknown> = {
      planId: plan.planId,
      name: cleanStr(plan.name, 100),
      durationType: plan.durationType,
      durationDays: Math.min(366, Math.max(1, Number(plan.durationDays) || 30)),
      price: Math.min(1000000, Math.max(0, Number(plan.price) || 0)),
      originalPrice: Math.min(1000000, Math.max(0, Number(plan.originalPrice ?? plan.price) || 0)),
      discountPercent: Math.min(100, Math.max(0, Number(plan.discountPercent) || 0)),
      offerLabel: cleanStr(plan.offerLabel, 80),
      benefits: Array.isArray(plan.benefits) ? plan.benefits.slice(0, 10) : [],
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

// --- Discount Offers & Promo Codes ---

export async function fetchDiscountOffers(includeInactive = true): Promise<DiscountOffer[]> {
  const path = 'discount_offers';
  try {
    const q = includeInactive
      ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(50))
      : query(collection(db, path), where('isActive', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as DiscountOffer);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveDiscountOffer(
  offer: Omit<DiscountOffer, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `discount_offers/${offer.offerId}`;
  try {
    const payload = {
      offerId: offer.offerId,
      code: cleanStr(offer.code.toUpperCase(), 40),
      title: cleanStr(offer.title, 120),
      description: cleanStr(offer.description, 300),
      discountPercent: Math.min(90, Math.max(1, Number(offer.discountPercent) || 10)),
      validFrom: cleanStr(offer.validFrom, 30),
      validTo: cleanStr(offer.validTo, 30),
      applicablePlanIds: offer.applicablePlanIds || [],
      isActive: Boolean(offer.isActive),
      createdBy: offer.createdBy,
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'discount_offers', offer.offerId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'discount_offers', offer.offerId), payload);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function deleteDiscountOffer(offerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'discount_offers', offerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `discount_offers/${offerId}`);
  }
}

// --- Memberships ---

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
      const pauseAccess =
        status === 'suspended' ||
        status === 'cancelled' ||
        status === 'frozen' ||
        status === 'expired';
      batch.update(doc(db, 'clients', clientId), {
        membershipStatus: status,
        ...(pauseAccess ? { entryAccessActive: false } : { entryAccessActive: true }),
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
  const {
    membership,
    payment,
    clientAgreementAccepted,
    updateClientMembershipStatus,
    sendNotification,
  } = params;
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
      promoCode: cleanStr(payment.promoCode, 40),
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
  const {
    payment,
    additionalPaid,
    transactionRef,
    notes,
    actorUid,
    actorRole,
    clientAgreementAccepted,
  } = params;
  const newPaid = Math.min(
    payment.finalAmount,
    Math.round((payment.paidAmount + additionalPaid) * 100) / 100,
  );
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
  const memberCode =
    client.memberCode && client.memberCode.trim()
      ? client.memberCode
      : generateUniqueMemberCode();
  const qrCodeToken =
    client.qrCodeToken && client.qrCodeToken.length >= 8
      ? client.qrCodeToken
      : generateQrSecretToken();

  const acceptanceRecord: AgreementAcceptanceRecord = {
    acceptanceId,
    clientId: client.clientId,
    memberCode,
    userId: client.userId || '',
    memberFullName: client.fullName,
    mobileNumber: client.mobile,
    membershipPlan: membershipPlanName || client.currentPlanName || '1 Month Plan (Monthly)',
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

    batch.set(doc(db, 'agreement_acceptances', acceptanceId), {
      ...acceptanceRecord,
      createdAt: serverTimestamp(),
    });

    const allowFullEntry = Boolean(paymentConfirmed);

    batch.update(doc(db, 'clients', client.clientId), {
      memberCode,
      qrCodeToken,
      qrActive: allowFullEntry,
      mobileVerificationActive: allowFullEntry,
      termsAccepted: true,
      termsAcceptedAt: ctx.serverTimestampUtc,
      termsVersion: agreement.version,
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

    if (membershipId) {
      batch.update(doc(db, 'memberships', membershipId), {
        memberCode,
        status: allowFullEntry ? 'active' : 'pending',
        updatedAt: serverTimestamp(),
      });
    }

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

    if (client.userId) {
      const ntfAgr = makeId('ntf');
      batch.set(doc(db, 'notifications', ntfAgr), {
        notificationId: ntfAgr,
        targetUserId: client.userId,
        targetRole: 'client',
        category: 'agreement',
        title: `Membership Agreement Accepted (${agreement.version})`,
        message: `Member ID ${memberCode} activated on ${ctx.acceptanceDateIST} at ${ctx.acceptanceTimeIST} IST.`,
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
          message: `Your HiveFitness Physical ID Card & QR Pass for ${membershipPlanName} (valid until ${expiryDate}) are now active.`,
          isRead: false,
          createdBy: actorUid,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    if (client.userId) {
      await syncClientRosterDoc({
        client: {
          ...client,
          memberCode,
          membershipStatus: allowFullEntry ? 'active' : 'pending',
        },
      }).catch(() => {});
    }

    await writeAuditLog({
      action: 'AGREEMENT_ACCEPTED_AND_ACTIVATED',
      actorId: actorUid,
      actorRole,
      targetId: client.clientId,
      targetName: `${client.fullName} (${memberCode})`,
      method: 'digital_signature',
      outcome: allowFullEntry
        ? 'ENTRY_CREDENTIALS_ACTIVATED'
        : 'AGREEMENT_RECORDED_PAYMENT_PENDING',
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

// --- Client Attendance (GPS Self Check-In/Out + Reception Check-In/Out) ---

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

export async function recordClientGpsCheckIn(params: {
  client: ClientProfile;
  lat: number;
  lng: number;
  accuracyMeters?: number;
}): Promise<AttendanceRecord & { distanceMeters: number; allowedRadiusMeters: number }> {
  const { client, lat, lng, accuracyMeters } = params;
  const serverRes = await apiValidateClientGpsCheckIn({
    clientId: client.clientId,
    lat,
    lng,
    accuracyMeters,
  });

  const existingQ = query(
    collection(db, 'attendance'),
    where('userId', '==', client.userId),
    limit(20),
  );
  const existingSnap = await getDocs(existingQ);
  const todayRecords = existingSnap.docs
    .map((d) => d.data() as AttendanceRecord)
    .filter((r) => r.dateKey === serverRes.dateKey);

  if (todayRecords.some((r) => r.status === 'checked_in')) {
    throw new Error(`You are already checked in today (${serverRes.dateKey}). Please check out first.`);
  }

  const attendanceId = makeId('att');
  const record: AttendanceRecord = {
    attendanceId,
    clientId: client.clientId,
    memberCode: client.memberCode || '',
    userId: client.userId,
    clientName: client.fullName,
    dateKey: serverRes.dateKey,
    checkInTime: serverRes.checkInTime,
    checkInMethod: 'gps',
    gpsVerified: true,
    gpsLat: lat,
    gpsLng: lng,
    distanceMeters: serverRes.distanceMeters,
    reason: `GPS Verified (${serverRes.distanceMeters}m from gym)`,
    resultStatus: 'Entry Allowed',
    status: 'checked_in',
    verifiedBy: client.userId,
    qrVerified: false,
  };

  try {
    await setDoc(doc(db, 'attendance', attendanceId), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await syncClientRosterDoc({
      client,
      attendanceStatus: 'checked_in',
    }).catch(() => {});
    return {
      ...record,
      distanceMeters: serverRes.distanceMeters,
      allowedRadiusMeters: serverRes.allowedRadiusMeters,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `attendance/${attendanceId}`);
  }
}

export async function recordClientGpsCheckOut(params: {
  client: ClientProfile;
  openRecord: AttendanceRecord;
  lat: number;
  lng: number;
}): Promise<AttendanceRecord & { distanceMeters: number; allowedRadiusMeters: number }> {
  const { client, openRecord, lat, lng } = params;
  const serverRes = await apiValidateClientGpsCheckOut({
    clientId: client.clientId,
    lat,
    lng,
  });

  try {
    await updateDoc(doc(db, 'attendance', openRecord.attendanceId), {
      checkOutTime: serverRes.checkOutTime,
      checkOutLat: lat,
      checkOutLng: lng,
      checkOutDistanceMeters: serverRes.distanceMeters,
      status: 'checked_out',
      updatedAt: serverTimestamp(),
    });
    await syncClientRosterDoc({
      client,
      attendanceStatus: 'checked_out',
    }).catch(() => {});
    return {
      ...openRecord,
      checkOutTime: serverRes.checkOutTime,
      checkOutLat: lat,
      checkOutLng: lng,
      checkOutDistanceMeters: serverRes.distanceMeters,
      status: 'checked_out',
      distanceMeters: serverRes.distanceMeters,
      allowedRadiusMeters: serverRes.allowedRadiusMeters,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `attendance/${openRecord.attendanceId}`);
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
    await syncClientRosterDoc({ client, attendanceStatus: 'checked_out' }).catch(() => {});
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
        title: 'HiveFitness Check-In Confirmed',
        message: `Entry Allowed on ${dateKey} at ${timeStr} IST (${method.replace('_', ' ').toUpperCase()}).`,
        isRead: false,
        createdBy: staffUid,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await syncClientRosterDoc({ client, attendanceStatus: 'checked_in' }).catch(() => {});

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

// --- Leave, Permission, Membership Hold & Extension Requests ---

export async function fetchLeavePermissionRequests(params: {
  role: UserRole;
  uid: string;
}): Promise<LeavePermissionRequest[]> {
  const path = 'leave_permission_requests';
  try {
    const q =
      params.role === 'admin'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(250))
        : params.role === 'staff'
          ? query(collection(db, path), where('requesterRole', '==', 'client'), limit(150))
          : query(collection(db, path), where('requesterUserId', '==', params.uid), limit(80));
    const snap = await getDocs(q);
    let rows = snap.docs.map((d) => d.data() as LeavePermissionRequest);
    if (params.role === 'staff') {
      const ownSnap = await getDocs(
        query(collection(db, path), where('requesterUserId', '==', params.uid), limit(80)),
      );
      const map = new Map<string, LeavePermissionRequest>();
      rows.forEach((r) => map.set(r.requestId, r));
      ownSnap.docs.forEach((d) => {
        const r = d.data() as LeavePermissionRequest;
        map.set(r.requestId, r);
      });
      rows = Array.from(map.values());
    }
    return rows.sort((a, b) => (b.fromDate > a.fromDate ? 1 : -1));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitLeavePermissionRequest(
  req: Omit<LeavePermissionRequest, 'requestId' | 'status' | 'createdAt' | 'updatedAt'>,
): Promise<LeavePermissionRequest> {
  const requestId = makeId('lpr');
  const full: LeavePermissionRequest = {
    ...req,
    requestId,
    requesterName: cleanStr(req.requesterName, SCHEMA_LIMITS.NAME_MAX),
    requesterCode: cleanStr(req.requesterCode, 64),
    durationLabel: cleanStr(req.durationLabel, 80),
    reason: cleanStr(req.reason, 600),
    status: 'pending',
  };
  try {
    await setDoc(doc(db, 'leave_permission_requests', requestId), {
      ...full,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (req.requesterRole === 'client') {
      await updateDoc(doc(db, 'client_roster', req.requesterProfileId), {
        leaveStatus: 'pending_request',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    return full;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leave_permission_requests/${requestId}`);
  }
}

export async function reviewLeavePermissionRequest(params: {
  request: LeavePermissionRequest;
  decision: 'approved' | 'rejected';
  adminRemarks: string;
  adminUid: string;
}): Promise<void> {
  const { request, decision, adminRemarks, adminUid } = params;
  const path = `leave_permission_requests/${request.requestId}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'leave_permission_requests', request.requestId), {
      status: decision,
      adminRemarks: cleanStr(adminRemarks, 400),
      reviewedBy: adminUid,
      reviewedAt: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });

    if (request.requesterRole === 'client') {
      const nextLeaveStatus: ClientRosterItem['leaveStatus'] =
        decision === 'approved'
          ? request.requestType === 'membership_hold'
            ? 'on_hold'
            : request.requestType === 'client_leave'
              ? 'on_leave'
              : 'active'
          : 'active';

      batch.update(doc(db, 'client_roster', request.requesterProfileId), {
        leaveStatus: nextLeaveStatus,
        ...(decision === 'approved' && request.requestType === 'membership_hold'
          ? { membershipStatus: 'frozen' }
          : {}),
        updatedAt: serverTimestamp(),
      });

      if (decision === 'approved' && request.requestType === 'membership_hold') {
        batch.update(doc(db, 'clients', request.requesterProfileId), {
          membershipStatus: 'frozen',
          entryAccessActive: false,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const notifId = makeId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      targetUserId: request.requesterUserId,
      targetRole: request.requesterRole,
      category: 'leave',
      title: `Request ${decision === 'approved' ? 'Approved' : 'Rejected'}`,
      message: `${request.requestType.replace(/_/g, ' ').toUpperCase()} (${request.fromDate} to ${request.toDate}) was ${decision}. ${adminRemarks ? `Note: ${adminRemarks}` : ''}`,
      isRead: false,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    await writeAuditLog({
      action: `REQUEST_${decision.toUpperCase()}`,
      actorId: adminUid,
      actorRole: 'admin',
      targetId: request.requesterProfileId,
      targetName: request.requesterName,
      outcome: decision.toUpperCase(),
      reason: adminRemarks || request.requestType,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Reviews & Complaints ---

export async function fetchReviewsComplaints(params: {
  role: UserRole;
  uid: string;
}): Promise<ReviewComplaintItem[]> {
  const path = 'reviews_complaints';
  try {
    const q =
      params.role === 'admin' || params.role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
        : query(collection(db, path), where('userId', '==', params.uid), limit(80));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ReviewComplaintItem);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function submitReviewOrComplaint(
  item: Omit<ReviewComplaintItem, 'itemId' | 'status' | 'createdAt' | 'updatedAt'>,
): Promise<ReviewComplaintItem> {
  const itemId = makeId('rvc');
  const full: ReviewComplaintItem = {
    ...item,
    itemId,
    subject: cleanStr(item.subject, 140),
    message: cleanStr(item.message, 1000),
    status: 'open',
  };
  try {
    const payload: Record<string, unknown> = {
      itemId,
      clientId: item.clientId,
      userId: item.userId,
      clientName: cleanStr(item.clientName, SCHEMA_LIMITS.NAME_MAX),
      type: item.type,
      subject: full.subject,
      message: full.message,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof item.rating === 'number' && item.rating >= 1 && item.rating <= 5) {
      payload.rating = item.rating;
    }
    await setDoc(doc(db, 'reviews_complaints', itemId), payload);
    return full;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reviews_complaints/${itemId}`);
  }
}

export async function adminReplyReviewComplaint(params: {
  item: ReviewComplaintItem;
  status: ReviewComplaintItem['status'];
  adminReply: string;
  adminUid: string;
}): Promise<void> {
  const { item, status, adminReply, adminUid } = params;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reviews_complaints', item.itemId), {
      status,
      adminReply: cleanStr(adminReply, 800),
      repliedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    const notifId = makeId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      notificationId: notifId,
      targetUserId: item.userId,
      targetRole: 'client',
      category: 'complaint',
      title: `HiveFitness Response: ${item.subject}`,
      message: `${status.replace('_', ' ').toUpperCase()}: ${adminReply}`,
      isRead: false,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reviews_complaints/${item.itemId}`);
  }
}

// --- Flexible Multi-Member Workout Batches & Group Sessions ---

export async function fetchWorkoutBatches(): Promise<WorkoutBatch[]> {
  const path = 'workout_batches';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(120)));
    return snap.docs.map((d) => d.data() as WorkoutBatch);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveWorkoutBatch(
  batchItem: Omit<WorkoutBatch, 'createdAt' | 'updatedAt'>,
  isNew: boolean,
): Promise<void> {
  const path = `workout_batches/${batchItem.batchId}`;
  try {
    const payload = {
      ...batchItem,
      title: cleanStr(batchItem.title, 140),
      category: cleanStr(batchItem.category, 80),
      scheduleTime: cleanStr(batchItem.scheduleTime, 80),
      participantIds: batchItem.participantIds.slice(0, 50),
      participantNames: batchItem.participantNames.slice(0, 50),
      coachName: cleanStr(batchItem.coachName, SCHEMA_LIMITS.NAME_MAX),
      notes: cleanStr(batchItem.notes, 600),
      updatedAt: serverTimestamp(),
    };
    if (isNew) {
      await setDoc(doc(db, 'workout_batches', batchItem.batchId), {
        ...payload,
        createdAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'workout_batches', batchItem.batchId), payload);
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
  }
}

export async function fetchWorkoutSessions(): Promise<WorkoutSessionRecord[]> {
  const path = 'workout_sessions';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(120)));
    return snap.docs.map((d) => d.data() as WorkoutSessionRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function recordWorkoutSession(
  session: Omit<WorkoutSessionRecord, 'sessionId' | 'createdAt'>,
): Promise<WorkoutSessionRecord> {
  const sessionId = makeId('wses');
  const full: WorkoutSessionRecord = {
    ...session,
    sessionId,
    batchTitle: cleanStr(session.batchTitle, 140),
    summary: cleanStr(session.summary, 600),
    conductedByName: cleanStr(session.conductedByName, SCHEMA_LIMITS.NAME_MAX),
    presentClientIds: session.presentClientIds.slice(0, 50),
    presentClientNames: session.presentClientNames.slice(0, 50),
  };
  try {
    await setDoc(doc(db, 'workout_sessions', sessionId), {
      ...full,
      createdAt: serverTimestamp(),
    });
    return full;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `workout_sessions/${sessionId}`);
  }
}

// --- Workout Plans, Videos & Progress ---

export async function fetchWorkoutPlans(params: {
  role: UserRole;
  uid: string;
}): Promise<WorkoutPlan[]> {
  const path = 'workout_plans';
  try {
    const q =
      params.role === 'admin' || params.role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(120))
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
      role === 'admin' || role === 'staff'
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
}): Promise<FitnessProgress[]> {
  const path = 'fitness_progress';
  try {
    const q =
      params.role === 'admin' || params.role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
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

// --- Follow-Ups, Notifications ---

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
      role === 'admin'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(100))
        : role === 'staff'
          ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(80))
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

// --- Staff & Trainer Server-Time Attendance ---

export async function fetchStaffAttendance(role: UserRole, uid: string): Promise<StaffAttendanceRecord[]> {
  const path = 'staff_attendance';
  try {
    const q =
      role === 'admin'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
        : query(collection(db, path), where('userId', '==', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as StaffAttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function recordStaffServerCheckIn(params: {
  staffId: string;
  userId: string;
  staffName: string;
  designation: string;
}): Promise<StaffAttendanceRecord> {
  const serverCtx = await apiGetStaffAttendanceServerContext();
  const recordId = makeId('satt');
  const record: StaffAttendanceRecord = {
    recordId,
    staffId: params.staffId,
    userId: params.userId,
    staffName: cleanStr(params.staffName, SCHEMA_LIMITS.NAME_MAX),
    designation: cleanStr(params.designation || 'Staff', 80),
    dateKey: serverCtx.dateKey,
    recordType: 'shift',
    checkInTime: serverCtx.timeIST,
    hoursWorked: 0,
    status: 'present',
  };
  try {
    await setDoc(doc(db, 'staff_attendance', recordId), {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return record;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `staff_attendance/${recordId}`);
  }
}

export async function recordStaffServerCheckOut(params: {
  record: StaffAttendanceRecord;
  checkInEpochFallbackMs?: number;
}): Promise<{ checkOutTime: string; hoursWorked: number }> {
  const serverCtx = await apiGetStaffAttendanceServerContext();
  const createdMs =
    params.checkInEpochFallbackMs ||
    Date.now() - 3600 * 1000;
  const elapsedHours = Math.max(0.1, Math.round(((serverCtx.epochMs - createdMs) / 3600000) * 100) / 100);
  const hoursWorked = Math.min(24, elapsedHours);

  try {
    await updateDoc(doc(db, 'staff_attendance', params.record.recordId), {
      checkOutTime: serverCtx.timeIST,
      hoursWorked,
      status: 'checked_out',
      updatedAt: serverTimestamp(),
    });
    return { checkOutTime: serverCtx.timeIST, hoursWorked };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff_attendance/${params.record.recordId}`);
  }
}

export async function adminCorrectStaffAttendance(params: {
  record: StaffAttendanceRecord;
  checkInTime: string;
  checkOutTime: string;
  hoursWorked: number;
  status: StaffAttendanceRecord['status'];
  reason: string;
  adminUid: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'staff_attendance', params.record.recordId), {
      checkInTime: cleanStr(params.checkInTime, 40),
      checkOutTime: cleanStr(params.checkOutTime, 40),
      hoursWorked: Math.min(24, Math.max(0, Number(params.hoursWorked) || 0)),
      status: params.status,
      correctedByAdmin: params.adminUid,
      correctionReason: cleanStr(params.reason, 240),
      updatedAt: serverTimestamp(),
    });
    await writeAuditLog({
      action: 'STAFF_ATTENDANCE_CORRECTED',
      actorId: params.adminUid,
      actorRole: 'admin',
      targetId: params.record.staffId,
      targetName: params.record.staffName,
      outcome: params.status.toUpperCase(),
      reason: params.reason,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `staff_attendance/${params.record.recordId}`);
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

// --- Audited Expenses & Revenue Ledger ---

export async function fetchExpenses(): Promise<ExpenseRecord[]> {
  const path = 'expenses';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => d.data() as ExpenseRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveExpense(
  expense: Omit<ExpenseRecord, 'createdAt' | 'updatedAt'>,
  actorEmail = 'admin',
  auditReason = 'Recorded daily expense',
): Promise<void> {
  try {
    const auditId = makeId('faud');
    const batch = writeBatch(db);
    batch.set(doc(db, 'expenses', expense.expenseId), {
      ...expense,
      title: cleanStr(expense.title, 140),
      category: cleanStr(expense.category, 60),
      notes: cleanStr(expense.notes, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'financial_audit_logs', auditId), {
      auditId,
      entityType: 'expense',
      entityId: expense.expenseId,
      action: 'create',
      newAmount: expense.amount,
      title: cleanStr(expense.title, 140),
      reason: cleanStr(auditReason, 300),
      actorId: expense.recordedBy,
      actorEmail: cleanStr(actorEmail, SCHEMA_LIMITS.EMAIL_MAX),
      dateKey: todayDateKey(),
      timeIST: nowTimeIST(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `expenses/${expense.expenseId}`);
  }
}

export async function updateExpenseWithAudit(params: {
  previous: ExpenseRecord;
  title: string;
  category: string;
  amount: number;
  dateKey: string;
  notes: string;
  reason: string;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const { previous, title, category, amount, dateKey, notes, reason, actorId, actorEmail } = params;
  const auditId = makeId('faud');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'expenses', previous.expenseId), {
      title: cleanStr(title, 140),
      category: cleanStr(category, 60),
      amount: Math.max(0, Number(amount) || 0),
      dateKey,
      notes: cleanStr(notes, 300),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'financial_audit_logs', auditId), {
      auditId,
      entityType: 'expense',
      entityId: previous.expenseId,
      action: 'update',
      previousAmount: previous.amount,
      newAmount: Math.max(0, Number(amount) || 0),
      title: cleanStr(title, 140),
      reason: cleanStr(reason, 300),
      actorId,
      actorEmail: cleanStr(actorEmail, SCHEMA_LIMITS.EMAIL_MAX),
      dateKey: todayDateKey(),
      timeIST: nowTimeIST(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `expenses/${previous.expenseId}`);
  }
}

export async function deleteExpenseWithAudit(params: {
  expense: ExpenseRecord;
  reason: string;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const { expense, reason, actorId, actorEmail } = params;
  const auditId = makeId('faud');
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'expenses', expense.expenseId));
    batch.set(doc(db, 'financial_audit_logs', auditId), {
      auditId,
      entityType: 'expense',
      entityId: expense.expenseId,
      action: 'delete',
      previousAmount: expense.amount,
      title: cleanStr(expense.title, 140),
      reason: cleanStr(reason, 300),
      actorId,
      actorEmail: cleanStr(actorEmail, SCHEMA_LIMITS.EMAIL_MAX),
      dateKey: todayDateKey(),
      timeIST: nowTimeIST(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `expenses/${expense.expenseId}`);
  }
}

export async function fetchRevenueRecords(): Promise<RevenueRecord[]> {
  const path = 'revenue_records';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => d.data() as RevenueRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveRevenueRecord(
  revenue: Omit<RevenueRecord, 'createdAt' | 'updatedAt'>,
  actorEmail: string,
  auditReason = 'Recorded other revenue',
): Promise<void> {
  const auditId = makeId('faud');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'revenue_records', revenue.revenueId), {
      ...revenue,
      title: cleanStr(revenue.title, 140),
      category: cleanStr(revenue.category, 60),
      notes: cleanStr(revenue.notes, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'financial_audit_logs', auditId), {
      auditId,
      entityType: 'revenue',
      entityId: revenue.revenueId,
      action: 'create',
      newAmount: revenue.amount,
      title: cleanStr(revenue.title, 140),
      reason: cleanStr(auditReason, 300),
      actorId: revenue.recordedBy,
      actorEmail: cleanStr(actorEmail, SCHEMA_LIMITS.EMAIL_MAX),
      dateKey: todayDateKey(),
      timeIST: nowTimeIST(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `revenue_records/${revenue.revenueId}`);
  }
}

export async function updateRevenueWithAudit(params: {
  previous: RevenueRecord;
  title: string;
  category: string;
  amount: number;
  paymentMethod?: RevenueRecord['paymentMethod'];
  dateKey: string;
  notes: string;
  reason: string;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const { previous, title, category, amount, paymentMethod, dateKey, notes, reason, actorId, actorEmail } =
    params;
  const auditId = makeId('faud');
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'revenue_records', previous.revenueId), {
      title: cleanStr(title, 140),
      category: cleanStr(category, 60),
      amount: Math.max(0, Number(amount) || 0),
      ...(paymentMethod ? { paymentMethod } : {}),
      dateKey,
      notes: cleanStr(notes, 300),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'financial_audit_logs', auditId), {
      auditId,
      entityType: 'revenue',
      entityId: previous.revenueId,
      action: 'update',
      previousAmount: previous.amount,
      newAmount: Math.max(0, Number(amount) || 0),
      title: cleanStr(title, 140),
      reason: cleanStr(reason, 300),
      actorId,
      actorEmail: cleanStr(actorEmail, SCHEMA_LIMITS.EMAIL_MAX),
      dateKey: todayDateKey(),
      timeIST: nowTimeIST(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `revenue_records/${previous.revenueId}`);
  }
}

export async function deleteRevenueWithAudit(params: {
  revenue: RevenueRecord;
  reason: string;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const { revenue, reason, actorId, actorEmail } = params;
  const auditId = makeId('faud');
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'revenue_records', revenue.revenueId));
    batch.set(doc(db, 'financial_audit_logs', auditId), {
      auditId,
      entityType: 'revenue',
      entityId: revenue.revenueId,
      action: 'delete',
      previousAmount: revenue.amount,
      title: cleanStr(revenue.title, 140),
      reason: cleanStr(reason, 300),
      actorId,
      actorEmail: cleanStr(actorEmail, SCHEMA_LIMITS.EMAIL_MAX),
      dateKey: todayDateKey(),
      timeIST: nowTimeIST(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `revenue_records/${revenue.revenueId}`);
  }
}

export async function fetchFinancialAuditLogs(): Promise<FinancialAuditLogRecord[]> {
  const path = 'financial_audit_logs';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(200)));
    return snap.docs.map((d) => d.data() as FinancialAuditLogRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
