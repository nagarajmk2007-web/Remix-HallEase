import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck, UserCheck, UserX, X } from 'lucide-react';
import { HallEaseAPI } from '../api';
import type { AdminHallOwnerRow } from '../types';
import { StatusLabel } from './StatusLabel';

interface AdminOwnersViewProps {
  pushToast: (message: string, tone?: 'default' | 'success' | 'error') => void;
}

export function AdminOwnersView({ pushToast }: AdminOwnersViewProps) {
  const [rows, setRows] = useState<AdminHallOwnerRow[]>([]);
  const [loading, setLoading] = useState(true);

  /* Assign / Create Owner Modal */
  const [targetRow, setTargetRow] = useState<AdminHallOwnerRow | null>(null);
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPass, setOwnerPass] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  /* Password Reset Modal */
  const [resetRow, setResetRow] = useState<AdminHallOwnerRow | null>(null);
  const [newPass, setNewPass] = useState('');
  const [showNewPass, setShowNewPass] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const res = await HallEaseAPI.adminListOwners();
      setRows(res.halls || []);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load hall owners.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const openAssignModal = (row: AdminHallOwnerRow) => {
    setTargetRow(row);
    setOwnerName(row.owner?.owner_name || row.suggested_contact_name || '');
    setOwnerEmail(row.owner?.email || row.suggested_contact_email || '');
    setOwnerPhone(row.owner?.phone || row.suggested_contact_phone || '');
    setOwnerPass('');
    setShowPass(false);
    setError('');
  };

  const handleAssignSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!targetRow) return;
    setError('');
    setBusy(true);
    try {
      await HallEaseAPI.adminAssignOwner({
        hall_id: targetRow.hall_id,
        hall_code: targetRow.hall_code,
        owner_name: ownerName.trim(),
        email: ownerEmail.trim(),
        phone: ownerPhone.trim(),
        password: ownerPass,
      });
      pushToast(`Hall Owner credentials saved for ${targetRow.hall_code}.`, 'success');
      setTargetRow(null);
      loadRows();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save Hall Owner account.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetRow?.owner) return;
    setError('');
    setBusy(true);
    try {
      await HallEaseAPI.adminResetOwnerPassword(resetRow.owner.id, newPass);
      pushToast(`Password reset for ${resetRow.hall_code}. Previous sessions revoked.`, 'success');
      setResetRow(null);
      setNewPass('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reset password.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (row: AdminHallOwnerRow) => {
    if (!row.owner) return;
    const next = !row.owner.is_active;
    try {
      await HallEaseAPI.adminSetOwnerActive(row.owner.id, next);
      pushToast(
        `${row.hall_code} owner account ${next ? 'activated' : 'deactivated'}.`,
        'success'
      );
      loadRows();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update status.', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="pb-5 border-b border-slate-200 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            Hall Owner Accounts
          </h1>
          <p className="mt-1.5 text-sm text-slate-500">
            Assign an individually hashed password to each Hall ID (e.g., HALL001). Each owner can
            only view and manage their assigned hall.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800 bg-teal-50 border border-teal-700/20 px-3 py-1.5 rounded-md">
          <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Isolated Single-Hall Access Enforced</span>
        </div>
      </div>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Loading hall assignments...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="py-3 px-4 whitespace-nowrap">Hall ID</th>
                  <th className="py-3 px-4">Community Hall</th>
                  <th className="py-3 px-4">Assigned Owner</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Bookings</th>
                  <th className="py-3 px-4 whitespace-nowrap">Status</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {rows.map((row) => (
                  <tr key={row.hall_id} className="hover:bg-slate-50/70">
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 border border-amber-600/25 text-amber-900 font-bold tabular">
                        {row.hall_code}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-slate-900">{row.hall_name}</div>
                      <div className="text-[11px] text-slate-500">{row.hall_location}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      {row.owner ? (
                        <div>
                          <div className="font-semibold text-slate-900">{row.owner.owner_name}</div>
                          <div className="text-[11px] text-slate-500">
                            {[row.owner.phone, row.owner.email].filter(Boolean).join(' · ') ||
                              'No contact info'}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400 italic">Not assigned yet</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right tabular font-medium text-slate-800">
                      {row.booking_count}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      {row.owner ? (
                        <StatusLabel status={row.owner.is_active ? 'Active' : 'Inactive'} />
                      ) : (
                        <span className="text-[11px] text-slate-400">Unprovisioned</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openAssignModal(row)}
                          className="min-h-[32px] px-3 py-1 rounded bg-teal-700 text-white text-[11px] font-semibold hover:bg-teal-800 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3 h-3" aria-hidden="true" />
                          <span>{row.owner ? 'Update Owner' : 'Assign Owner'}</span>
                        </button>
                        {row.owner && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setResetRow(row);
                                setNewPass('');
                                setShowNewPass(false);
                                setError('');
                              }}
                              className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                            >
                              Reset Password
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(row)}
                              className="min-h-[32px] px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700 text-[11px] font-semibold hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer"
                            >
                              {row.owner.is_active ? (
                                <>
                                  <UserX className="w-3 h-3 text-red-600" aria-hidden="true" />
                                  <span>Disable</span>
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3 h-3 text-teal-700" aria-hidden="true" />
                                  <span>Enable</span>
                                </>
                              )}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Assign / Update Owner Modal */}
      {targetRow && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTargetRow(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[480px] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 mb-4">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {targetRow.owner ? 'Update Hall Owner' : 'Assign Hall Owner'} —{' '}
                  {targetRow.hall_code}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{targetRow.hall_name}</p>
              </div>
              <button
                type="button"
                onClick={() => setTargetRow(null)}
                aria-label="Close modal"
                className="w-8 h-8 rounded border border-slate-200 flex items-center justify-center text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleAssignSubmit} className="flex flex-col gap-3.5">
              <div className="flex flex-col gap-1">
                <label htmlFor="adm-ow-name" className="text-xs font-semibold text-slate-700">
                  Owner Name
                </label>
                <input
                  id="adm-ow-name"
                  type="text"
                  required
                  minLength={2}
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="adm-ow-phone" className="text-xs font-semibold text-slate-700">
                    Phone
                  </label>
                  <input
                    id="adm-ow-phone"
                    type="tel"
                    value={ownerPhone}
                    onChange={(e) => setOwnerPhone(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label htmlFor="adm-ow-email" className="text-xs font-semibold text-slate-700">
                    Email (Optional)
                  </label>
                  <input
                    id="adm-ow-email"
                    type="email"
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    className="min-h-[40px] px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1">
                <label htmlFor="adm-ow-pass" className="text-xs font-semibold text-slate-700">
                  Assigned Password (min 8 characters)
                </label>
                <div className="relative">
                  <input
                    id="adm-ow-pass"
                    type={showPass ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={ownerPass}
                    onChange={(e) => setOwnerPass(e.target.value)}
                    placeholder="Enter unique password for this owner"
                    className="w-full min-h-[40px] pl-3 pr-10 py-2 border border-slate-300 rounded-md text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((p) => !p)}
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              {error && (
                <div className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                  {error}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setTargetRow(null)}
                  className="min-h-[38px] px-4 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[38px] px-4 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-55 cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Save Credentials'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetRow && resetRow.owner && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setResetRow(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[420px] p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-1">
              Reset Password — {resetRow.hall_code}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Active sessions for {resetRow.owner.owner_name} will be revoked immediately.
            </p>
            <form onSubmit={handleResetPassword} className="flex flex-col gap-3.5">
              <div className="relative">
                <input
                  type={showNewPass ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPass}
                  onChange={(e) => setNewPass(e.target.value)}
                  placeholder="New password (min 8 chars)"
                  className="w-full min-h-[40px] pl-3 pr-10 py-2 border border-slate-300 rounded-md text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPass((p) => !p)}
                  aria-label={showNewPass ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-500 cursor-pointer"
                >
                  {showNewPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {error && (
                <div className="px-3 py-2 rounded-md bg-red-50 text-red-700 text-xs font-medium">
                  {error}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetRow(null)}
                  className="min-h-[38px] px-4 py-1.5 rounded-md border border-slate-300 bg-white text-slate-800 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[38px] px-4 py-1.5 rounded-md bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-55 cursor-pointer"
                >
                  {busy ? 'Resetting...' : 'Reset Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
