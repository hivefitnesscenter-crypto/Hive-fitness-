import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CheckCircle2, QrCode, X } from 'lucide-react';
import { apiVerifyQr } from '../../lib/api';
import { executeValidatedCheckIn } from '../../lib/hiveService';
import { type ClientProfile, type UserRole } from '../../types/hive';

interface QrScannerModalProps {
  verifiedByUid: string;
  verifiedByName?: string;
  verifiedByRole?: UserRole;
  clients: ClientProfile[];
  onClose: () => void;
  onRecorded: () => Promise<void>;
}

export function QrScannerModal({
  verifiedByUid,
  verifiedByName = 'Reception',
  verifiedByRole = 'staff',
  clients,
  onClose,
  onRecorded,
}: QrScannerModalProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [selectedClientId, setSelectedClientId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);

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

  async function handleValidateAndCheckIn(qrPayload: string) {
    setBusy(true);
    setError(null);
    setResultMsg(null);
    try {
      const verified = await apiVerifyQr(qrPayload);
      const client = clients.find((c) => c.clientId === verified.clientId);
      if (!client) {
        throw new Error('Member profile not found for scanned QR code.');
      }
      const outcome = await executeValidatedCheckIn({
        client,
        method: 'qr',
        staffUid: verifiedByUid,
        staffName: verifiedByName,
        staffRole: verifiedByRole,
        qrPayload,
      });
      if (!outcome.allowed) {
        setError(`${outcome.outcome}: ${outcome.message}`);
        return;
      }
      setResultMsg(outcome.message);
      await onRecorded();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'QR validation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function startCamera() {
    setError(null);
    setCameraActive(true);
    setTimeout(async () => {
      try {
        const html5QrCode = new Html5Qrcode('hive-qr-reader');
        scannerRef.current = html5QrCode;
        await html5QrCode.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          async (decodedText) => {
            await html5QrCode.stop();
            setCameraActive(false);
            await handleValidateAndCheckIn(decodedText);
          },
          () => {},
        );
      } catch (err: unknown) {
        setCameraActive(false);
        setError(
          err instanceof Error
            ? `Camera unavailable: ${err.message}. You can still paste the QR payload or select a member below.`
            : 'Camera unavailable on this device.',
        );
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

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full max-w-lg bg-[#0F1014] border border-[#272932] rounded-t-3xl sm:rounded-2xl overflow-hidden flex flex-col">
        <div className="px-6 py-4 border-b border-[#1E2028] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="font-display text-lg font-semibold text-[#F4F5F7]">
              HIGH FITNESS QR Scanner
            </h3>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-5 max-h-[85vh] overflow-y-auto">
          {error && (
            <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
              {error}
            </div>
          )}

          {resultMsg && (
            <div className="text-xs text-[#86EFAC] bg-[#0F2417] border border-[#166534] rounded-xl px-4 py-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{resultMsg}</span>
            </div>
          )}

          <div className="space-y-3">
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
                  id="hive-qr-reader"
                  className="w-full rounded-xl overflow-hidden border border-[#D4AF37]/40 bg-black min-h-[240px]"
                />
                <button
                  type="button"
                  onClick={stopCamera}
                  className="w-full min-h-[44px] py-2 px-4 rounded-xl bg-[#171921] text-xs font-medium text-[#C0C5CE] cursor-pointer"
                >
                  Stop Camera
                </button>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (manualCode.trim()) handleValidateAndCheckIn(manualCode.trim());
            }}
            className="space-y-2 pt-3 border-t border-[#1E2028]"
          >
            <label className="block text-xs text-[#C0C5CE]">Scan / Paste Signed QR Payload</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="HF1.... or HF-TOKEN:..."
                className="flex-1 min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
              />
              <button
                type="submit"
                disabled={busy || !manualCode.trim()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D1F27] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] disabled:opacity-50 cursor-pointer"
              >
                Verify
              </button>
            </div>
          </form>

          {clients.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[#1E2028]">
              <label className="block text-xs text-[#C0C5CE]">Quick Member Pass Verification</label>
              <div className="flex gap-2">
                <select
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="flex-1 min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                >
                  <option value="">Select member...</option>
                  {clients.map((c) => (
                    <option key={c.clientId} value={c.clientId}>
                      {c.fullName} · {c.memberCode || c.membershipStatus}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy || !selectedClientId}
                  onClick={() => {
                    const client = clients.find((c) => c.clientId === selectedClientId);
                    if (client) {
                      handleValidateAndCheckIn(`HF-TOKEN:${client.clientId}:${client.qrCodeToken}`);
                    }
                  }}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D1F27] border border-[#272932] text-xs font-semibold text-[#F4F5F7] hover:border-[#D4AF37] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  Validate &amp; Log
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
