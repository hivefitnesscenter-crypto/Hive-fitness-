import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Clock,
  CreditCard,
  FileCheck2,
  IdCard,
  PhoneCall,
  Plus,
  QrCode,
  Search,
  Shield,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  checkOutStaffAttendance,
  createStaffAttendance,
  fetchAgreementAcceptances,
  fetchAppSettings,
  fetchAttendanceRecords,
  fetchClients,
  fetchFollowUps,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchPhysicalIdCards,
  fetchStaffAttendance,
  fetchTrainersList,
  issuePhysicalIdCard,
  makeId,
  nowTimeIST,
  saveFollowUp,
  todayDateKey,
  updateMembershipStatus,
  updatePaymentRecord,
} from '../../lib/hiveService';
import {
  type AgreementAcceptanceRecord,
  type AppSettings,
  type AttendanceRecord,
  type ClientMembership,
  type ClientProfile,
  type FollowUpRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type PhysicalIdCard,
  type StaffAttendanceRecord,
  type StaffPermission,
  type TrainerProfile,
  type UserProfile,
} from '../../types/hive';
import { AppShell, type NavTab } from '../AppShell';
import { AgreementViewerModal } from '../modules/AgreementViewerModal';
import { ClientRegistrationModal } from '../modules/ClientRegistrationModal';
import { MemberActivationWizard } from '../modules/MemberActivationWizard';
import { PaymentCheckoutModal } from '../modules/PaymentCheckoutModal';
import { PhysicalIdCardModal } from '../modules/PhysicalIdCardModal';
import { ReceptionCheckInPanel } from '../modules/ReceptionCheckInPanel';
import { ReceiptModal } from '../modules/ReceiptModal';

interface StaffDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
}

const STAFF_TABS: NavTab[] = [
  { id: 'desk', label: 'Reception Desk', icon: Activity },
  { id: 'checkin', label: '4-Way Check-In', icon: QrCode },
  { id: 'clients', label: 'Members', icon: Users },
  { id: 'idcards', label: 'ID Cards', icon: IdCard },
  { id: 'memberships', label: 'Memberships', icon: Shield },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'followups', label: 'Follow-Ups', icon: PhoneCall },
];

