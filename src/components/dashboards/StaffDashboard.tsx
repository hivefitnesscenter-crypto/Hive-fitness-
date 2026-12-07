import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  Dumbbell,
  HeartPulse,
  Home,
  KeyRound,
  LogIn,
  LogOut,
  MessageSquare,
  Plus,
  QrCode,
  Scale,
  Search,
  Shield,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import {
  fetchAppSettings,
  fetchAttendanceRecords,
  fetchClientRoster,
  fetchClients,
  fetchDailyWeights,
  fetchLeavePermissionRequests,
  fetchMedicalRecord,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchPhysicalIdCards,
  fetchReviewsComplaints,
  fetchStaffAttendance,
  fetchWeightCorrections,
  fetchWorkoutBatches,
  fetchWorkoutSessions,
  getDefaultAppSettings,
  logMedicalHistoryAccess,
  makeId,
  mergeDailyWeightsWithCorrections,
  recordStaffServerCheckIn,
  recordStaffServerCheckOut,
  recordWorkoutSession,
  saveWorkoutBatch,
  sendNotification,
  submitLeavePermissionRequest,
  todayDateKey,
  updateUserSelfFields,
} from '../../lib/hiveService';
import {
  type AppSettings,
  type AttendanceRecord,
  type ClientMembership,
  type ClientProfile,
  type ClientRosterItem,
  type LeavePermissionRequest,
  MEDICAL_QUESTIONS,
  type MedicalRecord,
  type MembershipPlan,
  type PaymentRecord,
  type PhysicalIdCard,
  type ReviewComplaintItem,
  type StaffAttendanceRecord,
  type StaffPermission,
  type UserProfile,
  type NotificationItem,
  type WorkoutBatch,
  type WorkoutSessionRecord,
} from '../../types/hive';
import { AppShell, type NavTab, type ShellMenuAction } from '../AppShell';
import { PWAInstallModal } from '../PWAInstallBanner';
import { AccountMenuModals } from '../modules/AccountMenuModals';
import { ReceptionCheckInPanel } from '../modules/ReceptionCheckInPanel';
import { PaymentCheckoutModal } from '../modules/PaymentCheckoutModal';
import { ReceiptModal } from '../modules/ReceiptModal';

interface StaffDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
}

