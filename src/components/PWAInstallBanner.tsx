import { useState } from 'react';
import { Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function OfflineIndicator() {
  const { isOffline } = usePWAInstall();
  if (!isOffline) return null;

  return (
    <div
      role="status"
      className="bg-[#2B1215] border-b border-[#7F1D1D] px-4 py-1.5 text-xs text-[#FCA5A5] flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline mode — viewing cached HiveFitness screens. Sync resumes automatically when online.</span>
    </div>
  );
}

export function PWAInstallModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { canPromptInstall, isIOS, isInstalled, triggerInstall } = usePWAInstall();
  const [statusNote, setStatusNote] = useState<string | null>(null);

  if (!open) return null;

  async function handleInstallClick() {
    const res = await triggerInstall();
    if (res === 'unavailable') {
      setStatusNote(
        'Open your browser menu (⋮ in Chrome Android or Share in Safari iOS) and tap "Install App" or "Add to Home Screen".',
      );
    } else if (res === 'accepted') {
      onClose();
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#0F1014] border border-[#272932] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1E2028] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Smartphone className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="font-display text-base font-bold text-[#F4F5F7]">
              Install HiveFitness Mobile App
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs text-[#C0C5CE] leading-relaxed">
          {isInstalled ? (
            <div className="bg-[#0F2417] border border-[#166534] rounded-xl p-4 text-[#86EFAC]">
              HiveFitness is already installed as an app on this device!
            </div>
          ) : isIOS ? (
            <div className="space-y-3 bg-[#090A0D] border border-[#1E2028] rounded-xl p-4">
              <div className="font-semibold text-[#E6C667] flex items-center gap-2">
                <Share className="w-4 h-4" />
                <span>Install on iPhone / iPad (Safari)</span>
              </div>
              <ol className="list-decimal list-inside space-y-1.5 text-[#C0C5CE]">
                <li>Tap the <strong>Share</strong> icon in the Safari toolbar.</li>
                <li>Scroll down and tap <strong>&ldquo;Add to Home Screen&rdquo;</strong>.</li>
                <li>Tap <strong>Add</strong> to launch HiveFitness full-screen.</li>
              </ol>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="bg-[#090A0D] border border-[#1E2028] rounded-xl p-4 space-y-2">
                <div className="font-semibold text-[#E6C667]">Android App Install (PWA)</div>
                <p>
                  Install HiveFitness directly on Android with full-screen launch, offline cache, GPS check-in, and home screen icon — no Play Store wait needed.
                </p>
              </div>
              <button
                type="button"
                onClick={handleInstallClick}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{canPromptInstall ? 'Install HiveFitness Now' : 'Show Install Instructions'}</span>
              </button>
            </div>
          )}

          {statusNote && (
            <div className="bg-[#15130C] border border-[#D4AF37]/30 rounded-xl p-3 text-[#F4E3A1]">
              {statusNote}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function PWAInstallButton({ compact = false }: { compact?: boolean }) {
  const { isInstalled } = usePWAInstall();
  const [modalOpen, setModalOpen] = useState(false);

  if (isInstalled) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        className={`min-h-[40px] rounded-xl bg-[#13151C] border border-[#D4AF37]/35 text-xs font-medium text-[#E6C667] hover:bg-[#191C26] flex items-center justify-center gap-1.5 cursor-pointer ${
          compact ? 'px-2.5' : 'px-3.5'
        }`}
        title="Install HiveFitness App"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Install App</span>
      </button>
      <PWAInstallModal open={modalOpen} onClose={() => setModalOpen(false)} />
    </>
  );
}

export function PWAInstallBanner() {
  const { canPromptInstall, isIOS, isInstalled, dismissed, dismissBanner, triggerInstall } =
    usePWAInstall();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);

  if (isInstalled || dismissed || (!canPromptInstall && !isIOS)) return null;

  async function handleAction() {
    const outcome = await triggerInstall();
    if (outcome === 'ios') {
      setIosGuideOpen(true);
    }
  }

  return (
    <>
      <div className="bg-[#12141B] border-b border-[#D4AF37]/30 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5 min-w-0">
          <Smartphone className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span className="text-[#F4F5F7] truncate">
            Install <strong>HiveFitness</strong> app for instant GPS attendance &amp; offline access
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAction}
            className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold cursor-pointer"
          >
            {isIOS ? 'How to Install' : 'Install'}
          </button>
          <button
            type="button"
            onClick={dismissBanner}
            aria-label="Dismiss install banner"
            className="p-1.5 rounded-lg text-[#8D95A3] hover:text-[#F4F5F7] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      <PWAInstallModal open={iosGuideOpen} onClose={() => setIosGuideOpen(false)} />
    </>
  );
}
