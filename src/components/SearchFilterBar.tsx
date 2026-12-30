import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  Building2,
  Calendar,
  Car,
  ChevronDown,
  ChevronUp,
  Loader2,
  MapPin,
  MonitorPlay,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Snowflake,
  Sparkles,
  Star,
  UtensilsCrossed,
  Volume2,
  Wifi,
  X,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { HallEaseAPI } from '../api';
import type {
  CapacityCategory,
  HallFilterOptions,
  HallSearchParams,
  HallSuggestion,
} from '../types';

export interface FacilityFilterOption {
  value: string;
  label: string;
  icon: LucideIcon;
}

export const FACILITY_FILTER_OPTIONS: FacilityFilterOption[] = [
  { value: 'Air Conditioning', label: 'Air Conditioning', icon: Snowflake },
  { value: 'Parking', label: 'Parking', icon: Car },
  { value: 'Stage', label: 'Stage', icon: MonitorPlay },
  { value: 'Catering', label: 'Catering', icon: UtensilsCrossed },
  { value: 'Generator', label: 'Generator', icon: Zap },
  { value: 'Sound System', label: 'Sound System', icon: Volume2 },
  { value: 'Decoration', label: 'Decoration', icon: Sparkles },
  { value: 'Wi-Fi', label: 'Wi-Fi', icon: Wifi },
];

const CAPACITY_CATEGORIES: Array<{
  value: CapacityCategory;
  label: string;
  range: string;
}> = [
  { value: '', label: 'All Sizes', range: 'Any' },
  { value: 'small', label: 'Small', range: '≤ 150' },
  { value: 'medium', label: 'Medium', range: '151–300' },
  { value: 'large', label: 'Large', range: '301+' },
];

const BUDGET_PRESETS: Array<{ label: string; min: string; max: string }> = [
  { label: 'Under ₹5,000', min: '', max: '5000' },
  { label: '₹5,000–₹10,000', min: '5000', max: '10000' },
  { label: '₹10,000+', min: '10000', max: '' },
];

interface SearchFilterBarProps {
  params: HallSearchParams;
  filterOptions: HallFilterOptions;
  loading: boolean;
  searchError: string;
  onSearch: (next: HallSearchParams) => void;
  onReset: () => void;
}

export function countActiveFilters(p: HallSearchParams): number {
  let count = 0;
  if (p.state) count++;
  if (p.district) count++;
  if (p.city) count++;
  if (p.village) count++;
  if (p.pin_code) count++;
  if (p.min_price) count++;
  if (p.max_price) count++;
  if (p.min_capacity) count++;
  if (p.max_capacity) count++;
  if (p.capacity_category) count++;
  if (p.facilities.length > 0) count += p.facilities.length;
  if (p.event_date) count++;
  if (p.available_only && !p.event_date) count++;
  if (p.min_rating) count++;
  return count;
}

