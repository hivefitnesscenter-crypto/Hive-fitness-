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
  FileCheck2,
  IdCard,
  Lock,
  QrCode,
  ShieldAlert,
  TrendingUp,
  User,
} from 'lucide-react';
import { apiSignQr } from '../../lib/api';
import {
  calculateBmi,
  fetchAgreementAcceptances,
  fetchAppSettings,
  fetchAttendanceRecords,
  fetchClients,
  fetchFitnessProgress,
  fetchMedicalRecord,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchPhysicalIdCards,
  fetchWorkoutPlans,
  fetchWorkoutVideos,
  makeId,
  saveFitnessProgress,
  todayDateKey,
  uploadMediaFile,
} from '../../lib/hiveService';
import {
  type AgreementAcceptanceRecord,
  type AppSettings,
  type AttendanceRecord,
  type ClientMembership,
  type ClientProfile,
  type FitnessProgress,
  type MedicalRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type PhysicalIdCard,
  type UserProfile,
  type WorkoutPlan,
  type WorkoutVideo,
} from '../../types/hive';
import { AppShell, type NavTab } from '../AppShell';
import { AgreementViewerModal } from '../modules/AgreementViewerModal';
import { ClientRegistrationModal } from '../modules/ClientRegistrationModal';
import { MemberActivationWizard } from '../modules/MemberActivationWizard';
import { PhysicalIdCardModal } from '../modules/PhysicalIdCardModal';
import { ReceiptModal } from '../modules/ReceiptModal';
import { WORKOUT_STRENGTH_URL } from '../SplashScreen';

interface ClientDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
}

