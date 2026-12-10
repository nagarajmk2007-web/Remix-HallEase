#ifndef HALLEASE_BOOKINGS_H
#define HALLEASE_BOOKINGS_H

#include "common.h"
#include "sqlite3.h"
#include <stdbool.h>
#include <time.h>

typedef struct {
    int http_code;
    bool available;
    char reason[256];
    bool is_emergency;
    bool emergency_enabled;
    bool is_past;
    double hours_until_start;
    double normal_price;
    double emergency_charge;
    double total_price;
    char ist_now[32];
} HeAvailabilityQuote;

/* Load and update persistent Emergency Booking Settings */
bool he_emergency_settings_get(sqlite3 *db, HeEmergencySettings *settings_out);
int he_emergency_settings_update(sqlite3 *db, bool is_enabled, double emergency_charge,
                                 HeEmergencySettings *settings_out,
                                 char *err_msg, size_t err_size);
void he_emergency_settings_to_json(const HeEmergencySettings *s, HeStrBuf *sb);

/* Evaluate IST time difference, availability, and server-verified pricing */
int he_bookings_evaluate_quote(sqlite3 *db, int hall_id, const char *booking_date,
                               const char *start_time, const char *end_time,
                               int exclude_booking_id, time_t now_utc,
                               HeAvailabilityQuote *quote_out);

/* Check availability for hall_id on booking_date [start_time, end_time) */
int he_bookings_check_availability(sqlite3 *db, int hall_id, const char *booking_date,
                                   const char *start_time, const char *end_time,
                                   int exclude_booking_id,
                                   bool *is_available_out, char *reason_out, size_t reason_size);

/* Submit a new booking request (atomic double-booking & maintenance check, server IST pricing) */
int he_bookings_create_at(sqlite3 *db, int user_id, int hall_id,
                          const char *event_title, const char *event_type,
                          int attendees, const char *booking_date,
                          const char *start_time, const char *end_time,
                          const char *notes, bool emergency_acknowledged,
                          time_t now_utc, HeBooking *booking_out,
                          char *err_msg, size_t err_size);

int he_bookings_create(sqlite3 *db, int user_id, int hall_id,
                       const char *event_title, const char *event_type,
                       int attendees, const char *booking_date,
                       const char *start_time, const char *end_time,
                       const char *notes, HeBooking *booking_out,
                       char *err_msg, size_t err_size);

/* List bookings for a specific user */
bool he_bookings_list_by_user_json(sqlite3 *db, int user_id, const char *status_filter,
                                   HeStrBuf *json_out);

/* Admin: list all bookings with optional status, hall, and emergency filter (-1=all, 1=emergency, 0=normal) */
bool he_bookings_list_all_filtered_json(sqlite3 *db, const char *status_filter, int hall_id_filter,
                                        int emergency_filter, HeStrBuf *json_out);

bool he_bookings_list_all_json(sqlite3 *db, const char *status_filter, int hall_id_filter,
                               HeStrBuf *json_out);

/* Get single booking by ID */
bool he_bookings_get_by_id(sqlite3 *db, int booking_id, HeBooking *booking_out);

/* Admin: approve or reject a booking request */
int he_bookings_admin_decide(sqlite3 *db, int booking_id, const char *new_status,
                             const char *admin_remarks, HeBooking *booking_out,
                             char *err_msg, size_t err_size);

/* User or Admin: cancel an eligible booking */
int he_bookings_cancel(sqlite3 *db, int booking_id, int actor_user_id, bool is_admin,
                       HeBooking *booking_out, char *err_msg, size_t err_size);

/* Serialize booking to JSON */
void he_booking_to_json(const HeBooking *b, HeStrBuf *sb);

#endif /* HALLEASE_BOOKINGS_H */
