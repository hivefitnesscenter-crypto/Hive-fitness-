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
  Bell,
  CalendarClock,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  Edit3,
  FileCheck2,
  HeartPulse,
  IdCard,
  MapPin,
  MessageSquare,
  Plus,
  QrCode,
  RefreshCw,
  Scale,
  Settings,
  Shield,
  Sparkles,
  Tag,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  adminCorrectStaffAttendance,
  adminReplyReviewComplaint,
  deleteDiscountOffer,
  deleteExpenseWithAudit,
  deleteRevenueWithAudit,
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
  fetchDailyWeights,
  fetchDiscountOffers,
  fetchExpenses,
  fetchFinancialAuditLogs,
  fetchFollowUps,
  fetchLeavePermissionRequests,
  fetchMedicalRecord,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchPhysicalIdCards,
  fetchRevenueRecords,
  fetchReviewsComplaints,
  fetchStaffAttendance,
  fetchStaffList,
  fetchWeightCorrections,
  getDefaultAppSettings,
  issuePhysicalIdCard,
  makeId,
  mergeDailyWeightsWithCorrections,
  provisionStaffAccountByAdmin,
  publishAgreementVersion,
  refundPayment,
  removeStaffRecord,
  reviewLeavePermissionRequest,
  revokeAndRenewMemberQr,
  saveAppSettings,
  saveDiscountOffer,
  saveExpense,
  saveMembershipPlan,
  saveRevenueRecord,
  sendNotification,
  submitAdminWeightCorrection,
  todayDateKey,
  updateExpenseWithAudit,
  updateMembershipStatus,
  updatePaymentRecord,
  updateRevenueWithAudit,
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
  type DailyWeightEntry,
  type DiscountOffer,
  type ExpenseRecord,
  type FinancialAuditLogRecord,
  type FollowUpRecord,
  type LeavePermissionRequest,
  MEDICAL_QUESTIONS,
  type MedicalRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type PhysicalIdCard,
  type PlanDurationType,
  type RevenueRecord,
  type ReviewComplaintItem,
  type StaffAttendanceRecord,
  type StaffMember,
  type StaffPermission,
  type UserProfile,
  type WeightCorrectionRecord,
} from '../../types/hive';
import { AppShell, type NavTab, type ShellMenuAction } from '../AppShell';
import { PWAInstallModal } from '../PWAInstallBanner';
import { HIVE_LOGO_URL, resolveBrandLogoUrl } from '../SplashScreen';
import { AccountMenuModals } from '../modules/AccountMenuModals';
import { AgreementViewerModal } from '../modules/AgreementViewerModal';
import { ClientRegistrationModal } from '../modules/ClientRegistrationModal';
import { GymLocationPickerMap } from '../modules/GymLocationPickerMap';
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
  { id: 'clients', label: 'Clients & Weights', icon: Users },
  { id: 'staff', label: 'Staff & Trainers', icon: Shield },
  { id: 'packages', label: 'Packages & Offers', icon: Tag },
  { id: 'finance', label: 'Payments & Finance', icon: CreditCard },
  { id: 'requests', label: 'Requests & Support', icon: CalendarClock },
  { id: 'checkin', label: 'Check-In & IDs', icon: QrCode },
  { id: 'location', label: 'Location & Settings', icon: MapPin },
  { id: 'reports', label: 'Reports & Audit', icon: BarChart3 },
];

