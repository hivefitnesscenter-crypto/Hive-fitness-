import { useState } from 'react';
import {
  Bell,
  Check,
  FileText,
  HeartPulse,
  KeyRound,
  LogOut,
  Menu,
  MoreVertical,
  Settings,
  Shield,
  Smartphone,
  User,
  X,
} from 'lucide-react';
import { normalizeBrandName } from '../lib/hiveService';
import { type NotificationItem, type UserProfile, type UserRole } from '../types/hive';
import { OfflineIndicator, PWAInstallBanner, PWAInstallButton, PWAInstallModal } from './PWAInstallBanner';
import { HIVE_LOGO_URL, resolveBrandLogoUrl } from './SplashScreen';

export interface NavTab {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export type ShellMenuAction =
  | 'profile'
  | 'account_settings'
  | 'medical'
  | 'privacy'
  | 'terms'
  | 'company_rules'
  | 'membership_rules'
  | 'change_password'
  | 'install_app';

interface AppShellProps {
  userProfile: UserProfile;
  tabs: NavTab[];
  activeTab: string;
  onSelectTab: (tabId: string) => void;
  notifications: NotificationItem[];
  onMarkNotificationRead: (id: string) => void;
  onMenuAction?: (action: ShellMenuAction) => void;
  onSignOut: () => void;
  logoUrl?: string;
  gymName?: string;
  children: React.ReactNode;
}

const ROLE_WORKSPACE_LABELS: Record<UserRole, string> = {
  admin: 'Admin Control',
  staff: 'Staff & Coaching',
  client: 'Member Portal',
};

export function AppShell({
  userProfile,
  tabs,
  activeTab,
  onSelectTab,
  notifications,
  onMarkNotificationRead,
  onMenuAction,
  onSignOut,
  logoUrl,
  gymName,
  children,
}: AppShellProps) {
  const [notifOpen, setNotifOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [topLeftMenuOpen, setTopLeftMenuOpen] = useState(false);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  const unreadCount = notifications.filter((n) => !n.isRead).length;
  const mobilePrimaryTabs = tabs.slice(0, 4);
  const mobileOverflowTabs = tabs.slice(4);
  const currentTabLabel = tabs.find((t) => t.id === activeTab)?.label || 'Dashboard';
  const activeLogo = resolveBrandLogoUrl(logoUrl);
  const displayName = normalizeBrandName(gymName);

  const workspaceSubtitle =
    userProfile.role === 'staff' && userProfile.designation
      ? `${userProfile.designation} Portal`
      : ROLE_WORKSPACE_LABELS[userProfile.role];

  function handleTriggerMenu(action: ShellMenuAction) {
    setTopLeftMenuOpen(false);
    if (onMenuAction) {
      onMenuAction(action);
    }
  }

  return (
    <div className="min-h-screen bg-[#070709] text-[#F4F5F7] flex flex-col lg:flex-row">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-[#0B0C10] border-r border-[#1E2028] sticky top-0 h-screen">
        <div className="px-5 py-5 border-b border-[#1E2028] flex items-center gap-3">
          <img
            src={activeLogo}
            alt={displayName}
            referrerPolicy="no-referrer"
            onError={(e) => {
              if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                e.currentTarget.src = HIVE_LOGO_URL;
              }
            }}
            className="w-14 h-10 rounded-lg object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5 shrink-0"
          />
          <div className="min-w-0">
            <div className="font-display text-base font-bold tracking-tight whitespace-nowrap truncate">
              {displayName === 'HiveFitness' ? (
                <>
                  HIVE <span className="text-[#D4AF37]">FITNESS</span>
                </>
              ) : (
                displayName
              )}
            </div>
            <div className="text-[11px] text-[#A0A7B4] truncate">{workspaceSubtitle}</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSelectTab(tab.id)}
                className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#171921] text-[#E6C667] border border-[#D4AF37]/30'
                    : 'text-[#B5BBC6] hover:bg-[#12141B] hover:text-[#F4F5F7]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1E2028] space-y-2.5">
          <div className="px-2">
            <div className="text-sm font-medium text-[#F4F5F7] truncate">{userProfile.displayName}</div>
            <div className="text-xs text-[#8D95A3] truncate">{userProfile.email}</div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-[#13151C] border border-[#272932] text-xs font-medium text-[#C0C5CE] hover:text-[#F4F5F7] hover:border-[#3A3D4B] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Viewport Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <OfflineIndicator />
        <PWAInstallBanner />

        {/* Compact Top Bar with Top-Left 3-Dot Menu & Top-Right Bell */}
        <header className="sticky top-0 z-30 h-14 bg-[#070709]/92 backdrop-blur-md border-b border-[#1E2028] px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setTopLeftMenuOpen(true)}
              aria-label="Open App Menu"
              className="min-h-[40px] min-w-[40px] rounded-xl bg-[#0F1014] border border-[#22242D] flex items-center justify-center text-[#E6C667] hover:border-[#D4AF37]/50 transition-colors cursor-pointer shrink-0"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            <img
              src={activeLogo}
              alt={displayName}
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (e.currentTarget.src !== window.location.origin + HIVE_LOGO_URL) {
                  e.currentTarget.src = HIVE_LOGO_URL;
                }
              }}
              className="w-11 h-7 rounded-md object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5 lg:hidden shrink-0"
            />
            <div className="min-w-0">
              <h2 className="font-display text-sm sm:text-base lg:text-lg font-semibold text-[#F4F5F7] truncate">
                {currentTabLabel}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label="Open notifications"
              className="relative min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-[#0F1014] border border-[#22242D] flex items-center justify-center gap-1.5 text-xs font-medium text-[#C0C5CE] hover:text-[#F4F5F7] transition-colors cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#D4AF37]" />
              {unreadCount > 0 && (
                <span className="font-mono tabular-nums text-xs font-semibold text-[#E6C667]">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 px-4 py-5 lg:px-8 lg:py-7 pb-24 lg:pb-10 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0B0C10]/95 backdrop-blur-md border-t border-[#1E2028] h-16 px-2 flex items-center justify-around"
      >
        {mobilePrimaryTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                onSelectTab(tab.id);
                setMoreMenuOpen(false);
              }}
              className={`min-h-[44px] min-w-[56px] flex flex-col items-center justify-center gap-1 px-2 rounded-lg transition-colors cursor-pointer ${
                active ? 'text-[#E6C667]' : 'text-[#8D95A3] hover:text-[#F4F5F7]'
              }`}
            >
              <Icon className="w-5 h-5 shrink-0" />
              <span className="text-[10px] font-medium tracking-tight truncate max-w-[68px]">
                {tab.label}
              </span>
            </button>
          );
        })}

        {mobileOverflowTabs.length > 0 && (
          <button
            type="button"
            onClick={() => setMoreMenuOpen((v) => !v)}
            className={`min-h-[44px] min-w-[56px] flex flex-col items-center justify-center gap-1 px-2 rounded-lg transition-colors cursor-pointer ${
              moreMenuOpen || mobileOverflowTabs.some((t) => t.id === activeTab)
                ? 'text-[#E6C667]'
                : 'text-[#8D95A3] hover:text-[#F4F5F7]'
            }`}
          >
            <Menu className="w-5 h-5 shrink-0" />
            <span className="text-[10px] font-medium tracking-tight">More</span>
          </button>
        )}
      </nav>

      {/* Top-Left 3-Dot Navigation Drawer */}
      {topLeftMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex justify-start">
          <div className="w-full max-w-xs bg-[#0F1014] border-r border-[#22242D] h-full flex flex-col">
            <div className="px-5 py-4 border-b border-[#1E2028] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={activeLogo}
                  alt={displayName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-7 rounded object-contain bg-[#070709] border border-[#D4AF37]/40 p-0.5 shrink-0"
                />
                <div className="min-w-0">
                  <div className="font-display text-sm font-bold text-[#F4F5F7] truncate">
                    {userProfile.displayName}
                  </div>
                  <div className="text-[11px] text-[#8D95A3] truncate">{workspaceSubtitle}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTopLeftMenuOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-1.5 text-xs">
              {onMenuAction && (
                <>
                  <button
                    type="button"
                    onClick={() => handleTriggerMenu('profile')}
                    className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#F4F5F7] cursor-pointer"
                  >
                    <User className="w-4 h-4 text-[#D4AF37]" />
                    <span>Profile Details</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerMenu('account_settings')}
                    className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#F4F5F7] cursor-pointer"
                  >
                    <Settings className="w-4 h-4 text-[#D4AF37]" />
                    <span>Account Settings</span>
                  </button>
                  {userProfile.role === 'client' && (
                    <button
                      type="button"
                      onClick={() => handleTriggerMenu('medical')}
                      className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#F4F5F7] cursor-pointer"
                    >
                      <HeartPulse className="w-4 h-4 text-[#D4AF37]" />
                      <span>Medical Questionnaire</span>
                    </button>
                  )}
                  <div className="my-2 border-t border-[#1E2028]" />
                  <div className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#7D8594]">
                    Policies &amp; Agreements
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTriggerMenu('terms')}
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#C0C5CE] cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[#A0A7B4]" />
                    <span>Terms &amp; Conditions</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerMenu('privacy')}
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#C0C5CE] cursor-pointer"
                  >
                    <Shield className="w-4 h-4 text-[#A0A7B4]" />
                    <span>Privacy Policy</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerMenu('company_rules')}
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#C0C5CE] cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[#A0A7B4]" />
                    <span>Company Rules &amp; Regulations</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTriggerMenu('membership_rules')}
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#C0C5CE] cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-[#A0A7B4]" />
                    <span>Membership Rules &amp; Payment Policy</span>
                  </button>
                  <div className="my-2 border-t border-[#1E2028]" />
                  <button
                    type="button"
                    onClick={() => handleTriggerMenu('change_password')}
                    className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#F4F5F7] cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 text-[#D4AF37]" />
                    <span>Change Password</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setTopLeftMenuOpen(false);
                  setInstallModalOpen(true);
                }}
                className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl hover:bg-[#171921] text-left flex items-center gap-3 text-[#E6C667] cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                <span>Install Mobile App</span>
              </button>
            </div>

            <div className="p-4 border-t border-[#1E2028]">
              <button
                type="button"
                onClick={() => {
                  setTopLeftMenuOpen(false);
                  onSignOut();
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#2B1215] border border-[#7F1D1D] text-xs font-semibold text-[#FCA5A5] flex items-center justify-center gap-2 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>
          <div className="flex-1" onClick={() => setTopLeftMenuOpen(false)} />
        </div>
      )}

      {/* Mobile Overflow Bottom Sheet */}
      {moreMenuOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end">
          <div className="w-full bg-[#0F1014] border-t border-[#272932] rounded-t-3xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="font-display text-base font-semibold text-[#F4F5F7]">
                More Tools
              </span>
              <button
                type="button"
                onClick={() => setMoreMenuOpen(false)}
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#171921] text-[#C0C5CE]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pb-4">
              {mobileOverflowTabs.map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      onSelectTab(tab.id);
                      setMoreMenuOpen(false);
                    }}
                    className={`min-h-[48px] flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border text-left text-xs font-medium cursor-pointer ${
                      active
                        ? 'bg-[#1A1C24] border-[#D4AF37]/50 text-[#E6C667]'
                        : 'bg-[#070709] border-[#22242D] text-[#C0C5CE]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Notifications Drawer */}
      {notifOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex justify-end">
          <div className="w-full max-w-md bg-[#0F1014] border-l border-[#22242D] h-full flex flex-col">
            <div className="px-5 py-4 border-b border-[#1E2028] flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold text-[#F4F5F7]">
                  Notifications
                </h3>
                <p className="text-xs text-[#8D95A3]">{unreadCount} unread updates</p>
              </div>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl bg-[#171921] flex items-center justify-center text-[#C0C5CE] hover:text-[#F4F5F7] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {notifications.length === 0 ? (
                <div className="text-center py-12 text-sm text-[#8D95A3]">
                  No notifications yet.
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.notificationId}
                    className={`p-4 rounded-xl border space-y-2 ${
                      n.isRead
                        ? 'bg-[#090A0D] border-[#1D1F27] opacity-75'
                        : 'bg-[#14161D] border-[#D4AF37]/30'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-sm font-semibold text-[#F4F5F7]">{n.title}</div>
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => onMarkNotificationRead(n.notificationId)}
                          className="min-h-[32px] px-2.5 py-1 rounded-lg bg-[#1E212B] text-[11px] font-medium text-[#E6C667] flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Read</span>
                        </button>
                      )}
                    </div>
                    <p className="text-xs text-[#C0C5CE] leading-relaxed">{n.message}</p>
                    <div className="text-[11px] text-[#7D8594] capitalize">
                      {n.category.replace('_', ' ')} · Target: {n.targetRole}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <PWAInstallModal open={installModalOpen} onClose={() => setInstallModalOpen(false)} />
    </div>
  );
}
