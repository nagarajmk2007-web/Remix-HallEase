#ifndef HALLEASE_COMMON_H
#define HALLEASE_COMMON_H

#include <stddef.h>
#include <stdbool.h>
#include <stdint.h>

#define HE_MAX_STR 512
#define HE_MAX_TEXT 2048
#define HE_MAX_TOKEN 128
#define HE_MAX_HASH 256
#define HE_MAX_PHOTO_BYTES (5U * 1024U * 1024U)
#define HE_MAX_HALL_PHOTOS 20

typedef struct {
    int id;
    char full_name[128];
    char email[128];
    char phone[32];
    char organization[128];
    char role[16]; /* "user" or "admin" */
    int is_active;
    char created_at[32];
    int booking_count;
} HeUser;

typedef struct {
    int id;
    char hall_code[24];
    char name[128];
    char location[128];
    char full_address[256];
    char village_or_town[128];
    char city[128];
    char district[128];
    char state[128];
    char pin_code[16];
    int capacity;
    double price_per_hour;
    double price_per_day;
    double latitude;
    double longitude;
    char description[HE_MAX_TEXT];
    char facilities[HE_MAX_STR];
    char image_url[256];
    char contact_name[128];
    char contact_phone[32];
    char contact_email[128];
    char status[32]; /* "Available", "Maintenance", "Inactive" */
    char created_at[32];
    int photo_count;
    double avg_rating;
    int review_count;
} HeHall;

typedef struct {
    int id;
    int hall_id;
    char file_path[256];
    char caption[256];
    int is_cover;
    int file_size;
    char mime_type[32];
    int sort_order;
    char created_at[32];
} HeHallPhoto;

typedef struct {
    int id;
    char booking_code[32];
    int hall_id;
    char hall_code[24];
    char hall_name[128];
    char hall_location[128];
    int user_id;
    char user_name[128];
    char user_email[128];
    char user_phone[32];
    char event_title[160];
    char event_type[64];
    int attendees;
    char booking_date[16]; /* YYYY-MM-DD */
    char start_time[16];   /* HH:MM */
    char end_time[16];     /* HH:MM */
    double total_price;
    int is_emergency;
    double base_price;
    double emergency_charge;
    char notes[HE_MAX_STR];
    char status[24];       /* Pending, Approved, Rejected, Cancelled */
    char payment_status[24]; /* Pending, Paid, Unpaid, Refunded */
    char admin_remarks[HE_MAX_STR];
    char confirmation_code[32];
    char created_at[32];
    char updated_at[32];
} HeBooking;

typedef struct {
    int is_enabled;
    double emergency_charge;
    char updated_at[32];
} HeEmergencySettings;

typedef struct {
    int id;
    int hall_id;
    char hall_name[128];
    char hall_location[128];
    char title[160];
    char description[HE_MAX_STR];
    char start_date[16]; /* YYYY-MM-DD */
    char end_date[16];   /* YYYY-MM-DD */
    char status[24];     /* Scheduled, In Progress, Completed, Cancelled */
    int created_by;
    char created_at[32];
} HeMaintenance;

typedef struct {
    int total_halls;
    int available_halls;
    int total_bookings;
    int pending_bookings;
    int approved_bookings;
    int rejected_bookings;
    int cancelled_bookings;
    int emergency_bookings;
    int upcoming_maintenance;
    int total_users;
    double confirmed_revenue;
    double emergency_revenue;
} HeDashboardStats;

typedef struct {
    int id;
    int user_id;
    char full_name[128];
    char email[128];
    char department[128];
    char designation[128];
    char permissions_level[32];
    char last_login_at[32];
} HeAdminProfile;

typedef struct {
    int id;
    int hall_id;
    char hall_code[24];
    char hall_name[128];
    char hall_location[128];
    char owner_name[128];
    char email[128];
    char phone[32];
    int is_active;
    char last_login_at[32];
    char created_at[32];
} HeHallOwner;

typedef struct {
    int total_bookings;
    int pending_bookings;
    int approved_bookings;
    int rejected_bookings;
    int cancelled_bookings;
    int emergency_bookings;
    int upcoming_maintenance;
    double confirmed_revenue;
    double pending_revenue;
} HeOwnerDashboardStats;

typedef struct {
    int id;
    int booking_id;
    char booking_code[32];
    int hall_id;
    char hall_code[24];
    char hall_name[128];
    int user_id;
    char user_name[128];
    char event_title[160];
    char booking_date[16];
    int rating;
    char comment[HE_MAX_TEXT];
    char status[16]; /* Visible, Hidden, Removed */
    char moderation_reason[HE_MAX_STR];
    char owner_response[HE_MAX_TEXT];
    char owner_responded_at[32];
    char created_at[32];
    char updated_at[32];
} HeHallReview;

typedef struct {
    double avg_rating;
    int review_count;
    int star_counts[6]; /* index 1..5 */
} HeRatingSummary;

/* Dynamic string buffer for safe JSON construction */
typedef struct {
    char *data;
    size_t len;
    size_t cap;
} HeStrBuf;

void he_strbuf_init(HeStrBuf *sb, size_t initial_cap);
void he_strbuf_free(HeStrBuf *sb);
void he_strbuf_append(HeStrBuf *sb, const char *str);
void he_strbuf_appendf(HeStrBuf *sb, const char *fmt, ...);
void he_strbuf_append_json_str(HeStrBuf *sb, const char *str);

/* Safe string copy */
void he_strlcpy(char *dst, const char *src, size_t dst_size);

/* Trim leading and trailing whitespace in place */
void he_trim(char *s);

#endif /* HALLEASE_COMMON_H */
