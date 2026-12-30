#ifndef HALLEASE_REVIEWS_H
#define HALLEASE_REVIEWS_H

#include "common.h"
#include "sqlite3.h"
#include <stdbool.h>
#include <stddef.h>
#include <time.h>

/* Serialize a review record to JSON (includes moderation_reason only if include_moderation is true) */
void he_review_to_json(const HeHallReview *r, bool include_moderation, HeStrBuf *sb);

/* Check whether a booking's event date + end_time has passed in IST relative to now_utc */
bool he_booking_event_has_passed_ist(const char *booking_date, const char *end_time, time_t now_utc);

/* Compute live visible rating summary and 1..5 star distribution for a hall */
bool he_reviews_get_hall_summary(sqlite3 *db, int hall_id, HeRatingSummary *out);

/* Return hall reviews JSON payload (summary, distribution, visible reviews) */
int he_reviews_list_hall_json(sqlite3 *db, int hall_id, HeStrBuf *json_out,
                              char *err_msg, size_t err_size);

/* Fetch a single review by ID */
bool he_reviews_get_by_id(sqlite3 *db, int review_id, HeHallReview *out);

/* Fetch a review associated with a specific booking_id */
bool he_reviews_get_by_booking_id(sqlite3 *db, int booking_id, HeHallReview *out);

/* Customer: submit a review for a completed booking they own (deterministic now_utc variant for tests) */
int he_reviews_create_at(sqlite3 *db, int user_id, int booking_id, int rating,
                         const char *comment, time_t now_utc,
                         HeHallReview *out, char *err_msg, size_t err_size);

/* Customer: submit a review using current server time */
int he_reviews_create(sqlite3 *db, int user_id, int booking_id, int rating,
                      const char *comment, HeHallReview *out,
                      char *err_msg, size_t err_size);

/* Customer: edit their own review */
int he_reviews_update(sqlite3 *db, int user_id, int review_id, int rating,
                      const char *comment, HeHallReview *out,
                      char *err_msg, size_t err_size);

/* Customer: delete their own review */
int he_reviews_delete(sqlite3 *db, int user_id, int review_id,
                      int *hall_id_out, char *err_msg, size_t err_size);

/* Customer: list own reviews and completed bookings eligible for review */
bool he_reviews_list_customer_json(sqlite3 *db, int user_id, time_t now_utc, HeStrBuf *json_out);

/* Hall Owner: list rating summary, distribution, and reviews strictly for authorized_hall_id */
int he_reviews_list_owner_json(sqlite3 *db, int authorized_hall_id, HeStrBuf *json_out,
                               char *err_msg, size_t err_size);

/* Hall Owner: post or update an official response to a review on authorized_hall_id */
int he_reviews_owner_respond(sqlite3 *db, int authorized_hall_id, int review_id,
                             const char *response, HeHallReview *out,
                             char *err_msg, size_t err_size);

/* Admin: list overall stats, per-hall summaries, and filtered reviews across all halls */
bool he_reviews_list_admin_json(sqlite3 *db, const char *hall_code_filter, int hall_id_filter,
                                const char *status_filter, const char *search_q,
                                HeStrBuf *json_out);

/* Admin: moderate a review (Visible / Hidden / Removed) with required reason for Hide/Remove */
int he_reviews_admin_moderate(sqlite3 *db, int review_id, const char *new_status,
                              const char *reason, HeHallReview *out,
                              char *err_msg, size_t err_size);

#endif /* HALLEASE_REVIEWS_H */
