#ifndef HALLEASE_OWNERS_H
#define HALLEASE_OWNERS_H

#include "common.h"
#include "sqlite3.h"
#include <stdbool.h>
#include <stddef.h>

/* Serialize a HallOwner record to JSON (never includes password_hash) */
void he_owner_to_json(const HeHallOwner *o, HeStrBuf *sb);

/* Admin: create or update the assigned Hall Owner account for a hall (by hall_id or hall_code) */
int he_owners_create_or_assign(sqlite3 *db, int hall_id, const char *hall_code_in,
                               const char *owner_name, const char *email, const char *phone,
                               const char *password, HeHallOwner *owner_out,
                               char *err_msg, size_t err_size);

/* Admin: list all halls along with any assigned Hall Owner account */
bool he_owners_list_all_json(sqlite3 *db, HeStrBuf *json_out);

/* Admin: reset a Hall Owner password and revoke their existing sessions */
int he_owners_reset_password(sqlite3 *db, int owner_id, const char *new_password,
                             char *err_msg, size_t err_size);

/* Admin: activate or deactivate a Hall Owner account (deactivating revokes sessions) */
int he_owners_set_active(sqlite3 *db, int owner_id, int is_active,
                         char *err_msg, size_t err_size);

/* Hall Owner login strictly via Hall ID (e.g. HALL001) + Password */
int he_owners_login(sqlite3 *db, const char *hall_code, const char *password,
                    char *token_out, size_t token_size,
                    HeHallOwner *owner_out, HeHall *hall_out,
                    char *err_msg, size_t err_size);

/* Verify an OwnerSessions token and confirm active status + live HallOwnerHalls assignment */
bool he_owners_verify_token(sqlite3 *db, const char *token, HeHallOwner *owner_out);

/* Revoke an OwnerSessions token */
bool he_owners_logout(sqlite3 *db, const char *token);

/* Defense-in-depth authorization helper confirming owner_id manages hall_id */
bool he_owners_verify_hall_access(sqlite3 *db, int owner_id, int hall_id);

/* Return Hall Owner dashboard payload (owner, hall, photos, stats) strictly for owner->hall_id */
bool he_owners_get_dashboard_json(sqlite3 *db, const HeHallOwner *owner, HeStrBuf *json_out);

/* List bookings strictly scoped to authorized_hall_id with period/date/status/search filters */
int he_owners_list_bookings_json(sqlite3 *db, int authorized_hall_id,
                                 const char *period, const char *ref_date,
                                 const char *specific_date, const char *status_filter,
                                 const char *search_q, HeStrBuf *json_out,
                                 char *err_msg, size_t err_size);

/* Owner-scoped booking status decision (Approve / Reject) with strict hall ownership check */
int he_owners_decide_booking(sqlite3 *db, int authorized_hall_id, int booking_id,
                             const char *new_status, const char *remarks,
                             HeBooking *booking_out, char *err_msg, size_t err_size);

/* Owner-scoped booking payment status update (Pending / Paid / Unpaid / Refunded) */
int he_owners_update_payment_status(sqlite3 *db, int authorized_hall_id, int booking_id,
                                    const char *payment_status, HeBooking *booking_out,
                                    char *err_msg, size_t err_size);

/* Owner-scoped maintenance list JSON strictly for authorized_hall_id */
bool he_owners_list_maintenance_json(sqlite3 *db, int authorized_hall_id, HeStrBuf *json_out);

/* Owner-scoped maintenance status check/update strictly verifying hall ownership */
int he_owners_update_maintenance_status(sqlite3 *db, int authorized_hall_id, int maint_id,
                                        const char *status, HeMaintenance *maint_out,
                                        char *err_msg, size_t err_size);

#endif /* HALLEASE_OWNERS_H */