const CLIENT_TABS: NavTab[] = [
  { id: 'home', label: 'Entry Pass', icon: QrCode },
  { id: 'agreement', label: 'Agreement', icon: FileCheck2 },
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
  const [clientProfile, setClientProfile] = useState<ClientProfile | null>(null);
  const [medicalRecord, setMedicalRecord] = useState<MedicalRecord | null>(null);
  const [signedQrValue, setSignedQrValue] = useState('');
  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [memberships, setMemberships] = useState<ClientMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [acceptances, setAcceptances] = useState<AgreementAcceptanceRecord[]>([]);
  const [idCards, setIdCards] = useState<PhysicalIdCard[]>([]);
  const [workouts, setWorkouts] = useState<WorkoutPlan[]>([]);
  const [videos, setVideos] = useState<WorkoutVideo[]>([]);
  const [progressLogs, setProgressLogs] = useState<FitnessProgress[]>([]);

  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [viewingAcceptance, setViewingAcceptance] = useState<AgreementAcceptanceRecord | null>(null);
  const [viewingCard, setViewingCard] = useState<PhysicalIdCard | null>(null);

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

  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [
        sData,
        cList,
        pList,
        mList,
        payList,
        attList,
        accList,
        cardList,
        wpList,
        vidList,
        progList,
      ] = await Promise.all([
        fetchAppSettings().catch(() => settings),
        fetchClients({ role: 'client', uid: userProfile.uid, email: userProfile.email }),
        fetchMembershipPlans(false).catch(() => []),
        fetchMemberships('client', userProfile.uid).catch(() => []),
        fetchPayments('client', userProfile.uid).catch(() => []),
        fetchAttendanceRecords('client', userProfile.uid).catch(() => []),
        fetchAgreementAcceptances('client', userProfile.uid).catch(() => []),
        fetchPhysicalIdCards('client', userProfile.uid).catch(() => []),
        fetchWorkoutPlans({ role: 'client', uid: userProfile.uid, email: userProfile.email }).catch(() => []),
        fetchWorkoutVideos('client', userProfile.uid).catch(() => []),
        fetchFitnessProgress({ role: 'client', uid: userProfile.uid, email: userProfile.email }).catch(() => []),
      ]);

      setSettings(sData);
      const profile = cList[0] || null;
      setClientProfile(profile);
      setPlans(pList);
      setMemberships(mList);
      setPayments(payList);
      setAttendance(attList);
      setAcceptances(accList);
      setIdCards(cardList);
      setWorkouts(wpList);
      setVideos(vidList);
      setProgressLogs(progList.sort((a, b) => a.dateKey.localeCompare(b.dateKey)));

      if (profile) {
        setWeightInput(String(profile.weightKg));
        const med = await fetchMedicalRecord(profile.clientId).catch(() => null);
        setMedicalRecord(med);
        if (profile.agreementAccepted && profile.qrActive && profile.entryAccessActive) {
          apiSignQr(profile.clientId, profile.qrCodeToken)
            .then((res) => setSignedQrValue(res.signedPayload))
            .catch(() =>
              setSignedQrValue(`HF-TOKEN:${profile.clientId}:${profile.qrCodeToken}`),
            );
        } else {
          setSignedQrValue('');
        }
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load member profile.');
    } finally {
      setLoading(false);
    }
  }, [userProfile.email, userProfile.uid]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const activeMembership = memberships.find((m) => m.status === 'active') || memberships[0];
  const activeIdCard = idCards.find((c) => c.status === 'active') || idCards[0];
  const latestAcceptance = acceptances[0];
  const latestProgress = progressLogs[progressLogs.length - 1];
  const currentWeight = latestProgress?.weightKg || clientProfile?.weightKg || 0;
  const currentBmi = clientProfile ? calculateBmi(currentWeight, clientProfile.heightCm) : 0;

  const needsReacceptance =
    Boolean(clientProfile?.agreementAccepted) &&
    Boolean(settings.activeAgreementVersion) &&
    Boolean(clientProfile?.acceptedAgreementVersion) &&
    clientProfile?.acceptedAgreementVersion !== settings.activeAgreementVersion;

  const isPassUnlocked = Boolean(
    clientProfile &&
      clientProfile.agreementAccepted &&
      clientProfile.entryAccessActive &&
      clientProfile.qrActive &&
      clientProfile.membershipStatus === 'active' &&
      !needsReacceptance,
  );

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
      logoUrl={settings.logoUrl}
      gymName={settings.gymName}
    >
      {loadError && (
        <div className="mb-4 text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
          {loadError}
        </div>
      )}
      {!loading && !clientProfile && !loadError ? (
        <div className="bg-[#0F1014] border border-[#D4AF37]/30 rounded-2xl p-8 max-w-xl mx-auto text-center space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#F4F5F7]">
            Join HIGH FITNESS
          </h1>
          <p className="text-sm text-[#C0C5CE]">
            Complete your Member Registration, select Monthly / Quarterly / Half-Yearly membership, confirm payment, and accept the HIGH FITNESS Membership Agreement to activate your Member ID, QR Code, Mobile Verification, and Physical ID Card.
          </p>
          <button
            type="button"
            onClick={() => {
              setWizardStep(1);
              setWizardOpen(true);
            }}
            className="min-h-[48px] px-6 py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm cursor-pointer"
          >
            Start Member Activation
          </button>
        </div>
      ) : (
        <>
          {/* ENTRY PASS & SUMMARY */}
          {activeTab === 'home' && clientProfile && (
            <div className="space-y-5">
              {/* Pending Action Alert */}
              {(!clientProfile.agreementAccepted || needsReacceptance || clientProfile.paymentStatus !== 'completed') && (
                <div className="bg-[#2B1215] border border-[#7F1D1D] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <ShieldAlert className="w-5 h-5 text-[#FCA5A5] shrink-0 mt-0.5" />
                    <div className="text-xs text-[#FCA5A5] space-y-1">
                      <div className="font-bold uppercase tracking-wide">
                        {needsReacceptance
                          ? `Agreement Update Required (${settings.activeAgreementVersion})`
                          : !clientProfile.agreementAccepted
                            ? 'Agreement Not Accepted · Access Locked'
                            : 'Payment Confirmation Required'}
                      </div>
                      <p className="text-[#F4F5F7]/85">
                        QR Code, Mobile OTP verification, Physical ID Card, and gym entry are unlocked only after payment confirmation and Digital Membership Agreement acceptance.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setWizardStep(clientProfile.paymentStatus === 'completed' ? 4 : 2);
                      setWizardOpen(true);
                    }}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
                  >
                    {clientProfile.paymentStatus === 'completed'
                      ? 'Review & Accept Agreement'
                      : 'Select Plan & Pay'}
                  </button>
                </div>
              )}

              <div className="grid lg:grid-cols-12 gap-6">
                {/* Digital QR Pass */}
                <div className="lg:col-span-5 bg-[#0F1014] border border-[#D4AF37]/30 rounded-2xl p-6 flex flex-col items-center text-center space-y-4">
                  <div>
                    <div className="text-xs uppercase tracking-widest text-[#D4AF37] font-semibold">
                      HIGH FITNESS Entry Pass
                    </div>
                    <h2 className="font-display text-xl font-bold text-[#F4F5F7] mt-1">
                      {clientProfile.fullName}
                    </h2>
                    <div className="font-mono text-xs text-[#E6C667] mt-0.5">
                      {clientProfile.memberCode || 'Member ID assigned after activation'}
                    </div>
                  </div>

                  {isPassUnlocked && signedQrValue ? (
                    <div className="p-4 bg-white rounded-2xl shadow-lg">
                      <QRCodeSVG value={signedQrValue} size={190} level="M" />
                    </div>
                  ) : (
                    <div className="w-48 h-48 rounded-2xl bg-[#070709] border border-[#272932] flex flex-col items-center justify-center p-4 space-y-2 text-[#8D95A3]">
                      <Lock className="w-8 h-8 text-[#FCA5A5]" />
                      <span className="text-xs leading-relaxed">
                        QR Pass locked until payment &amp; Membership Agreement acceptance.
                      </span>
                    </div>
                  )}

                  <div className="text-xs font-mono text-[#A0A7B4]">
                    Entry Access: {isPassUnlocked ? 'ENTRY ALLOWED' : clientProfile.membershipStatus.toUpperCase()}
                  </div>

                  {activeIdCard && (
                    <button
                      type="button"
                      onClick={() => setViewingCard(activeIdCard)}
                      className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <IdCard className="w-4 h-4" />
                      <span>View Physical ID Card ({activeIdCard.cardNumber})</span>
                    </button>
                  )}
                </div>

                {/* Membership & Quick Stats */}
                <div className="lg:col-span-7 space-y-5">
                  <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-xs text-[#8D95A3]">Current Membership</div>
                        <h3 className="font-display text-lg font-bold text-[#F4F5F7]">
                          {activeMembership?.planName || clientProfile.currentPlanName || 'No Active Plan'}
                        </h3>
                        {(activeMembership || clientProfile.membershipExpiryDate) && (
                          <p className="text-xs font-mono tabular-nums text-[#C0C5CE] mt-0.5">
                            Valid {activeMembership?.startDate || clientProfile.membershipStartDate} to{' '}
                            {activeMembership?.endDate || clientProfile.membershipExpiryDate}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setWizardStep(2);
                          setWizardOpen(true);
                        }}
                        className="min-h-[44px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
                      >
                        {activeMembership ? 'Renew Membership' : 'Select Plan & Pay'}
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
            </div>
          )}

          {/* DIGITAL AGREEMENT & RECORDS TAB */}
          {activeTab === 'agreement' && clientProfile && (
            <div className="space-y-6">
              <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-bold text-[#F4F5F7]">
                    Digital Membership Agreement Status
                  </h3>
                  <p className="text-xs text-[#C0C5CE]">
                    {clientProfile.agreementAccepted
                      ? `Accepted Version ${clientProfile.acceptedAgreementVersion || 'HF-MA-V1.0'} · Member ID: ${clientProfile.memberCode}`
                      : 'You have not accepted the HIGH FITNESS Membership Agreement yet.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {(!clientProfile.agreementAccepted || needsReacceptance) && (
                    <button
                      type="button"
                      onClick={() => {
                        setWizardStep(clientProfile.paymentStatus === 'completed' ? 4 : 2);
                        setWizardOpen(true);
                      }}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
                    >
                      Accept {settings.activeAgreementVersion}
                    </button>
                  )}
                  {latestAcceptance && (
                    <button
                      type="button"
                      onClick={() => setViewingAcceptance(latestAcceptance)}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] cursor-pointer"
                    >
                      View &amp; Download Accepted Copy
                    </button>
                  )}
                </div>
              </div>

              {acceptances.length > 0 && (
                <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
                  <h4 className="font-display text-sm font-semibold text-[#F4F5F7]">
                    Immutable Digital Acceptance History
                  </h4>
                  <div className="divide-y divide-[#1E2028] text-xs">
                    {acceptances.map((a) => (
                      <div key={a.acceptanceId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-[#E6C667]">
                            {a.agreementVersion} · {a.membershipPlan}
                          </div>
                          <div className="font-mono text-[#8D95A3]">
                            Accepted {a.acceptanceDateIST} at {a.acceptanceTimeIST} ({a.timeZone}) · Sig: {a.digitalSignature}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setViewingAcceptance(a)}
                          className="px-3 py-1.5 rounded-lg bg-[#171921] border border-[#272932] text-[#F4F5F7] cursor-pointer"
                        >
                          Open Certificate
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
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
                  Gym Entry History
                </h3>
                {attendance.length === 0 ? (
                  <p className="text-xs text-[#8D95A3]">No check-ins recorded yet.</p>
                ) : (
                  <div className="divide-y divide-[#1E2028] text-xs">
                    {attendance.map((a) => (
                      <div key={a.attendanceId} className="py-3 flex justify-between">
                        <span className="font-mono tabular-nums text-[#F4F5F7]">
                          {a.dateKey} · {(a.checkInMethod || 'qr').replace('_', ' ').toUpperCase()}
                        </span>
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
                  <p className="text-xs font-mono text-[#E6C667]">
                    {clientProfile.memberCode || 'ID Pending'} · {clientProfile.mobile}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProfileModalOpen(true)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
                >
                  Edit Profile &amp; Health Info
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

      {wizardOpen && (
        <MemberActivationWizard
          currentUserId={userProfile.uid}
          currentUserRole="client"
          plans={plans}
          trainers={[]}
          settings={settings}
          existingClient={clientProfile}
          existingMembershipId={activeMembership?.membershipId}
          existingPlanName={activeMembership?.planName || clientProfile?.currentPlanName}
          existingStartDate={activeMembership?.startDate || clientProfile?.membershipStartDate}
          existingExpiryDate={activeMembership?.endDate || clientProfile?.membershipExpiryDate}
          existingPaymentCompleted={clientProfile?.paymentStatus === 'completed'}
          startAtStep={wizardStep}
          prefillSelf={{
            uid: userProfile.uid,
            email: userProfile.email,
            displayName: userProfile.displayName,
          }}
          onClose={() => setWizardOpen(false)}
          onCompleted={loadData}
          onOpenIdCard={(card) => setViewingCard(card)}
        />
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

      {viewingCard && clientProfile && (
        <PhysicalIdCardModal
          card={viewingCard}
          client={clientProfile}
          gymName={settings.gymName}
          logoUrl={settings.logoUrl}
          actorUid={userProfile.uid}
          actorRole="client"
          canManageCards={false}
          onClose={() => setViewingCard(null)}
        />
      )}
    </AppShell>
  );
}
