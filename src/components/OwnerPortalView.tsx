import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  Clock,
  ImagePlus,
  KeyRound,
  LayoutGrid,
  LogOut,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Star,
  User as UserIcon,
  Wrench,
  XCircle,
} from 'lucide-react';
import { HallEaseAPI } from '../api';
import type {
  Booking,
  Hall,
  HallOwner,
  HallPhoto,
  HallReviewsResponse,
  HallStatus,
  Maintenance,
  MaintenanceStatus,
  OwnerDashboardStats,
  OwnerPortalTab,
  PaymentStatus,
} from '../types';
import { HallLocationModal } from './HallLocationModal';
import { HallPhotoManagerModal } from './HallPhotoManagerModal';
import { formatReviewDate, RatingDistributionBars, StarDisplay } from './StarRating';
import { StatusLabel } from './StatusLabel';

interface OwnerPortalViewProps {
  owner: HallOwner;
  initialTab: OwnerPortalTab;
  onTabChange: (tab: OwnerPortalTab) => void;
  onLogout: () => void;
  onOwnerUpdated: (owner: HallOwner) => void;
  pushToast: (message: string, tone?: 'default' | 'success' | 'error') => void;
}

function formatINR(amount: number): string {
  return `₹${Number(amount || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function paymentBadgeClass(status?: PaymentStatus): string {
  switch (status) {
    case 'Paid':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Refunded':
      return 'bg-slate-100 text-slate-700 border-slate-200';
    case 'Unpaid':
      return 'bg-red-50 text-red-700 border-red-200';
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

export function OwnerPortalView({
  owner,
  initialTab,
  onTabChange,
  onLogout,
  onOwnerUpdated,
  pushToast,
}: OwnerPortalViewProps) {
  const [tab, setTab] = useState<OwnerPortalTab>(initialTab);
  const [hall, setHall] = useState<Hall | null>(null);
  const [photos, setPhotos] = useState<HallPhoto[]>([]);
  const [stats, setStats] = useState<OwnerDashboardStats | null>(null);
  const [loadingDash, setLoadingDash] = useState(true);

  /* Bookings state */
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(false);
  const [period, setPeriod] = useState<'all' | 'daily' | 'weekly' | 'monthly'>('all');
  const [refDate, setRefDate] = useState<string>(todayIso());
  const [specificDate, setSpecificDate] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [searchQ, setSearchQ] = useState<string>('');
  const [decisionBusyId, setDecisionBusyId] = useState<number | null>(null);
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [remarksInput, setRemarksInput] = useState('');

  /* Hall edit form state */
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editFullAddress, setEditFullAddress] = useState('');
  const [editVillage, setEditVillage] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editState, setEditState] = useState('');
  const [editPin, setEditPin] = useState('');
  const [editCapacity, setEditCapacity] = useState(100);
  const [editHourPrice, setEditHourPrice] = useState(1000);
  const [editDayPrice, setEditDayPrice] = useState(8000);
  const [editFacilities, setEditFacilities] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editContactName, setEditContactName] = useState('');
  const [editContactPhone, setEditContactPhone] = useState('');
  const [editContactEmail, setEditContactEmail] = useState('');
  const [editStatus, setEditStatus] = useState<HallStatus>('Available');
  const [savingHall, setSavingHall] = useState(false);
  const [hallSaveMsg, setHallSaveMsg] = useState('');
  const [hallSaveErr, setHallSaveErr] = useState('');

  /* Modals */
  const [showPhotoModal, setShowPhotoModal] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);

  /* Maintenance state */
  const [maintenance, setMaintenance] = useState<Maintenance[]>([]);
  const [loadingMaint, setLoadingMaint] = useState(false);
  const [maintTitle, setMaintTitle] = useState('');
  const [maintStart, setMaintStart] = useState(todayIso());
  const [maintEnd, setMaintEnd] = useState(todayIso());
  const [maintDesc, setMaintDesc] = useState('');
  const [creatingMaint, setCreatingMaint] = useState(false);

  /* Reviews state (strictly scoped to owner's hall) */
  const [ownerReviewsData, setOwnerReviewsData] = useState<HallReviewsResponse | null>(null);
  const [loadingReviews, setLoadingReviews] = useState(false);
  const [respondingId, setRespondingId] = useState<number | null>(null);
  const [responseDraft, setResponseDraft] = useState('');
  const [savingResponse, setSavingResponse] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const syncHallForm = useCallback((h: Hall) => {
    setEditName(h.name || '');
    setEditLocation(h.location || '');
    setEditFullAddress(h.full_address || '');
    setEditVillage(h.village_or_town || '');
    setEditCity(h.city || '');
    setEditDistrict(h.district || '');
    setEditState(h.state || '');
    setEditPin(h.pin_code || '');
    setEditCapacity(h.capacity || 100);
    setEditHourPrice(h.price_per_hour || 0);
    setEditDayPrice(h.price_per_day || 0);
    setEditFacilities(h.facilities || '');
    setEditDescription(h.description || '');
    setEditContactName(h.contact_name || '');
    setEditContactPhone(h.contact_phone || '');
    setEditContactEmail(h.contact_email || '');
    setEditStatus(h.status || 'Available');
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoadingDash(true);
    try {
      const res = await HallEaseAPI.ownerDashboard();
      setHall(res.hall);
      setPhotos(res.photos || []);
      setStats(res.stats);
      onOwnerUpdated(res.owner);
      syncHallForm(res.hall);
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to load Hall Owner dashboard.',
        'error'
      );
    } finally {
      setLoadingDash(false);
    }
  }, [onOwnerUpdated, pushToast, syncHallForm]);

  const loadBookings = useCallback(async () => {
    setLoadingBookings(true);
    try {
      const res = await HallEaseAPI.ownerBookings({
        period: specificDate ? 'all' : period,
        ref_date: specificDate ? undefined : refDate,
        date: specificDate || undefined,
        status: statusFilter || undefined,
        q: searchQ.trim() || undefined,
      });
      setBookings(res.bookings || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load hall bookings.', 'error');
    } finally {
      setLoadingBookings(false);
    }
  }, [period, refDate, specificDate, statusFilter, searchQ, pushToast]);

  const loadMaintenance = useCallback(async () => {
    setLoadingMaint(true);
    try {
      const res = await HallEaseAPI.ownerListMaintenance();
      setMaintenance(res.maintenance || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load maintenance log.', 'error');
    } finally {
      setLoadingMaint(false);
    }
  }, [pushToast]);

  const loadOwnerReviews = useCallback(async () => {
    setLoadingReviews(true);
    try {
      const res = await HallEaseAPI.ownerReviews();
      setOwnerReviewsData(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load hall reviews.', 'error');
    } finally {
      setLoadingReviews(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (tab === 'overview' || tab === 'bookings') {
      loadBookings();
    } else if (tab === 'availability') {
      loadMaintenance();
    } else if (tab === 'reviews') {
      loadOwnerReviews();
    }
  }, [tab, loadBookings, loadMaintenance, loadOwnerReviews]);

  const handleSelectTab = (next: OwnerPortalTab) => {
    setTab(next);
    onTabChange(next);
  };

  const handleSaveHall = async (e: FormEvent) => {
    e.preventDefault();
    if (!hall) return;
    setHallSaveErr('');
    setHallSaveMsg('');
    setSavingHall(true);
    try {
      const res = await HallEaseAPI.ownerUpdateHall({
        name: editName.trim(),
        location: editLocation.trim(),
        full_address: editFullAddress.trim(),
        village_or_town: editVillage.trim(),
        city: editCity.trim(),
        district: editDistrict.trim(),
        state: editState.trim(),
        pin_code: editPin.trim(),
        capacity: Number(editCapacity),
        price_per_hour: Number(editHourPrice),
        price_per_day: Number(editDayPrice),
        facilities: editFacilities.trim(),
        description: editDescription.trim(),
        contact_name: editContactName.trim(),
        contact_phone: editContactPhone.trim(),
        contact_email: editContactEmail.trim(),
        status: editStatus,
        latitude: hall.latitude,
        longitude: hall.longitude,
        image_url: hall.image_url,
      });
      setHall(res.hall);
      syncHallForm(res.hall);
      setHallSaveMsg('Hall details saved to SQLite and updated on the customer site.');
      pushToast('Hall details updated successfully.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update hall details.';
      setHallSaveErr(msg);
      pushToast(msg, 'error');
    } finally {
      setSavingHall(false);
    }
  };

  const handleDecideBooking = async (bookingId: number, status: 'Approved' | 'Rejected') => {
    setDecisionBusyId(bookingId);
    try {
      const res = await HallEaseAPI.ownerDecideBooking(bookingId, {
        status,
        admin_remarks: remarksInput.trim(),
      });
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? res.booking : b)));
      if (selectedBooking?.id === bookingId) {
        setSelectedBooking(res.booking);
      }
      setRemarksInput('');
      pushToast(`Booking marked as ${status}.`, 'success');
      loadDashboard();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not update booking status.', 'error');
    } finally {
      setDecisionBusyId(null);
    }
  };

  const handlePaymentStatusChange = async (bookingId: number, nextStatus: PaymentStatus) => {
    setDecisionBusyId(bookingId);
    try {
      const res = await HallEaseAPI.ownerUpdatePaymentStatus(bookingId, nextStatus);
      setBookings((prev) => prev.map((b) => (b.id === bookingId ? res.booking : b)));
      if (selectedBooking?.id === bookingId) {
        setSelectedBooking(res.booking);
      }
      pushToast(`Payment status updated to ${nextStatus}.`, 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not update payment status.', 'error');
    } finally {
      setDecisionBusyId(null);
    }
  };

  const handleCreateMaintenance = async (e: FormEvent) => {
    e.preventDefault();
    setCreatingMaint(true);
    try {
      await HallEaseAPI.ownerCreateMaintenance({
        title: maintTitle.trim(),
        start_date: maintStart,
        end_date: maintEnd,
        description: maintDesc.trim(),
      });
      setMaintTitle('');
      setMaintDesc('');
      pushToast('Maintenance window added for your hall.', 'success');
      loadMaintenance();
      loadDashboard();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to schedule maintenance.', 'error');
    } finally {
      setCreatingMaint(false);
    }
  };

  const handleUpdateMaintStatus = async (id: number, status: MaintenanceStatus) => {
    try {
      await HallEaseAPI.ownerUpdateMaintenanceStatus(id, status);
      pushToast(`Maintenance status updated to ${status}.`, 'success');
      loadMaintenance();
      loadDashboard();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  };

  const handleSaveOwnerResponse = async (reviewId: number) => {
    const trimmed = responseDraft.trim();
    if (!trimmed) {
      pushToast('Please enter a response before saving.', 'error');
      return;
    }
    setSavingResponse(true);
    try {
      const res = await HallEaseAPI.ownerRespondReview(reviewId, trimmed);
      setOwnerReviewsData((prev) =>
        prev
          ? {
              ...prev,
              reviews: prev.reviews.map((r) => (r.id === reviewId ? res.review : r)),
            }
          : prev
      );
      setRespondingId(null);
      setResponseDraft('');
      pushToast('Official hall response saved.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save response.', 'error');
    } finally {
      setSavingResponse(false);
    }
  };

  const hallCode = hall?.hall_code || owner.hall_code;
  const hallName = hall?.name || owner.hall_name;
  const hallLocation = hall?.location || owner.hall_location;

  const navItems: Array<{ id: OwnerPortalTab; label: string; icon: typeof LayoutGrid }> = [
    { id: 'overview', label: 'Overview', icon: LayoutGrid },
    { id: 'bookings', label: 'Hall Bookings', icon: CalendarCheck },
    { id: 'reviews', label: 'Ratings & Reviews', icon: Star },
    { id: 'hall', label: 'Manage My Hall', icon: Building2 },
    { id: 'availability', label: 'Availability & Maintenance', icon: Wrench },
  ];

  const renderBookingsTable = (items: Booking[], compact = false) => {
    if (loadingBookings) {
      return (
        <div className="p-8 text-center text-sm text-slate-500">
          Loading bookings for {hallCode}...
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <div className="p-8 text-center text-sm text-slate-500">
          No bookings found for <strong className="font-semibold">{hallCode}</strong> matching the
          selected filters.
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
              <th className="py-3 px-4 whitespace-nowrap">Booking / Hall ID</th>
              <th className="py-3 px-4 whitespace-nowrap">Customer</th>
              <th className="py-3 px-4 whitespace-nowrap">Event Date &amp; Booked On</th>
              <th className="py-3 px-4">Event Details</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Guests</th>
              <th className="py-3 px-4 whitespace-nowrap text-right">Amount</th>
              <th className="py-3 px-4 whitespace-nowrap">Payment</th>
              <th className="py-3 px-4 whitespace-nowrap">Status</th>
              {!compact && <th className="py-3 px-4 whitespace-nowrap text-right">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {items.map((b) => (
              <tr key={b.id} className="hover:bg-slate-50/70 align-top">
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="font-semibold text-slate-900 tabular">{b.booking_code}</div>
                  <div className="text-[11px] font-semibold text-amber-800 mt-0.5 tabular">
                    {b.hall_code || hallCode}
                  </div>
                </td>
                <td className="py-3.5 px-4">
                  <div className="font-semibold text-slate-900">{b.user_name}</div>
                  <div className="text-[11px] text-slate-600 inline-flex items-center gap-1 mt-0.5 tabular">
                    <Phone className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    <span>{b.user_phone || 'Not provided'}</span>
                  </div>
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <div className="font-semibold text-slate-900 tabular">
                    Event: {b.booking_date}
                  </div>
                  <div className="text-[11px] text-slate-600 tabular mt-0.5">
                    {b.start_time} – {b.end_time}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular mt-0.5">
                    Booked: {b.created_at ? b.created_at.slice(0, 10) : '—'}
                  </div>
                </td>
                <td className="py-3.5 px-4 min-w-[200px]">
                  <div className="font-semibold text-slate-900">{b.event_title}</div>
                  <div className="text-[11px] text-teal-800 font-medium mt-0.5">
                    {b.event_type}
                    {b.is_emergency && (
                      <span className="ml-2 text-red-700 font-semibold">· Emergency</span>
                    )}
                  </div>
                  {b.notes && (
                    <div className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">{b.notes}</div>
                  )}
                </td>
                <td className="py-3.5 px-4 text-right tabular font-medium text-slate-900">
                  {b.attendees}
                </td>
                <td className="py-3.5 px-4 text-right whitespace-nowrap">
                  <div className="tabular font-semibold text-slate-900">
                    {formatINR(b.total_price)}
                  </div>
                  {b.is_emergency && (
                    <div className="text-[10px] text-slate-500 tabular mt-0.5">
                      Base {formatINR(b.base_price)} + {formatINR(b.emergency_charge)}
                    </div>
                  )}
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <select
                    aria-label={`Payment status for ${b.booking_code}`}
                    disabled={decisionBusyId === b.id}
                    value={b.payment_status || 'Pending'}
                    onChange={(e) =>
                      handlePaymentStatusChange(b.id, e.target.value as PaymentStatus)
                    }
                    className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${paymentBadgeClass(
                      b.payment_status
                    )}`}
                  >
                    <option value="Pending">Pending</option>
                    <option value="Paid">Paid</option>
                    <option value="Unpaid">Unpaid</option>
                    <option value="Refunded">Refunded</option>
                  </select>
                </td>
                <td className="py-3.5 px-4 whitespace-nowrap">
                  <StatusLabel status={b.status} />
                </td>
                {!compact && (
                  <td className="py-3.5 px-4 whitespace-nowrap text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBooking(b);
                          setRemarksInput(b.admin_remarks || '');
                        }}
                        className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                      >
                        Details
                      </button>
                      {b.status === 'Pending' && (
                        <>
                          <button
                            type="button"
                            disabled={decisionBusyId === b.id}
                            onClick={() => handleDecideBooking(b.id, 'Approved')}
                            className="px-2.5 py-1 rounded bg-teal-700 text-white text-[11px] font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            disabled={decisionBusyId === b.id}
                            onClick={() => handleDecideBooking(b.id, 'Rejected')}
                            className="px-2.5 py-1 rounded border border-red-200 bg-white text-red-700 text-[11px] font-semibold hover:bg-red-50 disabled:opacity-55 cursor-pointer"
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Hall Owner Identity Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-7 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-amber-700 text-white flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 border border-amber-600/25 text-amber-900 text-xs font-bold tabular">
                  {hallCode}
                </span>
                <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 truncate">
                  {hallName}
                </h1>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <UserIcon className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>
                    Owner: <strong className="text-slate-900">{owner.owner_name}</strong>
                  </span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                  <span>{hallLocation}</span>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="min-h-[38px] px-3.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-[1360px] mx-auto px-4 sm:px-7 border-t border-slate-100 overflow-x-auto">
          <nav aria-label="Hall Owner Portal Sections" className="flex items-center gap-1 py-2">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-700 text-white'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-7 py-6">
        {loadingDash && !hall ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
            Loading your assigned hall dashboard...
          </div>
        ) : tab === 'overview' ? (
          <div className="flex flex-col gap-6">
            {/* KPI Row */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Total Hall Bookings</div>
                <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular">
                  {stats?.total_bookings ?? 0}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 tabular">
                  {stats?.emergency_bookings ?? 0} emergency bookings
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Pending Requests</div>
                <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular">
                  {stats?.pending_bookings ?? 0}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 tabular">
                  {formatINR(stats?.pending_revenue ?? 0)} pending
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Approved Bookings</div>
                <div className="mt-1.5 text-2xl font-bold text-teal-700 tabular">
                  {stats?.approved_bookings ?? 0}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 tabular">
                  {formatINR(stats?.confirmed_revenue ?? 0)} confirmed
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Customer Rating</div>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  {(hall?.review_count ?? 0) > 0 ? (
                    <>
                      <StarDisplay rating={hall?.avg_rating ?? 0} size="sm" showValue />
                      <span className="text-[11px] text-slate-500 tabular">
                        ({hall?.review_count})
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-medium text-slate-500">No reviews yet</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectTab('reviews')}
                  className="mt-1.5 text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
                >
                  Open Ratings &amp; Reviews
                </button>
              </div>
            </div>

            {/* Assigned Hall Card */}
            {hall && (
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-[280px_1fr]">
                <div className="bg-slate-100 min-h-[190px]">
                  <img
                    src={hall.image_url}
                    alt={hall.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-6 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-lg font-bold text-slate-900">
                        {hall.name} ({hallCode})
                      </h2>
                      <span className="text-xs text-slate-500 tabular">
                        {photos.length} photo(s) in gallery
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      {[hall.full_address, hall.village_or_town, hall.city, hall.state, hall.pin_code]
                        .filter(Boolean)
                        .join(', ') || hall.location}
                    </p>
                    <p className="text-xs text-slate-600 mt-2 leading-relaxed max-w-[75ch]">
                      {hall.description}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectTab('bookings')}
                      className="min-h-[38px] px-4 py-2 rounded-md bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 cursor-pointer"
                    >
                      View All Hall Bookings
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectTab('hall')}
                      className="min-h-[38px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Edit Hall Details
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPhotoModal(true)}
                      className="min-h-[38px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Manage Photos</span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {/* Recent Bookings Preview */}
            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Recent Bookings for {hallCode}
                  </h2>
                  <p className="text-xs text-slate-500">
                    Strictly isolated to your assigned hall.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleSelectTab('bookings')}
                  className="text-xs font-semibold text-amber-800 hover:underline cursor-pointer"
                >
                  Open full bookings ledger
                </button>
              </div>
              {renderBookingsTable(bookings.slice(0, 6), true)}
            </section>
          </div>
        ) : tab === 'bookings' ? (
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-5 border-b border-slate-200 flex flex-col gap-4">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {hallName} ({hallCode}) — Bookings
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Showing only reservations belonging to your assigned hall. Filter by date,
                    period, status, or search by Booking ID / customer name.
                  </p>
                </div>
                <div className="text-xs font-semibold text-slate-600 tabular">
                  {bookings.length} booking(s) shown
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                {/* Search */}
                <div className="md:col-span-4 flex flex-col gap-1">
                  <label htmlFor="owner-search-q" className="text-[11px] font-semibold text-slate-600">
                    Search Booking ID or Customer Name
                  </label>
                  <div className="relative">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      id="owner-search-q"
                      type="text"
                      value={searchQ}
                      onChange={(e) => setSearchQ(e.target.value)}
                      placeholder="e.g., HE-202611 or Elena"
                      className="w-full min-h-[38px] pl-9 pr-3 py-1.5 border border-slate-300 rounded-md text-xs"
                    />
                  </div>
                </div>

                {/* Period filter */}
                <div className="md:col-span-3 flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-slate-600">Period Filter</span>
                  <div className="inline-flex rounded-md border border-slate-300 overflow-hidden bg-slate-50">
                    {(['all', 'daily', 'weekly', 'monthly'] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setSpecificDate('');
                          setPeriod(p);
                        }}
                        className={`flex-1 min-h-[36px] px-2 text-[11px] font-semibold capitalize cursor-pointer ${
                          !specificDate && period === p
                            ? 'bg-amber-700 text-white'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Specific / Reference Date */}
                <div className="md:col-span-3 flex flex-col gap-1">
                  <label htmlFor="owner-date-filter" className="text-[11px] font-semibold text-slate-600">
                    {period !== 'all' && !specificDate
                      ? 'Reference Date (for Daily/Weekly/Monthly)'
                      : 'Specific Event Date'}
                  </label>
                  <input
                    id="owner-date-filter"
                    type="date"
                    value={specificDate || (period === 'all' ? '' : refDate)}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (period === 'all') {
                        setSpecificDate(val);
                      } else {
                        setRefDate(val || todayIso());
                      }
                    }}
                    className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-xs tabular"
                  />
                </div>

                {/* Status filter */}
                <div className="md:col-span-2 flex flex-col gap-1">
                  <label htmlFor="owner-status-filter" className="text-[11px] font-semibold text-slate-600">
                    Booking Status
                  </label>
                  <select
                    id="owner-status-filter"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className="min-h-[38px] px-2.5 py-1.5 border border-slate-300 rounded-md text-xs bg-white"
                  >
                    <option value="">All Statuses</option>
                    <option value="Pending">Pending</option>
                    <option value="Approved">Approved</option>
                    <option value="Rejected">Rejected</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              {(specificDate || period !== 'all' || statusFilter || searchQ) && (
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Active filters applied for <strong>{hallCode}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setSpecificDate('');
                      setPeriod('all');
                      setStatusFilter('');
                      setSearchQ('');
                    }}
                    className="font-semibold text-amber-800 hover:underline cursor-pointer"
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>

            {renderBookingsTable(bookings, false)}
          </section>
        ) : tab === 'hall' ? (
          <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_0.9fr] gap-6 items-start">
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="mb-5 pb-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Manage Hall Details — {hallCode}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Updates are saved directly in SQLite and reflected on the customer booking site.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowLocationModal(true)}
                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <MapPin className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  <span>Edit Map Pin</span>
                </button>
              </div>

              <form onSubmit={handleSaveHall} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor="ow-hall-name" className="text-xs font-semibold text-slate-700">
                    Hall Name
                  </label>
                  <input
                    id="ow-hall-name"
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor="ow-hall-desc" className="text-xs font-semibold text-slate-700">
                    Hall Description
                  </label>
                  <textarea
                    id="ow-hall-desc"
                    rows={3}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    className="px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-loc" className="text-xs font-semibold text-slate-700">
                    Area / Location Summary
                  </label>
                  <input
                    id="ow-hall-loc"
                    type="text"
                    required
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-status" className="text-xs font-semibold text-slate-700">
                    Availability Status
                  </label>
                  <select
                    id="ow-hall-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as HallStatus)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
                  >
                    <option value="Available">Available</option>
                    <option value="Maintenance">Maintenance</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>

                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor="ow-hall-addr" className="text-xs font-semibold text-slate-700">
                    Full Street Address
                  </label>
                  <input
                    id="ow-hall-addr"
                    type="text"
                    value={editFullAddress}
                    onChange={(e) => setEditFullAddress(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-village" className="text-xs font-semibold text-slate-700">
                    Village / Town
                  </label>
                  <input
                    id="ow-hall-village"
                    type="text"
                    value={editVillage}
                    onChange={(e) => setEditVillage(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-city" className="text-xs font-semibold text-slate-700">
                    City
                  </label>
                  <input
                    id="ow-hall-city"
                    type="text"
                    value={editCity}
                    onChange={(e) => setEditCity(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-district" className="text-xs font-semibold text-slate-700">
                    District
                  </label>
                  <input
                    id="ow-hall-district"
                    type="text"
                    value={editDistrict}
                    onChange={(e) => setEditDistrict(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-state" className="text-xs font-semibold text-slate-700">
                    State
                  </label>
                  <input
                    id="ow-hall-state"
                    type="text"
                    value={editState}
                    onChange={(e) => setEditState(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-pin" className="text-xs font-semibold text-slate-700">
                    PIN Code
                  </label>
                  <input
                    id="ow-hall-pin"
                    type="text"
                    value={editPin}
                    onChange={(e) => setEditPin(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-cap" className="text-xs font-semibold text-slate-700">
                    Seating Capacity
                  </label>
                  <input
                    id="ow-hall-cap"
                    type="number"
                    min={1}
                    max={50000}
                    required
                    value={editCapacity}
                    onChange={(e) => setEditCapacity(Number(e.target.value))}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-hr" className="text-xs font-semibold text-slate-700">
                    Hourly Price (₹)
                  </label>
                  <input
                    id="ow-hall-hr"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={editHourPrice}
                    onChange={(e) => setEditHourPrice(Number(e.target.value))}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-day" className="text-xs font-semibold text-slate-700">
                    Full-Day Price (₹)
                  </label>
                  <input
                    id="ow-hall-day"
                    type="number"
                    min={0}
                    step="0.01"
                    required
                    value={editDayPrice}
                    onChange={(e) => setEditDayPrice(Number(e.target.value))}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor="ow-hall-fac" className="text-xs font-semibold text-slate-700">
                    Facilities &amp; Amenities (comma-separated)
                  </label>
                  <input
                    id="ow-hall-fac"
                    type="text"
                    value={editFacilities}
                    onChange={(e) => setEditFacilities(e.target.value)}
                    placeholder="Air Conditioning, Stage, Parking, Generator, Wi-Fi"
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-cname" className="text-xs font-semibold text-slate-700">
                    Contact Name
                  </label>
                  <input
                    id="ow-hall-cname"
                    type="text"
                    value={editContactName}
                    onChange={(e) => setEditContactName(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-hall-cphone" className="text-xs font-semibold text-slate-700">
                    Contact Phone
                  </label>
                  <input
                    id="ow-hall-cphone"
                    type="tel"
                    value={editContactPhone}
                    onChange={(e) => setEditContactPhone(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
                  />
                </div>

                <div className="sm:col-span-2 flex flex-col gap-1">
                  <label htmlFor="ow-hall-cemail" className="text-xs font-semibold text-slate-700">
                    Contact Email
                  </label>
                  <input
                    id="ow-hall-cemail"
                    type="email"
                    value={editContactEmail}
                    onChange={(e) => setEditContactEmail(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>

                {hallSaveErr && (
                  <div className="sm:col-span-2 px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                    {hallSaveErr}
                  </div>
                )}
                {hallSaveMsg && (
                  <div className="sm:col-span-2 px-3 py-2 rounded-md bg-teal-50 text-teal-800 text-xs font-medium">
                    {hallSaveMsg}
                  </div>
                )}

                <div className="sm:col-span-2 pt-2">
                  <button
                    type="submit"
                    disabled={savingHall}
                    className="min-h-[42px] px-5 py-2 rounded-md bg-amber-700 text-white text-sm font-semibold hover:bg-amber-800 disabled:opacity-55 cursor-pointer"
                  >
                    {savingHall ? 'Saving Changes...' : 'Save Hall Information'}
                  </button>
                </div>
              </form>
            </section>

            {/* Hall Photo Gallery Card */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200">
                <div>
                  <h2 className="text-base font-bold text-slate-900">Hall Photos ({photos.length})</h2>
                  <p className="text-xs text-slate-500">Upload, replace, set cover, or delete photos.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPhotoModal(true)}
                  className="min-h-[36px] px-3 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Manage</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                {photos.slice(0, 6).map((p) => (
                  <div
                    key={p.id}
                    className={`rounded-lg overflow-hidden border ${
                      p.is_cover ? 'border-amber-700 ring-1 ring-amber-700/20' : 'border-slate-200'
                    }`}
                  >
                    <img
                      src={p.file_path}
                      alt={p.caption || hallName}
                      className="w-full aspect-[4/3] object-cover bg-slate-100"
                    />
                  </div>
                ))}
              </div>
              {photos.length === 0 && (
                <p className="text-xs text-slate-500">No photos uploaded yet for {hallCode}.</p>
              )}
            </section>
          </div>
        ) : tab === 'reviews' ? (
          <div className="flex flex-col gap-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-200">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    {hallName} ({hallCode}) — Ratings &amp; Reviews
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Verified feedback from customers who completed events at your assigned hall only.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadOwnerReviews}
                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                >
                  Refresh Reviews
                </button>
              </div>

              <div className="mt-5 grid grid-cols-1 md:grid-cols-[240px_1fr] gap-6 items-center">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-center">
                  <div className="text-3xl font-bold text-slate-900 tabular">
                    {ownerReviewsData && ownerReviewsData.review_count > 0
                      ? ownerReviewsData.avg_rating.toFixed(1)
                      : '—'}
                    <span className="text-base font-medium text-slate-400"> / 5</span>
                  </div>
                  <div className="mt-2 flex justify-center">
                    <StarDisplay rating={ownerReviewsData?.avg_rating ?? 0} size="md" />
                  </div>
                  <div className="mt-2 text-xs text-slate-600 tabular">
                    Based on {ownerReviewsData?.review_count ?? 0}{' '}
                    {(ownerReviewsData?.review_count ?? 0) === 1 ? 'review' : 'reviews'}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-slate-700 mb-2.5">
                    Rating Distribution
                  </div>
                  <RatingDistributionBars
                    distribution={
                      ownerReviewsData?.distribution ?? { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
                    }
                    total={ownerReviewsData?.review_count ?? 0}
                  />
                </div>
              </div>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h3 className="text-base font-bold text-slate-900">
                  Recent Customer Reviews ({ownerReviewsData?.reviews.length ?? 0})
                </h3>
              </div>

              {loadingReviews ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  Loading reviews for {hallCode}...
                </div>
              ) : !ownerReviewsData || ownerReviewsData.reviews.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No verified customer reviews have been submitted for <strong>{hallCode}</strong> yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {ownerReviewsData.reviews.map((rev) => {
                    const isEditing = respondingId === rev.id;
                    return (
                      <article key={rev.id} className="p-6 flex flex-col gap-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-sm text-slate-900">
                                {rev.user_name || 'Verified Customer'}
                              </span>
                              <span className="text-[11px] font-medium text-teal-800 bg-teal-50 px-2 py-0.5 rounded">
                                Verified Booking · {rev.booking_code}
                              </span>
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                              <StarDisplay rating={rev.rating} size="sm" />
                              <span className="font-semibold text-slate-800 tabular">
                                {rev.rating} / 5
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>{formatReviewDate(rev.created_at)}</span>
                              {rev.booking_date && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Event: {rev.booking_date}</span>
                                </>
                              )}
                            </div>
                          </div>

                          {!isEditing && (
                            <button
                              type="button"
                              onClick={() => {
                                setRespondingId(rev.id);
                                setResponseDraft(rev.owner_response || '');
                              }}
                              className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                              <span>{rev.owner_response ? 'Edit Response' : 'Post Response'}</span>
                            </button>
                          )}
                        </div>

                        {rev.comment ? (
                          <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                            {rev.comment}
                          </p>
                        ) : (
                          <p className="text-xs italic text-slate-400">
                            Customer provided a star rating without a written comment.
                          </p>
                        )}

                        {isEditing ? (
                          <div className="mt-1 p-4 rounded-lg bg-amber-50/50 border border-amber-200 flex flex-col gap-2.5">
                            <label
                              htmlFor={`ow-resp-${rev.id}`}
                              className="text-xs font-semibold text-amber-900"
                            >
                              Official Response from {hallName} ({hallCode})
                            </label>
                            <textarea
                              id={`ow-resp-${rev.id}`}
                              rows={3}
                              maxLength={1000}
                              value={responseDraft}
                              onChange={(e) => setResponseDraft(e.target.value)}
                              placeholder="Thank the customer or address their feedback professionally..."
                              className="w-full px-3 py-2 border border-amber-300 rounded-md text-xs bg-white text-slate-900 focus:outline-none focus:border-amber-600"
                            />
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] text-slate-500 tabular">
                                {responseDraft.length} / 1000
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={savingResponse}
                                  onClick={() => {
                                    setRespondingId(null);
                                    setResponseDraft('');
                                  }}
                                  className="min-h-[34px] px-3 py-1 rounded border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  disabled={savingResponse || !responseDraft.trim()}
                                  onClick={() => handleSaveOwnerResponse(rev.id)}
                                  className="min-h-[34px] px-4 py-1 rounded bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 disabled:opacity-50 cursor-pointer"
                                >
                                  {savingResponse ? 'Saving...' : 'Save Response'}
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : rev.owner_response ? (
                          <div className="mt-1 p-3.5 rounded-lg bg-amber-50/70 border border-amber-200/80">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-xs font-semibold text-amber-900">
                                Official Response from Hall Management
                              </span>
                              {rev.owner_responded_at && (
                                <span className="text-[11px] text-slate-500">
                                  {formatReviewDate(rev.owner_responded_at)}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                              {rev.owner_response}
                            </p>
                          </div>
                        ) : null}
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : (
          /* Availability & Maintenance Tab */
          <div className="grid grid-cols-1 lg:grid-cols-[0.9fr_1.4fr] gap-6 items-start">
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-base font-bold text-slate-900 mb-1">
                Schedule Maintenance Window
              </h2>
              <p className="text-xs text-slate-500 mb-4 pb-3 border-b border-slate-200">
                Block dates for repairs or cleaning at <strong>{hallName}</strong> ({hallCode}).
              </p>
              <form onSubmit={handleCreateMaintenance} className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-m-title" className="text-xs font-semibold text-slate-700">
                    Maintenance Title
                  </label>
                  <input
                    id="ow-m-title"
                    type="text"
                    required
                    minLength={3}
                    value={maintTitle}
                    onChange={(e) => setMaintTitle(e.target.value)}
                    placeholder="Stage lighting inspection"
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1">
                    <label htmlFor="ow-m-start" className="text-xs font-semibold text-slate-700">
                      Start Date
                    </label>
                    <input
                      id="ow-m-start"
                      type="date"
                      required
                      value={maintStart}
                      onChange={(e) => setMaintStart(e.target.value)}
                      className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-xs tabular"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label htmlFor="ow-m-end" className="text-xs font-semibold text-slate-700">
                      End Date
                    </label>
                    <input
                      id="ow-m-end"
                      type="date"
                      required
                      value={maintEnd}
                      onChange={(e) => setMaintEnd(e.target.value)}
                      className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-xs tabular"
                    />
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="ow-m-desc" className="text-xs font-semibold text-slate-700">
                    Notes / Description
                  </label>
                  <textarea
                    id="ow-m-desc"
                    rows={3}
                    value={maintDesc}
                    onChange={(e) => setMaintDesc(e.target.value)}
                    placeholder="Describe maintenance work"
                    className="px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingMaint}
                  className="min-h-[40px] px-4 py-2 rounded-md bg-amber-700 text-white text-xs font-semibold hover:bg-amber-800 disabled:opacity-55 cursor-pointer"
                >
                  {creatingMaint ? 'Scheduling...' : 'Block Dates for Maintenance'}
                </button>
              </form>
            </section>

            <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200">
                <h2 className="text-base font-bold text-slate-900">
                  Maintenance Log — {hallCode}
                </h2>
              </div>
              {loadingMaint ? (
                <div className="p-8 text-center text-sm text-slate-500">Loading schedule...</div>
              ) : maintenance.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No maintenance windows scheduled for {hallCode}.
                </div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {maintenance.map((m) => (
                    <div key={m.id} className="p-5 flex flex-wrap items-start justify-between gap-4">
                      <div>
                        <div className="font-semibold text-sm text-slate-900">{m.title}</div>
                        <div className="text-xs text-slate-600 inline-flex items-center gap-1.5 mt-1 tabular">
                          <Calendar className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          <span>
                            {m.start_date} to {m.end_date}
                          </span>
                        </div>
                        {m.description && (
                          <p className="text-xs text-slate-500 mt-1.5 max-w-[60ch]">{m.description}</p>
                        )}
                      </div>
                      <select
                        aria-label={`Maintenance status for ${m.title}`}
                        value={m.status}
                        onChange={(e) =>
                          handleUpdateMaintStatus(m.id, e.target.value as MaintenanceStatus)
                        }
                        className="px-2.5 py-1.5 border border-slate-300 rounded-md text-xs font-semibold bg-white"
                      >
                        <option value="Scheduled">Scheduled</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Completed">Completed</option>
                        <option value="Cancelled">Cancelled</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Booking Details Modal */}
      {selectedBooking && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedBooking(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[560px] p-6 shadow-xl flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {selectedBooking.booking_code} — {selectedBooking.hall_code || hallCode}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">{selectedBooking.event_title}</p>
              </div>
              <StatusLabel status={selectedBooking.status} />
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-slate-500">Customer</div>
                <div className="font-semibold text-slate-900">{selectedBooking.user_name}</div>
              </div>
              <div>
                <div className="text-slate-500">Contact Phone</div>
                <div className="font-semibold text-slate-900 tabular">
                  {selectedBooking.user_phone || 'Not provided'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Event Date &amp; Time</div>
                <div className="font-semibold text-slate-900 tabular">
                  {selectedBooking.booking_date} · {selectedBooking.start_time}–
                  {selectedBooking.end_time}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Booked On</div>
                <div className="font-semibold text-slate-900 tabular">
                  {selectedBooking.created_at || '—'}
                </div>
              </div>
              <div>
                <div className="text-slate-500">Event Type / Guests</div>
                <div className="font-semibold text-slate-900">
                  {selectedBooking.event_type} · {selectedBooking.attendees} guests
                </div>
              </div>
              <div>
                <div className="text-slate-500">Total Payable</div>
                <div className="font-semibold text-slate-900 tabular">
                  {formatINR(selectedBooking.total_price)}
                </div>
              </div>
            </div>
            {selectedBooking.notes && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                <strong className="text-slate-900 block mb-0.5">Event Notes</strong>
                {selectedBooking.notes}
              </div>
            )}
            <div className="flex flex-col gap-1">
              <label htmlFor="owner-remarks" className="text-xs font-semibold text-slate-700">
                Decision Remarks (Optional)
              </label>
              <input
                id="owner-remarks"
                type="text"
                value={remarksInput}
                onChange={(e) => setRemarksInput(e.target.value)}
                placeholder="e.g., Stage access confirmed from 16:00"
                className="min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setSelectedBooking(null)}
                className="min-h-[38px] px-4 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
              >
                Close
              </button>
              {selectedBooking.status === 'Pending' && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={decisionBusyId === selectedBooking.id}
                    onClick={() => handleDecideBooking(selectedBooking.id, 'Rejected')}
                    className="min-h-[38px] px-4 py-1.5 rounded-md border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    disabled={decisionBusyId === selectedBooking.id}
                    onClick={() => handleDecideBooking(selectedBooking.id, 'Approved')}
                    className="min-h-[38px] px-4 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Approve</span>
                  </button>
                </div>
              )}
              {selectedBooking.status !== 'Pending' && (
                <span className="text-xs text-slate-500 inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Already {selectedBooking.status}</span>
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Owner-Scoped Photo Manager Modal */}
      {showPhotoModal && hall && (
        <HallPhotoManagerModal
          hall={hall}
          mode="owner"
          onClose={() => setShowPhotoModal(false)}
          onUpdated={(updated) => {
            setHall(updated);
            loadDashboard();
          }}
        />
      )}

      {/* Owner-Scoped Map/Location Modal */}
      {showLocationModal && hall && (
        <HallLocationModal
          hall={hall}
          mode="owner"
          onClose={() => setShowLocationModal(false)}
          onSaved={(updated) => {
            setHall(updated);
            syncHallForm(updated);
            setShowLocationModal(false);
            pushToast('Hall location updated.', 'success');
          }}
        />
      )}
    </div>
  );
}
