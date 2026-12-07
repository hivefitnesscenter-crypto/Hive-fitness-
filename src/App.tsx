import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { AlertTriangle, LogOut, ShieldAlert } from 'lucide-react';
import { AuthPortal } from './components/AuthPortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SplashScreen } from './components/SplashScreen';
import { AdminDashboard } from './components/dashboards/AdminDashboard';
import { ClientDashboard } from './components/dashboards/ClientDashboard';
import { StaffDashboard } from './components/dashboards/StaffDashboard';
import { auth, testConnection } from './lib/firebase';
import {
  fetchNotifications,
  fetchPublicBranding,
  markNotificationRead,
  normalizeBrandName,
  readCachedBranding,
  resolveOrProvisionUser,
  restoreVerifiedUserSession,
  type BrandConfig,
} from './lib/hiveService';
import {
  type AppSettings,
  type LoginPortalChoice,
  type NotificationItem,
  type UserProfile,
  type UserRole,
} from './types/hive';

type ParsedRoute =
  | { kind: 'home' }
  | { kind: 'login'; portal: LoginPortalChoice }
  | { kind: 'dashboard'; role: UserRole }
  | { kind: 'unknown' };

function parseAppRoute(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return { kind: 'home' };

  if (clean === '/client' || clean === '/client/login') {
    return { kind: 'login', portal: 'client' };
  }
  if (clean.startsWith('/client/')) {
    return { kind: 'dashboard', role: 'client' };
  }

  // Strictly two login options: 1. Client Login / Registration, 2. Admin / Staff Login
  if (
    clean === '/staff' ||
    clean === '/staff/login' ||
    clean === '/admin' ||
    clean === '/admin/login'
  ) {
    return { kind: 'login', portal: 'staff_portal' };
  }
  if (clean.startsWith('/staff/')) {
    return { kind: 'dashboard', role: 'staff' };
  }
  if (clean.startsWith('/admin/')) {
    return { kind: 'dashboard', role: 'admin' };
  }

  return { kind: 'unknown' };
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  staff: 'Staff / Trainer',
  client: 'Client',
};

interface RegMeta {
  mobile?: string;
  mobileVerified?: boolean;
}

