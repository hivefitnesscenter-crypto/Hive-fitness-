export type UserRole = 'admin' | 'client' | 'staff';

export type StaffPermission =
  | 'clients'
  | 'memberships'
  | 'payments'
  | 'attendance'
  | 'follow_ups'
  | 'notifications';

export const ALL_STAFF_PERMISSIONS: { id: StaffPermission; label: string }[] = [
  { id: 'clients', label: 'Client Registration & Profiles' },
  { id: 'memberships', label: 'Membership Plans & Subscriptions' },
  { id: 'payments', label: 'Payments & Receipts' },
  { id: 'attendance', label: 'QR Attendance Scanning' },
  { id: 'follow_ups', label: 'Customer Follow-Ups' },
  { id: 'notifications', label: 'Send Notifications' },
];

export const SCHEMA_LIMITS = {
  NAME_MAX: 120,
  EMAIL_MAX: 160,
  PHONE_MAX: 30,
  ADDRESS_MAX: 300,
  NOTES_MAX: 600,
  MEDICAL_HISTORY_MAX: 1000,
  EXERCISES_MAX: 3000,
  URL_MAX: 600,
} as const;

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'active' | 'suspended';
  permissions: StaffPermission[];
  inviteId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleInvite {
  inviteId: string;
  email: string;
  fullName: string;
  role: 'staff';
  permissions: StaffPermission[];
  status: 'pending' | 'claimed' | 'revoked';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientProfile {
  clientId: string;
  userId: string;
  fullName: string;
  dateOfBirth: string;
  gender: 'male' | 'female' | 'other';
  mobile: string;
  email: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  isMinor: boolean;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  heightCm: number;
  weightKg: number;
  fitnessGoal: string;
  assignedTrainerId?: string;
  assignedTrainerEmail?: string;
  assignedTrainerName?: string;
  qrCodeToken: string;
  membershipStatus: 'active' | 'expired' | 'pending' | 'frozen' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MedicalRecord {
  clientId: string;
  userId: string;
  assignedTrainerEmail?: string;
  medicalHistory: string;
  cardiovascularConditions: string;
  bloodPressure: string;
  diabetes: string;
  asthma: string;
  thyroidConditions: string;
  pcos: string;
  previousInjuries: string;
  allergies: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StaffMember {
  staffId: string;
  userId?: string;
  fullName: string;
  email: string;
  mobile: string;
  designation: string;
  permissions: StaffPermission[];
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainerProfile {
  trainerId: string;
  userId?: string;
  fullName: string;
  email: string;
  mobile: string;
  specialization: string;
  scheduleSummary: string;
  workingHoursTarget: number;
  status: 'active' | 'inactive';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MembershipPlan {
  planId: string;
  name: string;
  durationType: 'monthly' | 'three_month' | 'six_month' | 'annual' | 'custom';
  durationDays: number;
  price: number;
  description: string;
  hiveAppDiscountEligible: boolean;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientMembership {
  membershipId: string;
  clientId: string;
  userId: string;
  clientName: string;
  planId: string;
  planName: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'expired' | 'pending' | 'frozen' | 'cancelled';
  originalPrice: number;
  discountAmount: number;
  finalAmount: number;
  paidAmount: number;
  balanceDue: number;
  freezeReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  paymentId: string;
  receiptNumber: string;
  membershipId?: string;
  clientId: string;
  userId: string;
  clientName: string;
  paymentMethod: 'cash' | 'upi' | 'razorpay_online';
  originalAmount: number;
  discountPercent: number;
  discountAmount: number;
  finalAmount: number;
  paidAmount: number;
  balanceAfter: number;
  status: 'completed' | 'pending' | 'refunded';
  hiveAppDiscountApplied: boolean;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  notes?: string;
  recordedBy: string;
  dateKey: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  attendanceId: string;
  clientId: string;
  userId: string;
  clientName: string;
  dateKey: string;
  checkInTime: string;
  checkOutTime?: string;
  status: 'checked_in' | 'checked_out';
  verifiedBy: string;
  qrVerified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkoutPlan {
  planId: string;
  clientId: string;
  clientUserId: string;
  clientName: string;
  trainerId: string;
  trainerEmail?: string;
  trainerName: string;
  title: string;
  goal: string;
  scheduleDays: string;
  exercisesText: string;
  status: 'active' | 'completed' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkoutVideo {
  videoId: string;
  title: string;
  category: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  durationMinutes: number;
  videoUrl: string;
  thumbnailUrl?: string;
  trainerId: string;
  trainerName: string;
  targetClientId: string;
  createdAt?: unknown;
}

export interface FitnessProgress {
  progressId: string;
  clientId: string;
  userId: string;
  assignedTrainerEmail?: string;
  dateKey: string;
  weightKg: number;
  heightCm: number;
  bmi: number;
  chestCm?: number;
  waistCm?: number;
  hipsCm?: number;
  armCm?: number;
  thighCm?: number;
  workoutCompleted: boolean;
  photoUrl?: string;
  notes?: string;
  loggedBy: string;
  createdAt?: unknown;
}

export interface FollowUpRecord {
  followUpId: string;
  leadName: string;
  phone: string;
  email?: string;
  clientId?: string;
  category:
    | 'new_enquiry'
    | 'trial'
    | 'interested'
    | 'pending_membership'
    | 'expired_membership'
    | 'payment_reminder'
    | 'renewal_reminder';
  status: 'open' | 'contacted' | 'converted' | 'closed';
  followUpDate: string;
  notes: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  notificationId: string;
  targetUserId: string;
  targetRole: 'all' | UserRole;
  category:
    | 'expiry'
    | 'payment_success'
    | 'payment_pending'
    | 'attendance'
    | 'workout'
    | 'follow_up'
    | 'renewal'
    | 'announcement';
  title: string;
  message: string;
  isRead: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export interface StaffAttendanceRecord {
  recordId: string;
  staffId: string;
  userId: string;
  staffName: string;
  dateKey: string;
  recordType: 'shift' | 'leave';
  checkInTime?: string;
  checkOutTime?: string;
  hoursWorked: number;
  leaveReason?: string;
  status: 'present' | 'checked_out' | 'on_leave';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TrainerAttendanceRecord {
  recordId: string;
  trainerId: string;
  userId: string;
  trainerName: string;
  dateKey: string;
  checkInTime: string;
  checkOutTime?: string;
  hoursWorked: number;
  status: 'checked_in' | 'checked_out';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseRecord {
  expenseId: string;
  title: string;
  category: string;
  amount: number;
  dateKey: string;
  notes?: string;
  recordedBy: string;
  createdAt?: unknown;
}

export interface AppSettings {
  settingId: string;
  gymName: string;
  hiveAppDiscountPercent: number;
  currencyCode: string;
  expiryReminderDays: number;
  allowClientSelfRegistration: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}
