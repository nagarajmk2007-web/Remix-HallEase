import { useEffect, type ReactNode } from 'react';
import {
  Building2,
  CalendarCheck,
  CheckSquare,
  KeyRound,
  Landmark,
  LayoutGrid,
  Menu,
  Star,
  UserCircle,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import type { AppView, User } from '../types';

export interface AppShellProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  user: User | null;
  adminExists: boolean;
  breadcrumb: string;
  topbarActionLabel: string;
  onTopbarAction: () => void;
  onOpenAuth: (mode?: 'login' | 'register') => void;
  onOpenAdminSetup: () => void;
  onLogout: () => void;
  isMobileMenuOpen: boolean;
  onToggleMobileMenu: (open: boolean) => void;
  children: ReactNode;
}

interface NavItemConfig {
  id: AppView;
  label: string;
  icon: typeof Building2;
}

const COMMUNITY_NAV: NavItemConfig[] = [
  { id: 'halls', label: 'Browse Halls', icon: Building2 },
  { id: 'my-bookings', label: 'My Bookings', icon: CalendarCheck },
  { id: 'profile', label: 'My Profile', icon: UserCircle },
];

const ADMIN_NAV: NavItemConfig[] = [
  { id: 'admin-dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'admin-bookings', label: 'Booking Requests', icon: CheckSquare },
  { id: 'admin-halls', label: 'Manage Halls', icon: Landmark },
  { id: 'admin-owners', label: 'Hall Owners', icon: KeyRound },
  { id: 'admin-reviews', label: 'Ratings & Reviews', icon: Star },
  { id: 'admin-maintenance', label: 'Maintenance', icon: Wrench },
  { id: 'admin-users', label: 'User Directory', icon: Users },
];

export function AppShell({
  currentView,
  onNavigate,
  user,
  adminExists,
  breadcrumb,
  topbarActionLabel,
  onTopbarAction,
  onOpenAuth,
  onOpenAdminSetup,
  onLogout,
  isMobileMenuOpen,
  onToggleMobileMenu,
  children,
}: AppShellProps) {
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onToggleMobileMenu(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen, onToggleMobileMenu]);

  const isNavActive = (id: AppView) =>
    currentView === id || (currentView === 'hall-detail' && id === 'halls');

  const handleSelectNav = (id: AppView) => {
    onToggleMobileMenu(false);
    onNavigate(id);
  };

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {isMobileMenuOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/45 lg:hidden no-print"
          onClick={() => onToggleMobileMenu(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar Navigation */}
      <aside
        id="app-sidebar"
        aria-label="Primary Navigation"
        className={`no-print fixed inset-y-0 left-0 z-40 w-[260px] shrink-0 bg-white border-r border-slate-200 flex flex-col transition-transform duration-200 ease-out lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Brand Header */}
        <div className="px-5 pt-5 pb-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              handleSelectNav('halls');
            }}
            className="font-display text-[1.35rem] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            HallEase
          </a>
          <button
            type="button"
            onClick={() => onToggleMobileMenu(false)}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Close navigation menu"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <div className="px-2.5 pb-1.5 text-xs font-semibold text-slate-500 tracking-wide">
              Community Portal
            </div>
            {COMMUNITY_NAV.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => handleSelectNav(item.id)}
                  className={`flex items-center gap-2.5 w-full min-h-[40px] px-3 py-2 rounded-md border text-sm text-left whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-teal-50 text-teal-700 border-teal-700/20 font-semibold'
                      : 'bg-transparent text-slate-700 border-transparent font-medium hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>

          {isAdmin && (
            <div className="flex flex-col gap-1">
              <div className="px-2.5 pb-1.5 text-xs font-semibold text-slate-500 tracking-wide">
                Administration
              </div>
              {ADMIN_NAV.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => handleSelectNav(item.id)}
                    className={`flex items-center gap-2.5 w-full min-h-[40px] px-3 py-2 rounded-md border text-sm text-left whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? 'bg-teal-50 text-teal-700 border-teal-700/20 font-semibold'
                        : 'bg-transparent text-slate-700 border-transparent font-medium hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-[18px] h-[18px] shrink-0" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </nav>

        {/* Sidebar Account Footer */}
        <div className="p-4 border-t border-slate-200 flex flex-col gap-3">
          <div className="flex flex-col gap-0.5 min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate">
              {user ? user.full_name : 'Guest Visitor'}
            </div>
            <div className="text-xs text-slate-500 truncate">
              {user
                ? `${isAdmin ? 'Administrator' : 'Member'} · ${user.email}`
                : 'Sign in to reserve halls'}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {!user ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onToggleMobileMenu(false);
                    onOpenAuth('login');
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onToggleMobileMenu(false);
                    onOpenAuth('register');
                  }}
                  className="min-h-[40px] px-3 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
                >
                  Register
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onLogout}
                className="w-full min-h-[40px] px-4 py-2 rounded-md border border-slate-200 bg-white text-slate-700 text-sm font-semibold hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
              >
                Sign Out
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Workspace Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Sticky Topbar */}
        <header className="no-print h-16 bg-white border-b border-slate-200 px-4 sm:px-7 flex items-center justify-between gap-6 sticky top-0 z-20">
          <div className="flex items-center gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => onToggleMobileMenu(true)}
              aria-expanded={isMobileMenuOpen}
              aria-controls="app-sidebar"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-md border border-slate-200 bg-white text-slate-900 hover:bg-slate-100 shrink-0 cursor-pointer"
              aria-label="Open navigation menu"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>
            <div className="text-sm font-medium text-slate-700 truncate">{breadcrumb}</div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onTopbarAction}
              className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {topbarActionLabel}
            </button>
          </div>
        </header>

        {/* First-Run Admin Bootstrap Notice */}
        {!adminExists && (
          <div
            role="region"
            aria-label="Administrator setup"
            className="no-print bg-teal-50 border-b border-teal-700/20 px-4 sm:px-7 py-3 flex flex-wrap items-center justify-between gap-4 text-sm text-slate-900"
          >
            <div>
              <strong className="font-semibold">Initial Setup:</strong> No administrator account has
              been claimed yet. Initialize the administrator account to manage halls, approvals,
              and maintenance.
            </div>
            <button
              type="button"
              onClick={onOpenAdminSetup}
              className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Initialize Admin
            </button>
          </div>
        )}

        {/* Main Workspace Content */}
        <main className="flex-1 w-full max-w-[1320px] mx-auto px-4 py-5 sm:p-7">{children}</main>
      </div>
    </div>
  );
}

export default AppShell;
