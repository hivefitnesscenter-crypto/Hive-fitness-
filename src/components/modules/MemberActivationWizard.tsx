import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  CheckCircle2,
  CreditCard,
  FileSignature,
  IdCard,
  ShieldCheck,
  Sparkles,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import {
  apiCalculatePricing,
  apiCreateRazorpayOrder,
  apiGetRazorpayStatus,
  apiSignQr,
  apiVerifyRazorpayPayment,
} from '../../lib/api';
import {
  activateMemberWithAgreement,
  addDaysToDateKey,
  calculateBmi,
  fetchActiveAgreementVersion,
  generateQrSecretToken,
  makeId,
  recordMembershipAndPayment,
  saveClientAndMedical,
  todayDateKey,
  uploadMediaFile,
} from '../../lib/hiveService';
import {
  type AgreementAcceptanceRecord,
  type AgreementVersion,
  type AppSettings,
  type ClientProfile,
  type MedicalRecord,
  type MembershipPlan,
  type PhysicalIdCard,
  type TrainerProfile,
  type UserRole,
} from '../../types/hive';
import { DEFAULT_AGREEMENT_CONTENT, DEFAULT_AGREEMENT_ID, DEFAULT_AGREEMENT_TITLE, DEFAULT_AGREEMENT_VERSION } from '../../lib/agreementText';

interface MemberActivationWizardProps {
  currentUserId: string;
  currentUserRole: UserRole;
  plans: MembershipPlan[];
  trainers: TrainerProfile[];
  settings: AppSettings;
  existingClient?: ClientProfile | null;
  existingMembershipId?: string;
  existingPlanName?: string;
  existingStartDate?: string;
  existingExpiryDate?: string;
  existingPaymentCompleted?: boolean;
  startAtStep?: 1 | 2 | 3 | 4;
  prefillSelf?: { uid: string; email: string; displayName: string } | null;
  onClose: () => void;
  onCompleted: () => Promise<void>;
  onOpenIdCard?: (card: PhysicalIdCard, client: ClientProfile) => void;
}

