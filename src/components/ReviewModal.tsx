import { useState, type FormEvent } from 'react';
import { Loader2, X } from 'lucide-react';
import { HallEaseAPI } from '../api';
import type { HallReview } from '../types';
import { StarInput } from './StarRating';

interface ReviewModalProps {
  bookingId: number;
  bookingCode: string;
  hallName: string;
  hallCode?: string;
  eventTitle: string;
  eventDate: string;
  existingReview?: HallReview | null;
  onClose: () => void;
  onSaved: (review: HallReview, avgRating: number, reviewCount: number, isEdit: boolean) => void;
}

export function ReviewModal({
  bookingId,
  bookingCode,
  hallName,
  hallCode,
  eventTitle,
  eventDate,
  existingReview,
  onClose,
  onSaved,
}: ReviewModalProps) {
  const isEdit = Boolean(existingReview);
  const [rating, setRating] = useState<number>(existingReview?.rating || 0);
  const [comment, setComment] = useState<string>(existingReview?.comment || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (rating < 1 || rating > 5) {
      setError('Please select a star rating between 1 and 5.');
      return;
    }
    const trimmed = comment.trim();
    if (trimmed.length > 1500) {
      setError('Review comment cannot exceed 1,500 characters.');
      return;
    }

    setBusy(true);
    try {
      if (isEdit && existingReview) {
        const res = await HallEaseAPI.updateReview(existingReview.id, {
          rating,
          comment: trimmed,
        });
        onSaved(res.review, res.avg_rating, res.review_count, true);
      } else {
        const res = await HallEaseAPI.createReview({
          booking_id: bookingId,
          rating,
          comment: trimmed,
        });
        onSaved(res.review, res.avg_rating, res.review_count, false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save your review.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="review-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-[520px] shadow-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="review-modal-title" className="text-base font-semibold text-slate-900">
              {isEdit ? 'Edit Your Review' : 'Rate & Review Your Event'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {hallName}
              {hallCode ? ` · ${hallCode}` : ''} · {bookingCode}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Close review modal"
            className="w-9 h-9 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-700">
            <div className="font-semibold text-slate-900">{eventTitle}</div>
            <div className="text-slate-500 mt-0.5 tabular">Completed event date: {eventDate}</div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-semibold text-slate-800">
              Your Rating <span className="text-red-600">*</span>
            </label>
            <StarInput value={rating} onChange={setRating} disabled={busy} />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="review-comment" className="text-xs font-semibold text-slate-800">
                Written Review (optional)
              </label>
              <span className="text-[11px] text-slate-500 tabular">{comment.length} / 1500</span>
            </div>
            <textarea
              id="review-comment"
              rows={4}
              maxLength={1500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              disabled={busy}
              placeholder="Share what stood out about cleanliness, seating, audio/lighting, parking, or hall staff..."
              className="w-full px-3 py-2.5 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="px-3.5 py-2.5 rounded-md bg-red-50 border border-red-200 text-xs font-medium text-red-700"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="min-h-[40px] px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-100 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] px-5 py-2 rounded-md bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{isEdit ? 'Save Changes' : 'Submit Review'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
