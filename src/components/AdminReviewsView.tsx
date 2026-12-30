import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  MessageSquareText,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { HallEaseAPI } from '../api';
import type { AdminReviewsResponse, HallReview, ReviewStatus } from '../types';
import { formatReviewDate, StarDisplay } from './StarRating';

interface AdminReviewsViewProps {
  pushToast: (message: string, tone?: 'default' | 'success' | 'error') => void;
}

function statusPillClass(status: ReviewStatus): string {
  switch (status) {
    case 'Visible':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'Hidden':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'Removed':
      return 'bg-red-50 text-red-700 border-red-200';
  }
}

export function AdminReviewsView({ pushToast }: AdminReviewsViewProps) {
  const [data, setData] = useState<AdminReviewsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [hallCodeFilter, setHallCodeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<ReviewStatus | ''>('');
  const [searchQ, setSearchQ] = useState('');

  /* Moderation Modal */
  const [modTarget, setModTarget] = useState<{
    review: HallReview;
    nextStatus: ReviewStatus;
  } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [modError, setModError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await HallEaseAPI.adminReviews({
        hall_code: hallCodeFilter.trim().toUpperCase(),
        status: statusFilter,
        q: searchQ.trim(),
      });
      setData(res);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to load reviews.', 'error');
    } finally {
      setLoading(false);
    }
  }, [hallCodeFilter, statusFilter, searchQ, pushToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleOpenModeration = (review: HallReview, nextStatus: ReviewStatus) => {
    setModTarget({ review, nextStatus });
    setReason(nextStatus === 'Visible' ? '' : review.moderation_reason || '');
    setModError('');
  };

  const handleSubmitModeration = async (e: FormEvent) => {
    e.preventDefault();
    if (!modTarget) return;
    setModError('');
    const requiresReason = modTarget.nextStatus === 'Hidden' || modTarget.nextStatus === 'Removed';
    if (requiresReason && reason.trim().length < 2) {
      setModError('Please record a clear reason (at least 2 characters) for this moderation action.');
      return;
    }

    setBusy(true);
    try {
      await HallEaseAPI.adminModerateReview(modTarget.review.id, {
        status: modTarget.nextStatus,
        reason: reason.trim(),
      });
      pushToast(
        modTarget.nextStatus === 'Visible'
          ? 'Review restored to public visibility.'
          : `Review marked as ${modTarget.nextStatus}.`,
        'success'
      );
      setModTarget(null);
      setReason('');
      await loadData();
    } catch (err) {
      setModError(err instanceof Error ? err.message : 'Failed to update review status.');
    } finally {
      setBusy(false);
    }
  };

  const totalAll =
    (data?.total_visible_reviews || 0) +
    (data?.total_hidden_reviews || 0) +
    (data?.total_removed_reviews || 0);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Ratings &amp; Reviews Management
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor ratings across all halls, filter by Hall ID, and moderate policy violations.
            Administrators cannot create customer reviews.
          </p>
        </div>
      </div>

      {/* Overall Platform Rating KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Overall Avg Rating</div>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-2xl font-bold text-slate-900 tabular">
              {data && data.total_visible_reviews > 0 ? data.overall_avg_rating.toFixed(1) : '—'}
            </span>
            <Star className="w-5 h-5 text-amber-500 fill-amber-400" aria-hidden="true" />
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Visible Reviews</div>
          <div className="mt-1.5 text-2xl font-bold text-emerald-700 tabular">
            {data?.total_visible_reviews ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Hidden Reviews</div>
          <div className="mt-1.5 text-2xl font-bold text-amber-700 tabular">
            {data?.total_hidden_reviews ?? 0}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs font-medium text-slate-500">Removed / Total</div>
          <div className="mt-1.5 text-2xl font-bold text-slate-900 tabular">
            {data?.total_removed_reviews ?? 0}{' '}
            <span className="text-sm font-medium text-slate-400">/ {totalAll}</span>
          </div>
        </div>
      </div>

      {/* Per-Hall Ratings Summary Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Hall Rating Summary</h2>
          <span className="text-xs text-slate-500">Click a hall to filter reviews</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-4">Hall ID</th>
                <th className="py-2.5 px-4">Hall Name</th>
                <th className="py-2.5 px-4">Average Rating</th>
                <th className="py-2.5 px-4 text-right">Visible</th>
                <th className="py-2.5 px-4 text-right">Hidden</th>
                <th className="py-2.5 px-4 text-right">Removed</th>
              </tr>
            </thead>
            <tbody>
              {(data?.hall_summaries || []).map((h) => {
                const selected = hallCodeFilter.trim().toUpperCase() === h.hall_code;
                return (
                  <tr
                    key={h.hall_id}
                    onClick={() => setHallCodeFilter(selected ? '' : h.hall_code)}
                    className={`border-b border-slate-200 last:border-b-0 cursor-pointer transition-colors ${
                      selected ? 'bg-teal-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono text-xs font-semibold text-teal-800 whitespace-nowrap">
                      {h.hall_code}
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-slate-900">{h.hall_name}</div>
                      <div className="text-xs text-slate-500">{h.hall_location}</div>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      {h.visible_count > 0 ? (
                        <span className="inline-flex items-center gap-1.5">
                          <StarDisplay rating={h.avg_rating} size="xs" />
                          <span className="text-xs font-semibold text-slate-900 tabular">
                            {h.avg_rating.toFixed(1)} / 5
                          </span>
                        </span>
                      ) : (
                        <span className="text-xs text-slate-400">No reviews</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular font-medium text-emerald-700">
                      {h.visible_count}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular text-amber-700">
                      {h.hidden_count}
                    </td>
                    <td className="py-2.5 px-4 text-right tabular text-red-700">
                      {h.removed_count}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search comment, customer, booking code, or hall..."
            className="w-full min-h-[40px] pl-9 pr-3 py-1.5 border border-slate-300 rounded-md text-sm"
          />
        </div>
        <input
          type="text"
          aria-label="Filter by Hall ID"
          value={hallCodeFilter}
          onChange={(e) => setHallCodeFilter(e.target.value.toUpperCase())}
          placeholder="Hall ID (e.g. HALL001)"
          className="w-[170px] min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-md text-sm font-mono uppercase"
        />
        <select
          aria-label="Filter by review status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as ReviewStatus | '')}
          className="min-h-[40px] px-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white"
        >
          <option value="">All statuses</option>
          <option value="Visible">Visible</option>
          <option value="Hidden">Hidden</option>
          <option value="Removed">Removed</option>
        </select>
        {(hallCodeFilter || statusFilter || searchQ) && (
          <button
            type="button"
            onClick={() => {
              setHallCodeFilter('');
              setStatusFilter('');
              setSearchQ('');
            }}
            className="min-h-[40px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            Clear Filters
          </button>
        )}
      </div>

      {/* Reviews List */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin text-teal-700" aria-hidden="true" />
          <span>Loading customer reviews...</span>
        </div>
      ) : (data?.reviews || []).length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          No customer reviews match your current filters.
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {(data?.reviews || []).map((rev) => (
            <article
              key={rev.id}
              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-800 border border-slate-200">
                      {rev.hall_code}
                    </span>
                    <strong className="text-sm font-semibold text-slate-900">
                      {rev.hall_name}
                    </strong>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${statusPillClass(
                        rev.status
                      )}`}
                    >
                      {rev.status}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <StarDisplay rating={rev.rating} size="xs" showValue />
                    <span>by {rev.user_name}</span>
                    <span className="font-mono">{rev.booking_code}</span>
                    <span className="tabular">Submitted {formatReviewDate(rev.created_at)}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {rev.status !== 'Visible' && (
                    <button
                      type="button"
                      onClick={() => handleOpenModeration(rev, 'Visible')}
                      className="min-h-[34px] px-3 py-1.5 rounded-md border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Restore</span>
                    </button>
                  )}
                  {rev.status !== 'Hidden' && (
                    <button
                      type="button"
                      onClick={() => handleOpenModeration(rev, 'Hidden')}
                      className="min-h-[34px] px-3 py-1.5 rounded-md border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Hide</span>
                    </button>
                  )}
                  {rev.status !== 'Removed' && (
                    <button
                      type="button"
                      onClick={() => handleOpenModeration(rev, 'Removed')}
                      className="min-h-[34px] px-3 py-1.5 rounded-md border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Remove</span>
                    </button>
                  )}
                </div>
              </div>

              {rev.comment ? (
                <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {rev.comment}
                </p>
              ) : (
                <p className="text-xs italic text-slate-400">No written comment provided.</p>
              )}

              {rev.owner_response && (
                <div className="bg-slate-50 border-l-2 border-teal-700 rounded-r-md px-3.5 py-2.5 text-xs text-slate-700">
                  <div className="font-semibold text-slate-900 inline-flex items-center gap-1.5 mb-1">
                    <MessageSquareText className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>Hall Owner Response</span>
                    {rev.owner_responded_at && (
                      <span className="font-normal text-slate-500">
                        · {formatReviewDate(rev.owner_responded_at)}
                      </span>
                    )}
                  </div>
                  <p className="whitespace-pre-wrap">{rev.owner_response}</p>
                </div>
              )}

              {rev.moderation_reason && rev.status !== 'Visible' && (
                <div className="bg-amber-50/70 border border-amber-200 rounded-md px-3 py-2 text-xs text-amber-900">
                  <strong className="font-semibold">Moderation reason:</strong>{' '}
                  {rev.moderation_reason}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Moderation Reason Modal */}
      {modTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mod-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setModTarget(null);
          }}
          className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[460px] shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
              <h2 id="mod-modal-title" className="text-base font-semibold text-slate-900">
                {modTarget.nextStatus === 'Visible'
                  ? 'Restore Review'
                  : modTarget.nextStatus === 'Hidden'
                    ? 'Hide Review'
                    : 'Remove Review'}
              </h2>
              <button
                type="button"
                onClick={() => setModTarget(null)}
                disabled={busy}
                className="w-8 h-8 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                aria-label="Close moderation dialog"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <form onSubmit={handleSubmitModeration} className="p-5 flex flex-col gap-4">
              <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3">
                <div className="font-semibold text-slate-900">
                  {modTarget.review.hall_code} · {modTarget.review.user_name} ({modTarget.review.rating}/5)
                </div>
                <p className="mt-1 line-clamp-3">{modTarget.review.comment || 'Rating only (no comment).'}</p>
              </div>

              {modTarget.nextStatus !== 'Visible' && (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="mod-reason" className="text-xs font-semibold text-slate-800">
                    Moderation Reason <span className="text-red-600">*</span>
                  </label>
                  <textarea
                    id="mod-reason"
                    rows={3}
                    maxLength={400}
                    required
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g., Contains abusive language, spam, or off-topic content violating platform rules."
                    className="w-full px-3 py-2 border border-slate-300 rounded-md text-sm"
                  />
                </div>
              )}

              {modError && (
                <div role="alert" className="px-3 py-2 rounded-md bg-red-50 border border-red-200 text-xs text-red-700 font-medium">
                  {modError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModTarget(null)}
                  disabled={busy}
                  className="min-h-[38px] px-4 py-1.5 rounded-md border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className={`min-h-[38px] px-4 py-1.5 rounded-md text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center gap-1.5 cursor-pointer ${
                    modTarget.nextStatus === 'Removed'
                      ? 'bg-red-700 hover:bg-red-800'
                      : modTarget.nextStatus === 'Hidden'
                        ? 'bg-amber-600 hover:bg-amber-700'
                        : 'bg-teal-700 hover:bg-teal-800'
                  }`}
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                  <span>
                    {modTarget.nextStatus === 'Visible'
                      ? 'Restore Review'
                      : `Mark ${modTarget.nextStatus}`}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
