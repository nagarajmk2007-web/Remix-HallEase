import { useEffect, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCircle2,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { HallEaseAPI, setAuthToken } from '../api';
import type { AppView, User } from '../types';
import { StatusLabel } from './StatusLabel';

interface AuthPageViewProps {
  mode: 'login' | 'register';
  adminExists: boolean;
  onSwitchMode: (mode: 'login' | 'register') => void;
  onSuccess: (user: User, isSetupAdmin?: boolean) => void;
}

export function AuthPageView({
  mode,
  adminExists,
  onSwitchMode,
  onSuccess,
}: AuthPageViewProps) {
  const [showAdminSetup, setShowAdminSetup] = useState(false);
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

  useEffect(() => {
    setShowAdminSetup(false);
    setError('');
  }, [mode]);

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
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-8 sm:px-6">
      <div className="w-full max-w-[500px] mx-auto">
        <div className="flex items-center justify-center gap-2.5 mb-6">
          <div className="w-10 h-10 rounded-lg bg-teal-700 text-white flex items-center justify-center shadow-xs">
            <Building2 className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <div className="font-display text-2xl font-bold tracking-tight text-slate-900 leading-none">
              HallEase
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Community Hall Booking &amp; Operations Portal
            </div>
          </div>
        </div>

        <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 shadow-xs">
          <div className="mb-5 pb-4 border-b border-slate-200">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 mb-1.5">
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Authenticated Access Required</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              {showAdminSetup
                ? 'Initialize Administrator Account'
                : mode === 'login'
                  ? 'Sign In to HallEase'
                  : 'Create Community Account'}
            </h1>
            <p className="mt-1 text-xs text-slate-500">
              {showAdminSetup
                ? 'One-time facility administrator setup for managing halls, photos, and approvals.'
                : mode === 'login'
                  ? 'Sign in with your member or administrator credentials to browse venues, check calendars, and manage bookings.'
                  : 'Register an account to browse community halls, inspect live schedules, and reserve event dates.'}
            </p>
          </div>

        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md mb-5">
          <button
            type="button"
            onClick={() => {
              setShowAdminSetup(false);
              onSwitchMode('login');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
              !showAdminSetup && mode === 'login'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setShowAdminSetup(false);
              onSwitchMode('register');
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
              !showAdminSetup && mode === 'register'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Register
          </button>
          {!adminExists && (
            <button
              type="button"
              onClick={() => {
                setShowAdminSetup(true);
                setError('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                showAdminSetup
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Claim Admin
            </button>
          )}
        </div>

        {showAdminSetup ? (
          <form onSubmit={handleSetupAdmin} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-adm-name">
                Administrator Name
              </label>
              <input
                id="page-adm-name"
                type="text"
                required
                minLength={2}
                value={admName}
                onChange={(e) => setAdmName(e.target.value)}
                placeholder="Facilities Director"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-adm-email">
                Admin Email
              </label>
              <input
                id="page-adm-email"
                type="email"
                required
                value={admEmail}
                onChange={(e) => setAdmEmail(e.target.value)}
                placeholder="admin@civicportal.org"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-adm-phone">
                Direct Phone
              </label>
              <input
                id="page-adm-phone"
                type="tel"
                value={admPhone}
                onChange={(e) => setAdmPhone(e.target.value)}
                placeholder="+91-98450-00100"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-adm-pass">
                Admin Password (min 8 characters)
              </label>
              <input
                id="page-adm-pass"
                type="password"
                required
                minLength={8}
                value={admPass}
                onChange={(e) => setAdmPass(e.target.value)}
                placeholder="Choose a strong password"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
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
                className="w-full min-h-[44px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
              >
                {busy ? 'Initializing...' : 'Initialize Admin Account'}
              </button>
            </div>
          </form>
        ) : mode === 'login' ? (
          <form onSubmit={handleLogin} className="grid grid-cols-1 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-login-email">
                Email Address
              </label>
              <input
                id="page-login-email"
                type="email"
                required
                autoComplete="email"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                placeholder="you@organization.org"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                className="text-xs font-semibold text-slate-700"
                htmlFor="page-login-password"
              >
                Password
              </label>
              <input
                id="page-login-password"
                type="password"
                required
                autoComplete="current-password"
                value={loginPass}
                onChange={(e) => setLoginPass(e.target.value)}
                placeholder="Enter your password"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            {error && (
              <div className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
            >
              {busy ? 'Signing in...' : 'Sign In'}
            </button>
            <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>New to HallEase?</span>
              <button
                type="button"
                onClick={() => onSwitchMode('register')}
                className="font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                Create a member account
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-reg-name">
                Full Name
              </label>
              <input
                id="page-reg-name"
                type="text"
                required
                minLength={2}
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                placeholder="Ananya Sharma"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-reg-email">
                Email Address
              </label>
              <input
                id="page-reg-email"
                type="email"
                required
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                placeholder="ananya@community.org"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-reg-phone">
                Phone Number
              </label>
              <input
                id="page-reg-phone"
                type="tel"
                value={regPhone}
                onChange={(e) => setRegPhone(e.target.value)}
                placeholder="+91-98450-12345"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-reg-org">
                Organization / Group (Optional)
              </label>
              <input
                id="page-reg-org"
                type="text"
                value={regOrg}
                onChange={(e) => setRegOrg(e.target.value)}
                placeholder="Neighborhood Cultural Association"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="page-reg-pass">
                Password (min 6 characters)
              </label>
              <input
                id="page-reg-pass"
                type="password"
                required
                minLength={6}
                value={regPass}
                onChange={(e) => setRegPass(e.target.value)}
                placeholder="Create a password"
                className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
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
                className="w-full min-h-[44px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
              >
                {busy ? 'Creating Account...' : 'Create Account & Continue'}
              </button>
            </div>
            <div className="sm:col-span-2 pt-3 border-t border-slate-200 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
              <span>Already registered?</span>
              <button
                type="button"
                onClick={() => onSwitchMode('login')}
                className="font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
              >
                Sign in with your account
              </button>
            </div>
          </form>
        )}
        </section>
      </div>
    </div>
  );
}

interface ProfileViewProps {
  user: User;
  onUserUpdated: (updated: User) => void;
  onNavigate: (view: AppView) => void;
  onLogout: () => void;
  pushToast: (message: string, tone?: 'default' | 'success' | 'error') => void;
}

export function ProfileView({
  user,
  onUserUpdated,
  onNavigate,
  onLogout,
  pushToast,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(user.full_name);
  const [phone, setPhone] = useState(user.phone || '');
  const [organization, setOrganization] = useState(user.organization || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setFullName(user.full_name);
    setPhone(user.phone || '');
    setOrganization(user.organization || '');
  }, [user]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await HallEaseAPI.updateProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        organization: organization.trim(),
      });
      onUserUpdated(res.user);
      pushToast('Profile information updated.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update profile.';
      setError(msg);
      pushToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-[900px] mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6 pb-5 border-b border-slate-200">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            My Account &amp; Profile
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Review your HallEase membership details, booking totals, and organizer contact record.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onNavigate('my-bookings')}
            className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
          >
            My Bookings
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] px-4 py-2 rounded-md border border-red-200 bg-white text-red-700 text-sm font-semibold hover:bg-red-50 cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[0.95fr_1.3fr] gap-6 items-start">
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-teal-50 border border-teal-700/20 flex items-center justify-center text-teal-700 shrink-0">
                {user.role === 'admin' ? (
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <UserIcon className="w-5 h-5" aria-hidden="true" />
                )}
              </div>
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-slate-900 truncate">{user.full_name}</h2>
                <div className="text-xs text-slate-500 capitalize">
                  {user.role === 'admin' ? 'Facility Administrator' : 'Community Member'}
                </div>
              </div>
            </div>
            <StatusLabel status={user.is_active ? 'Active' : 'Inactive'} />
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-200">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-xs text-slate-500">Total Bookings</div>
              <div className="tabular text-xl font-bold text-slate-900 mt-0.5">
                {user.booking_count ?? 0}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200/80">
              <div className="text-xs text-slate-500">Member Since</div>
              <div className="tabular text-xs font-semibold text-slate-900 mt-1.5">
                {user.created_at ? user.created_at.slice(0, 10) : 'Active'}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-2 text-xs text-slate-700">
            <div className="flex items-center gap-2 min-w-0">
              <Mail className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span className="truncate">{user.email}</span>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span className="tabular">{user.phone || 'No phone saved'}</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>{user.organization || 'Independent community organizer'}</span>
            </div>
          </div>

          {user.role === 'admin' && (
            <button
              type="button"
              onClick={() => onNavigate('admin-dashboard')}
              className="mt-1 min-h-[40px] px-4 py-2 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
            >
              Open Operations Dashboard
            </button>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-slate-900 mb-1">Update Contact Profile</h2>
          <p className="text-xs text-slate-500 mb-4 pb-3 border-b border-slate-200">
            Changes update your HallEase member record in SQLite for future bookings.
          </p>
          <form onSubmit={handleSave} className="grid grid-cols-1 gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="prof-email">
                Email Address (Account Identifier)
              </label>
              <input
                id="prof-email"
                type="email"
                value={user.email}
                disabled
                className="min-h-[40px] px-3 py-2 border border-slate-200 rounded-md text-sm bg-slate-50 text-slate-500"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="prof-name">
                Full Name
              </label>
              <input
                id="prof-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="prof-phone">
                Phone Number
              </label>
              <input
                id="prof-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91-98450-12345"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-semibold text-slate-700" htmlFor="prof-org">
                Organization / Group
              </label>
              <input
                id="prof-org"
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Neighborhood Welfare Association"
                className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
              />
            </div>
            {error && (
              <div className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                {error}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[42px] px-5 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Profile Changes'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