export function StaffDashboard({
  userProfile,
  notifications,
  onMarkNotificationRead,
  onSignOut,
}: StaffDashboardProps) {
  const [activeTab, setActiveTab] = useState('desk');
  const [settings, setSettings] = useState<AppSettings>({
    settingId: 'global',
    gymName: 'HIGH FITNESS',
    hiveAppDiscountPercent: 10,
    currencyCode: 'INR',
    expiryReminderDays: 7,
    otpExpiryMinutes: 5,
    otpMaxAttempts: 3,
    activeAgreementVersion: 'HF-MA-V1.0',
    allowClientSelfRegistration: true,
    updatedBy: 'system',
  });
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [trainers, setTrainers] = useState<TrainerProfile[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [memberships, setMemberships] = useState<ClientMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [idCards, setIdCards] = useState<PhysicalIdCard[]>([]);
  const [acceptances, setAcceptances] = useState<AgreementAcceptanceRecord[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpRecord[]>([]);
  const [staffShifts, setStaffShifts] = useState<StaffAttendanceRecord[]>([]);

  const [memberSearch, setMemberSearch] = useState('');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardClient, setWizardClient] = useState<ClientProfile | null>(null);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientProfile | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [viewingCard, setViewingCard] = useState<{ card: PhysicalIdCard; client: ClientProfile } | null>(null);
  const [viewingAcceptance, setViewingAcceptance] = useState<AgreementAcceptanceRecord | null>(null);

  const [leaveReason, setLeaveReason] = useState('');
  const [fuName, setFuName] = useState('');
  const [fuPhone, setFuPhone] = useState('');
  const [fuCategory, setFuCategory] = useState<FollowUpRecord['category']>('new_enquiry');
  const [fuDate, setFuDate] = useState(todayDateKey());
  const [fuNotes, setFuNotes] = useState('');

  const hasPerm = useCallback(
    (p: StaffPermission) => userProfile.permissions.includes(p),
    [userProfile.permissions],
  );

  const loadData = useCallback(async () => {
    const sData = await fetchAppSettings();
    setSettings(sData);

    const tasks: Promise<unknown>[] = [
      fetchTrainersList().then(setTrainers),
      fetchMembershipPlans(false).then(setPlans),
      fetchStaffAttendance('staff', userProfile.uid).then(setStaffShifts),
      fetchAgreementAcceptances('staff', userProfile.uid).then(setAcceptances).catch(() => {}),
      fetchPhysicalIdCards('staff', userProfile.uid).then(setIdCards).catch(() => {}),
    ];
    if (hasPerm('clients') || hasPerm('attendance')) {
      tasks.push(
        fetchClients({ role: 'staff', uid: userProfile.uid, email: userProfile.email }).then(setClients),
      );
    }
    if (hasPerm('memberships')) {
      tasks.push(fetchMemberships('staff', userProfile.uid).then(setMemberships));
    }
    if (hasPerm('payments')) {
      tasks.push(fetchPayments('staff', userProfile.uid).then(setPayments));
    }
    if (hasPerm('attendance')) {
      tasks.push(fetchAttendanceRecords('staff', userProfile.uid).then(setAttendance));
    }
    if (hasPerm('follow_ups')) {
      tasks.push(fetchFollowUps().then(setFollowUps));
    }
    await Promise.all(tasks);
  }, [hasPerm, userProfile.email, userProfile.uid]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const today = todayDateKey();
  const activeShift = staffShifts.find((s) => s.dateKey === today && s.status === 'present');

  const filteredClients = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.mobile.toLowerCase().includes(q) ||
        (c.memberCode || '').toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q),
    );
  }, [clients, memberSearch]);

  async function handleStaffCheckIn() {
    await createStaffAttendance({
      recordId: makeId('satt'),
      staffId: userProfile.uid,
      userId: userProfile.uid,
      staffName: userProfile.displayName,
      dateKey: today,
      recordType: 'shift',
      checkInTime: nowTimeIST(),
      hoursWorked: 0,
      status: 'present',
    });
    await loadData();
  }

  async function handleStaffCheckOut() {
    if (!activeShift) return;
    await checkOutStaffAttendance(activeShift.recordId, nowTimeIST(), 8);
    await loadData();
  }

  async function handleRequestLeave(e: React.FormEvent) {
    e.preventDefault();
    await createStaffAttendance({
      recordId: makeId('satt'),
      staffId: userProfile.uid,
      userId: userProfile.uid,
      staffName: userProfile.displayName,
      dateKey: today,
      recordType: 'leave',
      hoursWorked: 0,
      leaveReason,
      status: 'on_leave',
    });
    setLeaveReason('');
    await loadData();
  }

  function PermissionGate({ perm, children }: { perm: StaffPermission; children: React.ReactNode }) {
    if (!hasPerm(perm)) {
      return (
        <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-8 text-center text-sm text-[#8D95A3]">
          Your account does not currently have the <strong className="text-[#E6C667]">{perm}</strong> permission. Ask the Admin to enable it.
        </div>
      );
    }
    return <>{children}</>;
  }

  return (
    <AppShell
      userProfile={userProfile}
      tabs={STAFF_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onMarkNotificationRead={onMarkNotificationRead}
      onSignOut={onSignOut}
      logoUrl={settings.logoUrl}
      gymName={settings.gymName}
    >
      {/* RECEPTION DESK TAB */}
      {activeTab === 'desk' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-bold text-[#F4F5F7]">
                HIGH FITNESS Reception Desk
              </h1>
              <p className="text-xs text-[#8D95A3]">
                Instant member lookup, onboarding activation wizard, 4-way entry check-in &amp; billing
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {hasPerm('clients') && (
                <button
                  type="button"
                  onClick={() => {
                    setWizardClient(null);
                    setWizardStep(1);
                    setWizardOpen(true);
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>New Member Activation Wizard</span>
                </button>
              )}
              {hasPerm('attendance') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('checkin')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] text-xs font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Open Check-In Terminal</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Registered Members</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#F4F5F7] mt-1">
                {clients.length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Today&apos;s Entry Logs</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#E6C667] mt-1">
                {attendance.filter((a) => a.dateKey === today).length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Pending Payments</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#FCA5A5] mt-1">
                {payments.filter((p) => p.status === 'pending').length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Active ID Cards</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#86EFAC] mt-1">
                {idCards.filter((c) => c.status === 'active').length}
              </div>
            </div>
          </div>

          {/* Staff Attendance & Leave */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#D4AF37]" />
                  <span>Staff Shift Attendance (IST)</span>
                </h3>
                {!activeShift ? (
                  <button
                    type="button"
                    onClick={handleStaffCheckIn}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
                  >
                    Check In Shift
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleStaffCheckOut}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/50 text-[#E6C667] text-xs font-semibold cursor-pointer"
                  >
                    Check Out ({activeShift.checkInTime})
                  </button>
                )}
              </div>

              <div className="divide-y divide-[#1E2028] text-xs">
                {staffShifts.slice(0, 6).map((s) => (
                  <div key={s.recordId} className="py-2.5 flex justify-between">
                    <span className="font-mono tabular-nums text-[#C0C5CE]">
                      {s.dateKey} · {s.recordType === 'leave' ? `Leave: ${s.leaveReason}` : `${s.checkInTime || ''} - ${s.checkOutTime || 'Active'}`}
                    </span>
                    <span className="uppercase font-semibold text-[#E6C667]">{s.status}</span>
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleRequestLeave}
              className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Log Staff Leave Record
              </h3>
              <input
                type="text"
                required
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Reason for leave..."
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#F4F5F7] cursor-pointer"
              >
                Submit Leave Record
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 4-WAY CHECK-IN TAB */}
      {activeTab === 'checkin' && (
        <PermissionGate perm="attendance">
          <div className="space-y-6">
            <ReceptionCheckInPanel
              clients={clients}
              idCards={idCards}
              staffUid={userProfile.uid}
              staffName={userProfile.displayName}
              staffRole="staff"
              canManualOverride={hasPerm('manual_override') || hasPerm('attendance')}
              onCheckInCompleted={loadData}
            />

            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <div className="px-5 py-4 border-b border-[#1E2028] font-display text-sm font-semibold text-[#F4F5F7]">
                Recent Reception Attendance Logs
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">In / Out (IST)</th>
                    <th className="py-3 px-4">Outcome</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {attendance.slice(0, 25).map((a) => (
                    <tr key={a.attendanceId}>
                      <td className="py-3 px-4 font-medium text-[#F4F5F7]">
                        {a.clientName}{' '}
                        {a.memberCode && (
                          <span className="font-mono text-[#E6C667]">({a.memberCode})</span>
                        )}
                      </td>
                      <td className="py-3 px-4 uppercase text-[#C0C5CE]">
                        {(a.checkInMethod || 'qr').replace('_', ' ')}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#C0C5CE]">{a.dateKey}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#86EFAC]">
                        {a.checkInTime} {a.checkOutTime ? `→ ${a.checkOutTime}` : ''}
                      </td>
                      <td className="py-3 px-4 uppercase font-semibold text-[#E6C667]">
                        {a.resultStatus || a.status.replace('_', ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </PermissionGate>
      )}

      {/* MEMBERS TAB */}
      {activeTab === 'clients' && (
        <PermissionGate perm="clients">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search member name, mobile, Member ID..."
                  className="w-full min-h-[44px] bg-[#0F1014] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7]"
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setWizardClient(null);
                  setWizardStep(1);
                  setWizardOpen(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Onboard New Member</span>
              </button>
            </div>

            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-3 px-4">Member ID &amp; Name</th>
                    <th className="py-3 px-4">Mobile</th>
                    <th className="py-3 px-4">Plan &amp; Expiry</th>
                    <th className="py-3 px-4">Agreement &amp; Entry</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {filteredClients.map((c) => {
                    const acc = acceptances.find((a) => a.clientId === c.clientId);
                    const card = idCards.find((id) => id.clientId === c.clientId && id.status === 'active');
                    return (
                      <tr key={c.clientId}>
                        <td className="py-3 px-4">
                          <div className="font-medium text-[#F4F5F7]">{c.fullName}</div>
                          <div className="font-mono text-[#E6C667]">{c.memberCode || 'Not Assigned'}</div>
                        </td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#C0C5CE]">{c.mobile}</td>
                        <td className="py-3 px-4">
                          <div className="text-[#F4F5F7]">{c.currentPlanName || 'No Plan'}</div>
                          <div className="font-mono text-[#8D95A3]">
                            {c.membershipExpiryDate ? `Exp: ${c.membershipExpiryDate}` : c.membershipStatus}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className={c.agreementAccepted ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'}>
                            {c.agreementAccepted ? `Accepted (${c.acceptedAgreementVersion || 'V1.0'})` : 'Pending Agreement'}
                          </div>
                          <div className="text-[#8D95A3]">
                            Access: {c.entryAccessActive ? 'ACTIVE' : 'LOCKED'}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {!c.agreementAccepted && (
                            <button
                              type="button"
                              onClick={() => {
                                setWizardClient(c);
                                setWizardStep(c.paymentStatus === 'completed' ? 4 : 2);
                                setWizardOpen(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
                            >
                              Activate
                            </button>
                          )}
                          {acc && (
                            <button
                              type="button"
                              onClick={() => setViewingAcceptance(acc)}
                              className="px-2.5 py-1.5 rounded-lg bg-[#171921] text-[#E6C667] cursor-pointer"
                            >
                              Agreement
                            </button>
                          )}
                          {card && (
                            <button
                              type="button"
                              onClick={() => setViewingCard({ card, client: c })}
                              className="px-2.5 py-1.5 rounded-lg bg-[#171921] text-[#86EFAC] cursor-pointer"
                            >
                              ID Card
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setEditingClient(c);
                              setClientModalOpen(true);
                            }}
                            className="px-2.5 py-1.5 rounded-lg bg-[#171921] text-[#F4F5F7] cursor-pointer"
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </PermissionGate>
      )}

      {/* PHYSICAL ID CARDS TAB */}
      {activeTab === 'idcards' && (
        <div className="space-y-4">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Physical ID Card Management
              </h3>
              <p className="text-xs text-[#8D95A3]">
                Cards can only be issued after Digital Membership Agreement acceptance. Lost/replaced cards rotate QR tokens automatically.
              </p>
            </div>
          </div>

          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
            {idCards.map((card) => {
              const member = clients.find((c) => c.clientId === card.clientId);
              return (
                <div
                  key={card.cardId}
                  className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4 space-y-3 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-sm text-[#F4F5F7]">{card.memberName}</div>
                      <div className="font-mono text-[#E6C667]">{card.memberCode}</div>
                    </div>
                    <span
                      className={`uppercase font-semibold ${
                        card.status === 'active' ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                      }`}
                    >
                      {card.status}
                    </span>
                  </div>
                  <div className="text-[#8D95A3]">
                    Card #: <span className="font-mono text-[#C0C5CE]">{card.cardNumber}</span> · Exp:{' '}
                    <span className="font-mono">{card.expiryDate}</span>
                  </div>
                  {member && (
                    <button
                      type="button"
                      onClick={() => setViewingCard({ card, client: member })}
                      className="w-full min-h-[40px] rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] font-semibold cursor-pointer"
                    >
                      View / Print / Manage Card
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Members eligible for a card without one */}
          {(hasPerm('id_cards') || hasPerm('clients')) && (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
              <h4 className="font-display text-sm font-semibold text-[#F4F5F7]">
                Eligible Members Awaiting Physical ID Card
              </h4>
              <div className="divide-y divide-[#1E2028] text-xs">
                {clients
                  .filter(
                    (c) =>
                      c.agreementAccepted &&
                      !idCards.some((card) => card.clientId === c.clientId && card.status === 'active'),
                  )
                  .map((c) => (
                    <div key={c.clientId} className="py-2.5 flex items-center justify-between">
                      <span>
                        {c.fullName} ({c.memberCode})
                      </span>
                      <button
                        type="button"
                        onClick={async () => {
                          const newCard = await issuePhysicalIdCard({
                            client: c,
                            actorUid: userProfile.uid,
                            actorRole: 'staff',
                          });
                          await loadData();
                          setViewingCard({ card: newCard, client: c });
                        }}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
                      >
                        Issue Physical ID Card
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MEMBERSHIPS TAB */}
      {activeTab === 'memberships' && (
        <PermissionGate perm="memberships">
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Create Renewal / Membership Bill
              </button>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Validity</th>
                    <th className="py-3 px-4">Balance</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {memberships.map((m) => (
                    <tr key={m.membershipId}>
                      <td className="py-3 px-4 font-medium text-[#F4F5F7]">{m.clientName}</td>
                      <td className="py-3 px-4 text-[#C0C5CE]">{m.planName}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#8D95A3]">
                        {m.startDate} → {m.endDate}
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#FCA5A5]">
                        {settings.currencyCode} {m.balanceDue}
                      </td>
                      <td className="py-3 px-4 uppercase font-semibold text-[#E6C667]">{m.status}</td>
                      <td className="py-3 px-4 text-right space-x-2">
                        {m.status === 'active' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateMembershipStatus(
                                m.membershipId,
                                m.clientId,
                                'frozen',
                                'Reception freeze',
                                true,
                                userProfile.uid,
                                'staff',
                                m.clientName,
                              );
                              await loadData();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-[#171921] text-[#C0C5CE] cursor-pointer"
                          >
                            Freeze
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </PermissionGate>
      )}

      {/* PAYMENTS TAB */}
      {activeTab === 'payments' && (
        <PermissionGate perm="payments">
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setCheckoutOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Record Cash / UPI / Online Payment
              </button>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-3 px-4">Receipt</th>
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Method</th>
                    <th className="py-3 px-4">Paid / Balance</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {payments.map((p) => {
                    const member = clients.find((c) => c.clientId === p.clientId);
                    return (
                      <tr key={p.paymentId}>
                        <td className="py-3 px-4 font-mono text-[#E6C667]">{p.receiptNumber}</td>
                        <td className="py-3 px-4 text-[#F4F5F7]">{p.clientName}</td>
                        <td className="py-3 px-4 uppercase text-[#C0C5CE]">{p.paymentMethod}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-[#F4F5F7]">
                          {settings.currencyCode} {p.paidAmount} / Bal {p.balanceAfter}
                        </td>
                        <td className="py-3 px-4 uppercase font-semibold text-[#86EFAC]">
                          {p.status}
                        </td>
                        <td className="py-3 px-4 text-right space-x-2">
                          {p.status === 'pending' && p.balanceAfter > 0 && (
                            <button
                              type="button"
                              onClick={async () => {
                                await updatePaymentRecord({
                                  payment: p,
                                  additionalPaid: p.balanceAfter,
                                  transactionRef: `DESK-${Date.now().toString().slice(-5)}`,
                                  notes: 'Settled in full at reception',
                                  actorUid: userProfile.uid,
                                  actorRole: 'staff',
                                  clientAgreementAccepted: Boolean(member?.agreementAccepted),
                                });
                                await loadData();
                              }}
                              className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setReceiptPayment(p)}
                            className="px-3 py-1 rounded-lg bg-[#171921] text-[#F4F5F7] cursor-pointer"
                          >
                            Receipt
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </PermissionGate>
      )}

      {/* FOLLOW-UPS TAB */}
      {activeTab === 'followups' && (
        <PermissionGate perm="follow_ups">
          <div className="grid lg:grid-cols-12 gap-6">
            <form
              onSubmit={async (e) => {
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
                await loadData();
              }}
              className="lg:col-span-4 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
            >
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">Add Follow-Up</h3>
              <input
                type="text"
                required
                value={fuName}
                onChange={(e) => setFuName(e.target.value)}
                placeholder="Customer Name"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <input
                type="tel"
                required
                value={fuPhone}
                onChange={(e) => setFuPhone(e.target.value)}
                placeholder="Phone"
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
              <select
                value={fuCategory}
                onChange={(e) => setFuCategory(e.target.value as FollowUpRecord['category'])}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                <option value="new_enquiry">New Enquiry</option>
                <option value="trial">Trial Customer</option>
                <option value="renewal_reminder">Renewal Reminder</option>
                <option value="payment_reminder">Payment Reminder</option>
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
                placeholder="Notes"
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
                Active Follow-Ups ({followUps.length})
              </h3>
              <div className="divide-y divide-[#1E2028] text-xs">
                {followUps.map((f) => (
                  <div key={f.followUpId} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[#F4F5F7]">
                        {f.leadName} · {f.phone}
                      </div>
                      <div className="text-[#8D95A3]">
                        {f.category.replace('_', ' ')} · {f.followUpDate}
                      </div>
                    </div>
                    <select
                      value={f.status}
                      onChange={async (e) => {
                        await saveFollowUp(
                          { ...f, status: e.target.value as FollowUpRecord['status'] },
                          false,
                        );
                        await loadData();
                      }}
                      className="min-h-[36px] bg-[#171921] border border-[#272932] rounded-lg px-2 py-1 text-xs text-[#E6C667]"
                    >
                      <option value="open">Open</option>
                      <option value="contacted">Contacted</option>
                      <option value="converted">Converted</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </PermissionGate>
      )}

      {wizardOpen && (
        <MemberActivationWizard
          currentUserId={userProfile.uid}
          currentUserRole="staff"
          plans={plans}
          trainers={trainers}
          settings={settings}
          existingClient={wizardClient}
          existingPlanName={wizardClient?.currentPlanName}
          existingStartDate={wizardClient?.membershipStartDate}
          existingExpiryDate={wizardClient?.membershipExpiryDate}
          existingPaymentCompleted={wizardClient?.paymentStatus === 'completed'}
          startAtStep={wizardStep}
          onClose={() => setWizardOpen(false)}
          onCompleted={loadData}
          onOpenIdCard={(card, client) => setViewingCard({ card, client })}
        />
      )}

      {clientModalOpen && (
        <ClientRegistrationModal
          currentUserId={userProfile.uid}
          currentUserRole="staff"
          existingClient={editingClient}
          trainers={trainers}
          onClose={() => setClientModalOpen(false)}
          onSaved={loadData}
        />
      )}

      {checkoutOpen && (
        <PaymentCheckoutModal
          currentUserId={userProfile.uid}
          currentUserRole="staff"
          clients={clients}
          plans={plans}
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

      {viewingCard && (
        <PhysicalIdCardModal
          card={viewingCard.card}
          client={viewingCard.client}
          gymName={settings.gymName}
          logoUrl={settings.logoUrl}
          actorUid={userProfile.uid}
          actorRole="staff"
          canManageCards={hasPerm('id_cards') || hasPerm('clients')}
          onClose={() => setViewingCard(null)}
          onUpdated={loadData}
        />
      )}

      {viewingAcceptance && (
        <AgreementViewerModal
          record={viewingAcceptance}
          onClose={() => setViewingAcceptance(null)}
        />
      )}
    </AppShell>
  );
}
