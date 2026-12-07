import { useEffect, useState } from 'react';
import { CreditCard, ShieldAlert, Sparkles, Tag, X } from 'lucide-react';
import {
  apiCalculatePricing,
  apiCreateRazorpayOrder,
  apiGetRazorpayStatus,
  apiVerifyRazorpayPayment,
} from '../../lib/api';
import {
  addDaysToDateKey,
  makeId,
  recordMembershipAndPayment,
  todayDateKey,
} from '../../lib/hiveService';
import {
  type AppSettings,
  type ClientProfile,
  type DiscountOffer,
  type MembershipPlan,
  type UserRole,
} from '../../types/hive';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void;
    };
  }
}

interface PaymentCheckoutModalProps {
  currentUserId: string;
  currentUserRole: UserRole;
  clients: ClientProfile[];
  plans: MembershipPlan[];
  offers?: DiscountOffer[];
  settings: AppSettings;
  preselectedClient?: ClientProfile | null;
  preselectedPlanId?: string;
  onClose: () => void;
  onCompleted: () => Promise<void>;
}

export function PaymentCheckoutModal({
  currentUserId,
  currentUserRole,
  clients,
  plans,
  offers = [],
  settings,
  preselectedClient,
  preselectedPlanId,
  onClose,
  onCompleted,
}: PaymentCheckoutModalProps) {
  const isClientSelf = currentUserRole === 'client';
  const [clientId, setClientId] = useState(
    preselectedClient?.clientId || clients[0]?.clientId || '',
  );
  const [planId, setPlanId] = useState(preselectedPlanId || plans[0]?.planId || '');
  const [startDate, setStartDate] = useState(todayDateKey());
  const [paymentMethod, setPaymentMethod] = useState<
    'cash' | 'upi' | 'card' | 'razorpay_online'
  >(isClientSelf ? 'upi' : 'upi');
  const [applyHiveDiscount, setApplyHiveDiscount] = useState(true);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [nonRefundableAck, setNonRefundableAck] = useState(false);
  const [paidAmountInput, setPaidAmountInput] = useState('');
  const [transactionRef, setTransactionRef] = useState('');
  const [notes, setNotes] = useState('');

  const [pricing, setPricing] = useState({
    originalAmount: 0,
    discountPercent: 0,
    discountAmount: 0,
    finalAmount: 0,
  });
  const [rzpReady, setRzpReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedPlan = plans.find((p) => p.planId === planId);
  const selectedClient = clients.find((c) => c.clientId === clientId);

  const matchedOffer = offers.find(
    (o) =>
      o.isActive &&
      o.code.toUpperCase() === promoCodeInput.trim().toUpperCase() &&
      (!o.applicablePlanIds?.length || (selectedPlan && o.applicablePlanIds.includes(selectedPlan.planId))),
  );

  useEffect(() => {
    apiGetRazorpayStatus()
      .then((res) => setRzpReady(res.configured))
      .catch(() => setRzpReady(false));
  }, []);

  useEffect(() => {
    if (!selectedPlan) return;
    const basePct =
      selectedPlan.hiveAppDiscountEligible && applyHiveDiscount
        ? settings.hiveAppDiscountPercent
        : 0;
    const effectivePct = matchedOffer
      ? Math.max(basePct, matchedOffer.discountPercent)
      : basePct;

    apiCalculatePricing(selectedPlan.price, effectivePct > 0, effectivePct)
      .then((res) => {
        setPricing(res);
        setPaidAmountInput(String(res.finalAmount));
      })
      .catch(() => {
        const disc =
          effectivePct > 0 ? Math.round((selectedPlan.price * effectivePct) / 100) : 0;
        const fin = Math.max(0, selectedPlan.price - disc);
        setPricing({
          originalAmount: selectedPlan.price,
          discountPercent: effectivePct,
          discountAmount: disc,
          finalAmount: fin,
        });
        setPaidAmountInput(String(fin));
      });
  }, [selectedPlan, applyHiveDiscount, settings.hiveAppDiscountPercent, matchedOffer]);

  async function finalizeFirestoreRecords(params: {
    method: 'cash' | 'upi' | 'card' | 'razorpay_online';
    paidAmount: number;
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    txRef?: string;
  }) {
    if (!selectedClient || !selectedPlan) return;
    const endDate = addDaysToDateKey(startDate, selectedPlan.durationDays);
    const membershipId = makeId('mem');
    const balanceAfter = Math.max(
      0,
      Math.round((pricing.finalAmount - params.paidAmount) * 100) / 100,
    );
    const receiptNumber = `HF-${Date.now().toString().slice(-6)}`;
    const clientApproved = Boolean(
      selectedClient.agreementAccepted || selectedClient.termsAccepted,
    );

    await recordMembershipAndPayment({
      membership: {
        membershipId,
        clientId: selectedClient.clientId,
        memberCode: selectedClient.memberCode || '',
        userId: selectedClient.userId || '',
        clientName: selectedClient.fullName,
        planId: selectedPlan.planId,
        planName: selectedPlan.name,
        startDate,
        endDate,
        status: balanceAfter <= 0 && clientApproved ? 'active' : 'pending',
        originalPrice: pricing.originalAmount,
        discountAmount: pricing.discountAmount,
        finalAmount: pricing.finalAmount,
        paidAmount: params.paidAmount,
        balanceDue: balanceAfter,
      },
      payment: {
        receiptNumber,
        transactionRef: params.txRef || params.razorpayPaymentId || '',
        clientId: selectedClient.clientId,
        memberCode: selectedClient.memberCode || '',
        userId: selectedClient.userId || '',
        clientName: selectedClient.fullName,
        paymentMethod: params.method,
        originalAmount: pricing.originalAmount,
        discountPercent: pricing.discountPercent,
        discountAmount: pricing.discountAmount,
        finalAmount: pricing.finalAmount,
        paidAmount: params.paidAmount,
        balanceAfter,
        status: balanceAfter <= 0 ? 'completed' : 'pending',
        hiveAppDiscountApplied: pricing.discountPercent > 0,
        promoCode: matchedOffer?.code || '',
        razorpayOrderId: params.razorpayOrderId || '',
        razorpayPaymentId: params.razorpayPaymentId || '',
        notes,
        recordedBy: currentUserId,
        dateKey: todayDateKey(),
      },
      clientAgreementAccepted: clientApproved,
      updateClientMembershipStatus: !isClientSelf || params.method === 'razorpay_online',
      sendNotification: true,
    });

    await onCompleted();
    onClose();
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClient || !selectedPlan) {
      setError('Select a member and membership package.');
      return;
    }
    if (!nonRefundableAck) {
      setError(
        'Please acknowledge the non-refundable payment policy before completing payment.',
      );
      return;
    }

    setBusy(true);
    setError(null);

    try {
      if (paymentMethod === 'razorpay_online' || paymentMethod === 'card') {
        if (!rzpReady) {
          throw new Error(
            'Online Card/Gateway checkout requires live gateway API credentials (`RAZORPAY_KEY_ID`). Please use UPI or pay at reception.',
          );
        }

        const order = await apiCreateRazorpayOrder({
          originalAmount: selectedPlan.price,
          applyHiveDiscount: pricing.discountPercent > 0,
          discountPercent: pricing.discountPercent,
          currency: settings.currencyCode,
          receipt: `HF_${Date.now()}`,
          notes: {
            clientId: selectedClient.clientId,
            planId: selectedPlan.planId,
            promoCode: matchedOffer?.code || '',
          },
        });

        if (!window.Razorpay) {
          throw new Error('Payment gateway script failed to load. Check network access.');
        }

        const rzp = new window.Razorpay({
          key: order.keyId,
          amount: order.amount,
          currency: order.currency,
          name: settings.gymName || 'HiveFitness',
          description: `${selectedPlan.name} (${order.pricing.discountPercent}% Discount)`,
          order_id: order.orderId,
          prefill: {
            name: selectedClient.fullName,
            email: selectedClient.email,
            contact: selectedClient.mobile,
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
                setError('Payment signature could not be verified.');
                setBusy(false);
                return;
              }
              await finalizeFirestoreRecords({
                method: paymentMethod,
                paidAmount: order.pricing.finalAmount,
                razorpayOrderId: verified.razorpayOrderId,
                razorpayPaymentId: verified.razorpayPaymentId,
              });
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : 'Payment recording failed.');
              setBusy(false);
            }
          },
          modal: {
            ondismiss: () => setBusy(false),
          },
        });
        rzp.open();
        return;
      }

      if (isClientSelf && paymentMethod === 'upi' && transactionRef.trim().length < 6) {
        throw new Error('Please enter your valid UPI UTR / Transaction Reference ID after paying via UPI.');
      }

      const paidVal = isClientSelf
        ? 0 // Client-submitted manual UPI waits for Admin verification of UTR
        : Math.min(pricing.finalAmount, Math.max(0, Number(paidAmountInput) || 0));

      await finalizeFirestoreRecords({
        method: paymentMethod,
        paidAmount: paidVal,
        txRef: transactionRef,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Payment processing failed.');
      setBusy(false);
    }
  }

  const upiPayUri = settings.upiId
    ? `upi://pay?pa=${encodeURIComponent(settings.upiId)}&pn=${encodeURIComponent(
        settings.upiMerchantName || settings.gymName || 'HiveFitness',
      )}&am=${pricing.finalAmount}&cu=${encodeURIComponent(settings.currencyCode || 'INR')}&tn=${encodeURIComponent(
        `HiveFitness ${selectedPlan?.name || ''}`,
      )}`
    : '';

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-lg bg-[#0F1014] border border-[#272932] rounded-t-3xl sm:rounded-2xl overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-[#1E2028] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CreditCard className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="font-display text-lg font-semibold text-[#F4F5F7]">
              HiveFitness · Membership Billing &amp; Renewal
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[85vh] overflow-y-auto">
          {error && (
            <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3 leading-relaxed">
              {error}
            </div>
          )}

          {!isClientSelf && (
            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Member *</span>
              <select
                required
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                {clients.map((c) => (
                  <option key={c.clientId} value={c.clientId}>
                    {c.fullName} · {c.memberCode || c.mobile}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Membership Package *</span>
              <select
                required
                value={planId}
                onChange={(e) => setPlanId(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
              >
                {plans.length === 0 && <option value="">No active packages</option>}
                {plans.map((p) => (
                  <option key={p.planId} value={p.planId}>
                    {p.name} ({p.durationDays}d) — {settings.currencyCode} {p.price}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs text-[#C0C5CE]">Start Date *</span>
              <input
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
              />
            </label>
          </div>

          {/* Promo Code */}
          <div className="space-y-1">
            <label className="text-xs text-[#C0C5CE] flex items-center gap-1.5">
              <Tag className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>Promo / Offer Code (Optional)</span>
            </label>
            <input
              type="text"
              value={promoCodeInput}
              onChange={(e) => setPromoCodeInput(e.target.value)}
              placeholder="Enter promo code e.g. HIVE15"
              className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono uppercase text-[#F4F5F7]"
            />
            {matchedOffer && (
              <div className="text-[11px] text-[#86EFAC]">
                Offer applied: {matchedOffer.title} ({matchedOffer.discountPercent}% OFF)
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <span className="text-xs text-[#C0C5CE]">Payment Method</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(!isClientSelf
                ? (['upi', 'card', 'razorpay_online', 'cash'] as const)
                : (['upi', 'card', 'razorpay_online'] as const)
              ).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setPaymentMethod(m)}
                  className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                    paymentMethod === m
                      ? 'bg-[#1A1C24] border-[#D4AF37]/50 text-[#E6C667]'
                      : 'bg-[#070709] border-[#22242D] text-[#A0A7B4]'
                  }`}
                >
                  {m === 'cash'
                    ? 'Cash'
                    : m === 'upi'
                      ? 'UPI / GPay'
                      : m === 'card'
                        ? 'Card'
                        : 'Online'}
                </button>
              ))}
            </div>
          </div>

          {selectedPlan?.hiveAppDiscountEligible && (
            <label className="flex items-center gap-3 p-3 rounded-xl bg-[#15130C] border border-[#D4AF37]/30 cursor-pointer">
              <input
                type="checkbox"
                checked={applyHiveDiscount}
                onChange={(e) => setApplyHiveDiscount(e.target.checked)}
                className="w-4 h-4 accent-[#D4AF37]"
              />
              <div className="flex-1 text-xs">
                <div className="font-semibold text-[#E6C667] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>HiveFitness App Discount ({settings.hiveAppDiscountPercent}% OFF)</span>
                </div>
              </div>
            </label>
          )}

          <div className="bg-[#070709] border border-[#1E2028] rounded-xl p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#8D95A3]">Original Price</span>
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

          {paymentMethod === 'upi' && isClientSelf && (
            <div className="bg-[#090A0D] border border-[#D4AF37]/30 rounded-xl p-4 space-y-2.5 text-xs">
              <div className="font-semibold text-[#E6C667]">UPI / Google Pay Direct Payment</div>
              {settings.upiId ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[#C0C5CE]">
                    UPI ID: <strong className="font-mono text-[#F4F5F7]">{settings.upiId}</strong>
                  </span>
                  {upiPayUri && (
                    <a
                      href={upiPayUri}
                      className="px-3 py-1.5 rounded-lg bg-[#171921] border border-[#D4AF37]/40 text-[#E6C667] font-semibold"
                    >
                      Open UPI App
                    </a>
                  )}
                </div>
              ) : (
                <p className="text-[#9AA1AE]">Ask Reception for the gym UPI QR code, then enter your UTR below.</p>
              )}
              <input
                type="text"
                required
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="Enter 12-digit UPI UTR / Reference *"
                className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
              />
            </div>
          )}

          {!isClientSelf && (paymentMethod === 'cash' || paymentMethod === 'upi') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Amount Paid</span>
                <input
                  type="number"
                  min={0}
                  max={pricing.finalAmount}
                  step="0.01"
                  required
                  value={paidAmountInput}
                  onChange={(e) => setPaidAmountInput(e.target.value)}
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono tabular-nums text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Transaction Ref</span>
                <input
                  type="text"
                  value={transactionRef}
                  onChange={(e) => setTransactionRef(e.target.value)}
                  placeholder="UTR / Slip #"
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-[#C0C5CE]">Notes</span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional"
                  className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                />
              </label>
            </div>
          )}

          {(paymentMethod === 'razorpay_online' || paymentMethod === 'card') && !rzpReady && (
            <div className="text-xs text-[#FCD34D] bg-[#1E1A0D] border border-[#D4AF37]/30 rounded-xl px-4 py-3 leading-relaxed">
              Live Card / Online Gateway checkout requires `RAZORPAY_KEY_ID` &amp; `RAZORPAY_KEY_SECRET`. Select UPI or pay at reception desk.
            </div>
          )}

          {/* Mandatory Non-Refundable Acknowledgment */}
          <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#2B1215]/40 border border-[#7F1D1D]/70 cursor-pointer">
            <input
              type="checkbox"
              checked={nonRefundableAck}
              onChange={(e) => setNonRefundableAck(e.target.checked)}
              className="w-4 h-4 mt-0.5 accent-[#D4AF37]"
            />
            <span className="text-xs text-[#FCA5A5] leading-relaxed">
              <ShieldAlert className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
              <strong>Non-Refundable Policy:</strong> I understand all HiveFitness membership payments are non-refundable, subject to applicable law.
            </span>
          </label>

          <button
            type="submit"
            disabled={busy || !selectedPlan || !selectedClient || !nonRefundableAck}
            className="w-full min-h-[48px] py-3 px-5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {busy
              ? 'Processing...'
              : paymentMethod === 'razorpay_online' || paymentMethod === 'card'
                ? `Pay ${settings.currencyCode} ${pricing.finalAmount.toFixed(2)} via Gateway`
                : isClientSelf
                  ? 'Submit Payment Confirmation for Verification'
                  : 'Confirm Payment & Generate Receipt'}
          </button>
        </form>
      </div>
    </div>
  );
}
