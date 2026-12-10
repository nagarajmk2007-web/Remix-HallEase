interface StatusLabelProps {
  status: string;
}

const STYLE_MAP: Record<string, string> = {
  available: 'text-green-700 bg-green-50',
  approved: 'text-green-700 bg-green-50',
  completed: 'text-green-700 bg-green-50',
  active: 'text-green-700 bg-green-50',
  pending: 'text-amber-700 bg-amber-50',
  scheduled: 'text-amber-700 bg-amber-50',
  maintenance: 'text-red-700 bg-red-50',
  rejected: 'text-red-700 bg-red-50',
  'in progress': 'text-red-700 bg-red-50',
  inactive: 'text-red-700 bg-red-50',
  'emergency booking': 'text-amber-800 bg-amber-100 border border-amber-300',
  cancelled: 'text-slate-600 bg-slate-100',
};

export function StatusLabel({ status }: StatusLabelProps) {
  const key = status.toLowerCase();
  const cls = STYLE_MAP[key] || 'text-slate-600 bg-slate-100';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap ${cls}`}
    >
      {status}
    </span>
  );
}
