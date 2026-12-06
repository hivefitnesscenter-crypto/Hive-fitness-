import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  CreditCard,
  Database,
  Download,
  Dumbbell,
  FileCheck2,
  IdCard,
  Lock,
  PhoneCall,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Settings,
  Shield,
  Sparkles,
  Upload,
  UserPlus,
  Users,
  Video,
} from 'lucide-react';
import {
  createStaffWithInvite,
  createTrainerProfile,
  ensureDefaultPlansAndAgreement,
  exportJsonBackup,
  exportToCsv,
  fetchActiveAgreementVersion,
  fetchAgreementAcceptances,
  fetchAgreementVersions,
  fetchAppSettings,
  fetchAttendanceRecords,
  fetchAuditLogs,
  fetchClients,
  fetchExpenses,
  fetchFitnessProgress,
  fetchFollowUps,
  fetchMedicalRecord,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchPhysicalIdCards,
  fetchStaffAttendance,
  fetchStaffList,
  fetchTrainerAttendance,
  fetchTrainersList,
  fetchWorkoutPlans,
  fetchWorkoutVideos,
  issuePhysicalIdCard,
  makeId,
  publishAgreementVersion,
  refundPayment,
  removeStaffRecord,
  revokeAndRenewMemberQr,
  saveAppSettings,
  saveExpense,
  saveFollowUp,
  saveMembershipPlan,
  saveWorkoutPlan,
  saveWorkoutVideo,
  sendNotification,
  todayDateKey,
  updateMembershipStatus,
  updatePaymentRecord,
  updateStaffPermissions,
  uploadMediaFile,
} from '../../lib/hiveService';
import {
  ALL_STAFF_PERMISSIONS,
  type AgreementAcceptanceRecord,
  type AgreementVersion,
  type AppSettings,
  type AttendanceRecord,
  type AuditLogRecord,
  type ClientMembership,
  type ClientProfile,
  type ExpenseRecord,
  type FitnessProgress,
  type FollowUpRecord,
  type MedicalRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type PhysicalIdCard,
  type PlanDurationType,
  type StaffAttendanceRecord,
  type StaffMember,
  type StaffPermission,
  type TrainerAttendanceRecord,
  type TrainerProfile,
  type UserProfile,
  type WorkoutPlan,
  type WorkoutVideo,
} from '../../types/hive';
import { AppShell, type NavTab } from '../AppShell';
import {
  HIVE_LOGO_URL,
  resolveBrandLogoUrl,
  WORKOUT_CONDITIONING_URL,
  WORKOUT_STRENGTH_URL,
} from '../SplashScreen';
import { AgreementViewerModal } from '../modules/AgreementViewerModal';
import { ClientRegistrationModal } from '../modules/ClientRegistrationModal';
import { MemberActivationWizard } from '../modules/MemberActivationWizard';
import { PaymentCheckoutModal } from '../modules/PaymentCheckoutModal';
import { PhysicalIdCardModal } from '../modules/PhysicalIdCardModal';
import { QrScannerModal } from '../modules/QrScannerModal';
import { ReceiptModal } from '../modules/ReceiptModal';
import { ReceptionCheckInPanel } from '../modules/ReceptionCheckInPanel';

interface AdminDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onRefreshNotifications: () => Promise<void>;
  onBrandingUpdated?: (settings: AppSettings) => void;
  onSignOut: () => void;
}