export function MemberActivationWizard({
  currentUserId,
  currentUserRole,
  plans,
  trainers,
  settings,
  existingClient,
  existingMembershipId,
  existingPlanName,
  existingStartDate,
  existingExpiryDate,
  existingPaymentCompleted,
  startAtStep,
  prefillSelf,
  onClose,
  onCompleted,
  onOpenIdCard,
}: MemberActivationWizardProps) {
  const isClientSelf = currentUserRole === 'client';
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(startAtStep || (existingClient ? (existingPaymentCompleted ? 4 : 2) : 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1: Registration
  const [fullName, setFullName] = useState(existingClient?.fullName || prefillSelf?.displayName || '');
  const [mobile, setMobile] = useState(existingClient?.mobile || '');
  const [email, setEmail] = useState(existingClient?.email || prefillSelf?.email || '');
  const [address, setAddress] = useState(existingClient?.address || '');
  const [dateOfBirth, setDateOfBirth] = useState(existingClient?.dateOfBirth || '1996-01-01');
  const [gender, setGender] = useState<ClientProfile['gender']>(existingClient?.gender || 'prefer_not_to_say');
  const [emergencyContactName, setEmergencyContactName] = useState(existingClient?.emergencyContactName || '');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(existingClient?.emergencyContactPhone || '');
  const [isMinor, setIsMinor] = useState(existingClient?.isMinor || false);
  const [guardianName, setGuardianName] = useState(existingClient?.guardianName || '');
  const [guardianPhone, setGuardianPhone] = useState(existingClient?.guardianPhone || '');
  const [guardianRelation, setGuardianRelation] = useState(existingClient?.guardianRelation || '');
  const [heightCm, setHeightCm] = useState(String(existingClient?.heightCm || 172));
  const [weightKg, setWeightKg] = useState(String(existingClient?.weightKg || 72));
  const [fitnessGoal, setFitnessGoal] = useState(existingClient?.fitnessGoal || 'Strength & Conditioning');
  const [healthDeclarationSummary, setHealthDeclarationSummary] = useState(
    existingClient?.healthDeclarationSummary || 'No known cardiovascular or chronic medical restrictions.',
  );
  const [medicalHistory, setMedicalHistory] = useState('None');
  const [bloodPressure, setBloodPressure] = useState('Normal');
  const [allergies, setAllergies] = useState('None');
  const [photoUrl, setPhotoUrl] = useState(existingClient?.photoUrl || '');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [assignedTrainerId, setAssignedTrainerId] = useState(existingClient?.assignedTrainerId || '');

  // Step 2: Plan + Start Date (All 4 HiveFitness Packages: 1M, 3M, 6M, 12M)
  const allowedPlans = plans.filter(
    (p) =>
      p.isActive &&
      (p.durationType === 'monthly' ||
        p.durationType === 'three_month' ||
        p.durationType === 'six_month' ||
        p.durationType === 'yearly'),
  );
  const [selectedPlanId, setSelectedPlanId] = useState(allowedPlans[0]?.planId || '');
  const [startDate, setStartDate] = useState(existingStartDate || todayDateKey());

  // Step 3: Payment
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'upi' | 'razorpay_online'>(
    isClientSelf ? 'razorpay_online' : 'upi',
  );
  const [applyHiveDiscount, setApplyHiveDiscount] = useState(true);
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [pricing, setPricing] = useState({
    originalAmount: 0,
    discountPercent: 0,
    discountAmount: 0,
    finalAmount: 0,
  });
  const [rzpReady, setRzpReady] = useState(false);

  // Track persisted records across steps
  const [savedClient, setSavedClient] = useState<ClientProfile | null>(existingClient || null);
  const [savedMembershipId, setSavedMembershipId] = useState(existingMembershipId || '');
  const [savedPlanName, setSavedPlanName] = useState(existingPlanName || '');
  const [savedStartDate, setSavedStartDate] = useState(existingStartDate || startDate);
  const [savedExpiryDate, setSavedExpiryDate] = useState(existingExpiryDate || '');
  const [paymentConfirmed, setPaymentConfirmed] = useState(Boolean(existingPaymentCompleted));
  const [receiptNumber, setReceiptNumber] = useState('');

  // Step 4: Agreement Acceptance
  const [agreement, setAgreement] = useState<AgreementVersion>({
    agreementId: DEFAULT_AGREEMENT_ID,
    version: DEFAULT_AGREEMENT_VERSION,
    title: DEFAULT_AGREEMENT_TITLE,
    content: DEFAULT_AGREEMENT_CONTENT,
    requiresReacceptance: false,
    isActive: true,
    createdBy: 'system',
  });
  const [agreed, setAgreed] = useState(false);
  const [digitalSignature, setDigitalSignature] = useState('');

  // Step 5: Activation Results
  const [activationResult, setActivationResult] = useState<{
    memberCode: string;
    qrCodeToken: string;
    signedQr: string;
    acceptanceRecord: AgreementAcceptanceRecord;
    idCard?: PhysicalIdCard;
    client: ClientProfile;
  } | null>(null);

  const selectedPlan = allowedPlans.find((p) => p.planId === selectedPlanId) || allowedPlans[0];

  useEffect(() => {
    if (!selectedPlanId && allowedPlans[0]) {
      setSelectedPlanId(allowedPlans[0].planId);
    }
  }, [allowedPlans, selectedPlanId]);

  useEffect(() => {
    apiGetRazorpayStatus()
      .then((res) => {
        setRzpReady(res.configured);
        if (isClientSelf && !res.configured) {
          setPaymentMethod('upi');
        }
      })
      .catch(() => {
        setRzpReady(false);
        if (isClientSelf) {
          setPaymentMethod('upi');
        }
      });
    fetchActiveAgreementVersion()
      .then(setAgreement)
      .catch(() => {});
  }, [isClientSelf]);

  useEffect(() => {
    if (!selectedPlan) return;
    const eligible = selectedPlan.hiveAppDiscountEligible && applyHiveDiscount;
    apiCalculatePricing(selectedPlan.price, eligible, settings.hiveAppDiscountPercent)
      .then((res) => {
        setPricing(res);
        setPaidAmountInput(String(res.finalAmount));
      })
      .catch(() => {
        const disc = eligible
          ? Math.round((selectedPlan.price * settings.hiveAppDiscountPercent) / 100)
          : 0;
        const fin = Math.max(0, selectedPlan.price - disc);
        setPricing({
          originalAmount: selectedPlan.price,
          discountPercent: eligible ? settings.hiveAppDiscountPercent : 0,
          discountAmount: disc,
          finalAmount: fin,
        });
        setPaidAmountInput(String(fin));
      });
  }, [selectedPlan, applyHiveDiscount, settings.hiveAppDiscountPercent]);

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    setError(null);
    try {
      const url = await uploadMediaFile('member_photos', file);
      setPhotoUrl(url);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to upload member photo.');
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleStep1Submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const clientId = savedClient?.clientId || makeId('cli');
      const linkedUid = savedClient?.userId || prefillSelf?.uid || '';
      const selectedTrainer = trainers.find((t) => t.trainerId === assignedTrainerId);
      const qrCodeToken = savedClient?.qrCodeToken || generateQrSecretToken();

      const clientPayload: Omit<ClientProfile, 'createdAt' | 'updatedAt'> = {
        clientId,
        memberCode: savedClient?.memberCode || '',
        userId: linkedUid,
        fullName,
        dateOfBirth,
        gender,
        mobile,
        email: email.trim().toLowerCase(),
        address,
        emergencyContactName,
        emergencyContactPhone,
        isMinor,
        guardianName: isMinor ? guardianName : '',
        guardianPhone: isMinor ? guardianPhone : '',
        guardianRelation: isMinor ? guardianRelation : '',
        photoUrl,
        heightCm: Number(heightCm) || 170,
        weightKg: Number(weightKg) || 70,
        fitnessGoal,
        healthDeclarationSummary,
        assignedTrainerId: selectedTrainer?.trainerId || savedClient?.assignedTrainerId || '',
        assignedTrainerEmail: selectedTrainer?.email || savedClient?.assignedTrainerEmail || '',
        assignedTrainerName: selectedTrainer?.fullName || savedClient?.assignedTrainerName || '',
        qrCodeToken,
        // Entry credentials remain OFF until Payment + Agreement Acceptance!
        qrActive: false,
        mobileVerificationActive: false,
        agreementAccepted: Boolean(savedClient?.agreementAccepted),
        acceptedAgreementId: savedClient?.acceptedAgreementId || '',
        acceptedAgreementVersion: savedClient?.acceptedAgreementVersion || '',
        agreementAcceptedAt: savedClient?.agreementAcceptedAt || '',
        entryAccessActive: false,
        currentPlanName: savedClient?.currentPlanName || '',
        membershipStartDate: savedClient?.membershipStartDate || '',
        membershipExpiryDate: savedClient?.membershipExpiryDate || '',
        paymentStatus: savedClient?.paymentStatus || 'unpaid',
        membershipStatus: savedClient?.membershipStatus || 'pending',
      };

      const medicalPayload: Omit<MedicalRecord, 'createdAt' | 'updatedAt'> = {
        clientId,
        userId: linkedUid,
        assignedTrainerEmail: clientPayload.assignedTrainerEmail,
        medicalHistory,
        cardiovascularConditions: 'None reported',
        bloodPressure,
        diabetes: 'No',
        asthma: 'No',
        thyroidConditions: 'No',
        pcos: 'N/A',
        previousInjuries: 'None',
        allergies,
        updatedBy: currentUserId,
      };

      await saveClientAndMedical({
        client: clientPayload,
        medical: medicalPayload,
        isNew: !savedClient,
        actorRole: currentUserRole,
      });

      setSavedClient(clientPayload);
      setStep(2);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save registration.');
    } finally {
      setBusy(false);
    }
  }

  async function recordPaymentStep(params: {
    method: 'cash' | 'upi' | 'razorpay_online';
    paidAmount: number;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    txRef?: string;
  }) {
    if (!savedClient || !selectedPlan) return;
    const endDate = addDaysToDateKey(startDate, selectedPlan.durationDays);
    const membershipId = makeId('mem');
    const balanceAfter = Math.max(0, Math.round((pricing.finalAmount - params.paidAmount) * 100) / 100);
    const rcp = `HF-${Date.now().toString().slice(-6)}`;
    const isCompleted = balanceAfter <= 0;

    await recordMembershipAndPayment({
      membership: {
        membershipId,
        clientId: savedClient.clientId,
        memberCode: savedClient.memberCode || '',
        userId: savedClient.userId || '',
        clientName: savedClient.fullName,
        planId: selectedPlan.planId,
        planName: selectedPlan.name,
        startDate,
        endDate,
        status: 'pending', // Remains pending until Digital Membership Agreement is accepted!
        originalPrice: pricing.originalAmount,
        discountAmount: pricing.discountAmount,
        finalAmount: pricing.finalAmount,
        paidAmount: params.paidAmount,
        balanceDue: balanceAfter,
      },
      payment: {
        receiptNumber: rcp,
        transactionRef: params.txRef || params.razorpayPaymentId || '',
        clientId: savedClient.clientId,
        memberCode: savedClient.memberCode || '',
        userId: savedClient.userId || '',
        clientName: savedClient.fullName,
        paymentMethod: params.method,
        originalAmount: pricing.originalAmount,
        discountPercent: pricing.discountPercent,
        discountAmount: pricing.discountAmount,
        finalAmount: pricing.finalAmount,
        paidAmount: params.paidAmount,
        balanceAfter,
        status: isCompleted ? 'completed' : 'pending',
        hiveAppDiscountApplied: pricing.discountPercent > 0,
        razorpayOrderId: params.razorpayOrderId || '',
        razorpayPaymentId: params.razorpayPaymentId || '',
        notes: paymentNotes,
        recordedBy: currentUserId,
        dateKey: todayDateKey(),
      },
      clientAgreementAccepted: false,
      updateClientMembershipStatus: true,
      sendNotification: true,
    });

    setSavedMembershipId(membershipId);
    setSavedPlanName(selectedPlan.name);
    setSavedStartDate(startDate);
    setSavedExpiryDate(endDate);
    setPaymentConfirmed(isCompleted);
    setReceiptNumber(rcp);
    setSavedClient({
      ...savedClient,
      currentPlanName: selectedPlan.name,
      membershipStartDate: startDate,
      membershipExpiryDate: endDate,
      paymentStatus: isCompleted ? 'completed' : 'pending',
    });
    setAgreed(false); // Always starts unchecked!
    setStep(4);
  }

  async function handleStep3Payment(e: React.FormEvent) {
    e.preventDefault();
    if (!savedClient || !selectedPlan) return;
    setBusy(true);
    setError(null);
    try {
      if (paymentMethod === 'razorpay_online') {
        const order = await apiCreateRazorpayOrder({
          originalAmount: selectedPlan.price,
          applyHiveDiscount: selectedPlan.hiveAppDiscountEligible && applyHiveDiscount,
          discountPercent: settings.hiveAppDiscountPercent,
          currency: settings.currencyCode,
          receipt: `HF_${Date.now()}`,
          notes: {
            clientId: savedClient.clientId,
            planId: selectedPlan.planId,
          },
        });

        if (!window.Razorpay) {
          throw new Error('Razorpay Checkout script unavailable. Verify network connection.');
        }

        const rzp = new window.Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          name: settings.gymName || 'HiveFitness',
          description: `${selectedPlan.name} Membership`,
          order_id: order.orderId,
          prefill: {
            name: savedClient.fullName,
            email: savedClient.email,
            contact: savedClient.mobile,
          },
          theme: { color: '#D4AF37' },
          handler: async (response: {
            razorpay_order_id: string;
            razorpay_payment_id: string;
            razorpay_signature: string;
          }) => {
            try {
              const verified = await apiVerifyRazorpayPayment(response);
              if (!verified.verified) {
                setError('Razorpay payment signature verification failed.');
                setBusy(false);
                return;
              }
              await recordPaymentStep({
                method: 'razorpay_online',
                paidAmount: order.pricing.finalAmount,
                razorpayOrderId: verified.razorpayOrderId,
                razorpayPaymentId: verified.razorpayPaymentId,
              });
              setBusy(false);
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : 'Payment save failed.');
              setBusy(false);
            }
          },
          modal: { ondismiss: () => setBusy(false) },
        });
        rzp.open();
        return;
      }

      const paidVal = isClientSelf
        ? 0
        : Math.min(pricing.finalAmount, Math.max(0, Number(paidAmountInput) || 0));
      await recordPaymentStep({
        method: paymentMethod,
        paidAmount: paidVal,
        txRef: isClientSelf ? '' : transactionRef,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Payment recording failed.');
    } finally {
      if (paymentMethod !== 'razorpay_online') setBusy(false);
    }
  }

  async function handleStep4AcceptAgreement(e: React.FormEvent) {
    e.preventDefault();
    if (!savedClient) return;
    setBusy(true);
    setError(null);
    try {
      const result = await activateMemberWithAgreement({
        client: savedClient,
        membershipId: savedMembershipId || undefined,
        membershipPlanName: savedPlanName || selectedPlan?.name || savedClient.currentPlanName || 'Monthly Membership',
        startDate: savedStartDate || savedClient.membershipStartDate || todayDateKey(),
        expiryDate: savedExpiryDate || savedClient.membershipExpiryDate || addDaysToDateKey(todayDateKey(), 30),
        paymentConfirmed,
        agreement,
        digitalSignature,
        agreed,
        actorUid: currentUserId,
        actorRole: currentUserRole,
        issueIdCard: true,
      });

      const updatedClient: ClientProfile = {
        ...savedClient,
        memberCode: result.memberCode,
        qrCodeToken: result.qrCodeToken,
        qrActive: paymentConfirmed,
        mobileVerificationActive: paymentConfirmed,
        agreementAccepted: true,
        acceptedAgreementId: agreement.agreementId,
        acceptedAgreementVersion: agreement.version,
        agreementAcceptedAt: result.acceptanceRecord.serverTimestampUtc,
        entryAccessActive: paymentConfirmed,
        membershipStatus: paymentConfirmed ? 'active' : 'pending',
      };

      let signedQr = `HF-TOKEN:${updatedClient.clientId}:${result.qrCodeToken}`;
      if (paymentConfirmed) {
        const signed = await apiSignQr(updatedClient.clientId, result.qrCodeToken).catch(() => null);
        if (signed) signedQr = signed.signedPayload;
      }

      setActivationResult({
        memberCode: result.memberCode,
        qrCodeToken: result.qrCodeToken,
        signedQr,
        acceptanceRecord: result.acceptanceRecord,
        idCard: result.idCard,
        client: updatedClient,
      });
      await onCompleted();
      setStep(5);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to activate membership.');
    } finally {
      setBusy(false);
    }
  }

  const stepsMeta = [
    { n: 1, label: 'Registration', icon: UserPlus },
    { n: 2, label: 'Plan & Start', icon: Sparkles },
    { n: 3, label: 'Payment', icon: CreditCard },
    { n: 4, label: 'Agreement', icon: FileSignature },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-3xl bg-[#0F1014] border border-[#272932] rounded-t-3xl sm:rounded-2xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#1E2028] flex items-center justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-bold text-[#F4F5F7]">
              HiveFitness · Member Onboarding &amp; Activation
            </h3>
            <p className="text-xs text-[#8D95A3]">
              Registration → Plan Selection → Payment Confirmation → Digital Agreement → Access Activation
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] hover:text-[#F4F5F7] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stepper Bar */}
        {step < 5 && (
          <div className="px-6 py-3 bg-[#090A0D] border-b border-[#1E2028] grid grid-cols-4 gap-2">
            {stepsMeta.map((s) => {
              const Icon = s.icon;
              const active = step === s.n;
              const completed = step > s.n;
              return (
                <div
                  key={s.n}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium ${
                    active
                      ? 'bg-[#171921] border-[#D4AF37]/50 text-[#E6C667]'
                      : completed
                        ? 'bg-[#0F2417] border-[#166534] text-[#86EFAC]'
                        : 'bg-[#070709] border-[#1E2028] text-[#7D8594]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {s.n}. {s.label}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {error && (
            <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3 leading-relaxed">
              {error}
            </div>
          )}

          {/* STEP 1: MEMBER REGISTRATION */}
          {step === 1 && (
            <form onSubmit={handleStep1Submit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Full Name *</span>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Aarav Sharma"
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Mobile Number *</span>
                  <input
                    type="tel"
                    required
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Email Address (Optional)</span>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="member@example.com"
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Date of Birth *</span>
                  <input
                    type="date"
                    required
                    value={dateOfBirth}
                    onChange={(e) => setDateOfBirth(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Gender (Optional)</span>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value as ClientProfile['gender'])}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  >
                    <option value="prefer_not_to_say">Prefer not to say</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                    <option value="other">Other</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Address *</span>
                  <input
                    type="text"
                    required
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Street, Area, City"
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Emergency Contact Name *</span>
                  <input
                    type="text"
                    required
                    value={emergencyContactName}
                    onChange={(e) => setEmergencyContactName(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Emergency Contact Number *</span>
                  <input
                    type="tel"
                    required
                    value={emergencyContactPhone}
                    onChange={(e) => setEmergencyContactPhone(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
              </div>

              {/* Photo & Minor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#1E2028]">
                <div className="space-y-1.5">
                  <span className="text-xs text-[#C0C5CE]">Member Photo (for Physical ID Card)</span>
                  <div className="flex items-center gap-3">
                    {photoUrl ? (
                      <img
                        src={photoUrl}
                        alt="Member"
                        className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/40"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-[#070709] border border-[#272932] flex items-center justify-center text-xs text-[#7D8594]">
                        ID
                      </div>
                    )}
                    <label className="min-h-[40px] px-3 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-medium text-[#C0C5CE] inline-flex items-center gap-2 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{uploadingPhoto ? 'Uploading...' : 'Upload Photo'}</span>
                      <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
                    </label>
                  </div>
                </div>

                <div className="flex items-center">
                  <label className="flex items-center gap-2.5 text-xs text-[#C0C5CE] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMinor}
                      onChange={(e) => setIsMinor(e.target.checked)}
                      className="w-4 h-4 accent-[#D4AF37]"
                    />
                    <span>Minor Registration (Under 18 — Guardian required)</span>
                  </label>
                </div>
              </div>

              {isMinor && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-[#090A0D] border border-[#22242D] rounded-xl p-4">
                  <input
                    type="text"
                    required
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Guardian Name *"
                    className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                  <input
                    type="tel"
                    required
                    value={guardianPhone}
                    onChange={(e) => setGuardianPhone(e.target.value)}
                    placeholder="Guardian Phone *"
                    className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                  <input
                    type="text"
                    required
                    value={guardianRelation}
                    onChange={(e) => setGuardianRelation(e.target.value)}
                    placeholder="Relationship *"
                    className="min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </div>
              )}

              {/* Health Declaration & Fitness Baseline */}
              <div className="space-y-3 pt-2 border-t border-[#1E2028]">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                    Relevant Health Declaration &amp; Baseline
                  </h4>
                  <span className="font-mono tabular-nums text-xs text-[#E6C667]">
                    BMI: {calculateBmi(Number(weightKg) || 0, Number(heightCm) || 0)}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Height (cm)</span>
                    <input
                      type="number"
                      required
                      min={50}
                      max={280}
                      value={heightCm}
                      onChange={(e) => setHeightCm(e.target.value)}
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Weight (kg)</span>
                    <input
                      type="number"
                      required
                      min={15}
                      max={350}
                      value={weightKg}
                      onChange={(e) => setWeightKg(e.target.value)}
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Blood Pressure</span>
                    <input
                      type="text"
                      value={bloodPressure}
                      onChange={(e) => setBloodPressure(e.target.value)}
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Allergies</span>
                    <input
                      type="text"
                      value={allergies}
                      onChange={(e) => setAllergies(e.target.value)}
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Fitness Goal *</span>
                    <input
                      type="text"
                      required
                      value={fitnessGoal}
                      onChange={(e) => setFitnessGoal(e.target.value)}
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                    />
                  </label>
                  {!isClientSelf && (
                    <label className="block space-y-1">
                      <span className="text-xs text-[#C0C5CE]">Assign Coach / Trainer</span>
                      <select
                        value={assignedTrainerId}
                        onChange={(e) => setAssignedTrainerId(e.target.value)}
                        className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                      >
                        <option value="">Unassigned</option>
                        {trainers.map((t) => (
                          <option key={t.trainerId} value={t.trainerId}>
                            {t.fullName} ({t.specialization})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Health &amp; Medical Declaration *</span>
                  <textarea
                    rows={2}
                    required
                    value={healthDeclarationSummary}
                    onChange={(e) => {
                      setHealthDeclarationSummary(e.target.value);
                      setMedicalHistory(e.target.value);
                    }}
                    placeholder="Declare cardiovascular conditions, diabetes, asthma, thyroid, PCOS, or injuries..."
                    className="w-full bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                  />
                </label>
              </div>

              <div className="flex justify-end gap-3 pt-2 border-t border-[#1E2028]">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] text-xs font-medium text-[#C0C5CE] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-6 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-sm font-semibold cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save & Select Membership Plan →'}
                </button>
              </div>
            </form>
          )}

          {/* STEP 2: SELECT ONE OF THE THREE MEMBERSHIP PLANS */}
          {step === 2 && (
            <div className="space-y-5">
              <div className="space-y-1">
                <h4 className="font-display text-base font-bold text-[#F4F5F7]">
                  Select Membership Package (1M · 3M · 6M · 12M)
                </h4>
                <p className="text-xs text-[#8D95A3]">
                  HiveFitness offers Monthly, 3-Month, 6-Month, and Yearly packages. Entry verification activates after payment confirmation and agreement acceptance.
                </p>
              </div>

              {allowedPlans.length === 0 ? (
                <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl p-4">
                  No active packages found. Ask Admin to configure Membership Packages.
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {allowedPlans.map((p) => {
                    const selected = p.planId === selectedPlan?.planId;
                    return (
                      <button
                        key={p.planId}
                        type="button"
                        onClick={() => setSelectedPlanId(p.planId)}
                        className={`p-4 rounded-2xl border text-left space-y-2 transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#171921] border-[#D4AF37] ring-1 ring-[#D4AF37]/40'
                            : 'bg-[#070709] border-[#22242D] hover:border-[#3A3D4B]'
                        }`}
                      >
                        <div className="text-[11px] uppercase tracking-wider text-[#D4AF37] font-semibold">
                          {p.durationDays} Days
                        </div>
                        <div className="font-display text-base font-bold text-[#F4F5F7]">{p.name}</div>
                        <div className="font-mono tabular-nums text-xl font-bold text-[#E6C667]">
                          {settings.currencyCode} {p.price}
                        </div>
                        <p className="text-xs text-[#9AA1AE] leading-relaxed">{p.description}</p>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="grid sm:grid-cols-2 gap-4 bg-[#090A0D] border border-[#1E2028] rounded-xl p-4">
                <label className="block space-y-1">
                  <span className="text-xs text-[#C0C5CE]">Membership Start Date *</span>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                  />
                </label>
                <div className="space-y-1 flex flex-col justify-center">
                  <span className="text-xs text-[#8D95A3]">Calculated Expiry Date</span>
                  <div className="font-mono tabular-nums text-base font-semibold text-[#E6C667]">
                    {selectedPlan ? addDaysToDateKey(startDate, selectedPlan.durationDays) : '—'}
                  </div>
                </div>
              </div>

              <div className="flex justify-between pt-2 border-t border-[#1E2028]">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] text-xs font-medium text-[#C0C5CE] cursor-pointer"
                >
                  ← Back
                </button>
                <button
                  type="button"
                  disabled={!selectedPlan}
                  onClick={() => setStep(3)}
                  className="min-h-[44px] px-6 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  Continue to Payment →
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: PAYMENT CONFIRMATION */}
          {step === 3 && selectedPlan && savedClient && (
            <form onSubmit={handleStep3Payment} className="space-y-4">
              <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="text-[#8D95A3]">Member</div>
                  <div className="font-semibold text-[#F4F5F7] text-sm">{savedClient.fullName}</div>
                </div>
                <div>
                  <div className="text-[#8D95A3]">Selected Plan</div>
                  <div className="font-semibold text-[#E6C667] text-sm">{selectedPlan.name}</div>
                </div>
                <div>
                  <div className="text-[#8D95A3]">Validity</div>
                  <div className="font-mono tabular-nums text-[#F4F5F7]">
                    {startDate} → {addDaysToDateKey(startDate, selectedPlan.durationDays)}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-[#C0C5CE]">Payment Method</span>
                <div className="grid grid-cols-3 gap-2">
                  {(['cash', 'upi', 'razorpay_online'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                        paymentMethod === m
                          ? 'bg-[#1A1C24] border-[#D4AF37]/50 text-[#E6C667]'
                          : 'bg-[#070709] border-[#22242D] text-[#A0A7B4]'
                      }`}
                    >
                      {m === 'cash'
                        ? isClientSelf
                          ? 'Cash (At Reception)'
                          : 'Cash'
                        : m === 'upi'
                          ? isClientSelf
                            ? 'UPI (At Reception)'
                            : 'UPI'
                          : 'Online Payment'}
                    </button>
                  ))}
                </div>
              </div>

              {selectedPlan.hiveAppDiscountEligible && (
                <label className="flex items-center gap-3 p-3.5 rounded-xl bg-[#15130C] border border-[#D4AF37]/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={applyHiveDiscount}
                    onChange={(e) => setApplyHiveDiscount(e.target.checked)}
                    className="w-4 h-4 accent-[#D4AF37]"
                  />
                  <div className="flex-1 text-xs">
                    <div className="font-semibold text-[#E6C667]">
                      Apply HiveFitness App Discount ({settings.hiveAppDiscountPercent}% OFF)
                    </div>
                  </div>
                </label>
              )}

              <div className="bg-[#070709] border border-[#1E2028] rounded-xl p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#8D95A3]">Plan Fee</span>
                  <span className="font-mono tabular-nums text-[#F4F5F7]">
                    {settings.currencyCode} {pricing.originalAmount.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#8D95A3]">Discount ({pricing.discountPercent}%)</span>
                  <span className="font-mono tabular-nums text-[#86EFAC]">
                    -{settings.currencyCode} {pricing.discountAmount.toFixed(2)}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-[#1E2028] text-sm font-semibold">
                  <span className="text-[#F4F5F7]">Final Payable</span>
                  <span className="font-mono tabular-nums text-[#E6C667]">
                    {settings.currencyCode} {pricing.finalAmount.toFixed(2)}
                  </span>
                </div>
              </div>

              {paymentMethod !== 'razorpay_online' && !isClientSelf && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Amount Paid Now *</span>
                    <input
                      type="number"
                      required
                      min={0}
                      max={pricing.finalAmount}
                      step="0.01"
                      value={paidAmountInput}
                      onChange={(e) => setPaidAmountInput(e.target.value)}
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Transaction Reference</span>
                    <input
                      type="text"
                      value={transactionRef}
                      onChange={(e) => setTransactionRef(e.target.value)}
                      placeholder="UPI UTR / Cash slip #"
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-xs text-[#C0C5CE]">Notes</span>
                    <input
                      type="text"
                      value={paymentNotes}
                      onChange={(e) => setPaymentNotes(e.target.value)}
                      placeholder="Optional"
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                    />
                  </label>
                </div>
              )}

              {paymentMethod !== 'razorpay_online' && isClientSelf && (
                <div className="text-xs text-[#FCD34D] bg-[#1E1A0D] border border-[#D4AF37]/30 rounded-xl px-4 py-3 leading-relaxed">
                  Your membership request will be saved as <strong>Pending Payment Verification</strong>. You can review and sign the Membership Agreement next, and Reception Staff will unlock your QR Pass and Physical ID Card once {paymentMethod.toUpperCase()} payment is confirmed at the desk.
                </div>
              )}

              {paymentMethod === 'razorpay_online' && !rzpReady && (
                <div className="text-xs text-[#FCD34D] bg-[#1E1A0D] border border-[#D4AF37]/30 rounded-xl px-4 py-3 leading-relaxed">
                  Online Razorpay checkout requires server API keys (`RAZORPAY_KEY_ID` &amp; `RAZORPAY_KEY_SECRET`). Select <strong>Cash (At Reception)</strong> or <strong>UPI (At Reception)</strong> to continue onboarding and pay at reception.
                </div>
              )}

              <div className="flex justify-between pt-2 border-t border-[#1E2028]">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] text-xs font-medium text-[#C0C5CE] cursor-pointer"
                >
                  ← Back
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-6 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-sm font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {busy
                    ? 'Confirming Payment...'
                    : 'Confirm Payment & Proceed to Agreement →'}
                </button>
              </div>
            </form>
          )}

          {/* STEP 4: HIGH FITNESS DIGITAL MEMBERSHIP AGREEMENT */}
          {step === 4 && savedClient && (
            <form onSubmit={handleStep4AcceptAgreement} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#090A0D] border border-[#D4AF37]/30 rounded-xl px-4 py-3 text-xs">
                <div>
                  <span className="text-[#8D95A3]">Agreement: </span>
                  <strong className="text-[#E6C667]">{agreement.version}</strong>
                  <span className="text-[#8D95A3]"> · {agreement.title}</span>
                </div>
                {receiptNumber && (
                  <span className="font-mono text-[#86EFAC]">Receipt: {receiptNumber}</span>
                )}
              </div>

              {!paymentConfirmed && (
                <div className="text-xs text-[#FCD34D] bg-[#1E1A0D] border border-[#D4AF37]/40 rounded-xl px-4 py-3">
                  Note: Payment balance is currently pending. Accepting the agreement saves your legal record, while QR, Mobile OTP, and Gym Entry remain locked until full payment is confirmed.
                </div>
              )}

              {/* Scrollable Complete Agreement Content */}
              <div className="bg-[#070709] border border-[#272932] rounded-xl p-4 max-h-64 overflow-y-auto text-xs text-[#C0C5CE] whitespace-pre-wrap leading-relaxed font-sans">
                {agreement.content}
              </div>

              {/* Digital Signature Field */}
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-[#F4F5F7]">
                  Digital Signature (Type your full legal name to sign) *
                </span>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={digitalSignature}
                  onChange={(e) => setDigitalSignature(e.target.value)}
                  placeholder={savedClient.fullName}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#D4AF37]/40 rounded-xl px-3.5 py-2 text-base font-serif italic text-[#E6C667] focus:outline-none focus:border-[#D4AF37]"
                />
              </label>

              {/* Mandatory Unchecked I Agree Checkbox */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#090A0D] border border-[#272932] cursor-pointer">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-[#D4AF37]"
                />
                <span className="text-xs text-[#F4F5F7] leading-relaxed">
                  <strong>I Agree</strong> — I have read and accept the complete HiveFitness Membership Agreement ({agreement.version}), including the Non-Refundable Payment Policy, Health &amp; Fitness Declaration, Safety &amp; Liability, and Privacy/CCTV terms. I understand an immutable digital acceptance record (IST date/time, UTC timestamp, and electronic signature) will be permanently saved.
                </span>
              </label>

              <button
                type="submit"
                disabled={busy || !agreed || digitalSignature.trim().length < 2}
                className="w-full min-h-[48px] py-3 px-5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm disabled:opacity-45 cursor-pointer flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>{busy ? 'Activating Member Credentials...' : 'Accept & Continue'}</span>
              </button>
            </form>
          )}

          {/* STEP 5: ACTIVATION COMPLETE SUMMARY */}
          {step === 5 && activationResult && (
            <div className="space-y-5 text-center">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#0F2417] border border-[#166534] flex items-center justify-center text-[#86EFAC]">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div className="space-y-1">
                <div className="text-xs font-semibold uppercase tracking-widest text-[#D4AF37]">
                  HiveFitness Membership Activated
                </div>
                <h4 className="font-display text-2xl font-bold text-[#F4F5F7]">
                  {activationResult.client.fullName}
                </h4>
                <div className="font-mono tabular-nums text-base font-bold text-[#E6C667]">
                  Member ID: {activationResult.memberCode}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-4 text-left">
                <div className="bg-[#090A0D] border border-[#1E2028] rounded-2xl p-4 space-y-2 text-xs">
                  <div className="font-semibold text-[#D4AF37] uppercase tracking-wider">
                    Digital Acceptance Record
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8D95A3]">Acceptance ID</span>
                    <span className="font-mono text-[#F4F5F7]">{activationResult.acceptanceRecord.acceptanceId}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8D95A3]">Version</span>
                    <span className="font-mono text-[#F4F5F7]">{activationResult.acceptanceRecord.agreementVersion}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8D95A3]">IST Date &amp; Time</span>
                    <span className="font-mono tabular-nums text-[#F4F5F7]">
                      {activationResult.acceptanceRecord.acceptanceDateIST} · {activationResult.acceptanceRecord.acceptanceTimeIST}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8D95A3]">Mobile OTP Verification</span>
                    <span className={activationResult.client.mobileVerificationActive ? 'text-[#86EFAC] font-semibold' : 'text-[#FCD34D]'}>
                      {activationResult.client.mobileVerificationActive ? 'ACTIVE' : 'LOCKED (PAYMENT PENDING)'}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8D95A3]">Gym Entry Access</span>
                    <span className={activationResult.client.entryAccessActive ? 'text-[#86EFAC] font-semibold' : 'text-[#FCD34D]'}>
                      {activationResult.client.entryAccessActive ? 'ENTRY ALLOWED' : 'PAYMENT PENDING'}
                    </span>
                  </div>
                </div>

                <div className="bg-[#090A0D] border border-[#1E2028] rounded-2xl p-4 flex flex-col items-center justify-center space-y-2">
                  {activationResult.client.qrActive ? (
                    <>
                      <div className="bg-white p-2.5 rounded-xl">
                        <QRCodeSVG value={activationResult.signedQr} size={110} level="M" />
                      </div>
                      <span className="text-[11px] font-medium text-[#86EFAC]">QR Entry Pass Active</span>
                    </>
                  ) : (
                    <span className="text-xs text-[#FCD34D] text-center">
                      QR Pass remains locked until full payment confirmation.
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap justify-center gap-3 pt-2">
                {activationResult.idCard && onOpenIdCard && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenIdCard(activationResult.idCard!, activationResult.client);
                      onClose();
                    }}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#171921] border border-[#D4AF37]/50 text-[#E6C667] text-xs font-semibold flex items-center gap-2 cursor-pointer"
                  >
                    <IdCard className="w-4 h-4" />
                    <span>View &amp; Print Physical ID Card</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-sm font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
