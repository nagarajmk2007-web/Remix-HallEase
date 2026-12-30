import type {
  AdminHallOwnerRow,
  AdminProfile,
  AdminReviewsResponse,
  AvailabilityQuote,
  Booking,
  CalendarData,
  DashboardStats,
  EligibleReviewBooking,
  EmergencySettings,
  Hall,
  HallFilterOptions,
  HallOwner,
  HallPhoto,
  HallReview,
  HallReviewsResponse,
  HallSearchParams,
  HallSearchResponse,
  HallSuggestion,
  Maintenance,
  MaintenanceStatus,
  OwnerDashboardStats,
  PaymentStatus,
  ReviewStatus,
  User,
} from './types';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token || null;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'X-Requested-With': 'HallEase-SPA',
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const opts: RequestInit = { method, headers, credentials: 'same-origin' };
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined && body !== null) {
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
    throw new ApiError(msg, res.status);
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
  authStatus: () =>
    request<{ admin_exists: boolean; user: User | null; owner: HallOwner | null }>(
      'GET',
      '/api/auth/status'
    ),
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
  adminLogin: (payload: { email: string; password: string }) =>
    request<{ token: string; user: User }>('POST', '/api/auth/admin/login', payload),
  ownerLogin: (payload: { hall_id: string; password: string }) =>
    request<{ token: string; owner: HallOwner; hall: Hall }>('POST', '/api/auth/owner/login', payload),
  adminForgotPassword: (payload: { email: string }) =>
    request<{ ok: boolean; email_delivery_configured: boolean; message: string }>(
      'POST',
      '/api/auth/admin/forgot-password',
      payload
    ),
  logout: () => request<{ ok: boolean }>('POST', '/api/auth/logout'),
  getMe: () => request<{ user: User }>('GET', '/api/auth/me'),
  updateProfile: (payload: { full_name: string; phone: string; organization: string }) =>
    request<{ user: User }>('PUT', '/api/auth/profile', payload),

  listHalls: (filters?: Record<string, string | number | undefined>) =>
    request<{ halls: Hall[] }>('GET', `/api/halls${buildQuery(filters)}`),
  searchHalls: (params: Partial<HallSearchParams>) =>
    request<HallSearchResponse>(
      'GET',
      `/api/halls/search${buildQuery({
        q: params.q,
        state: params.state,
        district: params.district,
        city: params.city,
        village: params.village,
        pin_code: params.pin_code,
        min_price: params.min_price,
        max_price: params.max_price,
        min_rating: params.min_rating,
        min_capacity: params.min_capacity,
        max_capacity: params.max_capacity,
        capacity_category: params.capacity_category,
        facilities:
          params.facilities && params.facilities.length > 0
            ? params.facilities.join(',')
            : undefined,
        event_date: params.event_date,
        available_only: params.available_only ? 'true' : undefined,
        sort: params.sort && params.sort !== 'default' ? params.sort : undefined,
        page: params.page,
        limit: params.limit,
      })}`
    ),
  getSearchSuggestions: (q: string, limit = 8) =>
    request<{ suggestions: HallSuggestion[] }>(
      'GET',
      `/api/halls/suggestions${buildQuery({ q, limit })}`
    ),
  getFilterOptions: () => request<HallFilterOptions>('GET', '/api/halls/filter-options'),
  getHallDetails: (id: number) =>
    request<{ hall: Hall; photos: HallPhoto[] }>('GET', `/api/halls/${encodeURIComponent(id)}`),
  getHallCalendar: (id: number, month: string) =>
    request<CalendarData>('GET', `/api/halls/${encodeURIComponent(id)}/calendar${buildQuery({ month })}`),
  checkAvailability: (id: number, date: string, start: string, end: string) =>
    request<AvailabilityQuote>(
      'GET',
      `/api/halls/${encodeURIComponent(id)}/availability${buildQuery({ date, start, end })}`
    ),
  createHall: (payload: Partial<Hall>) => request<{ hall: Hall }>('POST', '/api/halls', payload),
  updateHall: (id: number, payload: Partial<Hall>) =>
    request<{ hall: Hall }>('PUT', `/api/halls/${encodeURIComponent(id)}`, payload),
  updateHallLocation: (id: number, payload: Partial<Hall>) =>
    request<{ hall: Hall }>('PUT', `/api/halls/${encodeURIComponent(id)}/location`, payload),
  deleteHall: (id: number) => request<{ ok: boolean }>('DELETE', `/api/halls/${encodeURIComponent(id)}`),

  getHallPhotos: (hallId: number) =>
    request<{ hall: Hall; photos: HallPhoto[] }>(
      'GET',
      `/api/halls/${encodeURIComponent(hallId)}/photos`
    ),
  uploadHallPhotos: (hallId: number, formData: FormData) =>
    request<{ uploaded: HallPhoto[]; hall: Hall; photos: HallPhoto[] }>(
      'POST',
      `/api/halls/${encodeURIComponent(hallId)}/photos`,
      formData
    ),
  replaceHallPhoto: (hallId: number, photoId: number, formData: FormData) =>
    request<{ photo: HallPhoto; hall: Hall; photos: HallPhoto[] }>(
      'POST',
      `/api/halls/${encodeURIComponent(hallId)}/photos/${encodeURIComponent(photoId)}/replace`,
      formData
    ),
  setCoverPhoto: (hallId: number, photoId: number) =>
    request<{ photo: HallPhoto; hall: Hall; photos: HallPhoto[] }>(
      'POST',
      `/api/halls/${encodeURIComponent(hallId)}/photos/${encodeURIComponent(photoId)}/cover`
    ),
  deleteHallPhoto: (hallId: number, photoId: number) =>
    request<{ ok: boolean; hall: Hall; photos: HallPhoto[] }>(
      'DELETE',
      `/api/halls/${encodeURIComponent(hallId)}/photos/${encodeURIComponent(photoId)}`
    ),

  getEmergencySettings: () =>
    request<{ settings: EmergencySettings }>('GET', '/api/emergency-settings'),
  createBooking: (payload: {
    hall_id: number;
    event_title: string;
    event_type: string;
    attendees: number;
    booking_date: string;
    start_time: string;
    end_time: string;
    notes: string;
    emergency_acknowledged?: boolean;
  }) => request<{ booking: Booking }>('POST', '/api/bookings', payload),
  myBookings: (status?: string) =>
    request<{ bookings: Booking[] }>('GET', `/api/bookings/my${buildQuery({ status })}`),
  cancelBooking: (id: number) =>
    request<{ booking: Booking }>('POST', `/api/bookings/${encodeURIComponent(id)}/cancel`),

  adminDashboard: () =>
    request<{
      stats: DashboardStats;
      admin_profile: AdminProfile;
      emergency_settings: EmergencySettings;
    }>('GET', '/api/admin/dashboard'),
  adminUpdateEmergencySettings: (payload: { is_enabled: boolean; emergency_charge: number }) =>
    request<{ settings: EmergencySettings }>('PUT', '/api/admin/emergency-settings', payload),
  adminBookings: (filters?: { status?: string; hall_id?: number; emergency?: 'only' | 'normal' | '' }) =>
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

  /* Admin: Hall Owner Accounts */
  adminListOwners: () => request<{ halls: AdminHallOwnerRow[] }>('GET', '/api/admin/owners'),
  adminAssignOwner: (payload: {
    hall_id: number;
    hall_code?: string;
    owner_name: string;
    email: string;
    phone: string;
    password: string;
  }) => request<{ owner: HallOwner }>('POST', '/api/admin/owners', payload),
  adminResetOwnerPassword: (ownerId: number, password: string) =>
    request<{ ok: boolean }>('PUT', `/api/admin/owners/${encodeURIComponent(ownerId)}/password`, {
      password,
    }),
  adminSetOwnerActive: (ownerId: number, isActive: boolean) =>
    request<{ ok: boolean }>('POST', `/api/admin/owners/${encodeURIComponent(ownerId)}/active`, {
      is_active: isActive,
    }),

  /* Hall Owner Portal (Strictly scoped server-side to authenticated owner's assigned hall) */
  ownerDashboard: () =>
    request<{
      owner: HallOwner;
      hall: Hall;
      photos: HallPhoto[];
      stats: OwnerDashboardStats;
    }>('GET', '/api/owner/dashboard'),
  ownerBookings: (filters?: {
    period?: 'all' | 'daily' | 'weekly' | 'monthly';
    ref_date?: string;
    date?: string;
    status?: string;
    q?: string;
  }) =>
    request<{ hall_code: string; bookings: Booking[] }>(
      'GET',
      `/api/owner/bookings${buildQuery(filters)}`
    ),
  ownerDecideBooking: (
    id: number,
    payload: { status: 'Approved' | 'Rejected'; admin_remarks: string }
  ) =>
    request<{ booking: Booking }>(
      'POST',
      `/api/owner/bookings/${encodeURIComponent(id)}/decide`,
      payload
    ),
  ownerUpdatePaymentStatus: (id: number, paymentStatus: PaymentStatus) =>
    request<{ booking: Booking }>(
      'POST',
      `/api/owner/bookings/${encodeURIComponent(id)}/payment-status`,
      { payment_status: paymentStatus }
    ),
  ownerGetHall: () => request<{ hall: Hall; photos: HallPhoto[] }>('GET', '/api/owner/hall'),
  ownerUpdateHall: (payload: Partial<Hall>) =>
    request<{ hall: Hall }>('PUT', '/api/owner/hall', payload),
  ownerUpdateHallLocation: (payload: Partial<Hall>) =>
    request<{ hall: Hall }>('PUT', '/api/owner/hall/location', payload),
  ownerGetPhotos: () =>
    request<{ hall: Hall; photos: HallPhoto[] }>('GET', '/api/owner/hall/photos'),
  ownerUploadPhotos: (formData: FormData) =>
    request<{ uploaded: HallPhoto[]; hall: Hall; photos: HallPhoto[] }>(
      'POST',
      '/api/owner/hall/photos',
      formData
    ),
  ownerReplacePhoto: (photoId: number, formData: FormData) =>
    request<{ photo: HallPhoto; hall: Hall; photos: HallPhoto[] }>(
      'POST',
      `/api/owner/hall/photos/${encodeURIComponent(photoId)}/replace`,
      formData
    ),
  ownerSetCoverPhoto: (photoId: number) =>
    request<{ photo: HallPhoto; hall: Hall; photos: HallPhoto[] }>(
      'POST',
      `/api/owner/hall/photos/${encodeURIComponent(photoId)}/cover`
    ),
  ownerDeletePhoto: (photoId: number) =>
    request<{ ok: boolean; hall: Hall; photos: HallPhoto[] }>(
      'DELETE',
      `/api/owner/hall/photos/${encodeURIComponent(photoId)}`
    ),
  ownerListMaintenance: () =>
    request<{ maintenance: Maintenance[] }>('GET', '/api/owner/maintenance'),
  ownerCreateMaintenance: (payload: {
    title: string;
    start_date: string;
    end_date: string;
    description: string;
  }) => request<{ maintenance: Maintenance }>('POST', '/api/owner/maintenance', payload),
  ownerUpdateMaintenanceStatus: (id: number, status: MaintenanceStatus) =>
    request<{ maintenance: Maintenance }>(
      'POST',
      `/api/owner/maintenance/${encodeURIComponent(id)}/status`,
      { status }
    ),

  /* Hall Ratings & Reviews APIs */
  getHallReviews: (hallId: number) =>
    request<HallReviewsResponse>('GET', `/api/halls/${encodeURIComponent(hallId)}/reviews`),
  getMyReviews: () =>
    request<{ reviews: HallReview[]; eligible_bookings: EligibleReviewBooking[] }>(
      'GET',
      '/api/reviews/my'
    ),
  createReview: (payload: { booking_id: number; rating: number; comment: string }) =>
    request<{ review: HallReview; avg_rating: number; review_count: number }>(
      'POST',
      '/api/reviews',
      payload
    ),
  updateReview: (reviewId: number, payload: { rating: number; comment: string }) =>
    request<{ review: HallReview; avg_rating: number; review_count: number }>(
      'PUT',
      `/api/reviews/${encodeURIComponent(reviewId)}`,
      payload
    ),
  deleteReview: (reviewId: number) =>
    request<{ ok: boolean; avg_rating: number; review_count: number }>(
      'DELETE',
      `/api/reviews/${encodeURIComponent(reviewId)}`
    ),
  ownerReviews: () => request<HallReviewsResponse>('GET', '/api/owner/reviews'),
  ownerRespondReview: (reviewId: number, response: string) =>
    request<{ review: HallReview }>(
      'POST',
      `/api/owner/reviews/${encodeURIComponent(reviewId)}/response`,
      { response }
    ),
  adminReviews: (filters?: {
    hall_code?: string;
    hall_id?: number;
    status?: ReviewStatus | '';
    q?: string;
  }) => request<AdminReviewsResponse>('GET', `/api/admin/reviews${buildQuery(filters)}`),
  adminModerateReview: (reviewId: number, payload: { status: ReviewStatus; reason: string }) =>
    request<{ review: HallReview }>(
      'POST',
      `/api/admin/reviews/${encodeURIComponent(reviewId)}/moderate`,
      payload
    ),
};
