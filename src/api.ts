import type {
  AdminProfile,
  Booking,
  CalendarData,
  DashboardStats,
  Hall,
  Maintenance,
  MaintenanceStatus,
  User,
} from './types';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token || null;
}

export function getAuthToken(): string | null {
  return authToken;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const opts: RequestInit = { method, headers };
  if (body !== undefined && body !== null) {
    headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  } else if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
    headers['Content-Type'] = 'application/json';
    opts.body = '{}';
  }

  const res = await fetch(path, opts);
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!res.ok) {
    const msg = typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

function buildQuery(params?: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        sp.set(k, String(v).trim());
      }
    }
  }
  const q = sp.toString();
  return q ? `?${q}` : '';
}

export const HallEaseAPI = {
  authStatus: () => request<{ admin_exists: boolean; user: User | null }>('GET', '/api/auth/status'),
  setupAdmin: (payload: { full_name: string; email: string; phone: string; password: string }) =>
    request<{ token: string; user: User }>('POST', '/api/auth/setup-admin', payload),
  register: (payload: {
    full_name: string;
    email: string;
    phone: string;
    organization: string;
    password: string;
  }) => request<{ token: string; user: User }>('POST', '/api/auth/register', payload),
  login: (payload: { email: string; password: string }) =>
    request<{ token: string; user: User }>('POST', '/api/auth/login', payload),
  logout: () => request<{ ok: boolean }>('POST', '/api/auth/logout'),

  listHalls: (filters?: Record<string, string | number | undefined>) =>
    request<{ halls: Hall[] }>('GET', `/api/halls${buildQuery(filters)}`),
  getHallCalendar: (id: number, month: string) =>
    request<CalendarData>('GET', `/api/halls/${encodeURIComponent(id)}/calendar${buildQuery({ month })}`),
  checkAvailability: (id: number, date: string, start: string, end: string) =>
    request<{ available: boolean; reason: string }>(
      'GET',
      `/api/halls/${encodeURIComponent(id)}/availability${buildQuery({ date, start, end })}`
    ),
  createHall: (payload: Partial<Hall>) => request<{ hall: Hall }>('POST', '/api/halls', payload),
  updateHall: (id: number, payload: Partial<Hall>) =>
    request<{ hall: Hall }>('PUT', `/api/halls/${encodeURIComponent(id)}`, payload),
  deleteHall: (id: number) => request<{ ok: boolean }>('DELETE', `/api/halls/${encodeURIComponent(id)}`),

  createBooking: (payload: {
    hall_id: number;
    event_title: string;
    event_type: string;
    attendees: number;
    booking_date: string;
    start_time: string;
    end_time: string;
    notes: string;
  }) => request<{ booking: Booking }>('POST', '/api/bookings', payload),
  myBookings: (status?: string) =>
    request<{ bookings: Booking[] }>('GET', `/api/bookings/my${buildQuery({ status })}`),
  cancelBooking: (id: number) =>
    request<{ booking: Booking }>('POST', `/api/bookings/${encodeURIComponent(id)}/cancel`),

  adminDashboard: () =>
    request<{ stats: DashboardStats; admin_profile: AdminProfile }>('GET', '/api/admin/dashboard'),
  adminBookings: (filters?: { status?: string; hall_id?: number }) =>
    request<{ bookings: Booking[] }>('GET', `/api/admin/bookings${buildQuery(filters)}`),
  adminDecideBooking: (id: number, payload: { status: 'Approved' | 'Rejected'; admin_remarks: string }) =>
    request<{ booking: Booking }>('POST', `/api/admin/bookings/${encodeURIComponent(id)}/decide`, payload),
  adminUsers: () => request<{ users: User[] }>('GET', '/api/admin/users'),
  adminSetUserActive: (id: number, isActive: boolean) =>
    request<{ ok: boolean }>('POST', `/api/admin/users/${encodeURIComponent(id)}/active`, {
      is_active: isActive,
    }),

  listMaintenance: (filters?: { hall_id?: number; status?: string }) =>
    request<{ maintenance: Maintenance[] }>('GET', `/api/maintenance${buildQuery(filters)}`),
  createMaintenance: (payload: {
    hall_id: number;
    title: string;
    start_date: string;
    end_date: string;
    description: string;
  }) => request<{ maintenance: Maintenance }>('POST', '/api/maintenance', payload),
  updateMaintenanceStatus: (id: number, status: MaintenanceStatus) =>
    request<{ maintenance: Maintenance }>('POST', `/api/maintenance/${encodeURIComponent(id)}/status`, {
      status,
    }),
};
