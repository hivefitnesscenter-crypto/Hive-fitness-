export type UserRole = 'admin' | 'staff' | 'client';
export type LegacyUserRole = UserRole | 'trainer';
export type LoginPortalChoice = 'client' | 'staff_portal';

export type StaffPermission =
  | 'clients'
  | 'memberships'
  | 'payments'
  | 'attendance'
  | 'id_cards'
  | 'follow_ups'
  | 'notifications'
  | 'manual_override'
  | 'workouts'
  | 'leave_requests'
  | 'reviews_view';

export const ALL_STAFF_PERMISSIONS: { id: StaffPermission; label: string }[] = [
  { id: 'clients', label: 'Client Roster & Onboarding View' },
  { id: 'memberships', label: 'Activate & Renew Memberships' },
  { id: 'payments', label: 'Record Payments & Receipts' },
  { id: 'attendance', label: 'Member Check-In & Verification' },
  { id: 'id_cards', label: 'Issue & Reissue Physical ID Cards' },
  { id: 'workouts', label: 'Workout Batches & Group Sessions' },
  { id: 'leave_requests', label: 'Submit Leave & View Member Requests' },
  { id: 'reviews_view', label: 'View Reviews & Complaints (Read-Only)' },
  { id: 'notifications', label: 'Send Member Reminders' },
  { id: 'follow_ups', label: 'Customer Follow-Ups' },
  { id: 'manual_override', label: 'Manual Reception Verification' },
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
  AGREEMENT_TEXT_MAX: 16000,
} as const;

export type PlanDurationType = 'monthly' | 'three_month' | 'six_month' | 'yearly';

export type CheckInMethod = 'gps' | 'qr' | 'mobile_otp' | 'id_card' | 'manual';

export type EntryValidationOutcome =
  | 'Entry Allowed'
  | 'Membership Expired'
  | 'Payment Pending'
  | 'Agreement Not Accepted'
  | 'Membership Suspended'
  | 'Verification Failed';

export type MedicalQuestionAnswer = 'yes' | 'no' | 'not_applicable';

export interface MedicalQuestionConfig {
  index: number;
  id: string;
  question: string;
  allowNotApplicable?: boolean;
  requiresDetailsOnYes: boolean;
}

