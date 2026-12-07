import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Ban, Printer, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { apiSignQr } from '../../lib/api';
import {
  reissuePhysicalIdCard,
  updatePhysicalIdCardStatus,
} from '../../lib/hiveService';
import {
  type ClientProfile,
  type PhysicalIdCard,
  type UserRole,
} from '../../types/hive';
import { HIVE_LOGO_URL, resolveBrandLogoUrl } from '../SplashScreen';

interface PhysicalIdCardModalProps {
  card: PhysicalIdCard;
  client: ClientProfile;
  gymName?: string;
  logoUrl?: string;
  actorUid: string;
  actorRole: UserRole;
  canManageCards: boolean;
  onClose: () => void;
  onUpdated?: () => Promise<void>;
}

export function PhysicalIdCardModal({
  card,
  client,
  gymName,
  logoUrl,
  actorUid,
  actorRole,
  canManageCards,
  onClose,
  onUpdated,
}: PhysicalIdCardModalProps) {
  const [signedQr, setSignedQr] = useState(`HF-TOKEN:${client.clientId}:${card.qrCodeToken}`);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeLogo = resolveBrandLogoUrl(logoUrl);
  const displayName = gymName?.trim() && gymName.trim().toUpperCase() !== 'HIGH FITNESS' ? gymName.trim() : 'HiveFitness';

  useEffect(() => {
    if (card.status === 'active' && client.agreementAccepted && client.qrActive) {
      apiSignQr(client.clientId, card.qrCodeToken)
        .then((res) => setSignedQr(res.signedPayload))
        .catch(() => {});
    }
  }, [card.qrCodeToken, card.status, client.agreementAccepted, client.clientId, client.qrActive]);

  async function handleReissue() {
    setBusy(true);
    setError(null);
    try {
      await reissuePhysicalIdCard({
        oldCard: card,
        client,
        actorUid,
        actorRole,
        reason: reason.trim() || 'Lost or damaged physical ID card reissued',
      });
      if (onUpdated) await onUpdated();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reissue ID card.');
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(nextStatus: PhysicalIdCard['status']) {
    setBusy(true);
    setError(null);
    try {
      await updatePhysicalIdCardStatus({
        cardId: card.cardId,
        clientId: client.clientId,
        memberName: client.fullName,
        status: nextStatus,
        reason: reason.trim() || `Marked as ${nextStatus}`,
        actorUid,
        actorRole,
      });
      if (onUpdated) await onUpdated();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to update card status.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#0F1014] border border-[#272932] rounded-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-6 py-4 border-b border-[#1E2028] flex items-center justify-between">
          <div>
            <h3 className="font-display text-lg font-bold text-[#F4F5F7]">
              HiveFitness Physical ID Card
            </h3>
            <p className="text-xs text-[#8D95A3] font-mono">
              Card #{card.cardNumber} · Status: {card.status.toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          {/* Front & Back Print Cards */}
          <div className="grid md:grid-cols-2 gap-4">
            {/* FRONT SIDE */}
            <div className="rounded-2xl bg-gradient-to-br from-[#0B0C10] via-[#12141B] to-[#070709] border border-[#D4AF37]/50 p-5 flex flex-col justify-between min-h-[240px] relative overflow-hidden">
              <div className="flex items-center justify-between gap-2 border-b border-[#D4AF37]/25 pb-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src={activeLogo}
                    alt={displayName}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                        e.currentTarget.src = HIVE_LOGO_URL;
                      }
                    }}
                    className="w-12 h-8 rounded-md object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5"
                  />
                  <div>
                    <div className="font-display text-sm font-bold text-[#F4F5F7]">{displayName}</div>
                    <div className="text-[10px] uppercase tracking-widest text-[#D4AF37]">
                      Official Member ID
                    </div>
                  </div>
                </div>
                <span
                  className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded border ${
                    card.status === 'active'
                      ? 'bg-[#0F2417] border-[#166534] text-[#86EFAC]'
                      : 'bg-[#2B1215] border-[#7F1D1D] text-[#FCA5A5]'
                  }`}
                >
                  {card.status}
                </span>
              </div>

              <div className="flex items-center gap-4 my-4">
                {card.photoUrl || client.photoUrl ? (
                  <img
                    src={card.photoUrl || client.photoUrl}
                    alt={card.memberName}
                    className="w-16 h-16 rounded-xl object-cover border border-[#D4AF37]/50 shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-xl bg-[#171921] border border-[#D4AF37]/40 flex items-center justify-center font-display text-xl font-bold text-[#E6C667] shrink-0">
                    {card.memberName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0 space-y-0.5">
                  <div className="font-display text-base font-bold text-[#F4F5F7] truncate">
                    {card.memberName}
                  </div>
                  <div className="font-mono tabular-nums text-xs font-semibold text-[#E6C667]">
                    {card.memberCode}
                  </div>
                  <div className="text-xs text-[#C0C5CE] truncate">{card.planName}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-3 border-t border-[#1E2028] text-[11px]">
                <div>
                  <span className="text-[#7D8594] block">Valid Until</span>
                  <span className="font-mono tabular-nums text-[#F4F5F7] font-semibold">
                    {card.expiryDate}
                  </span>
                </div>
                <div className="text-right">
                  <span className="text-[#7D8594] block">Card Serial</span>
                  <span className="font-mono text-[#C0C5CE]">{card.cardNumber}</span>
                </div>
              </div>
            </div>

            {/* BACK SIDE */}
            <div className="rounded-2xl bg-[#090A0D] border border-[#272932] p-5 flex flex-col justify-between min-h-[240px]">
              <div className="flex items-center justify-between text-[11px] text-[#8D95A3] border-b border-[#1E2028] pb-2">
                <span>SCAN AT RECEPTION DESK</span>
                <span className="font-mono">Issued: {card.issuedDate}</span>
              </div>

              <div className="flex items-center gap-4 my-3">
                <div className="bg-white p-2 rounded-xl shrink-0">
                  <QRCodeSVG value={signedQr} size={96} level="M" />
                </div>
                <div className="space-y-1.5 text-[11px] text-[#C0C5CE]">
                  <div className="font-semibold text-[#E6C667]">Entry Verification Terms</div>
                  <p className="leading-relaxed text-[#9AA1AE]">
                    Non-transferable pass. Valid only with active paid {displayName} membership and accepted agreement.
                  </p>
                  <div className="font-mono text-[10px] text-[#7D8594]">
                    Emergency: {client.emergencyContactPhone || 'On file'}
                  </div>
                </div>
              </div>

              <div className="text-[10px] text-[#7D8594] pt-2 border-t border-[#1E2028] flex justify-between">
                <span>{displayName} Security Pass</span>
                <span className="font-mono">{card.cardId}</span>
              </div>
            </div>
          </div>

          {/* Card Controls */}
          <div className="space-y-3 pt-2 border-t border-[#1E2028]">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>Print Physical ID Card</span>
              </button>

              {canManageCards && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleReissue}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] flex items-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" />
                    <span>Reissue &amp; Rotate QR</span>
                  </button>
                  {card.status === 'active' && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange('lost')}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2B1215] border border-[#7F1D1D] text-xs font-semibold text-[#FCA5A5] flex items-center gap-2 cursor-pointer"
                      >
                        <ShieldAlert className="w-4 h-4" />
                        <span>Mark Lost</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleStatusChange('deactivated')}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-semibold text-[#C0C5CE] flex items-center gap-2 cursor-pointer"
                      >
                        <Ban className="w-4 h-4" />
                        <span>Deactivate</span>
                      </button>
                    </>
                  )}
                </>
              )}
            </div>

            {canManageCards && (
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for reissue / lost / deactivation (recorded in audit log)..."
                className="w-full min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
