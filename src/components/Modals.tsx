import { useState, type FormEvent, type ReactNode } from 'react';
import { HallEaseAPI, setAuthToken } from '../api';
import type { Booking, Hall, HallStatus, User } from '../types';
import { LeafletMap } from './LeafletMap';
import { StatusLabel } from './StatusLabel';

export const PRESET_HALL_IMAGES = [
  { label: 'Grand Civic Auditorium', url: '/src/assets/images/hall_grand_civic_1795424377085.jpg' },
  { label: 'Cedar Courtyard Pavilion', url: '/src/assets/images/hall_garden_pavilion_1795424381429.jpg' },
  { label: 'Heritage Limestone Rotunda', url: '/src/assets/images/hall_heritage_rotunda_1795424380352.jpg' },
  { label: 'Commons Lecture & Workshop Hall', url: '/src/assets/images/hall_studio_commons_1795424381368.jpg' },
  { label: 'Lakeside Terrace Banquet Hall', url: '/src/assets/images/hall_lakeside_banquet_1795424381231.jpg' },
];

export function formatMoney(val: number): string {
  const num = Number(val || 0);
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface ModalFrameProps {
  title: string;
  onClose: () => void;
  maxWidthClass?: string;
  children: ReactNode;
}

export function ModalFrame({
  title,
  onClose,
  maxWidthClass = 'max-w-[560px]',
  children,
}: ModalFrameProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-5"
    >
      <div
        className={`bg-white border border-slate-200 rounded-xl w-full ${maxWidthClass} max-h-[92vh] flex flex-col overflow-hidden`}
      >
        <div className="no-print px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <h2 id="modal-heading" className="text-lg font-semibold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-8 h-8 rounded-md border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-900 text-lg leading-none cursor-pointer"
          >
            &times;
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

interface AuthModalProps {
  initialTab: 'login' | 'register' | 'setup-admin';
  adminExists: boolean;
  onClose: () => void;
  onSuccess: (user: User, isSetupAdmin?: boolean) => void;
}

export function AuthModal({ initialTab, adminExists, onClose, onSuccess }: AuthModalProps) {
  const [tab, setTab] = useState<'login' | 'register' | 'setup-admin'>(initialTab);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regOrg, setRegOrg] = useState('');
  const [regPass, setRegPass] = useState('');

  const [admName, setAdmName] = useState('');
  const [admEmail, setAdmEmail] = useState('');
  const [admPhone, setAdmPhone] = useState('');
  const [admPass, setAdmPass] = useState('');

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await HallEaseAPI.login({ email: loginEmail, password: loginPass });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await HallEaseAPI.register({
        full_name: regName,
        email: regEmail,
        phone: regPhone,
        organization: regOrg,
        password: regPass,
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await HallEaseAPI.setupAdmin({
        full_name: admName,
        email: admEmail,
        phone: admPhone,
        password: admPass,
      });
      setAuthToken(res.token);
      onSuccess(res.user, true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Account Access" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md self-start">
          <button
            type="button"
            onClick={() => {
              setTab('login');
              setError('');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
              tab === 'login' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('register');
              setError('');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
              tab === 'register' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Register Member
          </button>
          {!adminExists && (
            <button
              type="button"
              onClick={() => {
                setTab('setup-admin');
                setError('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                tab === 'setup-admin'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Claim Admin
            </button>
          )}
        </div>

        {tab === 'login' && (
          <form onSubmit={handleLogin} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="login-email">
                Email Address
              </label>
              <input
                id="login-email"
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="you@organization.org"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="login-password">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="Enter your password"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            {error && (
              <div className="sm:col-span-2 px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                {error}
              </div>
            )}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
              >
                {busy ? 'Signing in...' : 'Sign In'}
              </button>
            </div>
          </form>
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="reg-name">
                Full Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                minLength={2}
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Alex Rivera"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="reg-email">
                Email Address
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="alex@community.org"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="reg-phone">
                Phone Number
              </label>
              <input
                id="reg-phone"
                type="tel"
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="+1-555-0123"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="reg-org">
                Organization / Group (Optional)
              </label>
              <input
                id="reg-org"
                type="text"
                value={regOrg}
                onChange={(e) => setRegOrg(e.target.value)}
                placeholder="Neighborhood Arts Council"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="reg-pass">
                Password (min 6 characters)
              </label>
              <input
                id="reg-pass"
                type="password"
                required
                minLength={6}
                value={regPass}
                onChange={(e) => setRegPass(e.target.value)}
                placeholder="Create a password"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            {error && (
              <div className="sm:col-span-2 px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                {error}
              </div>
            )}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
              >
                {busy ? 'Creating Account...' : 'Create Member Account'}
              </button>
            </div>
          </form>
        )}

        {tab === 'setup-admin' && (
          <form onSubmit={handleSetupAdmin} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <p className="sm:col-span-2 text-xs text-slate-600">
              Initialize the primary Facility Administrator account for this HallEase workspace. This
              one-time setup locks automatically once claimed.
            </p>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="adm-name">
                Administrator Name
              </label>
              <input
                id="adm-name"
                type="text"
                required
                minLength={2}
                value={admName}
                onChange={(e) => setAdmName(e.target.value)}
                placeholder="Facilities Director"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="adm-email">
                Admin Email
              </label>
              <input
                id="adm-email"
                type="email"
                required
                value={admEmail}
                onChange={(e) => setAdmEmail(e.target.value)}
                placeholder="admin@civicportal.org"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="adm-phone">
                Direct Phone
              </label>
              <input
                id="adm-phone"
                type="tel"
                value={admPhone}
                onChange={(e) => setAdmPhone(e.target.value)}
                placeholder="+1-555-0100"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="adm-pass">
                Admin Password (min 8 characters)
              </label>
              <input
                id="adm-pass"
                type="password"
                required
                minLength={8}
                value={admPass}
                onChange={(e) => setAdmPass(e.target.value)}
                placeholder="Choose a strong password"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            {error && (
              <div className="sm:col-span-2 px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                {error}
              </div>
            )}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
              >
                {busy ? 'Initializing...' : 'Initialize Admin Account'}
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalFrame>
  );
}

export function ConfirmationModal({ booking, onClose }: { booking: Booking; onClose: () => void }) {
  return (
    <ModalFrame title="Booking Confirmation Record" onClose={onClose}>
      <div className="border border-slate-300 rounded-lg p-5 bg-white flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-slate-200">
          <div>
            <div className="text-xs text-slate-500">HallEase Official Reservation Record</div>
            <h3 className="text-lg font-semibold text-slate-900 mt-0.5">{booking.event_title}</h3>
            <div className="tabular text-xs text-slate-500 mt-1">
              Ref: {booking.booking_code}
              {booking.confirmation_code ? ` · Confirmation: ${booking.confirmation_code}` : ''}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 justify-end">
            {booking.is_emergency && <StatusLabel status="Emergency Booking" />}
            <StatusLabel status={booking.status} />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div>
            <div className="text-xs text-slate-500">Community Hall</div>
            <div className="font-semibold text-slate-900">{booking.hall_name}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Location</div>
            <div className="font-semibold text-slate-900">{booking.hall_location}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Event Date</div>
            <div className="font-semibold text-slate-900 tabular">{booking.booking_date}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Time Window</div>
            <div className="font-semibold text-slate-900 tabular">
              {booking.start_time} – {booking.end_time}
            </div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Organizer</div>
            <div className="font-semibold text-slate-900">{booking.user_name}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Expected Guests</div>
            <div className="font-semibold text-slate-900 tabular">{booking.attendees} guests</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Event Category</div>
            <div className="font-semibold text-slate-900">{booking.event_type}</div>
          </div>
          <div>
            <div className="text-xs text-slate-500">Booking Type</div>
            <div className="font-semibold text-slate-900">
              {booking.is_emergency ? 'Emergency Booking (within 24h IST)' : 'Standard Booking'}
            </div>
          </div>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2 text-slate-700">
            <span>Normal Hall Booking Price</span>
            <span className="tabular font-semibold text-slate-900">
              {formatMoney(booking.base_price > 0 ? booking.base_price : booking.total_price)}
            </span>
          </div>
          {(booking.is_emergency || booking.emergency_charge > 0) && (
            <div className="flex items-center justify-between gap-2 text-amber-800">
              <span>Emergency Booking Charge</span>
              <span className="tabular font-semibold">
                {formatMoney(booking.emergency_charge)}
              </span>
            </div>
          )}
          <div className="pt-1.5 mt-0.5 border-t border-slate-200 flex items-center justify-between gap-2 text-sm">
            <span className="font-semibold text-slate-900">Total Amount</span>
            <strong className="tabular text-base text-slate-900">
              {formatMoney(booking.total_price)}
            </strong>
          </div>
        </div>

        {booking.notes && (
          <div className="text-xs text-slate-700 pt-2.5 border-t border-slate-200">
            <strong>Organizer Notes:</strong> {booking.notes}
          </div>
        )}
        {booking.admin_remarks && (
          <div className="text-xs text-slate-700 pt-2.5 border-t border-slate-200">
            <strong>Administrator Remarks:</strong> {booking.admin_remarks}
          </div>
        )}

        <div className="no-print flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[38px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
          >
            Print Record
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 py-2 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}

interface HallFormModalProps {
  existingHall: Hall | null;
  onClose: () => void;
  onSaved: (savedHall?: Hall) => void;
}

export function HallFormModal({ existingHall, onClose, onSaved }: HallFormModalProps) {
  const isEdit = Boolean(existingHall);
  const [name, setName] = useState(existingHall?.name || '');
  const [location, setLocation] = useState(existingHall?.location || '');
  const [fullAddress, setFullAddress] = useState(existingHall?.full_address || '');
  const [villageOrTown, setVillageOrTown] = useState(existingHall?.village_or_town || '');
  const [city, setCity] = useState(existingHall?.city || '');
  const [district, setDistrict] = useState(existingHall?.district || '');
  const [stateName, setStateName] = useState(existingHall?.state || '');
  const [pinCode, setPinCode] = useState(existingHall?.pin_code || '');
  const [status, setStatus] = useState<HallStatus>(existingHall?.status || 'Available');
  const [capacity, setCapacity] = useState(existingHall?.capacity || 120);
  const [price, setPrice] = useState(existingHall?.price_per_hour || 1000);
  const [pricePerDay, setPricePerDay] = useState(existingHall?.price_per_day || 8000);
  const [latitude, setLatitude] = useState(existingHall?.latitude || 12.9716);
  const [longitude, setLongitude] = useState(existingHall?.longitude || 77.5946);
  const [imageUrl, setImageUrl] = useState(existingHall?.image_url || PRESET_HALL_IMAGES[0].url);
  const [facilities, setFacilities] = useState(existingHall?.facilities || '');
  const [description, setDescription] = useState(existingHall?.description || '');
  const [contactName, setContactName] = useState(existingHall?.contact_name || '');
  const [contactPhone, setContactPhone] = useState(existingHall?.contact_phone || '');
  const [contactEmail, setContactEmail] = useState(existingHall?.contact_email || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload = {
        name: name.trim(),
        location: location.trim(),
        full_address: fullAddress.trim(),
        village_or_town: villageOrTown.trim(),
        city: city.trim(),
        district: district.trim(),
        state: stateName.trim(),
        pin_code: pinCode.trim(),
        status,
        capacity: Number(capacity),
        price_per_hour: Number(price),
        price_per_day: Number(pricePerDay),
        latitude: Number(latitude),
        longitude: Number(longitude),
        image_url: imageUrl,
        facilities: facilities.trim(),
        description: description.trim(),
        contact_name: contactName.trim(),
        contact_phone: contactPhone.trim(),
        contact_email: contactEmail.trim(),
      };
      const res =
        isEdit && existingHall
          ? await HallEaseAPI.updateHall(existingHall.id, payload)
          : await HallEaseAPI.createHall(payload);
      onSaved(res.hall);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save hall.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={isEdit ? 'Edit Community Hall' : 'Add Community Hall'}
      onClose={onClose}
      maxWidthClass="max-w-[780px]"
    >
      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-name">
            Hall Name
          </label>
          <input
            id="hl-name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Westside Community Forum"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-loc">
            Area / Precinct Summary
          </label>
          <input
            id="hl-loc"
            type="text"
            required
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Downtown Civic Plaza"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-status">
            Operational Status
          </label>
          <select
            id="hl-status"
            value={status}
            onChange={(e) => setStatus(e.target.value as HallStatus)}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
          >
            <option value="Available">Available</option>
            <option value="Maintenance">Maintenance</option>
            <option value="Inactive">Inactive</option>
          </select>
        </div>

        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-full-addr">
            Full Street Address
          </label>
          <input
            id="hl-full-addr"
            type="text"
            value={fullAddress}
            onChange={(e) => setFullAddress(e.target.value)}
            placeholder="14 Kasturba Road, Cubbon Park Precinct"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-town">
            Village or Town
          </label>
          <input
            id="hl-town"
            type="text"
            value={villageOrTown}
            onChange={(e) => setVillageOrTown(e.target.value)}
            placeholder="Shivajinagar"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-city">
            City
          </label>
          <input
            id="hl-city"
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="Bengaluru"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-district">
            District
          </label>
          <input
            id="hl-district"
            type="text"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
            placeholder="Bengaluru Urban"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-state">
            State
          </label>
          <input
            id="hl-state"
            type="text"
            value={stateName}
            onChange={(e) => setStateName(e.target.value)}
            placeholder="Karnataka"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-pin">
            PIN Code
          </label>
          <input
            id="hl-pin"
            type="text"
            value={pinCode}
            onChange={(e) => setPinCode(e.target.value)}
            placeholder="560001"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-cap">
            Guest Capacity
          </label>
          <input
            id="hl-cap"
            type="number"
            min={1}
            required
            value={capacity}
            onChange={(e) => setCapacity(Number(e.target.value))}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-price-day">
            Price per Day (₹)
          </label>
          <input
            id="hl-price-day"
            type="number"
            min={0}
            step={50}
            required
            value={pricePerDay}
            onChange={(e) => setPricePerDay(Number(e.target.value))}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-price">
            Price per Hour (₹)
          </label>
          <input
            id="hl-price"
            type="number"
            min={0}
            step={10}
            required
            value={price}
            onChange={(e) => setPrice(Number(e.target.value))}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-img">
            Default Cover Preset
          </label>
          <select
            id="hl-img"
            value={PRESET_HALL_IMAGES.some((p) => p.url === imageUrl) ? imageUrl : ''}
            onChange={(e) => {
              if (e.target.value) setImageUrl(e.target.value);
            }}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
          >
            {!PRESET_HALL_IMAGES.some((p) => p.url === imageUrl) && (
              <option value="">Uploaded Photo ({imageUrl.split('/').pop()})</option>
            )}
            {PRESET_HALL_IMAGES.map((p) => (
              <option key={p.url} value={p.url}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-lat">
            Latitude
          </label>
          <input
            id="hl-lat"
            type="number"
            min={-90}
            max={90}
            step="any"
            required
            value={latitude}
            onChange={(e) => setLatitude(Number(e.target.value))}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-lng">
            Longitude
          </label>
          <input
            id="hl-lng"
            type="number"
            min={-180}
            max={180}
            step="any"
            required
            value={longitude}
            onChange={(e) => setLongitude(Number(e.target.value))}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
          />
        </div>

        <div className="sm:col-span-2">
          <div className="text-xs font-semibold text-slate-700 mb-1.5">
            Interactive Map Location Picker (OpenStreetMap)
          </div>
          <LeafletMap
            latitude={latitude}
            longitude={longitude}
            editable
            zoom={14}
            heightClass="h-[210px]"
            onCoordinateChange={(lat, lng) => {
              setLatitude(lat);
              setLongitude(lng);
            }}
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-cname">
            Venue Coordinator Name
          </label>
          <input
            id="hl-cname"
            type="text"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Ananya Deshmukh"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-cphone">
            Contact Phone
          </label>
          <input
            id="hl-cphone"
            type="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="+91 80 2286 4100"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-cemail">
            Contact Email
          </label>
          <input
            id="hl-cemail"
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="hall.desk@hallease.org"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>

        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-fac">
            Facilities (comma-separated)
          </label>
          <input
            id="hl-fac"
            type="text"
            value={facilities}
            onChange={(e) => setFacilities(e.target.value)}
            placeholder="Stage Lighting, Catering Pantry, Wheelchair Access, Wi-Fi"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="hl-desc">
            Description
          </label>
          <textarea
            id="hl-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="min-h-[84px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        {error && (
          <div className="sm:col-span-2 px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
            {error}
          </div>
        )}
        <div className="sm:col-span-2 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
          >
            {busy ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Hall'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

interface MaintenanceModalProps {
  halls: Hall[];
  todayDate: string;
  onClose: () => void;
  onSaved: () => void;
}

export function MaintenanceModal({ halls, todayDate, onClose, onSaved }: MaintenanceModalProps) {
  const [hallId, setHallId] = useState(halls[0]?.id || 1);
  const [title, setTitle] = useState('');
  const [startDate, setStartDate] = useState(todayDate);
  const [endDate, setEndDate] = useState(todayDate);
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await HallEaseAPI.createMaintenance({
        hall_id: Number(hallId),
        title: title.trim(),
        start_date: startDate,
        end_date: endDate,
        description: description.trim(),
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule maintenance.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title="Schedule Hall Maintenance" onClose={onClose}>
      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="mnt-hall">
            Community Hall
          </label>
          <select
            id="mnt-hall"
            value={hallId}
            onChange={(e) => setHallId(Number(e.target.value))}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm bg-white"
          >
            {halls.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name} ({h.location})
              </option>
            ))}
          </select>
        </div>
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="mnt-title">
            Maintenance Title
          </label>
          <input
            id="mnt-title"
            type="text"
            required
            minLength={3}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="HVAC Duct Inspection & Acoustic Calibration"
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="mnt-start">
            Start Date
          </label>
          <input
            id="mnt-start"
            type="date"
            required
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="mnt-end">
            End Date
          </label>
          <input
            id="mnt-end"
            type="date"
            required
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm tabular"
          />
        </div>
        <div className="sm:col-span-2 flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="mnt-desc">
            Scope of Work
          </label>
          <textarea
            id="mnt-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe work crew requirements and hall closure scope..."
            className="min-h-[84px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        {error && (
          <div className="sm:col-span-2 px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
            {error}
          </div>
        )}
        <div className="sm:col-span-2 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
          >
            {busy ? 'Scheduling...' : 'Schedule Window'}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

interface DecisionModalProps {
  bookingId: number;
  decision: 'Approved' | 'Rejected';
  onClose: () => void;
  onSaved: (booking: Booking) => void;
}

export function DecisionModal({ bookingId, decision, onClose, onSaved }: DecisionModalProps) {
  const [remarks, setRemarks] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await HallEaseAPI.adminDecideBooking(bookingId, {
        status: decision,
        admin_remarks: remarks.trim(),
      });
      onSaved(res.booking);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update booking.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame
      title={decision === 'Approved' ? 'Approve Booking Request' : 'Reject Booking Request'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label className="text-xs font-semibold text-slate-700" htmlFor="dec-remarks">
            Administrator Remarks (Optional)
          </label>
          <textarea
            id="dec-remarks"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={
              decision === 'Approved'
                ? 'Load-in details, AV contact, or access instructions...'
                : 'Reason for rejection (e.g., curfew or capacity mismatch)...'
            }
            className="min-h-[84px] px-3 py-2 border border-slate-300 rounded-md text-sm"
          />
        </div>
        {error && (
          <div className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
            {error}
          </div>
        )}
        <div className="flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy}
            className={`min-h-[40px] px-4 py-2 rounded-md text-white text-sm font-semibold disabled:opacity-55 cursor-pointer ${
              decision === 'Approved'
                ? 'bg-teal-700 hover:bg-teal-800'
                : 'bg-red-700 hover:bg-red-800'
            }`}
          >
            {busy ? 'Saving...' : `Confirm ${decision}`}
          </button>
        </div>
      </form>
    </ModalFrame>
  );
}

interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmModal({
  title,
  message,
  confirmLabel,
  onClose,
  onConfirm,
}: ConfirmModalProps) {
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalFrame title={title} onClose={onClose}>
      <p className="text-sm text-slate-700 mb-5">{message}</p>
      <div className="flex justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
        >
          Keep
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleConfirm}
          className="min-h-[40px] px-4 py-2 rounded-md border border-red-200 bg-white text-red-700 text-sm font-semibold hover:bg-red-50 disabled:opacity-55 cursor-pointer"
        >
          {busy ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </ModalFrame>
  );
}