export const MEDICAL_QUESTIONS: MedicalQuestionConfig[] = [
  {
    index: 0,
    id: 'q1_existing_conditions',
    question: '1. Do you have any existing medical conditions?',
    requiresDetailsOnYes: true,
  },
  {
    index: 1,
    id: 'q2_heart_problems',
    question: '2. Do you have any heart-related problems?',
    requiresDetailsOnYes: true,
  },
  {
    index: 2,
    id: 'q3_blood_pressure',
    question: '3. Do you have high blood pressure or low blood pressure?',
    requiresDetailsOnYes: true,
  },
  {
    index: 3,
    id: 'q4_diabetes',
    question: '4. Do you have diabetes?',
    requiresDetailsOnYes: true,
  },
  {
    index: 4,
    id: 'q5_asthma_breathing',
    question: '5. Do you have asthma or any breathing-related problems?',
    requiresDetailsOnYes: true,
  },
  {
    index: 5,
    id: 'q6_medications',
    question: '6. Are you currently taking any medications?',
    requiresDetailsOnYes: true,
  },
  {
    index: 6,
    id: 'q7_recent_surgery',
    question: '7. Have you undergone any surgery recently?',
    requiresDetailsOnYes: true,
  },
  {
    index: 7,
    id: 'q8_pain_injury',
    question: '8. Do you have any current pain, injury or physical discomfort?',
    requiresDetailsOnYes: true,
  },
  {
    index: 8,
    id: 'q9_pregnant_breastfeeding',
    question: '9. Are you pregnant or breastfeeding? (If applicable)',
    allowNotApplicable: true,
    requiresDetailsOnYes: true,
  },
  {
    index: 9,
    id: 'q10_other_health',
    question: '10. Is there anything else about your health we should know?',
    requiresDetailsOnYes: true,
  },
];

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  status: 'active' | 'suspended';
  permissions: StaffPermission[];
  designation?: string;
  staffIdCode?: string;
  canViewMedicalHistory?: boolean;
  mobile?: string;
  mobileVerified?: boolean;
  passwordResetRequired?: boolean;
  inviteId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleInvite {
  inviteId: string;
  email: string;
  fullName: string;
  role: 'staff' | 'trainer';
  designation?: string;
  staffIdCode?: string;
  canViewMedicalHistory?: boolean;
  permissions: StaffPermission[];
  status: 'pending' | 'claimed' | 'revoked';
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientProfile {
  clientId: string;
  memberCode: string;
  userId: string;
  fullName: string;
  dateOfBirth: string;
  gender: 'male' | 'female' | 'other' | 'prefer_not_to_say';
  mobile: string;
  email: string;
  address: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  isMinor: boolean;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  photoUrl?: string;
  heightCm: number;
  weightKg: number;
  startingWeightKg?: number;
  currentWeightKg?: number;
  fitnessGoal: string;
  healthDeclarationSummary?: string;
  assignedTrainerId?: string;
  assignedTrainerEmail?: string;
  assignedTrainerName?: string;
  qrCodeToken: string;
  qrActive: boolean;
  mobileVerificationActive: boolean;
  mobileVerified?: boolean;
  emailVerified?: boolean;
  medicalCompleted?: boolean;
  termsAccepted?: boolean;
  termsAcceptedAt?: string;
  termsVersion?: string;
  agreementAccepted: boolean;
  acceptedAgreementId?: string;
  acceptedAgreementVersion?: string;
  agreementAcceptedAt?: string;
  entryAccessActive: boolean;
  currentPlanName?: string;
  membershipStartDate?: string;
  membershipExpiryDate?: string;
  paymentStatus?: 'completed' | 'pending' | 'refunded' | 'unpaid';
  membershipStatus: 'active' | 'expired' | 'pending' | 'frozen' | 'cancelled' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientRosterItem {
  clientId: string;
  memberCode: string;
  userId: string;
  fullName: string;
  startingWeightKg: number;
  currentWeightKg: number;
  lastWeightDateKey?: string;
  attendanceStatus: 'checked_in' | 'checked_out' | 'none';
  leaveStatus: 'active' | 'on_leave' | 'on_hold' | 'pending_request';
  membershipStatus: 'active' | 'expired' | 'pending' | 'frozen' | 'cancelled' | 'suspended';
  updatedAt?: unknown;
}

export interface MedicalRecord {
  clientId: string;
  userId: string;
  assignedTrainerEmail?: string;
  heightCm?: number;
  startingWeightKg?: number;
  questionnaireAnswers?: MedicalQuestionAnswer[];
  questionnaireDetails?: string[];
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

export interface DailyWeightEntry {
  entryId: string;
  clientId: string;
  userId: string;
  clientName: string;
  dateKey: string;
  slot: 'check_in' | 'check_out';
  weightKg: number;
  recordedTimeIST: string;
  serverTimestampUtc: string;
  notes?: string;
  createdAt?: unknown;
}

export interface WeightCorrectionRecord {
  correctionId: string;
  originalEntryId: string;
  clientId: string;
  clientUserId: string;
  dateKey: string;
  slot: 'check_in' | 'check_out';
  previousWeightKg: number;
  correctedWeightKg: number;
  reason: string;
  correctedBy: string;
  correctedByName: string;
  createdAt?: unknown;
}

export interface StaffMember {
  staffId: string;
  staffIdCode?: string;
  userId?: string;
  fullName: string;
  email: string;
  mobile: string;
  designation: string;
  canViewMedicalHistory?: boolean;
  passwordResetRequired?: boolean;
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
  durationType: PlanDurationType;
  durationDays: number;
  price: number;
  originalPrice?: number;
  discountPercent?: number;
  offerLabel?: string;
  benefits?: string[];
  description: string;
  hiveAppDiscountEligible: boolean;
  isActive: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DiscountOffer {
  offerId: string;
  code: string;
  title: string;
  description: string;
  discountPercent: number;
  validFrom: string;
  validTo: string;
  applicablePlanIds: string[];
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClientMembership {
  membershipId: string;
  clientId: string;
  memberCode?: string;
  userId: string;
  clientName: string;
  planId: string;
  planName: string;
  startDate: string;
  endDate: string;
  status: 'active' | 'expired' | 'pending' | 'frozen' | 'cancelled' | 'suspended';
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
  transactionRef?: string;
  membershipId?: string;
  clientId: string;
  memberCode?: string;
  userId: string;
  clientName: string;
  paymentMethod: 'cash' | 'upi' | 'card' | 'razorpay_online';
  originalAmount: number;
  discountPercent: number;
  discountAmount: number;
  finalAmount: number;
  paidAmount: number;
  balanceAfter: number;
  status: 'completed' | 'pending' | 'failed' | 'refunded';
  hiveAppDiscountApplied: boolean;
  promoCode?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  notes?: string;
  recordedBy: string;
  dateKey: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgreementVersion {
  agreementId: string;
  version: string;
  title: string;
  content: string;
  requiresReacceptance: boolean;
  isActive: boolean;
  createdBy: string;
  createdAt?: unknown;
}

export interface AgreementAcceptanceRecord {
  acceptanceId: string;
  clientId: string;
  memberCode: string;
  userId: string;
  memberFullName: string;
  mobileNumber: string;
  membershipPlan: string;
  agreementId: string;
  agreementVersion: string;
  agreementSnapshot: string;
  acceptanceStatus: 'accepted';
  acceptanceDateIST: string;
  acceptanceTimeIST: string;
  timeZone: string;
  serverTimestampUtc: string;
  digitalSignature: string;
  ipAddress: string;
  createdAt?: unknown;
}

export interface PhysicalIdCard {
  cardId: string;
  cardNumber: string;
  clientId: string;
  memberCode: string;
  userId: string;
  memberName: string;
  photoUrl?: string;
  planName: string;
  expiryDate: string;
  qrCodeToken: string;
  issuedDate: string;
  issuedBy: string;
  status: 'active' | 'deactivated' | 'lost' | 'replaced';
  reason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceRecord {
  attendanceId: string;
  clientId: string;
  memberCode?: string;
  userId: string;
  clientName: string;
  dateKey: string;
  checkInTime: string;
  checkOutTime?: string;
  checkInMethod?: CheckInMethod;
  gpsVerified?: boolean;
  gpsLat?: number;
  gpsLng?: number;
  distanceMeters?: number;
  checkOutLat?: number;
  checkOutLng?: number;
  checkOutDistanceMeters?: number;
  staffId?: string;
  staffName?: string;
  reason?: string;
  resultStatus?: string;
  status: 'checked_in' | 'checked_out';
  verifiedBy: string;
  qrVerified: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LeavePermissionRequest {
  requestId: string;
  requesterRole: 'client' | 'staff';
  requesterUserId: string;
  requesterProfileId: string;
  requesterName: string;
  requesterCode?: string;
  requestType:
    | 'client_leave'
    | 'client_permission'
    | 'membership_hold'
    | 'membership_extension'
    | 'staff_leave'
    | 'staff_permission';
  fromDate: string;
  toDate: string;
  durationLabel?: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  adminRemarks?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ReviewComplaintItem {
  itemId: string;
  clientId: string;
  userId: string;
  clientName: string;
  type: 'review' | 'complaint';
  rating?: number;
  subject: string;
  message: string;
  status: 'open' | 'in_review' | 'resolved';
  adminReply?: string;
  repliedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkoutBatch {
  batchId: string;
  title: string;
  category: string;
  scheduleTime: string;
  participantIds: string[];
  participantNames: string[];
  coachUserId: string;
  coachName: string;
  notes?: string;
  status: 'active' | 'archived';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WorkoutSessionRecord {
  sessionId: string;
  batchId: string;
  batchTitle: string;
  dateKey: string;
  presentClientIds: string[];
  presentClientNames: string[];
  summary: string;
  conductedByUserId: string;
  conductedByName: string;
  createdAt?: unknown;
}

export interface AuditLogRecord {
  logId: string;
  action: string;
  actorId: string;
  actorRole: string;
  targetId: string;
  targetName: string;
  method?: string;
  outcome: string;
  reason?: string;
  dateKey: string;
  timeIST: string;
  createdAt?: unknown;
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
  targetRole: 'all' | 'admin' | 'staff' | 'trainer' | 'client';
  category:
    | 'registration'
    | 'agreement'
    | 'id_card'
    | 'expiry'
    | 'payment_success'
    | 'payment_pending'
    | 'attendance'
    | 'workout'
    | 'follow_up'
    | 'renewal'
    | 'leave'
    | 'complaint'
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
  designation?: string;
  dateKey: string;
  recordType: 'shift' | 'leave';
  checkInTime?: string;
  checkOutTime?: string;
  hoursWorked: number;
  leaveReason?: string;
  status: 'present' | 'checked_out' | 'on_leave';
  correctedByAdmin?: string;
  correctionReason?: string;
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
  updatedAt?: unknown;
}

export interface RevenueRecord {
  revenueId: string;
  title: string;
  category: string;
  amount: number;
  paymentMethod?: 'cash' | 'upi' | 'card' | 'razorpay_online';
  dateKey: string;
  notes?: string;
  recordedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FinancialAuditLogRecord {
  auditId: string;
  entityType: 'expense' | 'revenue';
  entityId: string;
  action: 'create' | 'update' | 'delete';
  previousAmount?: number;
  newAmount?: number;
  title: string;
  reason: string;
  actorId: string;
  actorEmail: string;
  dateKey: string;
  timeIST: string;
  createdAt?: unknown;
}

export interface RegistryLockRecord {
  lockKey: string;
  kind: 'email' | 'mobile';
  uid: string;
  createdAt?: unknown;
}

export interface AppSettings {
  settingId: string;
  gymName: string;
  logoUrl?: string;
  gymAddress?: string;
  gymLat?: number;
  gymLng?: number;
  gymRadiusMeters?: number;
  morningWeightStartHour?: number;
  morningWeightEndHour?: number;
  upiId?: string;
  upiMerchantName?: string;
  paymentGatewayEnabled?: boolean;
  gatewayProviderLabel?: string;
  hiveAppDiscountPercent: number;
  currencyCode: string;
  expiryReminderDays: number;
  otpExpiryMinutes: number;
  otpMaxAttempts: number;
  activeAgreementVersion: string;
  allowClientSelfRegistration: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}
