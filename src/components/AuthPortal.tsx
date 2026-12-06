import { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  Dumbbell,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  User,
  UserCheck,
  Users,
} from 'lucide-react';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../lib/firebase';
import { type UserRole } from '../types/hive';
import { HERO_GYM_URL, HIVE_LOGO_URL, resolveBrandLogoUrl } from './SplashScreen';

interface AuthPortalProps {
  selectedRole: UserRole | null;
  onSelectRole: (role: UserRole | null) => void;
  authError: string | null;
  onClearError: () => void;
  onBeginLogin: (role: UserRole) => void;
  onAuthenticated: (role: UserRole) => Promise<void>;
  logoUrl?: string;
  gymName?: string;
}

const ROLE_CONFIG: {
  id: UserRole;
  title: string;
  headline: string;
  summary: string;
  restrictionNotice: string;
  icon: typeof ShieldCheck;
}[] = [
  {
    id: 'admin',
    title: 'Admin Login',
    headline: 'Executive Control Portal',
    summary: 'Revenue ledger, 3-plan pricing, digital agreement versions, ID cards, audit logs & team permissions.',
    restrictionNotice: `Restricted to authorized Administrators (${BOOTSTRAPPED_ADMIN_EMAIL}). Other role credentials are rejected here.`,
    icon: ShieldCheck,
  },
  {
    id: 'staff',
    title: 'Reception Staff Login',
    headline: 'Reception Desk Portal',
    summary: 'Member registration, payment confirmation, QR / Mobile OTP / ID Card check-in, and physical ID cards.',
    restrictionNotice: 'Restricted to Reception Staff accounts invited by Admin.',
    icon: Users,
  },
  {
    id: 'trainer',
    title: 'Trainer Login',
    headline: 'Coaching & Progress Portal',
    summary: 'Assigned members, health declarations, workout plans, workout videos, and client progress tracking.',
    restrictionNotice: 'Restricted to invited Trainers. No access to financial or administrative billing records.',
    icon: Dumbbell,
  },
  {
    id: 'client',
    title: 'Member Login',
    headline: 'Member Portal',
    summary: 'Digital Membership Agreement acceptance, QR Entry Pass, Physical ID Card, workouts, and billing receipts.',
    restrictionNotice: 'Restricted to registered HIGH FITNESS members and new member sign-ups.',
    icon: UserCheck,
  },
];