export function SearchFilterBar({
  params,
  filterOptions,
  loading,
  searchError,
  onSearch,
  onReset,
}: SearchFilterBarProps) {
  const [draft, setDraft] = useState<HallSearchParams>(params);
  const [desktopFiltersOpen, setDesktopFiltersOpen] = useState(false);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  /* Real-time suggestion state */
  const [suggestions, setSuggestions] = useState<HallSuggestion[]>([]);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeSuggestIndex, setActiveSuggestIndex] = useState(-1);
  const searchWrapRef = useRef<HTMLDivElement>(null);
  const suggestSeqRef = useRef(0);

  useEffect(() => {
    setDraft(params);
  }, [params]);

  /* Close suggestion popover on outside click */
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
        setActiveSuggestIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  /* Debounced suggestion fetch */
  useEffect(() => {
    const trimmed = draft.q.replace(/\s+/g, ' ').trim();
    if (!trimmed) {
      setSuggestions([]);
      setSuggestLoading(false);
      return;
    }

    const seq = ++suggestSeqRef.current;
    setSuggestLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await HallEaseAPI.getSearchSuggestions(trimmed, 8);
        if (seq === suggestSeqRef.current) {
          setSuggestions(res.suggestions || []);
          setActiveSuggestIndex(-1);
        }
      } catch {
        if (seq === suggestSeqRef.current) {
          setSuggestions([]);
        }
      } finally {
        if (seq === suggestSeqRef.current) {
          setSuggestLoading(false);
        }
      }
    }, 220);

    return () => window.clearTimeout(timer);
  }, [draft.q]);

  /* Close mobile filter drawer with Escape */
  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setMobileDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileDrawerOpen]);

  const activeFilterCount = countActiveFilters(params);
  const hasAnyActive = Boolean(params.q.trim()) || activeFilterCount > 0;

  const commitSearch = (nextDraft: HallSearchParams) => {
    const cleaned: HallSearchParams = {
      ...nextDraft,
      q: nextDraft.q.replace(/\s+/g, ' ').trim(),
      village: nextDraft.village.replace(/\s+/g, ' ').trim(),
      city: nextDraft.city.replace(/\s+/g, ' ').trim(),
      pin_code: nextDraft.pin_code.trim(),
      page: 1,
    };
    setDraft(cleaned);
    setSuggestOpen(false);
    onSearch(cleaned);
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    commitSearch(draft);
  };

  const handleSelectSuggestion = (item: HallSuggestion) => {
    const next: HallSearchParams = {
      ...draft,
      q: item.query,
      page: 1,
    };
    setDraft(next);
    setSuggestOpen(false);
    setActiveSuggestIndex(-1);
    onSearch(next);
  };

  const handleClearSearchText = () => {
    const next: HallSearchParams = { ...draft, q: '', page: 1 };
    setDraft(next);
    setSuggestions([]);
    setSuggestOpen(false);
    onSearch(next);
  };

  const handleSearchKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!suggestOpen || suggestions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveSuggestIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveSuggestIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeSuggestIndex >= 0) {
      e.preventDefault();
      handleSelectSuggestion(suggestions[activeSuggestIndex]);
    } else if (e.key === 'Escape') {
      setSuggestOpen(false);
      setActiveSuggestIndex(-1);
    }
  };

  const toggleFacility = (facValue: string, autoApply: boolean) => {
    const exists = draft.facilities.includes(facValue);
    const nextFacilities = exists
      ? draft.facilities.filter((f) => f !== facValue)
      : [...draft.facilities, facValue];
    const next = { ...draft, facilities: nextFacilities, page: 1 };
    setDraft(next);
    if (autoApply) {
      onSearch(next);
    }
  };

  const applyBudgetPreset = (min: string, max: string, autoApply: boolean) => {
    const isSame = draft.min_price === min && draft.max_price === max;
    const next = {
      ...draft,
      min_price: isSame ? '' : min,
      max_price: isSame ? '' : max,
      page: 1,
    };
    setDraft(next);
    if (autoApply) {
      onSearch(next);
    }
  };

  const renderFilterSections = (autoApply: boolean) => (
    <div className="flex flex-col gap-5">
      {/* A. Location Filters */}
      <div>
        <div className="text-xs font-semibold text-slate-900 mb-2.5 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
          <span>Location</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="flt-state" className="text-xs font-medium text-slate-600">
              State
            </label>
            <select
              id="flt-state"
              value={draft.state}
              onChange={(e) => {
                const next = { ...draft, state: e.target.value, page: 1 };
                setDraft(next);
                if (autoApply) onSearch(next);
              }}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white text-slate-900"
            >
              <option value="">All States</option>
              {filterOptions.states.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="flt-district" className="text-xs font-medium text-slate-600">
              District
            </label>
            <select
              id="flt-district"
              value={draft.district}
              onChange={(e) => {
                const next = { ...draft, district: e.target.value, page: 1 };
                setDraft(next);
                if (autoApply) onSearch(next);
              }}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white text-slate-900"
            >
              <option value="">All Districts</option>
              {filterOptions.districts.map((dist) => (
                <option key={dist} value={dist}>
                  {dist}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="flt-city" className="text-xs font-medium text-slate-600">
              City or Town
            </label>
            <select
              id="flt-city"
              value={draft.city}
              onChange={(e) => {
                const next = { ...draft, city: e.target.value, page: 1 };
                setDraft(next);
                if (autoApply) onSearch(next);
              }}
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm bg-white text-slate-900"
            >
              <option value="">All Cities / Towns</option>
              {filterOptions.cities.map((ct) => (
                <option key={ct} value={ct}>
                  {ct}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="flt-village" className="text-xs font-medium text-slate-600">
              Village / Locality
            </label>
            <input
              id="flt-village"
              type="text"
              list="hallease-village-options"
              value={draft.village}
              onChange={(e) => setDraft({ ...draft, village: e.target.value })}
              placeholder="Shivajinagar, Hebbal..."
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm text-slate-900"
            />
            <datalist id="hallease-village-options">
              {filterOptions.villages.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="flt-pin" className="text-xs font-medium text-slate-600">
              PIN Code
            </label>
            <input
              id="flt-pin"
              type="text"
              inputMode="numeric"
              value={draft.pin_code}
              onChange={(e) => setDraft({ ...draft, pin_code: e.target.value })}
              placeholder="560001"
              className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular text-slate-900"
            />
          </div>
        </div>
      </div>

      {/* B & C: Price Range + Seating Capacity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pt-4 border-t border-slate-200">
        {/* Price Filter */}
        <div>
          <div className="text-xs font-semibold text-slate-900 mb-2.5">
            Budget &amp; Daily Rate (₹ / day)
          </div>
          <div className="grid grid-cols-2 gap-3 mb-2.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="flt-min-price" className="text-xs font-medium text-slate-600">
                Min Price (₹)
              </label>
              <input
                id="flt-min-price"
                type="number"
                min={0}
                step={500}
                value={draft.min_price}
                onChange={(e) => setDraft({ ...draft, min_price: e.target.value })}
                placeholder="0"
                className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="flt-max-price" className="text-xs font-medium text-slate-600">
                Max Price (₹)
              </label>
              <input
                id="flt-max-price"
                type="number"
                min={0}
                step={500}
                value={draft.max_price}
                onChange={(e) => setDraft({ ...draft, max_price: e.target.value })}
                placeholder="15000"
                className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {BUDGET_PRESETS.map((preset) => {
              const selected = draft.min_price === preset.min && draft.max_price === preset.max;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyBudgetPreset(preset.min, preset.max, autoApply)}
                  className={`min-h-[36px] px-3 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-teal-50 border-teal-700 text-teal-800 font-semibold'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Capacity Filter */}
        <div>
          <div className="text-xs font-semibold text-slate-900 mb-2.5">
            Seating Capacity &amp; Hall Size
          </div>
          <div className="grid grid-cols-2 gap-3 mb-2.5">
            <div className="flex flex-col gap-1">
              <label htmlFor="flt-min-cap" className="text-xs font-medium text-slate-600">
                Min Guests
              </label>
              <input
                id="flt-min-cap"
                type="number"
                min={0}
                step={10}
                value={draft.min_capacity}
                onChange={(e) => setDraft({ ...draft, min_capacity: e.target.value })}
                placeholder="50"
                className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="flt-max-cap" className="text-xs font-medium text-slate-600">
                Max Guests
              </label>
              <input
                id="flt-max-cap"
                type="number"
                min={0}
                step={10}
                value={draft.max_capacity}
                onChange={(e) => setDraft({ ...draft, max_capacity: e.target.value })}
                placeholder="600"
                className="min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {CAPACITY_CATEGORIES.map((cat) => {
              const selected = draft.capacity_category === cat.value;
              return (
                <button
                  key={cat.label}
                  type="button"
                  onClick={() => {
                    const next = { ...draft, capacity_category: cat.value, page: 1 };
                    setDraft(next);
                    if (autoApply) onSearch(next);
                  }}
                  className={`min-h-[38px] px-2.5 py-1.5 rounded-md border text-xs text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-teal-50 border-teal-700 text-teal-800 font-semibold'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div className="font-semibold leading-tight">{cat.label}</div>
                  <div className="text-[11px] opacity-80 tabular">{cat.range}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* D. Facilities Filter */}
      <div className="pt-4 border-t border-slate-200">
        <div className="text-xs font-semibold text-slate-900 mb-2.5">Required Facilities</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {FACILITY_FILTER_OPTIONS.map((fac) => {
            const Icon = fac.icon;
            const checked = draft.facilities.includes(fac.value);
            return (
              <label
                key={fac.value}
                className={`min-h-[44px] px-3 py-2 rounded-md border flex items-center gap-2 text-xs font-medium cursor-pointer transition-colors select-none ${
                  checked
                    ? 'bg-teal-50 border-teal-700 text-teal-900 font-semibold'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleFacility(fac.value, autoApply)}
                  className="w-4 h-4 accent-teal-700 rounded shrink-0"
                />
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${checked ? 'text-teal-700' : 'text-slate-500'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{fac.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* E. Availability Filter */}
      <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
          <div className="flex flex-col gap-1">
            <label htmlFor="flt-event-date" className="text-xs font-semibold text-slate-900">
              Check Availability for Event Date
            </label>
            <div className="relative flex items-center">
              <input
                id="flt-event-date"
                type="date"
                value={draft.event_date}
                onChange={(e) => {
                  const val = e.target.value;
                  const next = {
                    ...draft,
                    event_date: val,
                    available_only: val ? true : draft.available_only,
                    page: 1,
                  };
                  setDraft(next);
                  if (autoApply) onSearch(next);
                }}
                className="w-full min-h-[44px] sm:min-h-[38px] px-3 py-1.5 border border-slate-300 rounded-md text-sm tabular text-slate-900 bg-white"
              />
              {draft.event_date && (
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...draft, event_date: '', page: 1 };
                    setDraft(next);
                    if (autoApply) onSearch(next);
                  }}
                  aria-label="Clear event date"
                  className="ml-2 min-h-[38px] px-2.5 rounded-md border border-slate-300 text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <label className="min-h-[44px] sm:min-h-[38px] px-3 py-2 rounded-md border border-slate-300 bg-slate-50 flex items-center gap-2.5 text-xs font-medium text-slate-800 cursor-pointer self-end">
            <input
              type="checkbox"
              checked={draft.available_only || Boolean(draft.event_date)}
              disabled={Boolean(draft.event_date)}
              onChange={(e) => {
                const next = { ...draft, available_only: e.target.checked, page: 1 };
                setDraft(next);
                if (autoApply) onSearch(next);
              }}
              className="w-4 h-4 accent-teal-700 rounded shrink-0"
            />
            <span>
              Exclude booked &amp; maintenance halls
              {draft.event_date ? ' (active for selected date)' : ''}
            </span>
          </label>
        </div>
      </div>

      {/* F. Minimum Rating Filter */}
      <div className="pt-4 border-t border-slate-200">
        <div className="text-xs font-semibold text-slate-900 mb-2.5 flex items-center gap-1.5">
          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" aria-hidden="true" />
          <span>Minimum Customer Rating</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            { value: '', label: 'Any Rating' },
            { value: '4', label: '4★ & Above' },
            { value: '3', label: '3★ & Above' },
            { value: '2', label: '2★ & Above' },
          ].map((opt) => {
            const selected = draft.min_rating === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  const next = { ...draft, min_rating: opt.value, page: 1 };
                  setDraft(next);
                  if (autoApply) onSearch(next);
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-amber-50 border-amber-500 text-amber-900 font-semibold'
                    : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {opt.value && (
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" aria-hidden="true" />
                )}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <section aria-label="Smart venue search and filters" className="mb-5">
      {/* Main Search Bar */}
      <form
        onSubmit={handleFormSubmit}
        className="bg-white border border-slate-200 rounded-xl p-3 sm:p-4 shadow-xs"
      >
        <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center">
          {/* Search Input with Debounced Suggestions */}
          <div ref={searchWrapRef} className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              id="smart-hall-search"
              type="text"
              role="combobox"
              aria-expanded={suggestOpen && (suggestions.length > 0 || suggestLoading)}
              aria-autocomplete="list"
              aria-controls="hall-search-suggestions"
              value={draft.q}
              onFocus={() => {
                if (draft.q.trim().length > 0) setSuggestOpen(true);
              }}
              onChange={(e) => {
                const val = e.target.value;
                setDraft((prev) => ({ ...prev, q: val }));
                setSuggestOpen(val.trim().length > 0);
              }}
              onKeyDown={handleSearchKeyDown}
              placeholder="Search hall name, village, city, district, state, or PIN code..."
              className="w-full min-h-[44px] pl-10 pr-10 py-2 border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/15"
            />
            {draft.q && (
              <button
                type="button"
                onClick={handleClearSearchText}
                aria-label="Clear search query"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}

            {/* Suggestions Popover */}
            {suggestOpen && draft.q.trim().length > 0 && (
              <div
                id="hall-search-suggestions"
                role="listbox"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden"
              >
                {suggestLoading && suggestions.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-500 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-700" aria-hidden="true" />
                    <span>Searching venues and locations...</span>
                  </div>
                ) : suggestions.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-slate-500">
                    No instant matches. Press Search to run a full catalog lookup.
                  </div>
                ) : (
                  <ul className="divide-y divide-slate-100 max-h-[300px] overflow-y-auto">
                    {suggestions.map((s, idx) => {
                      const active = idx === activeSuggestIndex;
                      return (
                        <li key={`${s.type}-${s.hall_id}-${s.label}-${idx}`} role="option" aria-selected={active}>
                          <button
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectSuggestion(s);
                            }}
                            className={`w-full px-4 py-2.5 min-h-[44px] text-left flex items-center gap-3 transition-colors cursor-pointer ${
                              active ? 'bg-teal-50' : 'hover:bg-slate-50'
                            }`}
                          >
                            {s.type === 'hall' ? (
                              <Building2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                            ) : (
                              <MapPin className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-sm font-medium text-slate-900 truncate">
                                {s.label}
                              </div>
                              {s.sublabel && (
                                <div className="text-xs text-slate-500 truncate">{s.sublabel}</div>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Quick Event Date Picker + Buttons */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial min-w-[160px]">
              <Calendar
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                aria-label="Event date availability filter"
                type="date"
                value={draft.event_date}
                onChange={(e) => {
                  const val = e.target.value;
                  const next: HallSearchParams = {
                    ...draft,
                    event_date: val,
                    available_only: val ? true : draft.available_only,
                    page: 1,
                  };
                  setDraft(next);
                  onSearch(next);
                }}
                className="w-full min-h-[44px] pl-9 pr-2.5 py-2 border border-slate-300 rounded-lg text-xs sm:text-sm tabular text-slate-800 bg-white"
              />
            </div>

            {/* Mobile Filter Drawer Trigger (< lg) */}
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className="lg:hidden min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 text-xs sm:text-sm font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            {/* Desktop Filter Collapse Toggle (lg+) */}
            <button
              type="button"
              onClick={() => setDesktopFiltersOpen((o) => !o)}
              aria-expanded={desktopFiltersOpen}
              className={`hidden lg:inline-flex min-h-[44px] px-3.5 py-2 rounded-lg border text-sm font-semibold items-center gap-1.5 cursor-pointer transition-colors ${
                desktopFiltersOpen || activeFilterCount > 0
                  ? 'border-teal-700 bg-teal-50 text-teal-800'
                  : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
              {desktopFiltersOpen ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="submit"
              disabled={loading}
              className="min-h-[44px] px-5 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 disabled:opacity-60 inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>Search</span>
            </button>

            {hasAnyActive && (
              <button
                type="button"
                onClick={onReset}
                title="Reset search and filters"
                className="min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs sm:text-sm font-semibold hover:bg-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Desktop Expanded Advanced Filters Panel */}
        {desktopFiltersOpen && (
          <div className="hidden lg:block mt-4 pt-4 border-t border-slate-200">
            {renderFilterSections(true)}
            <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onReset}
                className="min-h-[38px] px-4 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
              >
                Clear All Filters
              </button>
              <button
                type="submit"
                className="min-h-[38px] px-4 py-1.5 rounded-md bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
              >
                Apply Filters
              </button>
            </div>
          </div>
        )}
      </form>

      {/* Active Filter Summary Strip */}
      {hasAnyActive && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 font-medium">Active:</span>
          {params.q && (
            <button
              type="button"
              onClick={handleClearSearchText}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Search: “{params.q}”</span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {params.state && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, state: '' })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>State: {params.state}</span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {params.district && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, district: '' })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>District: {params.district}</span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {params.city && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, city: '' })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>City: {params.city}</span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {params.village && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, village: '' })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Village: {params.village}</span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {params.pin_code && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, pin_code: '' })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 tabular cursor-pointer"
            >
              <span>PIN: {params.pin_code}</span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {(params.min_price || params.max_price) && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, min_price: '', max_price: '' })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 tabular cursor-pointer"
            >
              <span>
                Price: {params.min_price ? `₹${params.min_price}` : '₹0'} –{' '}
                {params.max_price ? `₹${params.max_price}` : 'Any'}/day
              </span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {(params.min_capacity || params.max_capacity || params.capacity_category) && (
            <button
              type="button"
              onClick={() =>
                commitSearch({
                  ...params,
                  min_capacity: '',
                  max_capacity: '',
                  capacity_category: '',
                })
              }
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 tabular cursor-pointer"
            >
              <span>
                Capacity:{' '}
                {params.capacity_category ? `${params.capacity_category} ` : ''}
                {params.min_capacity || params.max_capacity
                  ? `${params.min_capacity || '0'}–${params.max_capacity || 'Any'}`
                  : ''}
              </span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {params.facilities.map((fac) => (
            <button
              key={fac}
              type="button"
              onClick={() =>
                commitSearch({
                  ...params,
                  facilities: params.facilities.filter((f) => f !== fac),
                })
              }
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-teal-50 border border-teal-700/30 text-teal-900 hover:bg-teal-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>{fac}</span>
              <X className="w-3 h-3 text-teal-700" />
            </button>
          ))}
          {params.event_date && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, event_date: '', available_only: false })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-teal-50 border border-teal-700/30 text-teal-900 hover:bg-teal-100 inline-flex items-center gap-1.5 tabular cursor-pointer"
            >
              <span>Available on {params.event_date}</span>
              <X className="w-3 h-3 text-teal-700" />
            </button>
          )}
          {!params.event_date && params.available_only && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, available_only: false })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Available only</span>
              <X className="w-3 h-3 text-slate-500" />
            </button>
          )}
          {params.min_rating && (
            <button
              type="button"
              onClick={() => commitSearch({ ...params, min_rating: '' })}
              className="min-h-[30px] px-2.5 py-1 rounded-md bg-amber-50 border border-amber-400/60 text-amber-900 hover:bg-amber-100 inline-flex items-center gap-1.5 tabular cursor-pointer"
            >
              <Star className="w-3 h-3 text-amber-500 fill-amber-400" aria-hidden="true" />
              <span>{params.min_rating}+ stars</span>
              <X className="w-3 h-3 text-amber-700" />
            </button>
          )}
        </div>
      )}

      {/* Validation / Backend Error Message */}
      {searchError && (
        <div
          role="alert"
          className="mt-3 px-4 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-700"
        >
          {searchError}
        </div>
      )}

      {/* Mobile Bottom-Sheet Filter Drawer (Android Mobile Friendly) */}
      {mobileDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mobile-filters-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileDrawerOpen(false);
          }}
          className="lg:hidden fixed inset-0 z-50 bg-slate-900/55 flex items-end sm:items-center justify-center"
        >
          <div className="bg-white w-full sm:max-w-[540px] max-h-[90vh] rounded-t-2xl sm:rounded-xl flex flex-col overflow-hidden shadow-xl">
            <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
              <h2 id="mobile-filters-title" className="text-base font-semibold text-slate-900">
                Filter Community Halls
              </h2>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                aria-label="Close filter drawer"
                className="w-11 h-11 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1">{renderFilterSections(false)}</div>

            <div className="px-4 py-3 border-t border-slate-200 bg-white flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  onReset();
                }}
                className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Reset All
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileDrawerOpen(false);
                  commitSearch(draft);
                }}
                className="flex-1 min-h-[44px] px-4 py-2 rounded-lg bg-teal-700 text-white text-sm font-semibold hover:bg-teal-800 cursor-pointer"
              >
                Show Matching Halls
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