function HiveFitnessAppInner() {
  const [showSplash, setShowSplash] = useState(true);
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || '/');
  const initialRoute = parseAppRoute(window.location.pathname || '/');

  const [selectedPortal, setSelectedPortal] = useState<LoginPortalChoice | null>(
    initialRoute.kind === 'login' ? initialRoute.portal : null,
  );
  const activePortalRef = useRef<LoginPortalChoice | null>(null);
  const regMetaRef = useRef<RegMeta | null>(null);
  const syncInFlightRef = useRef<string | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [branding, setBranding] = useState<BrandConfig>(() => readCachedBranding());
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  const navigateUrl = useCallback((nextPath: string, replace = false) => {
    if (window.location.pathname !== nextPath) {
      if (replace) {
        window.history.replaceState({}, '', nextPath);
      } else {
        window.history.pushState({}, '', nextPath);
      }
    }
    setCurrentPath(nextPath);
  }, []);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const next = window.location.pathname || '/';
      setCurrentPath(next);
      const parsed = parseAppRoute(next);
      if (parsed.kind === 'login') {
        setSelectedPortal(parsed.portal);
      } else if (parsed.kind === 'home') {
        setSelectedPortal(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    testConnection();
    fetchPublicBranding().then(setBranding).catch(() => {});
    const timer = setTimeout(() => setShowSplash(false), 1100);
    return () => clearTimeout(timer);
  }, []);

  const verifyAndLoadSession = useCallback(
    async (user: User, explicitPortal: LoginPortalChoice | null, explicitRegMeta?: RegMeta | null) => {
      const key = `${user.uid}:${explicitPortal || 'restore'}`;
      if (syncInFlightRef.current === key) return;
      syncInFlightRef.current = key;

      try {
        if (!user.email) {
          setAuthError('Authenticated account does not provide a verified email address.');
          setUserProfile(null);
          await signOut(auth);
          return;
        }

        if (!user.emailVerified) {
          // If interactive email verification gate is in progress inside AuthPortal, keep Auth user alive so user can click Resend or "I've Verified Email"
          if (explicitPortal) {
            setUserProfile(null);
            return;
          }
          setAuthError('Please verify your email address before accessing HiveFitness.');
          setUserProfile(null);
          await signOut(auth);
          return;
        }

        if (explicitPortal) {
          const meta = explicitRegMeta || regMetaRef.current;
          const res = await resolveOrProvisionUser({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName || user.email.split('@')[0],
            requestedPortal: explicitPortal,
            mobile: meta?.mobile,
            mobileVerified: meta?.mobileVerified,
          });

          if (res.error) {
            activePortalRef.current = null;
            regMetaRef.current = null;
            setAuthError(res.error);
            setUserProfile(null);
            await signOut(auth);
            return;
          }

          activePortalRef.current = null;
          regMetaRef.current = null;
          setAuthError(null);
          setUserProfile(res.profile);
          const notifs = await fetchNotifications(res.profile.role, res.profile.uid);
          setNotifications(notifs);
          navigateUrl(`/${res.profile.role}/dashboard`);
          return;
        }

        const restored = await restoreVerifiedUserSession(user.uid);
        if (restored.error || !restored.profile) {
          setAuthError(restored.error || null);
          setUserProfile(null);
          await signOut(auth);
          return;
        }

        setAuthError(null);
        setUserProfile(restored.profile);
        const notifs = await fetchNotifications(restored.profile.role, restored.profile.uid);
        setNotifications(notifs);
      } finally {
        syncInFlightRef.current = null;
      }
    },
    [navigateUrl],
  );

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setUserProfile(null);
        setNotifications([]);
        return;
      }
      try {
        await verifyAndLoadSession(user, activePortalRef.current, regMetaRef.current);
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify user session.');
        setUserProfile(null);
      }
    });
    return unsub;
  }, [verifyAndLoadSession]);

  function handleSelectPortal(portal: LoginPortalChoice | null) {
    setSelectedPortal(portal);
    if (portal === 'client') {
      navigateUrl('/client/login');
    } else if (portal === 'staff_portal') {
      navigateUrl('/staff/login');
    } else {
      navigateUrl('/');
    }
  }

  function handleBeginLogin(portal: LoginPortalChoice, regMeta?: RegMeta) {
    activePortalRef.current = portal;
    regMetaRef.current = regMeta || null;
    setSelectedPortal(portal);
  }

  async function handleAuthenticated(portal: LoginPortalChoice, regMeta?: RegMeta) {
    activePortalRef.current = portal;
    if (regMeta) {
      regMetaRef.current = regMeta;
    }
    setSelectedPortal(portal);
    const current = auth.currentUser;
    if (current) {
      await verifyAndLoadSession(current, portal, regMeta || regMetaRef.current);
    }
  }

  async function handleRefreshNotifications() {
    if (!userProfile) return;
    const notifs = await fetchNotifications(userProfile.role, userProfile.uid);
    setNotifications(notifs);
  }

  async function handleMarkRead(id: string) {
    await markNotificationRead(id);
    setNotifications((prev) =>
      prev.map((n) => (n.notificationId === id ? { ...n, isRead: true } : n)),
    );
  }

  async function handleSignOut() {
    activePortalRef.current = null;
    regMetaRef.current = null;
    await signOut(auth);
    setUserProfile(null);
    setAuthError(null);
    setSelectedPortal(null);
    navigateUrl('/');
  }

  const displayName = normalizeBrandName(branding.gymName);

  const quotaBanner = gmpQuotaExceeded ? (
    <div
      role="alert"
      className="sticky top-0 z-[100] w-full bg-[#2B1215] border-b border-[#7F1D1D] text-[#FCA5A5] px-4 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2 shadow-lg"
    >
      <div className="flex items-center gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0 text-[#F4E3A1]" />
        <span>
          Google Maps Platform Demo quota exceeded for today. Map views may be restricted until quota resets or a billed Cloud project key is configured.
        </span>
      </div>
      <div className="flex items-center gap-3">
        <a
          href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
          target="_blank"
          rel="noreferrer"
          className="underline font-semibold text-[#F4E3A1] hover:text-white"
        >
          Quota Guide
        </a>
        <button
          type="button"
          onClick={() => setGmpQuotaExceeded(false)}
          className="px-2 py-0.5 rounded border border-[#7F1D1D] text-[#FCA5A5] hover:bg-[#3F1A1E] cursor-pointer"
        >
          Dismiss
        </button>
      </div>
    </div>
  ) : null;

  if (showSplash) {
    return (
      <>
        {quotaBanner}
        <SplashScreen
          logoUrl={branding.logoUrl}
          gymName={displayName}
          onContinue={() => setShowSplash(false)}
        />
      </>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#070709] text-[#C0C5CE] flex flex-col">
        {quotaBanner}
        <div className="flex-1 flex items-center justify-center text-sm">
          Initializing {displayName}...
        </div>
      </div>
    );
  }

  const parsedRoute = parseAppRoute(currentPath);

  if (!firebaseUser || !userProfile) {
    return (
      <>
        {quotaBanner}
        <AuthPortal
          selectedPortal={selectedPortal}
          onSelectPortal={handleSelectPortal}
          authError={authError}
          onClearError={() => setAuthError(null)}
          onBeginLogin={handleBeginLogin}
          onAuthenticated={handleAuthenticated}
          logoUrl={branding.logoUrl}
          gymName={displayName}
        />
      </>
    );
  }

  const isUnauthorizedManualUrl =
    parsedRoute.kind === 'unknown' ||
    (parsedRoute.kind === 'dashboard' && parsedRoute.role !== userProfile.role);

  if (isUnauthorizedManualUrl) {
    return (
      <div className="min-h-screen bg-[#070709] text-[#F4F5F7] flex flex-col">
        {quotaBanner}
        <div className="flex-1 flex items-center justify-center p-5">
          <div className="w-full max-w-md bg-[#0F1014] border border-[#7F1D1D] rounded-2xl p-6 sm:p-8 space-y-5">
            <div className="w-12 h-12 rounded-xl bg-[#2B1215] border border-[#7F1D1D] flex items-center justify-center text-[#FCA5A5]">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-widest text-[#FCA5A5]">
                403 · Access Denied
              </p>
              <h1 className="font-display text-2xl font-bold text-[#F4F5F7]">
                Unauthorized Portal Route
              </h1>
              <p className="text-sm text-[#C0C5CE] leading-relaxed">
                Your account is authenticated as{' '}
                <strong className="text-[#E6C667]">{ROLE_LABELS[userProfile.role]}</strong> ({userProfile.email}) and does not have permission to access{' '}
                <span className="font-mono text-xs text-[#F4F5F7]">{currentPath}</span>.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigateUrl(`/${userProfile.role}/dashboard`)}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E6C667] text-[#070709] font-semibold text-xs cursor-pointer"
              >
                Go to My {ROLE_LABELS[userProfile.role]} Dashboard
              </button>
              <button
                type="button"
                onClick={handleSignOut}
                className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#171921] border border-[#272932] text-xs font-medium text-[#F4F5F7] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (userProfile.role === 'admin') {
    return (
      <>
        {quotaBanner}
        <AdminDashboard
          userProfile={userProfile}
          notifications={notifications}
          onMarkNotificationRead={handleMarkRead}
          onRefreshNotifications={handleRefreshNotifications}
          onBrandingUpdated={(nextSettings: AppSettings) =>
            setBranding({ gymName: normalizeBrandName(nextSettings.gymName), logoUrl: nextSettings.logoUrl })
          }
          onSignOut={handleSignOut}
        />
      </>
    );
  }

  if (userProfile.role === 'staff') {
    return (
      <>
        {quotaBanner}
        <StaffDashboard
          userProfile={userProfile}
          notifications={notifications}
          onMarkNotificationRead={handleMarkRead}
          onSignOut={handleSignOut}
        />
      </>
    );
  }

  return (
    <>
      {quotaBanner}
      <ClientDashboard
        userProfile={userProfile}
        notifications={notifications}
        onMarkNotificationRead={handleMarkRead}
        onSignOut={handleSignOut}
      />
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HiveFitnessAppInner />
    </ErrorBoundary>
  );
}
