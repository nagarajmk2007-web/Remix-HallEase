import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { HallEaseAPI, setAuthToken } from '../api';
import type { AppView, Hall, HallOwner, User } from '../types';
import { StatusLabel } from './StatusLabel';

export type AuthPageMode = 'auth-home' | 'login' | 'register' | 'admin-login' | 'owner-login';

interface AuthPageViewProps {
  mode: AuthPageMode;
  adminExists: boolean;
  onSwitchMode: (mode: AuthPageMode) => void;
  onSuccess: (user: User, isSetupAdmin?: boolean) => void;
  onOwnerSuccess: (owner: HallOwner, hall: Hall) => void;
}

export function AuthPageView({
  mode,
  adminExists,
  onSwitchMode,
  onSuccess,
  onOwnerSuccess,
}: AuthPageViewProps) {
  const [showAdminSetup, setShowAdminSetup] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);

  const [adminEmail, setAdminEmail] = useState('');
  const [adminPass, setAdminPass] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);

  const [ownerHallId, setOwnerHallId] = useState('');
  const [ownerPass, setOwnerPass] = useState('');
  const [showOwnerPass, setShowOwnerPass] = useState(false);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regOrg, setRegOrg] = useState('');
  const [regPass, setRegPass] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);

  const [admName, setAdmName] = useState('');
  const [admEmail, setAdmEmail] = useState('');
  const [admPhone, setAdmPhone] = useState('');
  const [admPass, setAdmPass] = useState('');
  const [showAdmSetupPass, setShowAdmSetupPass] = useState(false);

  useEffect(() => {
    setShowAdminSetup(false);
    setShowForgotPassword(false);
    setForgotMessage('');
    setError('');
  }, [mode]);

  const handleCustomerLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await HallEaseAPI.login({ email: loginEmail.trim(), password: loginPass });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdminLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await HallEaseAPI.adminLogin({
        email: adminEmail.trim(),
        password: adminPass,
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Administrator sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleOwnerLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await HallEaseAPI.ownerLogin({
        hall_id: ownerHallId.trim().toUpperCase(),
        password: ownerPass,
      });
      setAuthToken(res.token);
      onOwnerSuccess(res.owner, res.hall);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Hall Owner sign in failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setForgotMessage('');
    setBusy(true);
    try {
      const res = await HallEaseAPI.adminForgotPassword({
        email: (forgotEmail || adminEmail).trim(),
      });
      setForgotMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check password recovery options.');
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
        full_name: regName.trim(),
        email: regEmail.trim(),
        phone: regPhone.trim(),
        organization: regOrg.trim(),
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
        full_name: admName.trim(),
        email: admEmail.trim(),
        phone: admPhone.trim(),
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

  const renderAdminSetupForm = () => (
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
          Admin Email ID
        </label>
        <input
          id="page-adm-email"
          type="email"
          required
          value={admEmail}
          onChange={(e) => setAdmEmail(e.target.value)}
          placeholder="Enter administrator email"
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
        <div className="relative">
          <input
            id="page-adm-pass"
            type={showAdmSetupPass ? 'text' : 'password'}
            required
            minLength={8}
            value={admPass}
            onChange={(e) => setAdmPass(e.target.value)}
            placeholder="Choose a strong password"
            className="w-full min-h-[42px] pl-3 pr-11 py-2 border border-slate-300 rounded-md text-sm"
          />
          <button
            type="button"
            onClick={() => setShowAdmSetupPass((prev) => !prev)}
            aria-label={showAdmSetupPass ? 'Hide password' : 'Show password'}
            aria-pressed={showAdmSetupPass}
            className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            {showAdmSetupPass ? (
              <EyeOff className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      {error && (
        <div className="sm:col-span-2 px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
          {error}
        </div>
      )}
      <div className="sm:col-span-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setShowAdminSetup(false);
            setError('');
          }}
          className="min-h-[44px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busy}
          className="flex-1 min-h-[44px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
        >
          {busy ? 'Initializing...' : 'Initialize Admin Account'}
        </button>
      </div>
    </form>
  );

  const isPortalLanding = mode === 'auth-home' && !showAdminSetup;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-center px-4 py-8 sm:px-6">
      <div className={`w-full mx-auto ${isPortalLanding ? 'max-w-[1040px]' : 'max-w-[500px]'}`}>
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
          {showAdminSetup ? (
            <>
              <div className="mb-5 pb-4 border-b border-slate-200">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 mb-1.5">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>One-Time Administrator Setup</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Initialize Administrator Account
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  Register the primary facility administrator account in SQLite to unlock hall
                  management, approvals, and pricing controls.
                </p>
              </div>
              {renderAdminSetupForm()}
            </>
          ) : mode === 'auth-home' ? (
            <>
              <div className="mb-6 pb-4 border-b border-slate-200 text-center">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 mb-1.5">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Authenticated Access Required</span>
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                  Choose Your HallEase Portal
                </h1>
                <p className="mt-1.5 text-sm text-slate-500 max-w-[58ch] mx-auto">
                  Select Customer Login to browse venues and book dates, Admin Login for facility
                  administration, or Hall Owner Login to manage your assigned hall.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <article className="border border-slate-200 rounded-xl p-5 bg-slate-50/70 flex flex-col justify-between gap-4 hover:border-teal-700/40 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-teal-50 border border-teal-700/20 text-teal-700 flex items-center justify-center mb-3">
                      <UserIcon className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900">Customer Login</h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Search community halls, inspect live dates and Emergency Booking rules, and
                      manage your event reservations.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onSwitchMode('login')}
                      className="w-full min-h-[42px] px-4 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Customer Login</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onSwitchMode('register')}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Create Member Account
                    </button>
                  </div>
                </article>

                <article className="border border-slate-200 rounded-xl p-5 bg-slate-50/70 flex flex-col justify-between gap-4 hover:border-amber-600/40 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-600/25 text-amber-800 flex items-center justify-center mb-3">
                      <KeyRound className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900">Hall Owner Login</h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Dedicated portal for assigned hall owners to view bookings for their hall,
                      upload photos, and update venue details.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onSwitchMode('owner-login')}
                      className="w-full min-h-[42px] px-4 py-2 rounded-md bg-amber-700 text-white text-sm font-semibold hover:bg-amber-800 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Hall Owner Login</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <div className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-200 bg-white text-[11px] text-slate-500 flex items-center justify-center text-center">
                      Sign in with assigned Hall ID (e.g. HALL001)
                    </div>
                  </div>
                </article>

                <article className="border border-slate-200 rounded-xl p-5 bg-slate-50/70 flex flex-col justify-between gap-4 hover:border-slate-400 transition-colors">
                  <div>
                    <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center mb-3">
                      <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <h2 className="text-lg font-semibold text-slate-900">Admin Login</h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Restricted administrator portal for managing halls, owners, photos, booking
                      approvals, and maintenance windows.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => onSwitchMode('admin-login')}
                      className="w-full min-h-[42px] px-4 py-2 rounded-md bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <span>Admin Login</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <div className="min-h-[38px] px-3 py-1.5 rounded-md border border-slate-200 bg-white text-[11px] text-slate-500 flex items-center justify-center text-center">
                      Role-verified administrator credentials required
                    </div>
                  </div>
                </article>
              </div>

              {!adminExists && (
                <div className="mt-5 p-3.5 rounded-lg border border-teal-700/25 bg-teal-50 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-800">
                    <strong className="font-semibold">First-Time Setup:</strong> No administrator
                    account is registered yet in SQLite.
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminSetup(true);
                      setError('');
                    }}
                    className="min-h-[34px] px-3.5 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
                  >
                    Initialize Admin Account
                  </button>
                </div>
              )}
            </>
          ) : mode === 'owner-login' ? (
            <>
              <div className="flex items-center justify-between gap-3 mb-4">
                <button
                  type="button"
                  onClick={() => onSwitchMode('auth-home')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>All Login Options</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchMode('login')}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  Customer Login
                </button>
              </div>

              <div className="mb-5 pb-4 border-b border-slate-200">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-600/25 px-2.5 py-1 rounded-md mb-2">
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Dedicated Hall Owner Portal</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  Hall Owner Login
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  Sign in with your assigned Hall ID and individually assigned password to view
                  and manage only your hall.
                </p>
              </div>

              <form onSubmit={handleOwnerLogin} className="grid grid-cols-1 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label
                    className="text-xs font-semibold text-slate-700"
                    htmlFor="owner-login-hall-id"
                  >
                    Hall ID
                  </label>
                  <input
                    id="owner-login-hall-id"
                    type="text"
                    required
                    autoComplete="username"
                    value={ownerHallId}
                    onChange={(e) => setOwnerHallId(e.target.value.toUpperCase())}
                    placeholder="e.g., HALL001"
                    className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm uppercase tracking-wide tabular"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    className="text-xs font-semibold text-slate-700"
                    htmlFor="owner-login-password"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="owner-login-password"
                      type={showOwnerPass ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={ownerPass}
                      onChange={(e) => setOwnerPass(e.target.value)}
                      placeholder="Enter your assigned password"
                      className="w-full min-h-[42px] pl-3 pr-11 py-2 border border-slate-300 rounded-md text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOwnerPass((prev) => !prev)}
                      aria-label={showOwnerPass ? 'Hide password' : 'Show password'}
                      aria-pressed={showOwnerPass}
                      className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      {showOwnerPass ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {error && (
                  <div
                    role="alert"
                    className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] px-4 py-2 rounded-md bg-amber-700 text-white text-sm font-semibold hover:bg-amber-800 disabled:opacity-55 cursor-pointer"
                >
                  {busy ? 'Verifying Hall Owner...' : 'Login to Hall Owner Portal'}
                </button>

                <div className="pt-3 border-t border-slate-200 text-xs text-slate-500">
                  Credentials are issued and reset by your HallEase administrator under{' '}
                  <strong className="font-semibold text-slate-700">Admin → Hall Owners</strong>.
                </div>
              </form>
            </>
          ) : mode === 'admin-login' ? (
            <>
              <div className="flex items-center justify-between gap-3 mb-4">
                <button
                  type="button"
                  onClick={() => onSwitchMode('auth-home')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>All Login Options</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchMode('login')}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                >
                  Customer Login
                </button>
              </div>

              <div className="mb-5 pb-4 border-b border-slate-200">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md mb-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                  <span>Restricted Administrator Portal</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">Admin Login</h1>
                <p className="mt-1 text-xs text-slate-500">
                  Enter your registered administrator email ID and password. Only verified
                  administrator accounts are permitted.
                </p>
              </div>

              {showForgotPassword ? (
                <form onSubmit={handleForgotPassword} className="grid grid-cols-1 gap-4">
                  <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 flex items-start gap-2.5">
                    <HelpCircle
                      className="w-4 h-4 text-teal-700 shrink-0 mt-0.5"
                      aria-hidden="true"
                    />
                    <div>
                      <strong className="font-semibold text-slate-900 block mb-0.5">
                        Administrator Password Recovery
                      </strong>
                      Enter your registered admin email ID to check available server recovery
                      options.
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label
                      className="text-xs font-semibold text-slate-700"
                      htmlFor="admin-forgot-email"
                    >
                      Admin Email ID
                    </label>
                    <input
                      id="admin-forgot-email"
                      type="email"
                      required
                      value={forgotEmail || adminEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="Enter registered admin email"
                      className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                    />
                  </div>
                  {error && (
                    <div className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                      {error}
                    </div>
                  )}
                  {forgotMessage && (
                    <div className="px-3.5 py-2.5 rounded-md bg-teal-50 border border-teal-700/20 text-slate-800 text-xs leading-relaxed">
                      {forgotMessage}
                    </div>
                  )}
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowForgotPassword(false);
                        setForgotMessage('');
                        setError('');
                      }}
                      className="min-h-[42px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
                    >
                      Back to Admin Login
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 min-h-[42px] px-4 py-2 rounded-md bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-55 cursor-pointer"
                    >
                      {busy ? 'Checking...' : 'Check Recovery Guidance'}
                    </button>
                  </div>
                </form>
              ) : (
                <form onSubmit={handleAdminLogin} className="grid grid-cols-1 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      className="text-xs font-semibold text-slate-700"
                      htmlFor="admin-login-email"
                    >
                      Admin Email ID
                    </label>
                    <input
                      id="admin-login-email"
                      type="email"
                      required
                      autoComplete="username"
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="Enter registered admin email"
                      className="min-h-[42px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        className="text-xs font-semibold text-slate-700"
                        htmlFor="admin-login-password"
                      >
                        Admin Password
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setShowForgotPassword(true);
                          setForgotEmail(adminEmail);
                          setError('');
                        }}
                        className="text-xs font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        Forgot Password?
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        id="admin-login-password"
                        type={showAdminPass ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={adminPass}
                        onChange={(e) => setAdminPass(e.target.value)}
                        placeholder="Enter administrator password"
                        className="w-full min-h-[42px] pl-3 pr-11 py-2 border border-slate-300 rounded-md text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowAdminPass((prev) => !prev)}
                        aria-label={showAdminPass ? 'Hide password' : 'Show password'}
                        aria-pressed={showAdminPass}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showAdminPass ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium"
                    >
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[44px] px-4 py-2 rounded-md bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-55 cursor-pointer"
                  >
                    {busy ? 'Verifying Admin...' : 'Login'}
                  </button>

                  {!adminExists && (
                    <div className="p-3 rounded-md border border-teal-700/20 bg-teal-50 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <span>No administrator exists yet in the database.</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAdminSetup(true);
                          setError('');
                        }}
                        className="font-semibold text-teal-700 hover:text-teal-800 cursor-pointer"
                      >
                        Initialize Admin
                      </button>
                    </div>
                  )}
                </form>
              )}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 mb-4">
                <button
                  type="button"
                  onClick={() => onSwitchMode('auth-home')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>All Login Options</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchMode('admin-login')}
                  className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  Admin Login
                </button>
              </div>

              <div className="mb-5 pb-4 border-b border-slate-200">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 mb-1.5">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Customer Account Access</span>
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {mode === 'login' ? 'Customer Login' : 'Create Community Account'}
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  {mode === 'login'
                    ? 'Sign in with your customer credentials to browse venues, inspect live calendars, and manage bookings.'
                    : 'Register an account to browse community halls, check availability, and reserve event dates.'}
                </p>
              </div>

              <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-md mb-5">
                <button
                  type="button"
                  onClick={() => onSwitchMode('login')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    mode === 'login'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Customer Login
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchMode('register')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer ${
                    mode === 'register'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Register
                </button>
              </div>

              {mode === 'login' ? (
                <form onSubmit={handleCustomerLogin} className="grid grid-cols-1 gap-4">
                  <div className="flex flex-col gap-1.5">
                    <label
                      className="text-xs font-semibold text-slate-700"
                      htmlFor="page-login-email"
                    >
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
                    <div className="relative">
                      <input
                        id="page-login-password"
                        type={showLoginPass ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPass}
                        onChange={(e) => setLoginPass(e.target.value)}
                        placeholder="Enter your password"
                        className="w-full min-h-[42px] pl-3 pr-11 py-2 border border-slate-300 rounded-md text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowLoginPass((prev) => !prev)}
                        aria-label={showLoginPass ? 'Hide password' : 'Show password'}
                        aria-pressed={showLoginPass}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showLoginPass ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                  {error && (
                    <div
                      role="alert"
                      className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium"
                    >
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
                    <label
                      className="text-xs font-semibold text-slate-700"
                      htmlFor="page-reg-email"
                    >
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
                    <label
                      className="text-xs font-semibold text-slate-700"
                      htmlFor="page-reg-phone"
                    >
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
                    <div className="relative">
                      <input
                        id="page-reg-pass"
                        type={showRegPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={regPass}
                        onChange={(e) => setRegPass(e.target.value)}
                        placeholder="Create a password"
                        className="w-full min-h-[42px] pl-3 pr-11 py-2 border border-slate-300 rounded-md text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPass((prev) => !prev)}
                        aria-label={showRegPass ? 'Hide password' : 'Show password'}
                        aria-pressed={showRegPass}
                        className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        {showRegPass ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                  {error && (
                    <div
                      role="alert"
                      className="sm:col-span-2 px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium"
                    >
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
            </>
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
