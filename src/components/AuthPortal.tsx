import { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  Mail,
  Phone,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  User,
  UserCheck,
} from 'lucide-react';
import { apiSendRegistrationOtp, apiVerifyRegistrationOtp } from '../lib/api';
import { auth, BOOTSTRAPPED_ADMIN_EMAIL, googleProvider } from '../lib/firebase';
import { checkAndReserveRegistryLocks, normalizeBrandName, normalizeMobileValue } from '../lib/hiveService';
import { type LoginPortalChoice } from '../types/hive';
import { PWAInstallBanner, PWAInstallButton } from './PWAInstallBanner';
import { HERO_GYM_URL, HIVE_LOGO_URL, resolveBrandLogoUrl } from './SplashScreen';

interface AuthPortalProps {
  selectedPortal: LoginPortalChoice | null;
  onSelectPortal: (portal: LoginPortalChoice | null) => void;
  authError: string | null;
  onClearError: () => void;
  onBeginLogin: (portal: LoginPortalChoice, regMeta?: { mobile?: string; mobileVerified?: boolean }) => void;
  onAuthenticated: (portal: LoginPortalChoice, regMeta?: { mobile?: string; mobileVerified?: boolean }) => Promise<void>;
  logoUrl?: string;
  gymName?: string;
}

const PORTAL_OPTIONS: {
  id: LoginPortalChoice;
  title: string;
  headline: string;
  summary: string;
  restrictionNotice: string;
  icon: typeof UserCheck;
}[] = [
  {
    id: 'client',
    title: '1. Client Login / Registration',
    headline: 'Member Access & New Sign-Up',
    summary:
      'Register with Mobile OTP & Email Verification, complete your health check, track daily weights, GPS check-in & renewals.',
    restrictionNotice:
      'Open to registered HiveFitness members and first-time client sign-ups. Admin & Staff credentials are rejected here.',
    icon: UserCheck,
  },
  {
    id: 'staff_portal',
    title: '2. Admin / Staff Login',
    headline: 'Management, Reception & Coaching Portal',
    summary:
      'Unified login for Administrators, Reception Staff, and Trainers (Trainers operate under Staff access permissions).',
    restrictionNotice: `Restricted to HiveFitness Administration (${BOOTSTRAPPED_ADMIN_EMAIL}) and Admin-provisioned Staff / Trainer accounts.`,
    icon: ShieldCheck,
  },
];

