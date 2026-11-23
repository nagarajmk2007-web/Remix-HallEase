import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Accessibility,
  Car,
  Check,
  Coffee,
  DoorOpen,
  LayoutGrid,
  Lightbulb,
  MapPin,
  Mic,
  MonitorPlay,
  Music,
  Sun,
  Users,
  UtensilsCrossed,
  Video,
  Volume2,
  Wifi,
  type LucideIcon,
} from 'lucide-react';
import { HallEaseAPI, setAuthToken } from './api';
import { AppShell } from './components/AppShell';
import { CalendarPanel } from './components/CalendarPanel';
import { MiniMapPreview } from './components/MiniMapPreview';
import {
  AuthModal,
  ConfirmationModal,
  ConfirmModal,
  DecisionModal,
  formatMoney,
  HallFormModal,
  MaintenanceModal,
} from './components/Modals';
import { StatusLabel } from './components/StatusLabel';
import type {
  AdminProfile,
  AppView,
  Booking,
  CalendarData,
  DashboardStats,
  Hall,
  Maintenance,
  User,
} from './types';

function getTodayDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const VIEW_BREADCRUMBS: Record<AppView, string> = {
  halls: 'Community Portal / Browse Halls',
  'hall-detail': 'Community Portal / Hall Availability & Booking',
  'my-bookings': 'Community Portal / My Bookings',
  'admin-dashboard': 'Administration / Dashboard',
  'admin-bookings': 'Administration / Booking Requests',
  'admin-halls': 'Administration / Manage Halls',
  'admin-maintenance': 'Administration / Maintenance Schedule',
  'admin-users': 'Administration / User Directory',
};

interface ToastItem {
  id: number;
  message: string;
  tone: 'default' | 'success' | 'error';
}

type HallSortOption =
  | 'default'
  | 'price-asc'
  | 'price-desc'
  | 'capacity-desc'
  | 'capacity-asc'
  | 'name-asc';

interface FacilityDisplay {
  icon: LucideIcon;
  priority: number;
}

function getFacilityDisplay(facility: string): FacilityDisplay {
  const f = facility.toLowerCase();
  if (/wi-?fi|fiber|internet/.test(f)) return { icon: Wifi, priority: 1 };
  if (/kitchen|catering|pantry|banquet|dining/.test(f))
    return { icon: UtensilsCrossed, priority: 2 };
  if (/project|screen|\bav\b|display/.test(f)) return { icon: MonitorPlay, priority: 3 };
  if (/livestream|video|camera/.test(f)) return { icon: Video, priority: 4 };
  if (/mic(rophone)?/.test(f)) return { icon: Mic, priority: 5 };
  if (/audio|sound|acoustic/.test(f)) return { icon: Volume2, priority: 6 };
  if (/wheelchair|accessible|elevator|ada/.test(f)) return { icon: Accessibility, priority: 7 };
  if (/parking|valet|\bev\b/.test(f)) return { icon: Car, priority: 8 };
  if (/light|dimmer/.test(f)) return { icon: Lightbulb, priority: 9 };
  if (/piano|music/.test(f)) return { icon: Music, priority: 10 };
  if (/coffee|tea|bar/.test(f)) return { icon: Coffee, priority: 11 };
  if (/daylight|courtyard|terrace|waterfront|garden/.test(f)) return { icon: Sun, priority: 12 };
  if (/suite|green room|mezzanine|coat/.test(f)) return { icon: DoorOpen, priority: 13 };
  if (/modular|table|whiteboard|seating/.test(f)) return { icon: LayoutGrid, priority: 14 };
  return { icon: Check, priority: 20 };
}

