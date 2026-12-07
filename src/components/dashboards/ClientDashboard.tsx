import { useCallback, useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  CalendarClock,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  HeartPulse,
  Home,
  IdCard,
  Lock,
  LogIn,
  LogOut,
  MapPin,
  MessageSquare,
  QrCode,
  Scale,
  ShieldAlert,
  Sparkles,
  Star,
  Tag,
} from 'lucide-react';
import { apiSignQr } from '../../lib/api';
import {
  calculateBmi,
  ensureClientProfileOnVerifiedLogin,
  fetchAgreementAcceptances,
  fetchAppSettings,
  fetchAttendanceRecords,
  fetchClients,
  fetchDailyWeights,
  fetchDiscountOffers,
  fetchLeavePermissionRequests,
  fetchMedicalRecord,
  fetchMembershipPlans,
  fetchMemberships,
  fetchPayments,
  fetchPhysicalIdCards,
  fetchReviewsComplaints,
  fetchWeightCorrections,
  getDefaultAppSettings,
  mergeDailyWeightsWithCorrections,
  recordClientGpsCheckIn,
  recordClientGpsCheckOut,
  recordDailyWeightEntry,
  submitLeavePermissionRequest,
  submitReviewOrComplaint,
  todayDateKey,
} from '../../lib/hiveService';
import {
  type AgreementAcceptanceRecord,
  type AppSettings,
  type AttendanceRecord,
  type ClientMembership,
  type ClientProfile,
  type DailyWeightEntry,
  type DiscountOffer,
  type LeavePermissionRequest,
  type MedicalRecord,
  type MembershipPlan,
  type NotificationItem,
  type PaymentRecord,
  type PhysicalIdCard,
  type ReviewComplaintItem,
  type UserProfile,
  type WeightCorrectionRecord,
} from '../../types/hive';
import { AppShell, type NavTab, type ShellMenuAction } from '../AppShell';
import { PWAInstallModal } from '../PWAInstallBanner';
import { HIVE_LOGO_URL, resolveBrandLogoUrl } from '../SplashScreen';
import { AccountMenuModals } from '../modules/AccountMenuModals';
import { AgreementViewerModal } from '../modules/AgreementViewerModal';
import { MedicalQuestionnaireModal } from '../modules/MedicalQuestionnaireModal';
import { PaymentCheckoutModal } from '../modules/PaymentCheckoutModal';
import { PhysicalIdCardModal } from '../modules/PhysicalIdCardModal';
import { ReceiptModal } from '../modules/ReceiptModal';
import { TermsAndRulesModal } from '../modules/TermsAndRulesModal';

interface ClientDashboardProps {
  userProfile: UserProfile;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
}

const CLIENT_TABS: NavTab[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'requests', label: 'Requests', icon: CalendarClock },
  { id: 'reviews', label: 'Reviews', icon: MessageSquare },
];

