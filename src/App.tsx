import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { LogOut, ShieldAlert } from 'lucide-react';
import { AuthPortal } from './components/AuthPortal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SplashScreen } from './components/SplashScreen';
import { AdminDashboard } from './components/dashboards/AdminDashboard';
import { ClientDashboard } from './components/dashboards/ClientDashboard';
import { StaffDashboard } from './components/dashboards/StaffDashboard';
import { TrainerDashboard } from './components/dashboards/TrainerDashboard';
import { auth, testConnection } from './lib/firebase';
import {
  fetchNotifications,
  fetchPublicBranding,
  markNotificationRead,
  readCachedBranding,
  resolveOrProvisionUser,
  restoreVerifiedUserSession,
  type BrandConfig,
} from './lib/hiveService';
import { type AppSettings, type NotificationItem, type UserProfile, type UserRole } from './types/hive';

type ParsedRoute =
  | { kind: 'home' }
  | { kind: 'portal'; role: UserRole; section: 'login' | 'dashboard' }
  | { kind: 'unknown' };

function parseAppRoute(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return { kind: 'home' };
  if (clean === '/admin' || clean === '/admin/login') {
    return { kind: 'portal', role: 'admin', section: 'login' };
  }
  if (clean.startsWith('/admin/')) {
    return { kind: 'portal', role: 'admin', section: 'dashboard' };
  }
  if (clean === '/staff' || clean === '/staff/login') {
    return { kind: 'portal', role: 'staff', section: 'login' };
  }
  if (clean.startsWith('/staff/')) {
    return { kind: 'portal', role: 'staff', section: 'dashboard' };
  }
  if (clean === '/trainer' || clean === '/trainer/login') {
    return { kind: 'portal', role: 'trainer', section: 'login' };
  }
  if (clean.startsWith('/trainer/')) {
    return { kind: 'portal', role: 'trainer', section: 'dashboard' };
  }
  if (clean === '/client' || clean === '/client/login') {
    return { kind: 'portal', role: 'client', section: 'login' };
  }
  if (clean.startsWith('/client/')) {
    return { kind: 'portal', role: 'client', section: 'dashboard' };
  }
  return { kind: 'unknown' };
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  staff: 'Reception Staff',
  trainer: 'Trainer',
  client: 'Member',
};

function HighFitnessAppInner() {
  const [showSplash, setShowSplash] = useState(true);
  const [currentPath, setCurrentPath] = useState<string>(() => window.location.pathname || '/');
  const initialRoute = parseAppRoute(window.location.pathname || '/');

  const [selectedPortalRole, setSelectedPortalRole] = useState<UserRole | null>(
    initialRoute.kind === 'portal' ? initialRoute.role : null,
  );
  const activeLoginRoleRef = useRef<UserRole | null>(null);
  const syncInFlightRef = useRef<string | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [branding, setBranding] = useState<BrandConfig>(() => readCachedBranding());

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
    const onPopState = () => {
      const next = window.location.pathname || '/';
      setCurrentPath(next);
      const parsed = parseAppRoute(next);
      if (parsed.kind === 'portal') {
        setSelectedPortalRole(parsed.role);
      } else if (parsed.kind === 'home') {
        setSelectedPortalRole(null);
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
    async (user: User, explicitPortalRole: UserRole | null) => {
      const key = `${user.uid}:${explicitPortalRole || 'restore'}`;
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
          setAuthError('Please verify your email address before accessing HIGH FITNESS.');
          setUserProfile(null);
          await signOut(auth);
          return;
        }

        if (explicitPortalRole) {
          const res = await resolveOrProvisionUser({
            uid: user.uid,
            email: user.email,
            displayName: user.displayName || user.email.split('@')[0],
            requestedPortalRole: explicitPortalRole,
          });

          if (res.error) {
            activeLoginRoleRef.current = null;
            setAuthError(res.error);
            setUserProfile(null);
            await signOut(auth);
            return;
          }

          activeLoginRoleRef.current = null;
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
        await verifyAndLoadSession(user, activeLoginRoleRef.current);
      } catch (err: unknown) {
        setAuthError(err instanceof Error ? err.message : 'Unable to verify user session.');
        setUserProfile(null);
      }
    });
    return unsub;
  }, [verifyAndLoadSession]);

  function handleSelectPortalRole(role: UserRole | null) {
    setSelectedPortalRole(role);
    if (role) {
      navigateUrl(`/${role}/login`);
    } else {
      navigateUrl('/');
    }
  }

  function handleBeginLogin(role: UserRole) {
    activeLoginRoleRef.current = role;
    setSelectedPortalRole(role);
  }

  async function handleAuthenticated(portalRole: UserRole) {
    activeLoginRoleRef.current = portalRole;
    setSelectedPortalRole(portalRole);
    const current = auth.currentUser;
    if (current) {
      await verifyAndLoadSession(current, portalRole);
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
    activeLoginRoleRef.current = null;
    await signOut(auth);
    setUserProfile(null);
    setAuthError(null);
    setSelectedPortalRole(null);
    navigateUrl('/');
  }

  if (showSplash) {
    return (
      <SplashScreen
        logoUrl={branding.logoUrl}
        gymName={branding.gymName}
        onContinue={() => setShowSplash(false)}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#070709] text-[#C0C5CE] flex items-center justify-center text-sm">
        Initializing HIGH FITNESS...
      </div>
    );
  }

  const parsedRoute = parseAppRoute(currentPath);

  if (!firebaseUser || !userProfile) {
    return (
      <AuthPortal
        selectedRole={selectedPortalRole}
        onSelectRole={handleSelectPortalRole}
        authError={authError}
        onClearError={() => setAuthError(null)}
        onBeginLogin={handleBeginLogin}
        onAuthenticated={handleAuthenticated}
        logoUrl={branding.logoUrl}
        gymName={branding.gymName}
      />
    );
  }

  const isUnauthorizedManualUrl =
    parsedRoute.kind === 'unknown' ||
    (parsedRoute.kind === 'portal' && parsedRoute.role !== userProfile.role);

  if (isUnauthorizedManualUrl) {
    return (
      <div className="min-h-screen bg-[#070709] text-[#F4F5F7] flex items-center justify-center p-5">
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
    );
  }

  if (userProfile.role === 'admin') {
    return (
      <AdminDashboard
        userProfile={userProfile}
        notifications={notifications}
        onMarkNotificationRead={handleMarkRead}
        onRefreshNotifications={handleRefreshNotifications}
        onBrandingUpdated={(nextSettings: AppSettings) =>
          setBranding({ gymName: nextSettings.gymName, logoUrl: nextSettings.logoUrl })
        }
        onSignOut={handleSignOut}
      />
    );
  }

  if (userProfile.role === 'staff') {
    return (
      <StaffDashboard
        userProfile={userProfile}
        notifications={notifications}
        onMarkNotificationRead={handleMarkRead}
        onSignOut={handleSignOut}
      />
    );
  }

  if (userProfile.role === 'trainer') {
    return (
      <TrainerDashboard
        userProfile={userProfile}
        notifications={notifications}
        onMarkNotificationRead={handleMarkRead}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <ClientDashboard
      userProfile={userProfile}
      notifications={notifications}
      onMarkNotificationRead={handleMarkRead}
      onSignOut={handleSignOut}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <HighFitnessAppInner />
    </ErrorBoundary>
  );
}
