import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Clock,
  CreditCard,
  PhoneCall,
  Plus,
  QrCode,
  Shield,
  Users,
} from 'lucide-react';
import {
  checkOutStaffAttendance,
  createStaffAttendance,
  fetchAppSettings,
  fetchAttendanceRecords,
  fetchClients,
  fetchFollowUps,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchStaffAttendance,
  fetchTrainersList,
  makeId,
  saveFollowUp,
  todayDateKey,
  updateMembershipStatus,
} from '../../lib/hiveService';
import {
  type AppSettings,
  type AttendanceRecord,
  type ClientMembership,
  type ClientProfile,
  type FollowUpRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type StaffAttendanceRecord,
  type StaffPermission,
  type TrainerProfile,
  type UserProfile,
} from '../../types/hive';
import { AppShell, type NavTab } from '../AppShell';
import { ClientRegistrationModal } from '../modules/ClientRegistrationModal';
import { PaymentCheckoutModal } from '../modules/PaymentCheckoutModal';
import { QrScannerModal } from '../modules/QrScannerModal';
import { ReceiptModal } from '../modules/ReceiptModal';

interface StaffDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
}

const STAFF_TABS: NavTab[] = [
  { id: 'desk', label: 'Desk & Shift', icon: Activity },
  { id: 'clients', label: 'Clients', icon: Users },
  { id: 'attendance', label: 'Attendance', icon: QrCode },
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
    gymName: 'HIVE FITNESS',
    hiveAppDiscountPercent: 10,
    currencyCode: 'INR',
    expiryReminderDays: 7,
    allowClientSelfRegistration: true,
    updatedBy: 'system',
  });
  const [clients, setClients] = useState<ClientProfile[]>([]);
  const [trainers, setTrainers] = useState<TrainerProfile[]>([]);
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [memberships, setMemberships] = useState<ClientMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [followUps, setFollowUps] = useState<FollowUpRecord[]>([]);
  const [staffShifts, setStaffShifts] = useState<StaffAttendanceRecord[]>([]);

  const [clientModalOpen, setClientModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientProfile | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);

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
    ];
    if (hasPerm('clients')) {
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

  async function handleStaffCheckIn() {
    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    await createStaffAttendance({
      recordId: makeId('satt'),
      staffId: userProfile.uid,
      userId: userProfile.uid,
      staffName: userProfile.displayName,
      dateKey: today,
      recordType: 'shift',
      checkInTime: nowStr,
      hoursWorked: 0,
      status: 'present',
    });
    await loadData();
  }

  async function handleStaffCheckOut() {
    if (!activeShift) return;
    const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    await checkOutStaffAttendance(activeShift.recordId, nowStr, 8);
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
          Your account does not currently have the <strong className="text-[#E6C667]">{perm}</strong> permission. Ask the Admin to enable it in Staff Management.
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
    >
      {/* DESK & SHIFT TAB */}
      {activeTab === 'desk' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Registered Clients</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#F4F5F7] mt-1">
                {clients.length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Today&apos;s Check-Ins</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#E6C667] mt-1">
                {attendance.filter((a) => a.dateKey === today).length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Expiring / Expired</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#FCA5A5] mt-1">
                {memberships.filter((m) => m.status === 'expired').length}
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Open Follow-Ups</div>
              <div className="font-mono tabular-nums text-2xl font-bold text-[#F4F5F7] mt-1">
                {followUps.filter((f) => f.status === 'open').length}
              </div>
            </div>
          </div>

          {/* Staff Attendance & Leave */}
          <div className="grid lg:grid-cols-2 gap-6">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                  <Clock className="w-4 h-4 text-[#D4AF37]" />
                  <span>Staff Shift Attendance</span>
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

      {/* CLIENTS TAB */}
      {activeTab === 'clients' && (
        <PermissionGate perm="clients">
          <div className="space-y-4">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setEditingClient(null);
                  setClientModalOpen(true);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Register New Client</span>
              </button>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Mobile</th>
                    <th className="py-3 px-4">Membership</th>
                    <th className="py-3 px-4 text-right">Edit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {clients.map((c) => (
                    <tr key={c.clientId}>
                      <td className="py-3 px-4 font-medium text-[#F4F5F7]">{c.fullName}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#C0C5CE]">{c.mobile}</td>
                      <td className="py-3 px-4 uppercase text-[#E6C667] font-semibold">
                        {c.membershipStatus}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingClient(c);
                            setClientModalOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#171921] text-[#F4F5F7] cursor-pointer"
                        >
                          Edit Profile
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </PermissionGate>
      )}

      {/* ATTENDANCE TAB */}
      {activeTab === 'attendance' && (
        <PermissionGate perm="attendance">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                Client QR Check-In / Out Logs
              </h3>
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>Open QR Scanner</span>
              </button>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Check In</th>
                    <th className="py-3 px-4">Check Out</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {attendance.map((a) => (
                    <tr key={a.attendanceId}>
                      <td className="py-3 px-4 font-medium text-[#F4F5F7]">{a.clientName}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#C0C5CE]">{a.dateKey}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#86EFAC]">{a.checkInTime}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#C0C5CE]">{a.checkOutTime || '—'}</td>
                      <td className="py-3 px-4 uppercase font-semibold text-[#E6C667]">
                        {a.status.replace('_', ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </PermissionGate>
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
                Create Membership &amp; Bill
              </button>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-3 px-4">Member</th>
                    <th className="py-3 px-4">Plan</th>
                    <th className="py-3 px-4">Dates</th>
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
                        {m.startDate} to {m.endDate}
                      </td>
                      <td className="py-3 px-4 uppercase font-semibold text-[#E6C667]">{m.status}</td>
                      <td className="py-3 px-4 text-right space-x-2">
                        {m.status === 'active' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await updateMembershipStatus(m.membershipId, m.clientId, 'frozen', 'Staff freeze');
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
                    <th className="py-3 px-4">Paid</th>
                    <th className="py-3 px-4 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {payments.map((p) => (
                    <tr key={p.paymentId}>
                      <td className="py-3 px-4 font-mono text-[#E6C667]">{p.receiptNumber}</td>
                      <td className="py-3 px-4 text-[#F4F5F7]">{p.clientName}</td>
                      <td className="py-3 px-4 uppercase text-[#C0C5CE]">{p.paymentMethod}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#F4F5F7]">
                        {settings.currencyCode} {p.paidAmount}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(p)}
                          className="px-3 py-1 rounded-lg bg-[#171921] text-[#F4F5F7] cursor-pointer"
                        >
                          View Receipt
                        </button>
                      </td>
                    </tr>
                  ))}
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

      {qrOpen && (
        <QrScannerModal
          verifiedByUid={userProfile.uid}
          clients={clients}
          onClose={() => setQrOpen(false)}
          onRecorded={loadData}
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
          onClose={() => setReceiptPayment(null)}
        />
      )}
    </AppShell>
  );
}
