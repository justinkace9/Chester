import React, { useState } from 'react';
import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Cloud,
  CloudOff,
  Compass,
  Cpu,
  GraduationCap,
  History,
  LayoutDashboard,
  Library,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  RefreshCw,
  Settings,
  Swords,
  Target,
  Video,
  X,
} from 'lucide-react';
import type { NavRoute } from '@/src/types/domain';
import { useAcademy } from '@/src/contexts/AcademyContext';
import { ChesterDrawer } from '@/src/components/chester/ChesterDrawer';

interface NavItem {
  id: NavRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  upcoming?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'academy', label: 'Chess Academy', icon: GraduationCap },
  { id: 'guided', label: 'Guided Games', icon: PlayCircle },
  { id: 'videos', label: 'Video Library', icon: Video },
  { id: 'play', label: 'Play Chess', icon: Swords },
  { id: 'lab', label: 'AI Laboratory', icon: Cpu },
  { id: 'puzzles', label: 'Tactical Training', icon: Target },
  { id: 'openings', label: 'Openings', icon: Compass },
  { id: 'encyclopedia', label: 'Chess Encyclopedia', icon: Library },
  { id: 'coach', label: 'AI Chess Coach', icon: Bot },
  { id: 'progress', label: 'Progress & Stats', icon: BarChart3 },
  { id: 'achievements', label: 'Achievements', icon: Award },
  { id: 'history', label: 'Game History', icon: History },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    route,
    setRoute,
    authReady,
    authUser,
    syncStatus,
    signInWithGoogle,
    signOutAccount,
    syncNow,
    profile,
    rankInfo,
    stats,
    preferences,
    updatePreferences,
    toasts,
    dismissToast,
  } = useAcademy();

  const renderSyncLabel = () => {
    if (syncStatus === 'syncing') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] text-[var(--accent-gold)]">
          <Loader2 className="w-2.5 h-2.5 animate-spin" /> Syncing…
        </span>
      );
    }
    if (syncStatus === 'synced') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] text-[var(--status-success)]">
          <Cloud className="w-2.5 h-2.5" /> Synced
        </span>
      );
    }
    if (syncStatus === 'error') {
      return (
        <span className="inline-flex items-center gap-1 text-[10px] text-[var(--status-danger)]">
          <CloudOff className="w-2.5 h-2.5" /> Sync issue
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-[var(--text-muted)]">
        <Cloud className="w-2.5 h-2.5" /> Cloud ready
      </span>
    );
  };
  const [mobileOpen, setMobileOpen] = useState(false);

  const collapsed = preferences.sidebarCollapsed;

  const handleSelectRoute = (id: NavRoute) => {
    setRoute(id);
    setMobileOpen(false);
  };

  const renderNavList = (isCompact: boolean) => (
    <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-0.5" aria-label="Main navigation">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = route === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleSelectRoute(item.id)}
            title={isCompact ? item.label : undefined}
            className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-sm transition-colors duration-150 cursor-pointer whitespace-nowrap ${
              active
                ? 'bg-[var(--accent-gold-soft)] text-[var(--accent-gold)] font-semibold'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
            } ${isCompact ? 'justify-center px-0' : ''}`}
          >
            <Icon className="w-[18px] h-[18px] shrink-0" />
            {!isCompact && (
              <span className="truncate flex-1 text-left">
                {item.label}
              </span>
            )}
            {!isCompact && item.upcoming && (
              <span className="text-[11px] text-[var(--text-muted)] shrink-0">Soon</span>
            )}
          </button>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Mobile Header — concise single row well below 15% viewport height */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 flex items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="w-10 h-10 -ml-1.5 flex items-center justify-center rounded-md text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          aria-label="Open navigation menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => handleSelectRoute('dashboard')}
          className="font-display text-lg font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
        >
          Chess Academy
        </button>
        <span className="text-xs font-mono-tabular text-[var(--accent-gold)] whitespace-nowrap shrink-0">
          {stats.totalXp} XP
        </span>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/60"
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full flex flex-col bg-[var(--bg-surface)] border-r border-[var(--border-hairline)]">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[var(--border-hairline)]">
              <span className="font-display text-lg font-semibold text-[var(--text-primary)] whitespace-nowrap">
                Chess Academy
              </span>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="w-9 h-9 flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                aria-label="Close sidebar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {renderNavList(false)}
            <div className="p-4 border-t border-[var(--border-hairline)] space-y-3 text-xs text-[var(--text-secondary)]">
              <div className="flex items-center gap-2.5">
                {authUser?.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={profile?.displayName ?? 'User avatar'}
                    className="w-8 h-8 rounded-full border border-[var(--border-strong)] object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-gold)] shrink-0">
                    <BookOpen className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-[var(--text-primary)] truncate">{profile?.displayName ?? 'Academy Guest'}</p>
                  <p className="text-[11px] text-[var(--text-muted)] font-mono-tabular">
                    {rankInfo.currentRank.title} · {stats.totalXp} XP
                  </p>
                </div>
              </div>

              {authReady && (
                authUser ? (
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-hairline)]">
                    {renderSyncLabel()}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => syncNow().catch(() => undefined)}
                        disabled={syncStatus === 'syncing'}
                        aria-label="Sync now"
                        title="Sync now"
                        className="p-1.5 rounded border border-[var(--border-hairline)] hover:border-[var(--accent-gold)] disabled:opacity-40 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => signOutAccount().catch(() => undefined)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-hairline)] hover:border-[var(--status-danger)] hover:text-[var(--status-danger)] cursor-pointer text-[11px]"
                      >
                        <LogOut className="w-3 h-3" /> Sign Out
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      signInWithGoogle().catch(() => undefined);
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold border border-[var(--accent-gold)] text-[var(--accent-gold)] hover:bg-[var(--accent-gold-soft)] cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" /> Sign in with Google
                  </button>
                )
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Desktop True Fixed Sidebar */}
      <aside
        className={`hidden lg:flex flex-col shrink-0 lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-[width] duration-200 ${
          collapsed ? 'w-[70px]' : 'w-[248px]'
        }`}
      >
        <div className={`h-16 flex items-center border-b border-[var(--border-hairline)] ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
          {!collapsed && (
            <button
              type="button"
              onClick={() => handleSelectRoute('dashboard')}
              className="font-display text-[19px] font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Chess Academy
            </button>
          )}
          <button
            type="button"
            onClick={() => updatePreferences({ sidebarCollapsed: !collapsed })}
            className="w-8 h-8 flex items-center justify-center rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer shrink-0"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        {renderNavList(collapsed)}

        <div className={`p-3.5 border-t border-[var(--border-hairline)] space-y-2.5 ${collapsed ? 'flex flex-col items-center' : ''}`}>
          {collapsed ? (
            <>
              <button
                type="button"
                onClick={() => handleSelectRoute('achievements')}
                title={`${profile?.displayName ?? 'Guest'} — ${rankInfo.currentRank.title}`}
                className="w-9 h-9 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-hairline)] flex items-center justify-center text-[var(--accent-gold)] cursor-pointer overflow-hidden"
              >
                {authUser?.photoURL ? (
                  <img
                    src={authUser.photoURL}
                    alt={profile?.displayName ?? 'User'}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <BookOpen className="w-4 h-4" />
                )}
              </button>
              {authReady && !authUser && (
                <button
                  type="button"
                  onClick={() => signInWithGoogle().catch(() => undefined)}
                  title="Sign in with Google"
                  aria-label="Sign in with Google"
                  className="w-9 h-9 rounded-md border border-[var(--accent-gold)]/70 text-[var(--accent-gold)] hover:bg-[var(--accent-gold-soft)] flex items-center justify-center cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                </button>
              )}
              {authReady && authUser && (
                <button
                  type="button"
                  onClick={() => syncNow().catch(() => undefined)}
                  disabled={syncStatus === 'syncing'}
                  title="Sync cloud data"
                  aria-label="Sync cloud data"
                  className="w-9 h-9 rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-gold)] hover:border-[var(--accent-gold)] flex items-center justify-center cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleSelectRoute('achievements')}
                className="w-full text-left p-2.5 rounded-md bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:border-[var(--border-strong)] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  {authUser?.photoURL && (
                    <img
                      src={authUser.photoURL}
                      alt={profile?.displayName ?? 'User'}
                      className="w-7 h-7 rounded-full border border-[var(--border-strong)] object-cover shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {profile?.displayName ?? 'Academy Guest'}
                      </span>
                      <span className="text-[11px] font-mono-tabular text-[var(--accent-gold)] shrink-0">
                        {stats.totalXp} XP
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] truncate">
                      {rankInfo.currentRank.title} · Lv. {rankInfo.currentRank.level}
                    </p>
                  </div>
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-gold)] transition-all duration-300"
                    style={{ width: `${rankInfo.progressPercent}%` }}
                  />
                </div>
              </button>

              {authReady && (
                authUser ? (
                  <div className="flex items-center justify-between gap-1.5 px-1">
                    {renderSyncLabel()}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => syncNow().catch(() => undefined)}
                        disabled={syncStatus === 'syncing'}
                        title="Sync now"
                        aria-label="Sync now"
                        className="p-1.5 rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--accent-gold)] hover:border-[var(--accent-gold)] disabled:opacity-40 cursor-pointer"
                      >
                        <RefreshCw className={`w-3 h-3 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => signOutAccount().catch(() => undefined)}
                        title="Sign out"
                        aria-label="Sign out"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[var(--border-hairline)] text-[11px] text-[var(--text-secondary)] hover:border-[var(--status-danger)] hover:text-[var(--status-danger)] cursor-pointer"
                      >
                        <LogOut className="w-3 h-3" /> Out
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => signInWithGoogle().catch(() => undefined)}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border border-[var(--accent-gold)]/80 text-[var(--accent-gold)] hover:bg-[var(--accent-gold-soft)] cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" /> Sign in with Google
                  </button>
                )
              )}
            </>
          )}
        </div>
      </aside>

      {/* Main Content Workspace — offset to clear the fixed desktop sidebar */}
      <main
        className={`flex-1 min-w-0 overflow-x-hidden flex flex-col transition-[padding] duration-200 ${
          collapsed ? 'lg:pl-[70px]' : 'lg:pl-[248px]'
        }`}
      >
        <div className="flex-1 w-full max-w-[1440px] mx-auto px-4 py-5 sm:px-6 lg:px-8 lg:py-7 animate-academy-in">
          {children}
        </div>
      </main>

      {/* Toast stack shifted above floating Ask Chester button */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 right-5 z-50 flex flex-col gap-2 max-w-sm">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-center justify-between gap-3 px-4 py-2.5 rounded-md border shadow-lg text-sm ${
                toast.tone === 'success'
                  ? 'bg-[var(--bg-elevated)] border-[var(--status-success)] text-[var(--text-primary)]'
                  : toast.tone === 'danger'
                    ? 'bg-[var(--bg-elevated)] border-[var(--status-danger)] text-[var(--text-primary)]'
                    : 'bg-[var(--bg-elevated)] border-[var(--border-strong)] text-[var(--text-primary)]'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Global Chester AI Chess Assistant */}
      <ChesterDrawer />
    </div>
  );
}
