import { useState } from 'react';
import { Star } from 'lucide-react';
import type { RatingDistribution } from '../types';

export function StarDisplay({
  rating,
  size = 'sm',
  showValue = false,
}: {
  rating: number;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  showValue?: boolean;
}) {
  const clamped = Math.max(0, Math.min(5, Number(rating) || 0));
  const sizeClass =
    size === 'xs'
      ? 'w-3.5 h-3.5'
      : size === 'sm'
        ? 'w-4 h-4'
        : size === 'md'
          ? 'w-5 h-5'
          : 'w-6 h-6';

  return (
    <span
      className="inline-flex items-center gap-0.5 align-middle"
      aria-label={`${clamped.toFixed(1)} out of 5 stars`}
    >
      {[1, 2, 3, 4, 5].map((star) => {
        const fillPct = Math.max(0, Math.min(100, (clamped - (star - 1)) * 100));
        return (
          <span key={star} className={`relative inline-block ${sizeClass} shrink-0`}>
            <Star
              className={`${sizeClass} text-slate-300 fill-slate-200`}
              aria-hidden="true"
            />
            {fillPct > 0 && (
              <span
                className="absolute inset-0 overflow-hidden"
                style={{ width: `${fillPct}%` }}
                aria-hidden="true"
              >
                <Star className={`${sizeClass} text-amber-500 fill-amber-400`} />
              </span>
            )}
          </span>
        );
      })}
      {showValue && (
        <span className="ml-1.5 text-xs sm:text-sm font-semibold text-slate-900 tabular">
          {clamped.toFixed(1)}
        </span>
      )}
    </span>
  );
}

const RATING_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Fair',
  3: 'Good',
  4: 'Very Good',
  5: 'Excellent',
};

export function StarInput({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  const [hovered, setHovered] = useState(0);
  const active = hovered || value;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="radiogroup"
        aria-label="Star rating"
        className="inline-flex items-center gap-1"
        onMouseLeave={() => setHovered(0)}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= active;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${star} star${star === 1 ? '' : 's'} — ${RATING_LABELS[star]}`}
              disabled={disabled}
              onMouseEnter={() => setHovered(star)}
              onClick={() => onChange(star)}
              className="p-1 rounded-md focus:outline-none focus:ring-2 focus:ring-teal-700/40 disabled:opacity-50 cursor-pointer transition-transform hover:scale-110"
            >
              <Star
                className={`w-7 h-7 transition-colors ${
                  filled ? 'text-amber-500 fill-amber-400' : 'text-slate-300 fill-slate-100'
                }`}
                aria-hidden="true"
              />
            </button>
          );
        })}
      </div>
      <span className="text-sm font-medium text-slate-700 min-w-[90px]">
        {active > 0 ? `${active}/5 · ${RATING_LABELS[active]}` : 'Select rating'}
      </span>
    </div>
  );
}

export function RatingDistributionBars({
  distribution,
  total,
}: {
  distribution: RatingDistribution;
  total: number;
}) {
  const tiers: Array<keyof RatingDistribution> = ['5', '4', '3', '2', '1'];

  return (
    <div className="flex flex-col gap-1.5 w-full">
      {tiers.map((tier) => {
        const count = Number(distribution[tier] || 0);
        const pct = total > 0 ? Math.round((count / total) * 100) : 0;
        return (
          <div key={tier} className="flex items-center gap-2.5 text-xs">
            <span className="w-8 font-medium text-slate-700 tabular shrink-0 inline-flex items-center gap-0.5">
              {tier}
              <Star className="w-3 h-3 text-amber-500 fill-amber-400" aria-hidden="true" />
            </span>
            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-400 rounded-full transition-all duration-300"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="w-12 text-right text-slate-500 tabular shrink-0">
              {count} ({pct}%)
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function formatReviewDate(iso: string): string {
  if (!iso) return '';
  const safe = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const dt = new Date(safe);
  if (Number.isNaN(dt.getTime())) return iso.slice(0, 10);
  return dt.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