type PaymentPeriodFilter = 'all' | 'today' | 'month' | 'quarter' | 'half_year' | 'year' | 'custom';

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

  const [settings, setSettings] = useState<AppSettings>(() => getDefaultAppSettings());
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [offers, setOffers] = useState<DiscountOffer[]>([]);
  const [memberships, setMemberships] = useState<ClientMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [dailyWeights, setDailyWeights] = useState<DailyWeightEntry[]>([]);
  const [weightCorrections, setWeightCorrections] = useState<WeightCorrectionRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffAtt, setStaffAtt] = useState<StaffAttendanceRecord[]>([]);
  const [requests, setRequests] = useState<LeavePermissionRequest[]>([]);
  const [reviews, setReviews] = useState<ReviewComplaintItem[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>([]);
  const [revenueRecords, setRevenueRecords] = useState<RevenueRecord[]>([]);
  const [finAuditLogs, setFinAuditLogs] = useState<FinancialAuditLogRecord[]>([]);
  const [agreementVersions, setAgreementVersions] = useState<AgreementVersion[]>([]);
  const [activeAgreement, setActiveAgreement] = useState<AgreementVersion | null>(null);
  const [acceptances, setAcceptances] = useState<AgreementAcceptanceRecord[]>([]);
  const [idCards, setIdCards] = useState<PhysicalIdCard[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpRecord[]>([]);

  // Shared 3-dot Menu & Modals
  const [menuAction, setMenuAction] = useState<ShellMenuAction | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardClient, setWizardClient] = useState<ClientProfile | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientProfile | null>(null);
  const [editingMedical, setEditingMedical] = useState<MedicalRecord | null>(null);
  const [viewingMedicalClient, setViewingMedicalClient] = useState<ClientProfile | null>(null);
  const [viewingMedicalRecord, setViewingMedicalRecord] = useState<MedicalRecord | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutClient, setCheckoutClient] = useState<ClientProfile | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [viewingAcceptance, setViewingAcceptance] = useState<AgreementAcceptanceRecord | null>(null);
  const [viewingCard, setViewingCard] = useState<{ card: PhysicalIdCard; client: ClientProfile } | null>(null);

  // Clients & Weights Filter / Correction Modal
  const [clientSearch, setClientSearch] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState<string>('all');
  const [correctingWeight, setCorrectingWeight] = useState<DailyWeightEntry | null>(null);
  const [correctedWeightVal, setCorrectedWeightVal] = useState('');
  const [correctedWeightReason, setCorrectedWeightReason] = useState('');

  // Staff & Trainer Provisioning Form
  const [staffName, setStaffName] = useState('');
  const [staffIdCode, setStaffIdCode] = useState(() => `STF-${Date.now().toString().slice(-4)}`);
  const [staffMobile, setStaffMobile] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffDesignation, setStaffDesignation] = useState<'Staff' | 'Trainer'>('Staff');
  const [staffInitPassword, setStaffInitPassword] = useState('');
  const [staffCanViewMedical, setStaffCanViewMedical] = useState(false);
  const [staffPerms, setStaffPerms] = useState<StaffPermission[]>([
    'clients',
    'workouts',
    'leave_requests',
    'reviews_view',
    'notifications',
  ]);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [editingShift, setEditingShift] = useState<StaffAttendanceRecord | null>(null);
  const [shiftCheckInEdit, setShiftCheckInEdit] = useState('');
  const [shiftCheckOutEdit, setShiftCheckOutEdit] = useState('');
  const [shiftHoursEdit, setShiftHoursEdit] = useState('8');
  const [shiftStatusEdit, setShiftStatusEdit] = useState<StaffAttendanceRecord['status']>('checked_out');
  const [shiftReasonEdit, setShiftReasonEdit] = useState('');

  // Packages (4 Durations) & Discount Offers
  const [planName, setPlanName] = useState('');
  const [planType, setPlanType] = useState<PlanDurationType>('monthly');
  const [planDays, setPlanDays] = useState('30');
  const [planPrice, setPlanPrice] = useState('2500');
  const [planBenefitsText, setPlanBenefitsText] = useState('Gym Floor Access\nGroup Conditioning\nDaily Weight Tracking');
  const [planDesc, setPlanDesc] = useState('');
  const [planDiscountable, setPlanDiscountable] = useState(true);
  const [editingPlanPrices, setEditingPlanPrices] = useState<Record<string, string>>({});

  const [offerCode, setOfferCode] = useState('');
  const [offerTitle, setOfferTitle] = useState('');
  const [offerDesc, setOfferDesc] = useState('');
  const [offerPct, setOfferPct] = useState('15');
  const [offerValidTo, setOfferValidTo] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 2);
    return d.toISOString().slice(0, 10);
  });

  // Finance Filters, Pending Settlement Modal, Expense & Revenue Audited Ledger
  const [periodFilter, setPeriodFilter] = useState<PaymentPeriodFilter>('all');
  const [durationFilter, setDurationFilter] = useState<'all' | PlanDurationType>('all');
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<'all' | PaymentRecord['status']>('all');
  const [customFromDate, setCustomFromDate] = useState(todayDateKey());
  const [customToDate, setCustomToDate] = useState(todayDateKey());

  const [settlingPayment, setSettlingPayment] = useState<PaymentRecord | null>(null);
  const [settleTxRef, setSettleTxRef] = useState('');

  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Equipment & Maintenance');
  const [expAmount, setExpAmount] = useState('');
  const [expDate, setExpDate] = useState(todayDateKey());
  const [expNotes, setExpNotes] = useState('');

  const [revTitle, setRevTitle] = useState('');
  const [revCategory, setRevCategory] = useState('Personal Training');
  const [revAmount, setRevAmount] = useState('');
  const [revMethod, setRevMethod] = useState<RevenueRecord['paymentMethod']>('upi');
  const [revDate, setRevDate] = useState(todayDateKey());

  const [finAuditModal, setFinAuditModal] = useState<{
    kind: 'expense' | 'revenue';
    mode: 'edit' | 'delete';
    item: ExpenseRecord | RevenueRecord;
  } | null>(null);
  const [finEditTitle, setFinEditTitle] = useState('');
  const [finEditAmount, setFinEditAmount] = useState('');
  const [finAuditReason, setFinAuditReason] = useState('');

  // Requests & Reviews moderation modals
  const [reviewingReq, setReviewingReq] = useState<{
    req: LeavePermissionRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [reqRemarks, setReqRemarks] = useState('');

  const [replyingItem, setReplyingItem] = useState<ReviewComplaintItem | null>(null);
  const [replyStatus, setReplyStatus] = useState<ReviewComplaintItem['status']>('resolved');
  const [replyText, setReplyText] = useState('');

  // Settings, Location, Notifications & Agreements
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMsg, setNotifMsg] = useState('');
  const [notifRole, setNotifRole] = useState<'all' | 'client' | 'staff'>('all');
  const [newAgrVersion, setNewAgrVersion] = useState('HF-MA-V2.1');
  const [newAgrTitle, setNewAgrTitle] = useState('HiveFitness Membership Agreement & Policies');
  const [newAgrContent, setNewAgrContent] = useState('');
  const [newAgrReaccept, setNewAgrReaccept] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await ensureDefaultPlansAndAgreement(userProfile.uid);

      const [
        sData,
        cData,
        pData,
        offData,
        mData,
        payData,
        attData,
        dwData,
        wcData,
        stfData,
        stfAttData,
        reqData,
        revData,
        expData,
        rRecData,
        faData,
        agrVersions,
        activeAgr,
        accData,
        cardsData,
        auditData,
        fuData,
      ] = await Promise.all([
        fetchAppSettings(),
        fetchClients({ role: 'admin', uid: userProfile.uid }),
        fetchMembershipPlans(true),
        fetchDiscountOffers(true),
        fetchMemberships('admin', userProfile.uid),
        fetchPayments('admin', userProfile.uid),
        fetchAttendanceRecords('admin', userProfile.uid),
        fetchDailyWeights({ role: 'admin', uid: userProfile.uid }),
        fetchWeightCorrections({ role: 'admin', uid: userProfile.uid }),
        fetchStaffList('admin', userProfile.email),
        fetchStaffAttendance('admin', userProfile.uid),
        fetchLeavePermissionRequests({ role: 'admin', uid: userProfile.uid }),
        fetchReviewsComplaints({ role: 'admin', uid: userProfile.uid }),
        fetchExpenses(),
        fetchRevenueRecords(),
        fetchFinancialAuditLogs(),
        fetchAgreementVersions(),
        fetchActiveAgreementVersion(),
        fetchAgreementAcceptances('admin', userProfile.uid),
        fetchPhysicalIdCards('admin', userProfile.uid),
        fetchAuditLogs(),
        fetchFollowUps(),
      ]);

      setSettings(sData);
      setClients(cData);
      setPlans(pData);
      const priceDrafts: Record<string, string> = {};
      for (const pl of pData) priceDrafts[pl.planId] = String(pl.price);
      setEditingPlanPrices(priceDrafts);
      setOffers(offData);
      setMemberships(mData);
      setPayments(payData);
      setAttendance(attData);
      setDailyWeights(dwData);
      setWeightCorrections(wcData);
      setStaffList(stfData);
      setStaffAtt(stfAttData);
      setRequests(reqData);
      setReviews(revData);
      setExpenses(expData);
      setRevenueRecords(rRecData);
      setFinAuditLogs(faData);
      setAgreementVersions(agrVersions);
      setActiveAgreement(activeAgr);
      setNewAgrContent((prev) => prev || activeAgr.content);
      setAcceptances(accData);
      setIdCards(cardsData);
      setAuditLogs(auditData);
      setFollowUps(fuData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load HiveFitness admin data.');
    } finally {
      setLoading(false);
    }
  }, [userProfile.email, userProfile.uid]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const today = todayDateKey();
  const currentMonthPrefix = today.slice(0, 7);

  const mergedWeights = useMemo(
    () => mergeDailyWeightsWithCorrections(dailyWeights, weightCorrections),
    [dailyWeights, weightCorrections],
  );

  const metrics = useMemo(() => {
    const activeMembers = clients.filter((c) => c.membershipStatus === 'active').length;
    const expiredMembers = clients.filter((c) => c.membershipStatus === 'expired').length;
    const frozenMembers = clients.filter((c) => c.membershipStatus === 'frozen').length;
    const todayCheckIns = attendance.filter((a) => a.dateKey === today && a.resultStatus !== 'Blocked').length;

    const dailyRevenue =
      payments
        .filter((p) => p.status !== 'refunded' && p.dateKey === today)
        .reduce((acc, p) => acc + p.paidAmount, 0) +
      revenueRecords
        .filter((r) => r.dateKey === today)
        .reduce((acc, r) => acc + r.amount, 0);

    const monthlyRevenue =
      payments
        .filter((p) => p.status !== 'refunded' && p.dateKey.startsWith(currentMonthPrefix))
        .reduce((acc, p) => acc + p.paidAmount, 0) +
      revenueRecords
        .filter((r) => r.dateKey.startsWith(currentMonthPrefix))
        .reduce((acc, r) => acc + r.amount, 0);

    const monthlyExpenses = expenses
      .filter((e) => e.dateKey.startsWith(currentMonthPrefix))
      .reduce((acc, e) => acc + e.amount, 0);

    const deltas = clients
      .filter((c) => (c.startingWeightKg || c.weightKg) > 0 && (c.currentWeightKg || c.weightKg) > 0)
      .map((c) => (c.currentWeightKg || c.weightKg) - (c.startingWeightKg || c.weightKg));
    const avgWeightChange =
      deltas.length > 0
        ? Math.round((deltas.reduce((a, b) => a + b, 0) / deltas.length) * 10) / 10
        : 0;

    const pendingRequests = requests.filter((r) => r.status === 'pending').length;
    const openComplaints = reviews.filter((r) => r.type === 'complaint' && r.status !== 'resolved').length;

    return {
      totalClients: clients.length,
      activeMembers,
      expiredMembers,
      frozenMembers,
      todayCheckIns,
      dailyRevenue,
      monthlyRevenue,
      monthlyExpenses,
      netProfit: monthlyRevenue - monthlyExpenses,
      avgWeightChange,
      pendingRequests,
      openComplaints,
    };
  }, [attendance, clients, currentMonthPrefix, expenses, payments, requests, revenueRecords, reviews, today]);

  const revenueChartData = useMemo(() => {
    const byDate: Record<string, { date: string; revenue: number; checkins: number }> = {};
    for (const p of payments) {
      if (p.status === 'refunded') continue;
      if (!byDate[p.dateKey]) byDate[p.dateKey] = { date: p.dateKey, revenue: 0, checkins: 0 };
      byDate[p.dateKey].revenue += p.paidAmount;
    }
    for (const r of revenueRecords) {
      if (!byDate[r.dateKey]) byDate[r.dateKey] = { date: r.dateKey, revenue: 0, checkins: 0 };
      byDate[r.dateKey].revenue += r.amount;
    }
    for (const a of attendance) {
      if (!byDate[a.dateKey]) byDate[a.dateKey] = { date: a.dateKey, revenue: 0, checkins: 0 };
      byDate[a.dateKey].checkins += 1;
    }
    return Object.values(byDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14);
  }, [attendance, payments, revenueRecords]);

  const filteredClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    return clients.filter((c) => {
      const matchesStatus =
        clientStatusFilter === 'all' ? true : c.membershipStatus === clientStatusFilter;
      const matchesQuery =
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.memberCode || '').toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [clientSearch, clientStatusFilter, clients]);

  // Finance separated filters
  const filteredPayments = useMemo(() => {
    const now = new Date(`${today}T00:00:00`);
    return payments.filter((p) => {
      if (paymentStatusFilter !== 'all' && p.status !== paymentStatusFilter) return false;

      if (durationFilter !== 'all') {
        const mem = memberships.find((m) => m.membershipId === p.membershipId);
        const pl = plans.find((x) => x.planId === mem?.planId);
        if (!pl || pl.durationType !== durationFilter) return false;
      }

      if (periodFilter === 'today' && p.dateKey !== today) return false;
      if (periodFilter === 'month' && !p.dateKey.startsWith(currentMonthPrefix)) return false;
      if (periodFilter === 'year' && !p.dateKey.startsWith(today.slice(0, 4))) return false;
      if (periodFilter === 'quarter' || periodFilter === 'half_year') {
        const days = periodFilter === 'quarter' ? 90 : 180;
        const pDate = new Date(`${p.dateKey}T00:00:00`);
        const diffDays = Math.floor((now.getTime() - pDate.getTime()) / 86400000);
        if (diffDays < 0 || diffDays > days) return false;
      }
      if (periodFilter === 'custom') {
        if (p.dateKey < customFromDate || p.dateKey > customToDate) return false;
      }

      return true;
    });
  }, [
    currentMonthPrefix,
    customFromDate,
    customToDate,
    durationFilter,
    memberships,
    paymentStatusFilter,
    payments,
    periodFilter,
    plans,
    today,
  ]);

  async function handleProvisionStaff(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setActionMsg(null);
    try {
      const res = await provisionStaffAccountByAdmin({
        fullName: staffName,
        staffIdCode,
        mobile: staffMobile,
        email: staffEmail,
        designation: staffDesignation,
        permissions: staffPerms,
        canViewMedicalHistory: staffCanViewMedical,
        initialPassword: staffInitPassword,
        createdBy: userProfile.uid,
      });
      setStaffName('');
      setStaffIdCode(`STF-${Date.now().toString().slice(-4)}`);
      setStaffMobile('');
      setStaffEmail('');
      setStaffInitPassword('');
      setActionMsg(res.note);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to create Staff/Trainer account.');
    }
  }

  async function handleSubmitWeightCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!correctingWeight) return;
    const client = clients.find((c) => c.clientId === correctingWeight.clientId);
    if (!client) return;
    setError(null);
    try {
      await submitAdminWeightCorrection({
        entry: correctingWeight,
        client,
        correctedWeightKg: Number(correctedWeightVal),
        reason: correctedWeightReason,
        adminUid: userProfile.uid,
        adminName: userProfile.displayName,
      });
      setCorrectingWeight(null);
      setCorrectedWeightReason('');
      setActionMsg(`Audited weight correction saved for ${client.fullName}.`);
      await loadAll();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save weight correction.');
    }
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    const daysMap: Record<PlanDurationType, number> = {
      monthly: 30,
      three_month: 90,
      six_month: 180,
      yearly: 365,
    };
    await saveMembershipPlan(
      {
        planId: makeId('pln'),
        name: planName,
        durationType: planType,
        durationDays: Number(planDays) || daysMap[planType],
        price: Number(planPrice) || 0,
        benefits: planBenefitsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        description: planDesc,
        hiveAppDiscountEligible: planDiscountable,
        isActive: true,
      },
      true,
    );
    setPlanName('');
    setPlanDesc('');
    setActionMsg('Membership package saved.');
    await loadAll();
  }

  async function handleCreateOffer(e: React.FormEvent) {
    e.preventDefault();
    await saveDiscountOffer(
      {
        offerId: makeId('off'),
        code: offerCode,
        title: offerTitle,
        description: offerDesc,
        discountPercent: Number(offerPct) || 0,
        validFrom: today,
        validTo: offerValidTo,
        applicablePlanIds: [],
        isActive: true,
        createdBy: userProfile.uid,
      },
      true,
    );
    setOfferCode('');
    setOfferTitle('');
    setOfferDesc('');
    setActionMsg('Discount offer created.');
    await loadAll();
  }

  async function handleSettlePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!settlingPayment) return;
    const client = clients.find((c) => c.clientId === settlingPayment.clientId);
    await updatePaymentRecord({
      payment: settlingPayment,
      additionalPaid: settlingPayment.balanceAfter,
      transactionRef: settleTxRef.trim() || `ADM-${Date.now().toString().slice(-6)}`,
      notes: 'Settled by Admin',
      actorUid: userProfile.uid,
      actorRole: 'admin',
      clientAgreementAccepted: Boolean(client?.agreementAccepted || client?.termsAccepted),
    });
    setSettlingPayment(null);
    setSettleTxRef('');
    setActionMsg(`Payment settled for ${settlingPayment.clientName}.`);
    await loadAll();
  }

  async function handleFinAuditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!finAuditModal) return;
    const { kind, mode, item } = finAuditModal;
    if (kind === 'expense') {
      const exp = item as ExpenseRecord;
      if (mode === 'edit') {
        await updateExpenseWithAudit({
          previous: exp,
          title: finEditTitle,
          category: exp.category,
          amount: Number(finEditAmount),
          dateKey: exp.dateKey,
          notes: exp.notes || '',
          reason: finAuditReason,
          actorId: userProfile.uid,
          actorEmail: userProfile.email,
        });
      } else {
        await deleteExpenseWithAudit({
          expense: exp,
          reason: finAuditReason,
          actorId: userProfile.uid,
          actorEmail: userProfile.email,
        });
      }
    } else {
      const rev = item as RevenueRecord;
      if (mode === 'edit') {
        await updateRevenueWithAudit({
          previous: rev,
          title: finEditTitle,
          category: rev.category,
          amount: Number(finEditAmount),
          paymentMethod: rev.paymentMethod,
          dateKey: rev.dateKey,
          notes: rev.notes || '',
          reason: finAuditReason,
          actorId: userProfile.uid,
          actorEmail: userProfile.email,
        });
      } else {
        await deleteRevenueWithAudit({
          revenue: rev,
          reason: finAuditReason,
          actorId: userProfile.uid,
          actorEmail: userProfile.email,
        });
      }
    }
    setFinAuditModal(null);
    setFinAuditReason('');
    setActionMsg('Audited financial update completed.');
    await loadAll();
  }

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    try {
      const url = await uploadMediaFile('branding', file);
      const nextSettings: AppSettings = {
        ...settings,
        logoUrl: url,
        gymName: settings.gymName || 'HiveFitness',
        updatedBy: userProfile.uid,
      };
      await saveAppSettings(nextSettings);
      setSettings(nextSettings);
      onBrandingUpdated?.(nextSettings);
      setActionMsg('HiveFitness logo updated across all portals.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload logo.');
    } finally {
      setUploadingLogo(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    const nextSettings: AppSettings = {
      ...settings,
      gymName: settings.gymName?.trim() || 'HiveFitness',
      updatedBy: userProfile.uid,
    };
    await saveAppSettings(nextSettings);
    setSettings(nextSettings);
    onBrandingUpdated?.(nextSettings);
    setActionMsg('Gym Location, Morning Weight Window, UPI & Settings saved.');
    await loadAll();
  }

  function handleMenuAction(action: ShellMenuAction) {
    if (action === 'install_app') {
      setInstallModalOpen(true);
      return;
    }
    setMenuAction(action);
  }

  const activeBrandLogo = resolveBrandLogoUrl(settings.logoUrl) || HIVE_LOGO_URL;

  return (
    <AppShell
      userProfile={userProfile}
      tabs={ADMIN_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onMarkNotificationRead={onMarkNotificationRead}
      onSignOut={onSignOut}
      onMenuAction={handleMenuAction}
      logoUrl={settings.logoUrl}
      gymName={settings.gymName || 'HiveFitness'}
    >
      {error && (
        <div className="mb-4 text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
          {error}
        </div>
      )}
      {actionMsg && (
        <div className="mb-4 text-xs text-[#86EFAC] bg-[#0F2417] border border-[#166534] rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{actionMsg}</span>
          <button type="button" onClick={() => setActionMsg(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F4F5F7]">
                {settings.gymName || 'HiveFitness'} · Admin Control Center
              </h1>
              <p className="text-xs text-[#8D95A3]">
                Real-time analytics for memberships, daily weight progress, GPS attendance, staff shifts, finance, and compliance
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setWizardClient(null);
                  setWizardStep(1);
                  setWizardOpen(true);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>Onboard Client</span>
              </button>
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>Scan QR Pass</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Clients (Active / Expired / Hold)</div>
              <div className="font-mono text-2xl font-bold text-[#F4F5F7] mt-1">
                {metrics.totalClients}
              </div>
              <div className="text-[11px] text-[#C0C5CE] mt-0.5">
                {metrics.activeMembers} Active · {metrics.expiredMembers} Exp · {metrics.frozenMembers} Hold
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Daily / Monthly Revenue</div>
              <div className="font-mono text-2xl font-bold text-[#E6C667] mt-1">
                {settings.currencyCode} {metrics.monthlyRevenue.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#86EFAC] mt-0.5">
                Today: {settings.currencyCode} {metrics.dailyRevenue.toLocaleString()}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Expenses &amp; Net Profit (Month)</div>
              <div className="font-mono text-2xl font-bold text-[#86EFAC] mt-1">
                {settings.currencyCode} {metrics.netProfit.toLocaleString()}
              </div>
              <div className="text-[11px] text-[#FCA5A5] mt-0.5">
                Expenses: {settings.currencyCode} {metrics.monthlyExpenses.toLocaleString()}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Check-Ins · Requests · Avg Wt Δ</div>
              <div className="font-mono text-2xl font-bold text-[#F4F5F7] mt-1">
                {metrics.todayCheckIns} Today
              </div>
              <div className="text-[11px] text-[#C0C5CE] mt-0.5">
                Avg Δ: {metrics.avgWeightChange}kg · {metrics.pendingRequests} Req · {metrics.openComplaints} Issues
              </div>
            </div>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-[#F4F5F7]">
              14-Day Revenue &amp; Daily Attendance Overview
            </h2>
            {loading ? (
              <div className="h-56 flex items-center justify-center text-xs text-[#8D95A3]">
                Loading analytics...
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
                    <Bar dataKey="revenue" name={`Revenue (${settings.currencyCode})`} fill="#D4AF37" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="checkins" name="Check-Ins" fill="#3B82F6" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* CLIENTS & DAILY WEIGHTS TAB */}
      {activeTab === 'clients' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
                placeholder="Search Name, Mobile, Email, Client ID..."
                className="min-h-[42px] min-w-[240px] bg-[#0F1014] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <select
                value={clientStatusFilter}
                onChange={(e) => setClientStatusFilter(e.target.value)}
                className="min-h-[42px] bg-[#0F1014] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="frozen">On Hold / Frozen</option>
                <option value="expired">Expired</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                setWizardClient(null);
                setWizardStep(1);
                setWizardOpen(true);
              }}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              + New Client Activation
            </button>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                  <th className="py-3 px-4">Client ID &amp; Name</th>
                  <th className="py-3 px-4">Contact</th>
                  <th className="py-3 px-4">Weights</th>
                  <th className="py-3 px-4">Plan &amp; Status</th>
                  <th className="py-3 px-4 text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1C23]">
                {filteredClients.map((c) => (
                  <tr key={c.clientId}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#F4F5F7]">{c.fullName}</div>
                      <div className="font-mono text-[#E6C667]">{c.memberCode || 'Pending'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono text-[#C0C5CE]">{c.mobile}</div>
                      <div className="text-[11px] text-[#8D95A3]">{c.email}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-[#F4F5F7]">
                      {c.startingWeightKg || c.weightKg}kg → <strong className="text-[#86EFAC]">{c.currentWeightKg || c.weightKg}kg</strong>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-[#F4F5F7]">{c.currentPlanName || 'No Plan'}</div>
                      <div className="uppercase text-[11px] font-semibold text-[#E6C667]">
                        {c.membershipStatus} {c.membershipExpiryDate ? `(${c.membershipExpiryDate})` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={async () => {
                          const med = await fetchMedicalRecord(c.clientId).catch(() => null);
                          setViewingMedicalClient(c);
                          setViewingMedicalRecord(med);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#171921] text-[#86EFAC] cursor-pointer"
                      >
                        Medical
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          setEditingClient(c);
                          const med = await fetchMedicalRecord(c.clientId).catch(() => null);
                          setEditingMedical(med);
                          setClientModalOpen(true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#171921] text-[#F4F5F7] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setCheckoutClient(c);
                          setCheckoutOpen(true);
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#171921] text-[#E6C667] cursor-pointer"
                      >
                        Bill
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await revokeAndRenewMemberQr({
                            client: c,
                            actorUid: userProfile.uid,
                            actorRole: 'admin',
                            reason: 'QR rotated by Admin',
                          });
                          setActionMsg(`QR rotated for ${c.fullName}.`);
                          await loadAll();
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
                      >
                        Rotate QR
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Daily Weights & Audited Correction Log */}
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3 overflow-x-auto">
            <h2 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
              <Scale className="w-4 h-4 text-[#D4AF37]" />
              <span>Daily Client Weight Logs (Append-Only · Audited Corrections)</span>
            </h2>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                  <th className="py-2 pr-3">Client</th>
                  <th className="py-2 pr-3">Date &amp; Slot</th>
                  <th className="py-2 pr-3">Effective Weight</th>
                  <th className="py-2 pr-3">Audit Status</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1A1C23]">
                {mergedWeights.slice(0, 30).map((row) => {
                  const rawEntry = dailyWeights.find((e) => e.entryId === row.entryId);
                  return (
                    <tr key={row.entryId}>
                      <td className="py-2.5 pr-3 font-medium text-[#F4F5F7]">{row.clientName}</td>
                      <td className="py-2.5 pr-3 font-mono text-[#C0C5CE]">
                        {row.dateKey} · {row.slot === 'check_in' ? 'Check-In' : 'Check-Out'}
                      </td>
                      <td className="py-2.5 pr-3 font-mono font-bold text-[#E6C667]">
                        {row.effectiveWeightKg} kg
                      </td>
                      <td className="py-2.5 pr-3">
                        {row.editedByAdmin ? (
                          <span className="text-[#FCD34D]">
                            Edited by Admin ({row.originalWeightKg}kg → {row.effectiveWeightKg}kg · {row.correctionReason})
                          </span>
                        ) : (
                          <span className="text-[#8D95A3]">Original ({row.recordedTimeIST} IST)</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        {rawEntry && (
                          <button
                            type="button"
                            onClick={() => {
                              setCorrectingWeight(rawEntry);
                              setCorrectedWeightVal(String(row.effectiveWeightKg));
                              setCorrectedWeightReason('');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] cursor-pointer"
                          >
                            Correct
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* STAFF & TRAINERS TAB */}
      {activeTab === 'staff' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleProvisionStaff}
              className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h2 className="font-display text-base font-bold text-[#F4F5F7]">
                Create Staff / Trainer Account
              </h2>
              <p className="text-[11px] text-[#8D95A3]">
                Both Staff and Trainers sign in through the single Staff Login portal. Passwords are provisioned via Firebase Auth and never stored in plaintext.
              </p>

              <div className="grid grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={staffName}
                  onChange={(e) => setStaffName(e.target.value)}
                  placeholder="Full Name *"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
                <input
                  type="text"
                  required
                  value={staffIdCode}
                  onChange={(e) => setStaffIdCode(e.target.value)}
                  placeholder="Staff ID *"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
                <input
                  type="tel"
                  required
                  value={staffMobile}
                  onChange={(e) => setStaffMobile(e.target.value)}
                  placeholder="Mobile Number *"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
                <select
                  value={staffDesignation}
                  onChange={(e) => setStaffDesignation(e.target.value as 'Staff' | 'Trainer')}
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="Staff">Staff</option>
                  <option value="Trainer">Trainer</option>
                </select>
              </div>

              <input
                type="email"
                required
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                placeholder="Employee Email *"
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <input
                type="password"
                minLength={6}
                value={staffInitPassword}
                onChange={(e) => setStaffInitPassword(e.target.value)}
                placeholder="Initial Login Password (6+ chars, triggers first-login reset prompt)"
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />

              <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-[#090A0D] border border-[#D4AF37]/30 text-xs text-[#E6C667] cursor-pointer">
                <input
                  type="checkbox"
                  checked={staffCanViewMedical}
                  onChange={(e) => setStaffCanViewMedical(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
                <span>Allow Authorized Medical History View (Audited)</span>
              </label>

              <div className="space-y-1.5">
                <span className="text-xs text-[#C0C5CE]">Feature Permissions</span>
                <div className="grid grid-cols-1 gap-1 max-h-40 overflow-y-auto p-2 bg-[#070709] border border-[#22242D] rounded-xl">
                  {ALL_STAFF_PERMISSIONS.map((perm) => (
                    <label key={perm.id} className="flex items-center gap-2 text-xs text-[#C0C5CE] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={staffPerms.includes(perm.id)}
                        onChange={(e) => {
                          if (e.target.checked) setStaffPerms((p) => [...p, perm.id]);
                          else setStaffPerms((p) => p.filter((x) => x !== perm.id));
                        }}
                        className="accent-[#D4AF37]"
                      />
                      <span>{perm.label}</span>
                    </label>
                  ))}
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Create Staff / Trainer Account
              </button>
            </form>

            <div className="lg:col-span-7 space-y-5">
              <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Active Staff &amp; Trainers ({staffList.length})
                </h3>
                <div className="divide-y divide-[#1E2028] text-xs">
                  {staffList.map((st) => {
                    const isEditing = editingStaffId === st.staffId;
                    return (
                      <div key={st.staffId} className="py-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-semibold text-[#F4F5F7]">
                              {st.fullName}{' '}
                              <span className="text-[#E6C667] font-mono">
                                ({st.designation} · {st.staffIdCode || 'NO-CODE'})
                              </span>
                            </div>
                            <div className="text-[#8D95A3]">
                              {st.email} · {st.mobile} · Medical Access:{' '}
                              <strong className={st.canViewMedicalHistory ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>
                                {st.canViewMedicalHistory ? 'YES' : 'NO'}
                              </strong>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingStaffId(isEditing ? null : st.staffId)}
                              className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#E6C667] cursor-pointer"
                            >
                              {isEditing ? 'Done' : 'Permissions'}
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await removeStaffRecord(st.staffId);
                                await loadAll();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#2B1215] text-[#FCA5A5] cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="bg-[#090A0D] border border-[#272932] rounded-xl p-3 space-y-2">
                            <label className="flex items-center gap-2 text-xs text-[#E6C667] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(st.canViewMedicalHistory)}
                                onChange={async (e) => {
                                  await updateStaffPermissions(
                                    st.staffId,
                                    st.userId,
                                    st.permissions,
                                    st.status,
                                    e.target.checked,
                                  );
                                  await loadAll();
                                }}
                                className="accent-[#D4AF37]"
                              />
                              <span>Authorize Medical History Viewing</span>
                            </label>
                            <div className="flex flex-wrap gap-2">
                              {ALL_STAFF_PERMISSIONS.map((perm) => {
                                const has = st.permissions.includes(perm.id);
                                return (
                                  <button
                                    key={perm.id}
                                    type="button"
                                    onClick={async () => {
                                      const next = has
                                        ? st.permissions.filter((x) => x !== perm.id)
                                        : [...st.permissions, perm.id];
                                      await updateStaffPermissions(
                                        st.staffId,
                                        st.userId,
                                        next,
                                        st.status,
                                        st.canViewMedicalHistory,
                                      );
                                      await loadAll();
                                    }}
                                    className={`px-2 py-1 rounded border text-[11px] cursor-pointer ${
                                      has
                                        ? 'bg-[#171921] border-[#D4AF37] text-[#E6C667]'
                                        : 'bg-[#070709] border-[#22242D] text-[#8D95A3]'
                                    }`}
                                  >
                                    {perm.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Staff Shift Attendance & Admin Corrections */}
              <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Staff &amp; Trainer Shift Attendance ({staffAtt.length})
                </h3>
                <div className="divide-y divide-[#1E2028] text-xs">
                  {staffAtt.slice(0, 15).map((s) => (
                    <div key={s.recordId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#F4F5F7]">{s.staffName}</span>{' '}
                        <span className="font-mono text-[#8D95A3]">
                          · {s.dateKey} · {s.checkInTime || '—'} → {s.checkOutTime || 'Active'} ({s.hoursWorked}h)
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingShift(s);
                          setShiftCheckInEdit(s.checkInTime || '06:00:00');
                          setShiftCheckOutEdit(s.checkOutTime || '14:00:00');
                          setShiftHoursEdit(String(s.hoursWorked || 8));
                          setShiftStatusEdit(s.status);
                          setShiftReasonEdit('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#E6C667] cursor-pointer"
                      >
                        Adjust Shift
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PACKAGES & OFFERS TAB */}
      {activeTab === 'packages' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreatePlan}
              className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h2 className="font-display text-base font-bold text-[#F4F5F7]">
                Add Membership Package (1M · 3M · 6M · 12M)
              </h2>
              <input
                type="text"
                required
                value={planName}
                onChange={(e) => setPlanName(e.target.value)}
                placeholder="Package Name *"
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={planType}
                  onChange={(e) => {
                    const next = e.target.value as PlanDurationType;
                    setPlanType(next);
                    const dm = { monthly: '30', three_month: '90', six_month: '180', yearly: '365' };
                    setPlanDays(dm[next]);
                  }}
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-2 py-2 text-xs text-[#F4F5F7]"
                >
                  <option value="monthly">1 Month</option>
                  <option value="three_month">3 Months</option>
                  <option value="six_month">6 Months</option>
                  <option value="yearly">1 Year (12M)</option>
                </select>
                <input
                  type="number"
                  required
                  value={planDays}
                  onChange={(e) => setPlanDays(e.target.value)}
                  placeholder="Days"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
                <input
                  type="number"
                  required
                  value={planPrice}
                  onChange={(e) => setPlanPrice(e.target.value)}
                  placeholder="Price"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </div>
              <input
                type="text"
                value={planDesc}
                onChange={(e) => setPlanDesc(e.target.value)}
                placeholder="Short summary..."
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <textarea
                rows={3}
                value={planBenefitsText}
                onChange={(e) => setPlanBenefitsText(e.target.value)}
                placeholder="One benefit per line..."
                className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <label className="flex items-center gap-2 text-xs text-[#C0C5CE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={planDiscountable}
                  onChange={(e) => setPlanDiscountable(e.target.checked)}
                  className="accent-[#D4AF37]"
                />
                <span>Eligible for HiveFitness App Discount ({settings.hiveAppDiscountPercent}%)</span>
              </label>
              <button
                type="submit"
                className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Save Package
              </button>
            </form>

            <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                HiveFitness Membership Packages ({plans.length})
              </h3>
              <div className="space-y-2.5 text-xs">
                {plans.map((p) => (
                  <div
                    key={p.planId}
                    className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-[#F4F5F7]">
                        {p.name} <span className="text-[#D4AF37]">({p.durationDays} days)</span>
                      </div>
                      <div className="text-[#8D95A3]">{p.description}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        value={editingPlanPrices[p.planId] ?? String(p.price)}
                        onChange={(e) =>
                          setEditingPlanPrices((prev) => ({ ...prev, [p.planId]: e.target.value }))
                        }
                        className="w-24 min-h-[36px] bg-[#070709] border border-[#272932] rounded-lg px-2 py-1 text-xs font-mono text-[#E6C667]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const next = Number(editingPlanPrices[p.planId]);
                          if (Number.isFinite(next) && next >= 0) {
                            await saveMembershipPlan({ ...p, price: next }, false);
                            setActionMsg(`Updated ${p.name} price.`);
                            await loadAll();
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] font-semibold cursor-pointer"
                      >
                        Update
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Discount Offers & Promo Codes */}
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateOffer}
              className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                <span>Create Discount &amp; Promo Code Offer</span>
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={offerCode}
                  onChange={(e) => setOfferCode(e.target.value.toUpperCase())}
                  placeholder="CODE e.g. HIVE15"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono uppercase text-[#F4F5F7]"
                />
                <input
                  type="number"
                  required
                  min={1}
                  max={90}
                  value={offerPct}
                  onChange={(e) => setOfferPct(e.target.value)}
                  placeholder="Discount %"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </div>
              <input
                type="text"
                required
                value={offerTitle}
                onChange={(e) => setOfferTitle(e.target.value)}
                placeholder="Offer Title"
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <input
                type="text"
                value={offerDesc}
                onChange={(e) => setOfferDesc(e.target.value)}
                placeholder="Offer description..."
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Valid Until</span>
                <input
                  type="date"
                  required
                  value={offerValidTo}
                  onChange={(e) => setOfferValidTo(e.target.value)}
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </label>
              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Publish Promo Offer
              </button>
            </form>

            <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Active &amp; Archived Promo Offers ({offers.length})
              </h3>
              <div className="divide-y divide-[#1E2028] text-xs">
                {offers.map((o) => (
                  <div key={o.offerId} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <span className="font-mono font-bold text-[#E6C667]">{o.code}</span> ·{' '}
                      <span className="font-semibold text-[#F4F5F7]">{o.title}</span> ({o.discountPercent}% OFF)
                      <div className="text-[#8D95A3]">Valid until {o.validTo}</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteDiscountOffer(o.offerId);
                        await loadAll();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#2B1215] text-[#FCA5A5] cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* PAYMENTS & AUDITED FINANCE TAB */}
      {activeTab === 'finance' && (
        <div className="space-y-6">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#F4F5F7]">
                  Membership Payments (Separated Filters)
                </h2>
                <p className="text-xs text-[#8D95A3]">
                  Filter independently by Period, Package Duration, and Payment Status.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCheckoutClient(null);
                  setCheckoutOpen(true);
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                + Record Payment
              </button>
            </div>

            <div className="flex flex-wrap gap-2.5 text-xs">
              <select
                value={periodFilter}
                onChange={(e) => setPeriodFilter(e.target.value as PaymentPeriodFilter)}
                className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-1.5 text-[#F4F5F7]"
              >
                <option value="all">Period: All Time</option>
                <option value="today">Today</option>
                <option value="month">This Month</option>
                <option value="quarter">Last 3 Months (Quarter)</option>
                <option value="half_year">Last 6 Months (Half-Year)</option>
                <option value="year">This Year</option>
                <option value="custom">Custom Date Range</option>
              </select>

              <select
                value={durationFilter}
                onChange={(e) => setDurationFilter(e.target.value as 'all' | PlanDurationType)}
                className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-1.5 text-[#F4F5F7]"
              >
                <option value="all">Package Duration: All</option>
                <option value="monthly">Monthly (1M)</option>
                <option value="three_month">Quarterly (3M)</option>
                <option value="six_month">Half-Yearly (6M)</option>
                <option value="yearly">Yearly (12M)</option>
              </select>

              <select
                value={paymentStatusFilter}
                onChange={(e) =>
                  setPaymentStatusFilter(e.target.value as 'all' | PaymentRecord['status'])
                }
                className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-1.5 text-[#F4F5F7]"
              >
                <option value="all">Status: All</option>
                <option value="completed">Paid / Completed</option>
                <option value="pending">Pending Balance</option>
                <option value="failed">Failed</option>
                <option value="refunded">Refunded</option>
              </select>

              {periodFilter === 'custom' && (
                <>
                  <input
                    type="date"
                    value={customFromDate}
                    onChange={(e) => setCustomFromDate(e.target.value)}
                    className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-2.5 text-[#F4F5F7]"
                  />
                  <input
                    type="date"
                    value={customToDate}
                    onChange={(e) => setCustomToDate(e.target.value)}
                    className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-2.5 text-[#F4F5F7]"
                  />
                </>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-2.5 pr-3">Receipt &amp; Date</th>
                    <th className="py-2.5 pr-3">Member</th>
                    <th className="py-2.5 pr-3">Method</th>
                    <th className="py-2.5 pr-3">Paid / Balance</th>
                    <th className="py-2.5 pr-3">Status</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {filteredPayments.map((p) => (
                    <tr key={p.paymentId}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono text-[#E6C667]">{p.receiptNumber}</div>
                        <div className="text-[#8D95A3]">{p.dateKey}</div>
                      </td>
                      <td className="py-2.5 pr-3 font-medium text-[#F4F5F7]">{p.clientName}</td>
                      <td className="py-2.5 pr-3 uppercase text-[#C0C5CE]">
                        {p.paymentMethod.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#F4F5F7]">
                        {settings.currencyCode} {p.paidAmount} / Bal {p.balanceAfter}
                      </td>
                      <td className="py-2.5 pr-3 uppercase font-bold text-[#86EFAC]">{p.status}</td>
                      <td className="py-2.5 text-right space-x-1.5 whitespace-nowrap">
                        {p.status === 'pending' && p.balanceAfter > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettlingPayment(p);
                              setSettleTxRef(p.transactionRef || '');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
                          >
                            Settle
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(p)}
                          className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#F4F5F7] cursor-pointer"
                        >
                          Receipt
                        </button>
                        {p.status === 'completed' && (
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
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Audited Daily Expenses & Other Revenue */}
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Expenses */}
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Daily Gym Expenses ({expenses.length})
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await saveExpense(
                    {
                      expenseId: makeId('exp'),
                      title: expTitle,
                      category: expCategory,
                      amount: Number(expAmount) || 0,
                      dateKey: expDate,
                      notes: expNotes,
                      recordedBy: userProfile.uid,
                    },
                    userProfile.email,
                    'Admin added daily expense',
                  );
                  setExpTitle('');
                  setExpAmount('');
                  setExpNotes('');
                  await loadAll();
                }}
                className="grid grid-cols-2 gap-2 text-xs"
              >
                <input
                  type="text"
                  required
                  value={expTitle}
                  onChange={(e) => setExpTitle(e.target.value)}
                  placeholder="Expense Title *"
                  className="col-span-2 min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-[#F4F5F7]"
                />
                <input
                  type="text"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  placeholder="Category"
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-[#F4F5F7]"
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="Amount *"
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 font-mono text-[#F4F5F7]"
                />
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 font-mono text-[#F4F5F7]"
                />
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
                >
                  + Add Expense
                </button>
              </form>

              <div className="divide-y divide-[#1E2028] text-xs max-h-64 overflow-y-auto">
                {expenses.map((ex) => (
                  <div key={ex.expenseId} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[#F4F5F7]">{ex.title}</div>
                      <div className="text-[#8D95A3]">
                        {ex.dateKey} · {ex.category} ·{' '}
                        <strong className="font-mono text-[#FCA5A5]">
                          {settings.currencyCode} {ex.amount}
                        </strong>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setFinAuditModal({ kind: 'expense', mode: 'edit', item: ex });
                          setFinEditTitle(ex.title);
                          setFinEditAmount(String(ex.amount));
                          setFinAuditReason('');
                        }}
                        className="p-1.5 rounded bg-[#171921] text-[#E6C667] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFinAuditModal({ kind: 'expense', mode: 'delete', item: ex });
                          setFinAuditReason('');
                        }}
                        className="p-1.5 rounded bg-[#2B1215] text-[#FCA5A5] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Other Revenue Ledger */}
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Other Revenue Ledger ({revenueRecords.length})
              </h3>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await saveRevenueRecord(
                    {
                      revenueId: makeId('rev'),
                      title: revTitle,
                      category: revCategory,
                      amount: Number(revAmount) || 0,
                      paymentMethod: revMethod,
                      dateKey: revDate,
                      recordedBy: userProfile.uid,
                    },
                    userProfile.email,
                    'Admin added other revenue',
                  );
                  setRevTitle('');
                  setRevAmount('');
                  await loadAll();
                }}
                className="grid grid-cols-2 gap-2 text-xs"
              >
                <input
                  type="text"
                  required
                  value={revTitle}
                  onChange={(e) => setRevTitle(e.target.value)}
                  placeholder="Revenue Title (PT / Supplements) *"
                  className="col-span-2 min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-[#F4F5F7]"
                />
                <input
                  type="text"
                  value={revCategory}
                  onChange={(e) => setRevCategory(e.target.value)}
                  placeholder="Category"
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-[#F4F5F7]"
                />
                <input
                  type="number"
                  required
                  min={1}
                  value={revAmount}
                  onChange={(e) => setRevAmount(e.target.value)}
                  placeholder="Amount *"
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 font-mono text-[#F4F5F7]"
                />
                <select
                  value={revMethod}
                  onChange={(e) => setRevMethod(e.target.value as RevenueRecord['paymentMethod'])}
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-[#F4F5F7]"
                >
                  <option value="upi">UPI</option>
                  <option value="cash">Cash</option>
                  <option value="card">Card</option>
                </select>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
                >
                  + Add Revenue
                </button>
              </form>

              <div className="divide-y divide-[#1E2028] text-xs max-h-64 overflow-y-auto">
                {revenueRecords.map((rv) => (
                  <div key={rv.revenueId} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="font-semibold text-[#F4F5F7]">{rv.title}</div>
                      <div className="text-[#8D95A3]">
                        {rv.dateKey} · {rv.category} ·{' '}
                        <strong className="font-mono text-[#86EFAC]">
                          {settings.currencyCode} {rv.amount}
                        </strong>
                      </div>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setFinAuditModal({ kind: 'revenue', mode: 'edit', item: rv });
                          setFinEditTitle(rv.title);
                          setFinEditAmount(String(rv.amount));
                          setFinAuditReason('');
                        }}
                        className="p-1.5 rounded bg-[#171921] text-[#E6C667] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFinAuditModal({ kind: 'revenue', mode: 'delete', item: rv });
                          setFinAuditReason('');
                        }}
                        className="p-1.5 rounded bg-[#2B1215] text-[#FCA5A5] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {finAuditLogs.length > 0 && (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-2 text-xs">
              <h3 className="font-display text-sm font-bold text-[#F4F5F7]">
                Immutable Financial Audit Trail ({finAuditLogs.length})
              </h3>
              {finAuditLogs.slice(0, 10).map((fl) => (
                <div key={fl.auditId} className="text-[#C0C5CE] flex justify-between border-b border-[#1A1C23] py-1.5">
                  <span>
                    <strong className="uppercase text-[#E6C667]">
                      [{fl.entityType} {fl.action}]
                    </strong>{' '}
                    {fl.title} — {fl.reason}
                  </span>
                  <span className="font-mono text-[#8D95A3]">
                    {fl.dateKey} {fl.timeIST}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* REQUESTS & SUPPORT TAB */}
      {activeTab === 'requests' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[#F4F5F7]">
              Leave, Permission, Hold &amp; Extension Requests ({requests.length})
            </h2>
            <div className="divide-y divide-[#1E2028] text-xs max-h-[540px] overflow-y-auto">
              {requests.map((r) => (
                <div key={r.requestId} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F4F5F7]">
                      {r.requesterName} ({r.requesterRole.toUpperCase()}) ·{' '}
                      {r.requestType.replace(/_/g, ' ').toUpperCase()}
                    </span>
                    <span className="uppercase font-bold text-[#E6C667]">{r.status}</span>
                  </div>
                  <div className="font-mono text-[#8D95A3]">
                    {r.fromDate} → {r.toDate}
                  </div>
                  <p className="text-[#C0C5CE]">{r.reason}</p>
                  {r.status === 'pending' && (
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setReviewingReq({ req: r, decision: 'approved' });
                          setReqRemarks('');
                        }}
                        className="px-3 py-1 rounded-lg bg-[#0F2417] border border-[#166534] text-[#86EFAC] font-semibold cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReviewingReq({ req: r, decision: 'rejected' });
                          setReqRemarks('');
                        }}
                        className="px-3 py-1 rounded-lg bg-[#2B1215] border border-[#7F1D1D] text-[#FCA5A5] font-semibold cursor-pointer"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#D4AF37]" />
              <span>Client Reviews &amp; Complaints ({reviews.length})</span>
            </h2>
            <div className="divide-y divide-[#1E2028] text-xs max-h-[540px] overflow-y-auto">
              {reviews.map((item) => (
                <div key={item.itemId} className="py-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#F4F5F7]">
                      {item.clientName} · [{item.type.toUpperCase()}] {item.subject}
                    </span>
                    <span className="uppercase font-bold text-[#E6C667]">
                      {item.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[#C0C5CE]">{item.message}</p>
                  {item.adminReply && (
                    <div className="text-[#86EFAC]">Reply: {item.adminReply}</div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setReplyingItem(item);
                      setReplyStatus(item.status === 'open' ? 'in_review' : 'resolved');
                      setReplyText(item.adminReply || '');
                    }}
                    className="px-3 py-1 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] font-semibold cursor-pointer"
                  >
                    Reply / Update Status
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* CHECK-IN & PHYSICAL ID CARDS TAB */}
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
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
              <IdCard className="w-4 h-4 text-[#D4AF37]" />
              <span>Physical ID Cards ({idCards.length})</span>
            </h3>
            <div className="grid md:grid-cols-3 gap-3 text-xs">
              {idCards.map((card) => {
                const mem = clients.find((c) => c.clientId === card.clientId);
                return (
                  <div key={card.cardId} className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-3.5 space-y-2">
                    <div className="font-semibold text-[#F4F5F7]">{card.memberName}</div>
                    <div className="font-mono text-[#E6C667]">
                      {card.cardNumber} · {card.status.toUpperCase()}
                    </div>
                    {mem && (
                      <button
                        type="button"
                        onClick={() => setViewingCard({ card, client: mem })}
                        className="w-full min-h-[36px] rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] font-semibold cursor-pointer"
                      >
                        Manage / Print Card
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
            {clients
              .filter(
                (c) =>
                  (c.agreementAccepted || c.termsAccepted) &&
                  !idCards.some((id) => id.clientId === c.clientId && id.status === 'active'),
              )
              .slice(0, 6)
              .map((c) => (
                <div key={c.clientId} className="flex items-center justify-between text-xs py-1.5 border-t border-[#1E2028]">
                  <span className="text-[#C0C5CE]">
                    {c.fullName} ({c.memberCode}) — Eligible for ID Card
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const card = await issuePhysicalIdCard({
                        client: c,
                        actorUid: userProfile.uid,
                        actorRole: 'admin',
                      });
                      await loadAll();
                      setViewingCard({ card, client: c });
                    }}
                    className="px-3 py-1 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
                  >
                    Issue ID Card
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* LOCATION, BRANDING, AGREEMENTS & NOTIFICATIONS TAB */}
      {activeTab === 'location' && (
        <div className="space-y-6">
          <form
            onSubmit={handleSaveSettings}
            className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-6 space-y-6"
          >
            <GymLocationPickerMap
              lat={settings.gymLat || 13.0827}
              lng={settings.gymLng || 80.2707}
              radiusMeters={settings.gymRadiusMeters || 10}
              gymAddress={settings.gymAddress || ''}
              onChangeLocation={({ lat, lng }) => setSettings((s) => ({ ...s, gymLat: lat, gymLng: lng }))}
              onChangeRadius={(r) => setSettings((s) => ({ ...s, gymRadiusMeters: r }))}
              onChangeAddress={(addr) => setSettings((s) => ({ ...s, gymAddress: addr }))}
            />

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-[#1E2028]">
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Gym Name</span>
                <input
                  type="text"
                  value={settings.gymName}
                  onChange={(e) => setSettings((s) => ({ ...s, gymName: e.target.value }))}
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">UPI ID (Google Pay / PhonePe)</span>
                <input
                  type="text"
                  value={settings.upiId || ''}
                  onChange={(e) => setSettings((s) => ({ ...s, upiId: e.target.value }))}
                  placeholder="hivefitness@okicici"
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Morning Weight Start Hour (IST 0–23)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={settings.morningWeightStartHour ?? 5}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, morningWeightStartHour: Number(e.target.value) }))
                  }
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Morning Weight End Hour (IST 0–23)</span>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={settings.morningWeightEndHour ?? 11}
                  onChange={(e) =>
                    setSettings((s) => ({ ...s, morningWeightEndHour: Number(e.target.value) }))
                  }
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-[#1E2028]">
              <div className="flex items-center gap-3">
                <img
                  src={activeBrandLogo}
                  alt="Logo"
                  className="w-16 h-11 rounded-lg object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5"
                />
                <label className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#C0C5CE] flex items-center gap-2 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploadingLogo ? 'Uploading...' : 'Change Gym Logo'}</span>
                  <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                </label>
              </div>
              <button
                type="submit"
                className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Save Gym Location &amp; Global Settings
              </button>
            </div>
          </form>

          {/* Broadcast Notifications + Agreement Version */}
          <div className="grid lg:grid-cols-2 gap-6">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await sendNotification({
                  targetUserId: 'all',
                  targetRole: notifRole,
                  category: 'announcement',
                  title: notifTitle,
                  message: notifMsg,
                  createdBy: userProfile.uid,
                });
                setNotifTitle('');
                setNotifMsg('');
                await onRefreshNotifications();
                setActionMsg('Announcement broadcast sent.');
              }}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#D4AF37]" />
                <span>Send Notification / Broadcast</span>
              </h3>
              <select
                value={notifRole}
                onChange={(e) => setNotifRole(e.target.value as 'all' | 'client' | 'staff')}
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              >
                <option value="all">All Users (Clients + Staff &amp; Trainers)</option>
                <option value="client">Clients Only</option>
                <option value="staff">Staff &amp; Trainers Only</option>
              </select>
              <input
                type="text"
                required
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="Announcement Title *"
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <textarea
                rows={3}
                required
                value={notifMsg}
                onChange={(e) => setNotifMsg(e.target.value)}
                placeholder="Message..."
                className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Broadcast Notification
              </button>
            </form>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                await publishAgreementVersion({
                  version: newAgrVersion,
                  title: newAgrTitle,
                  content: newAgrContent,
                  requiresReacceptance: newAgrReaccept,
                  createdBy: userProfile.uid,
                  previousVersions: agreementVersions,
                });
                setActionMsg(`Published agreement ${newAgrVersion}.`);
                await loadAll();
              }}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
                <FileCheck2 className="w-4 h-4 text-[#D4AF37]" />
                <span>Agreement &amp; Terms Publisher ({activeAgreement?.version})</span>
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newAgrVersion}
                  onChange={(e) => setNewAgrVersion(e.target.value)}
                  placeholder="Version e.g. HF-MA-V2.1"
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
                <input
                  type="text"
                  required
                  value={newAgrTitle}
                  onChange={(e) => setNewAgrTitle(e.target.value)}
                  placeholder="Title"
                  className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
              </div>
              <textarea
                rows={4}
                required
                value={newAgrContent}
                onChange={(e) => setNewAgrContent(e.target.value)}
                className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <button
                type="submit"
                className="w-full min-h-[42px] rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] text-xs font-semibold cursor-pointer"
              >
                Publish New Agreement Version
              </button>
            </form>
          </div>
        </div>
      )}

      {/* REPORTS, EXPORTS & AUDIT LOGS TAB */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#D4AF37]" />
                  <span>HiveFitness CSV Exports &amp; Complete Database Backup</span>
                </h2>
                <p className="text-xs text-[#8D95A3]">
                  Export any dataset in CSV format or download the full encrypted-transport JSON snapshot.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  exportJsonBackup(`HiveFitness_Backup_${today}.json`, {
                    exportedAt: new Date().toISOString(),
                    settings,
                    clients,
                    plans,
                    offers,
                    memberships,
                    payments,
                    attendance,
                    dailyWeights,
                    weightCorrections,
                    staffList,
                    staffAtt,
                    requests,
                    reviews,
                    expenses,
                    revenueRecords,
                    finAuditLogs,
                    acceptances,
                    idCards,
                    auditLogs,
                    followUps,
                  })
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Full JSON Backup</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 text-xs">
              {[
                { label: 'Clients CSV', fn: () => exportToCsv(`clients_${today}.csv`, clients as unknown as Record<string, unknown>[]) },
                { label: 'Payments CSV', fn: () => exportToCsv(`payments_${today}.csv`, payments as unknown as Record<string, unknown>[]) },
                { label: 'Daily Weights CSV', fn: () => exportToCsv(`daily_weights_${today}.csv`, mergedWeights as unknown as Record<string, unknown>[]) },
                { label: 'Attendance CSV', fn: () => exportToCsv(`attendance_${today}.csv`, attendance as unknown as Record<string, unknown>[]) },
                { label: 'Staff Shifts CSV', fn: () => exportToCsv(`staff_shifts_${today}.csv`, staffAtt as unknown as Record<string, unknown>[]) },
                { label: 'Expenses CSV', fn: () => exportToCsv(`expenses_${today}.csv`, expenses as unknown as Record<string, unknown>[]) },
                { label: 'Revenue Ledger CSV', fn: () => exportToCsv(`revenue_${today}.csv`, revenueRecords as unknown as Record<string, unknown>[]) },
                { label: 'Financial Audit CSV', fn: () => exportToCsv(`financial_audit_${today}.csv`, finAuditLogs as unknown as Record<string, unknown>[]) },
                { label: 'Leave & Holds CSV', fn: () => exportToCsv(`leave_requests_${today}.csv`, requests as unknown as Record<string, unknown>[]) },
                { label: 'Reviews & Issues CSV', fn: () => exportToCsv(`reviews_${today}.csv`, reviews as unknown as Record<string, unknown>[]) },
                { label: 'Agreements CSV', fn: () => exportToCsv(`agreements_${today}.csv`, acceptances as unknown as Record<string, unknown>[]) },
                { label: 'Security Audit CSV', fn: () => exportToCsv(`audit_logs_${today}.csv`, auditLogs as unknown as Record<string, unknown>[]) },
              ].map((btn) => (
                <button
                  key={btn.label}
                  type="button"
                  onClick={btn.fn}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#090A0D] border border-[#272932] hover:border-[#D4AF37] text-[#F4F5F7] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{btn.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3 text-xs">
            <h3 className="font-display text-base font-bold text-[#F4F5F7]">
              System &amp; Privacy Audit Log ({auditLogs.length})
            </h3>
            <div className="divide-y divide-[#1E2028] max-h-80 overflow-y-auto">
              {auditLogs.slice(0, 40).map((log) => (
                <div key={log.logId} className="py-2 flex flex-wrap justify-between gap-2">
                  <div>
                    <span className="font-mono font-semibold text-[#E6C667]">{log.action}</span>{' '}
                    <span className="text-[#F4F5F7]">· {log.targetName}</span>{' '}
                    {log.reason && <span className="text-[#8D95A3]">({log.reason})</span>}
                  </div>
                  <span className="font-mono text-[#8D95A3]">
                    {log.dateKey} {log.timeIST} · {log.outcome}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* INLINE MODALS (Zero window.prompt / window.alert) */}
      {correctingWeight && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSubmitWeightCorrection}
            className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Audited Weight Correction · {correctingWeight.clientName}
              </h3>
              <button type="button" onClick={() => setCorrectingWeight(null)} className="text-[#C0C5CE] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-[#8D95A3]">
              Original Entry: {correctingWeight.dateKey} ({correctingWeight.slot}) ={' '}
              <strong className="text-[#F4F5F7]">{correctingWeight.weightKg} kg</strong>. Original entry remains immutable; this creates an audited correction record.
            </div>
            <input
              type="number"
              required
              step="0.1"
              min={15}
              max={350}
              value={correctedWeightVal}
              onChange={(e) => setCorrectedWeightVal(e.target.value)}
              className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
            />
            <input
              type="text"
              required
              minLength={3}
              value={correctedWeightReason}
              onChange={(e) => setCorrectedWeightReason(e.target.value)}
              placeholder="Audit Reason (Required) *"
              className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              Save Audited Correction
            </button>
          </form>
        </div>
      )}

      {settlingPayment && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSettlePayment}
            className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Settle Pending Payment · {settlingPayment.clientName}
              </h3>
              <button type="button" onClick={() => setSettlingPayment(null)} className="text-[#C0C5CE] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-[#C0C5CE]">
              Confirm full settlement of{' '}
              <strong className="font-mono text-[#E6C667]">
                {settings.currencyCode} {settlingPayment.balanceAfter}
              </strong>{' '}
              for receipt {settlingPayment.receiptNumber}.
            </div>
            <input
              type="text"
              value={settleTxRef}
              onChange={(e) => setSettleTxRef(e.target.value)}
              placeholder="UPI UTR / Cash Slip Reference"
              className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              Confirm Payment &amp; Activate Access
            </button>
          </form>
        </div>
      )}

      {finAuditModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleFinAuditSubmit}
            className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4F5F7] capitalize">
                {finAuditModal.mode} {finAuditModal.kind} (Audited)
              </h3>
              <button type="button" onClick={() => setFinAuditModal(null)} className="text-[#C0C5CE] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            {finAuditModal.mode === 'edit' && (
              <>
                <input
                  type="text"
                  required
                  value={finEditTitle}
                  onChange={(e) => setFinEditTitle(e.target.value)}
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
                <input
                  type="number"
                  required
                  value={finEditAmount}
                  onChange={(e) => setFinEditAmount(e.target.value)}
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                />
              </>
            )}
            <input
              type="text"
              required
              minLength={3}
              value={finAuditReason}
              onChange={(e) => setFinAuditReason(e.target.value)}
              placeholder="Mandatory Audit Reason *"
              className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
            />
            <button
              type="submit"
              className={`w-full min-h-[44px] rounded-xl text-xs font-semibold cursor-pointer ${
                finAuditModal.mode === 'delete'
                  ? 'bg-[#7F1D1D] text-white'
                  : 'bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709]'
              }`}
            >
              Confirm Audited {finAuditModal.mode === 'delete' ? 'Deletion' : 'Update'}
            </button>
          </form>
        </div>
      )}

      {editingShift && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adminCorrectStaffAttendance({
                record: editingShift,
                checkInTime: shiftCheckInEdit,
                checkOutTime: shiftCheckOutEdit,
                hoursWorked: Number(shiftHoursEdit) || 0,
                status: shiftStatusEdit,
                reason: shiftReasonEdit,
                adminUid: userProfile.uid,
              });
              setEditingShift(null);
              await loadAll();
            }}
            className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Adjust Shift · {editingShift.staffName}
              </h3>
              <button type="button" onClick={() => setEditingShift(null)} className="text-[#C0C5CE] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <input
                type="text"
                value={shiftCheckInEdit}
                onChange={(e) => setShiftCheckInEdit(e.target.value)}
                placeholder="Check In IST"
                className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 font-mono text-[#F4F5F7]"
              />
              <input
                type="text"
                value={shiftCheckOutEdit}
                onChange={(e) => setShiftCheckOutEdit(e.target.value)}
                placeholder="Check Out IST"
                className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 font-mono text-[#F4F5F7]"
              />
              <input
                type="number"
                step="0.1"
                value={shiftHoursEdit}
                onChange={(e) => setShiftHoursEdit(e.target.value)}
                placeholder="Hours"
                className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 font-mono text-[#F4F5F7]"
              />
              <select
                value={shiftStatusEdit}
                onChange={(e) =>
                  setShiftStatusEdit(e.target.value as StaffAttendanceRecord['status'])
                }
                className="min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-2 text-[#F4F5F7]"
              >
                <option value="present">Present</option>
                <option value="checked_out">Checked Out</option>
                <option value="on_leave">On Leave</option>
              </select>
            </div>
            <input
              type="text"
              required
              minLength={3}
              value={shiftReasonEdit}
              onChange={(e) => setShiftReasonEdit(e.target.value)}
              placeholder="Audit Reason *"
              className="w-full min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 text-xs text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              Save Shift Adjustment
            </button>
          </form>
        </div>
      )}

      {reviewingReq && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await reviewLeavePermissionRequest({
                request: reviewingReq.req,
                decision: reviewingReq.decision,
                adminRemarks: reqRemarks,
                adminUid: userProfile.uid,
              });
              setReviewingReq(null);
              await loadAll();
            }}
            className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4F5F7] capitalize">
                {reviewingReq.decision} Request · {reviewingReq.req.requesterName}
              </h3>
              <button type="button" onClick={() => setReviewingReq(null)} className="text-[#C0C5CE] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={2}
              value={reqRemarks}
              onChange={(e) => setReqRemarks(e.target.value)}
              placeholder="Admin remarks (optional)..."
              className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              Confirm {reviewingReq.decision.toUpperCase()}
            </button>
          </form>
        </div>
      )}

      {replyingItem && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await adminReplyReviewComplaint({
                item: replyingItem,
                status: replyStatus,
                adminReply: replyText,
                adminUid: userProfile.uid,
              });
              setReplyingItem(null);
              await loadAll();
            }}
            className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Reply to {replyingItem.clientName}
              </h3>
              <button type="button" onClick={() => setReplyingItem(null)} className="text-[#C0C5CE] cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <select
              value={replyStatus}
              onChange={(e) => setReplyStatus(e.target.value as ReviewComplaintItem['status'])}
              className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
            >
              <option value="open">Open</option>
              <option value="in_review">In Review</option>
              <option value="resolved">Resolved</option>
            </select>
            <textarea
              rows={3}
              required
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              placeholder="Write official Admin response..."
              className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              Send Official Reply
            </button>
          </form>
        </div>
      )}

      {viewingMedicalClient && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#0F1014] border border-[#272932] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#1E2028] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Complete Medical Record · {viewingMedicalClient.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingMedicalClient(null)}
                className="p-2 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[75vh] overflow-y-auto space-y-2 text-xs">
              {viewingMedicalRecord ? (
                MEDICAL_QUESTIONS.map((q) => (
                  <div key={q.id} className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-3">
                    <div className="font-medium text-[#F4F5F7]">{q.question}</div>
                    <div className="mt-1 font-semibold uppercase text-[#E6C667]">
                      {String(viewingMedicalRecord.questionnaireAnswers?.[q.index] || 'Not recorded').replace('_', ' ')}
                    </div>
                    {viewingMedicalRecord.questionnaireDetails?.[q.index] && (
                      <div className="text-[#C0C5CE] mt-0.5">
                        Details: {viewingMedicalRecord.questionnaireDetails[q.index]}
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-[#8D95A3]">No medical questionnaire submitted yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {wizardOpen && (
        <MemberActivationWizard
          currentUserId={userProfile.uid}
          currentUserRole="admin"
          plans={plans}
          trainers={[]}
          settings={settings}
          existingClient={wizardClient}
          startAtStep={wizardStep}
          onClose={() => setWizardOpen(false)}
          onCompleted={loadAll}
          onOpenIdCard={(card, client) => setViewingCard({ card, client })}
        />
      )}

      {clientModalOpen && (
        <ClientRegistrationModal
          currentUserId={userProfile.uid}
          currentUserRole="admin"
          existingClient={editingClient}
          existingMedical={editingMedical}
          trainers={[]}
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
          plans={plans}
          offers={offers}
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

      {menuAction && (
        <AccountMenuModals
          activeAction={menuAction}
          userProfile={userProfile}
          onClose={() => setMenuAction(null)}
          onSaved={loadAll}
        />
      )}

      {installModalOpen && (
        <PWAInstallModal open={installModalOpen} onClose={() => setInstallModalOpen(false)} />
      )}
    </AppShell>
  );
}