function HallCard({ hall, onSelect }: { hall: Hall; onSelect: (hallId: number) => void }) {
  const parsedFacilities = (hall.facilities || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((label, idx) => ({ label, idx, ...getFacilityDisplay(label) }))
    .sort((a, b) => a.priority - b.priority || a.idx - b.idx);

  const visibleFacilities = parsedFacilities.slice(0, 6);
  const hiddenCount = parsedFacilities.length - visibleFacilities.length;

  return (
    <article className="bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col hover:border-slate-300 transition-colors">
      <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
        <img
          src={hall.image_url}
          alt={hall.name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover block"
        />
      </div>
      <div className="p-5 flex flex-col flex-1 gap-3">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">{hall.name}</h2>
          <StatusLabel status={hall.status} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">{hall.location}</span>
          </span>
          <span className="inline-flex items-center gap-1 tabular shrink-0">
            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span>{hall.capacity} guests</span>
          </span>
        </div>
        <p className="text-sm text-slate-700 line-clamp-2">{hall.description}</p>

        {visibleFacilities.length > 0 && (
          <div className="pt-2.5 border-t border-slate-200">
            <ul aria-label="Hall facilities" className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              {visibleFacilities.map((fac) => {
                const Icon = fac.icon;
                return (
                  <li
                    key={fac.label}
                    title={fac.label}
                    className="flex items-center gap-1.5 text-xs text-slate-700 min-w-0"
                  >
                    <Icon className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                    <span className="truncate">{fac.label}</span>
                  </li>
                );
              })}
            </ul>
            {hiddenCount > 0 && (
              <div
                title={parsedFacilities
                  .slice(6)
                  .map((f) => f.label)
                  .join(', ')}
                className="mt-1.5 text-[11px] font-medium text-slate-500"
              >
                +{hiddenCount} more {hiddenCount === 1 ? 'facility' : 'facilities'}
              </div>
            )}
          </div>
        )}

        <MiniMapPreview
          hallName={hall.name}
          location={hall.location}
          latitude={hall.latitude}
          longitude={hall.longitude}
        />

        <div className="mt-auto pt-3 flex items-center justify-between gap-3">
          <div className="tabular text-base font-semibold text-slate-900">
            {formatMoney(hall.price_per_hour)}{' '}
            <span className="font-sans text-xs font-normal text-slate-500">/ hour</span>
          </div>
          <button
            type="button"
            onClick={() => onSelect(hall.id)}
            className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 whitespace-nowrap cursor-pointer"
          >
            Check Availability
          </button>
        </div>
      </div>
    </article>
  );
}

export default function App() {
  const [view, setView] = useState<AppView>('halls');
  const [user, setUser] = useState<User | null>(null);
  const [adminExists, setAdminExists] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  /* Browse Halls state */
  const [halls, setHalls] = useState<Hall[]>([]);
  const [filterSearch, setFilterSearch] = useState('');
  const [filterLocation, setFilterLocation] = useState('');
  const [filterMinCap, setFilterMinCap] = useState('');
  const [filterMaxPrice, setFilterMaxPrice] = useState('');
  const [hallSort, setHallSort] = useState<HallSortOption>('default');

  /* Hall Detail + Calendar + Booking Form state */
  const [selectedHallId, setSelectedHallId] = useState<number | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => getTodayDate().slice(0, 7));
  const [calendarDate, setCalendarDate] = useState(() => getTodayDate());
  const [calendarData, setCalendarData] = useState<CalendarData | null>(null);
  const [bkTitle, setBkTitle] = useState('');
  const [bkType, setBkType] = useState('Community Gathering');
  const [bkAttendees, setBkAttendees] = useState(50);
  const [bkStart, setBkStart] = useState('10:00');
  const [bkEnd, setBkEnd] = useState('13:00');
  const [bkNotes, setBkNotes] = useState('');
  const [availState, setAvailState] = useState<{ available: boolean; reason: string } | null>(null);

  /* My Bookings state */
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [myBookingsFilter, setMyBookingsFilter] = useState('');

  /* Admin state */
  const [adminStats, setAdminStats] = useState<DashboardStats | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [adminBookings, setAdminBookings] = useState<Booking[]>([]);
  const [adminBookingsFilter, setAdminBookingsFilter] = useState('');
  const [adminMaintenance, setAdminMaintenance] = useState<Maintenance[]>([]);
  const [adminUsers, setAdminUsers] = useState<User[]>([]);

  /* Modals */
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register' | 'setup-admin' | null>(null);
  const [confirmationBooking, setConfirmationBooking] = useState<Booking | null>(null);
  const [hallFormTarget, setHallFormTarget] = useState<Hall | null | undefined>(undefined);
  const [showMaintenanceModal, setShowMaintenanceModal] = useState(false);
  const [decisionTarget, setDecisionTarget] = useState<{
    id: number;
    decision: 'Approved' | 'Rejected';
  } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const pushToast = useCallback((message: string, tone: 'default' | 'success' | 'error' = 'default') => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const loadHalls = useCallback(
    async (overrides?: { search?: string; location?: string; min_capacity?: string; max_price?: string }) => {
      try {
        const res = await HallEaseAPI.listHalls({
          search: overrides ? overrides.search : filterSearch,
          location: overrides ? overrides.location : filterLocation,
          min_capacity: overrides ? overrides.min_capacity : filterMinCap,
          max_price: overrides ? overrides.max_price : filterMaxPrice,
        });
        setHalls(res.halls || []);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to load halls.', 'error');
      }
    },
    [filterSearch, filterLocation, filterMinCap, filterMaxPrice, pushToast]
  );

  const loadHallDetail = useCallback(
    async (hallId: number, month: string) => {
      try {
        const data = await HallEaseAPI.getHallCalendar(hallId, month);
        setCalendarData(data);
        setBkAttendees((prev) => Math.min(prev || 50, data.hall.capacity));
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to load hall calendar.', 'error');
        setView('halls');
      }
    },
    [pushToast]
  );

  const loadMyBookings = useCallback(
    async (statusFilter: string) => {
      try {
        const data = await HallEaseAPI.myBookings(statusFilter);
        setMyBookings(data.bookings || []);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to load bookings.', 'error');
      }
    },
    [pushToast]
  );

  const loadAdminDashboard = useCallback(async () => {
    try {
      const [dash, bks, mnt] = await Promise.all([
        HallEaseAPI.adminDashboard(),
        HallEaseAPI.adminBookings({ status: 'Pending' }),
        HallEaseAPI.listMaintenance({ status: 'Scheduled' }),
      ]);
      setAdminStats(dash.stats);
      setAdminProfile(dash.admin_profile);
      setAdminBookings(bks.bookings || []);
      setAdminMaintenance(mnt.maintenance || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load dashboard.', 'error');
    }
  }, [pushToast]);

  const loadAdminBookings = useCallback(
    async (statusFilter: string) => {
      try {
        const data = await HallEaseAPI.adminBookings({ status: statusFilter });
        setAdminBookings(data.bookings || []);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Failed to load bookings.', 'error');
      }
    },
    [pushToast]
  );

  const loadAdminMaintenance = useCallback(async () => {
    try {
      const [mData, hData] = await Promise.all([
        HallEaseAPI.listMaintenance({}),
        HallEaseAPI.listHalls({}),
      ]);
      setAdminMaintenance(mData.maintenance || []);
      setHalls(hData.halls || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load maintenance.', 'error');
    }
  }, [pushToast]);

  const loadAdminUsers = useCallback(async () => {
    try {
      const data = await HallEaseAPI.adminUsers();
      setAdminUsers(data.users || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load users.', 'error');
    }
  }, [pushToast]);

  useEffect(() => {
    (async () => {
      try {
        const status = await HallEaseAPI.authStatus();
        setAdminExists(Boolean(status.admin_exists));
        setUser(status.user || null);
      } catch {
        // Ignore initial status error
      }
      await loadHalls({ search: '', location: '', min_capacity: '', max_price: '' });
    })();
  }, [loadHalls]);

  const navigate = useCallback(
    async (nextView: AppView, opts?: { hallId?: number; userOverride?: User | null }) => {
      const activeUser = opts?.userOverride !== undefined ? opts.userOverride : user;
      setView(nextView);

      if (nextView.startsWith('admin-') && activeUser?.role !== 'admin') {
        return;
      }
      if (nextView === 'my-bookings' && !activeUser) {
        return;
      }

      if (nextView === 'halls') {
        await loadHalls();
      } else if (nextView === 'hall-detail') {
        const hid = opts?.hallId || selectedHallId;
        if (hid) {
          setSelectedHallId(hid);
          await loadHallDetail(hid, calendarMonth);
        } else {
          setView('halls');
        }
      } else if (nextView === 'my-bookings') {
        await loadMyBookings(myBookingsFilter);
      } else if (nextView === 'admin-dashboard') {
        await loadAdminDashboard();
      } else if (nextView === 'admin-bookings') {
        await loadAdminBookings(adminBookingsFilter);
      } else if (nextView === 'admin-halls') {
        await loadHalls({ search: '', location: '', min_capacity: '', max_price: '' });
      } else if (nextView === 'admin-maintenance') {
        await loadAdminMaintenance();
      } else if (nextView === 'admin-users') {
        await loadAdminUsers();
      }
    },
    [
      user,
      selectedHallId,
      calendarMonth,
      myBookingsFilter,
      adminBookingsFilter,
      loadHalls,
      loadHallDetail,
      loadMyBookings,
      loadAdminDashboard,
      loadAdminBookings,
      loadAdminMaintenance,
      loadAdminUsers,
    ]
  );

  /* Live availability check when date/time changes in hall-detail */
  const runAvailabilityCheck = useCallback(
    async (hallId: number, dateStr: string, start: string, end: string, silent: boolean) => {
      if (!dateStr || !start || !end) return;
      try {
        const res = await HallEaseAPI.checkAvailability(hallId, dateStr, start, end);
        setAvailState(res);
      } catch (err) {
        if (!silent) {
          setAvailState({
            available: false,
            reason: err instanceof Error ? err.message : 'Unable to verify slot.',
          });
        }
      }
    },
    []
  );

  useEffect(() => {
    if (view === 'hall-detail' && selectedHallId) {
      runAvailabilityCheck(selectedHallId, calendarDate, bkStart, bkEnd, true);
    }
  }, [view, selectedHallId, calendarDate, bkStart, bkEnd, runAvailabilityCheck]);

  const handleLogout = async () => {
    try {
      await HallEaseAPI.logout();
    } catch {
      // Ignore logout network error
    }
    setAuthToken(null);
    setUser(null);
    pushToast('Signed out cleanly.', 'success');
    await navigate('halls', { userOverride: null });
  };

  const isAdmin = user?.role === 'admin';
  const topbarActionLabel = user ? (isAdmin ? 'Admin Dashboard' : 'My Bookings') : 'Sign In / Register';
  const handleTopbarAction = () => {
    if (user) {
      navigate(isAdmin ? 'admin-dashboard' : 'my-bookings');
    } else {
      setAuthModalTab('login');
    }
  };

  const renderProtectedPrompt = (title: string, message: string) => (
    <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center flex flex-col items-center gap-3">
      <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-500 max-w-[46ch]">{message}</p>
      <div className="flex flex-wrap justify-center gap-2.5 mt-2">
        <button
          type="button"
          onClick={() => setAuthModalTab('login')}
          className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => setAuthModalTab('register')}
          className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
        >
          Create Member Account
        </button>
        {!adminExists && (
          <button
            type="button"
            onClick={() => setAuthModalTab('setup-admin')}
            className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
          >
            Initialize Admin
          </button>
        )}
      </div>
    </div>
  );

  const renderHallsView = () => {
    const availCount = halls.filter((h) => h.status === 'Available').length;
    const totalCap = halls.reduce((sum, h) => sum + (h.capacity || 0), 0);
    const minRate = halls.length ? Math.min(...halls.map((h) => h.price_per_hour)) : 0;

    const sortedHalls = [...halls].sort((a, b) => {
      switch (hallSort) {
        case 'price-asc':
          return a.price_per_hour - b.price_per_hour || a.id - b.id;
        case 'price-desc':
          return b.price_per_hour - a.price_per_hour || a.id - b.id;
        case 'capacity-desc':
          return b.capacity - a.capacity || a.id - b.id;
        case 'capacity-asc':
          return a.capacity - b.capacity || a.id - b.id;
        case 'name-asc':
          return a.name.localeCompare(b.name);
        default:
          return a.id - b.id;
      }
    });

    const handleFilterSubmit = (e: FormEvent) => {
      e.preventDefault();
      loadHalls();
    };

    const handleResetFilters = () => {
      setFilterSearch('');
      setFilterLocation('');
      setFilterMinCap('');
      setFilterMaxPrice('');
      setHallSort('default');
      loadHalls({ search: '', location: '', min_capacity: '', max_price: '' });
    };

    return (
      <>
        <section
          aria-label="Civic Venue Overview"
          className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-0 bg-white border border-slate-200 rounded-xl overflow-hidden mb-7 items-stretch"
        >
          <div className="p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <h1 className="text-[clamp(1.85rem,3vw,2.45rem)] font-bold tracking-tight text-slate-900 max-w-[18ch]">
                Reserve civic halls with live calendar clarity
              </h1>
              <p className="mt-3 text-[15px] text-slate-700 max-w-[54ch]">
                Explore municipal auditoriums, neighborhood pavilions, and lakeside banquet venues.
                Check real-time availability, compare capacity and facilities, and submit instant
                booking requests.
              </p>
            </div>
            <div className="flex flex-wrap gap-6 pt-5 border-t border-slate-200">
              <div>
                <div className="tabular text-xl font-semibold text-slate-900">{halls.length}</div>
                <div className="text-xs text-slate-500">Listed Venues</div>
              </div>
              <div>
                <div className="tabular text-xl font-semibold text-slate-900">{availCount}</div>
                <div className="text-xs text-slate-500">Open for Booking</div>
              </div>
              <div>
                <div className="tabular text-xl font-semibold text-slate-900">
                  {totalCap.toLocaleString()}
                </div>
                <div className="text-xs text-slate-500">Combined Guest Capacity</div>
              </div>
              <div>
                <div className="tabular text-xl font-semibold text-slate-900">
                  {formatMoney(minRate)}
                </div>
                <div className="text-xs text-slate-500">Starting Hourly Rate</div>
              </div>
            </div>
          </div>
          <div className="min-h-[240px] bg-slate-100">
            <img
              src="/src/assets/images/hall_grand_civic_1795424377085.jpg"
              alt="Grand Civic Auditorium interior"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover block"
            />
          </div>
        </section>

        <form
          onSubmit={handleFilterSubmit}
          aria-label="Search and filter halls"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1.6fr_1.1fr_0.8fr_0.8fr_auto] gap-3 items-end bg-white border border-slate-200 rounded-lg p-4 mb-4"
        >
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-700" htmlFor="f-search">
              Search Hall or Facility
            </label>
            <input
              id="f-search"
              type="search"
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              placeholder="Auditorium, kitchen, projector..."
              className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-700" htmlFor="f-location">
              Location / District
            </label>
            <input
              id="f-location"
              type="text"
              value={filterLocation}
              onChange={(e) => setFilterLocation(e.target.value)}
              placeholder="Downtown, Old Town..."
              className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-700" htmlFor="f-cap">
              Min Guests
            </label>
            <input
              id="f-cap"
              type="number"
              min={0}
              value={filterMinCap}
              onChange={(e) => setFilterMinCap(e.target.value)}
              placeholder="100"
              className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-700" htmlFor="f-price">
              Max ₹/hr
            </label>
            <input
              id="f-price"
              type="number"
              min={0}
              step={5}
              value={filterMaxPrice}
              onChange={(e) => setFilterMaxPrice(e.target.value)}
              placeholder="200"
              className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 whitespace-nowrap cursor-pointer"
            >
              Filter
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              Reset
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <p className="text-xs font-medium text-slate-500 tabular">
            Showing {sortedHalls.length}{' '}
            {sortedHalls.length === 1 ? 'community hall' : 'community halls'}
          </p>
          <div className="flex items-center gap-2">
            <label htmlFor="f-sort" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Sort by
            </label>
            <select
              id="f-sort"
              value={hallSort}
              onChange={(e) => setHallSort(e.target.value as HallSortOption)}
              className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white text-slate-900 cursor-pointer"
            >
              <option value="default">Default Order</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="capacity-desc">Capacity: High to Low</option>
              <option value="capacity-asc">Capacity: Low to High</option>
              <option value="name-asc">Name: A to Z</option>
            </select>
          </div>
        </div>

        {sortedHalls.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center flex flex-col items-center gap-3">
            <h3 className="text-lg font-semibold text-slate-900">No matching community halls</h3>
            <p className="text-sm text-slate-500 max-w-[44ch]">
              Try widening your guest capacity, price ceiling, or location search terms.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {sortedHalls.map((h) => (
              <HallCard
                key={h.id}
                hall={h}
                onSelect={(hallId) => navigate('hall-detail', { hallId })}
              />
            ))}
          </div>
        )}
      </>
    );
  };

  const renderHallDetailView = () => {
    if (!calendarData) return null;
    const h = calendarData.hall;
    const facilitiesList = (h.facilities || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    const [sh, sm] = bkStart.split(':').map(Number);
    const [eh, em] = bkEnd.split(':').map(Number);
    const mins = eh * 60 + em - (sh * 60 + sm);
    const estHours = mins > 0 ? mins / 60 : 0;
    const estPrice = estHours * h.price_per_hour;

    const handleBookingSubmit = async (e: FormEvent) => {
      e.preventDefault();
      if (!user) {
        setAuthModalTab('login');
        return;
      }
      try {
        const res = await HallEaseAPI.createBooking({
          hall_id: h.id,
          event_title: bkTitle.trim(),
          event_type: bkType,
          attendees: Number(bkAttendees),
          booking_date: calendarDate,
          start_time: bkStart,
          end_time: bkEnd,
          notes: bkNotes.trim(),
        });
        pushToast(`Booking request submitted (${res.booking.booking_code})`, 'success');
        setBkTitle('');
        setBkNotes('');
        setConfirmationBooking(res.booking);
        await loadHallDetail(h.id, calendarMonth);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Booking submission failed.';
        setAvailState({ available: false, reason: msg });
        pushToast(msg, 'error');
      }
    };

    return (
      <>
        <div className="mb-6 pb-5 border-b border-slate-200">
          <button
            type="button"
            onClick={() => navigate('halls')}
            className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 mb-3 cursor-pointer"
          >
            Back to Halls
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">{h.name}</h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-1.5">
            <span>{h.location}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular">Capacity {h.capacity} guests</span>
            <span aria-hidden="true">·</span>
            <span className="tabular">{formatMoney(h.price_per_hour)} / hour</span>
            <span aria-hidden="true">·</span>
            <StatusLabel status={h.status} />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6 items-start">
          <div className="flex flex-col gap-6">
            <section className="bg-white border border-slate-200 rounded-lg p-6">
              <div className="aspect-video rounded-md overflow-hidden bg-slate-100 mb-4">
                <img
                  src={h.image_url}
                  alt={h.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover block"
                />
              </div>
              <p className="text-sm text-slate-700 mb-4">{h.description}</p>
              <div className="pt-3.5 border-t border-slate-200">
                <strong className="text-xs font-semibold text-slate-900 block mb-1.5">
                  Included Facilities & Amenities
                </strong>
                <div className="text-xs text-slate-500">{facilitiesList.join(' · ')}</div>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-lg p-6">
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-lg font-semibold text-slate-900">Availability Calendar</h2>
                <span className="text-xs text-slate-500">Select a date to inspect time slots</span>
              </div>
              <CalendarPanel
                month={calendarMonth}
                selectedDate={calendarDate}
                bookings={calendarData.bookings}
                maintenance={calendarData.maintenance}
                onMonthChange={(nextMonth) => {
                  setCalendarMonth(nextMonth);
                  loadHallDetail(h.id, nextMonth);
                }}
                onSelectDate={(dateStr) => setCalendarDate(dateStr)}
              />
            </section>
          </div>

          <section className="bg-white border border-slate-200 rounded-lg p-6 lg:sticky lg:top-22">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Request Reservation</h2>
              <span className="tabular font-semibold text-teal-700">
                {formatMoney(h.price_per_hour)}/hr
              </span>
            </div>

            <form onSubmit={handleBookingSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700" htmlFor="bk-title">
                  Event Title
                </label>
                <input
                  id="bk-title"
                  type="text"
                  required
                  minLength={3}
                  value={bkTitle}
                  onChange={(e) => setBkTitle(e.target.value)}
                  placeholder="Annual Community Town Hall"
                  className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700" htmlFor="bk-type">
                  Event Type
                </label>
                <select
                  id="bk-type"
                  value={bkType}
                  onChange={(e) => setBkType(e.target.value)}
                  className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                >
                  <option value="Community Gathering">Community Gathering</option>
                  <option value="Town Hall Meeting">Town Hall Meeting</option>
                  <option value="Cultural Performance">Cultural Performance</option>
                  <option value="Workshop & Seminar">Workshop & Seminar</option>
                  <option value="Fundraiser Banquet">Fundraiser Banquet</option>
                  <option value="Private Celebration">Private Celebration</option>
                </select>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700" htmlFor="bk-attendees">
                  Expected Guests (Max {h.capacity})
                </label>
                <input
                  id="bk-attendees"
                  type="number"
                  min={1}
                  max={h.capacity}
                  required
                  value={bkAttendees}
                  onChange={(e) => setBkAttendees(Number(e.target.value))}
                  className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                />
              </div>

              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700" htmlFor="bk-date">
                  Event Date
                </label>
                <input
                  id="bk-date"
                  type="date"
                  required
                  value={calendarDate}
                  onChange={(e) => setCalendarDate(e.target.value)}
                  className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700" htmlFor="bk-start">
                  Start Time
                </label>
                <input
                  id="bk-start"
                  type="time"
                  required
                  value={bkStart}
                  onChange={(e) => setBkStart(e.target.value)}
                  className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700" htmlFor="bk-end">
                  End Time
                </label>
                <input
                  id="bk-end"
                  type="time"
                  required
                  value={bkEnd}
                  onChange={(e) => setBkEnd(e.target.value)}
                  className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                />
              </div>

              <div className="sm:col-span-2 flex flex-col gap-1.5">
                <label className="text-xs font-semibold text-slate-700" htmlFor="bk-notes">
                  Setup & Equipment Notes
                </label>
                <textarea
                  id="bk-notes"
                  value={bkNotes}
                  onChange={(e) => setBkNotes(e.target.value)}
                  placeholder="Seating layout, microphone count, catering access..."
                  className="min-h-[80px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>

              <div className="sm:col-span-2 p-3.5 bg-slate-100 rounded-md flex items-center justify-between gap-3">
                <span className="text-xs text-slate-700">
                  {estHours > 0 ? `${estHours.toFixed(1)} hours estimated` : 'Invalid time range'}
                </span>
                <strong className="tabular text-lg text-slate-900">{formatMoney(estPrice)}</strong>
              </div>

              {availState && (
                <div
                  className={`sm:col-span-2 px-3 py-2.5 rounded-md text-xs font-medium ${
                    availState.available ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
                  }`}
                >
                  {availState.reason}
                </div>
              )}

              <div className="sm:col-span-2 flex gap-2.5">
                <button
                  type="button"
                  onClick={() => runAvailabilityCheck(h.id, calendarDate, bkStart, bkEnd, false)}
                  className="flex-1 min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Check Slot
                </button>
                <button
                  type="submit"
                  className="flex-[1.4] min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
                >
                  {user ? 'Submit Booking Request' : 'Sign In to Book'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </>
    );
  };

  const renderMyBookingsView = () => {
    if (!user) {
      return renderProtectedPrompt(
        'Member Sign-In Required',
        'Sign in or create a free community member account to view your booking history and confirmation records.'
      );
    }
    const statuses = ['', 'Pending', 'Approved', 'Rejected', 'Cancelled'];

    return (
      <>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6 pb-5 border-b border-slate-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              My Bookings
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              Track reservation requests, download confirmation records, or cancel eligible bookings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => navigate('halls')}
            className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
          >
            Book Another Hall
          </button>
        </div>

        <div className="mb-4 inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
          {statuses.map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => {
                setMyBookingsFilter(st);
                loadMyBookings(st);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                myBookingsFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st || 'All Requests'}
            </button>
          ))}
        </div>

        {myBookings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center flex flex-col items-center gap-3">
            <h3 className="text-lg font-semibold text-slate-900">No booking records found</h3>
            <p className="text-sm text-slate-500 max-w-[44ch]">
              Browse our community halls to check live calendar dates and submit your first booking
              request.
            </p>
            <button
              type="button"
              onClick={() => navigate('halls')}
              className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
            >
              Browse Community Halls
            </button>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-3.5">Reference</th>
                  <th className="py-2.5 px-3.5">Community Hall</th>
                  <th className="py-2.5 px-3.5">Event Title</th>
                  <th className="py-2.5 px-3.5">Date</th>
                  <th className="py-2.5 px-3.5">Time</th>
                  <th className="py-2.5 px-3.5 text-right">Fee</th>
                  <th className="py-2.5 px-3.5">Status</th>
                  <th className="py-2.5 px-3.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {myBookings.map((b) => (
                  <tr key={b.id} className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50">
                    <td className="py-2.5 px-3.5 tabular text-xs">{b.booking_code}</td>
                    <td className="py-2.5 px-3.5">
                      <strong className="font-semibold text-slate-900">{b.hall_name}</strong>
                      <div className="text-xs text-slate-500">{b.hall_location}</div>
                    </td>
                    <td className="py-2.5 px-3.5">
                      {b.event_title}
                      {b.admin_remarks && (
                        <div className="text-xs text-slate-500">Note: {b.admin_remarks}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5 tabular text-xs">{b.booking_date}</td>
                    <td className="py-2.5 px-3.5 tabular text-xs">
                      {b.start_time}–{b.end_time}
                    </td>
                    <td className="py-2.5 px-3.5 tabular text-right">{formatMoney(b.total_price)}</td>
                    <td className="py-2.5 px-3.5">
                      <StatusLabel status={b.status} />
                    </td>
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmationBooking(b)}
                          className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          Record
                        </button>
                        {(b.status === 'Pending' || b.status === 'Approved') && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmTarget({
                                title: 'Cancel Reservation',
                                message: `Are you sure you want to cancel booking ${b.booking_code}? This immediately frees the time slot for other community members.`,
                                confirmLabel: 'Confirm Cancellation',
                                onConfirm: async () => {
                                  await HallEaseAPI.cancelBooking(b.id);
                                  pushToast(`Booking ${b.booking_code} cancelled.`, 'success');
                                  await loadMyBookings(myBookingsFilter);
                                },
                              })
                            }
                            className="min-h-[32px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  };

  const renderAdminGuard = () =>
    renderProtectedPrompt(
      'Administrator Access Required',
      'Sign in with an administrator account to manage halls, approve bookings, and schedule facility maintenance.'
    );

  const renderAdminDashboardView = () => {
    if (!isAdmin) return renderAdminGuard();
    if (!adminStats) return null;

    return (
      <>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6 pb-5 border-b border-slate-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Operations Dashboard
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              {adminProfile?.designation || 'Facility Administrator'} ·{' '}
              {adminProfile?.department || 'Civic Facilities & Operations'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => setShowMaintenanceModal(true)}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Schedule Maintenance
            </button>
            <button
              type="button"
              onClick={() => setHallFormTarget(null)}
              className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
            >
              Add Community Hall
            </button>
          </div>
        </div>

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Total Halls</div>
            <div className="mt-2 tabular text-2xl font-semibold text-slate-900">
              {adminStats.total_halls}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {adminStats.available_halls} currently available
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Total Bookings</div>
            <div className="mt-2 tabular text-2xl font-semibold text-slate-900">
              {adminStats.total_bookings}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {formatMoney(adminStats.confirmed_revenue)} approved revenue
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Pending Requests</div>
            <div className="mt-2 tabular text-2xl font-semibold text-amber-700">
              {adminStats.pending_bookings}
            </div>
            <div className="mt-1 text-xs text-slate-500">Awaiting review</div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Approved Bookings</div>
            <div className="mt-2 tabular text-2xl font-semibold text-green-700">
              {adminStats.approved_bookings}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {adminStats.rejected_bookings} rejected · {adminStats.cancelled_bookings} cancelled
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Rejected Bookings</div>
            <div className="mt-2 tabular text-2xl font-semibold text-slate-900">
              {adminStats.rejected_bookings}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Upcoming Maintenance</div>
            <div className="mt-2 tabular text-2xl font-semibold text-slate-900">
              {adminStats.upcoming_maintenance}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Registered Members</div>
            <div className="mt-2 tabular text-2xl font-semibold text-slate-900">
              {adminStats.total_users}
            </div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-5">
            <div className="text-xs font-medium text-slate-500">Confirmed Revenue</div>
            <div className="mt-2 tabular text-2xl font-semibold text-slate-900">
              {formatMoney(adminStats.confirmed_revenue)}
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-[1.5fr_1fr] gap-6 items-start">
          <section className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Pending Booking Queue</h2>
              <button
                type="button"
                onClick={() => navigate('admin-bookings')}
                className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
              >
                View All Bookings
              </button>
            </div>
            {adminBookings.length === 0 ? (
              <p className="text-sm text-slate-500">All booking requests have been reviewed.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                      <th className="py-2.5 px-3">Event & Organizer</th>
                      <th className="py-2.5 px-3">Hall</th>
                      <th className="py-2.5 px-3">Date & Time</th>
                      <th className="py-2.5 px-3">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminBookings.map((b) => (
                      <tr key={b.id} className="border-b border-slate-200 last:border-b-0">
                        <td className="py-2.5 px-3">
                          <strong className="font-semibold text-slate-900">{b.event_title}</strong>
                          <div className="text-xs text-slate-500">
                            {b.user_name} · {b.attendees} guests
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-xs">{b.hall_name}</td>
                        <td className="py-2.5 px-3 tabular text-xs">
                          {b.booking_date}
                          <div className="text-slate-500">
                            {b.start_time}–{b.end_time}
                          </div>
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setDecisionTarget({ id: b.id, decision: 'Approved' })}
                              className="min-h-[32px] px-2.5 py-1 rounded bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setDecisionTarget({ id: b.id, decision: 'Rejected' })}
                              className="min-h-[32px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="bg-white border border-slate-200 rounded-lg p-6">
            <div className="flex items-center justify-between gap-3 mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Upcoming Maintenance</h2>
              <button
                type="button"
                onClick={() => navigate('admin-maintenance')}
                className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
              >
                Manage
              </button>
            </div>
            {adminMaintenance.length === 0 ? (
              <p className="text-sm text-slate-500">No scheduled maintenance windows.</p>
            ) : (
              <div className="flex flex-col gap-2.5">
                {adminMaintenance.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 bg-slate-100 rounded-md text-xs"
                  >
                    <div>
                      <div className="font-semibold text-slate-900">{m.title}</div>
                      <div className="text-slate-500">
                        {m.hall_name} ·{' '}
                        <span className="tabular">
                          {m.start_date} to {m.end_date}
                        </span>
                      </div>
                    </div>
                    <StatusLabel status={m.status} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </>
    );
  };

  const renderAdminBookingsView = () => {
    if (!isAdmin) return renderAdminGuard();
    const statuses = ['', 'Pending', 'Approved', 'Rejected', 'Cancelled'];

    return (
      <>
        <div className="mb-6 pb-5 border-b border-slate-200">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Booking Requests & Ledger
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Review incoming reservation requests, prevent scheduling conflicts, and issue
            confirmation records.
          </p>
        </div>

        <div className="mb-4 inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
          {statuses.map((st) => (
            <button
              key={st || 'all'}
              type="button"
              onClick={() => {
                setAdminBookingsFilter(st);
                loadAdminBookings(st);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                adminBookingsFilter === st
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st || 'All Bookings'}
            </button>
          ))}
        </div>

        {adminBookings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
            <h3 className="text-lg font-semibold text-slate-900">No bookings in this view</h3>
            <p className="mt-1 text-sm text-slate-500">
              Switch status filters above to inspect other booking records.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-3.5">Code</th>
                  <th className="py-2.5 px-3.5">Community Hall</th>
                  <th className="py-2.5 px-3.5">Event & Member</th>
                  <th className="py-2.5 px-3.5">Date</th>
                  <th className="py-2.5 px-3.5">Window</th>
                  <th className="py-2.5 px-3.5 text-right">Fee</th>
                  <th className="py-2.5 px-3.5">Status</th>
                  <th className="py-2.5 px-3.5">Actions</th>
                </tr>
              </thead>
              <tbody>
                {adminBookings.map((b) => (
                  <tr key={b.id} className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50">
                    <td className="py-2.5 px-3.5 tabular text-xs">
                      {b.booking_code}
                      {b.confirmation_code && (
                        <div className="text-[11px] text-teal-700">{b.confirmation_code}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3.5">{b.hall_name}</td>
                    <td className="py-2.5 px-3.5">
                      <strong className="font-semibold text-slate-900">{b.event_title}</strong>
                      <div className="text-xs text-slate-500">
                        {b.user_name} ({b.user_email})
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 tabular text-xs">{b.booking_date}</td>
                    <td className="py-2.5 px-3.5 tabular text-xs">
                      {b.start_time}–{b.end_time}
                    </td>
                    <td className="py-2.5 px-3.5 tabular text-right">{formatMoney(b.total_price)}</td>
                    <td className="py-2.5 px-3.5">
                      <StatusLabel status={b.status} />
                    </td>
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmationBooking(b)}
                          className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          Record
                        </button>
                        {b.status === 'Pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setDecisionTarget({ id: b.id, decision: 'Approved' })}
                              className="min-h-[32px] px-2.5 py-1 rounded bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setDecisionTarget({ id: b.id, decision: 'Rejected' })}
                              className="min-h-[32px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                            >
                              Reject
                            </button>
                          </>
                        )}
                        {b.status === 'Approved' && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmTarget({
                                title: 'Cancel Approved Booking',
                                message: `Cancel booking ${b.booking_code}? This will release the reserved hall slot.`,
                                confirmLabel: 'Cancel Booking',
                                onConfirm: async () => {
                                  await HallEaseAPI.cancelBooking(b.id);
                                  pushToast(`Booking ${b.booking_code} cancelled.`, 'success');
                                  await loadAdminBookings(adminBookingsFilter);
                                },
                              })
                            }
                            className="min-h-[32px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  };

  const renderAdminHallsView = () => {
    if (!isAdmin) return renderAdminGuard();

    return (
      <>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6 pb-5 border-b border-slate-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Manage Community Halls
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              Add new civic venues, adjust capacities and hourly rates, or update operational
              availability.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setHallFormTarget(null)}
            className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
          >
            Add Community Hall
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                <th className="py-2.5 px-3.5">Hall Name</th>
                <th className="py-2.5 px-3.5">Location</th>
                <th className="py-2.5 px-3.5 text-right">Capacity</th>
                <th className="py-2.5 px-3.5 text-right">Rate / Hr</th>
                <th className="py-2.5 px-3.5">Facilities</th>
                <th className="py-2.5 px-3.5">Status</th>
                <th className="py-2.5 px-3.5">Actions</th>
              </tr>
            </thead>
            <tbody>
              {halls.map((h) => (
                <tr key={h.id} className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50">
                  <td className="py-2.5 px-3.5">
                    <strong className="font-semibold text-slate-900">{h.name}</strong>
                  </td>
                  <td className="py-2.5 px-3.5">{h.location}</td>
                  <td className="py-2.5 px-3.5 tabular text-right">{h.capacity}</td>
                  <td className="py-2.5 px-3.5 tabular text-right">
                    {formatMoney(h.price_per_hour)}
                  </td>
                  <td className="py-2.5 px-3.5 max-w-[260px] truncate">{h.facilities}</td>
                  <td className="py-2.5 px-3.5">
                    <StatusLabel status={h.status} />
                  </td>
                  <td className="py-2.5 px-3.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setHallFormTarget(h)}
                        className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmTarget({
                            title: 'Delete Community Hall',
                            message: `Delete "${h.name}"? Halls with active pending or approved bookings cannot be deleted until those bookings are resolved.`,
                            confirmLabel: 'Delete Hall',
                            onConfirm: async () => {
                              await HallEaseAPI.deleteHall(h.id);
                              pushToast(`Deleted ${h.name}`, 'success');
                              await loadHalls({
                                search: '',
                                location: '',
                                min_capacity: '',
                                max_price: '',
                              });
                            },
                          })
                        }
                        className="min-h-[32px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  };

  const renderAdminMaintenanceView = () => {
    if (!isAdmin) return renderAdminGuard();

    return (
      <>
        <div className="flex flex-wrap items-end justify-between gap-4 mb-6 pb-5 border-b border-slate-200">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              Facility Maintenance Schedule
            </h1>
            <p className="mt-1.5 text-sm text-slate-500">
              Schedule preventive maintenance windows that automatically block conflicting hall
              bookings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowMaintenanceModal(true)}
            className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
          >
            Schedule Maintenance
          </button>
        </div>

        {adminMaintenance.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
            <h3 className="text-lg font-semibold text-slate-900">No maintenance records</h3>
            <p className="mt-1 text-sm text-slate-500">
              Schedule your first hall maintenance window to block dates during servicing.
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-3.5">Community Hall</th>
                  <th className="py-2.5 px-3.5">Maintenance Task</th>
                  <th className="py-2.5 px-3.5">Start Date</th>
                  <th className="py-2.5 px-3.5">End Date</th>
                  <th className="py-2.5 px-3.5">Status</th>
                  <th className="py-2.5 px-3.5">Update Status</th>
                </tr>
              </thead>
              <tbody>
                {adminMaintenance.map((m) => (
                  <tr key={m.id} className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50">
                    <td className="py-2.5 px-3.5">
                      <strong className="font-semibold text-slate-900">{m.hall_name}</strong>
                      <div className="text-xs text-slate-500">{m.hall_location}</div>
                    </td>
                    <td className="py-2.5 px-3.5">
                      <strong className="font-semibold text-slate-900">{m.title}</strong>
                      <div className="text-xs text-slate-500">{m.description}</div>
                    </td>
                    <td className="py-2.5 px-3.5 tabular text-xs">{m.start_date}</td>
                    <td className="py-2.5 px-3.5 tabular text-xs">{m.end_date}</td>
                    <td className="py-2.5 px-3.5">
                      <StatusLabel status={m.status} />
                    </td>
                    <td className="py-2.5 px-3.5">
                      <div className="flex items-center gap-1.5">
                        {m.status === 'Scheduled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await HallEaseAPI.updateMaintenanceStatus(m.id, 'In Progress');
                              pushToast('Maintenance updated to In Progress', 'success');
                              loadAdminMaintenance();
                            }}
                            className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                          >
                            Start
                          </button>
                        )}
                        {(m.status === 'Scheduled' || m.status === 'In Progress') && (
                          <button
                            type="button"
                            onClick={async () => {
                              await HallEaseAPI.updateMaintenanceStatus(m.id, 'Completed');
                              pushToast('Maintenance updated to Completed', 'success');
                              loadAdminMaintenance();
                            }}
                            className="min-h-[32px] px-2.5 py-1 rounded bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
                          >
                            Complete
                          </button>
                        )}
                        {m.status === 'Scheduled' && (
                          <button
                            type="button"
                            onClick={async () => {
                              await HallEaseAPI.updateMaintenanceStatus(m.id, 'Cancelled');
                              pushToast('Maintenance cancelled', 'success');
                              loadAdminMaintenance();
                            }}
                            className="min-h-[32px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </>
    );
  };

  const renderAdminUsersView = () => {
    if (!isAdmin) return renderAdminGuard();

    return (
      <>
        <div className="mb-6 pb-5 border-b border-slate-200">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            User Directory
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Manage registered community organizers, review booking activity, and control account
            access.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                <th className="py-2.5 px-3.5">Name</th>
                <th className="py-2.5 px-3.5">Email</th>
                <th className="py-2.5 px-3.5">Organization</th>
                <th className="py-2.5 px-3.5">Role</th>
                <th className="py-2.5 px-3.5 text-right">Bookings</th>
                <th className="py-2.5 px-3.5">Status</th>
                <th className="py-2.5 px-3.5">Access Control</th>
              </tr>
            </thead>
            <tbody>
              {adminUsers.map((u) => (
                <tr key={u.id} className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50">
                  <td className="py-2.5 px-3.5">
                    <strong className="font-semibold text-slate-900">{u.full_name}</strong>
                    <div className="text-xs text-slate-500">{u.phone || 'No phone'}</div>
                  </td>
                  <td className="py-2.5 px-3.5">{u.email}</td>
                  <td className="py-2.5 px-3.5">{u.organization || '—'}</td>
                  <td className="py-2.5 px-3.5 capitalize">{u.role}</td>
                  <td className="py-2.5 px-3.5 tabular text-right">{u.booking_count}</td>
                  <td className="py-2.5 px-3.5">
                    <StatusLabel status={u.is_active ? 'Active' : 'Inactive'} />
                  </td>
                  <td className="py-2.5 px-3.5">
                    {u.id === user?.id ? (
                      <span className="text-xs text-slate-500">Current session</span>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await HallEaseAPI.adminSetUserActive(u.id, !u.is_active);
                            pushToast(
                              `User account ${!u.is_active ? 'activated' : 'deactivated'}.`,
                              'success'
                            );
                            loadAdminUsers();
                          } catch (err) {
                            pushToast(
                              err instanceof Error ? err.message : 'Failed to update user.',
                              'error'
                            );
                          }
                        }}
                        className={`min-h-[32px] px-2.5 py-1 rounded border text-xs font-semibold cursor-pointer ${
                          u.is_active
                            ? 'border-red-200 bg-white text-red-700 hover:bg-red-50'
                            : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-100'
                        }`}
                      >
                        {u.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  };

  return (
    <>
      {mapsQuotaExceeded && (
        <div className="no-print bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <AppShell
        currentView={view}
        onNavigate={(nextView) => navigate(nextView)}
        user={user}
        adminExists={adminExists}
        breadcrumb={VIEW_BREADCRUMBS[view]}
        topbarActionLabel={topbarActionLabel}
        onTopbarAction={handleTopbarAction}
        onOpenAuth={() => setAuthModalTab('login')}
        onOpenAdminSetup={() => setAuthModalTab('setup-admin')}
        onLogout={handleLogout}
        isMobileMenuOpen={isMobileMenuOpen}
        onToggleMobileMenu={setIsMobileMenuOpen}
      >
        {view === 'halls' && renderHallsView()}
        {view === 'hall-detail' && renderHallDetailView()}
        {view === 'my-bookings' && renderMyBookingsView()}
        {view === 'admin-dashboard' && renderAdminDashboardView()}
        {view === 'admin-bookings' && renderAdminBookingsView()}
        {view === 'admin-halls' && renderAdminHallsView()}
        {view === 'admin-maintenance' && renderAdminMaintenanceView()}
        {view === 'admin-users' && renderAdminUsersView()}
      </AppShell>

      {/* Toasts */}
      <div className="no-print fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-[380px]">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`px-4 py-3 rounded-md text-xs font-medium text-white shadow-lg ${
              t.tone === 'error'
                ? 'bg-red-800'
                : t.tone === 'success'
                  ? 'bg-teal-700'
                  : 'bg-slate-900'
            }`}
          >
            {t.message}
          </div>
        ))}
      </div>

      {/* Modals */}
      {authModalTab && (
        <AuthModal
          initialTab={authModalTab}
          adminExists={adminExists}
          onClose={() => setAuthModalTab(null)}
          onSuccess={(authedUser, isSetupAdmin) => {
            setUser(authedUser);
            if (isSetupAdmin) setAdminExists(true);
            setAuthModalTab(null);
            pushToast(
              isSetupAdmin
                ? 'Administrator account initialized.'
                : `Signed in as ${authedUser.full_name}`,
              'success'
            );
            navigate(authedUser.role === 'admin' ? 'admin-dashboard' : view, {
              userOverride: authedUser,
            });
          }}
        />
      )}

      {confirmationBooking && (
        <ConfirmationModal
          booking={confirmationBooking}
          onClose={() => setConfirmationBooking(null)}
        />
      )}

      {hallFormTarget !== undefined && (
        <HallFormModal
          existingHall={hallFormTarget}
          onClose={() => setHallFormTarget(undefined)}
          onSaved={() => {
            setHallFormTarget(undefined);
            pushToast(hallFormTarget ? 'Hall updated.' : 'Hall added to catalog.', 'success');
            if (view === 'admin-dashboard') loadAdminDashboard();
            else loadHalls({ search: '', location: '', min_capacity: '', max_price: '' });
          }}
        />
      )}

      {showMaintenanceModal && (
        <MaintenanceModal
          halls={halls}
          todayDate={getTodayDate()}
          onClose={() => setShowMaintenanceModal(false)}
          onSaved={() => {
            setShowMaintenanceModal(false);
            pushToast('Maintenance window scheduled.', 'success');
            if (view === 'admin-dashboard') loadAdminDashboard();
            else loadAdminMaintenance();
          }}
        />
      )}

      {decisionTarget && (
        <DecisionModal
          bookingId={decisionTarget.id}
          decision={decisionTarget.decision}
          onClose={() => setDecisionTarget(null)}
          onSaved={(updated) => {
            setDecisionTarget(null);
            pushToast(
              `Booking ${updated.booking_code} marked as ${updated.status}`,
              'success'
            );
            if (view === 'admin-dashboard') loadAdminDashboard();
            else loadAdminBookings(adminBookingsFilter);
          }}
        />
      )}

      {confirmTarget && (
        <ConfirmModal
          title={confirmTarget.title}
          message={confirmTarget.message}
          confirmLabel={confirmTarget.confirmLabel}
          onClose={() => setConfirmTarget(null)}
          onConfirm={confirmTarget.onConfirm}
        />
      )}
    </>
  );
}