const ADMIN_TABS: NavTab[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'checkin', label: '4-Way Check-In', icon: QrCode },
  { id: 'clients', label: 'Members', icon: Users },
  { id: 'agreements', label: 'Agreements', icon: FileCheck2 },
  { id: 'idcards', label: 'ID Cards', icon: IdCard },
  { id: 'memberships', label: 'Plans & Billing', icon: Shield },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'workouts', label: 'Workouts', icon: ClipboardList },
  { id: 'team', label: 'Team & Audit', icon: Dumbbell },
  { id: 'followups', label: 'Follow-Ups', icon: PhoneCall },
  { id: 'reports', label: 'Reports & Backup', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AdminDashboard({
  userProfile,
  notifications,
  onMarkNotificationRead,
  onRefreshNotifications,
  onBrandingUpdated,
  onSignOut,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoStatus, setLogoStatus] = useState<string | null>(null);

  const [settings, setSettings] = useState<AppSettings>({
    settingId: 'global',
    gymName: 'HIGH FITNESS',
    logoUrl: '',
    hiveAppDiscountPercent: 10,
    currencyCode: 'INR',
    expiryReminderDays: 7,
    otpExpiryMinutes: 5,
    otpMaxAttempts: 3,
    activeAgreementVersion: 'HF-MA-V1.0',
    allowClientSelfRegistration: true,
    updatedBy: userProfile.uid,
  });

  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [memberships, setMemberships] = useState<ClientMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [agreementVersions, setAgreementVersions] = useState<AgreementVersion[]>([]);
  const [activeAgreement, setActiveAgreement] = useState<AgreementVersion | null>(null);
  const [acceptances, setAcceptances] = useState<AgreementAcceptanceRecord[]>([]);
  const [idCards, setIdCards] = useState<PhysicalIdCard[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [trainers, setTrainers] = useState<TrainerProfile[]>([]);
  const [staffAtt, setStaffAtt] = useState<StaffAttendanceRecord[]>([]);
  const [trainerAtt, setTrainerAtt] = useState<TrainerAttendanceRecord[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpRecord[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [progressLogs, setProgressLogs] = useState<FitnessProgress[]>([]);
  const [workoutPlans, setWorkoutPlans] = useState<WorkoutPlan[]>([]);
  const [workoutVideos, setWorkoutVideos] = useState<WorkoutVideo[]>([]);

  // Modals & Interactive States
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardClient, setWizardClient] = useState<ClientProfile | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientProfile | null>(null);
  const [editingMedical, setEditingMedical] = useState<MedicalRecord | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutClient, setCheckoutClient] = useState<ClientProfile | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [viewingAcceptance, setViewingAcceptance] = useState<AgreementAcceptanceRecord | null>(null);
  const [viewingCard, setViewingCard] = useState<{ card: PhysicalIdCard; client: ClientProfile } | null>(null);

  // Filters
  const [clientSearch, setClientSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState<string>('all');
  const [acceptanceSearch, setAcceptanceSearch] = useState('');
  const [cardSearch, setCardSearch] = useState('');

  // Membership Plan Form (strictly 3 durations — NO yearly plan)
  const [planName, setPlanName] = useState('');
  const [planType, setPlanType] = useState<PlanDurationType>('monthly');
  const [planDays, setPlanDays] = useState('30');
  const [planPrice, setPlanPrice] = useState('2500');
  const [planDesc, setPlanDesc] = useState('');
  const [planDiscountable, setPlanDiscountable] = useState(true);
  const [editingPlanPrices, setEditingPlanPrices] = useState<Record<string, string>>({});

  // Agreement Publish Form
  const [newAgrVersion, setNewAgrVersion] = useState('HF-MA-V1.1');
  const [newAgrTitle, setNewAgrTitle] = useState('HIGH FITNESS Membership Agreement & Liability Waiver');
  const [newAgrContent, setNewAgrContent] = useState('');
  const [newAgrReaccept, setNewAgrReaccept] = useState(true);
  const [publishingAgr, setPublishingAgr] = useState(false);

  // Staff & Trainer Forms
  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffMobile, setStaffMobile] = useState('');
  const [staffDesignation, setStaffDesignation] = useState('Reception Coordinator');
  const [staffPerms, setStaffPerms] = useState<StaffPermission[]>([
    'clients',
    'memberships',
    'payments',
    'attendance',
    'id_cards',
    'follow_ups',
  ]);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);

  const [trnName, setTrnName] = useState('');
  const [trnEmail, setTrnEmail] = useState('');
  const [trnMobile, setTrnMobile] = useState('');
  const [trnSpec, setTrnSpec] = useState('Strength & Hypertrophy');
  const [trnSched, setTrnSched] = useState('Mon-Sat · 06:00 - 14:00');
  const [trnHours, setTrnHours] = useState('48');

  // Follow-ups, Expenses, Notifications, Workouts
  const [fuName, setFuName] = useState('');
  const [fuPhone, setFuPhone] = useState('');
  const [fuCategory, setFuCategory] = useState<FollowUpRecord['category']>('new_enquiry');
  const [fuDate, setFuDate] = useState(todayDateKey());
  const [fuNotes, setFuNotes] = useState('');

  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Equipment & Maintenance');
  const [expAmount, setExpAmount] = useState('');

  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [notifRole, setNotifRole] = useState<'all' | 'client' | 'staff' | 'trainer'>('all');
  const [notifCategory, setNotifCategory] = useState<NotificationItem['category']>('announcement');

  const [wpClientId, setWpClientId] = useState('');
  const [wpTitle, setWpTitle] = useState('');
  const [wpGoal, setWpGoal] = useState('');
  const [wpDays, setWpDays] = useState('Mon / Wed / Fri');
  const [wpExercises, setWpExercises] = useState('');

  const [vidTitle, setVidTitle] = useState('');
  const [vidCategory, setVidCategory] = useState('Strength');
  const [vidDifficulty, setVidDifficulty] = useState<WorkoutVideo['difficulty']>('intermediate');
  const [vidDuration, setVidDuration] = useState('25');
  const [vidUrl, setVidUrl] = useState('');
  const [vidFile, setVidFile] = useState<File | null>(null);
  const [vidTarget, setVidTarget] = useState('all');
  const [uploadingVideo, setUploadingVideo] = useState(false);

  const [reportStart, setReportStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [reportEnd, setReportEnd] = useState(todayDateKey());

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await ensureDefaultPlansAndAgreement(userProfile.uid);

      const [
        sData,
        cData,
        pData,
        mData,
        payData,
        attData,
        agrVersions,
        activeAgr,
        accData,
        cardsData,
        auditData,
        stfData,
        trnData,
        stfAttData,
        trnAttData,
        fuData,
        expData,
        progData,
        wpData,
        vidData,
      ] = await Promise.all([
        fetchAppSettings(),
        fetchClients({ role: 'admin', uid: userProfile.uid, email: userProfile.email }),
        fetchMembershipPlans(true),
        fetchMemberships('admin', userProfile.uid),
        fetchPayments('admin', userProfile.uid),
        fetchAttendanceRecords('admin', userProfile.uid),
        fetchAgreementVersions(),
        fetchActiveAgreementVersion(),
        fetchAgreementAcceptances('admin', userProfile.uid),
        fetchPhysicalIdCards('admin', userProfile.uid),
        fetchAuditLogs(),
        fetchStaffList('admin', userProfile.email),
        fetchTrainersList(),
        fetchStaffAttendance('admin', userProfile.uid),
        fetchTrainerAttendance('admin', userProfile.uid),
        fetchFollowUps(),
        fetchExpenses(),
        fetchFitnessProgress({ role: 'admin', uid: userProfile.uid, email: userProfile.email }),
        fetchWorkoutPlans({ role: 'admin', uid: userProfile.uid, email: userProfile.email }),
        fetchWorkoutVideos('admin', userProfile.uid),
      ]);

      setSettings(sData);
      setClients(cData);
      setPlans(pData);
      const priceDrafts: Record<string, string> = {};
      for (const pl of pData) priceDrafts[pl.planId] = String(pl.price);
      setEditingPlanPrices(priceDrafts);
      setMemberships(mData);
      setPayments(payData);
      setAttendance(attData);
      setAgreementVersions(agrVersions);
      setActiveAgreement(activeAgr);
      setNewAgrContent((prev) => prev || activeAgr.content);
      setAcceptances(accData);
      setIdCards(cardsData);
      setAuditLogs(auditData);
      setStaffList(stfData);
      setTrainers(trnData);
      setStaffAtt(stfAttData);
      setTrainerAtt(trnAttData);
      setFollowUps(fuData);
      setExpenses(expData);
      setProgressLogs(progData);
      setWorkoutPlans(wpData);
      setWorkoutVideos(vidData);
      if (cData.length > 0) {
        setWpClientId((prev) => prev || cData[0].clientId);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard records.');
    } finally {
      setLoading(false);
    }
  }, [userProfile.email, userProfile.uid]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const today = todayDateKey();
  const currentMonthPrefix = today.slice(0, 7);

  const metrics = useMemo(() => {
    const activeMembers = clients.filter((c) => c.membershipStatus === 'active' && c.entryAccessActive).length;
    const expiredMembers = clients.filter((c) => c.membershipStatus === 'expired').length;
    const pendingVerification = clients.filter(
      (c) => !c.agreementAccepted || c.paymentStatus !== 'completed' || c.membershipStatus === 'pending',
    ).length;
    const todayCheckIns = attendance.filter((a) => a.dateKey === today && a.resultStatus !== 'Blocked').length;
    const monthlyRevenue = payments
      .filter((p) => p.status !== 'refunded' && p.dateKey.startsWith(currentMonthPrefix))
      .reduce((acc, p) => acc + p.paidAmount, 0);
    const pendingPayments = payments
      .filter((p) => p.status === 'pending' || p.balanceAfter > 0)
      .reduce((acc, p) => acc + p.balanceAfter, 0);
    const totalExpenses = expenses
      .filter((e) => e.dateKey.startsWith(currentMonthPrefix))
      .reduce((acc, e) => acc + e.amount, 0);

    const newRegistrationsThisMonth = memberships.filter((m) =>
      m.startDate.startsWith(currentMonthPrefix),
    ).length;

    const expiringSoon = clients.filter((c) => {
      if (!c.membershipExpiryDate || c.membershipStatus !== 'active') return false;
      const diffMs = new Date(`${c.membershipExpiryDate}T00:00:00`).getTime() - new Date(`${today}T00:00:00`).getTime();
      const diffDays = Math.ceil(diffMs / 86400000);
      return diffDays >= 0 && diffDays <= settings.expiryReminderDays;
    }).length;

    return {
      totalClients: clients.length,
      activeMembers,
      expiredMembers,
      pendingVerification,
      todayCheckIns,
      monthlyRevenue,
      pendingPayments,
      totalExpenses,
      newRegistrationsThisMonth,
      expiringSoon,
    };
  }, [attendance, clients, currentMonthPrefix, expenses, memberships, payments, settings.expiryReminderDays, today]);

  const revenueChartData = useMemo(() => {
    const byDate: Record<string, { date: string; revenue: number; checkins: number }> = {};
    for (const p of payments) {
      if (p.status === 'refunded') continue;
      if (!byDate[p.dateKey]) byDate[p.dateKey] = { date: p.dateKey, revenue: 0, checkins: 0 };
      byDate[p.dateKey].revenue += p.paidAmount;
    }
    for (const a of attendance) {
      if (!byDate[a.dateKey]) byDate[a.dateKey] = { date: a.dateKey, revenue: 0, checkins: 0 };
      byDate[a.dateKey].checkins += 1;
    }
    return Object.values(byDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
  }, [attendance, payments]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return clients.filter((c) => {
      const matchesStatus =
        clientStatusFilter === 'all'
          ? true
          : clientStatusFilter === 'unaccepted'
            ? !c.agreementAccepted
            : c.membershipStatus === clientStatusFilter;
      const matchesQuery =
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.memberCode || '').toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [clientSearch, clientStatusFilter, clients]);

  const filteredAcceptances = useMemo(() => {
    const q = acceptanceSearch.trim().toLowerCase();
    if (!q) return acceptances;
    return acceptances.filter(
      (a) =>
        a.memberFullName.toLowerCase().includes(q) ||
        a.memberCode.toLowerCase().includes(q) ||
        a.mobileNumber.toLowerCase().includes(q) ||
        a.agreementVersion.toLowerCase().includes(q),
    );
  }, [acceptanceSearch, acceptances]);

  const filteredIdCards = useMemo(() => {
    const q = cardSearch.trim().toLowerCase();
    if (!q) return idCards;
    return idCards.filter(
      (c) =>
        c.memberName.toLowerCase().includes(q) ||
        c.memberCode.toLowerCase().includes(q) ||
        c.cardNumber.toLowerCase().includes(q),
    );
  }, [cardSearch, idCards]);

  async function openEditClient(c: ClientProfile) {
    setEditingClient(c);
    const med = await fetchMedicalRecord(c.clientId).catch(() => null);
    setEditingMedical(med);
    setClientModalOpen(true);
  }

  function openActivationForClient(c: ClientProfile | null, step: 1 | 2 | 3 | 4 = 1) {
    setWizardClient(c);
    setWizardStep(step);
    setWizardOpen(true);
  }

  async function handleOpenOrIssueIdCard(client: ClientProfile) {
    if (!client.agreementAccepted) {
      setError('Agreement Not Accepted: Member must accept the HIGH FITNESS Membership Agreement before Physical ID Card issuance.');
      return;
    }
    const existing = idCards.find((card) => card.clientId === client.clientId && card.status === 'active');
    if (existing) {
      setViewingCard({ card: existing, client });
      return;
    }
    const created = await issuePhysicalIdCard({
      client,
      actorUid: userProfile.uid,
      actorRole: 'admin',
      reason: 'Issued from Admin portal',
    });
    await loadAll();
    setViewingCard({ card: created, client });
  }

  async function handleRevokeAndRenewQr(client: ClientProfile) {
    await revokeAndRenewMemberQr({
      client,
      actorUid: userProfile.uid,
      actorRole: 'admin',
      reason: 'QR token rotated by administrator',
    });
    setActionMsg(`QR pass rotated for ${client.fullName}. Previous QR is now invalid.`);
    await loadAll();
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    const daysMap: Record<PlanDurationType, number> = {
      monthly: 30,
      three_month: 90,
      six_month: 180,
    };
    await saveMembershipPlan(
      {
        planId: makeId('pln'),
        name: planName,
        durationType: planType,
        durationDays: Number(planDays) || daysMap[planType],
        price: Number(planPrice) || 0,
        description: planDesc,
        hiveAppDiscountEligible: planDiscountable,
        isActive: true,
      },
      true,
    );
    setPlanName('');
    setPlanDesc('');
    setActionMsg('Membership plan saved.');
    await loadAll();
  }

  async function handleUpdatePlanPrice(plan: MembershipPlan) {
    const nextPrice = Number(editingPlanPrices[plan.planId]);
    if (Number.isNaN(nextPrice) || nextPrice < 0) return;
    await saveMembershipPlan({ ...plan, price: nextPrice }, false);
    setActionMsg(`Updated ${plan.name} price to ${settings.currencyCode} ${nextPrice}.`);
    await loadAll();
  }

  async function handlePublishAgreement(e: React.FormEvent) {
    e.preventDefault();
    setPublishingAgr(true);
    setError(null);
    try {
      await publishAgreementVersion({
        version: newAgrVersion,
        title: newAgrTitle,
        content: newAgrContent,
        requiresReacceptance: newAgrReaccept,
        createdBy: userProfile.uid,
        previousVersions: agreementVersions,
      });
      setActionMsg(`Published agreement version ${newAgrVersion}.`);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to publish agreement version.');
    } finally {
      setPublishingAgr(false);
    }
  }

  async function handleMarkPaymentPaid(payment: PaymentRecord) {
    const client = clients.find((c) => c.clientId === payment.clientId);
    const ref = window.prompt(
      `Confirm full settlement of ${settings.currencyCode} ${payment.balanceAfter} for ${payment.clientName}. Enter Transaction Reference (or leave blank for cash):`,
      payment.transactionRef || `SETTLE-${Date.now().toString().slice(-6)}`,
    );
    if (ref === null) return;
    await updatePaymentRecord({
      payment,
      additionalPaid: payment.balanceAfter,
      transactionRef: ref,
      notes: 'Settled by Admin',
      actorUid: userProfile.uid,
      actorRole: 'admin',
      clientAgreementAccepted: Boolean(client?.agreementAccepted),
    });
    setActionMsg(`Payment ${payment.receiptNumber} marked completed.`);
    await loadAll();
  }

  async function handleCreateStaff(e: React.FormEvent) {
    e.preventDefault();
    await createStaffWithInvite({
      fullName: staffName,
      email: staffEmail,
      mobile: staffMobile,
      designation: staffDesignation,
      permissions: staffPerms,
      createdBy: userProfile.uid,
    });
    setStaffName('');
    setStaffEmail('');
    setStaffMobile('');
    setActionMsg('Staff account & login invite created.');
    await loadAll();
  }

  async function handleCreateTrainer(e: React.FormEvent) {
    e.preventDefault();
    await createTrainerProfile({
      fullName: trnName,
      email: trnEmail,
      mobile: trnMobile,
      specialization: trnSpec,
      scheduleSummary: trnSched,
      workingHoursTarget: Number(trnHours) || 40,
      createdBy: userProfile.uid,
    });
    setTrnName('');
    setTrnEmail('');
    setTrnMobile('');
    setActionMsg('Trainer profile & Trainer portal invite created.');
    await loadAll();
  }

  async function handleCreateWorkoutPlan(e: React.FormEvent) {
    e.preventDefault();
    const client = clients.find((c) => c.clientId === wpClientId);
    if (!client) return;
    await saveWorkoutPlan({
      planId: makeId('wp'),
      clientId: client.clientId,
      clientUserId: client.userId || '',
      clientName: client.fullName,
      trainerId: client.assignedTrainerId || userProfile.uid,
      trainerEmail: client.assignedTrainerEmail || userProfile.email.toLowerCase(),
      trainerName: client.assignedTrainerName || userProfile.displayName,
      title: wpTitle,
      goal: wpGoal,
      scheduleDays: wpDays,
      exercisesText: wpExercises,
      status: 'active',
    });
    if (client.userId) {
      await sendNotification({
        targetUserId: client.userId,
        targetRole: 'client',
        category: 'workout',
        title: `New Workout Plan: ${wpTitle}`,
        message: `Assigned a new ${wpDays} program.`,
        createdBy: userProfile.uid,
      });
    }
    setWpTitle('');
    setWpGoal('');
    setWpExercises('');
    setActionMsg(`Workout plan assigned to ${client.fullName}.`);
    await loadAll();
  }

  async function handleUploadWorkoutVideo(e: React.FormEvent) {
    e.preventDefault();
    setUploadingVideo(true);
    try {
      let finalUrl = vidUrl.trim();
      if (vidFile) {
        finalUrl = await uploadMediaFile('workout_videos', vidFile);
      }
      if (!finalUrl) return;
      await saveWorkoutVideo({
        videoId: makeId('vid'),
        title: vidTitle,
        category: vidCategory,
        difficulty: vidDifficulty,
        durationMinutes: Number(vidDuration) || 20,
        videoUrl: finalUrl,
        thumbnailUrl:
          vidCategory.toLowerCase().includes('condition') || vidCategory.toLowerCase().includes('hiit')
            ? WORKOUT_CONDITIONING_URL
            : WORKOUT_STRENGTH_URL,
        trainerId: userProfile.uid,
        trainerName: userProfile.displayName,
        targetClientId: vidTarget,
      });
      setVidTitle('');
      setVidUrl('');
      setVidFile(null);
      setActionMsg('Workout video published.');
      await loadAll();
    } finally {
      setUploadingVideo(false);
    }
  }

  async function handleCreateFollowUp(e: React.FormEvent) {
    e.preventDefault();
    await saveFollowUp(
      {
        followUpId: makeId('fu'),
        leadName: fuName,
        phone: fuPhone,
        category: fuCategory,
        status: 'open',
        followUpDate: fuDate,
        notes: fuNotes,
        createdBy: userProfile.uid,
      },
      true,
    );
    setFuName('');
    setFuPhone('');
    setFuNotes('');
    await loadAll();
  }

  async function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    await saveExpense({
      expenseId: makeId('exp'),
      title: expTitle,
      category: expCategory,
      amount: Number(expAmount) || 0,
      dateKey: todayDateKey(),
      recordedBy: userProfile.uid,
    });
    setExpTitle('');
    setExpAmount('');
    await loadAll();
  }

  async function handleBroadcastNotif(e: React.FormEvent) {
    e.preventDefault();
    await sendNotification({
      targetUserId: 'all',
      targetRole: notifRole,
      category: notifCategory,
      title: notifTitle,
      message: notifMsg,
      createdBy: userProfile.uid,
    });
    setNotifTitle('');
    setNotifMsg('');
    setActionMsg('Notification broadcast sent.');
    await onRefreshNotifications();
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setLogoStatus(null);
    const nextSettings: AppSettings = {
      ...settings,
      updatedBy: userProfile.uid,
    };
    await saveAppSettings(nextSettings);
    onBrandingUpdated?.(nextSettings);
    setLogoStatus('Settings, OTP security policy, and club branding saved.');
    await loadAll();
  }

  async function handleLogoUpload(file: File) {
    if (!file.type.startsWith('image/')) {
      setLogoStatus('Please choose an image file (PNG, JPG, WebP, or SVG).');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setLogoStatus('Logo image must be under 5 MB.');
      return;
    }
    setUploadingLogo(true);
    setLogoStatus(null);
    try {
      const uploadedUrl = await uploadMediaFile('brand_assets', file);
      const nextSettings: AppSettings = {
        ...settings,
        logoUrl: uploadedUrl,
        updatedBy: userProfile.uid,
      };
      setSettings(nextSettings);
      await saveAppSettings(nextSettings);
      onBrandingUpdated?.(nextSettings);
      setLogoStatus('Club logo uploaded and applied across the app.');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to upload logo file.';
      setLogoStatus(`Upload failed (${msg}). You can paste a direct image URL below or attach your logo image in chat.`);
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleResetDefaultLogo() {
    const nextSettings: AppSettings = {
      ...settings,
      logoUrl: '',
      updatedBy: userProfile.uid,
    };
    setSettings(nextSettings);
    await saveAppSettings(nextSettings);
    onBrandingUpdated?.(nextSettings);
    setLogoStatus('Reverted to the built-in default HIGH FITNESS logo.');
  }

  function handleFullJsonBackup() {
    exportJsonBackup(`high-fitness-backup-${today}.json`, {
      exportedAt: new Date().toISOString(),
      gymName: settings.gymName,
      settings,
      plans,
      clients,
      memberships,
      payments,
      agreementVersions,
      agreementAcceptances: acceptances,
      physicalIdCards: idCards,
      attendance,
      auditLogs,
      staff: staffList,
      trainers,
      followUps,
      expenses,
      workoutPlans,
      workoutVideos,
    });
    setActionMsg('Full HIGH FITNESS database JSON backup downloaded.');
  }

  return (
    <AppShell
      userProfile={userProfile}
      tabs={ADMIN_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onMarkNotificationRead={onMarkNotificationRead}
      onSignOut={onSignOut}
      logoUrl={settings.logoUrl}
      gymName={settings.gymName}
    >
      {error && (
        <div className="mb-5 text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-[#FCA5A5] underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {actionMsg && (
        <div className="mb-5 text-xs text-[#86EFAC] bg-[#0F2417] border border-[#166534] rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{actionMsg}</span>
          <button type="button" onClick={() => setActionMsg(null)} className="text-[#86EFAC] underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#F4F5F7]">
                {settings.gymName || 'HIGH FITNESS'} Executive Overview
              </h1>
              <p className="text-xs text-[#8D95A3]">
                Live Firestore Operations · IST {today} · Active Agreement {activeAgreement?.version || settings.activeAgreementVersion}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openActivationForClient(null, 1)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>New Member Activation Wizard</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('checkin')}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#13151C] border border-[#D4AF37]/40 text-xs font-medium text-[#E6C667] flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>4-Way Reception Check-In</span>
              </button>
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#13151C] border border-[#272932] text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 hover:border-[#D4AF37] cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-[#D4AF37]" />
                <span>Camera QR Scanner</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: 'Total Members', value: metrics.totalClients },
              { label: 'Active (Entry Unlocked)', value: metrics.activeMembers },
              { label: 'Expired Memberships', value: metrics.expiredMembers },
              { label: 'Pending Agreement / Pay', value: metrics.pendingVerification },
              { label: "Today's Entry Check-Ins", value: metrics.todayCheckIns },
              { label: 'Monthly Revenue', value: `${settings.currencyCode} ${metrics.monthlyRevenue.toLocaleString()}` },
              { label: 'Pending Balances', value: `${settings.currencyCode} ${metrics.pendingPayments.toLocaleString()}` },
              { label: `Expiring Within ${settings.expiryReminderDays}d`, value: metrics.expiringSoon },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4 sm:p-5 space-y-1.5"
              >
                <div className="text-xs text-[#8D95A3]">{kpi.label}</div>
                <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-[#F4F5F7]">
                  {loading ? '—' : kpi.value}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#F4F5F7]">
                Revenue &amp; Check-In Trend (Last 14 Active Days)
              </h2>
              <button
                type="button"
                onClick={loadAll}
                className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#171921] text-xs text-[#C0C5CE] flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>

            {revenueChartData.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#8D95A3]">
                No transactions or attendance recorded yet. Launch the Member Activation Wizard to enroll members.
              </div>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={revenueChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1E2028" />
                    <XAxis dataKey="date" stroke="#8D95A3" fontSize={11} />
                    <YAxis stroke="#8D95A3" fontSize={11} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#0F1014',
                        border: '1px solid #272932',
                        borderRadius: '12px',
                        fontSize: '12px',
                      }}
                    />
                    <Bar dataKey="revenue" name="Revenue" fill="#D4AF37" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="checkins" name="Check-Ins" fill="#C0C5CE" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4-WAY CHECK-IN & ATTENDANCE TAB */}
      {activeTab === 'checkin' && (
        <div className="space-y-6">
          <ReceptionCheckInPanel
            clients={clients}
            idCards={idCards}
            staffUid={userProfile.uid}
            staffName={userProfile.displayName}
            staffRole="admin"
            canManualOverride={true}
            onCheckInCompleted={loadAll}
          />

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
              Attendance &amp; Verification Ledger ({attendance.length})
            </h3>
            {attendance.length === 0 ? (
              <p className="text-xs text-[#8D95A3]">No member check-ins logged yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                      <th className="py-3 px-3">Date</th>
                      <th className="py-3 px-3">Member</th>
                      <th className="py-3 px-3">Method</th>
                      <th className="py-3 px-3">Check-In / Out</th>
                      <th className="py-3 px-3">Verified By &amp; Reason</th>
                      <th className="py-3 px-3">Outcome</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1C23]">
                    {attendance.slice(0, 60).map((a) => (
                      <tr key={a.attendanceId}>
                        <td className="py-3 px-3 font-mono tabular-nums text-[#8D95A3]">{a.dateKey}</td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-[#F4F5F7]">{a.clientName}</div>
                          <div className="font-mono text-[11px] text-[#E6C667]">{a.memberCode || '—'}</div>
                        </td>
                        <td className="py-3 px-3 uppercase text-[#C0C5CE]">
                          {(a.checkInMethod || 'qr').replace('_', ' ')}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-[#F4F5F7]">
                          {a.checkInTime} {a.checkOutTime ? `→ ${a.checkOutTime}` : ''}
                        </td>
                        <td className="py-3 px-3 text-[#8D95A3]">
                          <div>{a.staffName || a.verifiedBy}</div>
                          {a.reason && <div className="text-[11px] text-[#C0C5CE]">{a.reason}</div>}
                        </td>
                        <td className="py-3 px-3 font-semibold text-[#86EFAC]">
                          {a.resultStatus || 'Entry Allowed'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MEMBERS DIRECTORY TAB */}
      {activeTab === 'clients' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <input
                type="search"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search by Member ID (HF-...), name, mobile, email..."
                className="w-full sm:w-80 min-h-[44px] bg-[#0F1014] border border-[#22242D] rounded-xl px-3.5 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
              />
              <select
                value={clientStatusFilter}
                onChange={(e) => setClientStatusFilter(e.target.value)}
                className="min-h-[44px] bg-[#0F1014] border border-[#22242D] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="unaccepted">Agreement Not Accepted</option>
                <option value="expired">Expired</option>
                <option value="frozen">Frozen</option>
                <option value="suspended">Suspended</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openActivationForClient(null, 1)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Activation Wizard</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditingClient(null);
                  setEditingMedical(null);
                  setClientModalOpen(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#13151C] border border-[#272932] text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4 text-[#D4AF37]" />
                <span>Quick Profile Only</span>
              </button>
            </div>
          </div>

          {filteredClients.length === 0 ? (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-[#8D95A3]">No members match your filter.</p>
            </div>
          ) : (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#1E2028] text-xs text-[#8D95A3]">
                    <th className="py-3.5 px-4 font-medium">Member &amp; ID</th>
                    <th className="py-3.5 px-4 font-medium">Contact</th>
                    <th className="py-3.5 px-4 font-medium">Plan &amp; Expiry</th>
                    <th className="py-3.5 px-4 font-medium">Compliance &amp; Entry Gate</th>
                    <th className="py-3.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {filteredClients.map((c) => {
                    const memberAcceptance = acceptances.find((a) => a.clientId === c.clientId);
                    return (
                      <tr key={c.clientId} className="hover:bg-[#14161D]">
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-[#F4F5F7]">
                            {c.fullName} {c.isMinor ? '· Youth' : ''}
                          </div>
                          <div className="text-xs font-mono text-[#E6C667]">
                            {c.memberCode || 'ID Pending Agreement'}
                          </div>
                          <div className="text-[11px] text-[#8D95A3]">
                            Trainer: {c.assignedTrainerName || 'Unassigned'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#C0C5CE]">
                          <div className="font-mono tabular-nums">{c.mobile}</div>
                          <div className="text-[#8D95A3]">{c.email || 'No email'}</div>
                        </td>
                        <td className="py-3.5 px-4 text-xs">
                          <div className="text-[#F4F5F7] font-medium">{c.currentPlanName || 'No Plan'}</div>
                          <div className="font-mono tabular-nums text-[#8D95A3]">
                            {c.membershipExpiryDate ? `Exp: ${c.membershipExpiryDate}` : 'Unscheduled'}
                          </div>
                          <div className="text-[11px] uppercase font-semibold text-[#E6C667] mt-0.5">
                            {c.membershipStatus} · Pay: {c.paymentStatus || 'unpaid'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-xs space-y-1">
                          <div className={c.agreementAccepted ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>
                            {c.agreementAccepted
                              ? `Agreement Accepted (${c.acceptedAgreementVersion || 'V1.0'})`
                              : 'Agreement Pending'}
                          </div>
                          <div className={c.entryAccessActive ? 'text-[#86EFAC]' : 'text-[#FDE68A]'}>
                            {c.entryAccessActive ? 'QR + OTP + Card Unlocked' : 'Entry Locked'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {(!c.agreementAccepted || c.paymentStatus !== 'completed') && (
                            <button
                              type="button"
                              onClick={() => openActivationForClient(c, c.paymentStatus === 'completed' ? 4 : 2)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
                            >
                              Complete Activation
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditClient(c)}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#171921] text-xs text-[#F4F5F7] border border-[#272932] cursor-pointer"
                          >
                            Edit / Medical
                          </button>
                          {memberAcceptance && (
                            <button
                              type="button"
                              onClick={() => setViewingAcceptance(memberAcceptance)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#171921] text-xs text-[#E6C667] border border-[#272932] cursor-pointer"
                            >
                              Agreement
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleOpenOrIssueIdCard(c)}
                            disabled={!c.agreementAccepted}
                            title={c.agreementAccepted ? 'View or Issue Physical ID Card' : 'Requires accepted agreement'}
                            className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#171921] text-xs text-[#C0C5CE] border border-[#272932] disabled:opacity-40 cursor-pointer"
                          >
                            ID Card
                          </button>
                          {c.agreementAccepted && (
                            <button
                              type="button"
                              onClick={() => handleRevokeAndRenewQr(c)}
                              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#2B1215] text-xs text-[#FCA5A5] cursor-pointer"
                              title="Revoke current QR token and issue a fresh token"
                            >
                              Rotate QR
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* AGREEMENTS & IMMUTABLE ACCEPTANCES TAB */}
      {activeTab === 'agreements' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handlePublishAgreement}
              className="lg:col-span-6 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Publish Agreement Version
                </h3>
                <span className="text-xs font-mono text-[#E6C667]">
                  Active: {activeAgreement?.version || settings.activeAgreementVersion}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Version Tag *</span>
                  <input
                    type="text"
                    required
                    value={newAgrVersion}
                    onChange={(e) => setNewAgrVersion(e.target.value)}
                    placeholder="HF-MA-V1.1"
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Document Title *</span>
                  <input
                    type="text"
                    required
                    value={newAgrTitle}
                    onChange={(e) => setNewAgrTitle(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Full Agreement Legal Text *</span>
                <textarea
                  rows={10}
                  required
                  value={newAgrContent}
                  onChange={(e) => setNewAgrContent(e.target.value)}
                  className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2.5 text-xs text-[#C0C5CE] leading-relaxed"
                />
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[#F4F5F7] cursor-pointer">
                <input
                  type="checkbox"
                  checked={newAgrReaccept}
                  onChange={(e) => setNewAgrReaccept(e.target.checked)}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
                <span>
                  Require existing members to re-accept this updated agreement version before next gym entry
                </span>
              </label>

              <button
                type="submit"
                disabled={publishingAgr}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
              >
                {publishingAgr ? 'Publishing...' : 'Publish New Agreement Version'}
              </button>
            </form>

            <div className="lg:col-span-6 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Agreement Version History ({agreementVersions.length})
              </h3>
              <div className="space-y-3 max-h-[430px] overflow-y-auto pr-1">
                {agreementVersions.map((ver) => (
                  <div
                    key={ver.agreementId}
                    className={`p-4 rounded-xl border space-y-1.5 ${
                      ver.isActive
                        ? 'bg-[#17150E] border-[#D4AF37]/50'
                        : 'bg-[#090A0D] border-[#1E2028]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-[#E6C667]">{ver.version}</span>
                      <span className="text-[11px] uppercase font-semibold text-[#C0C5CE]">
                        {ver.isActive ? 'ACTIVE' : 'ARCHIVED'}
                        {ver.requiresReacceptance ? ' · RE-ACCEPTANCE REQ.' : ''}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-[#F4F5F7]">{ver.title}</div>
                    <div className="text-[11px] text-[#8D95A3] line-clamp-3">{ver.content}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Immutable Digital Acceptance Records ({acceptances.length})
                </h3>
                <p className="text-xs text-[#8D95A3]">
                  Tamper-protected records storing IST date/time, server UTC timestamp, lawful IP, electronic signature, and full agreement snapshot.
                </p>
              </div>
              <input
                type="search"
                value={acceptanceSearch}
                onChange={(e) => setAcceptanceSearch(e.target.value)}
                placeholder="Filter by Member ID, name, mobile, version..."
                className="w-full sm:w-72 min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-1.5 text-xs text-[#F4F5F7]"
              />
            </div>

            {filteredAcceptances.length === 0 ? (
              <p className="text-xs text-[#8D95A3]">No agreement acceptances recorded yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                      <th className="py-3 px-3">Acceptance ID</th>
                      <th className="py-3 px-3">Member &amp; ID</th>
                      <th className="py-3 px-3">Plan · Version</th>
                      <th className="py-3 px-3">IST Date &amp; Time</th>
                      <th className="py-3 px-3">Signature &amp; IP</th>
                      <th className="py-3 px-3 text-right">Record</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1C23]">
                    {filteredAcceptances.map((rec) => (
                      <tr key={rec.acceptanceId}>
                        <td className="py-3 px-3 font-mono text-[#C0C5CE]">{rec.acceptanceId}</td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-[#F4F5F7]">{rec.memberFullName}</div>
                          <div className="font-mono text-[#E6C667]">{rec.memberCode}</div>
                        </td>
                        <td className="py-3 px-3 text-[#C0C5CE]">
                          <div>{rec.membershipPlan}</div>
                          <div className="font-mono text-[11px] text-[#8D95A3]">{rec.agreementVersion}</div>
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-[#F4F5F7]">
                          {rec.acceptanceDateIST} · {rec.acceptanceTimeIST}
                        </td>
                        <td className="py-3 px-3 text-[#8D95A3]">
                          <div className="italic text-[#F4F5F7]">{rec.digitalSignature}</div>
                          <div className="font-mono text-[11px]">IP: {rec.ipAddress}</div>
                        </td>
                        <td className="py-3 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => setViewingAcceptance(rec)}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-xs text-[#E6C667] cursor-pointer"
                          >
                            View / Print
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PHYSICAL ID CARDS TAB */}
      {activeTab === 'idcards' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                Physical ID Card Management ({idCards.length})
              </h2>
              <p className="text-xs text-[#8D95A3]">
                Cards can only be issued after payment confirmation and Digital Membership Agreement acceptance.
              </p>
            </div>
            <input
              type="search"
              value={cardSearch}
              onChange={(e) => setCardSearch(e.target.value)}
              placeholder="Search Card No, Member ID, Name..."
              className="w-full sm:w-72 min-h-[42px] bg-[#0F1014] border border-[#22242D] rounded-xl px-3.5 py-2 text-xs text-[#F4F5F7]"
            />
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                  <th className="py-3 px-4">Card Number</th>
                  <th className="py-3 px-4">Member &amp; ID</th>
                  <th className="py-3 px-4">Plan · Expiry</th>
                  <th className="py-3 px-4">Issued</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Manage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1C23]">
                {filteredIdCards.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#8D95A3]">
                      No physical ID cards issued yet. Issue from the Members tab after agreement acceptance.
                    </td>
                  </tr>
                ) : (
                  filteredIdCards.map((card) => {
                    const matchedClient = clients.find((c) => c.clientId === card.clientId);
                    return (
                      <tr key={card.cardId}>
                        <td className="py-3 px-4 font-mono text-[#E6C667]">{card.cardNumber}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#F4F5F7]">{card.memberName}</div>
                          <div className="font-mono text-[#8D95A3]">{card.memberCode}</div>
                        </td>
                        <td className="py-3 px-4 text-[#C0C5CE]">
                          <div>{card.planName}</div>
                          <div className="font-mono text-[#8D95A3]">Exp: {card.expiryDate}</div>
                        </td>
                        <td className="py-3 px-4 font-mono text-[#8D95A3]">{card.issuedDate}</td>
                        <td className="py-3 px-4 uppercase font-semibold">
                          <span className={card.status === 'active' ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>
                            {card.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          {matchedClient && (
                            <button
                              type="button"
                              onClick={() => setViewingCard({ card, client: matchedClient })}
                              className="min-h-[34px] px-3 py-1 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-xs text-[#E6C667] cursor-pointer"
                            >
                              Print / Reissue / Status
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* PLANS & MEMBERSHIPS TAB (Strictly 3 Plans — NO Yearly Plan) */}
      {activeTab === 'memberships' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreatePlan}
              className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
            >
              <div>
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Add / Configure Membership Plan
                </h3>
                <p className="text-xs text-[#8D95A3]">
                  HIGH FITNESS supports strictly 3 durations: Monthly, Quarterly (3 Months), and Half-Yearly (6 Months).
                </p>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Plan Name *</span>
                <input
                  type="text"
                  required
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder="Quarterly Gold Performance (3 Months)"
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>

              <div className="grid grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Duration</span>
                  <select
                    value={planType}
                    onChange={(e) => {
                      const val = e.target.value as PlanDurationType;
                      setPlanType(val);
                      if (val === 'monthly') setPlanDays('30');
                      if (val === 'three_month') setPlanDays('90');
                      if (val === 'six_month') setPlanDays('180');
                    }}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-2 py-2 text-xs text-[#F4F5F7]"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="three_month">Quarterly (3M)</option>
                    <option value="six_month">Half-Yearly (6M)</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Days</span>
                  <input
                    type="number"
                    required
                    min={1}
                    max={185}
                    value={planDays}
                    onChange={(e) => setPlanDays(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Price ({settings.currencyCode})</span>
                  <input
                    type="number"
                    required
                    min={0}
                    value={planPrice}
                    onChange={(e) => setPlanPrice(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Description</span>
                <input
                  type="text"
                  value={planDesc}
                  onChange={(e) => setPlanDesc(e.target.value)}
                  placeholder="Full gym floor, locker access, and coaching assessment"
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>

              <label className="flex items-center gap-2.5 text-xs text-[#C0C5CE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={planDiscountable}
                  onChange={(e) => setPlanDiscountable(e.target.checked)}
                  className="w-4 h-4 accent-[#D4AF37]"
                />
                <span>Eligible for App Promo Discount ({settings.hiveAppDiscountPercent}%)</span>
              </label>

              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
              >
                Save Membership Plan
              </button>
            </form>

            <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Official HIGH FITNESS Plans ({plans.length})
              </h3>
              <div className="divide-y divide-[#1E2028]">
                {plans.map((p) => (
                  <div key={p.planId} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-[180px] flex-1">
                      <div className="text-sm font-semibold text-[#F4F5F7]">{p.name}</div>
                      <div className="text-xs text-[#8D95A3]">
                        {p.durationDays} days · {p.hiveAppDiscountEligible ? 'Discount Eligible' : 'Standard Rate'}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        value={editingPlanPrices[p.planId] ?? String(p.price)}
                        onChange={(e) =>
                          setEditingPlanPrices({ ...editingPlanPrices, [p.planId]: e.target.value })
                        }
                        className="w-28 min-h-[36px] bg-[#070709] border border-[#272932] rounded-lg px-2.5 py-1 text-xs font-mono tabular-nums text-[#E6C667]"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdatePlanPrice(p)}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-xs text-[#E6C667] cursor-pointer"
                      >
                        Update Price
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await saveMembershipPlan({ ...p, isActive: !p.isActive }, false);
                          await loadAll();
                        }}
                        className="min-h-[36px] px-3 py-1 rounded-lg bg-[#171921] border border-[#272932] text-xs text-[#C0C5CE] cursor-pointer"
                      >
                        {p.isActive ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Active &amp; Historical Subscriptions
              </h3>
              <button
                type="button"
                onClick={() => {
                  setCheckoutClient(null);
                  setCheckoutOpen(true);
                }}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] cursor-pointer"
              >
                Assign / Renew Membership
              </button>
            </div>
            {memberships.length === 0 ? (
              <p className="text-sm text-[#8D95A3]">No memberships assigned yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                      <th className="py-3 px-3">Member</th>
                      <th className="py-3 px-3">Plan</th>
                      <th className="py-3 px-3">Validity</th>
                      <th className="py-3 px-3">Paid / Due</th>
                      <th className="py-3 px-3">Status</th>
                      <th className="py-3 px-3 text-right">Manage</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1C23]">
                    {memberships.map((m) => (
                      <tr key={m.membershipId}>
                        <td className="py-3 px-3">
                          <div className="font-medium text-[#F4F5F7]">{m.clientName}</div>
                          <div className="font-mono text-[11px] text-[#E6C667]">{m.memberCode || '—'}</div>
                        </td>
                        <td className="py-3 px-3 text-[#C0C5CE]">{m.planName}</td>
                        <td className="py-3 px-3 font-mono tabular-nums text-[#8D95A3]">
                          {m.startDate} to {m.endDate}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-[#F4F5F7]">
                          {settings.currencyCode} {m.paidAmount} / Due {m.balanceDue}
                        </td>
                        <td className="py-3 px-3 uppercase font-semibold text-[#E6C667]">
                          {m.status}
                        </td>
                        <td className="py-3 px-3 text-right space-x-1.5 whitespace-nowrap">
                          {m.status === 'active' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updateMembershipStatus(
                                  m.membershipId,
                                  m.clientId,
                                  'frozen',
                                  'Admin freeze',
                                  true,
                                  userProfile.uid,
                                  'admin',
                                  m.clientName,
                                );
                                await loadAll();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
                            >
                              Freeze
                            </button>
                          )}
                          {m.status === 'frozen' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updateMembershipStatus(
                                  m.membershipId,
                                  m.clientId,
                                  'active',
                                  'Unfrozen by Admin',
                                  true,
                                  userProfile.uid,
                                  'admin',
                                  m.clientName,
                                );
                                await loadAll();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#86EFAC] cursor-pointer"
                            >
                              Unfreeze
                            </button>
                          )}
                          {m.status !== 'suspended' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updateMembershipStatus(
                                  m.membershipId,
                                  m.clientId,
                                  'suspended',
                                  'Admin suspension',
                                  true,
                                  userProfile.uid,
                                  'admin',
                                  m.clientName,
                                );
                                await loadAll();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#2B1D12] text-[#FDBA74] cursor-pointer"
                            >
                              Suspend
                            </button>
                          )}
                          {m.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updateMembershipStatus(
                                  m.membershipId,
                                  m.clientId,
                                  'cancelled',
                                  'Admin cancel',
                                  true,
                                  userProfile.uid,
                                  'admin',
                                  m.clientName,
                                );
                                await loadAll();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#2B1215] text-[#FCA5A5] cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* PAYMENTS & EXPENSES TAB */}
      {activeTab === 'payments' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-semibold text-[#F4F5F7]">
                Payment Ledger &amp; Expenses
              </h2>
              <p className="text-xs text-[#8D95A3] font-mono tabular-nums">
                Monthly Revenue: {settings.currencyCode} {metrics.monthlyRevenue.toLocaleString()} · Expenses: {settings.currencyCode} {metrics.totalExpenses.toLocaleString()} · Net: {settings.currencyCode} {(metrics.monthlyRevenue - metrics.totalExpenses).toLocaleString()}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCheckoutClient(null);
                setCheckoutOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Record Payment</span>
            </button>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                  <th className="py-3 px-4">Receipt &amp; Ref</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Original · Discount · Paid · Balance</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1C23]">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#8D95A3]">
                      No payment records yet.
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => (
                    <tr key={p.paymentId}>
                      <td className="py-3 px-4">
                        <div className="font-mono text-[#E6C667]">{p.receiptNumber}</div>
                        <div className="font-mono text-[11px] text-[#8D95A3]">{p.transactionRef || '—'}</div>
                      </td>
                      <td className="py-3 px-4 text-[#F4F5F7] font-medium">
                        <div>{p.clientName}</div>
                        <div className="font-mono text-[11px] text-[#8D95A3]">{p.memberCode || ''}</div>
                      </td>
                      <td className="py-3 px-4 uppercase text-[#C0C5CE]">
                        {p.paymentMethod.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#F4F5F7]">
                        {p.originalAmount} · -{p.discountAmount} · Paid {p.paidAmount} · Due {p.balanceAfter}
                      </td>
                      <td className="py-3 px-4 uppercase font-semibold">
                        <span className={p.status === 'completed' ? 'text-[#86EFAC]' : p.status === 'pending' ? 'text-[#FDE68A]' : 'text-[#FCA5A5]'}>
                          {p.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        {p.status === 'pending' && p.balanceAfter > 0 && (
                          <button
                            type="button"
                            onClick={() => handleMarkPaymentPaid(p)}
                            className="px-2.5 py-1 rounded-lg bg-[#0F2417] border border-[#166534] text-[#86EFAC] cursor-pointer"
                          >
                            Mark Paid
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(p)}
                          className="px-2.5 py-1 rounded-lg bg-[#171921] border border-[#272932] text-[#F4F5F7] cursor-pointer"
                        >
                          Receipt
                        </button>
                        {p.status !== 'refunded' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await refundPayment(p.paymentId);
                              await loadAll();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#2B1215] text-[#FCA5A5] cursor-pointer"
                          >
                            Refund
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleAddExpense}
              className="lg:col-span-4 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Log Gym Expense
              </h3>
              <input
                type="text"
                required
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="Rent / Electricity / Maintenance"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <input
                type="text"
                required
                value={expCategory}
                onChange={(e) => setExpCategory(e.target.value)}
                placeholder="Category"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <input
                type="number"
                required
                min={1}
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                placeholder={`Amount (${settings.currencyCode})`}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
              />
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] cursor-pointer"
              >
                Save Expense
              </button>
            </form>

            <div className="lg:col-span-8 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Recorded Expenses ({expenses.length})
              </h3>
              {expenses.length === 0 ? (
                <p className="text-xs text-[#8D95A3]">No expenses logged yet.</p>
              ) : (
                <div className="divide-y divide-[#1E2028] text-xs">
                  {expenses.map((ex) => (
                    <div key={ex.expenseId} className="py-2.5 flex items-center justify-between">
                      <div>
                        <div className="font-medium text-[#F4F5F7]">{ex.title}</div>
                        <div className="text-[#8D95A3]">
                          {ex.category} · {ex.dateKey}
                        </div>
                      </div>
                      <div className="font-mono tabular-nums font-semibold text-[#FCA5A5]">
                        {settings.currencyCode} {ex.amount}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* WORKOUTS & VIDEOS TAB */}
      {activeTab === 'workouts' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateWorkoutPlan}
              className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                <Dumbbell className="w-4 h-4 text-[#D4AF37]" />
                <span>Assign Workout Plan</span>
              </h3>
              <select
                required
                value={wpClientId}
                onChange={(e) => setWpClientId(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                {clients.length === 0 && <option value="">Register a member first</option>}
                {clients.map((c) => (
                  <option key={c.clientId} value={c.clientId}>
                    {c.fullName} {c.memberCode ? `(${c.memberCode})` : ''}
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={wpTitle}
                onChange={(e) => setWpTitle(e.target.value)}
                placeholder="Program Title (e.g. 6-Week Strength Split)"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <input
                type="text"
                required
                value={wpGoal}
                onChange={(e) => setWpGoal(e.target.value)}
                placeholder="Target Outcome"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <input
                type="text"
                required
                value={wpDays}
                onChange={(e) => setWpDays(e.target.value)}
                placeholder="Schedule Days"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <textarea
                rows={4}
                required
                value={wpExercises}
                onChange={(e) => setWpExercises(e.target.value)}
                placeholder="Day 1: Squat 4x6, Romanian Deadlift 3x8..."
                className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <button
                type="submit"
                disabled={clients.length === 0}
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs disabled:opacity-50 cursor-pointer"
              >
                Publish Workout Plan
              </button>
            </form>

            <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Published Workout Plans ({workoutPlans.length})
              </h3>
              {workoutPlans.length === 0 ? (
                <p className="text-xs text-[#8D95A3]">No workout plans published yet.</p>
              ) : (
                <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                  {workoutPlans.map((p) => (
                    <div key={p.planId} className="p-4 rounded-xl bg-[#090A0D] border border-[#1E2028] space-y-1.5">
                      <div className="flex justify-between gap-2">
                        <span className="font-semibold text-sm text-[#F4F5F7]">{p.title}</span>
                        <span className="text-xs text-[#E6C667]">{p.clientName}</span>
                      </div>
                      <div className="text-xs text-[#8D95A3]">
                        {p.scheduleDays} · {p.goal}
                      </div>
                      <pre className="text-xs text-[#C0C5CE] whitespace-pre-wrap font-sans leading-relaxed">
                        {p.exercisesText}
                      </pre>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleUploadWorkoutVideo}
              className="lg:col-span-4 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                <Upload className="w-4 h-4 text-[#D4AF37]" />
                <span>Publish Workout Video</span>
              </h3>
              <input
                type="text"
                required
                value={vidTitle}
                onChange={(e) => setVidTitle(e.target.value)}
                placeholder="Video Title"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={vidCategory}
                  onChange={(e) => setVidCategory(e.target.value)}
                  placeholder="Category"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <select
                  value={vidDifficulty}
                  onChange={(e) => setVidDifficulty(e.target.value as WorkoutVideo['difficulty'])}
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                >
                  <option value="beginner">Beginner</option>
                  <option value="intermediate">Intermediate</option>
                  <option value="advanced">Advanced</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  required
                  min={1}
                  value={vidDuration}
                  onChange={(e) => setVidDuration(e.target.value)}
                  placeholder="Minutes"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
                />
                <select
                  value={vidTarget}
                  onChange={(e) => setVidTarget(e.target.value)}
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="all">All Members</option>
                  {clients
                    .filter((c) => c.userId)
                    .map((c) => (
                      <option key={c.clientId} value={c.userId}>
                        {c.fullName}
                      </option>
                    ))}
                </select>
              </div>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Upload Video File</span>
                <input
                  type="file"
                  accept="video/*"
                  onChange={(e) => setVidFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-[#C0C5CE]"
                />
              </label>
              <input
                type="url"
                value={vidUrl}
                onChange={(e) => setVidUrl(e.target.value)}
                placeholder="Or paste video URL (https://...)"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <button
                type="submit"
                disabled={uploadingVideo}
                className="w-full min-h-[44px] rounded-xl bg-[#171921] border border-[#D4AF37]/50 text-[#E6C667] font-semibold text-xs disabled:opacity-50 cursor-pointer"
              >
                {uploadingVideo ? 'Uploading...' : 'Publish Workout Video'}
              </button>
            </form>

            <div className="lg:col-span-8 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                <Video className="w-4 h-4 text-[#D4AF37]" />
                <span>Workout Video Library ({workoutVideos.length})</span>
              </h3>
              {workoutVideos.length === 0 ? (
                <p className="text-xs text-[#8D95A3]">No workout videos published yet.</p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-4">
                  {workoutVideos.map((v) => (
                    <div key={v.videoId} className="bg-[#090A0D] border border-[#1E2028] rounded-xl overflow-hidden">
                      <div className="aspect-video bg-[#070709]">
                        <img
                          src={v.thumbnailUrl || WORKOUT_STRENGTH_URL}
                          alt={v.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover opacity-80"
                        />
                      </div>
                      <div className="p-3.5 space-y-1.5">
                        <div className="font-semibold text-sm text-[#F4F5F7]">{v.title}</div>
                        <div className="text-xs text-[#8D95A3] capitalize">
                          {v.category} · {v.difficulty} · {v.durationMinutes} min
                        </div>
                        <a
                          href={v.videoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex min-h-[34px] items-center px-3 py-1 rounded-lg bg-[#171921] border border-[#272932] text-xs font-medium text-[#E6C667]"
                        >
                          Open Video
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* STAFF, TRAINERS & AUDIT LOGS TAB */}
      {activeTab === 'team' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            <form
              onSubmit={handleCreateStaff}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Invite Reception Staff Member
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Full Name"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="email"
                  required
                  value={staffEmail}
                  onChange={(e) => setStaffEmail(e.target.value)}
                  placeholder="Google / Login Email"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="tel"
                  required
                  value={staffMobile}
                  onChange={(e) => setStaffMobile(e.target.value)}
                  placeholder="Mobile"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="text"
                  required
                  value={staffDesignation}
                  onChange={(e) => setStaffDesignation(e.target.value)}
                  placeholder="Designation"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </div>

              <div className="space-y-2">
                <span className="text-xs text-[#C0C5CE]">Configurable Staff Permissions</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {ALL_STAFF_PERMISSIONS.map((perm) => (
                    <label key={perm.id} className="flex items-center gap-2 text-xs text-[#C0C5CE] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={staffPerms.includes(perm.id)}
                        onChange={(e) => {
                          if (e.target.checked) setStaffPerms([...staffPerms, perm.id]);
                          else setStaffPerms(staffPerms.filter((p) => p !== perm.id));
                        }}
                        className="w-4 h-4 accent-[#D4AF37]"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
              >
                Create Staff Account &amp; Invite
              </button>
            </form>

            <form
              onSubmit={handleCreateTrainer}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Invite &amp; Add Trainer Profile
              </h3>
              <p className="text-xs text-[#8D95A3]">
                Creates both the coach directory record and a role-locked Trainer Login invite (assigned members &amp; workouts only; no billing access).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={trnName}
                  onChange={(e) => setTrnName(e.target.value)}
                  placeholder="Trainer Name"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="email"
                  required
                  value={trnEmail}
                  onChange={(e) => setTrnEmail(e.target.value)}
                  placeholder="Trainer Google / Login Email"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="tel"
                  required
                  value={trnMobile}
                  onChange={(e) => setTrnMobile(e.target.value)}
                  placeholder="Mobile"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="text"
                  required
                  value={trnSpec}
                  onChange={(e) => setTrnSpec(e.target.value)}
                  placeholder="Specialization"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="text"
                  required
                  value={trnSched}
                  onChange={(e) => setTrnSched(e.target.value)}
                  placeholder="Schedule (e.g. Mon-Sat 06:00-14:00)"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="number"
                  required
                  min={1}
                  max={100}
                  value={trnHours}
                  onChange={(e) => setTrnHours(e.target.value)}
                  placeholder="Weekly Target Hours"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-[#171921] border border-[#D4AF37]/50 text-[#E6C667] font-semibold text-xs cursor-pointer"
              >
                Create Trainer Account &amp; Invite
              </button>
            </form>
          </div>

          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Reception Staff ({staffList.length})
              </h3>
              {staffList.length === 0 ? (
                <p className="text-xs text-[#8D95A3]">No staff members added yet.</p>
              ) : (
                <div className="divide-y divide-[#1E2028] text-xs">
                  {staffList.map((s) => (
                    <div key={s.staffId} className="py-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold text-[#F4F5F7]">{s.fullName}</div>
                          <div className="text-[#8D95A3]">
                            {s.designation} · {s.email}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingStaffId(editingStaffId === s.staffId ? null : s.staffId)}
                            className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
                          >
                            Permissions
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await updateStaffPermissions(
                                s.staffId,
                                s.userId,
                                s.permissions,
                                s.status === 'active' ? 'inactive' : 'active',
                              );
                              await loadAll();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#E6C667] cursor-pointer"
                          >
                            {s.status === 'active' ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await removeStaffRecord(s.staffId);
                              await loadAll();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#2B1215] text-[#FCA5A5] cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                      <div className="text-[11px] text-[#A0A7B4]">
                        Permissions: {s.permissions.join(', ') || 'None'}
                      </div>
                      {editingStaffId === s.staffId && (
                        <div className="bg-[#090A0D] border border-[#22242D] rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          {ALL_STAFF_PERMISSIONS.map((perm) => {
                            const has = s.permissions.includes(perm.id);
                            return (
                              <label key={perm.id} className="flex items-center gap-2 text-[11px] text-[#C0C5CE] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={has}
                                  onChange={async (e) => {
                                    const nextPerms = e.target.checked
                                      ? [...s.permissions, perm.id]
                                      : s.permissions.filter((p) => p !== perm.id);
                                    await updateStaffPermissions(s.staffId, s.userId, nextPerms, s.status);
                                    await loadAll();
                                  }}
                                  className="w-3.5 h-3.5 accent-[#D4AF37]"
                                />
                                <span>{perm.label}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Trainers ({trainers.length}) &amp; Team Shifts ({trainerAtt.length + staffAtt.length})
              </h3>
              {trainers.length === 0 ? (
                <p className="text-xs text-[#8D95A3]">No trainers added yet.</p>
              ) : (
                <div className="divide-y divide-[#1E2028] text-xs">
                  {trainers.map((t) => (
                    <div key={t.trainerId} className="py-3">
                      <div className="font-semibold text-[#F4F5F7]">{t.fullName}</div>
                      <div className="text-[#8D95A3]">
                        {t.specialization} · {t.scheduleSummary} · {t.email}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Immutable Audit Logs */}
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#D4AF37]" />
                <span>Immutable Security &amp; Entry Audit Logs ({auditLogs.length})</span>
              </h3>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-[#8D95A3]">No audit events logged yet.</p>
            ) : (
              <div className="overflow-x-auto max-h-[340px]">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                      <th className="py-2.5 px-3">Date &amp; IST</th>
                      <th className="py-2.5 px-3">Action</th>
                      <th className="py-2.5 px-3">Actor Role</th>
                      <th className="py-2.5 px-3">Target</th>
                      <th className="py-2.5 px-3">Outcome &amp; Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1C23]">
                    {auditLogs.slice(0, 80).map((log) => (
                      <tr key={log.logId}>
                        <td className="py-2.5 px-3 font-mono text-[#8D95A3]">
                          {log.dateKey} {log.timeIST}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#E6C667]">{log.action}</td>
                        <td className="py-2.5 px-3 uppercase text-[#C0C5CE]">{log.actorRole}</td>
                        <td className="py-2.5 px-3 text-[#F4F5F7]">{log.targetName}</td>
                        <td className="py-2.5 px-3 text-[#C0C5CE]">
                          <span className="font-semibold">{log.outcome}</span>
                          {log.reason ? ` — ${log.reason}` : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* FOLLOW-UPS TAB */}
      {activeTab === 'followups' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateFollowUp}
            className="lg:col-span-4 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
          >
            <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
              Add Customer Follow-Up
            </h3>
            <input
              type="text"
              required
              value={fuName}
              onChange={(e) => setFuName(e.target.value)}
              placeholder="Lead / Member Name"
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            />
            <input
              type="tel"
              required
              value={fuPhone}
              onChange={(e) => setFuPhone(e.target.value)}
              placeholder="Phone Number"
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            />
            <select
              value={fuCategory}
              onChange={(e) => setFuCategory(e.target.value as FollowUpRecord['category'])}
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            >
              <option value="new_enquiry">New Enquiry</option>
              <option value="trial">Trial Customer</option>
              <option value="interested">Interested Customer</option>
              <option value="pending_membership">Pending Membership</option>
              <option value="expired_membership">Expired Membership</option>
              <option value="payment_reminder">Payment Reminder</option>
              <option value="renewal_reminder">Renewal Reminder</option>
            </select>
            <input
              type="date"
              required
              value={fuDate}
              onChange={(e) => setFuDate(e.target.value)}
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            />
            <textarea
              rows={2}
              value={fuNotes}
              onChange={(e) => setFuNotes(e.target.value)}
              placeholder="Follow-up notes..."
              className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
            >
              Save Follow-Up
            </button>
          </form>

          <div className="lg:col-span-8 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
              Follow-Up Queue ({followUps.length})
            </h3>
            {followUps.length === 0 ? (
              <p className="text-xs text-[#8D95A3]">No follow-ups logged yet.</p>
            ) : (
              <div className="divide-y divide-[#1E2028] text-xs">
                {followUps.map((f) => (
                  <div key={f.followUpId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[#F4F5F7]">
                        {f.leadName} · {f.phone}
                      </div>
                      <div className="text-[#8D95A3]">
                        {f.category.replace('_', ' ')} · Due {f.followUpDate}
                      </div>
                      {f.notes && <div className="text-[#C0C5CE] mt-1">{f.notes}</div>}
                    </div>
                    <select
                      value={f.status}
                      onChange={async (e) => {
                        await saveFollowUp(
                          { ...f, status: e.target.value as FollowUpRecord['status'] },
                          false,
                        );
                        await loadAll();
                      }}
                      className="min-h-[36px] bg-[#171921] border border-[#272932] rounded-lg px-2.5 py-1 text-xs text-[#E6C667]"
                    >
                      <option value="open">Open</option>
                      <option value="contacted">Contacted</option>
                      <option value="converted">Converted</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* REPORTS & FULL BACKUP TAB */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">From Date</span>
                  <input
                    type="date"
                    value={reportStart}
                    onChange={(e) => setReportStart(e.target.value)}
                    className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-1.5 text-xs text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">To Date</span>
                  <input
                    type="date"
                    value={reportEnd}
                    onChange={(e) => setReportEnd(e.target.value)}
                    className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-1.5 text-xs text-[#F4F5F7]"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={handleFullJsonBackup}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Database className="w-4 h-4" />
                <span>Download Full System JSON Backup</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `high-fitness-revenue-${reportStart}-to-${reportEnd}.csv`,
                    payments
                      .filter((p) => p.dateKey >= reportStart && p.dateKey <= reportEnd)
                      .map((p) => ({
                        receiptNumber: p.receiptNumber,
                        transactionRef: p.transactionRef || '',
                        memberCode: p.memberCode || '',
                        clientName: p.clientName,
                        method: p.paymentMethod,
                        originalAmount: p.originalAmount,
                        discountAmount: p.discountAmount,
                        paidAmount: p.paidAmount,
                        balanceAfter: p.balanceAfter,
                        status: p.status,
                        dateKey: p.dateKey,
                      })),
                  )
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Revenue CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `high-fitness-attendance-${reportStart}-to-${reportEnd}.csv`,
                    attendance
                      .filter((a) => a.dateKey >= reportStart && a.dateKey <= reportEnd)
                      .map((a) => ({
                        memberCode: a.memberCode || '',
                        clientName: a.clientName,
                        method: a.checkInMethod || 'qr',
                        dateKey: a.dateKey,
                        checkInTime: a.checkInTime,
                        checkOutTime: a.checkOutTime || '',
                        outcome: a.resultStatus || 'Entry Allowed',
                        staffName: a.staffName || a.verifiedBy,
                        reason: a.reason || '',
                      })),
                  )
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Attendance CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'high-fitness-members.csv',
                    clients.map((c) => ({
                      memberCode: c.memberCode,
                      fullName: c.fullName,
                      mobile: c.mobile,
                      email: c.email,
                      plan: c.currentPlanName || '',
                      expiryDate: c.membershipExpiryDate || '',
                      membershipStatus: c.membershipStatus,
                      agreementAccepted: c.agreementAccepted,
                      acceptedVersion: c.acceptedAgreementVersion || '',
                      entryAccessActive: c.entryAccessActive,
                    })),
                  )
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Members CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'high-fitness-agreement-acceptances.csv',
                    acceptances.map((a) => ({
                      acceptanceId: a.acceptanceId,
                      memberCode: a.memberCode,
                      memberFullName: a.memberFullName,
                      mobileNumber: a.mobileNumber,
                      membershipPlan: a.membershipPlan,
                      agreementVersion: a.agreementVersion,
                      acceptanceDateIST: a.acceptanceDateIST,
                      acceptanceTimeIST: a.acceptanceTimeIST,
                      timeZone: a.timeZone,
                      serverTimestampUtc: a.serverTimestampUtc,
                      digitalSignature: a.digitalSignature,
                      ipAddress: a.ipAddress,
                    })),
                  )
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Agreement Acceptances CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'high-fitness-audit-logs.csv',
                    auditLogs.map((l) => ({
                      logId: l.logId,
                      dateKey: l.dateKey,
                      timeIST: l.timeIST,
                      action: l.action,
                      actorRole: l.actorRole,
                      targetName: l.targetName,
                      method: l.method || '',
                      outcome: l.outcome,
                      reason: l.reason || '',
                    })),
                  )
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Audit Logs CSV</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Filtered Payments</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#E6C667] mt-1">
                {settings.currencyCode}{' '}
                {payments
                  .filter((p) => p.dateKey >= reportStart && p.dateKey <= reportEnd && p.status !== 'refunded')
                  .reduce((s, p) => s + p.paidAmount, 0)
                  .toLocaleString()}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Filtered Check-Ins</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#F4F5F7] mt-1">
                {attendance.filter((a) => a.dateKey >= reportStart && a.dateKey <= reportEnd).length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Accepted Agreements</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#86EFAC] mt-1">
                {acceptances.length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Progress Logs</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#F4F5F7] mt-1">
                {progressLogs.length}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS & BROADCAST NOTIFICATIONS TAB */}
      {activeTab === 'settings' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form
            onSubmit={handleSaveSettings}
            className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
              Application Settings, OTP Policy &amp; Branding
            </h3>

            <div className="bg-[#070709] border border-[#22242D] rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-4">
                <img
                  src={resolveBrandLogoUrl(settings.logoUrl)}
                  alt="Club Logo Preview"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                      e.currentTarget.src = HIVE_LOGO_URL;
                    }
                  }}
                  className="w-24 h-16 rounded-xl object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="text-xs font-semibold text-[#F4F5F7]">Club Logo</div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-xs font-medium text-[#E6C667] flex items-center gap-1.5 cursor-pointer hover:bg-[#1E212B]">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo File'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingLogo}
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            handleLogoUpload(file);
                          }
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    {settings.logoUrl && (
                      <button
                        type="button"
                        onClick={handleResetDefaultLogo}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#13151C] border border-[#272932] text-xs font-medium text-[#C0C5CE] hover:text-[#F4F5F7] cursor-pointer flex items-center gap-1"
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reset Default</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] text-[#8D95A3]">
                  Or paste direct Logo Image URL (PNG / JPG / SVG / WebP)
                </span>
                <input
                  type="url"
                  maxLength={600}
                  value={settings.logoUrl || ''}
                  onChange={(e) => setSettings({ ...settings, logoUrl: e.target.value })}
                  placeholder="https://example.com/your-club-logo.png"
                  className="w-full min-h-[42px] bg-[#0F1014] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
              </label>

              {logoStatus && (
                <p className="text-xs text-[#E6C667] leading-relaxed">{logoStatus}</p>
              )}
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Club Brand Name</span>
              <input
                type="text"
                required
                value={settings.gymName}
                onChange={(e) => setSettings({ ...settings, gymName: e.target.value })}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">App Promo Discount (%)</span>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={settings.hiveAppDiscountPercent}
                  onChange={(e) =>
                    setSettings({ ...settings, hiveAppDiscountPercent: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Currency Code</span>
                <input
                  type="text"
                  maxLength={5}
                  value={settings.currencyCode}
                  onChange={(e) => setSettings({ ...settings, currencyCode: e.target.value.toUpperCase() })}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">OTP Expiry (Minutes)</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={settings.otpExpiryMinutes}
                  onChange={(e) =>
                    setSettings({ ...settings, otpExpiryMinutes: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">OTP Max Attempts</span>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={settings.otpMaxAttempts}
                  onChange={(e) =>
                    setSettings({ ...settings, otpMaxAttempts: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Expiry Reminder Window (Days)</span>
              <input
                type="number"
                min={1}
                max={90}
                value={settings.expiryReminderDays}
                onChange={(e) =>
                  setSettings({ ...settings, expiryReminderDays: Number(e.target.value) })
                }
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
              />
            </label>

            <label className="flex items-center gap-2.5 text-xs text-[#C0C5CE] cursor-pointer">
              <input
                type="checkbox"
                checked={settings.allowClientSelfRegistration}
                onChange={(e) =>
                  setSettings({ ...settings, allowClientSelfRegistration: e.target.checked })
                }
                className="w-4 h-4 accent-[#D4AF37]"
              />
              <span>Allow Member self-registration in Member Login portal</span>
            </label>

            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Save Settings</span>
            </button>
          </form>

          <form
            onSubmit={handleBroadcastNotif}
            className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
          >
            <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
              Send Notification / Announcement
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={notifRole}
                onChange={(e) =>
                  setNotifRole(e.target.value as 'all' | 'client' | 'staff' | 'trainer')
                }
                className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                <option value="all">All Users</option>
                <option value="client">Members</option>
                <option value="staff">Reception Staff</option>
                <option value="trainer">Trainers</option>
              </select>
              <select
                value={notifCategory}
                onChange={(e) => setNotifCategory(e.target.value as NotificationItem['category'])}
                className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                <option value="announcement">Announcement</option>
                <option value="expiry">Membership Expiry</option>
                <option value="renewal">Renewal Offer</option>
                <option value="payment_pending">Pending Payment</option>
                <option value="agreement">Agreement Update</option>
              </select>
            </div>
            <input
              type="text"
              required
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              placeholder="Notification Title"
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            />
            <textarea
              rows={4}
              required
              value={notifMsg}
              onChange={(e) => setNotifMsg(e.target.value)}
              placeholder="Write message..."
              className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-[#171921] border border-[#D4AF37]/50 text-[#E6C667] font-semibold text-xs cursor-pointer"
            >
              Send Notification
            </button>
          </form>
        </div>
      )}

      {/* MODALS */}
      {wizardOpen && (
        <MemberActivationWizard
          currentUserId={userProfile.uid}
          currentUserRole="admin"
          plans={plans.filter((p) => p.isActive)}
          trainers={trainers}
          settings={settings}
          existingClient={wizardClient}
          existingPlanName={wizardClient?.currentPlanName}
          existingStartDate={wizardClient?.membershipStartDate}
          existingExpiryDate={wizardClient?.membershipExpiryDate}
          existingPaymentCompleted={wizardClient?.paymentStatus === 'completed'}
          startAtStep={wizardStep}
          onClose={() => {
            setWizardOpen(false);
            setWizardClient(null);
          }}
          onCompleted={loadAll}
          onOpenIdCard={(card, client) => {
            setWizardOpen(false);
            setViewingCard({ card, client });
          }}
        />
      )}

      {clientModalOpen && (
        <ClientRegistrationModal
          currentUserId={userProfile.uid}
          currentUserRole="admin"
          existingClient={editingClient}
          existingMedical={editingMedical}
          trainers={trainers}
          onClose={() => setClientModalOpen(false)}
          onSaved={loadAll}
        />
      )}

      {qrModalOpen && (
        <QrScannerModal
          verifiedByUid={userProfile.uid}
          verifiedByName={userProfile.displayName}
          verifiedByRole="admin"
          clients={clients}
          onClose={() => setQrModalOpen(false)}
          onRecorded={loadAll}
        />
      )}

      {checkoutOpen && (
        <PaymentCheckoutModal
          currentUserId={userProfile.uid}
          currentUserRole="admin"
          clients={clients}
          plans={plans.filter((p) => p.isActive)}
          settings={settings}
          preselectedClient={checkoutClient}
          onClose={() => setCheckoutOpen(false)}
          onCompleted={loadAll}
        />
      )}

      {receiptPayment && (
        <ReceiptModal
          payment={receiptPayment}
          currencyCode={settings.currencyCode}
          logoUrl={settings.logoUrl}
          gymName={settings.gymName}
          onClose={() => setReceiptPayment(null)}
        />
      )}

      {viewingAcceptance && (
        <AgreementViewerModal
          record={viewingAcceptance}
          onClose={() => setViewingAcceptance(null)}
        />
      )}

      {viewingCard && (
        <PhysicalIdCardModal
          card={viewingCard.card}
          client={viewingCard.client}
          gymName={settings.gymName}
          logoUrl={settings.logoUrl}
          actorUid={userProfile.uid}
          actorRole="admin"
          canManageCards={true}
          onClose={() => setViewingCard(null)}
          onUpdated={loadAll}
        />
      )}
    </AppShell>
  );
}
