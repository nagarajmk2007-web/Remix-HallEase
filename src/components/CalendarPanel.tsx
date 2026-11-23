import type { CalendarBookingSlot, CalendarMaintenanceWindow } from '../types';
import { StatusLabel } from './StatusLabel';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function shiftMonth(yyyyMm: string, delta: number): string {
  const [yStr, mStr] = yyyyMm.split('-');
  let y = parseInt(yStr, 10);
  let m = parseInt(mStr, 10) + delta;
  while (m < 1) {
    m += 12;
    y -= 1;
  }
  while (m > 12) {
    m -= 12;
    y += 1;
  }
  return `${y}-${pad2(m)}`;
}

function formatMonthLabel(yyyyMm: string): string {
  const [yStr, mStr] = yyyyMm.split('-');
  const y = parseInt(yStr, 10);
  const m = parseInt(mStr, 10) - 1;
  return `${MONTH_NAMES[m] || ''} ${y}`;
}

interface CalendarPanelProps {
  month: string;
  selectedDate: string;
  bookings: CalendarBookingSlot[];
  maintenance: CalendarMaintenanceWindow[];
  onMonthChange: (nextMonth: string) => void;
  onSelectDate: (dateStr: string) => void;
}

export function CalendarPanel({
  month,
  selectedDate,
  bookings,
  maintenance,
  onMonthChange,
  onSelectDate,
}: CalendarPanelProps) {
  const [yStr, mStr] = month.split('-');
  const year = parseInt(yStr, 10);
  const monthIndex = parseInt(mStr, 10) - 1;
  const firstWeekday = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const bookingsByDate: Record<string, CalendarBookingSlot[]> = {};
  for (const b of bookings) {
    if (!bookingsByDate[b.booking_date]) bookingsByDate[b.booking_date] = [];
    bookingsByDate[b.booking_date].push(b);
  }

  const getMaintForDate = (dateStr: string) =>
    maintenance.filter((m) => m.start_date <= dateStr && m.end_date >= dateStr);

  const selectedBookings = selectedDate ? bookingsByDate[selectedDate] || [] : [];
  const selectedMaint = selectedDate ? getMaintForDate(selectedDate) : [];

  return (
    <div>
      <div className="flex items-center justify-between gap-3 mb-3.5">
        <button
          type="button"
          onClick={() => onMonthChange(shiftMonth(month, -1))}
          className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
        >
          Prev
        </button>
        <div className="font-display text-base font-semibold text-slate-900">
          {formatMonthLabel(month)}
        </div>
        <button
          type="button"
          onClick={() => onMonthChange(shiftMonth(month, 1))}
          className="min-h-[34px] px-3 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-xs font-semibold hover:bg-slate-100 cursor-pointer"
        >
          Next
        </button>
      </div>

      <div className="flex flex-wrap gap-3.5 text-xs text-slate-500 mb-3">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs border border-slate-300 bg-white" />
          Available
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs border border-amber-500 bg-amber-100" />
          Partial Bookings
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-xs border border-red-500 bg-red-100" />
          Maintenance Block
        </span>
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {WEEKDAYS.map((w) => (
          <div key={w} className="text-center text-xs font-semibold text-slate-500 py-1.5">
            {w}
          </div>
        ))}

        {Array.from({ length: firstWeekday }).map((_, idx) => (
          <div key={`empty-${idx}`} className="min-h-[54px]" aria-hidden="true" />
        ))}

        {Array.from({ length: daysInMonth }).map((_, idx) => {
          const day = idx + 1;
          const dateStr = `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
          const dayBookings = bookingsByDate[dateStr] || [];
          const dayMaint = getMaintForDate(dateStr);
          const isSelected = selectedDate === dateStr;

          let tone = 'bg-white border-slate-200 hover:border-teal-700';
          let tag = 'Open';
          if (dayMaint.length > 0) {
            tone = 'bg-red-50 border-red-200 hover:border-teal-700';
            tag = 'Maint';
          } else if (dayBookings.length > 0) {
            tone = 'bg-amber-50 border-amber-200 hover:border-teal-700';
            tag = `${dayBookings.length} slot${dayBookings.length > 1 ? 's' : ''}`;
          }

          return (
            <button
              key={dateStr}
              type="button"
              onClick={() => onSelectDate(dateStr)}
              aria-label={`Select ${dateStr}`}
              className={`min-h-[54px] p-1.5 rounded-md border flex flex-col items-start justify-between tabular text-xs text-slate-900 transition-colors cursor-pointer ${tone} ${
                isSelected ? 'ring-2 ring-teal-700 border-teal-700' : ''
              }`}
            >
              <span>{day}</span>
              <span className="font-sans text-[10.5px] font-semibold leading-tight text-slate-700">
                {tag}
              </span>
            </button>
          );
        })}
      </div>

      {selectedDate && (
        <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col gap-2">
          <div className="text-xs font-semibold text-slate-900">
            Schedule for <span className="tabular">{selectedDate}</span>
          </div>

          {selectedMaint.map((m) => (
            <div
              key={`maint-${m.id}`}
              className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-100 rounded-md text-xs"
            >
              <span>
                <strong>Maintenance:</strong> {m.title}
              </span>
              <StatusLabel status={m.status} />
            </div>
          ))}

          {selectedBookings.map((b) => (
            <div
              key={b.booking_code}
              className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-100 rounded-md text-xs"
            >
              <span>
                <span className="tabular">
                  {b.start_time}–{b.end_time}
                </span>{' '}
                · {b.event_title}
              </span>
              <StatusLabel status={b.status} />
            </div>
          ))}

          {selectedMaint.length === 0 && selectedBookings.length === 0 && (
            <div className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-100 rounded-md text-xs">
              <span>All daytime and evening slots are open for reservation.</span>
              <StatusLabel status="Available" />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
