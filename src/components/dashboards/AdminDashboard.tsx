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
  Download,
  Dumbbell,
  PhoneCall,
  Plus,
  QrCode,
  RefreshCw,
  Settings,
  Shield,
  Upload,
  Users,
  Video,
} from 'lucide-react';
import {
  createStaffWithInvite,
  createTrainerProfile,
  exportToCsv,
  fetchAppSettings,
  fetchAttendanceRecords,
  fetchClients,
  fetchExpenses,
  fetchFitnessProgress,
  fetchFollowUps,
  fetchMedicalRecord,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchStaffAttendance,
  fetchStaffList,
  fetchTrainerAttendance,
  fetchTrainersList,
  fetchWorkoutPlans,
  fetchWorkoutVideos,
  makeId,
  refundPayment,
  removeStaffRecord,
  saveAppSettings,
  saveExpense,
  saveFollowUp,
  saveMembershipPlan,
  saveWorkoutPlan,
  saveWorkoutVideo,
  sendNotification,
  todayDateKey,
  updateMembershipStatus,
  updateStaffPermissions,
  uploadMediaFile,
} from '../../lib/hiveService';
import {
  ALL_STAFF_PERMISSIONS,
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
import { WORKOUT_CONDITIONING_URL, WORKOUT_STRENGTH_URL } from '../SplashScreen';
import { ClientRegistrationModal } from '../modules/ClientRegistrationModal';
import { PaymentCheckoutModal } from '../modules/PaymentCheckoutModal';
import { QrScannerModal } from '../modules/QrScannerModal';
import { ReceiptModal } from '../modules/ReceiptModal';

interface AdminDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onRefreshNotifications: () => Promise<void>;
  onSignOut: () => void;
}

