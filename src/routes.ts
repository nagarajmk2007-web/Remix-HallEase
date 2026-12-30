import type { AppView, OwnerPortalTab, PendingBookingIntent } from './types';

export interface ParsedRoute {
  view: AppView;
  hallId?: number;
  ownerTab?: OwnerPortalTab;
  tamperedOwnerHallCode?: string;
  presetDate?: string;
  focusBooking?: boolean;
  focusSearch?: boolean;
  pendingBooking?: PendingBookingIntent;
  canonicalPath?: string;
  isRoot?: boolean;
}

function normalizePathname(pathname: string): string {
  const cleaned = (pathname || '/').replace(/\/+$/, '');
  return cleaned === '' ? '/' : cleaned;
}

function isValidIsoDate(val: string | null): val is string {
  return Boolean(val && /^\d{4}-\d{2}-\d{2}$/.test(val));
}

export function parseLocationToRoute(pathname: string, search: string): ParsedRoute {
  const path = normalizePathname(pathname);
  const sp = new URLSearchParams(search || '');

  if (path === '/') {
    return { view: 'auth-home', isRoot: true };
  }
  if (path === '/home' || path === '/halls') {
    return { view: 'halls' };
  }
  if (path === '/search') {
    return { view: 'halls', focusSearch: true };
  }

  const hallMatch = path.match(/^\/hall\/(\d+)$/);
  if (hallMatch) {
    const hallId = Number(hallMatch[1]);
    const d = sp.get('date');
    const book = sp.get('book') === '1';
    if (hallId > 0) {
      return {
        view: 'hall-detail',
        hallId,
        presetDate: isValidIsoDate(d) ? d : undefined,
        focusBooking: book,
      };
    }
  }

  if (path === '/login' || path === '/register') {
    const hallStr = sp.get('hall');
    const dateStr = sp.get('date');
    const hallNum = hallStr ? Number(hallStr) : 0;
    const pendingBooking: PendingBookingIntent | undefined =
      hallNum > 0
        ? {
            hallId: hallNum,
            eventDate: isValidIsoDate(dateStr) ? dateStr : undefined,
            focusBooking: true,
          }
        : undefined;
    return {
      view: path === '/login' ? 'login' : 'register',
      pendingBooking,
    };
  }

  if (path === '/my-bookings') {
    return { view: 'my-bookings' };
  }
  if (path === '/profile' || path === '/my-account') {
    return { view: 'profile' };
  }

  if (path === '/owner/login') {
    return { view: 'owner-login' };
  }
  if (path === '/owner') {
    return { view: 'owner-dashboard', ownerTab: 'overview' };
  }
  if (path === '/owner/bookings') {
    return { view: 'owner-dashboard', ownerTab: 'bookings' };
  }
  if (path === '/owner/reviews') {
    return { view: 'owner-dashboard', ownerTab: 'reviews' };
  }
  if (path === '/owner/hall' || path === '/owner/photos') {
    return { view: 'owner-dashboard', ownerTab: 'hall' };
  }
  if (path === '/owner/availability') {
    return { view: 'owner-dashboard', ownerTab: 'availability' };
  }
  const ownerTamperMatch = path.match(/^\/owner\/([A-Za-z0-9_-]+)$/);
  if (ownerTamperMatch) {
    return {
      view: 'owner-dashboard',
      ownerTab: 'overview',
      tamperedOwnerHallCode: ownerTamperMatch[1].toUpperCase(),
      canonicalPath: '/owner',
    };
  }

  if (path === '/admin/login') {
    return { view: 'admin-login' };
  }
  if (path === '/admin') {
    return { view: 'admin-dashboard' };
  }
  if (path === '/admin/halls') {
    return { view: 'admin-halls' };
  }
  if (path === '/admin/owners') {
    return { view: 'admin-owners' };
  }
  if (path === '/admin/reviews') {
    return { view: 'admin-reviews' };
  }
  if (path === '/admin/bookings') {
    return { view: 'admin-bookings' };
  }
  if (path === '/admin/maintenance') {
    return { view: 'admin-maintenance' };
  }
  if (path === '/admin/users') {
    return { view: 'admin-users' };
  }

  return { view: 'auth-home', canonicalPath: '/' };
}

export function buildUrlForView(
  view: AppView,
  opts?: {
    hallId?: number;
    ownerTab?: OwnerPortalTab;
    presetDate?: string;
    focusBooking?: boolean;
    pendingBooking?: PendingBookingIntent | null;
    preservePath?: string;
  }
): string {
  switch (view) {
    case 'halls': {
      if (
        opts?.preservePath === '/home' ||
        opts?.preservePath === '/halls' ||
        opts?.preservePath === '/search'
      ) {
        return opts.preservePath;
      }
      return '/halls';
    }
    case 'hall-detail': {
      const hid = opts?.hallId;
      if (!hid) return '/halls';
      const sp = new URLSearchParams();
      if (opts?.presetDate) sp.set('date', opts.presetDate);
      if (opts?.focusBooking) sp.set('book', '1');
      const qs = sp.toString();
      return `/hall/${hid}${qs ? `?${qs}` : ''}`;
    }
    case 'auth-home':
      return '/';
    case 'login':
    case 'register': {
      const base = view === 'login' ? '/login' : '/register';
      const pb = opts?.pendingBooking;
      if (!pb) return base;
      const sp = new URLSearchParams();
      sp.set('hall', String(pb.hallId));
      if (pb.eventDate) sp.set('date', pb.eventDate);
      return `${base}?${sp.toString()}`;
    }
    case 'admin-login':
      return '/admin/login';
    case 'owner-login':
      return '/owner/login';
    case 'owner-dashboard': {
      const tab = opts?.ownerTab;
      if (tab === 'bookings') return '/owner/bookings';
      if (tab === 'reviews') return '/owner/reviews';
      if (tab === 'hall') return '/owner/hall';
      if (tab === 'availability') return '/owner/availability';
      return '/owner';
    }
    case 'my-bookings':
      return '/my-bookings';
    case 'profile':
      return opts?.preservePath === '/my-account' ? '/my-account' : '/profile';
    case 'admin-dashboard':
      return '/admin';
    case 'admin-halls':
      return '/admin/halls';
    case 'admin-owners':
      return '/admin/owners';
    case 'admin-reviews':
      return '/admin/reviews';
    case 'admin-bookings':
      return '/admin/bookings';
    case 'admin-maintenance':
      return '/admin/maintenance';
    case 'admin-users':
      return '/admin/users';
  }
}
