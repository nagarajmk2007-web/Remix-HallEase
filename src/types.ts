export type UserRole = 'user' | 'admin';

export interface User {
  id: number;
  full_name: string;
  email: string;
  phone: string;
  organization: string;
  role: UserRole;
  is_active: boolean;
  booking_count: number;
  created_at: string;
}

export type HallStatus = 'Available' | 'Maintenance' | 'Inactive';

export interface HallPhoto {
  id: number;
  hall_id: number;
  file_path: string;
  caption: string;
  is_cover: boolean;
  file_size: number;
  mime_type: string;
  sort_order: number;
  created_at: string;
}

export interface Hall {
  id: number;
  hall_code?: string;
  name: string;
  location: string;
  full_address: string;
  village_or_town: string;
  city: string;
  district: string;
  state: string;
  pin_code: string;
  capacity: number;
  price_per_hour: number;
  price_per_day: number;
  latitude: number;
  longitude: number;
  description: string;
  facilities: string;
  image_url: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  status: HallStatus;
  created_at: string;
  photo_count?: number;
  avg_rating?: number;
  review_count?: number;
  is_available?: boolean;
  availability_status?: string;
}

export type HallSortOption =
  | 'default'
  | 'rating_desc'
  | 'rating_asc'
  | 'reviews_desc'
  | 'price_asc'
  | 'price_desc'
  | 'capacity_desc'
  | 'capacity_asc'
  | 'name_asc'
  | 'location_asc';

export type CapacityCategory = '' | 'small' | 'medium' | 'large';

export interface HallSearchParams {
  q: string;
  state: string;
  district: string;
  city: string;
  village: string;
  pin_code: string;
  min_price: string;
  max_price: string;
  min_rating: string;
  min_capacity: string;
  max_capacity: string;
  capacity_category: CapacityCategory;
  facilities: string[];
  event_date: string;
  available_only: boolean;
  sort: HallSortOption;
  page: number;
  limit: number;
}