const ADMIN_TABS: NavTab[] = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'memberships', label: 'Memberships', icon: Shield },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'workouts', label: 'Workouts', icon: ClipboardList },
  { id: 'team', label: 'Staff & Coaches', icon: Dumbbell },
  { id: 'followups', label: 'Follow-Ups', icon: PhoneCall },
  { id: 'reports', label: 'Reports', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AdminDashboard({
  userProfile,
  notifications,
  onMarkNotificationRead,
  onRefreshNotifications,
  onSignOut,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [settings, setSettings] = useState<AppSettings>({
    settingId: 'global',
    gymName: 'HIVE FITNESS',
    hiveAppDiscountPercent: 10,
    currencyCode: 'INR',
    expiryReminderDays: 7,
    allowClientSelfRegistration: true,
    updatedBy: userProfile.uid,
  });
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [memberships, setMemberships] = useState<ClientMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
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
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientProfile | null>(null);
  const [editingMedical, setEditingMedical] = useState<MedicalRecord | null>(null);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkoutClient, setCheckoutClient] = useState<ClientProfile | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [clientSearch, setClientSearch] = useState('');

  // Forms inside tabs
  const [planName, setPlanName] = useState('');
  const [planType, setPlanType] = useState<MembershipPlan['durationType']>('monthly');
  const [planDays, setPlanDays] = useState('30');
  const [planPrice, setPlanPrice] = useState('2500');
  const [planDesc, setPlanDesc] = useState('');
  const [planDiscountable, setPlanDiscountable] = useState(true);

  const [staffName, setStaffName] = useState('');
  const [staffEmail, setStaffEmail] = useState('');
  const [staffMobile, setStaffMobile] = useState('');
  const [staffDesignation, setStaffDesignation] = useState('Front Desk Coordinator');
  const [staffPerms, setStaffPerms] = useState<StaffPermission[]>(['clients', 'attendance', 'follow_ups']);

  const [trnName, setTrnName] = useState('');
  const [trnEmail, setTrnEmail] = useState('');
  const [trnMobile, setTrnMobile] = useState('');
  const [trnSpec, setTrnSpec] = useState('Strength & Hypertrophy');
  const [trnSched, setTrnSched] = useState('Mon-Sat · 06:00 - 14:00');
  const [trnHours, setTrnHours] = useState('48');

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
  const [notifRole, setNotifRole] = useState<'all' | 'client' | 'staff'>('all');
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
      const [
        sData,
        cData,
        pData,
        mData,
        payData,
        attData,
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
      setMemberships(mData);
      setPayments(payData);
      setAttendance(attData);
      setStaffList(stfData);
      setTrainers(trnData);
      setStaffAtt(stfAttData);
      setTrainerAtt(trnAttData);
      setFollowUps(fuData);
      setExpenses(expData);
      setProgressLogs(progData);
      setWorkoutPlans(wpData);
      setWorkoutVideos(vidData);
      if (cData.length > 0 && !wpClientId) setWpClientId(cData[0].clientId);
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
    const activeMemberships = memberships.filter((m) => m.status === 'active').length;
    const expiredMemberships = memberships.filter((m) => m.status === 'expired').length;
    const todayCheckIns = attendance.filter((a) => a.dateKey === today).length;
    const monthlyRevenue = payments
      .filter((p) => p.status !== 'refunded' && p.dateKey.startsWith(currentMonthPrefix))
      .reduce((acc, p) => acc + p.paidAmount, 0);
    const pendingPayments = payments
      .filter((p) => p.status === 'pending' || p.balanceAfter > 0)
      .reduce((acc, p) => acc + p.balanceAfter, 0);
    const totalExpenses = expenses
      .filter((e) => e.dateKey.startsWith(currentMonthPrefix))
      .reduce((acc, e) => acc + e.amount, 0);

    return {
      totalClients: clients.length,
      activeMemberships,
      expiredMemberships,
      todayCheckIns,
      monthlyRevenue,
      pendingPayments,
      totalExpenses,
    };
  }, [attendance, clients.length, currentMonthPrefix, expenses, memberships, payments, today]);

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
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q),
    );
  }, [clientSearch, clients]);

  async function openEditClient(c: ClientProfile) {
    setEditingClient(c);
    const med = await fetchMedicalRecord(c.clientId).catch(() => null);
    setEditingMedical(med);
    setClientModalOpen(true);
  }

  async function handleCreatePlan(e: React.FormEvent) {
    e.preventDefault();
    await saveMembershipPlan(
      {
        planId: makeId('pln'),
        name: planName,
        durationType: planType,
        durationDays: Number(planDays) || 30,
        price: Number(planPrice) || 0,
        description: planDesc,
        hiveAppDiscountEligible: planDiscountable,
        isActive: true,
      },
      true,
    );
    setPlanName('');
    setPlanDesc('');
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
    });
    setTrnName('');
    setTrnEmail('');
    setTrnMobile('');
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
    await onRefreshNotifications();
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    await saveAppSettings({
      ...settings,
      updatedBy: userProfile.uid,
    });
    await loadAll();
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
    >
      {error && (
        <div className="mb-5 text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
          {error}
        </div>
      )}

      {/* OVERVIEW TAB */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-2xl font-bold text-[#F4F5F7]">
                Business Overview
              </h1>
              <p className="text-xs text-[#8D95A3]">
                Live Firestore telemetry · {today}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setEditingClient(null);
                  setEditingMedical(null);
                  setClientModalOpen(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Register Client</span>
              </button>
              <button
                type="button"
                onClick={() => setQrModalOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#13151C] border border-[#272932] text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 hover:border-[#D4AF37] cursor-pointer"
              >
                <QrCode className="w-4 h-4 text-[#D4AF37]" />
                <span>Scan QR</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCheckoutClient(null);
                  setCheckoutOpen(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#13151C] border border-[#272932] text-xs font-medium text-[#F4F5F7] flex items-center gap-1.5 hover:border-[#D4AF37] cursor-pointer"
              >
                <CreditCard className="w-4 h-4 text-[#D4AF37]" />
                <span>Collect Payment</span>
              </button>
            </div>
          </div>

          {/* KPI Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { label: 'Total Registered Clients', value: metrics.totalClients },
              { label: 'Active Memberships', value: metrics.activeMemberships },
              { label: 'Expired Memberships', value: metrics.expiredMemberships },
              { label: "Today's Attendance", value: metrics.todayCheckIns },
              {
                label: 'Monthly Revenue',
                value: `${settings.currencyCode} ${metrics.monthlyRevenue.toLocaleString()}`,
              },
              {
                label: 'Pending Balances',
                value: `${settings.currencyCode} ${metrics.pendingPayments.toLocaleString()}`,
              },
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

          {/* Revenue & Attendance Chart */}
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-[#F4F5F7]">
                Revenue &amp; Attendance Trend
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
                No transactions or attendance recorded yet. Register clients and record payments to populate analytics.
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

      {/* CLIENTS TAB */}
      {activeTab === 'clients' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              value={clientSearch}
              onChange={(e) => setClientSearch(e.target.value)}
              placeholder="Search by name, mobile, or email..."
              className="w-full sm:w-80 min-h-[44px] bg-[#0F1014] border border-[#22242D] rounded-xl px-3.5 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="button"
              onClick={() => {
                setEditingClient(null);
                setEditingMedical(null);
                setClientModalOpen(true);
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Client</span>
            </button>
          </div>

          {filteredClients.length === 0 ? (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-10 text-center space-y-3">
              <p className="text-sm text-[#8D95A3]">No clients registered yet.</p>
              <button
                type="button"
                onClick={() => setClientModalOpen(true)}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] cursor-pointer"
              >
                Register First Client
              </button>
            </div>
          ) : (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[#1E2028] text-xs text-[#8D95A3]">
                    <th className="py-3.5 px-4 font-medium">Member</th>
                    <th className="py-3.5 px-4 font-medium">Contact</th>
                    <th className="py-3.5 px-4 font-medium">Goal · Trainer</th>
                    <th className="py-3.5 px-4 font-medium">Status</th>
                    <th className="py-3.5 px-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {filteredClients.map((c) => (
                    <tr key={c.clientId} className="hover:bg-[#14161D]">
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#F4F5F7]">
                          {c.fullName} {c.isMinor ? '· Youth' : ''}
                        </div>
                        <div className="text-xs text-[#8D95A3] font-mono tabular-nums">
                          {c.weightKg} kg · {c.heightCm} cm
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#C0C5CE]">
                        <div className="font-mono tabular-nums">{c.mobile}</div>
                        <div className="text-[#8D95A3]">{c.email}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#C0C5CE]">
                        <div>{c.fitnessGoal}</div>
                        <div className="text-[#8D95A3]">
                          Coach: {c.assignedTrainerName || 'Unassigned'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-xs uppercase font-semibold text-[#E6C667]">
                        {c.membershipStatus}
                      </td>
                      <td className="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditClient(c)}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#171921] text-xs text-[#F4F5F7] hover:border-[#D4AF37] border border-[#272932] cursor-pointer"
                        >
                          Edit / Medical
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCheckoutClient(c);
                            setCheckoutOpen(true);
                          }}
                          className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#1C1A12] border border-[#D4AF37]/40 text-xs text-[#E6C667] cursor-pointer"
                        >
                          Bill Plan
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* MEMBERSHIPS TAB */}
      {activeTab === 'memberships' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-12 gap-6">
            {/* Create Membership Plan */}
            <form
              onSubmit={handleCreatePlan}
              className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Create Membership Plan
              </h3>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Plan Name *</span>
                <input
                  type="text"
                  required
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  placeholder="Quarterly Gold Performance"
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>

              <div className="grid grid-cols-3 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Tier</span>
                  <select
                    value={planType}
                    onChange={(e) => {
                      const val = e.target.value as MembershipPlan['durationType'];
                      setPlanType(val);
                      if (val === 'monthly') setPlanDays('30');
                      if (val === 'three_month') setPlanDays('90');
                      if (val === 'six_month') setPlanDays('180');
                      if (val === 'annual') setPlanDays('365');
                    }}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-2 py-2 text-xs text-[#F4F5F7]"
                  >
                    <option value="monthly">Monthly</option>
                    <option value="three_month">3 Months</option>
                    <option value="six_month">6 Months</option>
                    <option value="annual">Annual</option>
                    <option value="custom">Custom</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Days</span>
                  <input
                    type="number"
                    required
                    min={1}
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
                  placeholder="Full gym floor, locker access, and trainer assessment"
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
                <span>Eligible for 10% Special HIVE App Discount</span>
              </label>

              <button
                type="submit"
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
              >
                Save Membership Plan
              </button>
            </form>

            {/* Active Plans Catalog */}
            <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Configured Plans ({plans.length})
              </h3>
              {plans.length === 0 ? (
                <p className="text-sm text-[#8D95A3] py-6">
                  Create Monthly, 3-Month, 6-Month, Annual, or Custom plans on the left.
                </p>
              ) : (
                <div className="divide-y divide-[#1E2028]">
                  {plans.map((p) => (
                    <div key={p.planId} className="py-3.5 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-semibold text-[#F4F5F7]">{p.name}</div>
                        <div className="text-xs text-[#8D95A3]">
                          {p.durationDays} days · {p.hiveAppDiscountEligible ? '10% HIVE Discount Eligible' : 'Standard Rate'}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-mono tabular-nums text-sm font-bold text-[#E6C667]">
                          {settings.currencyCode} {p.price}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            await saveMembershipPlan({ ...p, isActive: !p.isActive }, false);
                            await loadAll();
                          }}
                          className="min-h-[34px] px-3 py-1 rounded-lg bg-[#171921] border border-[#272932] text-xs text-[#C0C5CE] cursor-pointer"
                        >
                          {p.isActive ? 'Disable' : 'Enable'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Client Subscriptions */}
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
                        <td className="py-3 px-3 font-medium text-[#F4F5F7]">{m.clientName}</td>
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
                                await updateMembershipStatus(m.membershipId, m.clientId, 'frozen', 'Admin freeze');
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
                                await updateMembershipStatus(m.membershipId, m.clientId, 'active', '');
                                await loadAll();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#86EFAC] cursor-pointer"
                            >
                              Unfreeze
                            </button>
                          )}
                          {m.status !== 'cancelled' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updateMembershipStatus(m.membershipId, m.clientId, 'cancelled', 'Admin cancel');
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
              <p className="text-xs text-[#8D95A3]">
                Monthly Revenue: {settings.currencyCode} {metrics.monthlyRevenue.toLocaleString()} · Expenses: {settings.currencyCode} {metrics.totalExpenses.toLocaleString()}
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
                  <th className="py-3 px-4">Receipt</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Method</th>
                  <th className="py-3 px-4">Original · Discount · Paid</th>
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
                      <td className="py-3 px-4 font-mono text-[#E6C667]">{p.receiptNumber}</td>
                      <td className="py-3 px-4 text-[#F4F5F7] font-medium">{p.clientName}</td>
                      <td className="py-3 px-4 uppercase text-[#C0C5CE]">
                        {p.paymentMethod.replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#F4F5F7]">
                        {p.originalAmount} · -{p.discountAmount} ({p.discountPercent}%) · Paid {p.paidAmount}
                      </td>
                      <td className="py-3 px-4 uppercase font-semibold text-[#C0C5CE]">{p.status}</td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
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

          {/* Expenses Logger */}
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
                {clients.length === 0 && <option value="">Register a client first</option>}
                {clients.map((c) => (
                  <option key={c.clientId} value={c.clientId}>
                    {c.fullName}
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
                  <option value="all">All Clients</option>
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

      {/* STAFF & COACHES TAB */}
      {activeTab === 'team' && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Add Staff */}
            <form
              onSubmit={handleCreateStaff}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Invite &amp; Add Staff Member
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

            {/* Add Coach Directory Profile (no separate Trainer login) */}
            <form
              onSubmit={handleCreateTrainer}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Add Floor Coach Profile
              </h3>
              <p className="text-xs text-[#8D95A3]">
                Directory entry for assigning coaches to clients and training schedules.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={trnName}
                  onChange={(e) => setTrnName(e.target.value)}
                  placeholder="Coach Name"
                  className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
                <input
                  type="email"
                  required
                  value={trnEmail}
                  onChange={(e) => setTrnEmail(e.target.value)}
                  placeholder="Coach Email"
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
                Save Coach Profile
              </button>
            </form>
          </div>

          {/* Staff & Trainer Directory */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Staff Directory ({staffList.length})
              </h3>
              {staffList.length === 0 ? (
                <p className="text-xs text-[#8D95A3]">No staff members added yet.</p>
              ) : (
                <div className="divide-y divide-[#1E2028] text-xs">
                  {staffList.map((s) => (
                    <div key={s.staffId} className="py-3 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-semibold text-[#F4F5F7]">{s.fullName}</div>
                          <div className="text-[#8D95A3]">
                            {s.designation} · {s.email}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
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
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Trainers ({trainers.length}) &amp; Attendance ({trainerAtt.length + staffAtt.length})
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

      {/* REPORTS & EXPORT TAB */}
      {activeTab === 'reports' && (
        <div className="space-y-6">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 flex flex-wrap items-end justify-between gap-4">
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

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `hive-revenue-${reportStart}-to-${reportEnd}.csv`,
                    payments
                      .filter((p) => p.dateKey >= reportStart && p.dateKey <= reportEnd)
                      .map((p) => ({
                        receiptNumber: p.receiptNumber,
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
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export Revenue CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    `hive-attendance-${reportStart}-to-${reportEnd}.csv`,
                    attendance
                      .filter((a) => a.dateKey >= reportStart && a.dateKey <= reportEnd)
                      .map((a) => ({
                        clientName: a.clientName,
                        dateKey: a.dateKey,
                        checkInTime: a.checkInTime,
                        checkOutTime: a.checkOutTime || '',
                        status: a.status,
                      })),
                  )
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export Attendance CSV</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  exportToCsv(
                    'hive-clients-report.csv',
                    clients.map((c) => ({
                      fullName: c.fullName,
                      mobile: c.mobile,
                      email: c.email,
                      membershipStatus: c.membershipStatus,
                      weightKg: c.weightKg,
                      heightCm: c.heightCm,
                      assignedTrainer: c.assignedTrainerName || '',
                    })),
                  )
                }
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Export Clients CSV</span>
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
              <div className="text-xs text-[#8D95A3]">Staff &amp; Trainer Shifts</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#F4F5F7] mt-1">
                {staffAtt.length + trainerAtt.length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Progress Checkpoints</div>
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
              Application Settings
            </h3>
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
                <span className="text-xs text-[#C0C5CE]">HIVE App Discount (%)</span>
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
                  setNotifRole(e.target.value as 'all' | 'client' | 'staff')
                }
                className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                <option value="all">All Users</option>
                <option value="client">Clients</option>
                <option value="staff">Staff</option>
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
              rows={3}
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

      {/* Modals */}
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
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </AppShell>
  );
}
