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
import { apiVerifyUserRole } from './api';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
  storage,
} from './firebase';
import {
  type AppSettings,
  type AttendanceRecord,
  type ClientMembership,
  type ClientProfile,
  type ExpenseRecord,
  type FitnessProgress,
  type FollowUpRecord,
  type MedicalRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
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
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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

export async function uploadMediaFile(folder: string, file: File): Promise<string> {
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storageRef = ref(storage, `${folder}/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file);
  return getDownloadURL(storageRef);
}

// --- User & Role Provisioning (Strict 3-Role RBAC: admin | client | staff) ---

const ROLE_DISPLAY_NAME: Record<UserRole, string> = {
  admin: 'Admin',
  client: 'Client',
  staff: 'Staff',
};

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
        error: 'This account is suspended. Contact the HIVE FITNESS Administrator.',
      };
    }
    if (existing.role !== 'admin' && existing.role !== 'client' && existing.role !== 'staff') {
      return {
        profile: null,
        error: 'This account role is not permitted. Only Admin, Client, and Staff portals are active.',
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
    // 1. Server-side role verification BEFORE any provisioning or session grant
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
          error: 'This account is suspended. Contact the HIVE FITNESS Administrator.',
        };
      }
      if (existingProfile.role !== 'admin' && existingProfile.role !== 'client' && existingProfile.role !== 'staff') {
        return {
          profile: existingProfile as UserProfile,
          error: 'This account does not have an active Admin, Client, or Staff role.',
        };
      }
      // Strict 1:1 portal match — never allow Admin in Client/Staff or vice versa
      if (existingProfile.role !== requestedPortalRole) {
        const actualLabel = ROLE_DISPLAY_NAME[existingProfile.role];
        const targetLabel = ROLE_DISPLAY_NAME[requestedPortalRole];
        return {
          profile: existingProfile,
          error: `${actualLabel} credentials cannot be used in the ${targetLabel} login portal. Use ${actualLabel} Login instead.`,
        };
      }
      return { profile: existingProfile };
    }

    // Bootstrapped Admin — strictly restricted to Admin Login portal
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
        displayName: cleanStr(displayName || 'HIVE Admin', SCHEMA_LIMITS.NAME_MAX),
        role: 'admin',
        status: 'active',
        permissions: ['clients', 'memberships', 'payments', 'attendance', 'follow_ups', 'notifications'],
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
        displayName: cleanStr(displayName || 'HIVE Admin', SCHEMA_LIMITS.NAME_MAX),
        role: 'admin',
        status: 'active',
        permissions: ['clients', 'memberships', 'payments', 'attendance', 'follow_ups', 'notifications'],
      };
      await setDoc(userRef, {
        ...grantedAdmin,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return { profile: grantedAdmin };
    }

    // Staff portal — requires pending 'staff' invite
    if (requestedPortalRole === 'staff') {
      const invitesQ = query(
        collection(db, 'role_invites'),
        where('email', '==', normalizedEmail),
        limit(10),
      );
      const inviteSnap = await getDocs(invitesQ);
      const pendingInvite = inviteSnap.docs
        .map((d) => d.data() as RoleInvite)
        .find((inv) => inv.status === 'pending' && inv.role === 'staff');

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
          error: `No active Staff invitation found for ${email}. Ask the Admin to invite you in Staff Management.`,
        };
      }

      const newUser: UserProfile = {
        uid,
        email: cleanStr(email, SCHEMA_LIMITS.EMAIL_MAX),
        displayName: cleanStr(displayName || pendingInvite.fullName, SCHEMA_LIMITS.NAME_MAX),
        role: 'staff',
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

      const staffSnap = await getDocs(
        query(collection(db, 'staff'), where('email', '==', normalizedEmail), limit(5)),
      );
      for (const sDoc of staffSnap.docs) {
        await updateDoc(doc(db, 'staff', sDoc.id), {
          userId: uid,
          updatedAt: serverTimestamp(),
        });
      }

      return { profile: newUser };
    }

    // Client portal — ensure email does not belong to a staff invitation
    const clientInviteCheck = await getDocs(
      query(collection(db, 'role_invites'), where('email', '==', normalizedEmail), limit(5)),
    );
    const hasStaffInvite = clientInviteCheck.docs
      .map((d) => d.data() as RoleInvite)
      .some((inv) => (inv.status === 'pending' || inv.status === 'claimed') && inv.role === 'staff');

    if (hasStaffInvite) {
      return {
        profile: {
          uid,
          email,
          displayName,
          role: 'staff',
          status: 'active',
          permissions: [],
        },
        error: 'Staff credentials cannot be used in the Client login portal. Use Staff Login instead.',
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

// --- App Settings ---

export async function fetchAppSettings(): Promise<AppSettings> {
  const path = 'app_settings/global';
  try {
    const snap = await getDoc(doc(db, 'app_settings', 'global'));
    if (snap.exists()) {
      return snap.data() as AppSettings;
    }
    return {
      settingId: 'global',
      gymName: 'HIVE FITNESS',
      hiveAppDiscountPercent: 10,
      currencyCode: 'INR',
      expiryReminderDays: 7,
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
    await setDoc(doc(db, 'app_settings', 'global'), {
      settingId: 'global',
      gymName: cleanStr(settings.gymName, 100) || 'HIVE FITNESS',
      hiveAppDiscountPercent: Math.min(50, Math.max(0, Number(settings.hiveAppDiscountPercent) || 10)),
      currencyCode: cleanStr(settings.currencyCode, 8) || 'INR',
      expiryReminderDays: Math.min(90, Math.max(1, Number(settings.expiryReminderDays) || 7)),
      allowClientSelfRegistration: Boolean(settings.allowClientSelfRegistration),
      updatedBy: settings.updatedBy,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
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
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
        : query(collection(db, path), where('userId', '==', params.uid), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ClientProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveClientAndMedical(params: {
  client: Omit<ClientProfile, 'createdAt' | 'updatedAt'>;
  medical: Omit<MedicalRecord, 'createdAt' | 'updatedAt'>;
  isNew: boolean;
}): Promise<void> {
  const { client, medical, isNew } = params;
  const path = `clients/${client.clientId}`;
  try {
    const clientPayload: Record<string, unknown> = {
      clientId: client.clientId,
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
      heightCm: Math.min(300, Math.max(30, Number(client.heightCm) || 170)),
      weightKg: Math.min(400, Math.max(10, Number(client.weightKg) || 70)),
      fitnessGoal: cleanStr(client.fitnessGoal, 200),
      assignedTrainerId: cleanStr(client.assignedTrainerId, 128),
      assignedTrainerEmail: cleanStr(client.assignedTrainerEmail?.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX),
      assignedTrainerName: cleanStr(client.assignedTrainerName, SCHEMA_LIMITS.NAME_MAX),
      qrCodeToken: cleanStr(client.qrCodeToken, 256),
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

    if (isNew) {
      const batch = writeBatch(db);
      batch.set(doc(db, 'clients', client.clientId), {
        ...clientPayload,
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'medical_records', medical.clientId), {
        ...medicalPayload,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
    } else {
      await updateDoc(doc(db, 'clients', client.clientId), clientPayload);
      const medSnap = await getDoc(doc(db, 'medical_records', medical.clientId));
      if (medSnap.exists()) {
        await updateDoc(doc(db, 'medical_records', medical.clientId), medicalPayload);
      } else {
        await setDoc(doc(db, 'medical_records', medical.clientId), {
          ...medicalPayload,
          createdAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, path);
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
}): Promise<void> {
  const trainerId = makeId('trn');
  const normalizedEmail = cleanStr(params.email.toLowerCase(), SCHEMA_LIMITS.EMAIL_MAX);
  try {
    await setDoc(doc(db, 'trainers', trainerId), {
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
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `trainers/${trainerId}`);
  }
}

// --- Membership Plans & Memberships ---

export async function fetchMembershipPlans(includeInactive: boolean): Promise<MembershipPlan[]> {
  const path = 'membership_plans';
  try {
    const q = includeInactive
      ? query(collection(db, path), orderBy('price', 'asc'), limit(50))
      : query(collection(db, path), where('isActive', '==', true), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as MembershipPlan);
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
      durationDays: Math.min(3650, Math.max(1, Number(plan.durationDays) || 30)),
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
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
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
      batch.update(doc(db, 'clients', clientId), {
        membershipStatus: status,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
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
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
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
  updateClientMembershipStatus: boolean;
  sendNotification: boolean;
}): Promise<{ paymentId: string; membershipId: string }> {
  const { membership, payment, updateClientMembershipStatus, sendNotification } = params;
  const paymentId = `pay_${membership.membershipId}`;
  const path = `payments/${paymentId}`;

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'memberships', membership.membershipId), {
      ...membership,
      freezeReason: cleanStr(membership.freezeReason, 200),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'payments', paymentId), {
      ...payment,
      paymentId,
      membershipId: membership.membershipId,
      razorpayOrderId: cleanStr(payment.razorpayOrderId, 128),
      razorpayPaymentId: cleanStr(payment.razorpayPaymentId, 128),
      notes: cleanStr(payment.notes, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (updateClientMembershipStatus) {
      batch.update(doc(db, 'clients', membership.clientId), {
        membershipStatus: membership.status,
        updatedAt: serverTimestamp(),
      });
    }

    if (sendNotification && membership.userId) {
      const notifId = makeId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        notificationId: notifId,
        targetUserId: membership.userId,
        targetRole: 'client',
        category: payment.status === 'completed' ? 'payment_success' : 'payment_pending',
        title:
          payment.status === 'completed'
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

export async function recordStandalonePayment(
  payment: Omit<PaymentRecord, 'createdAt' | 'updatedAt'>,
): Promise<void> {
  const path = `payments/${payment.paymentId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'payments', payment.paymentId), {
      ...payment,
      membershipId: cleanStr(payment.membershipId, 128),
      razorpayOrderId: cleanStr(payment.razorpayOrderId, 128),
      razorpayPaymentId: cleanStr(payment.razorpayPaymentId, 128),
      notes: cleanStr(payment.notes, 300),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (payment.membershipId && payment.status === 'completed') {
      batch.update(doc(db, 'memberships', payment.membershipId), {
        status: payment.balanceAfter <= 0 ? 'active' : 'pending',
        paidAmount: payment.finalAmount - payment.balanceAfter,
        balanceDue: payment.balanceAfter,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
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

// --- QR Attendance ---

export async function fetchAttendanceRecords(role: UserRole, uid: string): Promise<AttendanceRecord[]> {
  const path = 'attendance';
  try {
    const q =
      role === 'admin' || role === 'staff'
        ? query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
        : query(collection(db, path), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AttendanceRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function processClientQrScan(params: {
  clientId: string;
  qrCodeToken: string;
  verifiedBy: string;
}): Promise<{
  action: 'checked_in' | 'checked_out';
  clientName: string;
  record: AttendanceRecord;
}> {
  const { clientId, qrCodeToken, verifiedBy } = params;
  const clientSnap = await getDoc(doc(db, 'clients', clientId));
  if (!clientSnap.exists()) {
    throw new Error('Client record not found for scanned QR code.');
  }
  const client = clientSnap.data() as ClientProfile;
  if (client.qrCodeToken !== qrCodeToken) {
    throw new Error('QR token mismatch. This QR card may have been revoked.');
  }
  if (client.membershipStatus === 'cancelled' || client.membershipStatus === 'frozen') {
    throw new Error(`Check-in blocked: membership status is ${client.membershipStatus.toUpperCase()}.`);
  }

  const dateKey = todayDateKey();
  const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  // Check existing attendance for today to prevent duplicate check-ins
  const todayQ = query(
    collection(db, 'attendance'),
    where('clientId', '==', client.clientId),
    limit(20),
  );
  const existingSnap = await getDocs(todayQ);
  const todayRecords = existingSnap.docs
    .map((d) => d.data() as AttendanceRecord)
    .filter((r) => r.dateKey === dateKey);

  const openSession = todayRecords.find((r) => r.status === 'checked_in');
  if (openSession) {
    // Check out the open session
    await updateDoc(doc(db, 'attendance', openSession.attendanceId), {
      checkOutTime: timeStr,
      status: 'checked_out',
      updatedAt: serverTimestamp(),
    });
    return {
      action: 'checked_out',
      clientName: client.fullName,
      record: { ...openSession, checkOutTime: timeStr, status: 'checked_out' },
    };
  }

  if (todayRecords.some((r) => r.status === 'checked_out')) {
    throw new Error(`${client.fullName} has already completed check-in and check-out for ${dateKey}. Duplicate check-ins are blocked.`);
  }

  const attendanceId = makeId('att');
  const newRecord: AttendanceRecord = {
    attendanceId,
    clientId: client.clientId,
    userId: client.userId || '',
    clientName: client.fullName,
    dateKey,
    checkInTime: timeStr,
    status: 'checked_in',
    verifiedBy,
    qrVerified: true,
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
        title: 'Gym Check-In Confirmed',
        message: `Checked in on ${dateKey} at ${timeStr}. Have a great training session.`,
        isRead: false,
        createdBy: verifiedBy,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { action: 'checked_in', clientName: client.fullName, record: newRecord };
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
  email: string;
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
