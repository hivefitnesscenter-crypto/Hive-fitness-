import { useCallback, useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Line,
  LineChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  CreditCard,
  Dumbbell,
  QrCode,
  TrendingUp,
  User,
} from 'lucide-react';
import { apiSignQr } from '../../lib/api';
import {
  calculateBmi,
  fetchAppSettings,
  fetchAttendanceRecords,
  fetchClients,
  fetchFitnessProgress,
  fetchMedicalRecord,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchWorkoutPlans,
  fetchWorkoutVideos,
  makeId,
  saveFitnessProgress,
  todayDateKey,
  uploadMediaFile,
} from '../../lib/hiveService';
import {
  type AppSettings,
  type AttendanceRecord,
  type ClientMembership,
  type ClientProfile,
  type FitnessProgress,
  type MedicalRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type UserProfile,
  type WorkoutPlan,
  type WorkoutVideo,
} from '../../types/hive';
import { AppShell, type NavTab } from '../AppShell';
import { ClientRegistrationModal } from '../modules/ClientRegistrationModal';
import { PaymentCheckoutModal } from '../modules/PaymentCheckoutModal';
import { ReceiptModal } from '../modules/ReceiptModal';
import { WORKOUT_STRENGTH_URL } from '../SplashScreen';

interface ClientDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
}

const CLIENT_TABS: NavTab[] = [
  { id: 'home', label: 'QR & Pass', icon: QrCode },
  { id: 'workouts', label: 'Workouts', icon: Dumbbell },
  { id: 'progress', label: 'Progress', icon: TrendingUp },
  { id: 'activity', label: 'Billing & Logs', icon: CreditCard },
  { id: 'profile', label: 'Profile', icon: User },
];

