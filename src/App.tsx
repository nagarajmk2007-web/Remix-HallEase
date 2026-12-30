import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Accessibility,
  AlertTriangle,
  Calendar,
  Camera,
  Car,
  Check,
  ChevronLeft,
  ChevronRight,
  Coffee,
  DoorOpen,
  ExternalLink,
  Images,
  LayoutGrid,
  Lightbulb,
  Loader2,
  Mail,
  MapPin,
  Mic,
  MonitorPlay,
  Music,
  Pencil,
  Phone,
  Snowflake,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Users,
  UtensilsCrossed,
  Video,
  Volume2,
  Wifi,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { ApiError, HallEaseAPI, setAuthToken } from './api';
import { AdminOwnersView } from './components/AdminOwnersView';
import { AdminReviewsView } from './components/AdminReviewsView';
import { AppShell } from './components/AppShell';
import { AuthPageView, ProfileView } from './components/AuthViews';
import { CalendarPanel } from './components/CalendarPanel';
import { HallGallery } from './components/HallGallery';
import { HallLocationModal } from './components/HallLocationModal';
import { HallPhotoManagerModal } from './components/HallPhotoManagerModal';
import { buildGoogleMapsDirectionsUrl, LeafletMap } from './components/LeafletMap';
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
import { OwnerPortalView } from './components/OwnerPortalView';
import { ReviewModal } from './components/ReviewModal';
import { SearchFilterBar } from './components/SearchFilterBar';
import { formatReviewDate, RatingDistributionBars, StarDisplay } from './components/StarRating';
import { StatusLabel } from './components/StatusLabel';
import { buildUrlForView, parseLocationToRoute } from './routes';
import type {
  AdminProfile,
  AppView,
  AvailabilityQuote,
  Booking,
  CalendarData,
  DashboardStats,
  EligibleReviewBooking,
  EmergencySettings,
  Hall,
  HallFilterOptions,
  HallOwner,
  HallPhoto,
  HallReview,
  HallReviewsResponse,
  HallSearchParams,
  HallSortOption,
  Maintenance,
  OwnerPortalTab,
  User,
} from './types';