export function ClientDashboard({
  userProfile,
  notifications,
  onMarkNotificationRead,
  onSignOut,
}: ClientDashboardProps) {
  const [activeTab, setActiveTab] = useState('home');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const [settings, setSettings] = useState<AppSettings>(() => getDefaultAppSettings());
  const [clientProfile, setClientProfile] = useState<ClientProfile | null>(null);
  const [medicalRecord, setMedicalRecord] = useState<MedicalRecord | null>(null);
  const [signedQrValue, setSignedQrValue] = useState('');

  const [plans, setPlans] = useState<MembershipPlan[]>([]);
  const [offers, setOffers] = useState<DiscountOffer[]>([]);
  const [memberships, setMemberships] = useState<ClientMembership[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [acceptances, setAcceptances] = useState<AgreementAcceptanceRecord[]>([]);
  const [idCards, setIdCards] = useState<PhysicalIdCard[]>([]);
  const [dailyWeights, setDailyWeights] = useState<DailyWeightEntry[]>([]);
  const [weightCorrections, setWeightCorrections] = useState<WeightCorrectionRecord[]>([]);
  const [requests, setRequests] = useState<LeavePermissionRequest[]>([]);
  const [reviews, setReviews] = useState<ReviewComplaintItem[]>([]);

  // Modals
  const [menuAction, setMenuAction] = useState<ShellMenuAction | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [medicalEditOpen, setMedicalEditOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [preselectedPlanId, setPreselectedPlanId] = useState<string | undefined>(undefined);
  const [receiptPayment, setReceiptPayment] = useState<PaymentRecord | null>(null);
  const [viewingAcceptance, setViewingAcceptance] = useState<AgreementAcceptanceRecord | null>(null);
  const [viewingCard, setViewingCard] = useState<PhysicalIdCard | null>(null);

  // GPS Check-In/Out state
  const [gpsBusy, setGpsBusy] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [gpsSuccess, setGpsSuccess] = useState<string | null>(null);

  // Daily Weight Entry state
  const [weightSlot, setWeightSlot] = useState<'check_in' | 'check_out'>('check_in');
  const [weightInput, setWeightInput] = useState('');
  const [weightNotes, setWeightNotes] = useState('');
  const [weightBusy, setWeightBusy] = useState(false);
  const [weightError, setWeightError] = useState<string | null>(null);
  const [weightChartRange, setWeightChartRange] = useState<'weekly' | 'monthly'>('weekly');

  // Leave / Hold / Extension request state
  const [reqType, setReqType] = useState<LeavePermissionRequest['requestType']>('client_leave');
  const [reqFromDate, setReqFromDate] = useState(todayDateKey());
  const [reqToDate, setReqToDate] = useState(todayDateKey());
  const [reqDurationLabel, setReqDurationLabel] = useState('1 Day');
  const [reqReason, setReqReason] = useState('');
  const [reqBusy, setReqBusy] = useState(false);

  // Review / Complaint state
  const [revType, setRevType] = useState<'review' | 'complaint'>('review');
  const [revRating, setRevRating] = useState(5);
  const [revSubject, setRevSubject] = useState('');
  const [revMessage, setRevMessage] = useState('');
  const [revBusy, setRevBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [
        sData,
        cList,
        pList,
        offList,
        mList,
        payList,
        attList,
        accList,
        cardList,
        dwList,
        wcList,
        reqList,
        revList,
      ] = await Promise.all([
        fetchAppSettings().catch(() => getDefaultAppSettings()),
        fetchClients({ role: 'client', uid: userProfile.uid }),
        fetchMembershipPlans(false).catch(() => []),
        fetchDiscountOffers(false).catch(() => []),
        fetchMemberships('client', userProfile.uid).catch(() => []),
        fetchPayments('client', userProfile.uid).catch(() => []),
        fetchAttendanceRecords('client', userProfile.uid).catch(() => []),
        fetchAgreementAcceptances('client', userProfile.uid).catch(() => []),
        fetchPhysicalIdCards('client', userProfile.uid).catch(() => []),
        fetchDailyWeights({ role: 'client', uid: userProfile.uid }).catch(() => []),
        fetchWeightCorrections({ role: 'client', uid: userProfile.uid }).catch(() => []),
        fetchLeavePermissionRequests({ role: 'client', uid: userProfile.uid }).catch(() => []),
        fetchReviewsComplaints({ role: 'client', uid: userProfile.uid }).catch(() => []),
      ]);

      const profile = await ensureClientProfileOnVerifiedLogin({
        userProfile,
        existingClients: cList,
      });

      setSettings(sData);
      setClientProfile(profile);
      setPlans(pList);
      setOffers(offList);
      setMemberships(mList);
      setPayments(payList);
      setAttendance(attList);
      setAcceptances(accList);
      setIdCards(cardList);
      setDailyWeights(dwList);
      setWeightCorrections(wcList);
      setRequests(reqList);
      setReviews(revList);

      const med = await fetchMedicalRecord(profile.clientId).catch(() => null);
      setMedicalRecord(med);
      setWeightInput(String(profile.currentWeightKg || profile.weightKg || 70));

      if (profile.qrCodeToken && (profile.agreementAccepted || profile.termsAccepted)) {
        apiSignQr(profile.clientId, profile.qrCodeToken)
          .then((res) => setSignedQrValue(res.signedPayload))
          .catch(() => setSignedQrValue(`HF-TOKEN:${profile.clientId}:${profile.qrCodeToken}`));
      } else {
        setSignedQrValue('');
      }
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load your HiveFitness dashboard.');
    } finally {
      setLoading(false);
    }
  }, [userProfile]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const today = todayDateKey();
  const activeMembership = memberships.find((m) => m.status === 'active') || memberships[0];
  const activeIdCard = idCards.find((c) => c.status === 'active') || idCards[0];
  const latestAcceptance = acceptances[0];
  const openAttendanceToday = attendance.find(
    (a) => a.dateKey === today && a.status === 'checked_in',
  );

  const mergedWeights = useMemo(
    () => mergeDailyWeightsWithCorrections(dailyWeights, weightCorrections),
    [dailyWeights, weightCorrections],
  );

  const startingWeight =
    clientProfile?.startingWeightKg || medicalRecord?.startingWeightKg || clientProfile?.weightKg || 0;
  const currentWeight =
    mergedWeights[0]?.effectiveWeightKg ||
    clientProfile?.currentWeightKg ||
    clientProfile?.weightKg ||
    0;
  const totalWeightChange =
    startingWeight > 0 ? Math.round((currentWeight - startingWeight) * 10) / 10 : 0;
  const currentBmi = clientProfile ? calculateBmi(currentWeight, clientProfile.heightCm) : 0;

  const chartData = useMemo(() => {
    const days = weightChartRange === 'weekly' ? 7 : 30;
    return [...mergedWeights]
      .reverse()
      .slice(-days)
      .map((row) => ({
        date: row.dateKey.slice(5),
        weight: row.effectiveWeightKg,
        slot: row.slot === 'check_in' ? 'Morning' : 'Evening',
      }));
  }, [mergedWeights, weightChartRange]);

  const isPassUnlocked = Boolean(
    clientProfile &&
      (clientProfile.agreementAccepted || clientProfile.termsAccepted) &&
      clientProfile.entryAccessActive &&
      clientProfile.membershipStatus === 'active',
  );

  const brandLogo = resolveBrandLogoUrl(settings.logoUrl) || HIVE_LOGO_URL;

  function captureGpsCoords(): Promise<{ lat: number; lng: number; accuracy: number }> {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('GPS Geolocation is not available on this device/browser.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) =>
          resolve({
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracy: pos.coords.accuracy,
          }),
        (err) => {
          reject(
            new Error(
              err.code === err.PERMISSION_DENIED
                ? 'Location permission denied. Enable GPS/Location access to check in at HiveFitness.'
                : err.message || 'Unable to acquire GPS signal.',
            ),
          );
        },
        { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
      );
    });
  }

  async function handleGpsCheckIn() {
    if (!clientProfile) return;
    setGpsBusy(true);
    setGpsError(null);
    setGpsSuccess(null);
    try {
      const coords = await captureGpsCoords();
      const rec = await recordClientGpsCheckIn({
        client: clientProfile,
        lat: coords.lat,
        lng: coords.lng,
        accuracyMeters: coords.accuracy,
      });
      setGpsSuccess(
        `Checked in at ${rec.checkInTime} IST (${rec.distanceMeters}m from gym · limit ${rec.allowedRadiusMeters}m).`,
      );
      await loadData();
    } catch (err: unknown) {
      setGpsError(err instanceof Error ? err.message : 'GPS Check-In failed.');
    } finally {
      setGpsBusy(false);
    }
  }

  async function handleGpsCheckOut() {
    if (!clientProfile || !openAttendanceToday) return;
    setGpsBusy(true);
    setGpsError(null);
    setGpsSuccess(null);
    try {
      const coords = await captureGpsCoords();
      const rec = await recordClientGpsCheckOut({
        client: clientProfile,
        openRecord: openAttendanceToday,
        lat: coords.lat,
        lng: coords.lng,
      });
      setGpsSuccess(
        `Checked out at ${rec.checkOutTime} IST (${rec.distanceMeters}m from gym).`,
      );
      await loadData();
    } catch (err: unknown) {
      setGpsError(err instanceof Error ? err.message : 'GPS Check-Out failed.');
    } finally {
      setGpsBusy(false);
    }
  }

  async function handleSubmitDailyWeight(e: React.FormEvent) {
    e.preventDefault();
    if (!clientProfile) return;
    setWeightBusy(true);
    setWeightError(null);
    setActionBanner(null);
    try {
      await recordDailyWeightEntry({
        client: clientProfile,
        slot: weightSlot,
        weightKg: Number(weightInput),
        notes: weightNotes,
      });
      setWeightNotes('');
      setActionBanner('Daily weight logged permanently (append-only).');
      await loadData();
    } catch (err: unknown) {
      setWeightError(err instanceof Error ? err.message : 'Unable to save daily weight.');
    } finally {
      setWeightBusy(false);
    }
  }

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!clientProfile) return;
    setReqBusy(true);
    setActionBanner(null);
    try {
      await submitLeavePermissionRequest({
        requesterRole: 'client',
        requesterUserId: userProfile.uid,
        requesterProfileId: clientProfile.clientId,
        requesterName: clientProfile.fullName,
        requesterCode: clientProfile.memberCode,
        requestType: reqType,
        fromDate: reqFromDate,
        toDate: reqToDate,
        durationLabel: reqDurationLabel,
        reason: reqReason,
      });
      setReqReason('');
      setActionBanner('Your request has been sent to HiveFitness Admin.');
      await loadData();
    } finally {
      setReqBusy(false);
    }
  }

  async function handleSubmitReview(e: React.FormEvent) {
    e.preventDefault();
    if (!clientProfile) return;
    setRevBusy(true);
    setActionBanner(null);
    try {
      await submitReviewOrComplaint({
        clientId: clientProfile.clientId,
        userId: userProfile.uid,
        clientName: clientProfile.fullName,
        type: revType,
        rating: revType === 'review' ? revRating : undefined,
        subject: revSubject,
        message: revMessage,
      });
      setRevSubject('');
      setRevMessage('');
      setActionBanner(
        revType === 'review'
          ? 'Thank you for sharing your HiveFitness review!'
          : 'Your complaint has been logged with HiveFitness Admin.',
      );
      await loadData();
    } finally {
      setRevBusy(false);
    }
  }

  function handleMenuAction(action: ShellMenuAction) {
    if (action === 'install_app') {
      setInstallModalOpen(true);
      return;
    }
    if (action === 'medical') {
      setMedicalEditOpen(true);
      return;
    }
    setMenuAction(action);
  }

  const todayCheckInWeightDone = mergedWeights.some(
    (w) => w.dateKey === today && w.slot === 'check_in',
  );
  const todayCheckOutWeightDone = mergedWeights.some(
    (w) => w.dateKey === today && w.slot === 'check_out',
  );

  return (
    <AppShell
      userProfile={userProfile}
      tabs={CLIENT_TABS}
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      notifications={notifications}
      onMarkNotificationRead={onMarkNotificationRead}
      onSignOut={onSignOut}
      onMenuAction={handleMenuAction}
      logoUrl={settings.logoUrl}
      gymName={settings.gymName || 'HiveFitness'}
    >
      {loadError && (
        <div className="mb-4 text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
          {loadError}
        </div>
      )}

      {actionBanner && (
        <div className="mb-4 text-xs text-[#86EFAC] bg-[#0F2417] border border-[#166534] rounded-xl px-4 py-3 flex items-center justify-between gap-2">
          <span>{actionBanner}</span>
          <button
            type="button"
            onClick={() => setActionBanner(null)}
            className="text-[11px] underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Mandatory Onboarding Gate 1: 10-Question Medical Questionnaire */}
      {!loading && clientProfile && !clientProfile.medicalCompleted && (
        <MedicalQuestionnaireModal
          client={clientProfile}
          existingMedical={medicalRecord}
          actorUid={userProfile.uid}
          canClose={false}
          onSaved={loadData}
        />
      )}

      {/* Mandatory Onboarding Gate 2: Terms, Privacy, Company Rules & Payment Policy */}
      {!loading && clientProfile && clientProfile.medicalCompleted && !clientProfile.termsAccepted && (
        <TermsAndRulesModal
          client={clientProfile}
          activeVersion={settings.activeAgreementVersion}
          onAccepted={loadData}
        />
      )}

      {/* HOME TAB */}
      {activeTab === 'home' && clientProfile && (
        <div className="space-y-6">
          {/* Branded Welcome Hero */}
          <div className="bg-gradient-to-br from-[#12141B] via-[#0F1014] to-[#08090C] border border-[#D4AF37]/30 rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src={brandLogo}
                alt="HiveFitness"
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                    e.currentTarget.src = HIVE_LOGO_URL;
                  }
                }}
                className="w-20 h-14 rounded-xl object-contain bg-[#070709] border border-[#D4AF37]/50 p-1 shrink-0"
              />
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#D4AF37]">
                  Welcome to HiveFitness
                </div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F4F5F7]">
                  Hello, {clientProfile.fullName}
                </h1>
                <p className="text-xs text-[#C0C5CE]">
                  Run for your health · Let&apos;s start your journey
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <div className="px-3.5 py-2 rounded-xl bg-[#070709] border border-[#272932]">
                <span className="text-[#8D95A3] block text-[10px] uppercase">Client ID</span>
                <span className="font-mono font-bold text-[#E6C667]">
                  {clientProfile.memberCode}
                </span>
              </div>
              <div className="px-3.5 py-2 rounded-xl bg-[#070709] border border-[#272932]">
                <span className="text-[#8D95A3] block text-[10px] uppercase">Membership</span>
                <span
                  className={`uppercase font-bold ${
                    clientProfile.membershipStatus === 'active'
                      ? 'text-[#86EFAC]'
                      : clientProfile.membershipStatus === 'frozen'
                        ? 'text-[#FCD34D]'
                        : 'text-[#FCA5A5]'
                  }`}
                >
                  {clientProfile.membershipStatus}
                  {clientProfile.membershipExpiryDate ? ` · Exp ${clientProfile.membershipExpiryDate}` : ''}
                </span>
              </div>
            </div>
          </div>

          {/* Expired / Inactive Membership Warning */}
          {clientProfile.membershipStatus !== 'active' && (
            <div className="bg-[#2B1215] border border-[#7F1D1D] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <ShieldAlert className="w-5 h-5 text-[#FCA5A5] shrink-0 mt-0.5" />
                <div className="text-xs text-[#FCA5A5] space-y-0.5">
                  <div className="font-bold uppercase tracking-wide">
                    Membership {clientProfile.membershipStatus.toUpperCase()}
                  </div>
                  <p className="text-[#F4F5F7]/85">
                    Select one of our 4 HiveFitness packages in the Payments tab to unlock gym GPS entry, QR Pass, and ID card access.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('payments')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
              >
                Choose Package &amp; Pay
              </button>
            </div>
          )}

          {/* Body Metrics Row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Starting Weight</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#F4F5F7] mt-1">
                {startingWeight} kg
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Current Weight</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#E6C667] mt-1">
                {currentWeight} kg
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Total Weight Change</div>
              <div
                className={`font-mono tabular-nums text-xl font-bold mt-1 ${
                  totalWeightChange <= 0 ? 'text-[#86EFAC]' : 'text-[#FCD34D]'
                }`}
              >
                {totalWeightChange > 0 ? `+${totalWeightChange}` : totalWeightChange} kg
              </div>
            </div>
            <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4">
              <div className="text-xs text-[#8D95A3]">Height / BMI</div>
              <div className="font-mono tabular-nums text-xl font-bold text-[#F4F5F7] mt-1">
                {clientProfile.heightCm}cm · {currentBmi}
              </div>
            </div>
          </div>

          {/* GPS Check-In / Out + Daily Weight Entry */}
          <div className="grid lg:grid-cols-12 gap-6">
            {/* GPS Attendance */}
            <div className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#D4AF37]" />
                  <span>GPS Gym Attendance</span>
                </h2>
                <span className="text-[11px] font-mono text-[#8D95A3]">
                  Radius: {settings.gymRadiusMeters || 10}m
                </span>
              </div>

              {gpsError && (
                <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-3.5 py-2.5 leading-relaxed">
                  {gpsError}
                </div>
              )}
              {gpsSuccess && (
                <div className="text-xs text-[#86EFAC] bg-[#0F2417] border border-[#166534] rounded-xl px-3.5 py-2.5 flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{gpsSuccess}</span>
                </div>
              )}

              <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#8D95A3]">Today&apos;s Status ({today})</span>
                  <span
                    className={`font-semibold uppercase ${
                      openAttendanceToday ? 'text-[#86EFAC]' : 'text-[#C0C5CE]'
                    }`}
                  >
                    {openAttendanceToday
                      ? `Checked In at ${openAttendanceToday.checkInTime}`
                      : 'Not Checked In'}
                  </span>
                </div>

                {!openAttendanceToday ? (
                  <button
                    type="button"
                    disabled={gpsBusy}
                    onClick={handleGpsCheckIn}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>{gpsBusy ? 'Verifying GPS...' : 'GPS Check-In'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={gpsBusy}
                    onClick={handleGpsCheckOut}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#171921] border border-[#D4AF37]/50 text-[#E6C667] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>{gpsBusy ? 'Verifying GPS...' : 'GPS Check-Out'}</span>
                  </button>
                )}
              </div>

              {/* QR Entry Pass Mini Card */}
              <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-4 flex items-center justify-between gap-4">
                {isPassUnlocked && signedQrValue ? (
                  <div className="bg-white p-1.5 rounded-lg shrink-0">
                    <QRCodeSVG value={signedQrValue} size={74} level="M" />
                  </div>
                ) : (
                  <div className="w-[82px] h-[82px] rounded-xl bg-[#070709] border border-[#272932] flex flex-col items-center justify-center text-[#8D95A3] shrink-0">
                    <Lock className="w-5 h-5 text-[#FCA5A5]" />
                    <span className="text-[10px] mt-1">Locked</span>
                  </div>
                )}
                <div className="flex-1 space-y-2 text-xs">
                  <div className="font-semibold text-[#F4F5F7] flex items-center gap-1.5">
                    <QrCode className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>Reception QR &amp; ID Pass</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {activeIdCard && (
                      <button
                        type="button"
                        onClick={() => setViewingCard(activeIdCard)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <IdCard className="w-3.5 h-3.5" />
                        <span>ID Card</span>
                      </button>
                    )}
                    {latestAcceptance && (
                      <button
                        type="button"
                        onClick={() => setViewingAcceptance(latestAcceptance)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#171921] border border-[#272932] text-[#C0C5CE] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        <span>Agreement</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setMedicalEditOpen(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#171921] border border-[#272932] text-[#C0C5CE] text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <HeartPulse className="w-3.5 h-3.5" />
                      <span>Medical Form</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Append-Only Daily Weight Entry */}
            <form
              onSubmit={handleSubmitDailyWeight}
              className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-base font-bold text-[#F4F5F7] flex items-center gap-2">
                  <Scale className="w-4 h-4 text-[#D4AF37]" />
                  <span>Daily Weight Entry (Append-Only)</span>
                </h2>
                <span className="text-[11px] text-[#8D95A3]">
                  Morning Window: {settings.morningWeightStartHour ?? 5}:00–
                  {settings.morningWeightEndHour ?? 11}:00 IST
                </span>
              </div>

              {weightError && (
                <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-3.5 py-2.5">
                  {weightError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setWeightSlot('check_in')}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    weightSlot === 'check_in'
                      ? 'bg-[#171921] border-[#D4AF37] text-[#E6C667]'
                      : 'bg-[#070709] border-[#22242D] text-[#A0A7B4]'
                  }`}
                >
                  Check-In Weight (Morning) {todayCheckInWeightDone ? '✓' : ''}
                </button>
                <button
                  type="button"
                  onClick={() => setWeightSlot('check_out')}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    weightSlot === 'check_out'
                      ? 'bg-[#171921] border-[#D4AF37] text-[#E6C667]'
                      : 'bg-[#070709] border-[#22242D] text-[#A0A7B4]'
                  }`}
                >
                  Check-Out Weight (Evening) {todayCheckOutWeightDone ? '✓' : ''}
                </button>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Today&apos;s Weight (kg) *</span>
                  <input
                    type="number"
                    required
                    min={15}
                    max={350}
                    step="0.1"
                    value={weightInput}
                    onChange={(e) => setWeightInput(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3.5 py-2 text-sm font-mono text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Notes (Optional)</span>
                  <input
                    type="text"
                    value={weightNotes}
                    onChange={(e) => setWeightNotes(e.target.value)}
                    placeholder="Empty stomach / after cardio..."
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3.5 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-[11px] text-[#8D95A3]">
                  Entries are permanently locked after submission. Only Admin can submit an audited correction.
                </span>
                <button
                  type="submit"
                  disabled={
                    weightBusy ||
                    (weightSlot === 'check_in' ? todayCheckInWeightDone : todayCheckOutWeightDone)
                  }
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {weightBusy
                    ? 'Saving...'
                    : (weightSlot === 'check_in' ? todayCheckInWeightDone : todayCheckOutWeightDone)
                      ? 'Already Recorded Today'
                      : 'Record Daily Weight'}
                </button>
              </div>
            </form>
          </div>

          {/* Weekly / Monthly Weight Trend Chart + Daily History */}
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Weight Progress Trend
                </h3>
                <div className="flex gap-1.5 bg-[#070709] border border-[#22242D] rounded-xl p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setWeightChartRange('weekly')}
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      weightChartRange === 'weekly'
                        ? 'bg-[#D4AF37] text-[#070709] font-semibold'
                        : 'text-[#8D95A3]'
                    }`}
                  >
                    Weekly
                  </button>
                  <button
                    type="button"
                    onClick={() => setWeightChartRange('monthly')}
                    className={`px-3 py-1 rounded-lg cursor-pointer ${
                      weightChartRange === 'monthly'
                        ? 'bg-[#D4AF37] text-[#070709] font-semibold'
                        : 'text-[#8D95A3]'
                    }`}
                  >
                    Monthly
                  </button>
                </div>
              </div>

              {chartData.length === 0 ? (
                <div className="h-52 flex items-center justify-center text-xs text-[#8D95A3]">
                  Record your daily weight to visualize your progress chart.
                </div>
              ) : (
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1E2028" />
                      <XAxis dataKey="date" stroke="#8D95A3" fontSize={11} />
                      <YAxis stroke="#8D95A3" fontSize={11} domain={['auto', 'auto']} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#0F1014',
                          border: '1px solid #272932',
                          borderRadius: '12px',
                          fontSize: '12px',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="weight"
                        name="Weight (kg)"
                        stroke="#D4AF37"
                        strokeWidth={2.5}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="lg:col-span-6 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3 overflow-x-auto">
              <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                Daily Weight &amp; Attendance Logs
              </h3>
              {mergedWeights.length === 0 ? (
                <p className="text-xs text-[#8D95A3]">No daily weight logs yet.</p>
              ) : (
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                      <th className="py-2 pr-3">Day</th>
                      <th className="py-2 pr-3">Slot</th>
                      <th className="py-2 pr-3">Weight</th>
                      <th className="py-2">Notes / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1A1C23]">
                    {mergedWeights.slice(0, 14).map((w) => (
                      <tr key={w.entryId}>
                        <td className="py-2.5 pr-3 font-mono text-[#F4F5F7]">{w.dateKey}</td>
                        <td className="py-2.5 pr-3 uppercase text-[11px] text-[#C0C5CE]">
                          {w.slot === 'check_in' ? 'Check-In' : 'Check-Out'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-[#E6C667]">
                          {w.effectiveWeightKg} kg
                        </td>
                        <td className="py-2.5">
                          {w.editedByAdmin && (
                            <span className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-[#1E1A0D] border border-[#D4AF37]/40 text-[10px] text-[#E6C667]">
                              Edited by Admin: {w.correctionReason}
                            </span>
                          )}
                          <span className="text-[#8D95A3]">{w.recordedTimeIST} IST</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          {/* Recent Attendance Table */}
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 overflow-x-auto space-y-3">
            <h3 className="font-display text-base font-bold text-[#F4F5F7]">
              Attendance History ({attendance.length})
            </h3>
            {attendance.length === 0 ? (
              <p className="text-xs text-[#8D95A3]">No check-ins recorded yet.</p>
            ) : (
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#1E2028] text-[#8D95A3]">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Method</th>
                    <th className="py-2 pr-3">In (IST)</th>
                    <th className="py-2 pr-3">Out (IST)</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1A1C23]">
                  {attendance.slice(0, 15).map((a) => (
                    <tr key={a.attendanceId}>
                      <td className="py-2.5 pr-3 font-mono text-[#F4F5F7]">{a.dateKey}</td>
                      <td className="py-2.5 pr-3 uppercase text-[#C0C5CE]">
                        {(a.checkInMethod || 'gps').replace('_', ' ')}
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[#86EFAC]">{a.checkInTime}</td>
                      <td className="py-2.5 pr-3 font-mono text-[#C0C5CE]">{a.checkOutTime || '—'}</td>
                      <td className="py-2.5 text-[#E6C667] font-semibold">
                        {a.resultStatus || a.status.replace('_', ' ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* PAYMENTS TAB */}
      {activeTab === 'payments' && clientProfile && (
        <div className="space-y-6">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#F4F5F7]">
                HiveFitness Membership Packages
              </h2>
              <p className="text-xs text-[#8D95A3]">
                1 Month, 3 Months, 6 Months &amp; Yearly plans · All membership payments are non-refundable, subject to applicable law.
              </p>
            </div>
            {activeMembership && (
              <div className="text-xs text-right">
                <div className="text-[#8D95A3]">Current Plan</div>
                <div className="font-semibold text-[#E6C667]">
                  {activeMembership.planName} ({activeMembership.endDate})
                </div>
              </div>
            )}
          </div>

          {offers.length > 0 && (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {offers.map((o) => (
                <div
                  key={o.offerId}
                  className="bg-[#15130C] border border-[#D4AF37]/35 rounded-xl p-3.5 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-semibold text-[#E6C667] flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5" />
                      <span>{o.title}</span>
                    </div>
                    <div className="text-[#C0C5CE] mt-0.5">{o.description}</div>
                  </div>
                  <div className="font-mono font-bold px-2.5 py-1 rounded-lg bg-[#070709] border border-[#D4AF37]/40 text-[#E6C667] shrink-0">
                    {o.code} · {o.discountPercent}% OFF
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {plans.map((p) => (
              <div
                key={p.planId}
                className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] uppercase tracking-wider font-semibold text-[#D4AF37]">
                      {p.durationDays} Days
                    </span>
                    {p.offerLabel && (
                      <span className="text-[10px] px-2 py-0.5 rounded bg-[#15130C] border border-[#D4AF37]/40 text-[#E6C667]">
                        {p.offerLabel}
                      </span>
                    )}
                  </div>
                  <h3 className="font-display text-lg font-bold text-[#F4F5F7]">{p.name}</h3>
                  <div className="font-mono tabular-nums text-2xl font-bold text-[#E6C667]">
                    {settings.currencyCode} {p.price}
                  </div>
                  <p className="text-xs text-[#9AA1AE]">{p.description}</p>
                  {p.benefits && p.benefits.length > 0 && (
                    <ul className="space-y-1 pt-2 text-[11px] text-[#C0C5CE]">
                      {p.benefits.map((b, i) => (
                        <li key={i} className="flex items-start gap-1.5">
                          <Sparkles className="w-3 h-3 text-[#D4AF37] shrink-0 mt-0.5" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPreselectedPlanId(p.planId);
                    setCheckoutOpen(true);
                  }}
                  className="w-full min-h-[42px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
                >
                  Select &amp; Pay Now
                </button>
              </div>
            ))}
          </div>

          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#F4F5F7]">
              Payment History &amp; Receipts ({payments.length})
            </h3>
            {payments.length === 0 ? (
              <p className="text-xs text-[#8D95A3]">No payments recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#1E2028] text-xs">
                {payments.map((p) => (
                  <div key={p.paymentId} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-mono font-semibold text-[#E6C667]">{p.receiptNumber}</div>
                      <div className="text-[#8D95A3]">
                        {p.dateKey} · {p.paymentMethod.replace('_', ' ').toUpperCase()} · Paid {settings.currencyCode} {p.paidAmount} · Status: {p.status.toUpperCase()}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReceiptPayment(p)}
                      className="px-3.5 py-1.5 rounded-xl bg-[#171921] border border-[#272932] text-[#F4F5F7] cursor-pointer"
                    >
                      View Receipt
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* REQUESTS TAB */}
      {activeTab === 'requests' && clientProfile && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitRequest}
            className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-[#F4F5F7]">
              Submit Leave, Permission, Hold or Extension Request
            </h2>
            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Request Type</span>
              <select
                value={reqType}
                onChange={(e) =>
                  setReqType(e.target.value as LeavePermissionRequest['requestType'])
                }
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                <option value="client_leave">Client Leave Request</option>
                <option value="client_permission">Late / Early Permission</option>
                <option value="membership_hold">Membership Hold (Freeze)</option>
                <option value="membership_extension">Membership Extension Request</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">From Date *</span>
                <input
                  type="date"
                  required
                  value={reqFromDate}
                  onChange={(e) => setReqFromDate(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">To Date *</span>
                <input
                  type="date"
                  required
                  value={reqToDate}
                  onChange={(e) => setReqToDate(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Duration (e.g., 3 Days / 2 Hours / 1 Month)</span>
              <input
                type="text"
                value={reqDurationLabel}
                onChange={(e) => setReqDurationLabel(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Reason / Details *</span>
              <textarea
                rows={3}
                required
                minLength={5}
                value={reqReason}
                onChange={(e) => setReqReason(e.target.value)}
                placeholder="Explain your leave, membership hold, or extension reason..."
                className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
            </label>

            <button
              type="submit"
              disabled={reqBusy}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              {reqBusy ? 'Submitting...' : 'Send Request to Admin'}
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#F4F5F7]">
              My Requests &amp; Approval Status ({requests.length})
            </h3>
            {requests.length === 0 ? (
              <p className="text-xs text-[#8D95A3]">No leave or hold requests submitted yet.</p>
            ) : (
              <div className="divide-y divide-[#1E2028] text-xs">
                {requests.map((r) => (
                  <div key={r.requestId} className="py-3 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F4F5F7] uppercase">
                        {r.requestType.replace(/_/g, ' ')}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                          r.status === 'approved'
                            ? 'bg-[#0F2417] text-[#86EFAC]'
                            : r.status === 'rejected'
                              ? 'bg-[#2B1215] text-[#FCA5A5]'
                              : 'bg-[#1E1A0D] text-[#FCD34D]'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <div className="font-mono text-[#8D95A3]">
                      {r.fromDate} → {r.toDate} {r.durationLabel ? `(${r.durationLabel})` : ''}
                    </div>
                    <p className="text-[#C0C5CE]">{r.reason}</p>
                    {r.adminRemarks && (
                      <div className="text-[11px] text-[#E6C667]">
                        Admin Remarks: {r.adminRemarks}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* REVIEWS & COMPLAINTS TAB */}
      {activeTab === 'reviews' && clientProfile && (
        <div className="grid lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSubmitReview}
            className="lg:col-span-5 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4"
          >
            <h2 className="font-display text-base font-bold text-[#F4F5F7]">
              Submit Review or Complaint
            </h2>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRevType('review')}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                  revType === 'review'
                    ? 'bg-[#171921] border-[#D4AF37] text-[#E6C667]'
                    : 'bg-[#070709] border-[#22242D] text-[#A0A7B4]'
                }`}
              >
                Gym Review
              </button>
              <button
                type="button"
                onClick={() => setRevType('complaint')}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                  revType === 'complaint'
                    ? 'bg-[#171921] border-[#D4AF37] text-[#E6C667]'
                    : 'bg-[#070709] border-[#22242D] text-[#A0A7B4]'
                }`}
              >
                Complaint / Issue
              </button>
            </div>

            {revType === 'review' && (
              <div className="space-y-1">
                <span className="text-xs text-[#C0C5CE]">Star Rating</span>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRevRating(star)}
                      className="p-1.5 rounded-lg bg-[#070709] border border-[#22242D] cursor-pointer"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= revRating ? 'text-[#D4AF37] fill-[#D4AF37]' : 'text-[#4B5563]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>
            )}

            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Subject *</span>
              <input
                type="text"
                required
                value={revSubject}
                onChange={(e) => setRevSubject(e.target.value)}
                placeholder={revType === 'review' ? 'Amazing trainers & clean equipment' : 'Equipment / Locker issue'}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Message *</span>
              <textarea
                rows={3}
                required
                value={revMessage}
                onChange={(e) => setRevMessage(e.target.value)}
                className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              />
            </label>

            <button
              type="submit"
              disabled={revBusy}
              className="w-full min-h-[46px] rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
            >
              {revBusy ? 'Submitting...' : `Submit ${revType === 'review' ? 'Review' : 'Complaint'}`}
            </button>
          </form>

          <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-[#F4F5F7]">
              Submitted Reviews &amp; Complaints ({reviews.length})
            </h3>
            {reviews.length === 0 ? (
              <p className="text-xs text-[#8D95A3]">No reviews or complaints submitted yet.</p>
            ) : (
              <div className="divide-y divide-[#1E2028] text-xs">
                {reviews.map((item) => (
                  <div key={item.itemId} className="py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F4F5F7]">
                        [{item.type.toUpperCase()}] {item.subject}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase ${
                          item.status === 'resolved'
                            ? 'bg-[#0F2417] text-[#86EFAC]'
                            : item.status === 'in_review'
                              ? 'bg-[#1E1A0D] text-[#FCD34D]'
                              : 'bg-[#171921] text-[#C0C5CE]'
                        }`}
                      >
                        {item.status.replace('_', ' ')}
                      </span>
                    </div>
                    {item.rating && (
                      <div className="text-[#E6C667]">Rating: {'★'.repeat(item.rating)}</div>
                    )}
                    <p className="text-[#C0C5CE]">{item.message}</p>
                    {item.adminReply && (
                      <div className="bg-[#090A0D] border border-[#D4AF37]/30 rounded-lg p-2.5 text-[#E6C667]">
                        <strong>Admin Reply:</strong> {item.adminReply}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modals */}
      {medicalEditOpen && clientProfile && (
        <MedicalQuestionnaireModal
          client={clientProfile}
          existingMedical={medicalRecord}
          actorUid={userProfile.uid}
          canClose={true}
          onClose={() => setMedicalEditOpen(false)}
          onSaved={loadData}
        />
      )}

      {checkoutOpen && clientProfile && (
        <PaymentCheckoutModal
          currentUserId={userProfile.uid}
          currentUserRole="client"
          clients={[clientProfile]}
          plans={plans}
          offers={offers}
          settings={settings}
          preselectedClient={clientProfile}
          preselectedPlanId={preselectedPlanId}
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

      {menuAction && (
        <AccountMenuModals
          activeAction={menuAction}
          userProfile={userProfile}
          clientProfile={clientProfile}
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
