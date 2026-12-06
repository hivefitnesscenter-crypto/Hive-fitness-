import { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  Camera,
  CheckCircle2,
  IdCard,
  KeyRound,
  QrCode,
  Search,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import {
  apiSendCheckInOtp,
  apiVerifyCheckInOtp,
  apiVerifyQr,
} from '../../lib/api';
import { executeValidatedCheckIn } from '../../lib/hiveService';
import {
  type CheckInMethod,
  type ClientProfile,
  type EntryValidationOutcome,
  type PhysicalIdCard,
  type UserRole,
} from '../../types/hive';

interface ReceptionCheckInPanelProps {
  clients: ClientProfile[];
  idCards: PhysicalIdCard[];
  staffUid: string;
  staffName: string;
  staffRole: UserRole;
  canManualOverride: boolean;
  onCheckInCompleted: () => Promise<void>;
}

export function ReceptionCheckInPanel({
  clients,
  idCards,
  staffUid,
  staffName,
  staffRole,
  canManualOverride,
  onCheckInCompleted,
}: ReceptionCheckInPanelProps) {
  const [method, setMethod] = useState<CheckInMethod>('qr');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');

  // QR Scan state
  const [cameraActive, setCameraActive] = useState(false);
  const [qrInput, setQrInput] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  // Mobile + OTP state
  const [otpState, setOtpState] = useState<{
    sent: boolean;
    maskedMobile: string;
    expiresAt: number;
    maxAttempts: number;
    deliveryMode: string;
    previewOtp?: string;
    verified: boolean;
  } | null>(null);
  const [otpInput, setOtpInput] = useState('');
  const [otpCountdownSec, setOtpCountdownSec] = useState(0);

  // Physical ID Card state
  const [cardSearchInput, setCardSearchInput] = useState('');

  // Manual override state
  const [manualReason, setManualReason] = useState('');

  // Result state
  const [busy, setBusy] = useState(false);
  const [validationResult, setValidationResult] = useState<{
    allowed: boolean;
    outcome: EntryValidationOutcome;
    message: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => scannerRef.current?.clear())
          .catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    if (!otpState?.sent || otpState.verified) {
      setOtpCountdownSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.floor((otpState.expiresAt - Date.now()) / 1000));
      setOtpCountdownSec(rem);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [otpState]);

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return clients.slice(0, 12);
    return clients
      .filter(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          c.mobile.toLowerCase().includes(q) ||
          (c.memberCode || '').toLowerCase().includes(q) ||
          c.clientId.toLowerCase().includes(q),
      )
      .slice(0, 15);
  }, [clients, searchQuery]);

  const selectedClient = clients.find((c) => c.clientId === selectedClientId) || null;
  const activeCardForSelected = idCards.find(
    (card) => card.clientId === selectedClient?.clientId && card.status === 'active',
  );

  function selectMember(c: ClientProfile) {
    setSelectedClientId(c.clientId);
    setOtpState(null);
    setOtpInput('');
    setValidationResult(null);
  }

  async function handleQrCheckIn(payloadStr: string) {
    setBusy(true);
    setValidationResult(null);
    try {
      const verified = await apiVerifyQr(payloadStr);
      const client = clients.find((c) => c.clientId === verified.clientId);
      if (!client) {
        setValidationResult({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'Member profile not found for scanned QR code.',
        });
        return;
      }
      setSelectedClientId(client.clientId);
      const res = await executeValidatedCheckIn({
        client,
        method: 'qr',
        staffUid,
        staffName,
        staffRole,
        qrPayload: payloadStr,
      });
      setValidationResult({
        allowed: res.allowed,
        outcome: res.outcome,
        message: res.message,
      });
      if (res.allowed) await onCheckInCompleted();
    } catch (err: unknown) {
      setValidationResult({
        allowed: false,
        outcome: 'Verification Failed',
        message: err instanceof Error ? err.message : 'QR verification failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function startCamera() {
    setValidationResult(null);
    setCameraActive(true);
    setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode('hf-reception-qr-reader');
        scannerRef.current = html5QrCode;
        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            await html5QrCode.stop();
            setCameraActive(false);
            await handleQrCheckIn(decodedText);
          },
          () => {},
        );
      } catch (err: unknown) {
        setCameraActive(false);
        setValidationResult({
          allowed: false,
          outcome: 'Verification Failed',
          message:
            err instanceof Error
              ? `Camera unavailable: ${err.message}. Paste the QR payload or select a member below.`
              : 'Camera unavailable.',
        });
      }
    }, 100);
  }

  async function stopCamera() {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore stop errors
      }
    }
    setCameraActive(false);
  }

  async function handleSendOtp() {
    if (!selectedClient) return;
    setBusy(true);
    setValidationResult(null);
    try {
      const res = await apiSendCheckInOtp(selectedClient.clientId);
      setOtpState({
        sent: true,
        maskedMobile: res.maskedMobile,
        expiresAt: res.expiresAt,
        maxAttempts: res.maxAttempts,
        deliveryMode: res.deliveryMode,
        previewOtp: res.previewOtp,
        verified: false,
      });
      setOtpInput('');
    } catch (err: unknown) {
      setValidationResult({
        allowed: false,
        outcome: 'Verification Failed',
        message: err instanceof Error ? err.message : 'Failed to send OTP.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtpAndCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClient || !otpInput.trim()) return;
    setBusy(true);
    setValidationResult(null);
    try {
      await apiVerifyCheckInOtp(selectedClient.clientId, otpInput.trim());
      setOtpState((prev) => (prev ? { ...prev, verified: true } : prev));
      const res = await executeValidatedCheckIn({
        client: selectedClient,
        method: 'mobile_otp',
        staffUid,
        staffName,
        staffRole,
        reason: `Mobile OTP verified (${selectedClient.mobile})`,
      });
      setValidationResult({
        allowed: res.allowed,
        outcome: res.outcome,
        message: res.message,
      });
      if (res.allowed) await onCheckInCompleted();
    } catch (err: unknown) {
      setValidationResult({
        allowed: false,
        outcome: 'Verification Failed',
        message: err instanceof Error ? err.message : 'OTP verification failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handlePhysicalIdCardCheckIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setValidationResult(null);
    try {
      const raw = cardSearchInput.trim();
      let matchedCard: PhysicalIdCard | undefined;

      if (raw.startsWith('HF1.') || raw.startsWith('HF-TOKEN:') || raw.startsWith('HIVE')) {
        const verified = await apiVerifyQr(raw);
        matchedCard = idCards.find(
          (c) => c.clientId === verified.clientId && c.qrCodeToken === verified.qrCodeToken && c.status === 'active',
        );
      } else if (raw) {
        matchedCard = idCards.find(
          (c) =>
            c.cardNumber.toLowerCase() === raw.toLowerCase() ||
            c.cardId.toLowerCase() === raw.toLowerCase() ||
            c.memberCode.toLowerCase() === raw.toLowerCase(),
        );
      } else if (activeCardForSelected) {
        matchedCard = activeCardForSelected;
      }

      if (!matchedCard) {
        setValidationResult({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'No matching Physical ID Card found. Check the card serial number or scan card QR.',
        });
        return;
      }

      const member = clients.find((c) => c.clientId === matchedCard!.clientId);
      if (!member) {
        setValidationResult({
          allowed: false,
          outcome: 'Verification Failed',
          message: 'Member linked to this ID card could not be found.',
        });
        return;
      }

      setSelectedClientId(member.clientId);
      const res = await executeValidatedCheckIn({
        client: member,
        method: 'id_card',
        staffUid,
        staffName,
        staffRole,
        cardId: matchedCard.cardId,
        reason: `Physical ID Card ${matchedCard.cardNumber}`,
      });
      setValidationResult({
        allowed: res.allowed,
        outcome: res.outcome,
        message: res.message,
      });
      if (res.allowed) await onCheckInCompleted();
    } catch (err: unknown) {
      setValidationResult({
        allowed: false,
        outcome: 'Verification Failed',
        message: err instanceof Error ? err.message : 'ID Card verification failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleManualCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedClient) return;
    setBusy(true);
    setValidationResult(null);
    try {
      const res = await executeValidatedCheckIn({
        client: selectedClient,
        method: 'manual',
        staffUid,
        staffName,
        staffRole,
        reason: manualReason.trim(),
      });
      setValidationResult({
        allowed: res.allowed,
        outcome: res.outcome,
        message: res.message,
      });
      if (res.allowed) {
        setManualReason('');
        await onCheckInCompleted();
      }
    } catch (err: unknown) {
      setValidationResult({
        allowed: false,
        outcome: 'Verification Failed',
        message: err instanceof Error ? err.message : 'Manual check-in failed.',
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Method Tabs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {(
          [
            { id: 'qr', label: '1. QR Code Scan', icon: QrCode },
            { id: 'mobile_otp', label: '2. Mobile + OTP', icon: KeyRound },
            { id: 'id_card', label: '3. Physical ID Card', icon: IdCard },
            { id: 'manual', label: '4. Manual Override', icon: UserCheck },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = method === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMethod(tab.id);
                setValidationResult(null);
              }}
              className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
                active
                  ? 'bg-[#171921] border-[#D4AF37] text-[#E6C667]'
                  : 'bg-[#0F1014] border-[#1E2028] text-[#B5BBC6] hover:text-[#F4F5F7]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Validation Outcome Banner */}
      {validationResult && (
        <div
          role="status"
          className={`rounded-2xl border p-4 flex items-start gap-3 ${
            validationResult.allowed
              ? 'bg-[#0F2417] border-[#166534] text-[#86EFAC]'
              : 'bg-[#2B1215] border-[#7F1D1D] text-[#FCA5A5]'
          }`}
        >
          {validationResult.allowed ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          )}
          <div className="space-y-0.5">
            <div className="font-display text-sm font-bold uppercase tracking-wide">
              {validationResult.outcome}
            </div>
            <div className="text-xs leading-relaxed opacity-90">{validationResult.message}</div>
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Member Search + Live Verification Card */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#0F1014] border border-[#1E2028] rounded-2xl p-4 space-y-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
              Find Member (Name · Mobile · Member ID)
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search HF-2026... or +91..."
                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7]"
              />
            </div>

            <div className="max-h-48 overflow-y-auto space-y-1.5">
              {filteredClients.map((c) => {
                const selected = c.clientId === selectedClientId;
                return (
                  <button
                    key={c.clientId}
                    type="button"
                    onClick={() => selectMember(c)}
                    className={`w-full px-3 py-2 rounded-xl border text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                      selected
                        ? 'bg-[#171921] border-[#D4AF37]/60 text-[#F4F5F7]'
                        : 'bg-[#070709] border-[#1E2028] text-[#C0C5CE] hover:border-[#2E313D]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#F4F5F7] truncate">{c.fullName}</div>
                      <div className="font-mono text-[11px] text-[#8D95A3] truncate">
                        {c.memberCode || 'No ID'} · {c.mobile}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] font-semibold uppercase shrink-0 ${
                        c.entryAccessActive && c.membershipStatus === 'active'
                          ? 'text-[#86EFAC]'
                          : 'text-[#FCA5A5]'
                      }`}
                    >
                      {c.membershipStatus}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live Member Summary Card */}
          {selectedClient && (
            <div className="bg-[#0F1014] border border-[#D4AF37]/30 rounded-2xl p-4 space-y-3 text-xs">
              <div className="flex items-center gap-3">
                {selectedClient.photoUrl ? (
                  <img
                    src={selectedClient.photoUrl}
                    alt={selectedClient.fullName}
                    className="w-12 h-12 rounded-xl object-cover border border-[#D4AF37]/40 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#171921] border border-[#D4AF37]/40 flex items-center justify-center font-display font-bold text-[#E6C667] shrink-0">
                    {selectedClient.fullName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-[#F4F5F7] truncate">
                    {selectedClient.fullName}
                  </div>
                  <div className="font-mono text-[#E6C667]">
                    {selectedClient.memberCode || 'Pending Activation'}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#1E2028]">
                <div>
                  <span className="text-[#8D95A3] block">Plan</span>
                  <span className="text-[#F4F5F7] font-medium">
                    {selectedClient.currentPlanName || 'Not Selected'}
                  </span>
                </div>
                <div>
                  <span className="text-[#8D95A3] block">Expiry Date</span>
                  <span className="font-mono tabular-nums text-[#F4F5F7]">
                    {selectedClient.membershipExpiryDate || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[#8D95A3] block">Payment Status</span>
                  <span
                    className={`uppercase font-semibold ${
                      selectedClient.paymentStatus === 'completed' ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    {selectedClient.paymentStatus || 'unpaid'}
                  </span>
                </div>
                <div>
                  <span className="text-[#8D95A3] block">Agreement Status</span>
                  <span
                    className={`uppercase font-semibold ${
                      selectedClient.agreementAccepted ? 'text-[#86EFAC]' : 'text-[#FCA5A5]'
                    }`}
                  >
                    {selectedClient.agreementAccepted
                      ? `Accepted (${selectedClient.acceptedAgreementVersion || 'V1.0'})`
                      : 'Not Accepted'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right: Active Verification Method Interface */}
        <div className="lg:col-span-7 bg-[#0F1014] border border-[#1E2028] rounded-2xl p-5 space-y-4">
          {method === 'qr' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  QR Code Check-In Verification
                </h3>
                <p className="text-xs text-[#8D95A3]">
                  Scan the member&apos;s digital QR pass or Physical ID Card QR. Server validates payment, expiry, agreement version, and HMAC signature.
                </p>
              </div>

              {!cameraActive ? (
                <button
                  type="button"
                  onClick={startCamera}
                  className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>Open Camera QR Scanner</span>
                </button>
              ) : (
                <div className="space-y-3">
                  <div
                    id="hf-reception-qr-reader"
                    className="w-full rounded-xl overflow-hidden border border-[#D4AF37]/40 bg-black min-h-[240px]"
                  />
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="w-full min-h-[44px] rounded-xl bg-[#171921] text-xs font-medium text-[#C0C5CE] cursor-pointer"
                  >
                    Stop Camera
                  </button>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (qrInput.trim()) handleQrCheckIn(qrInput.trim());
                }}
                className="space-y-2 pt-3 border-t border-[#1E2028]"
              >
                <span className="text-xs text-[#C0C5CE]">Scan / Paste QR Payload</span>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder="HF1.... or HF-TOKEN:..."
                    className="flex-1 min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
                  />
                  <button
                    type="submit"
                    disabled={busy || !qrInput.trim()}
                    className="min-h-[44px] px-4 rounded-xl bg-[#1D1F27] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] disabled:opacity-50 cursor-pointer"
                  >
                    Validate Entry
                  </button>
                </div>
              </form>

              {selectedClient && (
                <div className="pt-3 border-t border-[#1E2028] flex items-center justify-between gap-3">
                  <div className="text-xs text-[#8D95A3]">
                    Verify selected member&apos;s QR credential directly:
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handleQrCheckIn(`HF-TOKEN:${selectedClient.clientId}:${selectedClient.qrCodeToken}`)
                    }
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] cursor-pointer"
                  >
                    Verify {selectedClient.fullName}
                  </button>
                </div>
              )}
            </div>
          )}

          {method === 'mobile_otp' && (
            <div className="space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Mobile Number + Server OTP Verification
                </h3>
                <p className="text-xs text-[#8D95A3]">
                  Mobile lookup alone is never allowed. Reception sends a time-bound one-time code to the registered mobile number and verifies it before granting gym entry.
                </p>
              </div>

              {!selectedClient ? (
                <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-6 text-center text-xs text-[#8D95A3]">
                  Select a member by mobile number on the left to send an OTP challenge.
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-[#F4F5F7]">{selectedClient.fullName}</div>
                      <div className="font-mono text-xs text-[#E6C667]">{selectedClient.mobile}</div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleSendOtp}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer"
                    >
                      {otpState?.sent ? 'Resend OTP' : 'Send OTP'}
                    </button>
                  </div>

                  {otpState?.sent && (
                    <form onSubmit={handleVerifyOtpAndCheckIn} className="space-y-3">
                      <div className="bg-[#15130C] border border-[#D4AF37]/30 rounded-xl p-3 text-xs space-y-1">
                        <div className="flex justify-between text-[#E6C667]">
                          <span>OTP sent to {otpState.maskedMobile}</span>
                          <span className="font-mono tabular-nums">
                            {otpCountdownSec > 0 ? `${otpCountdownSec}s remaining` : 'Expired'}
                          </span>
                        </div>
                        {otpState.previewOtp && (
                          <div className="text-[11px] text-[#C0C5CE]">
                            Reception Dispatch Code (no SMS webhook configured):{' '}
                            <strong className="font-mono text-[#F4F5F7] text-sm">{otpState.previewOtp}</strong>
                          </div>
                        )}
                      </div>

                      <div className="flex gap-2">
                        <input
                          type="text"
                          required
                          maxLength={6}
                          value={otpInput}
                          onChange={(e) => setOtpInput(e.target.value)}
                          placeholder="Enter 6-digit OTP"
                          className="flex-1 min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3.5 py-2 text-sm font-mono tracking-widest text-[#F4F5F7]"
                        />
                        <button
                          type="submit"
                          disabled={busy || otpInput.trim().length < 6}
                          className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {busy ? 'Verifying...' : 'Verify OTP & Allow Entry'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}

          {method === 'id_card' && (
            <form onSubmit={handlePhysicalIdCardCheckIn} className="space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Physical ID Card Scan &amp; Verification
                </h3>
                <p className="text-xs text-[#8D95A3]">
                  Enter or scan the Physical ID Card serial number (`HFC-...`), Member ID (`HF-...`), or card QR payload. Deactivated or replaced cards are blocked automatically.
                </p>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={cardSearchInput}
                  onChange={(e) => setCardSearchInput(e.target.value)}
                  placeholder="Card Serial (HFC-...), Member ID (HF-...), or QR payload"
                  className="flex-1 min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm font-mono text-[#F4F5F7]"
                />
                <button
                  type="submit"
                  disabled={busy || (!cardSearchInput.trim() && !activeCardForSelected)}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  Verify Card
                </button>
              </div>

              {selectedClient && (
                <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="text-[#8D95A3]">Active Card for {selectedClient.fullName}</div>
                    <div className="font-mono font-semibold text-[#E6C667] mt-0.5">
                      {activeCardForSelected
                        ? `${activeCardForSelected.cardNumber} (${activeCardForSelected.status})`
                        : 'No active Physical ID Card on file'}
                    </div>
                  </div>
                  {activeCardForSelected && (
                    <button
                      type="submit"
                      disabled={busy}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] cursor-pointer"
                    >
                      Verify Active Card
                    </button>
                  )}
                </div>
              )}
            </form>
          )}

          {method === 'manual' && (
            <form onSubmit={handleManualCheckIn} className="space-y-4">
              <div>
                <h3 className="font-display text-base font-bold text-[#F4F5F7]">
                  Reception Manual Verification
                </h3>
                <p className="text-xs text-[#8D95A3]">
                  Authorized reception staff or administrators may manually log entry for valid, active members. Staff ID, IST time, and mandatory verification reason are permanently audited.
                </p>
              </div>

              {!canManualOverride ? (
                <div className="bg-[#2B1215] border border-[#7F1D1D] rounded-xl p-4 text-xs text-[#FCA5A5]">
                  Your account does not have Manual Reception Verification permission. Ask Admin to enable &ldquo;Manual Reception Verification&rdquo;.
                </div>
              ) : !selectedClient ? (
                <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-6 text-center text-xs text-[#8D95A3]">
                  Select a member on the left to perform manual reception verification.
                </div>
              ) : (
                <>
                  <label className="block space-y-1.5">
                    <span className="text-xs text-[#C0C5CE]">Verification Reason (Required) *</span>
                    <input
                      type="text"
                      required
                      minLength={3}
                      value={manualReason}
                      onChange={(e) => setManualReason(e.target.value)}
                      placeholder="e.g., Member forgot phone and ID card; photo verified at desk"
                      className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3.5 py-2 text-sm text-[#F4F5F7]"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy || manualReason.trim().length < 3}
                    className="w-full min-h-[48px] py-3 px-5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-sm font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {busy ? 'Validating & Logging...' : `Record Manual Entry (${staffName})`}
                  </button>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