export function StaffDashboard({
  userProfile,
  notifications,
  onMarkNotificationRead,
  onSignOut,
}: StaffDashboardProps) {
  const [activeTab, setActiveTab] = useState('home');
  const [settings, setSettings] = useState<AppSettings>(() => getDefaultAppSettings());
  const [roster, setRoster] = useState<ClientRosterItem[]>([]);
  const [staffShifts, setStaffShifts] = useState<StaffAttendanceRecord[]>([]);
  const [requests, setRequests] = useState<LeavePermissionRequest[]>([]);
  const [reviews, setReviews] = useState<ReviewComplaintItem[]>([]);
  const [batches, setBatches] = useState<WorkoutBatch[]>([]);
  const [sessions, setSessions] = useState<WorkoutSessionRecord[]>([]);

  // Optional reception state if granted explicit reception permissions by Admin
  const [receptionClients, setReceptionClients] = useState<ClientProfile[]>([]);
  const [receptionCards, setReceptionCards] = useState<PhysicalIdCard[]>([]);
  const [receptionPlans, setReceptionPlans] = useState<MembershipPlan[]>([]);
  const [receptionMemberships, setReceptionMemberships] = useState<ClientMembership[]>([]);
  const [receptionPayments, setReceptionPayments] = useState<PaymentRecord[]>([]);
  const [receptionAttendance, setReceptionAttendance] = useState<AttendanceRecord[]>([]);

  const [memberSearch, setMemberSearch] = useState('');
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  // Modals & Drawers
  const [menuAction, setMenuAction] = useState<ShellMenuAction | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);

  // Selected client for read-only Daily Weight History or authorized Medical History
  const [weightHistoryClient, setWeightHistoryClient] = useState<ClientRosterItem | null>(null);
  const [weightHistoryRows, setWeightHistoryRows] = useState<ReturnType<typeof mergeDailyWeightsWithCorrections>>([]);
  const [medicalModalClient, setMedicalModalClient] = useState<ClientRosterItem | null>(null);
  const [medicalModalRecord, setMedicalModalRecord] = useState<MedicalRecord | null>(null);
  const [reminderClient, setReminderClient] = useState<ClientRosterItem | null>(null);
  const [reminderText, setReminderText] = useState('Please log your HiveFitness daily weight and attend your scheduled workout.');

  // Staff Shift Check-In/Out
  const [shiftBusy, setShiftBusy] = useState(false);

  // Leave / Permission submission
  const [reqType, setReqType] = useState<'staff_leave' | 'staff_permission'>('staff_leave');
  const [reqFromDate, setReqFromDate] = useState(todayDateKey());
  const [reqToDate, setReqToDate] = useState(todayDateKey());
  const [reqDurationLabel, setReqDurationLabel] = useState('1 Day');
  const [reqReason, setReqReason] = useState('');
  const [reqBusy, setReqBusy] = useState(false);

  // Multi-member Workout Batch form
  const [batchTitle, setBatchTitle] = useState('');
  const [batchCategory, setBatchCategory] = useState('Weight Loss & Conditioning');
  const [batchSchedule, setBatchSchedule] = useState('Mon-Sat · 06:30 AM');
  const [selectedBatchClientIds, setSelectedBatchClientIds] = useState<string[]>([]);
  const [batchBusy, setBatchBusy] = useState(false);

  // Record Session state
  const [activeBatchForSession, setActiveBatchForSession] = useState<WorkoutBatch | null>(null);
  const [sessionPresentIds, setSessionPresentIds] = useState<string[]>([]);
  const [sessionSummary, setSessionSummary] = useState('');

  const hasPerm = useCallback(
    (p: StaffPermission) => userProfile.permissions.includes(p),
    [userProfile.permissions],
  );

  const hasReceptionTools =
    hasPerm('attendance') || hasPerm('payments') || hasPerm('memberships') || hasPerm('id_cards');

  const tabs: NavTab[] = useMemo(() => {
    const base: NavTab[] = [
      { id: 'home', label: 'Home', icon: Home },
      { id: 'clients', label: 'Clients', icon: Users },
      { id: 'requests', label: 'Requests', icon: CalendarClock },
      { id: 'reviews', label: 'Reviews', icon: MessageSquare },
    ];
    if (hasReceptionTools) {
      base.push({ id: 'reception', label: 'Reception', icon: QrCode });
    }
    return base;
  }, [hasReceptionTools]);

  const loadData = useCallback(async () => {
    setErrorBanner(null);
    try {
      const [
        sData,
        rosterData,
        shiftsData,
        reqData,
        revData,
        batchData,
        sessionData,
      ] = await Promise.all([
        fetchAppSettings().catch(() => getDefaultAppSettings()),
        fetchClientRoster().catch(() => []),
        fetchStaffAttendance('staff', userProfile.uid).catch(() => []),
        fetchLeavePermissionRequests({ role: 'staff', uid: userProfile.uid }).catch(() => []),
        fetchReviewsComplaints({ role: 'staff', uid: userProfile.uid }).catch(() => []),
        fetchWorkoutBatches().catch(() => []),
        fetchWorkoutSessions().catch(() => []),
      ]);

      setSettings(sData);
      setRoster(rosterData);
      setStaffShifts(shiftsData);
      setRequests(reqData);
      setReviews(revData);
      setBatches(batchData);
      setSessions(sessionData);

      if (hasReceptionTools) {
        const [cList, cards, pList, mList, payList, attList] = await Promise.all([
          fetchClients({ role: 'staff', uid: userProfile.uid }).catch(() => []),
          fetchPhysicalIdCards('staff', userProfile.uid).catch(() => []),
          fetchMembershipPlans(false).catch(() => []),
          hasPerm('memberships') ? fetchMemberships('staff', userProfile.uid).catch(() => []) : Promise.resolve([]),
          hasPerm('payments') ? fetchPayments('staff', userProfile.uid).catch(() => []) : Promise.resolve([]),
          hasPerm('attendance') ? fetchAttendanceRecords('staff', userProfile.uid).catch(() => []) : Promise.resolve([]),
        ]);
        setReceptionClients(cList);
        setReceptionCards(cards);
        setReceptionPlans(pList);
        setReceptionMemberships(mList);
        setReceptionPayments(payList);
        setReceptionAttendance(attList);
      }
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load staff dashboard.');
    }
  }, [hasPerm, hasReceptionTools, userProfile.uid]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const today = todayDateKey();
  const activeShift = staffShifts.find(
    (s) => s.dateKey === today && s.recordType === 'shift' && s.status === 'present',
  );
  const totalHoursWorked = useMemo(
    () =>
      Math.round(staffShifts.reduce((acc, s) => acc + (Number(s.hoursWorked) || 0), 0) * 100) / 100,
    [staffShifts],
  );

  const filteredRoster = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return roster;
    return roster.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.memberCode.toLowerCase().includes(q) ||
        r.clientId.toLowerCase().includes(q),
    );
  }, [memberSearch, roster]);

  async function handleServerShiftCheckIn() {
    setShiftBusy(true);
    setErrorBanner(null);
    try {
      await recordStaffServerCheckIn({
        staffId: userProfile.uid,
        userId: userProfile.uid,
        staffName: userProfile.displayName,
        designation: userProfile.designation || 'Staff',
      });
      setActionBanner('Shift checked in via server clock (IST).');
      await loadData();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to check in.');
    } finally {
      setShiftBusy(false);
    }
  }

  async function handleServerShiftCheckOut() {
    if (!activeShift) return;
    setShiftBusy(true);
    setErrorBanner(null);
    try {
      const res = await recordStaffServerCheckOut({ record: activeShift });
      setActionBanner(`Shift checked out at ${res.checkOutTime} IST (${res.hoursWorked} hrs).`);
      await loadData();
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to check out.');
    } finally {
      setShiftBusy(false);
    }
  }

  async function openClientWeightHistory(item: ClientRosterItem) {
    setWeightHistoryClient(item);
    const [entries, corrections] = await Promise.all([
      fetchDailyWeights({ role: 'staff', uid: userProfile.uid, clientId: item.clientId }),
      fetchWeightCorrections({ role: 'staff', uid: userProfile.uid, clientId: item.clientId }),
    ]);
    setWeightHistoryRows(mergeDailyWeightsWithCorrections(entries, corrections));
  }

  async function openAuthorizedMedicalHistory(item: ClientRosterItem) {
    if (!userProfile.canViewMedicalHistory) {
      setErrorBanner('Restricted Privacy: Your account is not authorized by Admin to view medical history.');
      return;
    }
    try {
      const record = await fetchMedicalRecord(item.clientId);
      await logMedicalHistoryAccess({
        actorUid: userProfile.uid,
        actorRole: 'staff',
        clientId: item.clientId,
        clientName: item.fullName,
      });
      setMedicalModalClient(item);
      setMedicalModalRecord(record);
    } catch (err: unknown) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load medical history.');
    }
  }

  async function handleSendReminder(e: React.FormEvent) {
    e.preventDefault();
    if (!reminderClient || !reminderClient.userId) return;
    await sendNotification({
      targetUserId: reminderClient.userId,
      targetRole: 'client',
      category: 'announcement',
      title: `HiveFitness Coach Reminder (${userProfile.displayName})`,
      message: reminderText.trim(),
      createdBy: userProfile.uid,
    });
    setReminderClient(null);
    setActionBanner(`Reminder sent to ${reminderClient.fullName}.`);
  }

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    if (selectedBatchClientIds.length === 0) {
      setErrorBanner('Select at least 1 client for this workout batch.');
      return;
    }
    setBatchBusy(true);
    try {
      const selectedClients = roster.filter((r) => selectedBatchClientIds.includes(r.clientId));
      await saveWorkoutBatch(
        {
          batchId: makeId('wbat'),
          title: batchTitle,
          category: batchCategory,
          scheduleTime: batchSchedule,
          participantIds: selectedClients.map((c) => c.clientId),
          participantNames: selectedClients.map((c) => c.fullName),
          coachUserId: userProfile.uid,
          coachName: userProfile.displayName,
          status: 'active',
        },
        true,
      );
      setBatchTitle('');
      setSelectedBatchClientIds([]);
      setActionBanner(`Workout batch created with ${selectedClients.length} clients.`);
      await loadData();
    } finally {
      setBatchBusy(false);
    }
  }

  async function handleLogGroupSession(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBatchForSession) return;
    const presentMembers = roster.filter((r) => sessionPresentIds.includes(r.clientId));
    await recordWorkoutSession({
      batchId: activeBatchForSession.batchId,
      batchTitle: activeBatchForSession.title,
      dateKey: today,
      presentClientIds: presentMembers.map((m) => m.clientId),
      presentClientNames: presentMembers.map((m) => m.fullName),
      summary: sessionSummary,
      conductedByUserId: userProfile.uid,
      conductedByName: userProfile.displayName,
    });
    setActiveBatchForSession(null);
    setSessionPresentIds([]);
    setSessionSummary('');
    setActionBanner('Group workout session recorded.');
    await loadData();
  }

  async function handleSubmitStaffRequest(e: React.FormEvent) {
    e.preventDefault();
    setReqBusy(true);
    try {
      await submitLeavePermissionRequest({
        requesterRole: 'staff',
        requesterUserId: userProfile.uid,
        requesterProfileId: userProfile.uid,
        requesterName: userProfile.displayName,
        requesterCode: userProfile.staffIdCode || '',
        requestType: reqType,
        fromDate: reqFromDate,
        toDate: reqToDate,
        durationLabel: reqDurationLabel,
        reason: reqReason,
      });
      setReqReason('');
      setActionBanner('Your leave/permission request was sent to Admin.');
      await loadData();
    } finally {
      setReqBusy(false);
    }
  }

  function handleMenuAction(action: ShellMenuAction) {
    if (action === 'install_app') {
      setInstallModalOpen(true);
      return;
    }
    setMenuAction(action);
  }

  return (
    <AppShell
      userProfile={userProfile}
      tabs={tabs}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onMarkNotificationRead={onMarkNotificationRead}
      onSignOut={onSignOut}
      onMenuAction={handleMenuAction}
      logoUrl={settings.logoUrl}
      gymName={settings.gymName || 'HiveFitness'}
    >
      {/* First-Login Password Reset Prompt */}
      {userProfile.passwordResetRequired && (
        <div className="mb-4 bg-[#1E1A0D] border border-[#D4AF37]/40 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-[#FCD34D]">
            <KeyRound className="w-4 h-4 shrink-0" />
            <span>
              <strong>Security Recommendation:</strong> Update your initial Admin-assigned password now.
            </span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMenuAction('change_password')}
              className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
            >
              Change Password
            </button>
            <button
              type="button"
              onClick={async () => {
                await updateUserSelfFields(userProfile.uid, { passwordResetRequired: false });
                await loadData();
              }}
              className="px-3 py-1.5 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {errorBanner && (
        <div className="mb-4 text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
          {errorBanner}
        </div>
      )}
      {actionBanner && (
        <div className="mb-4 text-xs text-[#86EFAC] bg-[#0F2417] border border-[#166534] rounded-xl px-4 py-3 flex justify-between">
          <span>{actionBanner}</span>
          <button type="button" onClick={() => setActionBanner(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* HOME TAB */}
      {activeTab === 'home' && (
        <div className="space-y-6">
          <div className="bg-[#0F1014] border border-[#D4AF37]/30 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-widest text-[#D4AF37]">
                HiveFitness Staff &amp; Trainer Portal
              </div>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F4F5F7]">
                Welcome, {userProfile.displayName}
              </h1>
              <p className="text-xs text-[#C0C5CE]">
                Designation: <strong className="text-[#E6C667]">{userProfile.designation || 'Staff'}</strong>
                {userProfile.staffIdCode ? ` · Staff ID: ${userProfile.staffIdCode}` : ''}
              </p>
            </div>

            <div className="flex flex-wrap gap-2.5">
              {!activeShift ? (
                <button
                  type="button"
                  disabled={shiftBusy}
                  onClick={handleServerShiftCheckIn}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{shiftBusy ? 'Recording...' : 'Shift Check-In (Server IST)'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={shiftBusy}
                  onClick={handleServerShiftCheckOut}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#171921] border border-[#D4AF37]/50 text-[#E6C667] text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Check Out Shift ({activeShift.checkInTime})</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Active Client Roster</div>
              <div className="font-mono text-2xl font-bold text-[#F4F5F7] mt-1">{roster.length}</div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Total Working Hours</div>
              <div className="font-mono text-2xl font-bold text-[#E6C667] mt-1">{totalHoursWorked}h</div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Workout Batches</div>
              <div className="font-mono text-2xl font-bold text-[#F4F5F7] mt-1">{batches.length}</div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Medical History Access</div>
              <div
                className={`text-sm font-bold uppercase mt-2 ${
                  userProfile.canViewMedicalHistory ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                }`}
              >
                {userProfile.canViewMedicalHistory ? 'Authorized' : 'Restricted'}
              </div>
            </div>
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h2 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
              <Clock className="w-4 h-4 text-[#D4AF37]" />
              <span>My Server-Time Shift Attendance History</span>
            </h2>
            <div className="divide-y divide-[#1E2028] text-xs">
              {staffShifts.length === 0 ? (
                <p className="text-[#8D95A3] py-2">No shift logs recorded yet.</p>
              ) : (
                staffShifts.slice(0, 12).map((s) => (
                  <div key={s.recordId} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-mono text-[#F4F5F7]">{s.dateKey}</span>{' '}
                      <span className="text-[#C0C5CE]">
                        · {s.checkInTime || '—'} → {s.checkOutTime || 'Active'} ({s.hoursWorked} hrs)
                      </span>
                      {s.correctedByAdmin && (
                        <span className="ml-2 text-[11px] text-[#FCD34D]">
                          [Admin Adjusted: {s.correctionReason}]
                        </span>
                      )}
                    </div>
                    <span className="uppercase font-semibold text-[#E6C667]">{s.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* CLIENTS & WORKOUT BATCHES TAB (Privacy Isolated to Client Roster) */}
      {activeTab === 'clients' && (
        <div className="space-y-6">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[#F4F5F7]">
                  Common Client List (Privacy Protected)
                </h2>
                <p className="text-xs text-[#8D95A3]">
                  Private member contact details and financial transactions are strictly hidden from Staff &amp; Trainers.
                </p>
              </div>
              <div className="relative min-w-[230px]">
                <Search className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search Client Name or ID..."
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-xs text-[#F4F5F7]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-2.5 pr-3">Client ID &amp; Name</th>
                    <th className="py-2.5 pr-3">Start / Current Wt</th>
                    <th className="py-2.5 pr-3">Attendance</th>
                    <th className="py-2.5 pr-3">Leave / Membership</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {filteredRoster.map((c) => (
                    <tr key={c.clientId}>
                      <td className="py-3 pr-3">
                        <div className="font-semibold text-[#F4F5F7]">{c.fullName}</div>
                        <div className="font-mono text-[#E6C667]">{c.memberCode}</div>
                      </td>
                      <td className="py-3 pr-3 font-mono text-[#F4F5F7]">
                        {c.startingWeightKg} kg → <strong className="text-[#86EFAC]">{c.currentWeightKg} kg</strong>
                        <div className="text-[10px] text-[#8D95A3]">
                          Last log: {c.lastWeightDateKey || '—'}
                        </div>
                      </td>
                      <td className="py-3 pr-3 uppercase text-[#C0C5CE]">
                        {c.attendanceStatus.replace('_', ' ')}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="uppercase text-[11px] text-[#E6C667]">
                          {c.membershipStatus}
                        </div>
                        <div className="text-[10px] text-[#8D95A3]">
                          Leave: {c.leaveStatus.replace('_', ' ')}
                        </div>
                      </td>
                      <td className="py-3 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openClientWeightHistory(c)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#171921] border border-[#272932] text-[#F4F5F7] cursor-pointer"
                        >
                          Weights
                        </button>
                        {(hasPerm('notifications') || hasPerm('clients')) && c.userId && (
                          <button
                            type="button"
                            onClick={() => setReminderClient(c)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] cursor-pointer"
                          >
                            Remind
                          </button>
                        )}
                        {userProfile.canViewMedicalHistory && (
                          <button
                            type="button"
                            onClick={() => openAuthorizedMedicalHistory(c)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#0F2417] border border-[#166534] text-[#86EFAC] cursor-pointer"
                          >
                            Medical
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Flexible Multi-Member Workout Batches & Group Sessions */}
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleCreateBatch}
              className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
                <Dumbbell className="w-4 h-4 text-[#D4AF37]" />
                <span>Create Multi-Member Workout Batch</span>
              </h3>
              <input
                type="text"
                required
                value={batchTitle}
                onChange={(e) => setBatchTitle(e.target.value)}
                placeholder="Batch Title (e.g., 6:30 AM Fat Loss Batch)"
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={batchCategory}
                  onChange={(e) => setBatchCategory(e.target.value)}
                  placeholder="Category"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
                <input
                  type="text"
                  required
                  value={batchSchedule}
                  onChange={(e) => setBatchSchedule(e.target.value)}
                  placeholder="Schedule"
                  className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
                />
              </div>
              <div className="space-y-1.5">
                <div className="text-xs text-[#C0C5CE]">
                  Select Members ({selectedBatchClientIds.length} selected — 2, 10, 20+ supported)
                </div>
                <div className="max-h-40 overflow-y-auto space-y-1 bg-[#070709] border border-[#22242D] rounded-xl p-2">
                  {roster.map((c) => {
                    const checked = selectedBatchClientIds.includes(c.clientId);
                    return (
                      <label
                        key={c.clientId}
                        className="flex items-center gap-2 text-xs text-[#F4F5F7] px-2 py-1 rounded hover:bg-[#14161D] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedBatchClientIds((prev) => [...prev, c.clientId]);
                            } else {
                              setSelectedBatchClientIds((prev) =>
                                prev.filter((id) => id !== c.clientId),
                              );
                            }
                          }}
                          className="accent-[#D4AF37]"
                        />
                        <span>{c.fullName}</span>
                        <span className="font-mono text-[10px] text-[#8D95A3] ml-auto">
                          {c.memberCode}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <button
                type="submit"
                disabled={batchBusy}
                className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{batchBusy ? 'Saving...' : 'Save Workout Batch'}</span>
              </button>
            </form>

            <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Active Batches ({batches.length}) &amp; Recent Sessions ({sessions.length})
              </h3>
              <div className="space-y-2.5 text-xs">
                {batches.map((b) => (
                  <div
                    key={b.batchId}
                    className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="font-semibold text-[#F4F5F7]">{b.title}</div>
                      <div className="text-[#8D95A3]">
                        {b.scheduleTime} · {b.participantIds.length} members · Coach: {b.coachName}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveBatchForSession(b);
                        setSessionPresentIds(b.participantIds);
                        setSessionSummary(`${b.category} session completed.`);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] font-semibold cursor-pointer"
                    >
                      Record Session
                    </button>
                  </div>
                ))}
              </div>
              {sessions.length > 0 && (
                <div className="pt-3 border-t border-[#1E2028] space-y-1.5 text-xs">
                  <div className="text-[#8D95A3] font-semibold">Recent Completed Sessions</div>
                  {sessions.slice(0, 5).map((ses) => (
                    <div key={ses.sessionId} className="flex justify-between text-[#C0C5CE]">
                      <span>
                        {ses.dateKey} · {ses.batchTitle} ({ses.presentClientIds.length} present)
                      </span>
                      <span className="text-[#E6C667]">{ses.conductedByName}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* REQUESTS TAB */}
      {activeTab === 'requests' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitStaffRequest}
            className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
          >
            <h2 className="font-display text-base font-bold text-[#F4F5F7]">
              Submit Staff / Trainer Leave or Permission
            </h2>
            <select
              value={reqType}
              onChange={(e) => setReqType(e.target.value as 'staff_leave' | 'staff_permission')}
              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            >
              <option value="staff_leave">Staff / Trainer Leave Request</option>
              <option value="staff_permission">Shift Permission Request</option>
            </select>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="date"
                required
                value={reqFromDate}
                onChange={(e) => setReqFromDate(e.target.value)}
                className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
              />
              <input
                type="date"
                required
                value={reqToDate}
                onChange={(e) => setReqToDate(e.target.value)}
                className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
              />
            </div>
            <input
              type="text"
              value={reqDurationLabel}
              onChange={(e) => setReqDurationLabel(e.target.value)}
              placeholder="Duration e.g. 1 Day / Half Day"
              className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
            />
            <textarea
              rows={3}
              required
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
              placeholder="Reason..."
              className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
            />
            <button
              type="submit"
              disabled={reqBusy}
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              {reqBusy ? 'Submitting...' : 'Send Request to Admin'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#F4F5F7]">
              Staff &amp; Client Leave Status Feed ({requests.length})
            </h3>
            <div className="divide-y divide-[#1E2028] text-xs">
              {requests.map((r) => (
                <div key={r.requestId} className="py-3 space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#F4F5F7]">
                      {r.requesterName} · {r.requestType.replace(/_/g, ' ').toUpperCase()}
                    </span>
                    <span className="uppercase font-bold text-[#E6C667]">{r.status}</span>
                  </div>
                  <div className="font-mono text-[#8D95A3]">
                    {r.fromDate} → {r.toDate}
                  </div>
                  <p className="text-[#C0C5CE]">{r.reason}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* REVIEWS TAB (STRICTLY VIEW-ONLY) */}
      {activeTab === 'reviews' && (
        <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-bold text-[#F4F5F7]">
              Client Reviews &amp; Complaints (View-Only)
            </h2>
            <p className="text-xs text-[#8D95A3]">
              Only HiveFitness Admin can respond to or update complaint resolution statuses.
            </p>
          </div>
          <div className="divide-y divide-[#1E2028] text-xs">
            {reviews.length === 0 ? (
              <p className="text-[#8D95A3]">No client reviews or complaints posted yet.</p>
            ) : (
              reviews.map((item) => (
                <div key={item.itemId} className="py-3 space-y-1">
                  <div className="flex justify-between">
                    <span className="font-semibold text-[#F4F5F7]">
                      {item.clientName} · [{item.type.toUpperCase()}] {item.subject}
                    </span>
                    <span className="uppercase text-[#E6C667] font-semibold">
                      {item.status.replace('_', ' ')}
                    </span>
                  </div>
                  <p className="text-[#C0C5CE]">{item.message}</p>
                  {item.adminReply && (
                    <div className="text-[#E6C667] text-[11px]">
                      Admin Response: {item.adminReply}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* RECEPTION TAB (Only if explicitly permitted by Admin) */}
      {activeTab === 'reception' && hasReceptionTools && (
        <div className="space-y-6">
          {hasPerm('attendance') && (
            <ReceptionCheckInPanel
              clients={receptionClients}
              idCards={receptionCards}
              staffUid={userProfile.uid}
              staffName={userProfile.displayName}
              staffRole="staff"
              canManualOverride={hasPerm('manual_override') || hasPerm('attendance')}
              onCheckInCompleted={loadData}
            />
          )}
          {hasPerm('payments') && (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 flex items-center justify-between">
              <div className="text-xs text-[#C0C5CE]">
                Authorized Payments: {receptionPayments.length} records · Memberships: {receptionMemberships.length}
              </div>
              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Record Reception Payment
              </button>
            </div>
          )}
          {receptionAttendance.length > 0 && (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 text-xs space-y-2">
              <div className="font-semibold text-[#F4F5F7]">Recent Check-Ins</div>
              {receptionAttendance.slice(0, 8).map((a) => (
                <div key={a.attendanceId} className="flex justify-between text-[#C0C5CE]">
                  <span>{a.clientName} ({a.dateKey})</span>
                  <span className="font-mono text-[#E6C667]">{a.checkInTime}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Read-only Daily Weight Modal */}
      {weightHistoryClient && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#0F1014] border border-[#272932] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#1E2028] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Scale className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Weight History · {weightHistoryClient.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setWeightHistoryClient(null)}
                className="p-2 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[70vh] overflow-y-auto space-y-2 text-xs">
              {weightHistoryRows.length === 0 ? (
                <p className="text-[#8D95A3]">No daily weight entries yet.</p>
              ) : (
                weightHistoryRows.map((row) => (
                  <div
                    key={row.entryId}
                    className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-3 flex justify-between items-center"
                  >
                    <div>
                      <div className="font-mono text-[#F4F5F7]">
                        {row.dateKey} · {row.slot === 'check_in' ? 'Check-In' : 'Check-Out'}
                      </div>
                      {row.editedByAdmin && (
                        <div className="text-[10px] text-[#E6C667]">
                          Edited by Admin: {row.correctionReason}
                        </div>
                      )}
                    </div>
                    <div className="font-mono font-bold text-sm text-[#86EFAC]">
                      {row.effectiveWeightKg} kg
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Authorized Medical History Modal */}
      {medicalModalClient && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#0F1014] border border-[#272932] rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#1E2028] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Medical History (Audited View) · {medicalModalClient.fullName}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMedicalModalClient(null)}
                className="p-2 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[75vh] overflow-y-auto space-y-3 text-xs">
              <div className="bg-[#15130C] border border-[#D4AF37]/30 rounded-xl px-3.5 py-2 text-[#E6C667]">
                <Shield className="w-3.5 h-3.5 inline mr-1" />
                This access has been logged for member safety and privacy compliance.
              </div>
              {medicalModalRecord ? (
                <div className="space-y-2">
                  {MEDICAL_QUESTIONS.map((q) => {
                    const ans = medicalModalRecord.questionnaireAnswers?.[q.index] || 'Not recorded';
                    const det = medicalModalRecord.questionnaireDetails?.[q.index];
                    return (
                      <div key={q.id} className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-3">
                        <div className="font-medium text-[#F4F5F7]">{q.question}</div>
                        <div className="mt-1 font-semibold uppercase text-[#E6C667]">
                          Answer: {String(ans).replace('_', ' ')}
                        </div>
                        {det && <div className="text-[#C0C5CE] mt-0.5">Details: {det}</div>}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-[#8D95A3] flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#FCA5A5]" />
                  <span>No medical questionnaire saved for this member yet.</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Reminder Modal */}
      {reminderClient && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSendReminder}
            className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
                <Bell className="w-4 h-4 text-[#D4AF37]" />
                <span>Send Reminder to {reminderClient.fullName}</span>
              </h3>
              <button
                type="button"
                onClick={() => setReminderClient(null)}
                className="p-2 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={3}
              required
              value={reminderText}
              onChange={(e) => setReminderText(e.target.value)}
              className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              Send Notification
            </button>
          </form>
        </div>
      )}

      {/* Record Group Workout Session Modal */}
      {activeBatchForSession && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleLogGroupSession}
            className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Log Session · {activeBatchForSession.title}
              </h3>
              <button
                type="button"
                onClick={() => setActiveBatchForSession(null)}
                className="p-2 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="max-h-40 overflow-y-auto space-y-1 bg-[#070709] border border-[#22242D] rounded-xl p-2 text-xs">
              {activeBatchForSession.participantIds.map((id, idx) => {
                const name = activeBatchForSession.participantNames[idx] || id;
                const present = sessionPresentIds.includes(id);
                return (
                  <label key={id} className="flex items-center gap-2 py-1 px-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={present}
                      onChange={(e) => {
                        if (e.target.checked) setSessionPresentIds((p) => [...p, id]);
                        else setSessionPresentIds((p) => p.filter((x) => x !== id));
                      }}
                      className="accent-[#D4AF37]"
                    />
                    <span className="text-[#F4F5F7]">{name}</span>
                  </label>
                );
              })}
            </div>
            <textarea
              rows={2}
              required
              value={sessionSummary}
              onChange={(e) => setSessionSummary(e.target.value)}
              placeholder="Workout summary..."
              className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
            />
            <button
              type="submit"
              className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Save Group Session ({sessionPresentIds.length} present)</span>
            </button>
          </form>
        </div>
      )}

      {checkoutOpen && (
        <PaymentCheckoutModal
          currentUserId={userProfile.uid}
          currentUserRole="staff"
          clients={receptionClients}
          plans={receptionPlans}
          settings={settings}
          onClose={() => setCheckoutOpen(false)}
          onCompleted={loadData}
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

      {menuAction && (
        <AccountMenuModals
          activeAction={menuAction}
          userProfile={userProfile}
          onClose={() => setMenuAction(null)}
          onSaved={loadData}
        />
      )}

      {installModalOpen && (
        <PWAInstallModal open={installModalOpen} onClose={() => setInstallModalOpen(false)} />
      )}
    </AppShell>
  );
}