function formatAddressLine(hall: Hall): string {
  const parts = [
    hall.full_address,
    hall.village_or_town,
    hall.city && hall.city !== hall.village_or_town ? hall.city : '',
    hall.district,
    hall.state,
    hall.pin_code ? `PIN ${hall.pin_code}` : '',
  ]
    .map((s) => (s || '').trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : hall.location;
}

function getTodayDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const DEFAULT_SEARCH_PARAMS: HallSearchParams = {
  q: '',
  state: '',
  district: '',
  city: '',
  village: '',
  pin_code: '',
  min_price: '',
  max_price: '',
  min_capacity: '',
  max_capacity: '',
  capacity_category: '',
  facilities: [],
  event_date: '',
  available_only: false,
  min_rating: '',
  sort: 'default',
  page: 1,
  limit: 6,
};

function isUnauthView(
  v: AppView
): v is 'auth-home' | 'login' | 'register' | 'admin-login' | 'owner-login' {
  return (
    v === 'auth-home' ||
    v === 'login' ||
    v === 'register' ||
    v === 'admin-login' ||
    v === 'owner-login'
  );
}

const VIEW_BREADCRUMBS: Record<AppView, string> = {
  'auth-home': 'Account Access / Portal Selection',
  halls: 'Community Portal / Browse Halls',
  'hall-detail': 'Community Portal / Hall Availability & Booking',
  login: 'Account Access / Customer Login',
  register: 'Account Access / Create Account',
  'admin-login': 'Administration / Admin Login',
  'owner-login': 'Hall Owner Portal / Sign In',
  'owner-dashboard': 'Hall Owner Portal / Dashboard',
  'my-bookings': 'Community Portal / My Bookings',
  profile: 'Community Portal / My Profile',
  'admin-dashboard': 'Administration / Dashboard',
  'admin-bookings': 'Administration / Booking Requests',
  'admin-halls': 'Administration / Manage Halls',
  'admin-owners': 'Administration / Hall Owners',
  'admin-reviews': 'Administration / Ratings & Reviews',
  'admin-maintenance': 'Administration / Maintenance Schedule',
  'admin-users': 'Administration / User Directory',
};

interface ToastItem {
  id: number;
  message: string;
  tone: 'default' | 'success' | 'error';
}

interface FacilityDisplay {
  icon: LucideIcon;
  priority: number;
}

function getFacilityDisplay(facility: string): FacilityDisplay {
  const f = facility.toLowerCase();
  if (/air\s*condition|\ba\/?c\b|hvac|climate/.test(f)) return { icon: Snowflake, priority: 1 };
  if (/wi-?fi|wifi|fiber|internet/.test(f)) return { icon: Wifi, priority: 2 };
  if (/kitchen|catering|pantry|banquet|dining/.test(f))
    return { icon: UtensilsCrossed, priority: 3 };
  if (/stage|podium|platform|amphitheat/.test(f)) return { icon: MonitorPlay, priority: 4 };
  if (/parking|valet|\bev\b/.test(f)) return { icon: Car, priority: 5 };
  if (/generator|power\s*backup|ups|dg/.test(f)) return { icon: Zap, priority: 6 };
  if (/audio|sound|acoustic|pa\s*system/.test(f)) return { icon: Volume2, priority: 7 };
  if (/decor|floral|lighting\s*decor|mandap/.test(f)) return { icon: Sparkles, priority: 8 };
  if (/project|screen|\bav\b|display/.test(f)) return { icon: MonitorPlay, priority: 9 };
  if (/livestream|video|camera/.test(f)) return { icon: Video, priority: 10 };
  if (/mic(rophone)?/.test(f)) return { icon: Mic, priority: 11 };
  if (/wheelchair|accessible|elevator|ada/.test(f)) return { icon: Accessibility, priority: 12 };
  if (/light|dimmer/.test(f)) return { icon: Lightbulb, priority: 13 };
  if (/piano|music/.test(f)) return { icon: Music, priority: 14 };
  if (/coffee|tea|bar/.test(f)) return { icon: Coffee, priority: 15 };
  if (/daylight|courtyard|terrace|waterfront|garden/.test(f)) return { icon: Sun, priority: 16 };
  if (/suite|green room|mezzanine|coat/.test(f)) return { icon: DoorOpen, priority: 17 };
  if (/modular|table|whiteboard|seating/.test(f)) return { icon: LayoutGrid, priority: 18 };
  return { icon: Check, priority: 25 };
}

function HallCard({
  hall,
  searchedDate,
  onViewDetails,
  onBookNow,
}: {
  hall: Hall;
  searchedDate?: string;
  onViewDetails: (hallId: number) => void;
  onBookNow: (hall: Hall) => void;
}) {
  const parsedFacilities = (hall.facilities || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((label, idx) => ({ label, idx, ...getFacilityDisplay(label) }))
    .sort((a, b) => a.priority - b.priority || a.idx - b.idx);

  const visibleFacilities = parsedFacilities.slice(0, 6);
  const hiddenCount = parsedFacilities.length - visibleFacilities.length;
  const localityText = [
    hall.village_or_town,
    hall.city && hall.city !== hall.village_or_town ? hall.city : '',
    hall.district,
    hall.state,
  ]
    .map((s) => (s || '').trim())
    .filter(Boolean)
    .join(', ');
  const dailyPrice = hall.price_per_day > 0 ? hall.price_per_day : hall.price_per_hour * 8;
  const photoTotal = hall.photo_count && hall.photo_count > 0 ? hall.photo_count : 1;
  const displayStatus = hall.availability_status || hall.status;
  const canBook = hall.is_available !== false && hall.status === 'Available';

  return (
    <article className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-slate-300 hover:shadow-sm transition-all">
      <button
        type="button"
        onClick={() => onViewDetails(hall.id)}
        className="relative aspect-[4/3] bg-slate-100 overflow-hidden block w-full text-left cursor-pointer group focus:outline-none"
      >
        <img
          src={hall.image_url}
          alt={hall.name}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover block transition-transform duration-300 group-hover:scale-[1.02]"
        />
        <div className="absolute bottom-2.5 right-2.5 px-2 py-1 rounded bg-slate-900/75 text-white text-[11px] font-medium inline-flex items-center gap-1 tabular">
          <Images className="w-3 h-3" aria-hidden="true" />
          <span>{photoTotal}</span>
        </div>
      </button>
      <div className="p-4 sm:p-5 flex flex-col flex-1 gap-3">
        <div className="flex items-start justify-between gap-2.5">
          <h2 className="text-lg font-semibold text-slate-900 leading-snug">{hall.name}</h2>
          <StatusLabel status={displayStatus} />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1 min-w-0">
            <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {localityText || hall.location}
              {hall.pin_code ? ` · ${hall.pin_code}` : ''}
            </span>
          </span>
          <span className="inline-flex items-center gap-1 tabular shrink-0">
            <Users className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            <span>{hall.capacity} guests</span>
          </span>
        </div>

        <div className="flex items-center gap-1.5 text-xs">
          {(hall.review_count ?? 0) > 0 ? (
            <>
              <StarDisplay rating={hall.avg_rating ?? 0} size="xs" />
              <span className="font-semibold text-slate-900 tabular">
                {(hall.avg_rating ?? 0).toFixed(1)}
              </span>
              <span className="text-slate-500 tabular">
                ({hall.review_count} {hall.review_count === 1 ? 'review' : 'reviews'})
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Star className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
              <span>No reviews yet</span>
            </span>
          )}
        </div>

        {searchedDate && canBook && (
          <div className="text-xs font-medium text-green-700 bg-green-50 px-2.5 py-1 rounded-md self-start tabular">
            Available on {searchedDate}
          </div>
        )}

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

        <div className="mt-auto pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="tabular text-base font-semibold text-slate-900">
              {formatMoney(dailyPrice)}{' '}
              <span className="font-sans text-xs font-normal text-slate-500">/ day</span>
            </div>
            <div className="tabular text-[11px] text-slate-500">
              {formatMoney(hall.price_per_hour)} / hour
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onViewDetails(hall.id)}
              className="min-h-[40px] px-3 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              View Details
            </button>
            <button
              type="button"
              onClick={() => onBookNow(hall)}
              disabled={!canBook}
              className="min-h-[40px] px-3.5 py-2 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
            >
              Book Now
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

export default function App() {
  const [view, setView] = useState<AppView>('auth-home');
  const [user, setUser] = useState<User | null>(null);
  const [owner, setOwner] = useState<HallOwner | null>(null);
  const [ownerTab, setOwnerTab] = useState<OwnerPortalTab>('overview');
  const [authChecked, setAuthChecked] = useState(false);
  const [adminExists, setAdminExists] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);

  /* Browse & Smart Search state */
  const [halls, setHalls] = useState<Hall[]>([]);
  const [adminHalls, setAdminHalls] = useState<Hall[]>([]);
  const [searchParams, setSearchParams] = useState<HallSearchParams>(DEFAULT_SEARCH_PARAMS);
  const [totalHalls, setTotalHalls] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [filterOptions, setFilterOptions] = useState<HallFilterOptions>({
    states: [],
    districts: [],
    cities: [],
    villages: [],
  });

  /* Hall Detail + Calendar + Booking Form state */
  const [selectedHallId, setSelectedHallId] = useState<number | null>(null);
  const [calendarMonth, setCalendarMonth] = useState(() => getTodayDate().slice(0, 7));
  const [calendarDate, setCalendarDate] = useState(() => getTodayDate());
  const [calendarData, setCalendarData] = useState<CalendarData | null>(null);
  const [hallPhotos, setHallPhotos] = useState<HallPhoto[]>([]);
  const [bkTitle, setBkTitle] = useState('');
  const [bkType, setBkType] = useState('Community Gathering');
  const [bkAttendees, setBkAttendees] = useState(50);
  const [bkStart, setBkStart] = useState('10:00');
  const [bkEnd, setBkEnd] = useState('13:00');
  const [bkNotes, setBkNotes] = useState('');
  const [availState, setAvailState] = useState<AvailabilityQuote | null>(null);
  const [emergencyAcknowledged, setEmergencyAcknowledged] = useState(false);

  /* My Bookings state */
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [myBookingsFilter, setMyBookingsFilter] = useState('');

  /* Ratings & Reviews state */
  const [hallReviews, setHallReviews] = useState<HallReviewsResponse | null>(null);
  const [myReviews, setMyReviews] = useState<HallReview[]>([]);
  const [eligibleBookings, setEligibleBookings] = useState<EligibleReviewBooking[]>([]);
  const [reviewModalTarget, setReviewModalTarget] = useState<{
    bookingId: number;
    bookingCode: string;
    hallName: string;
    hallCode?: string;
    eventTitle: string;
    eventDate: string;
    existingReview?: HallReview | null;
  } | null>(null);

  /* Admin state */
  const [adminStats, setAdminStats] = useState<DashboardStats | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [emergencySettings, setEmergencySettings] = useState<EmergencySettings | null>(null);
  const [adminEmergencyEnabled, setAdminEmergencyEnabled] = useState(true);
  const [adminEmergencyChargeInput, setAdminEmergencyChargeInput] = useState('2000');
  const [savingEmergencySettings, setSavingEmergencySettings] = useState(false);
  const [adminBookings, setAdminBookings] = useState<Booking[]>([]);
  const [adminBookingsFilter, setAdminBookingsFilter] = useState('');
  const [adminEmergencyFilter, setAdminEmergencyFilter] = useState<'' | 'only' | 'normal'>('');
  const [adminMaintenance, setAdminMaintenance] = useState<Maintenance[]>([]);
  const [adminUsers, setAdminUsers] = useState<User[]>([]);

  /* Modals */
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register' | 'setup-admin' | null>(null);
  const [confirmationBooking, setConfirmationBooking] = useState<Booking | null>(null);
  const [hallFormTarget, setHallFormTarget] = useState<Hall | null | undefined>(undefined);
  const [photoManagerHall, setPhotoManagerHall] = useState<Hall | null>(null);
  const [locationModalHall, setLocationModalHall] = useState<Hall | null>(null);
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

  const clearClientSession = useCallback(
    (
      toastMsg?: string,
      targetAuthView: 'auth-home' | 'login' | 'register' | 'admin-login' | 'owner-login' = 'auth-home'
    ) => {
      setAuthToken(null);
      setUser(null);
      setOwner(null);
      setOwnerTab('overview');
      setHalls([]);
      setAdminHalls([]);
      setTotalHalls(0);
      setTotalPages(1);
      setFilterOptions({ states: [], districts: [], cities: [], villages: [] });
      setSelectedHallId(null);
      setCalendarData(null);
      setHallPhotos([]);
      setAvailState(null);
      setEmergencyAcknowledged(false);
      setMyBookings([]);
      setHallReviews(null);
      setMyReviews([]);
      setEligibleBookings([]);
      setReviewModalTarget(null);
      setAdminStats(null);
      setAdminProfile(null);
      setEmergencySettings(null);
      setAdminBookings([]);
      setAdminBookingsFilter('');
      setAdminEmergencyFilter('');
      setAdminMaintenance([]);
      setAdminUsers([]);
      setAuthModalTab(null);
      setConfirmationBooking(null);
      setHallFormTarget(undefined);
      setPhotoManagerHall(null);
      setLocationModalHall(null);
      setShowMaintenanceModal(false);
      setDecisionTarget(null);
      setConfirmTarget(null);
      setIsMobileMenuOpen(false);
      setView(targetAuthView);
      const authPath = buildUrlForView(targetAuthView);
      if (window.location.pathname + window.location.search !== authPath) {
        window.history.replaceState(null, '', authPath);
      }
      if (toastMsg) {
        pushToast(toastMsg, 'error');
      }
    },
    [pushToast]
  );

  const handleSessionError = useCallback(
    (err: unknown, fallbackMsg: string) => {
      if (err instanceof ApiError && err.status === 401) {
        clearClientSession('Please sign in to continue.');
        return;
      }
      pushToast(err instanceof Error ? err.message : fallbackMsg, 'error');
    },
    [clearClientSession, pushToast]
  );

  const loadFilterOptions = useCallback(async () => {
    try {
      const opts = await HallEaseAPI.getFilterOptions();
      setFilterOptions(opts);
    } catch {
      // Ignore optional dropdown refresh failure
    }
  }, []);

  const runSearch = useCallback(
    async (nextParams: HallSearchParams) => {
      setSearchLoading(true);
      setSearchError('');
      try {
        const res = await HallEaseAPI.searchHalls(nextParams);
        setHalls(res.halls || []);
        setTotalHalls(res.total || 0);
        setTotalPages(res.total_pages || 1);
        setSearchParams({
          ...nextParams,
          page: res.page || nextParams.page,
          limit: res.limit || nextParams.limit,
        });
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          clearClientSession('Please sign in to continue.');
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to search halls.';
        setSearchError(msg);
        pushToast(msg, 'error');
      } finally {
        setSearchLoading(false);
      }
    },
    [clearClientSession, pushToast]
  );

  const loadAllCatalogHalls = useCallback(async () => {
    try {
      const res = await HallEaseAPI.listHalls({});
      setAdminHalls(res.halls || []);
    } catch (err) {
      handleSessionError(err, 'Failed to load halls.');
    }
  }, [handleSessionError]);

  const loadHallReviews = useCallback(async (hallId: number) => {
    try {
      const revData = await HallEaseAPI.getHallReviews(hallId);
      setHallReviews(revData);
    } catch {
      setHallReviews(null);
    }
  }, []);

  const loadMyReviews = useCallback(async () => {
    try {
      const res = await HallEaseAPI.getMyReviews();
      setMyReviews(res.reviews || []);
      setEligibleBookings(res.eligible_bookings || []);
    } catch {
      // Ignore if not a customer account or session invalidated elsewhere
    }
  }, []);

  const loadHallDetail = useCallback(
    async (hallId: number, month: string) => {
      try {
        const data = await HallEaseAPI.getHallCalendar(hallId, month);
        setCalendarData(data);
        setHallPhotos(data.photos || []);
        setBkAttendees((prev) => Math.min(prev || 50, data.hall.capacity));
        loadHallReviews(hallId);
        if (user?.role === 'user') {
          loadMyReviews();
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          clearClientSession('Please sign in to continue.');
          return;
        }
        pushToast(err instanceof Error ? err.message : 'Failed to load hall calendar.', 'error');
        setView('halls');
      }
    },
    [clearClientSession, loadHallReviews, loadMyReviews, pushToast, user?.role]
  );

  const loadMyBookings = useCallback(
    async (statusFilter: string) => {
      try {
        const data = await HallEaseAPI.myBookings(statusFilter);
        setMyBookings(data.bookings || []);
        if (user?.role === 'user') {
          loadMyReviews();
        }
      } catch (err) {
        handleSessionError(err, 'Failed to load bookings.');
      }
    },
    [handleSessionError, loadMyReviews, user?.role]
  );

  const loadAdminDashboard = useCallback(async () => {
    try {
      const [dash, bks, mnt, hls] = await Promise.all([
        HallEaseAPI.adminDashboard(),
        HallEaseAPI.adminBookings({ status: 'Pending' }),
        HallEaseAPI.listMaintenance({ status: 'Scheduled' }),
        HallEaseAPI.listHalls({}),
      ]);
      setAdminStats(dash.stats);
      setAdminProfile(dash.admin_profile);
      if (dash.emergency_settings) {
        setEmergencySettings(dash.emergency_settings);
        setAdminEmergencyEnabled(Boolean(dash.emergency_settings.is_enabled));
        setAdminEmergencyChargeInput(String(dash.emergency_settings.emergency_charge));
      }
      setAdminBookings(bks.bookings || []);
      setAdminMaintenance(mnt.maintenance || []);
      setAdminHalls(hls.halls || []);
    } catch (err) {
      handleSessionError(err, 'Failed to load dashboard.');
    }
  }, [handleSessionError]);

  const loadAdminBookings = useCallback(
    async (statusFilter: string, emergencyFilter: '' | 'only' | 'normal' = adminEmergencyFilter) => {
      try {
        const data = await HallEaseAPI.adminBookings({
          status: statusFilter,
          emergency: emergencyFilter,
        });
        setAdminBookings(data.bookings || []);
      } catch (err) {
        handleSessionError(err, 'Failed to load bookings.');
      }
    },
    [adminEmergencyFilter, handleSessionError]
  );

  const loadAdminMaintenance = useCallback(async () => {
    try {
      const [mData, hData] = await Promise.all([
        HallEaseAPI.listMaintenance({}),
        HallEaseAPI.listHalls({}),
      ]);
      setAdminMaintenance(mData.maintenance || []);
      setAdminHalls(hData.halls || []);
    } catch (err) {
      handleSessionError(err, 'Failed to load maintenance.');
    }
  }, [handleSessionError]);

  const loadAdminUsers = useCallback(async () => {
    try {
      const data = await HallEaseAPI.adminUsers();
      setAdminUsers(data.users || []);
    } catch (err) {
      handleSessionError(err, 'Failed to load users.');
    }
  }, [handleSessionError]);

  useEffect(() => {
    const initial = parseLocationToRoute(window.location.pathname, window.location.search);

    (async () => {
      let authedUser: User | null = null;
      let authedOwner: HallOwner | null = null;
      try {
        const status = await HallEaseAPI.authStatus();
        setAdminExists(Boolean(status.admin_exists));
        authedUser = status.user || null;
        authedOwner = status.owner || null;
        setUser(authedUser);
        setOwner(authedOwner);
      } catch {
        setUser(null);
        setOwner(null);
      }

      if (authedOwner) {
        const resolvedTab: OwnerPortalTab = initial.ownerTab || 'overview';
        setOwnerTab(resolvedTab);
        setView('owner-dashboard');
        if (initial.tamperedOwnerHallCode && initial.tamperedOwnerHallCode !== authedOwner.hall_code) {
          pushToast('Access denied: you can only view your assigned hall.', 'error');
        } else if (initial.view.startsWith('admin-') && initial.view !== 'admin-login') {
          pushToast('Administrator permissions are required for that route.', 'error');
        }
        const canonicalOwnerUrl = buildUrlForView('owner-dashboard', { ownerTab: resolvedTab });
        if (window.location.pathname + window.location.search !== canonicalOwnerUrl) {
          window.history.replaceState(null, '', canonicalOwnerUrl);
        }
        setAuthChecked(true);
        return;
      }

      if (!authedUser) {
        let authView: 'auth-home' | 'login' | 'register' | 'admin-login' | 'owner-login' = 'auth-home';
        if (initial.view === 'owner-login' || initial.view === 'owner-dashboard') {
          authView = 'owner-login';
        } else if (initial.view === 'admin-login' || initial.view.startsWith('admin-')) {
          authView = 'admin-login';
        } else if (initial.view === 'login') {
          authView = 'login';
        } else if (initial.view === 'register') {
          authView = 'register';
        }
        const authPath = buildUrlForView(authView);
        setView(authView);
        if (window.location.pathname + window.location.search !== authPath) {
          window.history.replaceState(null, '', authPath);
        }
        setAuthChecked(true);
        return;
      }

      let targetView: AppView = initial.view;
      if (initial.isRoot || isUnauthView(initial.view) || initial.canonicalPath) {
        targetView = authedUser.role === 'admin' ? 'admin-dashboard' : 'halls';
      } else if (initial.view === 'owner-dashboard') {
        targetView = authedUser.role === 'admin' ? 'admin-dashboard' : 'halls';
        pushToast('Please sign in through the Hall Owner Portal to access owner tools.', 'error');
      } else if (initial.view.startsWith('admin-') && authedUser.role !== 'admin') {
        targetView = 'halls';
        pushToast('Administrator permissions are required for that route.', 'error');
      }

      if (targetView === 'hall-detail' && initial.hallId) {
        setSelectedHallId(initial.hallId);
        if (initial.presetDate) {
          setCalendarDate(initial.presetDate);
          setCalendarMonth(initial.presetDate.slice(0, 7));
        }
      }

      setView(targetView);
      const canonicalUrl = buildUrlForView(targetView, {
        hallId: initial.hallId,
        presetDate: initial.presetDate,
        focusBooking: initial.focusBooking,
        preservePath: window.location.pathname,
      });
      if (window.location.pathname + window.location.search !== canonicalUrl) {
        window.history.replaceState(null, '', canonicalUrl);
      }

      const initialTasks: Promise<unknown>[] = [
        loadFilterOptions(),
        loadAllCatalogHalls(),
      ];
      if (targetView === 'halls') {
        initialTasks.push(runSearch(DEFAULT_SEARCH_PARAMS));
      } else if (targetView === 'hall-detail' && initial.hallId) {
        const targetMonth = initial.presetDate
          ? initial.presetDate.slice(0, 7)
          : getTodayDate().slice(0, 7);
        initialTasks.push(loadHallDetail(initial.hallId, targetMonth));
      } else if (targetView === 'my-bookings') {
        initialTasks.push(loadMyBookings(''));
      } else if (targetView === 'admin-dashboard') {
        initialTasks.push(loadAdminDashboard());
      } else if (targetView === 'admin-bookings') {
        initialTasks.push(loadAdminBookings(''));
      } else if (targetView === 'admin-maintenance') {
        initialTasks.push(loadAdminMaintenance());
      } else if (targetView === 'admin-users') {
        initialTasks.push(loadAdminUsers());
      }
      await Promise.all(initialTasks);
      setAuthChecked(true);

      if (targetView === 'halls' && initial.focusSearch) {
        window.setTimeout(() => {
          document.getElementById('smart-search-input')?.focus();
        }, 120);
      }
    })();
  }, [
    runSearch,
    loadFilterOptions,
    loadAllCatalogHalls,
    loadHallDetail,
    loadMyBookings,
    loadAdminDashboard,
    loadAdminBookings,
    loadAdminMaintenance,
    loadAdminUsers,
    pushToast,
  ]);

  const navigate = useCallback(
    async (
      nextView: AppView,
      opts?: {
        hallId?: number;
        userOverride?: User | null;
        ownerTab?: OwnerPortalTab;
        tamperedOwnerHallCode?: string;
        focusBooking?: boolean;
        presetDate?: string;
        skipPushState?: boolean;
        preservePath?: string;
      }
    ) => {
      const activeUser = opts?.userOverride !== undefined ? opts.userOverride : user;
      const activeOwner = opts?.userOverride ? null : owner;
      let resolvedView = nextView;

      if (activeOwner) {
        if (opts?.tamperedOwnerHallCode && opts.tamperedOwnerHallCode !== activeOwner.hall_code) {
          pushToast('Access denied: you can only view your assigned hall.', 'error');
        } else if (resolvedView.startsWith('admin-') && resolvedView !== 'admin-login') {
          pushToast('Administrator permissions are required for that route.', 'error');
        }
        const nextTab: OwnerPortalTab = opts?.ownerTab || 'overview';
        setOwnerTab(nextTab);
        setView('owner-dashboard');
        const ownerUrl = buildUrlForView('owner-dashboard', { ownerTab: nextTab });
        if (!opts?.skipPushState && window.location.pathname + window.location.search !== ownerUrl) {
          window.history.pushState(null, '', ownerUrl);
        } else if (
          opts?.skipPushState &&
          window.location.pathname + window.location.search !== ownerUrl
        ) {
          window.history.replaceState(null, '', ownerUrl);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (!activeUser) {
        if (resolvedView === 'owner-dashboard') {
          resolvedView = 'owner-login';
        } else if (resolvedView.startsWith('admin-')) {
          resolvedView = 'admin-login';
        } else if (!isUnauthView(resolvedView)) {
          resolvedView = 'auth-home';
        }
        setView(resolvedView);
        const authPath = buildUrlForView(resolvedView);
        if (!opts?.skipPushState && window.location.pathname + window.location.search !== authPath) {
          window.history.pushState(null, '', authPath);
        } else if (
          opts?.skipPushState &&
          window.location.pathname + window.location.search !== authPath
        ) {
          window.history.replaceState(null, '', authPath);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }

      if (isUnauthView(resolvedView)) {
        resolvedView = activeUser.role === 'admin' ? 'admin-dashboard' : 'halls';
      }

      if (resolvedView === 'owner-dashboard') {
        pushToast('Please sign in through the Hall Owner Portal to access owner tools.', 'error');
        resolvedView = activeUser.role === 'admin' ? 'admin-dashboard' : 'halls';
      }

      if (resolvedView.startsWith('admin-') && activeUser.role !== 'admin') {
        pushToast('Administrator permissions are required for that route.', 'error');
        resolvedView = 'halls';
      }

      setView(resolvedView);

      if (!opts?.skipPushState) {
        const nextUrl = buildUrlForView(resolvedView, {
          hallId: opts?.hallId || selectedHallId || undefined,
          ownerTab: opts?.ownerTab,
          presetDate: opts?.presetDate,
          focusBooking: opts?.focusBooking,
          preservePath: opts?.preservePath,
        });
        if (window.location.pathname + window.location.search !== nextUrl) {
          window.history.pushState(null, '', nextUrl);
        }
      } else if (resolvedView !== nextView) {
        const correctedUrl = buildUrlForView(resolvedView);
        window.history.replaceState(null, '', correctedUrl);
      }

      if (resolvedView === 'halls') {
        await Promise.all([
          runSearch(searchParams),
          loadFilterOptions(),
          loadAllCatalogHalls(),
        ]);
      } else if (resolvedView === 'hall-detail') {
        const hid = opts?.hallId || selectedHallId;
        if (hid) {
          setSelectedHallId(hid);
          const targetDate = opts?.presetDate || calendarDate;
          const targetMonth = opts?.presetDate ? opts.presetDate.slice(0, 7) : calendarMonth;
          if (opts?.presetDate) {
            setCalendarDate(opts.presetDate);
            setCalendarMonth(targetMonth);
          }
          await loadHallDetail(hid, targetMonth);
          if (opts?.focusBooking) {
            window.setTimeout(() => {
              document.getElementById('booking-form-card')?.scrollIntoView({ behavior: 'smooth' });
              document.getElementById('bk-title')?.focus();
            }, 90);
          } else {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
          if (!targetDate) setCalendarDate(getTodayDate());
        } else {
          setView('halls');
        }
      } else if (resolvedView === 'my-bookings') {
        await loadMyBookings(myBookingsFilter);
      } else if (resolvedView === 'profile') {
        try {
          const me = await HallEaseAPI.getMe();
          setUser(me.user);
        } catch {
          // Ignore refresh failure if activeUser already set
        }
      } else if (resolvedView === 'admin-dashboard') {
        await loadAdminDashboard();
      } else if (resolvedView === 'admin-bookings') {
        await loadAdminBookings(adminBookingsFilter);
      } else if (resolvedView === 'admin-halls') {
        await loadAllCatalogHalls();
      } else if (resolvedView === 'admin-maintenance') {
        await loadAdminMaintenance();
      } else if (resolvedView === 'admin-users') {
        await loadAdminUsers();
      }
    },
    [
      user,
      owner,
      selectedHallId,
      calendarDate,
      calendarMonth,
      myBookingsFilter,
      adminBookingsFilter,
      searchParams,
      runSearch,
      loadFilterOptions,
      loadAllCatalogHalls,
      loadHallDetail,
      loadMyBookings,
      loadAdminDashboard,
      loadAdminBookings,
      loadAdminMaintenance,
      loadAdminUsers,
      pushToast,
    ]
  );

  useEffect(() => {
    const handlePopState = () => {
      const parsed = parseLocationToRoute(window.location.pathname, window.location.search);
      navigate(parsed.view, {
        hallId: parsed.hallId,
        ownerTab: parsed.ownerTab,
        tamperedOwnerHallCode: parsed.tamperedOwnerHallCode,
        presetDate: parsed.presetDate,
        focusBooking: parsed.focusBooking,
        skipPushState: true,
        preservePath: window.location.pathname,
      });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [navigate]);

  /* Live availability & Emergency Booking quote check when date/time changes in hall-detail */
  const runAvailabilityCheck = useCallback(
    async (hallId: number, dateStr: string, start: string, end: string, silent: boolean) => {
      if (!user || !dateStr || !start || !end) return;
      try {
        const res = await HallEaseAPI.checkAvailability(hallId, dateStr, start, end);
        setAvailState(res);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          clearClientSession('Please sign in to continue.');
          return;
        }
        const reason = err instanceof Error ? err.message : 'Unable to verify slot.';
        if (!silent || reason) {
          setAvailState({
            available: false,
            reason,
            is_emergency: false,
            emergency_enabled: emergencySettings ? emergencySettings.is_enabled : true,
            is_past: false,
            hours_until_start: 0,
            normal_price: 0,
            emergency_charge: 0,
            total_price: 0,
            ist_now: '',
          });
        }
      }
    },
    [user, clearClientSession, emergencySettings]
  );

  useEffect(() => {
    setEmergencyAcknowledged(false);
    if (user && view === 'hall-detail' && selectedHallId) {
      runAvailabilityCheck(selectedHallId, calendarDate, bkStart, bkEnd, true);
    }
  }, [user, view, selectedHallId, calendarDate, bkStart, bkEnd, runAvailabilityCheck]);

  const handleLogout = async () => {
    try {
      await HallEaseAPI.logout();
    } catch {
      // Ignore logout network error
    }
    clearClientSession(undefined, 'auth-home');
    pushToast('Signed out cleanly.', 'success');
  };

  const handleAuthSuccess = async (authedUser: User, isSetupAdmin?: boolean) => {
    setOwner(null);
    setUser(authedUser);
    if (isSetupAdmin) setAdminExists(true);
    setAuthModalTab(null);
    pushToast(
      isSetupAdmin
        ? 'Administrator account initialized.'
        : `Signed in as ${authedUser.full_name}`,
      'success'
    );

    if (authedUser.role === 'admin') {
      await navigate('admin-dashboard', { userOverride: authedUser });
    } else {
      await navigate('halls', { userOverride: authedUser, preservePath: '/halls' });
    }
  };

  const handleOwnerSuccess = (authedOwner: HallOwner) => {
    setUser(null);
    setOwner(authedOwner);
    setOwnerTab('overview');
    setAuthModalTab(null);
    setView('owner-dashboard');
    window.history.pushState(null, '', '/owner');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    pushToast(`Signed in to ${authedOwner.hall_name} (${authedOwner.hall_code})`, 'success');
  };

  const redirectToBookingLogin = useCallback(
    (_hall: Hall, _eventDate?: string) => {
      clearClientSession('Please sign in to continue.');
    },
    [clearClientSession]
  );

  const isAdmin = user?.role === 'admin';
  const topbarActionLabel = user ? (isAdmin ? 'Admin Dashboard' : 'My Bookings') : 'Sign In / Register';
  const handleTopbarAction = () => {
    if (user) {
      navigate(isAdmin ? 'admin-dashboard' : 'my-bookings');
    } else {
      navigate('login');
    }
  };

  const renderProtectedPrompt = (title: string, message: string) => (
    <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center flex flex-col items-center gap-3">
      <h2 className="text-xl font-semibold text-slate-900">{title}</h2>
      <p className="text-sm text-slate-500 max-w-[46ch]">{message}</p>
      <div className="flex flex-wrap justify-center gap-2.5 mt-2">
        {!user && (
          <>
            <button
              type="button"
              onClick={() => navigate('login')}
              className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => navigate('register')}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Create Member Account
            </button>
          </>
        )}
        <button
          type="button"
          onClick={() => navigate('halls', { preservePath: '/halls' })}
          className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
        >
          Browse Community Halls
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
    const catalogSource = adminHalls.length > 0 ? adminHalls : halls;
    const availCount = catalogSource.filter((h) => h.status === 'Available').length;
    const totalCap = catalogSource.reduce((sum, h) => sum + (h.capacity || 0), 0);
    const minRate = catalogSource.length
      ? Math.min(
          ...catalogSource.map((h) => (h.price_per_day > 0 ? h.price_per_day : h.price_per_hour * 8))
        )
      : 0;

    const handleResetFilters = () => {
      runSearch(DEFAULT_SEARCH_PARAMS);
    };

    const startItem = totalHalls === 0 ? 0 : (searchParams.page - 1) * searchParams.limit + 1;
    const endItem = Math.min(searchParams.page * searchParams.limit, totalHalls);

    return (
      <>
        <section
          aria-label="Civic Venue Overview"
          className="grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-0 bg-white border border-slate-200 rounded-xl overflow-hidden mb-6 items-stretch"
        >
          <div className="p-5 sm:p-8 flex flex-col justify-between gap-5">
            <div>
              <h1 className="text-[clamp(1.75rem,3vw,2.45rem)] font-bold tracking-tight text-slate-900 max-w-[18ch]">
                Reserve civic halls with live calendar clarity
              </h1>
              <p className="mt-2.5 text-[15px] text-slate-700 max-w-[54ch]">
                Explore municipal auditoriums, neighborhood pavilions, and lakeside banquet venues.
                Search by village, district, or PIN code, filter by event date, and book online.
              </p>
            </div>
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-4 sm:gap-6 pt-4 border-t border-slate-200">
              <div>
                <div className="tabular text-xl font-semibold text-slate-900">
                  {catalogSource.length}
                </div>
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
                <div className="text-xs text-slate-500">Guest Capacity</div>
              </div>
              <div>
                <div className="tabular text-xl font-semibold text-slate-900">
                  {formatMoney(minRate)}
                </div>
                <div className="text-xs text-slate-500">Starting Daily Rate</div>
              </div>
            </div>
          </div>
          <div className="min-h-[210px] sm:min-h-[240px] bg-slate-100">
            <img
              src="/src/assets/images/hall_grand_civic_1795424377085.jpg"
              alt="Grand Civic Auditorium interior"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover block"
            />
          </div>
        </section>

        <SearchFilterBar
          params={searchParams}
          filterOptions={filterOptions}
          loading={searchLoading}
          searchError={searchError}
          onSearch={(next) => runSearch(next)}
          onReset={handleResetFilters}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500 tabular">
            {searchLoading && (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" aria-hidden="true" />
            )}
            <span>
              {totalHalls === 0
                ? '0 matching community halls'
                : `Showing ${startItem}–${endItem} of ${totalHalls} ${
                    totalHalls === 1 ? 'community hall' : 'community halls'
                  }`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="f-sort" className="text-xs font-semibold text-slate-700 whitespace-nowrap">
              Sort by
            </label>
            <select
              id="f-sort"
              value={searchParams.sort}
              onChange={(e) =>
                runSearch({
                  ...searchParams,
                  sort: e.target.value as HallSortOption,
                  page: 1,
                })
              }
              className="min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white text-slate-900 cursor-pointer"
            >
              <option value="default">Relevance / Default</option>
              <option value="rating_desc">Highest Rated</option>
              <option value="rating_asc">Lowest Rated</option>
              <option value="reviews_desc">Most Reviewed</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="capacity_desc">Seating Capacity</option>
              <option value="name_asc">Hall Name</option>
              <option value="location_asc">Location</option>
            </select>
          </div>
        </div>

        {halls.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl px-6 py-12 text-center flex flex-col items-center gap-3">
            <h3 className="text-lg font-semibold text-slate-900">
              No matching community halls found
            </h3>
            <p className="text-sm text-slate-500 max-w-[48ch]">
              Try adjusting your search keywords, widening your budget or capacity range, or
              choosing a different event date.
            </p>
            <button
              type="button"
              onClick={handleResetFilters}
              className="min-h-[42px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Reset Search &amp; Filters
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {halls.map((h) => (
                <HallCard
                  key={h.id}
                  hall={h}
                  searchedDate={searchParams.event_date || undefined}
                  onViewDetails={(hallId) =>
                    navigate('hall-detail', {
                      hallId,
                      presetDate: searchParams.event_date || undefined,
                    })
                  }
                  onBookNow={(selectedHall) => {
                    if (!user) {
                      redirectToBookingLogin(selectedHall, searchParams.event_date || undefined);
                      return;
                    }
                    navigate('hall-detail', {
                      hallId: selectedHall.id,
                      focusBooking: true,
                      presetDate: searchParams.event_date || undefined,
                    });
                  }}
                />
              ))}
            </div>

            {totalPages > 1 && (
              <nav
                aria-label="Search results pagination"
                className="mt-6 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="text-xs text-slate-500 tabular">
                  Page {searchParams.page} of {totalPages}
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={searchParams.page <= 1 || searchLoading}
                    onClick={() => runSearch({ ...searchParams, page: searchParams.page - 1 })}
                    className="min-h-[40px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                    <span>Previous</span>
                  </button>
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pg) => (
                    <button
                      key={pg}
                      type="button"
                      disabled={searchLoading}
                      onClick={() => runSearch({ ...searchParams, page: pg })}
                      aria-current={pg === searchParams.page ? 'page' : undefined}
                      className={`min-h-[40px] min-w-[40px] px-2.5 py-1.5 rounded-md border text-xs font-semibold tabular cursor-pointer ${
                        pg === searchParams.page
                          ? 'bg-teal-700 border-teal-700 text-white'
                          : 'bg-white border-slate-300 text-slate-800 hover:bg-slate-50'
                      }`}
                    >
                      {pg}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={searchParams.page >= totalPages || searchLoading}
                    onClick={() => runSearch({ ...searchParams, page: searchParams.page + 1 })}
                    className="min-h-[40px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 disabled:opacity-45 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <span>Next</span>
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </nav>
            )}
          </>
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
    const dailyRate = h.price_per_day > 0 ? h.price_per_day : h.price_per_hour * 8;
    const fullAddr = formatAddressLine(h);
    const directionsUrl = buildGoogleMapsDirectionsUrl(h.latitude, h.longitude, fullAddr);

    const isEmergencyBooking = Boolean(availState?.is_emergency);
    const emergencyEnabled = availState ? availState.emergency_enabled : true;
    const normalBookingPrice =
      availState && availState.normal_price > 0 ? availState.normal_price : estPrice;
    const emergencyChargeAmount = isEmergencyBooking ? availState?.emergency_charge || 0 : 0;
    const totalPayableAmount = isEmergencyBooking
      ? availState?.total_price ?? normalBookingPrice + emergencyChargeAmount
      : normalBookingPrice;

    const handleBookingSubmit = async (e: FormEvent) => {
      e.preventDefault();
      if (!user) {
        redirectToBookingLogin(h, calendarDate);
        return;
      }
      if (isEmergencyBooking && !emergencyEnabled) {
        pushToast('Emergency Booking is currently disabled by the administrator.', 'error');
        return;
      }
      if (isEmergencyBooking && !emergencyAcknowledged) {
        pushToast('Please acknowledge the Emergency Booking charge before confirming.', 'error');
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
          emergency_acknowledged: isEmergencyBooking ? emergencyAcknowledged : false,
        });
        pushToast(`Booking request submitted (${res.booking.booking_code})`, 'success');
        setBkTitle('');
        setBkNotes('');
        setEmergencyAcknowledged(false);
        setConfirmationBooking(res.booking);
        await loadHallDetail(h.id, calendarMonth);
        await runAvailabilityCheck(h.id, calendarDate, bkStart, bkEnd, true);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Booking submission failed.';
        setAvailState((prev) =>
          prev
            ? { ...prev, available: false, reason: msg }
            : {
                available: false,
                reason: msg,
                is_emergency: false,
                emergency_enabled: true,
                is_past: false,
                hours_until_start: 0,
                normal_price: estPrice,
                emergency_charge: 0,
                total_price: estPrice,
                ist_now: '',
              }
        );
        pushToast(msg, 'error');
      }
    };

    const handleDetailBookNowClick = () => {
      if (!user) {
        redirectToBookingLogin(h, calendarDate);
        return;
      }
      document.getElementById('booking-form-card')?.scrollIntoView({ behavior: 'smooth' });
      document.getElementById('bk-title')?.focus();
    };

    return (
      <>
        <div className="mb-6 pb-5 border-b border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <button
              type="button"
              onClick={() => navigate('halls')}
              className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Back to Halls
            </button>
            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <>
                  <button
                    type="button"
                    onClick={() => setPhotoManagerHall(h)}
                    className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>Manage Photos</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLocationModalHall(h)}
                    className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>Edit Location</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={handleDetailBookNowClick}
                className="min-h-[34px] px-4 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
              >
                Book Now
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
              {h.name}
            </h1>
            {h.hall_code && (
              <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold tabular">
                {h.hall_code}
              </span>
            )}
          </div>
          {(() => {
            const avg = hallReviews ? hallReviews.avg_rating : h.avg_rating ?? 0;
            const count = hallReviews ? hallReviews.review_count : h.review_count ?? 0;
            return (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                <a
                  href="#hall-ratings-section"
                  className="inline-flex items-center gap-1.5 text-slate-900 hover:text-teal-700 transition-colors"
                >
                  <StarDisplay rating={avg} size="sm" />
                  <span className="font-semibold tabular">
                    {count > 0 ? `${avg.toFixed(1)} / 5` : 'No ratings yet'}
                  </span>
                </a>
                {count > 0 && (
                  <span className="text-slate-500 text-xs tabular">
                    Based on {count} customer {count === 1 ? 'review' : 'reviews'}
                  </span>
                )}
              </div>
            );
          })()}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 mt-2">
            <span className="inline-flex items-center gap-1 text-slate-700 font-medium">
              <MapPin className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
              <span>{fullAddr}</span>
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular font-medium text-slate-700">
              Seating capacity {h.capacity} guests
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular font-medium text-slate-700">
              {formatMoney(dailyRate)} / day
            </span>
            <span aria-hidden="true">·</span>
            <span className="tabular">{formatMoney(h.price_per_hour)} / hour</span>
            <span aria-hidden="true">·</span>
            <StatusLabel status={h.status} />
          </div>
        </div>

        {/* Multi-photo Airbnb-style gallery hero */}
        <section aria-label="Hall photo gallery" className="mb-7">
          <HallGallery hallName={h.name} coverUrl={h.image_url} photos={hallPhotos} />
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-[1.25fr_0.95fr] gap-6 items-start">
          <div className="flex flex-col gap-6">
            {/* Description & Iconized Facilities */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-slate-900 mb-2">About This Venue</h2>
              <p className="text-sm text-slate-700 leading-relaxed mb-5">{h.description}</p>

              <div className="pt-4 border-t border-slate-200">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Available Facilities & Amenities
                </h3>
                {facilitiesList.length === 0 ? (
                  <p className="text-xs text-slate-500">Standard civic hall seating included.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {facilitiesList.map((fac) => {
                      const Icon = getFacilityDisplay(fac).icon;
                      return (
                        <div
                          key={fac}
                          className="flex items-center gap-2.5 px-3 py-2 rounded-md bg-slate-50 border border-slate-200/80 text-xs font-medium text-slate-800"
                        >
                          <Icon className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                          <span>{fac}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            {/* Full Structured Address & Interactive Leaflet / OSM Map */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">Location & Directions</h2>
                  <p className="text-xs text-slate-500 mt-0.5">{fullAddr}</p>
                </div>
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>Get Directions</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>

              <LeafletMap
                latitude={h.latitude}
                longitude={h.longitude}
                title={h.name}
                subtitle={fullAddr}
                zoom={15}
                heightClass="h-[290px]"
              />

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-slate-200 text-xs">
                <div>
                  <div className="text-slate-500">Street Address</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {h.full_address || h.location}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Village / Town</div>
                  <div className="font-semibold text-slate-900 mt-0.5">
                    {h.village_or_town || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">City</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{h.city || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">District</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{h.district || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">State</div>
                  <div className="font-semibold text-slate-900 mt-0.5">{h.state || '—'}</div>
                </div>
                <div>
                  <div className="text-slate-500">PIN Code</div>
                  <div className="tabular font-semibold text-slate-900 mt-0.5">
                    {h.pin_code || '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Coordinates</div>
                  <div className="tabular font-semibold text-slate-900 mt-0.5">
                    {h.latitude.toFixed(5)}, {h.longitude.toFixed(5)}
                  </div>
                </div>
              </div>
            </section>

            {/* Availability Calendar */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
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

            {/* Contact Information */}
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-lg font-semibold text-slate-900 mb-3">
                Venue Contact Information
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <div className="text-slate-500">Venue Coordinator</div>
                  <div className="font-semibold text-slate-900 mt-1">
                    {h.contact_name || 'Civic Hall Operations Desk'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Phone className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>Phone</span>
                  </div>
                  <div className="tabular font-semibold text-slate-900 mt-1">
                    {h.contact_phone || '+91 80 2222 0100'}
                  </div>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
                  <div className="text-slate-500 flex items-center gap-1">
                    <Mail className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>Email</span>
                  </div>
                  <div className="font-semibold text-slate-900 mt-1 break-all">
                    {h.contact_email || 'bookings@hallease.org'}
                  </div>
                </div>
              </div>
            </section>

            {/* Ratings & Reviews Section */}
            <section
              id="hall-ratings-section"
              className="bg-white border border-slate-200 rounded-xl p-6"
            >
              {(() => {
                const avg = hallReviews ? hallReviews.avg_rating : h.avg_rating ?? 0;
                const count = hallReviews ? hallReviews.review_count : h.review_count ?? 0;
                const dist = hallReviews?.distribution ?? { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
                const reviewsList = hallReviews?.reviews ?? [];
                const eligibleForHall =
                  user?.role === 'user'
                    ? eligibleBookings.find((eb) => eb.hall_id === h.id) || null
                    : null;

                return (
                  <>
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200">
                      <div>
                        <h2 className="text-lg font-semibold text-slate-900">
                          Ratings &amp; Reviews
                          {h.hall_code ? ` — ${h.hall_code}` : ''}
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Verified reviews submitted by customers after completing their events.
                        </p>
                      </div>
                      {eligibleForHall && (
                        <button
                          type="button"
                          onClick={() =>
                            setReviewModalTarget({
                              bookingId: eligibleForHall.booking_id,
                              bookingCode: eligibleForHall.booking_code,
                              hallName: h.name,
                              hallCode: h.hall_code,
                              eventTitle: eligibleForHall.event_title,
                              eventDate: eligibleForHall.booking_date,
                              existingReview: null,
                            })
                          }
                          className="min-h-[36px] px-3.5 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Star className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Write a Review</span>
                        </button>
                      )}
                    </div>

                    <div className="mt-5 grid grid-cols-1 sm:grid-cols-[190px_1fr] gap-5 items-center">
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center">
                        <div className="text-3xl font-bold text-slate-900 tabular">
                          {count > 0 ? avg.toFixed(1) : '—'}
                          <span className="text-base font-medium text-slate-400"> / 5</span>
                        </div>
                        <div className="mt-1.5 flex justify-center">
                          <StarDisplay rating={avg} size="md" />
                        </div>
                        <div className="mt-1.5 text-xs text-slate-600 tabular">
                          Based on {count} customer {count === 1 ? 'review' : 'reviews'}
                        </div>
                      </div>
                      <RatingDistributionBars distribution={dist} total={count} />
                    </div>

                    <div className="mt-6 pt-5 border-t border-slate-200 flex flex-col gap-4">
                      {reviewsList.length === 0 ? (
                        <p className="text-sm text-slate-500 text-center py-4">
                          No customer reviews yet for this hall. Completed bookings can leave the
                          first review.
                        </p>
                      ) : (
                        reviewsList.map((rev) => {
                          const isOwn = user?.role === 'user' && rev.user_id === user.id;
                          return (
                            <article
                              key={rev.id}
                              className="p-4 rounded-lg border border-slate-200 bg-white flex flex-col gap-2.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="text-sm font-semibold text-slate-900">
                                      {rev.user_name || 'Verified Customer'}
                                    </span>
                                    <span className="text-[11px] font-medium text-teal-800 bg-teal-50 px-2 py-0.5 rounded">
                                      Verified Booking
                                    </span>
                                  </div>
                                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                    <StarDisplay rating={rev.rating} size="xs" />
                                    <span className="font-semibold text-slate-800 tabular">
                                      {rev.rating} / 5
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>{formatReviewDate(rev.created_at)}</span>
                                  </div>
                                </div>

                                {isOwn && (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReviewModalTarget({
                                          bookingId: rev.booking_id,
                                          bookingCode: rev.booking_code,
                                          hallName: h.name,
                                          hallCode: h.hall_code,
                                          eventTitle: rev.event_title || 'Completed Event',
                                          eventDate: rev.booking_date || '',
                                          existingReview: rev,
                                        })
                                      }
                                      className="min-h-[30px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Pencil className="w-3 h-3" aria-hidden="true" />
                                      <span>Edit</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setConfirmTarget({
                                          title: 'Delete Review',
                                          message:
                                            'Are you sure you want to delete your review? This will update the hall rating average immediately.',
                                          confirmLabel: 'Delete Review',
                                          onConfirm: async () => {
                                            const res = await HallEaseAPI.deleteReview(rev.id);
                                            pushToast('Your review has been deleted.', 'success');
                                            await Promise.all([loadHallReviews(h.id), loadMyReviews()]);
                                            setHalls((prev) =>
                                              prev.map((x) =>
                                                x.id === h.id
                                                  ? {
                                                      ...x,
                                                      avg_rating: res.avg_rating,
                                                      review_count: res.review_count,
                                                    }
                                                  : x
                                              )
                                            );
                                          },
                                        })
                                      }
                                      className="min-h-[30px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-medium hover:bg-red-50 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" aria-hidden="true" />
                                      <span>Delete</span>
                                    </button>
                                  </div>
                                )}
                              </div>

                              {rev.comment && (
                                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                                  {rev.comment}
                                </p>
                              )}

                              {rev.owner_response && (
                                <div className="mt-1 p-3 rounded-lg bg-amber-50/70 border border-amber-200/80">
                                  <div className="flex items-center justify-between gap-2 mb-0.5">
                                    <span className="text-[11px] font-semibold text-amber-900">
                                      Response from Hall Management
                                    </span>
                                    {rev.owner_responded_at && (
                                      <span className="text-[11px] text-slate-500">
                                        {formatReviewDate(rev.owner_responded_at)}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                                    {rev.owner_response}
                                  </p>
                                </div>
                              )}
                            </article>
                          );
                        })
                      )}
                    </div>
                  </>
                );
              })()}
            </section>
          </div>

          {/* Sticky Booking Form */}
          <section
            id="booking-form-card"
            className="bg-white border border-slate-200 rounded-xl p-6 lg:sticky lg:top-22 shadow-xs"
          >
            <div className="flex items-start justify-between gap-3 pb-4 mb-4 border-b border-slate-200">
              <div>
                <div className="tabular text-xl font-bold text-slate-900">
                  {formatMoney(dailyRate)}
                  <span className="font-sans text-xs font-normal text-slate-500"> / day</span>
                </div>
                <div className="tabular text-xs text-slate-500 mt-0.5">
                  Hourly rate: {formatMoney(h.price_per_hour)} / hr
                </div>
              </div>
              <div className="text-right text-xs text-slate-600 tabular">
                Max {h.capacity} guests
              </div>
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

              {isEmergencyBooking && (
                <div
                  role="status"
                  className={`sm:col-span-2 rounded-lg border p-3.5 flex flex-col gap-2.5 transition-colors duration-300 ${
                    emergencyEnabled
                      ? 'bg-amber-50 border-amber-400 text-amber-950 hallease-emergency-banner-amber'
                      : 'bg-red-50 border-red-400 text-red-900 hallease-emergency-banner-red'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide">
                      <AlertTriangle
                        className={`w-4 h-4 shrink-0 ${
                          emergencyEnabled ? 'text-amber-700' : 'text-red-700'
                        }`}
                        aria-hidden="true"
                      />
                      <span>Emergency Booking</span>
                    </span>
                    {availState?.ist_now && (
                      <span className="tabular text-[11px] font-medium opacity-80">
                        IST Now: {availState.ist_now}
                      </span>
                    )}
                  </div>
                  <p className="text-xs leading-relaxed">
                    Your event is scheduled within the next 24 hours. This booking qualifies as an
                    Emergency Booking, and an additional emergency charge applies.
                  </p>

                  <div
                    className={`rounded-md border px-3 py-2.5 text-xs flex flex-col gap-1.5 ${
                      emergencyEnabled
                        ? 'bg-white/80 border-amber-300/90 text-amber-950'
                        : 'bg-white/80 border-red-300/90 text-red-900'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium opacity-90">
                        Hourly Rate ({formatMoney(h.price_per_hour)}/hr &times;{' '}
                        {estHours > 0 ? `${estHours.toFixed(1)} hrs` : '0.0 hrs'})
                      </span>
                      <span className="tabular font-semibold">
                        {formatMoney(normalBookingPrice)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium opacity-90">
                        Emergency Booking Surcharge (&le; 24 hrs IST)
                      </span>
                      <span className="tabular font-semibold">
                        +{formatMoney(emergencyChargeAmount)}
                      </span>
                    </div>
                    <div
                      className={`pt-1.5 mt-0.5 border-t flex items-center justify-between gap-2 ${
                        emergencyEnabled ? 'border-amber-200' : 'border-red-200'
                      }`}
                    >
                      <span className="font-semibold">Total Payable (Hourly + Surcharge)</span>
                      <strong className="tabular text-sm">
                        {formatMoney(totalPayableAmount)}
                      </strong>
                    </div>
                  </div>

                  {!emergencyEnabled && (
                    <p className="text-xs font-semibold text-red-700">
                      Emergency Booking is currently disabled by the administrator. Please choose an
                      event time more than 24 hours from now.
                    </p>
                  )}
                </div>
              )}

              <div className="sm:col-span-2 p-3.5 bg-slate-100 rounded-md flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3 text-xs text-slate-700">
                  <span>
                    Normal Hall Booking Price (
                    {estHours > 0 ? `${estHours.toFixed(1)} hrs` : 'Invalid time range'})
                  </span>
                  <span className="tabular font-semibold text-slate-900">
                    {formatMoney(normalBookingPrice)}
                  </span>
                </div>
                {isEmergencyBooking && (
                  <div className="flex items-center justify-between gap-3 text-xs text-amber-800">
                    <span>Emergency Booking Charge</span>
                    <span className="tabular font-semibold">
                      {formatMoney(emergencyChargeAmount)}
                    </span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 flex items-center justify-between gap-3">
                  <span className="text-xs font-semibold text-slate-900">Total Amount</span>
                  <strong className="tabular text-lg text-slate-900">
                    {formatMoney(totalPayableAmount)}
                  </strong>
                </div>
              </div>

              {isEmergencyBooking && emergencyEnabled && (
                <label
                  htmlFor="bk-emergency-ack"
                  className="sm:col-span-2 flex items-start gap-2.5 p-3 rounded-md border border-amber-300 bg-amber-50/70 text-xs text-slate-800 cursor-pointer"
                >
                  <input
                    id="bk-emergency-ack"
                    type="checkbox"
                    checked={emergencyAcknowledged}
                    onChange={(e) => setEmergencyAcknowledged(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-400 text-teal-700 cursor-pointer shrink-0"
                  />
                  <span>
                    I understand this is an <strong>Emergency Booking</strong> within 24 hours (IST)
                    and acknowledge the additional{' '}
                    <strong className="tabular">{formatMoney(emergencyChargeAmount)}</strong>{' '}
                    Emergency Booking Charge.
                  </span>
                </label>
              )}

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
                {user ? (
                  <button
                    type="submit"
                    disabled={
                      (isEmergencyBooking && (!emergencyEnabled || !emergencyAcknowledged)) ||
                      Boolean(availState?.is_past)
                    }
                    className="flex-[1.4] min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                  >
                    Book Now
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => redirectToBookingLogin(h, calendarDate)}
                    className="flex-[1.4] min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
                  >
                    Sign In to Book
                  </button>
                )}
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
                {myBookings.map((b) => {
                  const existingReview = myReviews.find((r) => r.booking_id === b.id) || null;
                  const canRate =
                    user.role === 'user' &&
                    !existingReview &&
                    eligibleBookings.some((eb) => eb.booking_id === b.id);
                  return (
                    <tr key={b.id} className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50">
                      <td className="py-2.5 px-3.5 tabular text-xs">{b.booking_code}</td>
                      <td className="py-2.5 px-3.5">
                        <strong className="font-semibold text-slate-900">{b.hall_name}</strong>
                        <div className="text-xs text-slate-500">{b.hall_location}</div>
                      </td>
                      <td className="py-2.5 px-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>{b.event_title}</span>
                          {b.is_emergency && <StatusLabel status="Emergency Booking" />}
                        </div>
                        {b.admin_remarks && (
                          <div className="text-xs text-slate-500">Note: {b.admin_remarks}</div>
                        )}
                        {existingReview && (
                          <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-600">
                            <StarDisplay rating={existingReview.rating} size="xs" />
                            <span className="tabular font-semibold text-slate-800">
                              {existingReview.rating}/5
                            </span>
                            {existingReview.status !== 'Visible' && (
                              <span className="text-[11px] text-amber-800">
                                ({existingReview.status})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 tabular text-xs">{b.booking_date}</td>
                      <td className="py-2.5 px-3.5 tabular text-xs">
                        {b.start_time}–{b.end_time}
                      </td>
                      <td className="py-2.5 px-3.5 tabular text-right">
                        <div className="font-semibold text-slate-900">{formatMoney(b.total_price)}</div>
                        {b.is_emergency && (
                          <div className="text-[11px] text-amber-800">
                            {formatMoney(b.base_price)} + {formatMoney(b.emergency_charge)} emergency
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5">
                        <StatusLabel status={b.status} />
                      </td>
                      <td className="py-2.5 px-3.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmationBooking(b)}
                            className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                          >
                            Record
                          </button>
                          {canRate && (
                            <button
                              type="button"
                              onClick={() =>
                                setReviewModalTarget({
                                  bookingId: b.id,
                                  bookingCode: b.booking_code,
                                  hallName: b.hall_name,
                                  hallCode: b.hall_code,
                                  eventTitle: b.event_title,
                                  eventDate: b.booking_date,
                                  existingReview: null,
                                })
                              }
                              className="min-h-[32px] px-2.5 py-1 rounded bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Star className="w-3 h-3" aria-hidden="true" />
                              <span>Rate &amp; Review</span>
                            </button>
                          )}
                          {existingReview && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setReviewModalTarget({
                                    bookingId: b.id,
                                    bookingCode: b.booking_code,
                                    hallName: b.hall_name,
                                    hallCode: b.hall_code,
                                    eventTitle: b.event_title,
                                    eventDate: b.booking_date,
                                    existingReview,
                                  })
                                }
                                className="min-h-[32px] px-2.5 py-1 rounded border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                              >
                                Edit Review
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmTarget({
                                    title: 'Delete Review',
                                    message: `Delete your review for ${b.hall_name} (${b.booking_code})?`,
                                    confirmLabel: 'Delete Review',
                                    onConfirm: async () => {
                                      const res = await HallEaseAPI.deleteReview(existingReview.id);
                                      pushToast('Your review has been deleted.', 'success');
                                      await loadMyReviews();
                                      setHalls((prev) =>
                                        prev.map((x) =>
                                          x.id === b.hall_id
                                            ? {
                                                ...x,
                                                avg_rating: res.avg_rating,
                                                review_count: res.review_count,
                                              }
                                            : x
                                        )
                                      );
                                    },
                                  })
                                }
                                className="min-h-[32px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 cursor-pointer"
                              >
                                Delete Review
                              </button>
                            </>
                          )}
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
                  );
                })}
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
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setHallFormTarget(null)}
              className="min-h-[38px] px-3.5 py-2 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 whitespace-nowrap cursor-pointer"
            >
              Add New Hall
            </button>
            <button
              type="button"
              onClick={() => {
                if (adminHalls[0]) setPhotoManagerHall(adminHalls[0]);
                else navigate('admin-halls');
              }}
              className="min-h-[38px] px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              Upload Hall Photos
            </button>
            <button
              type="button"
              onClick={() => {
                if (adminHalls[0]) setLocationModalHall(adminHalls[0]);
                else navigate('admin-halls');
              }}
              className="min-h-[38px] px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              Update Hall Location
            </button>
            <button
              type="button"
              onClick={() => navigate('admin-halls')}
              className="min-h-[38px] px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              Manage Halls
            </button>
            <button
              type="button"
              onClick={() => setShowMaintenanceModal(true)}
              className="min-h-[38px] px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              Manage Availability
            </button>
            <button
              type="button"
              onClick={() => navigate('admin-bookings')}
              className="min-h-[38px] px-3.5 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              View Booking Requests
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
            <div className="text-xs font-medium text-slate-500">Emergency Bookings</div>
            <div className="mt-2 tabular text-2xl font-semibold text-amber-800">
              {adminStats.emergency_bookings}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {formatMoney(adminStats.emergency_revenue)} approved emergency surcharges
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

        {/* Admin Emergency Booking Settings Configuration */}
        <section
          id="emergency-booking-settings"
          className="bg-white border border-slate-200 rounded-lg p-6 mb-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900">Emergency Booking Settings</h2>
                <StatusLabel status={adminEmergencyEnabled ? 'Active' : 'Inactive'} />
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Configure whether events starting within 24 hours (IST) are allowed and set the
                additional Emergency Booking Charge in Indian Rupees (₹).
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                setAdminBookingsFilter('');
                setAdminEmergencyFilter('only');
                setView('admin-bookings');
                const nextUrl = buildUrlForView('admin-bookings');
                if (window.location.pathname !== nextUrl) {
                  window.history.pushState(null, '', nextUrl);
                }
                await loadAdminBookings('', 'only');
              }}
              className="min-h-[36px] px-3.5 py-1.5 rounded-md border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100 whitespace-nowrap cursor-pointer"
            >
              View Emergency Bookings ({adminStats.emergency_bookings})
            </button>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const parsed = Number(adminEmergencyChargeInput);
              if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000) {
                pushToast('Enter a valid emergency charge between ₹0 and ₹10,00,000.', 'error');
                return;
              }
              setSavingEmergencySettings(true);
              try {
                const res = await HallEaseAPI.adminUpdateEmergencySettings({
                  is_enabled: adminEmergencyEnabled,
                  emergency_charge: parsed,
                });
                setEmergencySettings(res.settings);
                setAdminEmergencyEnabled(Boolean(res.settings.is_enabled));
                setAdminEmergencyChargeInput(String(res.settings.emergency_charge));
                pushToast(
                  `Emergency Booking settings saved (${
                    res.settings.is_enabled ? 'Enabled' : 'Disabled'
                  }, Charge: ${formatMoney(res.settings.emergency_charge)}).`,
                  'success'
                );
              } catch (err) {
                handleSessionError(err, 'Failed to save Emergency Booking settings.');
              } finally {
                setSavingEmergencySettings(false);
              }
            }}
            className="grid grid-cols-1 md:grid-cols-[1.2fr_1fr_auto] gap-4 items-end"
          >
            <label
              htmlFor="admin-emergency-toggle"
              className="flex items-center justify-between gap-3 p-3 rounded-md border border-slate-200 bg-slate-50 cursor-pointer min-h-[44px]"
            >
              <div>
                <div className="text-xs font-semibold text-slate-900">
                  Allow Emergency Bookings (&le; 24 hrs IST)
                </div>
                <div className="text-[11px] text-slate-500">
                  {adminEmergencyEnabled
                    ? 'Customers can book within 24 hours with emergency surcharge'
                    : 'Events starting within 24 hours are blocked'}
                </div>
              </div>
              <input
                id="admin-emergency-toggle"
                type="checkbox"
                checked={adminEmergencyEnabled}
                onChange={(e) => setAdminEmergencyEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-slate-400 text-teal-700 cursor-pointer shrink-0"
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="admin-emergency-charge"
                className="text-xs font-semibold text-slate-700"
              >
                Emergency Booking Charge (₹)
              </label>
              <input
                id="admin-emergency-charge"
                type="number"
                min={0}
                max={1000000}
                step="any"
                required
                value={adminEmergencyChargeInput}
                onChange={(e) => setAdminEmergencyChargeInput(e.target.value)}
                className="min-h-[44px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular bg-white"
              />
            </div>

            <button
              type="submit"
              disabled={savingEmergencySettings}
              className="min-h-[44px] px-5 py-2 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-55 whitespace-nowrap cursor-pointer"
            >
              {savingEmergencySettings ? 'Saving...' : 'Save Settings'}
            </button>
          </form>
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
                          <div className="flex flex-wrap items-center gap-1.5">
                            <strong className="font-semibold text-slate-900">{b.event_title}</strong>
                            {b.is_emergency && <StatusLabel status="Emergency Booking" />}
                          </div>
                          <div className="text-xs text-slate-500">
                            {b.user_name} · {b.attendees} guests ·{' '}
                            <span className="tabular font-medium text-slate-700">
                              {formatMoney(b.total_price)}
                            </span>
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

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
            {statuses.map((st) => (
              <button
                key={st || 'all'}
                type="button"
                onClick={() => {
                  setAdminBookingsFilter(st);
                  loadAdminBookings(st, adminEmergencyFilter);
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

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md">
            {(
              [
                { value: '', label: 'All Types' },
                { value: 'only', label: 'Emergency Bookings' },
                { value: 'normal', label: 'Normal Bookings' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value || 'all-types'}
                type="button"
                onClick={() => {
                  setAdminEmergencyFilter(opt.value);
                  loadAdminBookings(adminBookingsFilter, opt.value);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                  adminEmergencyFilter === opt.value
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {adminBookings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg px-6 py-12 text-center">
            <h3 className="text-lg font-semibold text-slate-900">No bookings in this view</h3>
            <p className="mt-1 text-sm text-slate-500">
              Switch status or emergency filters above to inspect other booking records.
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
                  <th className="py-2.5 px-3.5 text-right">Pricing Breakdown</th>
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <strong className="font-semibold text-slate-900">{b.event_title}</strong>
                        {b.is_emergency && <StatusLabel status="Emergency Booking" />}
                      </div>
                      <div className="text-xs text-slate-500">
                        {b.user_name} ({b.user_email})
                      </div>
                    </td>
                    <td className="py-2.5 px-3.5 tabular text-xs">{b.booking_date}</td>
                    <td className="py-2.5 px-3.5 tabular text-xs">
                      {b.start_time}–{b.end_time}
                    </td>
                    <td className="py-2.5 px-3.5 tabular text-right text-xs">
                      <div className="font-semibold text-slate-900">
                        Total: {formatMoney(b.total_price)}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Normal: {formatMoney(b.base_price > 0 ? b.base_price : b.total_price)}
                      </div>
                      <div
                        className={`text-[11px] ${
                          b.is_emergency || b.emergency_charge > 0
                            ? 'text-amber-800 font-medium'
                            : 'text-slate-400'
                        }`}
                      >
                        Emergency: {formatMoney(b.emergency_charge)}
                      </div>
                    </td>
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
              Add new civic venues, upload hall photo galleries, update map locations, or manage
              availability.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowMaintenanceModal(true)}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              Manage Availability
            </button>
            <button
              type="button"
              onClick={() => setHallFormTarget(null)}
              className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 whitespace-nowrap cursor-pointer"
            >
              Add New Hall
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-200 text-left text-xs font-semibold text-slate-500">
                <th className="py-2.5 px-3.5">Hall Name</th>
                <th className="py-2.5 px-3.5">Address & District</th>
                <th className="py-2.5 px-3.5 text-right">Capacity</th>
                <th className="py-2.5 px-3.5 text-right">Daily / Hr Rate</th>
                <th className="py-2.5 px-3.5">Status</th>
                <th className="py-2.5 px-3.5">Management Actions</th>
              </tr>
            </thead>
            <tbody>
              {adminHalls.map((h) => (
                <tr key={h.id} className="border-b border-slate-200 last:border-b-0 hover:bg-slate-50">
                  <td className="py-2.5 px-3.5">
                    <div className="flex items-center gap-3">
                      <img
                        src={h.image_url}
                        alt={h.name}
                        className="w-12 h-9 rounded object-cover border border-slate-200 shrink-0"
                      />
                      <div>
                        <strong className="font-semibold text-slate-900 block">{h.name}</strong>
                        <span className="tabular text-[11px] text-slate-500">
                          {h.photo_count || 1} {(h.photo_count || 1) === 1 ? 'photo' : 'photos'}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3.5 max-w-[240px]">
                    <div className="text-xs font-medium text-slate-800 truncate">{h.location}</div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {[h.city, h.district, h.state, h.pin_code].filter(Boolean).join(', ') ||
                        'Update location'}
                    </div>
                  </td>
                  <td className="py-2.5 px-3.5 tabular text-right">{h.capacity}</td>
                  <td className="py-2.5 px-3.5 tabular text-right">
                    <div>
                      {formatMoney(h.price_per_day > 0 ? h.price_per_day : h.price_per_hour * 8)}/d
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {formatMoney(h.price_per_hour)}/hr
                    </div>
                  </td>
                  <td className="py-2.5 px-3.5">
                    <StatusLabel status={h.status} />
                  </td>
                  <td className="py-2.5 px-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPhotoManagerHall(h)}
                        className="min-h-[32px] px-2.5 py-1 rounded border border-teal-700/30 bg-teal-50 text-teal-800 text-xs font-semibold hover:bg-teal-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Photos</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setLocationModalHall(h)}
                        className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                        <span>Location</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setHallFormTarget(h)}
                        className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                      >
                        Edit Details
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('hall-detail', { hallId: h.id })}
                        className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        <Calendar className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
                        <span>Availability</span>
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
                              await Promise.all([
                                loadAllCatalogHalls(),
                                loadFilterOptions(),
                                runSearch(searchParams),
                              ]);
                            },
                          })
                        }
                        className="min-h-[32px] px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 whitespace-nowrap cursor-pointer"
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
      {!authChecked ? (
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 px-4">
          <Loader2 className="w-7 h-7 animate-spin text-teal-700" aria-hidden="true" />
          <p className="text-sm font-medium text-slate-600">Verifying HallEase session...</p>
        </div>
      ) : owner && view === 'owner-dashboard' ? (
        <OwnerPortalView
          owner={owner}
          initialTab={ownerTab}
          onTabChange={(nextTab) => {
            setOwnerTab(nextTab);
            const ownerUrl = buildUrlForView('owner-dashboard', { ownerTab: nextTab });
            if (window.location.pathname + window.location.search !== ownerUrl) {
              window.history.pushState(null, '', ownerUrl);
            }
          }}
          onLogout={handleLogout}
          onOwnerUpdated={(updated) => setOwner(updated)}
          pushToast={pushToast}
        />
      ) : !user ? (
        <AuthPageView
          mode={isUnauthView(view) ? view : 'auth-home'}
          adminExists={adminExists}
          onSwitchMode={(nextMode) => navigate(nextMode)}
          onSuccess={handleAuthSuccess}
          onOwnerSuccess={handleOwnerSuccess}
        />
      ) : (
        <AppShell
          currentView={view}
          onNavigate={(nextView) =>
            navigate(nextView, { preservePath: nextView === 'halls' ? '/halls' : undefined })
          }
          user={user}
          adminExists={adminExists}
          breadcrumb={VIEW_BREADCRUMBS[view]}
          topbarActionLabel={topbarActionLabel}
          onTopbarAction={handleTopbarAction}
          onOpenAuth={(mode = 'login') => navigate(mode)}
          onOpenAdminSetup={() => setAuthModalTab('setup-admin')}
          onLogout={handleLogout}
          isMobileMenuOpen={isMobileMenuOpen}
          onToggleMobileMenu={setIsMobileMenuOpen}
        >
          {view === 'halls' && renderHallsView()}
          {view === 'hall-detail' && renderHallDetailView()}
          {view === 'my-bookings' && renderMyBookingsView()}
          {view === 'profile' && (
            <ProfileView
              user={user}
              onUserUpdated={(updated) => setUser(updated)}
              onNavigate={(nextView) => navigate(nextView)}
              onLogout={handleLogout}
              pushToast={pushToast}
            />
          )}
          {view === 'admin-dashboard' && renderAdminDashboardView()}
          {view === 'admin-bookings' && renderAdminBookingsView()}
          {view === 'admin-halls' && renderAdminHallsView()}
          {view === 'admin-owners' && <AdminOwnersView pushToast={pushToast} />}
          {view === 'admin-reviews' &&
            (isAdmin ? <AdminReviewsView pushToast={pushToast} /> : renderAdminGuard())}
          {view === 'admin-maintenance' && renderAdminMaintenanceView()}
          {view === 'admin-users' && renderAdminUsersView()}
        </AppShell>
      )}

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
          onSuccess={handleAuthSuccess}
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
          onSaved={async () => {
            setHallFormTarget(undefined);
            pushToast(hallFormTarget ? 'Hall updated.' : 'Hall added to catalog.', 'success');
            if (view === 'admin-dashboard') await loadAdminDashboard();
            else await loadAllCatalogHalls();
            await Promise.all([loadFilterOptions(), runSearch(searchParams)]);
          }}
        />
      )}

      {photoManagerHall && (
        <HallPhotoManagerModal
          hall={photoManagerHall}
          onClose={() => setPhotoManagerHall(null)}
          onUpdated={(updatedHall) => {
            setHalls((prev) => prev.map((x) => (x.id === updatedHall.id ? updatedHall : x)));
            setAdminHalls((prev) => prev.map((x) => (x.id === updatedHall.id ? updatedHall : x)));
            if (view === 'hall-detail' && selectedHallId === updatedHall.id) {
              loadHallDetail(updatedHall.id, calendarMonth);
            }
          }}
        />
      )}

      {locationModalHall && (
        <HallLocationModal
          hall={locationModalHall}
          onClose={() => setLocationModalHall(null)}
          onSaved={async (updatedHall) => {
            setLocationModalHall(null);
            pushToast('Hall location & map marker updated.', 'success');
            setHalls((prev) => prev.map((x) => (x.id === updatedHall.id ? updatedHall : x)));
            setAdminHalls((prev) => prev.map((x) => (x.id === updatedHall.id ? updatedHall : x)));
            await loadFilterOptions();
            if (view === 'hall-detail' && selectedHallId === updatedHall.id) {
              loadHallDetail(updatedHall.id, calendarMonth);
            }
          }}
        />
      )}

      {showMaintenanceModal && (
        <MaintenanceModal
          halls={adminHalls.length > 0 ? adminHalls : halls}
          todayDate={getTodayDate()}
          onClose={() => setShowMaintenanceModal(false)}
          onSaved={async () => {
            setShowMaintenanceModal(false);
            pushToast('Maintenance window scheduled.', 'success');
            if (view === 'admin-dashboard') await loadAdminDashboard();
            else await loadAdminMaintenance();
            await runSearch(searchParams);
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

      {reviewModalTarget && (
        <ReviewModal
          bookingId={reviewModalTarget.bookingId}
          bookingCode={reviewModalTarget.bookingCode}
          hallName={reviewModalTarget.hallName}
          hallCode={reviewModalTarget.hallCode}
          eventTitle={reviewModalTarget.eventTitle}
          eventDate={reviewModalTarget.eventDate}
          existingReview={reviewModalTarget.existingReview}
          onClose={() => setReviewModalTarget(null)}
          onSaved={async (savedReview, avgRating, reviewCount, isEdit) => {
            setReviewModalTarget(null);
            pushToast(
              isEdit
                ? 'Your review has been updated successfully.'
                : 'Thank you! Your review has been submitted.',
              'success'
            );
            setHalls((prev) =>
              prev.map((x) =>
                x.id === savedReview.hall_id
                  ? { ...x, avg_rating: avgRating, review_count: reviewCount }
                  : x
              )
            );
            await Promise.all([
              loadMyReviews(),
              view === 'hall-detail' && selectedHallId === savedReview.hall_id
                ? loadHallReviews(savedReview.hall_id)
                : Promise.resolve(),
            ]);
          }}
        />
      )}
    </>
  );
}