export function ClientDashboard({
  userProfile,
  notifications,
  onMarkNotificationRead,
  onSignOut,
}: ClientDashboardProps) {
  const [activeTab, setActiveTab] = useState('home');
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>({
    settingId: 'global',
    gymName: 'HIVE FITNESS',
    hiveAppDiscountPercent: 10,
    currencyCode: 'INR',
    expiryReminderDays: 7,
    allowClientSelfRegistration: true,
    updatedBy: 'system',
  });
  const [clientProfile, setClientProfile] = useState<ClientProfile | null>(null);
  const [medicalRecord, setMedicalRecord] = useState<MedicalRecord | null>(null);
  const [signedQrValue, setSignedQrValue] = useState('');
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [memberships, setMemberships] = useState<ClientMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutPlan[]>([]);
  const [videos, setVideos] = useState<WorkoutVideo[]>([]);
  const [progressLogs, setProgressLogs] = useState<FitnessProgress[]>([]);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [renewOpen, setRenewOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);

  // Progress logger form
  const [weightInput, setWeightInput] = useState('');
  const [chestInput, setChestInput] = useState('');
  const [waistInput, setWaistInput] = useState('');
  const [hipsInput, setHipsInput] = useState('');
  const [armInput, setArmInput] = useState('');
  const [thighInput, setThighInput] = useState('');
  const [workoutDone, setWorkoutDone] = useState(true);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [notesInput, setNotesInput] = useState('');
  const [savingProg, setSavingProg] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sData, cList, pList, mList, payList, attList, wpList, vidList, progList] =
        await Promise.all([
          fetchAppSettings(),
          fetchClients({ role: 'client', uid: userProfile.uid, email: userProfile.email }),
          fetchMembershipPlans(false),
          fetchMemberships('client', userProfile.uid),
          fetchPayments('client', userProfile.uid),
          fetchAttendanceRecords('client', userProfile.uid),
          fetchWorkoutPlans({ role: 'client', uid: userProfile.uid, email: userProfile.email }),
          fetchWorkoutVideos('client', userProfile.uid),
          fetchFitnessProgress({ role: 'client', uid: userProfile.uid, email: userProfile.email }),
        ]);

      setSettings(sData);
      const profile = cList[0] || null;
      setClientProfile(profile);
      setPlans(pList);
      setMemberships(mList);
      setPayments(payList);
      setAttendance(attList);
      setWorkouts(wpList);
      setVideos(vidList);
      setProgressLogs(progList.sort((a, b) => a.dateKey.localeCompare(b.dateKey)));

      if (profile) {
        setWeightInput(String(profile.weightKg));
        const med = await fetchMedicalRecord(profile.clientId).catch(() => null);
        setMedicalRecord(med);
        apiSignQr(profile.clientId, profile.qrCodeToken)
          .then((res) => setSignedQrValue(res.signedPayload))
          .catch(() =>
            setSignedQrValue(`HIVE-TOKEN:${profile.clientId}:${profile.qrCodeToken}`),
          );
      }
    } finally {
      setLoading(false);
    }
  }, [userProfile.email, userProfile.uid]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeMembership = memberships.find((m) => m.status === 'active') || memberships[0];
  const latestProgress = progressLogs[progressLogs.length - 1];
  const currentWeight = latestProgress?.weightKg || clientProfile?.weightKg || 0;
  const currentBmi = clientProfile ? calculateBmi(currentWeight, clientProfile.heightCm) : 0;

  async function handleSaveProgress(e: React.FormEvent) {
    e.preventDefault();
    if (!clientProfile) return;
    setSavingProg(true);
    try {
      let photoUrl = '';
      if (photoFile) {
        photoUrl = await uploadMediaFile(`progress_photos/${clientProfile.clientId}`, photoFile);
      }
      const w = Number(weightInput) || clientProfile.weightKg;
      const bmi = calculateBmi(w, clientProfile.heightCm);

      await saveFitnessProgress({
        progressId: makeId('prg'),
        clientId: clientProfile.clientId,
        userId: userProfile.uid,
        assignedTrainerEmail: clientProfile.assignedTrainerEmail || '',
        dateKey: todayDateKey(),
        weightKg: w,
        heightCm: clientProfile.heightCm,
        bmi,
        chestCm: Number(chestInput) || undefined,
        waistCm: Number(waistInput) || undefined,
        hipsCm: Number(hipsInput) || undefined,
        armCm: Number(armInput) || undefined,
        thighCm: Number(thighInput) || undefined,
        workoutCompleted: workoutDone,
        photoUrl,
        notes: notesInput,
        loggedBy: userProfile.uid,
      });
      setPhotoFile(null);
      setNotesInput('');
      await loadData();
    } finally {
      setSavingProg(false);
    }
  }

  return (
    <AppShell
      userProfile={userProfile}
      tabs={CLIENT_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onMarkNotificationRead={onMarkNotificationRead}
      onSignOut={onSignOut}
    >
      {/* Onboarding Prompt if Client Profile not yet created */}
      {!loading && !clientProfile ? (
        <div className="bg-[#0F1014] border border-[#D4AF37]/30 rounded-2xl p-8 max-w-xl mx-auto text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#F4F5F7]">
            Complete Your HIVE FITNESS Profile
          </h1>
          <p className="text-sm text-[#C0C5CE]">
            Set up your personal details, emergency contact, fitness goals, and health screening to unlock your digital QR attendance card and membership plans.
          </p>
          <button
            type="button"
            onClick={() => setProfileModalOpen(true)}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm cursor-pointer"
          >
            Complete Registration
          </button>
        </div>
      ) : (
        <>
          {/* HOME: QR ATTENDANCE CARD & MEMBERSHIP SUMMARY */}
          {activeTab === 'home' && clientProfile && (
            <div className="grid lg:grid-cols-12 gap-6">
              {/* Signed Digital QR Pass */}
              <div className="lg:col-span-5 bg-[#0F1014] border border-[#D4AF37]/30 rounded-2xl p-6 flex flex-col items-center text-center space-y-4">
                <div>
                  <div className="text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">
                    Member Check-In Pass
                  </div>
                  <h2 className="font-display text-xl font-bold text-[#F4F5F7] mt-1">
                    {clientProfile.fullName}
                  </h2>
                  <p className="text-xs text-[#8D95A3]">
                    Present this QR code at the front desk scanner
                  </p>
                </div>

                <div className="p-4 bg-white rounded-2xl shadow-lg">
                  <QRCodeSVG
                    value={signedQrValue || `HIVE-TOKEN:${clientProfile.clientId}:${clientProfile.qrCodeToken}`}
                    size={196}
                    level="M"
                  />
                </div>

                <div className="text-xs font-mono text-[#A0A7B4]">
                  Status: {(activeMembership?.status || clientProfile.membershipStatus).toUpperCase()}
                </div>
              </div>

              {/* Membership & Quick Stats */}
              <div className="lg:col-span-7 space-y-5">
                <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-xs text-[#8D95A3]">Current Membership</div>
                      <h3 className="font-display text-lg font-bold text-[#F4F5F7]">
                        {activeMembership ? activeMembership.planName : 'No Active Plan'}
                      </h3>
                      {activeMembership && (
                        <p className="text-xs font-mono tabular-nums text-[#C0C5CE] mt-0.5">
                          Valid {activeMembership.startDate} to {activeMembership.endDate}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setRenewOpen(true)}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
                    >
                      {activeMembership ? 'Renew Plan (10% App Off)' : 'Buy Membership (10% Off)'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                  <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
                    <div className="text-xs text-[#8D95A3]">Current Weight</div>
                    <div className="font-mono tabular-nums text-xl font-bold text-[#F4F5F7] mt-1">
                      {currentWeight} kg
                    </div>
                  </div>
                  <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
                    <div className="text-xs text-[#8D95A3]">Body Mass Index</div>
                    <div className="font-mono tabular-nums text-xl font-bold text-[#E6C667] mt-1">
                      {currentBmi}
                    </div>
                  </div>
                  <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4 col-span-2 sm:col-span-1">
                    <div className="text-xs text-[#8D95A3]">Gym Visits</div>
                    <div className="font-mono tabular-nums text-xl font-bold text-[#F4F5F7] mt-1">
                      {attendance.length}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* WORKOUTS & VIDEOS TAB */}
          {activeTab === 'workouts' && (
            <div className="space-y-6">
              <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  My Assigned Workout Plans ({workouts.length})
                </h3>
                {workouts.length === 0 ? (
                  <p className="text-xs text-[#8D95A3]">
                    Your trainer has not assigned a workout program yet.
                  </p>
                ) : (
                  <div className="grid md:grid-cols-2 gap-4">
                    {workouts.map((w) => (
                      <div key={w.planId} className="p-4 rounded-xl bg-[#090A0D] border border-[#1E2028] space-y-2">
                        <div className="flex justify-between">
                          <span className="font-semibold text-sm text-[#F4F5F7]">{w.title}</span>
                          <span className="text-xs text-[#E6C667]">{w.trainerName}</span>
                        </div>
                        <div className="text-xs text-[#8D95A3]">{w.scheduleDays}</div>
                        <pre className="text-xs text-[#C0C5CE] whitespace-pre-wrap font-sans leading-relaxed">
                          {w.exercisesText}
                        </pre>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Training Video Library ({videos.length})
                </h3>
                {videos.length === 0 ? (
                  <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-6 text-xs text-[#8D95A3]">
                    No workout videos uploaded yet.
                  </div>
                ) : (
                  <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {videos.map((v) => (
                      <div
                        key={v.videoId}
                        className="bg-[#0F1014] border border-[#1E2028] rounded-2xl overflow-hidden"
                      >
                        <div className="aspect-video bg-[#070709]">
                          <img
                            src={v.thumbnailUrl || WORKOUT_STRENGTH_URL}
                            alt={v.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-4 space-y-2">
                          <div className="font-semibold text-sm text-[#F4F5F7]">{v.title}</div>
                          <div className="text-xs text-[#8D95A3] capitalize">
                            {v.category} · {v.difficulty} · {v.durationMinutes} min
                          </div>
                          <a
                            href={v.videoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-[38px] items-center px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-xs font-semibold text-[#070709]"
                          >
                            Watch Video
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* FITNESS PROGRESS & TRACKING TAB */}
          {activeTab === 'progress' && clientProfile && (
            <div className="grid lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveProgress}
                className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3"
              >
                <h3 className="font-display text-base font-semibold text-[#F4F5F7] flex items-center gap-2">
                  <Activity className="w-4 h-4 text-[#D4AF37]" />
                  <span>Log Weight, BMI &amp; Measurements</span>
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Weight (kg)</span>
                    <input
                      type="number"
                      required
                      step="0.1"
                      value={weightInput}
                      onChange={(e) => setWeightInput(e.target.value)}
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
                    />
                  </label>
                  <div className="bg-[#070709] border border-[#1E2028] rounded-xl px-3 py-2 flex flex-col justify-center">
                    <span className="text-[11px] text-[#8D95A3]">Live BMI</span>
                    <span className="font-mono tabular-nums text-sm font-bold text-[#E6C667]">
                      {calculateBmi(Number(weightInput) || 0, clientProfile.heightCm)}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="0.5"
                    value={chestInput}
                    onChange={(e) => setChestInput(e.target.value)}
                    placeholder="Chest cm"
                    className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#F4F5F7]"
                  />
                  <input
                    type="number"
                    step="0.5"
                    value={waistInput}
                    onChange={(e) => setWaistInput(e.target.value)}
                    placeholder="Waist cm"
                    className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#F4F5F7]"
                  />
                  <input
                    type="number"
                    step="0.5"
                    value={hipsInput}
                    onChange={(e) => setHipsInput(e.target.value)}
                    placeholder="Hips cm"
                    className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#F4F5F7]"
                  />
                  <input
                    type="number"
                    step="0.5"
                    value={armInput}
                    onChange={(e) => setArmInput(e.target.value)}
                    placeholder="Arm cm"
                    className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#F4F5F7]"
                  />
                  <input
                    type="number"
                    step="0.5"
                    value={thighInput}
                    onChange={(e) => setThighInput(e.target.value)}
                    placeholder="Thigh cm"
                    className="min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-2.5 py-1.5 text-xs font-mono text-[#F4F5F7]"
                  />
                </div>

                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Progress Photo (optional)</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setPhotoFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-[#C0C5CE]"
                  />
                </label>

                <label className="flex items-center gap-2 text-xs text-[#C0C5CE] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={workoutDone}
                    onChange={(e) => setWorkoutDone(e.target.checked)}
                    className="w-4 h-4 accent-[#D4AF37]"
                  />
                  <span>Completed Today&apos;s Workout</span>
                </label>

                <input
                  type="text"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="Notes..."
                  className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />

                <button
                  type="submit"
                  disabled={savingProg}
                  className="w-full min-h-[44px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
                >
                  {savingProg ? 'Saving...' : 'Save Progress Entry'}
                </button>
              </form>

              <div className="lg:col-span-7 space-y-5">
                <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
                  <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                    Weight &amp; BMI Progression
                  </h3>
                  {progressLogs.length === 0 ? (
                    <p className="text-xs text-[#8D95A3] py-8 text-center">
                      Log your first weight entry to visualize your progress trend.
                    </p>
                  ) : (
                    <div className="h-56 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={progressLogs}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1E2028" />
                          <XAxis dataKey="dateKey" stroke="#8D95A3" fontSize={11} />
                          <YAxis stroke="#8D95A3" fontSize={11} />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: '#0F1014',
                              border: '1px solid #272932',
                              borderRadius: '12px',
                              fontSize: '12px',
                            }}
                          />
                          <Line type="monotone" dataKey="weightKg" name="Weight (kg)" stroke="#D4AF37" strokeWidth={2} />
                          <Line type="monotone" dataKey="bmi" name="BMI" stroke="#C0C5CE" strokeWidth={2} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {progressLogs.some((p) => p.photoUrl) && (
                  <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
                    <h4 className="font-display text-sm font-semibold text-[#F4F5F7]">
                      Progress Photos
                    </h4>
                    <div className="grid grid-cols-3 gap-3">
                      {progressLogs
                        .filter((p) => p.photoUrl)
                        .map((p) => (
                          <div key={p.progressId} className="space-y-1">
                            <img
                              src={p.photoUrl}
                              alt={`Progress on ${p.dateKey}`}
                              referrerPolicy="no-referrer"
                              className="w-full aspect-square object-cover rounded-xl border border-[#272932]"
                            />
                            <div className="text-[11px] font-mono text-[#8D95A3]">{p.dateKey}</div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* BILLING & ATTENDANCE HISTORY TAB */}
          {activeTab === 'activity' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Payment History &amp; Receipts
                </h3>
                {payments.length === 0 ? (
                  <p className="text-xs text-[#8D95A3]">No payments recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#1E2028] text-xs">
                    {payments.map((p) => (
                      <div key={p.paymentId} className="py-3 flex items-center justify-between">
                        <div>
                          <div className="font-mono text-[#E6C667]">{p.receiptNumber}</div>
                          <div className="text-[#8D95A3]">
                            {p.dateKey} · {p.paymentMethod.replace('_', ' ')} · Paid {settings.currencyCode} {p.paidAmount}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReceiptPayment(p)}
                          className="px-3 py-1.5 rounded-lg bg-[#171921] border border-[#272932] text-[#F4F5F7] cursor-pointer"
                        >
                          Receipt
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  QR Attendance History
                </h3>
                {attendance.length === 0 ? (
                  <p className="text-xs text-[#8D95A3]">No check-ins recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#1E2028] text-xs">
                    {attendance.map((a) => (
                      <div key={a.attendanceId} className="py-3 flex justify-between">
                        <span className="font-mono tabular-nums text-[#F4F5F7]">{a.dateKey}</span>
                        <span className="font-mono tabular-nums text-[#C0C5CE]">
                          In: {a.checkInTime} {a.checkOutTime ? `· Out: ${a.checkOutTime}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PROFILE TAB */}
          {activeTab === 'profile' && clientProfile && (
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-6 max-w-2xl space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#F4F5F7]">
                    {clientProfile.fullName}
                  </h3>
                  <p className="text-xs text-[#8D95A3]">
                    {clientProfile.email} · {clientProfile.mobile}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(true)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
                >
                  Edit Profile &amp; Medical Info
                </button>
              </div>
              <div className="grid sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-[#1E2028]">
                <div>
                  <span className="text-[#8D95A3]">Fitness Goal:</span>{' '}
                  <span className="text-[#F4F5F7]">{clientProfile.fitnessGoal}</span>
                </div>
                <div>
                  <span className="text-[#8D95A3]">Assigned Trainer:</span>{' '}
                  <span className="text-[#F4F5F7]">
                    {clientProfile.assignedTrainerName || 'Unassigned'}
                  </span>
                </div>
                <div>
                  <span className="text-[#8D95A3]">Emergency Contact:</span>{' '}
                  <span className="text-[#F4F5F7]">
                    {clientProfile.emergencyContactName} ({clientProfile.emergencyContactPhone})
                  </span>
                </div>
                <div>
                  <span className="text-[#8D95A3]">Height / Weight:</span>{' '}
                  <span className="font-mono text-[#F4F5F7]">
                    {clientProfile.heightCm} cm / {clientProfile.weightKg} kg
                  </span>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {profileModalOpen && (
        <ClientRegistrationModal
          currentUserId={userProfile.uid}
          currentUserRole="client"
          existingClient={clientProfile}
          existingMedical={medicalRecord}
          trainers={[]}
          prefillSelf={{
            uid: userProfile.uid,
            email: userProfile.email,
            displayName: userProfile.displayName,
          }}
          onClose={() => setProfileModalOpen(false)}
          onSaved={loadData}
        />
      )}

      {renewOpen && clientProfile && (
        <PaymentCheckoutModal
          currentUserId={userProfile.uid}
          currentUserRole="client"
          clients={[clientProfile]}
          plans={plans}
          settings={settings}
          preselectedClient={clientProfile}
          onClose={() => setRenewOpen(false)}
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
