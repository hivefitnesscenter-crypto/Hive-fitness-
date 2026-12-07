import { motion } from 'motion/react';
import { normalizeBrandName } from '../lib/hiveService';

export const HIVE_LOGO_URL = '/assets/aistudio/file_000000005b288211b5eb6064a6ce2df2_432f9646.png';
export const HERO_GYM_URL = '/src/assets/images/hero_gym_interior_1796558848972.jpg';
export const WORKOUT_STRENGTH_URL = '/src/assets/images/workout_strength_cover_1796558849723.jpg';
export const WORKOUT_CONDITIONING_URL = '/src/assets/images/workout_conditioning_cover_1796558849981.jpg';

export function resolveBrandLogoUrl(logoUrl?: string): string {
  const trimmed = logoUrl?.trim();
  return trimmed ? trimmed : HIVE_LOGO_URL;
}

interface SplashScreenProps {
  logoUrl?: string;
  gymName?: string;
  onContinue: () => void;
}

export function SplashScreen({ logoUrl, gymName, onContinue }: SplashScreenProps) {
  const activeLogo = resolveBrandLogoUrl(logoUrl);
  const displayName = normalizeBrandName(gymName);

  return (
    <div className="min-h-screen bg-[#070709] text-[#F4F5F7] flex flex-col items-center justify-center p-6 relative overflow-hidden">
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(212,175,55,0.12)_0%,rgba(7,7,9,0)_62%)] pointer-events-none"
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 flex flex-col items-center text-center max-w-sm w-full"
      >
        <div className="w-64 sm:w-72 aspect-[3/2] rounded-2xl overflow-hidden border border-[#D4AF37]/40 bg-[#070709] shadow-2xl mb-6 flex items-center justify-center p-1">
          <img
            src={activeLogo}
            alt={`${displayName} emblem`}
            referrerPolicy="no-referrer"
            onError={(e) => {
              if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                e.currentTarget.src = HIVE_LOGO_URL;
              }
            }}
            className="w-full h-full object-contain rounded-xl"
          />
        </div>

        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F4F5F7]">
          {displayName === 'HiveFitness' ? (
            <>
              HIVE <span className="text-[#D4AF37]">FITNESS</span>
            </>
          ) : (
            displayName
          )}
        </h1>
        <p className="mt-2 text-sm text-[#C0C5CE]">
          Run for your health · Let&apos;s start your journey
        </p>

        <div className="mt-8 w-full flex flex-col gap-3">
          <button
            type="button"
            onClick={onContinue}
            className="w-full min-h-[48px] py-3 px-6 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm tracking-wide hover:opacity-95 active:scale-[0.98] transition-all cursor-pointer"
          >
            Enter HiveFitness
          </button>
        </div>
      </motion.div>
    </div>
  );
}