export function AuthPortal({
  selectedRole,
  onSelectRole,
  authError,
  onClearError,
  onBeginLogin,
  onAuthenticated,
  logoUrl,
  gymName,
}: AuthPortalProps) {
  const [authMode, setAuthMode] = useState<'google' | 'email_signin' | 'email_register'>('google');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeConfig = ROLE_CONFIG.find((r) => r.id === selectedRole) || null;
  const displayError = localError || authError;
  const activeLogo = resolveBrandLogoUrl(logoUrl);
  const displayName = gymName?.trim() || 'HIGH FITNESS';

  function handleChooseRole(role: UserRole) {
    setLocalError(null);
    setInfoMsg(null);
    setAuthMode('google');
    onClearError();
    onSelectRole(role);
  }

  function handleBackToOptions() {
    setLocalError(null);
    setInfoMsg(null);
    setAuthMode('google');
    onClearError();
    onSelectRole(null);
  }

  async function handleGoogleLogin() {
    if (!selectedRole) return;
    setBusy(true);
    setLocalError(null);
    setInfoMsg(null);
    onClearError();
    onBeginLogin(selectedRole);
    try {
      await signInWithPopup(auth, googleProvider);
      await onAuthenticated(selectedRole);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setLocalError(msg);
    } finally {
      setBusy(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRole) return;
    setBusy(true);
    setLocalError(null);
    setInfoMsg(null);
    onClearError();

    try {
      if (authMode === 'email_register') {
        if (selectedRole !== 'client') {
          setLocalError('Self-registration is available only on Member Login. Staff and Trainer accounts require an Admin invite.');
          setBusy(false);
          return;
        }
        onBeginLogin('client');
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (fullName.trim()) {
          await updateProfile(cred.user, { displayName: fullName.trim() });
        }
        await sendEmailVerification(cred.user);
        setInfoMsg('Verification email sent. Verify your email address, then sign in through Member Login.');
        setAuthMode('email_signin');
      } else {
        onBeginLogin(selectedRole);
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        if (!cred.user.emailVerified) {
          await sendEmailVerification(cred.user);
          setLocalError('Please verify your email via the link sent to your inbox before accessing the dashboard.');
          setBusy(false);
          return;
        }
        await onAuthenticated(selectedRole);
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/operation-not-allowed')) {
        setLocalError(
          'Email/Password sign-in is not enabled in Firebase Console yet. Use Continue with Google above, or enable Email/Password under Firebase Console > Authentication > Sign-in method.',
        );
      } else {
        setLocalError(raw);
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#070709] text-[#F4F5F7] grid lg:grid-cols-12">
      {/* Left Hero Column (Desktop) */}
      <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden border-r border-[#1F2129] flex-col justify-between p-10">
        <img
          src={HERO_GYM_URL}
          alt="HIGH FITNESS training club interior"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-55"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/65 to-[#070709]/40"
        />

        <div className="relative z-10 flex items-center gap-3.5">
          <img
            src={activeLogo}
            alt={`${displayName} logo`}
            referrerPolicy="no-referrer"
            onError={(e) => {
              if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                e.currentTarget.src = HIVE_LOGO_URL;
              }
            }}
            className="w-16 h-11 rounded-xl object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5 shrink-0"
          />
          <span className="font-display text-xl font-bold tracking-tight">
            {displayName === 'HIGH FITNESS' ? (
              <>
                HIGH <span className="text-[#D4AF37]">FITNESS</span>
              </>
            ) : (
              displayName
            )}
          </span>
        </div>

        <div className="relative z-10 max-w-lg space-y-4">
          <p className="text-xs font-medium tracking-widest text-[#D4AF37] uppercase">
            Complete Gym Management System
          </p>
          <h2 className="font-display text-4xl font-bold leading-tight text-[#F4F5F7]">
            Verified members, digital agreements, and real-time entry control.
          </h2>
          <p className="text-sm text-[#C0C5CE] leading-relaxed">
            Built for HIGH FITNESS with Monthly, Quarterly, and Half-Yearly plans, immutable IST/UTC digital agreement acceptance, Physical ID Cards, and 4-method check-in validation.
          </p>
          <div className="pt-2 flex items-center gap-4 text-xs text-[#C0C5CE]">
            <span>4 Role Portals</span>
            <span aria-hidden="true">·</span>
            <span>QR &amp; Mobile OTP Entry</span>
            <span aria-hidden="true">·</span>
            <span>Immutable Legal Records</span>
          </div>
        </div>
      </div>

      {/* Right Login Experience Column */}
      <div className="lg:col-span-6 flex items-center justify-center p-5 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Header Brand */}
          <div className="flex lg:hidden items-center gap-3">
            <img
              src={activeLogo}
              alt={`${displayName} logo`}
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                  e.currentTarget.src = HIVE_LOGO_URL;
                }
              }}
              className="w-14 h-10 rounded-xl object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5 shrink-0"
            />
            <span className="font-display text-xl font-bold tracking-tight">
              {displayName === 'HIGH FITNESS' ? (
                <>
                  HIGH <span className="text-[#D4AF37]">FITNESS</span>
                </>
              ) : (
                displayName
              )}
            </span>
          </div>

          {!activeConfig ? (
            <div className="space-y-6">
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F5F7]">
                  Select Login Portal
                </h1>
                <p className="text-sm text-[#C0C5CE] leading-relaxed">
                  Choose your HIGH FITNESS role. Each portal verifies your assigned database role on the server.
                </p>
              </div>

              {displayError && (
                <div
                  role="alert"
                  className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3 leading-relaxed flex items-start gap-2.5"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#FCA5A5]" />
                  <span>{displayError}</span>
                </div>
              )}

              <div className="space-y-3" role="list" aria-label="Login Options">
                {ROLE_CONFIG.map((role) => {
                  const Icon = role.icon;
                  return (
                    <button
                      key={role.id}
                      type="button"
                      onClick={() => handleChooseRole(role.id)}
                      className="w-full min-h-[72px] p-4 rounded-2xl bg-[#0F1014] border border-[#22242D] hover:border-[#D4AF37]/60 hover:bg-[#14161D] transition-all text-left flex items-center justify-between gap-4 cursor-pointer group"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-[#171921] border border-[#D4AF37]/30 flex items-center justify-center shrink-0 text-[#D4AF37]">
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="font-display text-base font-semibold text-[#F4F5F7] group-hover:text-[#E6C667] transition-colors">
                            {role.title}
                          </div>
                          <p className="text-xs text-[#9AA1AE] leading-relaxed">
                            {role.summary}
                          </p>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-[#8D95A3] group-hover:text-[#E6C667] shrink-0 transition-colors" />
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <button
                type="button"
                onClick={handleBackToOptions}
                className="inline-flex min-h-[40px] items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0F1014] border border-[#22242D] text-xs font-medium text-[#C0C5CE] hover:text-[#F4F5F7] hover:border-[#3A3D4B] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to login options</span>
              </button>

              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                  <activeConfig.icon className="w-4 h-4" />
                  <span>{activeConfig.title}</span>
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F5F7]">
                  {activeConfig.headline}
                </h1>
                <p className="text-sm text-[#C0C5CE] leading-relaxed">
                  {activeConfig.summary}
                </p>
              </div>

              <div className="text-xs text-[#A0A7B4] bg-[#0F1014] border border-[#1E2028] rounded-xl px-4 py-3 leading-relaxed">
                {activeConfig.restrictionNotice}
              </div>

              {displayError && (
                <div
                  role="alert"
                  className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3 leading-relaxed flex items-start gap-2.5"
                >
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#FCA5A5]" />
                  <span>{displayError}</span>
                </div>
              )}

              {infoMsg && (
                <div className="text-xs text-[#F4E3A1] bg-[#1E1A0D] border border-[#D4AF37]/40 rounded-xl px-4 py-3 leading-relaxed">
                  {infoMsg}
                </div>
              )}

              <div className="space-y-4">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleGoogleLogin}
                  className="w-full min-h-[48px] py-3 px-5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm flex items-center justify-center gap-2.5 hover:opacity-95 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
                >
                  <span>{busy ? 'Verifying Role...' : `Continue with Google (${activeConfig.title})`}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </button>

                <div className="flex items-center gap-3 text-xs text-[#7D8594]">
                  <div className="flex-1 h-px bg-[#22242D]" />
                  <span>or use email credentials</span>
                  <div className="flex-1 h-px bg-[#22242D]" />
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAuthMode('email_signin')}
                    className={`flex-1 min-h-[40px] py-2 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                      authMode === 'email_signin'
                        ? 'bg-[#17181E] border-[#D4AF37]/40 text-[#F4F5F7]'
                        : 'bg-[#0F1014] border-[#22242D] text-[#A0A7B4] hover:text-[#F4F5F7]'
                    }`}
                  >
                    Email Sign In
                  </button>
                  {selectedRole === 'client' && (
                    <button
                      type="button"
                      onClick={() => setAuthMode('email_register')}
                      className={`flex-1 min-h-[40px] py-2 px-3 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        authMode === 'email_register'
                          ? 'bg-[#17181E] border-[#D4AF37]/40 text-[#F4F5F7]'
                          : 'bg-[#0F1014] border-[#22242D] text-[#A0A7B4] hover:text-[#F4F5F7]'
                      }`}
                    >
                      New Member Sign Up
                    </button>
                  )}
                </div>

                {authMode !== 'google' && (
                  <form
                    onSubmit={handleEmailSubmit}
                    className="space-y-3 bg-[#0F1014] border border-[#22242D] rounded-2xl p-4"
                  >
                    {authMode === 'email_register' && selectedRole === 'client' && (
                      <label className="block space-y-1">
                        <span className="text-xs text-[#C0C5CE]">Full Name</span>
                        <div className="relative">
                          <User className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            required
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Arjun Mehta"
                            className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                      </label>
                    )}

                    <label className="block space-y-1">
                      <span className="text-xs text-[#C0C5CE]">Email Address</span>
                      <div className="relative">
                        <Mail className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="account@example.com"
                          className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                    </label>

                    <label className="block space-y-1">
                      <span className="text-xs text-[#C0C5CE]">Password</span>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="password"
                          required
                          minLength={6}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Minimum 6 characters"
                          className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                    </label>

                    <button
                      type="submit"
                      disabled={busy}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#1D1F27] border border-[#D4AF37]/50 text-[#E6C667] font-semibold text-sm hover:bg-[#252833] transition-colors cursor-pointer"
                    >
                      {busy
                        ? 'Verifying...'
                        : authMode === 'email_register'
                          ? 'Create Member Account'
                          : `Sign In (${activeConfig.title})`}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
