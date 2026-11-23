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

export interface Hall {
  id: number;
  name: string;
  location: string;
  capacity: number;
  price_per_hour: number;
  latitude: number;
  longitude: number;
  description: string;
  facilities: string;
  image_url: string;
  status: HallStatus;
  created_at: string;
}

export type BookingStatus = 'Pending' | 'Approved' | 'Rejected' | 'Cancelled';

export interface Booking {
  id: number;
  booking_code: string;
  hall_id: number;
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
  notes: string;
  status: BookingStatus;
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
  month: string;
  bookings: CalendarBookingSlot[];
  maintenance: CalendarMaintenanceWindow[];
}

export interface DashboardStats {
  total_halls: number;
  available_halls: number;
  total_bookings: number;
  pending_bookings: number;
  approved_bookings: number;
  rejected_bookings: number;
  cancelled_bookings: number;
  upcoming_maintenance: number;
  total_users: number;
  confirmed_revenue: number;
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

export type AppView =
  | 'halls'
  | 'hall-detail'
  | 'my-bookings'
  | 'admin-dashboard'
  | 'admin-bookings'
  | 'admin-halls'
  | 'admin-maintenance'
  | 'admin-users';