export function AuthPortal({
  selectedPortal,
  onSelectPortal,
  authError,
  onClearError,
  onBeginLogin,
  onAuthenticated,
  logoUrl,
  gymName,
}: AuthPortalProps) {
  const [clientTab, setClientTab] = useState<'login' | 'register' | 'forgot'>('login');
  const [staffTab, setStaffTab] = useState<'login' | 'forgot'>('login');

  // Shared credentials
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');

  // Mobile OTP state during first-time registration
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpPreview, setOtpPreview] = useState<string | null>(null);
  const [mobileVerified, setMobileVerified] = useState(false);
  const [otpBusy, setOtpBusy] = useState(false);

  // Pending Email Verification interactive gate
  const [awaitingEmailVerification, setAwaitingEmailVerification] = useState(false);
  const [pendingRegMobile, setPendingRegMobile] = useState('');

  const [localError, setLocalError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeConfig = PORTAL_OPTIONS.find((p) => p.id === selectedPortal) || null;
  const displayError = localError || authError;
  const activeLogo = resolveBrandLogoUrl(logoUrl);
  const displayName = normalizeBrandName(gymName);

  function resetTransientState() {
    setLocalError(null);
    setInfoMsg(null);
    setAwaitingEmailVerification(false);
    onClearError();
  }

  function handleChoosePortal(portal: LoginPortalChoice) {
    resetTransientState();
    setClientTab('login');
    setStaffTab('login');
    onSelectPortal(portal);
  }

  function handleBackToOptions() {
    resetTransientState();
    onSelectPortal(null);
  }

  async function handleSendMobileOtp() {
    const cleanMobile = normalizeMobileValue(mobile);
    if (cleanMobile.length < 10) {
      setLocalError('Enter a valid 10-digit mobile number to receive an OTP.');
      return;
    }
    setOtpBusy(true);
    setLocalError(null);
    setInfoMsg(null);
    try {
      const res = await apiSendRegistrationOtp(mobile.trim(), fullName.trim());
      setOtpSent(true);
      setOtpPreview(res.previewOtp || null);
      setMobileVerified(false);
      setInfoMsg(`OTP dispatched to ${res.maskedMobile} (valid for ${res.expiryMinutes} minutes).`);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send mobile OTP.');
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleVerifyMobileOtp() {
    if (!otpCode.trim()) return;
    setOtpBusy(true);
    setLocalError(null);
    try {
      await apiVerifyRegistrationOtp(mobile.trim(), otpCode.trim());
      setMobileVerified(true);
      setInfoMsg('Mobile number verified! Now submit to complete email verification.');
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Invalid OTP code.');
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleGoogleLogin() {
    if (!selectedPortal) return;
    setBusy(true);
    resetTransientState();
    onBeginLogin(selectedPortal);
    try {
      await signInWithPopup(auth, googleProvider);
      await onAuthenticated(selectedPortal);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleClientRegisterSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    setInfoMsg(null);
    onClearError();

    if (!fullName.trim()) {
      setLocalError('Full Name is required.');
      return;
    }
    if (!mobileVerified) {
      setLocalError('Please verify your Mobile Number using the OTP step before creating your account.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setLocalError('Password and Confirm Password do not match.');
      return;
    }

    setBusy(true);
    try {
      onBeginLogin('client', { mobile: mobile.trim(), mobileVerified: true });
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      try {
        await checkAndReserveRegistryLocks({
          uid: cred.user.uid,
          email: email.trim().toLowerCase(),
          mobile: mobile.trim(),
        });
      } catch (dupErr: unknown) {
        await deleteUser(cred.user).catch(() => {});
        throw dupErr;
      }

      await updateProfile(cred.user, { displayName: fullName.trim() });
      await sendEmailVerification(cred.user);

      setPendingRegMobile(mobile.trim());
      setAwaitingEmailVerification(true);
      setInfoMsg(
        `Verification link sent to ${email.trim()}. Open your inbox, click the verification link, then tap "I've Verified Email — Continue".`,
      );
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/email-already-in-use')) {
        setLocalError('This Email ID is already registered. Please switch to Login or reset your password.');
      } else if (raw.includes('auth/operation-not-allowed')) {
        setLocalError(
          'Email/Password sign-in is disabled in Firebase Console. Use Google Sign-In above or enable Email/Password under Authentication > Sign-in method.',
        );
      } else {
        setLocalError(raw);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckVerifiedAndProceed() {
    setBusy(true);
    setLocalError(null);
    try {
      const current = auth.currentUser;
      if (!current) {
        setAwaitingEmailVerification(false);
        setClientTab('login');
        setLocalError('Please sign in with your verified email and password.');
        return;
      }
      await current.reload();
      if (!current.emailVerified) {
        setLocalError('Email is not verified yet. Please click the verification link in your inbox and try again.');
        return;
      }
      await current.getIdToken(true);
      await onAuthenticated('client', {
        mobile: pendingRegMobile || mobile.trim(),
        mobileVerified: true,
      });
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to complete verification.');
    } finally {
      setBusy(false);
    }
  }

  async function handleResendVerification() {
    const current = auth.currentUser;
    if (!current) return;
    setBusy(true);
    setLocalError(null);
    try {
      await sendEmailVerification(current);
      setInfoMsg(`Fresh verification email sent to ${current.email}. Check your spam folder too.`);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Failed to resend verification email.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePasswordSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPortal) return;
    setBusy(true);
    resetTransientState();

    try {
      onBeginLogin(selectedPortal);
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      if (!cred.user.emailVerified) {
        await sendEmailVerification(cred.user).catch(() => {});
        setAwaitingEmailVerification(true);
        setInfoMsg(
          `Your email ${cred.user.email} is not verified yet. A fresh verification link has been sent to your inbox.`,
        );
        setBusy(false);
        return;
      }
      await onAuthenticated(selectedPortal);
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : String(err);
      if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password')) {
        setLocalError('Invalid email or password. Use Forgot Password if you need to reset it.');
      } else if (raw.includes('auth/operation-not-allowed')) {
        setLocalError(
          'Email/Password login is disabled in Firebase Console. Use Continue with Google above or enable Email/Password auth.',
        );
      } else {
        setLocalError(raw);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim()) {
      setLocalError('Enter your registered email address.');
      return;
    }
    setBusy(true);
    setLocalError(null);
    setInfoMsg(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setInfoMsg(`Password reset email sent to ${email.trim()}. Follow the link in your inbox to set a new password.`);
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#070709] text-[#F4F5F7] flex flex-col">
      <PWAInstallBanner />
      <div className="flex-1 grid lg:grid-cols-12">
        {/* Left Hero Column (Desktop) */}
        <div className="hidden lg:flex lg:col-span-6 relative overflow-hidden border-r border-[#1F2129] flex-col justify-between p-10">
          <img
            src={HERO_GYM_URL}
            alt="HiveFitness training floor"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#070709] via-[#070709]/65 to-[#070709]/40"
          />

          <div className="relative z-10 flex items-center justify-between gap-3.5">
            <div className="flex items-center gap-3.5">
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
                {displayName === 'HiveFitness' ? (
                  <>
                    HIVE <span className="text-[#D4AF37]">FITNESS</span>
                  </>
                ) : (
                  displayName
                )}
              </span>
            </div>
            <PWAInstallButton />
          </div>

          <div className="relative z-10 max-w-lg space-y-4">
            <p className="text-xs font-medium tracking-widest text-[#D4AF37] uppercase">
              Run For Your Health · Start Your Journey
            </p>
            <h2 className="font-display text-4xl font-bold leading-tight text-[#F4F5F7]">
              Smart gym attendance, daily transformation tracking &amp; digital memberships.
            </h2>
            <p className="text-sm text-[#C0C5CE] leading-relaxed">
              Built for HiveFitness with OTP &amp; email verified sign-up, 10-point medical screening, GPS floor attendance, immutable weight tracking, and flexible Staff &amp; Trainer permissions.
            </p>
            <div className="pt-2 flex items-center gap-4 text-xs text-[#C0C5CE]">
              <span>2 Focused Portals</span>
              <span aria-hidden="true">·</span>
              <span>GPS Check-In (10m Perimeter)</span>
              <span aria-hidden="true">·</span>
              <span>Android App &amp; Web</span>
            </div>
          </div>
        </div>

        {/* Right Login Column */}
        <div className="lg:col-span-6 flex items-center justify-center p-5 sm:p-10">
          <div className="w-full max-w-md space-y-6">
            {/* Mobile Header Brand */}
            <div className="flex lg:hidden items-center justify-between gap-3">
              <div className="flex items-center gap-3">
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
                  {displayName === 'HiveFitness' ? (
                    <>
                      HIVE <span className="text-[#D4AF37]">FITNESS</span>
                    </>
                  ) : (
                    displayName
                  )}
                </span>
              </div>
              <PWAInstallButton compact />
            </div>

            {!activeConfig ? (
              <div className="space-y-6">
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F4F5F7]">
                    Welcome to HiveFitness
                  </h1>
                  <p className="text-sm text-[#C0C5CE] leading-relaxed">
                    Select one of the two official login options to continue.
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

                <div className="space-y-3.5" role="list" aria-label="Login Options">
                  {PORTAL_OPTIONS.map((portal) => {
                    const Icon = portal.icon;
                    return (
                      <button
                        key={portal.id}
                        type="button"
                        onClick={() => handleChoosePortal(portal.id)}
                        className="w-full min-h-[88px] p-5 rounded-2xl bg-[#0F1014] border border-[#22242D] hover:border-[#D4AF37]/65 hover:bg-[#14161D] transition-all text-left flex items-center justify-between gap-4 cursor-pointer group"
                      >
                        <div className="flex items-start gap-3.5 min-w-0">
                          <div className="w-12 h-12 rounded-xl bg-[#171921] border border-[#D4AF37]/30 flex items-center justify-center shrink-0 text-[#D4AF37]">
                            <Icon className="w-5 h-5" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="font-display text-base font-semibold text-[#F4F5F7] group-hover:text-[#E6C667] transition-colors">
                              {portal.title}
                            </div>
                            <p className="text-xs text-[#9AA1AE] leading-relaxed">
                              {portal.summary}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="w-4 h-4 text-[#8D95A3] group-hover:text-[#E6C667] shrink-0 transition-colors" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : awaitingEmailVerification ? (
              <div className="space-y-5 bg-[#0F1014] border border-[#D4AF37]/40 rounded-2xl p-6">
                <div className="w-12 h-12 rounded-xl bg-[#171921] border border-[#D4AF37]/40 flex items-center justify-center text-[#E6C667]">
                  <Mail className="w-6 h-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-xl font-bold text-[#F4F5F7]">
                    Verify Your Email to Continue
                  </h2>
                  <p className="text-xs text-[#C0C5CE] leading-relaxed">
                    We sent a verification link to <strong className="text-[#E6C667]">{email}</strong>. Click the link in your inbox, then tap Continue below.
                  </p>
                </div>

                {displayError && (
                  <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-4 py-3">
                    {displayError}
                  </div>
                )}
                {infoMsg && (
                  <div className="text-xs text-[#F4E3A1] bg-[#1E1A0D] border border-[#D4AF37]/40 rounded-xl px-4 py-3">
                    {infoMsg}
                  </div>
                )}

                <div className="space-y-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleCheckVerifiedAndProceed}
                    className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>{busy ? 'Checking Verification...' : "I've Verified Email — Continue"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResendVerification}
                    className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#171921] border border-[#272932] text-xs font-medium text-[#C0C5CE] flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Resend Verification Email</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await signOut(auth).catch(() => {});
                      setAwaitingEmailVerification(false);
                      setClientTab('login');
                    }}
                    className="w-full min-h-[40px] text-xs text-[#8D95A3] hover:text-[#F4F5F7] cursor-pointer"
                  >
                    Back to Login
                  </button>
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

                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#D4AF37]">
                    <activeConfig.icon className="w-4 h-4" />
                    <span>{activeConfig.title}</span>
                  </div>
                  <h1 className="font-display text-2xl font-bold text-[#F4F5F7]">
                    {activeConfig.headline}
                  </h1>
                  <p className="text-xs text-[#A0A7B4] leading-relaxed">
                    {activeConfig.restrictionNotice}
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

                {infoMsg && (
                  <div className="text-xs text-[#F4E3A1] bg-[#1E1A0D] border border-[#D4AF37]/40 rounded-xl px-4 py-3 leading-relaxed">
                    {infoMsg}
                  </div>
                )}

                {/* CLIENT PORTAL */}
                {selectedPortal === 'client' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-3 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          resetTransientState();
                          setClientTab('login');
                        }}
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                          clientTab === 'login'
                            ? 'bg-[#171921] border-[#D4AF37]/50 text-[#E6C667]'
                            : 'bg-[#0F1014] border-[#22242D] text-[#A0A7B4]'
                        }`}
                      >
                        Existing Login
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          resetTransientState();
                          setClientTab('register');
                        }}
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                          clientTab === 'register'
                            ? 'bg-[#171921] border-[#D4AF37]/50 text-[#E6C667]'
                            : 'bg-[#0F1014] border-[#22242D] text-[#A0A7B4]'
                        }`}
                      >
                        New Registration
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          resetTransientState();
                          setClientTab('forgot');
                        }}
                        className={`min-h-[40px] px-2.5 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                          clientTab === 'forgot'
                            ? 'bg-[#171921] border-[#D4AF37]/50 text-[#E6C667]'
                            : 'bg-[#0F1014] border-[#22242D] text-[#A0A7B4]'
                        }`}
                      >
                        Reset Password
                      </button>
                    </div>

                    {clientTab === 'login' && (
                      <div className="space-y-4">
                        <form
                          onSubmit={handlePasswordSignIn}
                          className="space-y-3 bg-[#0F1014] border border-[#22242D] rounded-2xl p-4"
                        >
                          <label className="block space-y-1">
                            <span className="text-xs text-[#C0C5CE]">Email ID *</span>
                            <div className="relative">
                              <Mail className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="member@example.com"
                                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                              />
                            </div>
                          </label>
                          <label className="block space-y-1">
                            <span className="text-xs text-[#C0C5CE]">Password *</span>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="password"
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Enter password"
                                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7] focus:outline-none focus:border-[#D4AF37]"
                              />
                            </div>
                          </label>
                          <button
                            type="submit"
                            disabled={busy}
                            className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm cursor-pointer"
                          >
                            {busy ? 'Signing In...' : 'Sign In as Client'}
                          </button>
                        </form>

                        <div className="flex items-center gap-3 text-xs text-[#7D8594]">
                          <div className="flex-1 h-px bg-[#22242D]" />
                          <span>or quick verified login</span>
                          <div className="flex-1 h-px bg-[#22242D]" />
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleGoogleLogin}
                          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#14161D] border border-[#272932] text-[#F4F5F7] font-medium text-xs hover:border-[#D4AF37]/50 cursor-pointer flex items-center justify-center gap-2"
                        >
                          <span>Continue with Google (Client)</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>

                        <div className="text-center text-xs text-[#8D95A3]">
                          First time here?{' '}
                          <button
                            type="button"
                            onClick={() => setClientTab('register')}
                            className="text-[#E6C667] font-semibold underline cursor-pointer"
                          >
                            Create Client Account
                          </button>
                        </div>
                      </div>
                    )}

                    {clientTab === 'register' && (
                      <form
                        onSubmit={handleClientRegisterSubmit}
                        className="space-y-3 bg-[#0F1014] border border-[#22242D] rounded-2xl p-4"
                      >
                        <label className="block space-y-1">
                          <span className="text-xs text-[#C0C5CE]">Full Name *</span>
                          <div className="relative">
                            <User className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              required
                              value={fullName}
                              onChange={(e) => setFullName(e.target.value)}
                              placeholder="Your Full Name"
                              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7]"
                            />
                          </div>
                        </label>

                        <div className="space-y-2">
                          <span className="text-xs text-[#C0C5CE]">Mobile Number + OTP Verification *</span>
                          <div className="flex gap-2">
                            <div className="relative flex-1">
                              <Phone className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="tel"
                                required
                                disabled={mobileVerified}
                                value={mobile}
                                onChange={(e) => {
                                  setMobile(e.target.value);
                                  setMobileVerified(false);
                                }}
                                placeholder="9876543210"
                                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7] disabled:opacity-60"
                              />
                            </div>
                            <button
                              type="button"
                              disabled={otpBusy || mobileVerified}
                              onClick={handleSendMobileOtp}
                              className="min-h-[44px] px-3.5 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] whitespace-nowrap cursor-pointer disabled:opacity-50"
                            >
                              {mobileVerified ? 'Verified ✓' : otpSent ? 'Resend OTP' : 'Send OTP'}
                            </button>
                          </div>

                          {otpSent && !mobileVerified && (
                            <div className="space-y-2 bg-[#15130C] border border-[#D4AF37]/30 rounded-xl p-3">
                              {otpPreview && (
                                <div className="text-[11px] text-[#F4E3A1]">
                                  Verification Code:{' '}
                                  <strong className="font-mono text-sm text-[#F4F5F7]">{otpPreview}</strong>
                                </div>
                              )}
                              <div className="flex gap-2">
                                <input
                                  type="text"
                                  maxLength={6}
                                  value={otpCode}
                                  onChange={(e) => setOtpCode(e.target.value)}
                                  placeholder="Enter 6-digit OTP"
                                  className="flex-1 min-h-[40px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-1.5 text-sm font-mono tracking-widest text-[#F4F5F7]"
                                />
                                <button
                                  type="button"
                                  disabled={otpBusy || otpCode.trim().length < 6}
                                  onClick={handleVerifyMobileOtp}
                                  className="min-h-[40px] px-3.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] text-xs font-semibold cursor-pointer disabled:opacity-50"
                                >
                                  Verify OTP
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        <label className="block space-y-1">
                          <span className="text-xs text-[#C0C5CE]">Email ID *</span>
                          <div className="relative">
                            <Mail className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                            <input
                              type="email"
                              required
                              value={email}
                              onChange={(e) => setEmail(e.target.value)}
                              placeholder="name@example.com"
                              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7]"
                            />
                          </div>
                        </label>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="block space-y-1">
                            <span className="text-xs text-[#C0C5CE]">Password *</span>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder="Min 6 chars"
                              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                            />
                          </label>
                          <label className="block space-y-1">
                            <span className="text-xs text-[#C0C5CE]">Confirm Password *</span>
                            <input
                              type="password"
                              required
                              minLength={6}
                              value={confirmPassword}
                              onChange={(e) => setConfirmPassword(e.target.value)}
                              placeholder="Confirm password"
                              className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                            />
                          </label>
                        </div>

                        <button
                          type="submit"
                          disabled={busy || !mobileVerified}
                          className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm disabled:opacity-45 cursor-pointer"
                        >
                          {busy ? 'Creating Verified Account...' : 'Register & Verify Email'}
                        </button>

                        <div className="text-center text-xs text-[#8D95A3] pt-1">
                          Already registered?{' '}
                          <button
                            type="button"
                            onClick={() => setClientTab('login')}
                            className="text-[#E6C667] font-semibold underline cursor-pointer"
                          >
                            Login here
                          </button>
                        </div>
                      </form>
                    )}

                    {clientTab === 'forgot' && (
                      <form
                        onSubmit={handleForgotPassword}
                        className="space-y-3 bg-[#0F1014] border border-[#22242D] rounded-2xl p-4"
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#E6C667]">
                          <KeyRound className="w-4 h-4" />
                          <span>Client Password Reset</span>
                        </div>
                        <label className="block space-y-1">
                          <span className="text-xs text-[#C0C5CE]">Registered Email Address *</span>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="member@example.com"
                            className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                          />
                        </label>
                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm cursor-pointer"
                        >
                          {busy ? 'Sending Reset Link...' : 'Send Password Reset Email'}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* ADMIN / STAFF PORTAL */}
                {selectedPortal === 'staff_portal' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          resetTransientState();
                          setStaffTab('login');
                        }}
                        className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                          staffTab === 'login'
                            ? 'bg-[#171921] border-[#D4AF37]/50 text-[#E6C667]'
                            : 'bg-[#0F1014] border-[#22242D] text-[#A0A7B4]'
                        }`}
                      >
                        Admin / Staff Sign In
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          resetTransientState();
                          setStaffTab('forgot');
                        }}
                        className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                          staffTab === 'forgot'
                            ? 'bg-[#171921] border-[#D4AF37]/50 text-[#E6C667]'
                            : 'bg-[#0F1014] border-[#22242D] text-[#A0A7B4]'
                        }`}
                      >
                        Reset Password
                      </button>
                    </div>

                    {staffTab === 'login' ? (
                      <div className="space-y-4">
                        <form
                          onSubmit={handlePasswordSignIn}
                          className="space-y-3 bg-[#0F1014] border border-[#22242D] rounded-2xl p-4"
                        >
                          <label className="block space-y-1">
                            <span className="text-xs text-[#C0C5CE]">Work Email ID *</span>
                            <div className="relative">
                              <Mail className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="email"
                                required
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="staff@hivefitness.com"
                                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7]"
                              />
                            </div>
                          </label>
                          <label className="block space-y-1">
                            <span className="text-xs text-[#C0C5CE]">Password *</span>
                            <div className="relative">
                              <Lock className="w-4 h-4 text-[#7D8594] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="password"
                                required
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                placeholder="Provided by Admin"
                                className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl pl-9 pr-3 py-2 text-sm text-[#F4F5F7]"
                              />
                            </div>
                          </label>
                          <button
                            type="submit"
                            disabled={busy}
                            className="w-full min-h-[46px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm cursor-pointer"
                          >
                            {busy ? 'Verifying Role...' : 'Sign In (Admin / Staff / Trainer)'}
                          </button>
                        </form>

                        <div className="flex items-center gap-3 text-xs text-[#7D8594]">
                          <div className="flex-1 h-px bg-[#22242D]" />
                          <span>or Google Workspace Auth</span>
                          <div className="flex-1 h-px bg-[#22242D]" />
                        </div>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={handleGoogleLogin}
                          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#14161D] border border-[#272932] text-[#F4F5F7] font-medium text-xs hover:border-[#D4AF37]/50 cursor-pointer flex items-center justify-center gap-2"
                        >
                          <span>Continue with Google (Admin / Staff)</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <form
                        onSubmit={handleForgotPassword}
                        className="space-y-3 bg-[#0F1014] border border-[#22242D] rounded-2xl p-4"
                      >
                        <div className="flex items-center gap-2 text-xs font-semibold text-[#E6C667]">
                          <KeyRound className="w-4 h-4" />
                          <span>Admin / Staff Password Reset</span>
                        </div>
                        <label className="block space-y-1">
                          <span className="text-xs text-[#C0C5CE]">Assigned Work Email *</span>
                          <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="staff@hivefitness.com"
                            className="w-full min-h-[44px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-sm text-[#F4F5F7]"
                          />
                        </label>
                        <button
                          type="submit"
                          disabled={busy}
                          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-sm cursor-pointer"
                        >
                          {busy ? 'Sending Reset Link...' : 'Send Password Reset Email'}
                        </button>
                      </form>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