export interface HallSearchResponse {
  halls: Hall[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export interface HallSuggestion {
  type: 'hall' | 'location';
  hall_id: number;
  label: string;
  sublabel: string;
  query: string;
}

export interface HallFilterOptions {
  states: string[];
  districts: string[];
  cities: string[];
  villages: string[];
}

export type BookingStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';
export type PaymentStatus = 'Pending' | 'Paid' | 'Unpaid' | 'Refunded';

export interface Booking {
  id: number;
  booking_code: string;
  hall_id: number;
  hall_code?: string;
  hall_name: string;
  hall_location: string;
  user_id: number;
  user_name: string;
  user_email: string;
  user_phone: string;
  event_title: string;
  event_type: string;
  attendees: number;
  booking_date: string;
  start_time: string;
  end_time: string;
  total_price: number;
  is_emergency: boolean;
  base_price: number;
  emergency_charge: number;
  notes: string;
  status: BookingStatus;
  payment_status?: PaymentStatus;
  admin_remarks: string;
  confirmation_code: string;
  created_at: string;
  updated_at: string;
}

export type MaintenanceStatus = 'Scheduled' | 'In Progress' | 'Completed' | 'Cancelled';

export interface Maintenance {
  id: number;
  hall_id: number;
  hall_name: string;
  hall_location: string;
  title: string;
  description: string;
  start_date: string;
  end_date: string;
  status: MaintenanceStatus;
  created_by: number;
  created_at: string;
}

export interface CalendarBookingSlot {
  booking_code: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: 'Pending' | 'Approved';
  event_title: string;
}

export interface CalendarMaintenanceWindow {
  id: number;
  title: string;
  start_date: string;
  end_date: string;
  status: MaintenanceStatus;
}

export interface CalendarData {
  hall: Hall;
  photos?: HallPhoto[];
  month: string;
  bookings: CalendarBookingSlot[];
  maintenance: CalendarMaintenanceWindow[];
}

export interface EmergencySettings {
  is_enabled: boolean;
  emergency_charge: number;
  updated_at: string;
}

export interface AvailabilityQuote {
  available: boolean;
  reason: string;
  is_emergency: boolean;
  emergency_enabled: boolean;
  is_past: boolean;
  hours_until_start: number;
  normal_price: number;
  emergency_charge: number;
  total_price: number;
  ist_now: string;
}

export interface DashboardStats {
  total_halls: number;
  available_halls: number;
  total_bookings: number;
  pending_bookings: number;
  approved_bookings: number;
  rejected_bookings: number;
  cancelled_bookings: number;
  emergency_bookings: number;
  upcoming_maintenance: number;
  total_users: number;
  confirmed_revenue: number;
  emergency_revenue: number;
}

export interface AdminProfile {
  id: number;
  user_id: number;
  full_name: string;
  email: string;
  department: string;
  designation: string;
  permissions_level: string;
  last_login_at: string;
}

export interface HallOwner {
  id: number;
  hall_id: number;
  hall_code: string;
  hall_name: string;
  hall_location: string;
  owner_name: string;
  email: string;
  phone: string;
  is_active: boolean;
  last_login_at: string;
  created_at: string;
}

export interface AdminHallOwnerRow {
  hall_id: number;
  hall_code: string;
  hall_name: string;
  hall_location: string;
  suggested_contact_name: string;
  suggested_contact_phone: string;
  suggested_contact_email: string;
  booking_count: number;
  owner: HallOwner | null;
}

export interface OwnerDashboardStats {
  total_bookings: number;
  pending_bookings: number;
  approved_bookings: number;
  rejected_bookings: number;
  cancelled_bookings: number;
  emergency_bookings: number;
  upcoming_maintenance: number;
  confirmed_revenue: number;
  pending_revenue: number;
}

export type ReviewStatus = 'Visible' | 'Hidden' | 'Removed';

export interface RatingDistribution {
  '5': number;
  '4': number;
  '3': number;
  '2': number;
  '1': number;
}

export interface HallReview {
  id: number;
  booking_id: number;
  booking_code: string;
  hall_id: number;
  hall_code: string;
  hall_name: string;
  user_id: number;
  user_name: string;
  event_title: string;
  booking_date: string;
  rating: number;
  comment: string;
  status: ReviewStatus;
  moderation_reason?: string;
  owner_response: string;
  owner_responded_at: string;
  created_at: string;
  updated_at: string;
}

export interface HallReviewsResponse {
  hall_id: number;
  hall_code: string;
  hall_name: string;
  avg_rating: number;
  review_count: number;
  distribution: RatingDistribution;
  reviews: HallReview[];
}

export interface EligibleReviewBooking {
  booking_id: number;
  booking_code: string;
  hall_id: number;
  hall_code: string;
  hall_name: string;
  event_title: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  status: string;
  has_review: boolean;
  review_id: number;
}

export interface AdminHallReviewSummary {
  hall_id: number;
  hall_code: string;
  hall_name: string;
  hall_location: string;
  avg_rating: number;
  visible_count: number;
  hidden_count: number;
  removed_count: number;
}

export interface AdminReviewsResponse {
  overall_avg_rating: number;
  total_visible_reviews: number;
  total_hidden_reviews: number;
  total_removed_reviews: number;
  hall_summaries: AdminHallReviewSummary[];
  reviews: HallReview[];
}

export type OwnerPortalTab = 'overview' | 'bookings' | 'reviews' | 'hall' | 'availability';

export type AppView =
  | 'auth-home'
  | 'halls'
  | 'hall-detail'
  | 'login'
  | 'register'
  | 'admin-login'
  | 'owner-login'
  | 'owner-dashboard'
  | 'my-bookings'
  | 'profile'
  | 'admin-dashboard'
  | 'admin-bookings'
  | 'admin-halls'
  | 'admin-owners'
  | 'admin-reviews'
  | 'admin-maintenance'
  | 'admin-users';

export interface PendingBookingIntent {
  hallId: number;
  hallName?: string;
  eventDate?: string;
  focusBooking?: boolean;
}
