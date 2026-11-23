#ifndef HALLEASE_COMMON_H
#define HALLEASE_COMMON_H

#include <stddef.h>
#include <stdbool.h>
#include <stdint.h>

#define HE_MAX_STR 512
#define HE_MAX_TEXT 2048
#define HE_MAX_TOKEN 128
#define HE_MAX_HASH 256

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
    char name[128];
    char location[128];
    int capacity;
    double price_per_hour;
    double latitude;
    double longitude;
    char description[HE_MAX_TEXT];
    char facilities[HE_MAX_STR];
    char image_url[256];
    char status[32]; /* "Available", "Maintenance", "Inactive" */
    char created_at[32];
} HeHall;

typedef struct {
    int id;
    char booking_code[32];
    int hall_id;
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
    char notes[HE_MAX_STR];
    char status[24];       /* Pending, Approved, Rejected, Cancelled */
    char admin_remarks[HE_MAX_STR];
    char confirmation_code[32];
    char created_at[32];
    char updated_at[32];
} HeBooking;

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
    int upcoming_maintenance;
    int total_users;
    double confirmed_revenue;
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
