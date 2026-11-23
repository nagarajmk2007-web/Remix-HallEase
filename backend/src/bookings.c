#include "bookings.h"
#include "halls.h"
#include "security.h"

#include <stdio.h>
#include <string.h>

static void populate_booking_from_stmt(sqlite3_stmt *stmt, HeBooking *b) {
    memset(b, 0, sizeof(*b));
    b->id = sqlite3_column_int(stmt, 0);
    he_strlcpy(b->booking_code, (const char *)sqlite3_column_text(stmt, 1), sizeof(b->booking_code));
    b->hall_id = sqlite3_column_int(stmt, 2);
    he_strlcpy(b->hall_name, (const char *)sqlite3_column_text(stmt, 3), sizeof(b->hall_name));
    he_strlcpy(b->hall_location, (const char *)sqlite3_column_text(stmt, 4), sizeof(b->hall_location));
    b->user_id = sqlite3_column_int(stmt, 5);
    he_strlcpy(b->user_name, (const char *)sqlite3_column_text(stmt, 6), sizeof(b->user_name));
    he_strlcpy(b->user_email, (const char *)sqlite3_column_text(stmt, 7), sizeof(b->user_email));
    he_strlcpy(b->user_phone, (const char *)sqlite3_column_text(stmt, 8), sizeof(b->user_phone));
    he_strlcpy(b->event_title, (const char *)sqlite3_column_text(stmt, 9), sizeof(b->event_title));
    he_strlcpy(b->event_type, (const char *)sqlite3_column_text(stmt, 10), sizeof(b->event_type));
    b->attendees = sqlite3_column_int(stmt, 11);
    he_strlcpy(b->booking_date, (const char *)sqlite3_column_text(stmt, 12), sizeof(b->booking_date));
    he_strlcpy(b->start_time, (const char *)sqlite3_column_text(stmt, 13), sizeof(b->start_time));
    he_strlcpy(b->end_time, (const char *)sqlite3_column_text(stmt, 14), sizeof(b->end_time));
    b->total_price = sqlite3_column_double(stmt, 15);
    he_strlcpy(b->notes, (const char *)sqlite3_column_text(stmt, 16), sizeof(b->notes));
    he_strlcpy(b->status, (const char *)sqlite3_column_text(stmt, 17), sizeof(b->status));
    he_strlcpy(b->admin_remarks, (const char *)sqlite3_column_text(stmt, 18), sizeof(b->admin_remarks));
    he_strlcpy(b->confirmation_code, (const char *)sqlite3_column_text(stmt, 19), sizeof(b->confirmation_code));
    he_strlcpy(b->created_at, (const char *)sqlite3_column_text(stmt, 20), sizeof(b->created_at));
    he_strlcpy(b->updated_at, (const char *)sqlite3_column_text(stmt, 21), sizeof(b->updated_at));
}

void he_booking_to_json(const HeBooking *b, HeStrBuf *sb) {
    he_strbuf_append(sb, "{");
    he_strbuf_appendf(sb, "\"id\":%d,", b->id);
    he_strbuf_append(sb, "\"booking_code\":"); he_strbuf_append_json_str(sb, b->booking_code);
    he_strbuf_appendf(sb, ",\"hall_id\":%d,", b->hall_id);
    he_strbuf_append(sb, "\"hall_name\":"); he_strbuf_append_json_str(sb, b->hall_name);
    he_strbuf_append(sb, ",\"hall_location\":"); he_strbuf_append_json_str(sb, b->hall_location);
    he_strbuf_appendf(sb, ",\"user_id\":%d,", b->user_id);
    he_strbuf_append(sb, "\"user_name\":"); he_strbuf_append_json_str(sb, b->user_name);
    he_strbuf_append(sb, ",\"user_email\":"); he_strbuf_append_json_str(sb, b->user_email);
    he_strbuf_append(sb, ",\"user_phone\":"); he_strbuf_append_json_str(sb, b->user_phone);
    he_strbuf_append(sb, ",\"event_title\":"); he_strbuf_append_json_str(sb, b->event_title);
    he_strbuf_append(sb, ",\"event_type\":"); he_strbuf_append_json_str(sb, b->event_type);
    he_strbuf_appendf(sb, ",\"attendees\":%d,", b->attendees);
    he_strbuf_append(sb, "\"booking_date\":"); he_strbuf_append_json_str(sb, b->booking_date);
    he_strbuf_append(sb, ",\"start_time\":"); he_strbuf_append_json_str(sb, b->start_time);
    he_strbuf_append(sb, ",\"end_time\":"); he_strbuf_append_json_str(sb, b->end_time);
    he_strbuf_appendf(sb, ",\"total_price\":%.2f,", b->total_price);
    he_strbuf_append(sb, "\"notes\":"); he_strbuf_append_json_str(sb, b->notes);
    he_strbuf_append(sb, ",\"status\":"); he_strbuf_append_json_str(sb, b->status);
    he_strbuf_append(sb, ",\"admin_remarks\":"); he_strbuf_append_json_str(sb, b->admin_remarks);
    he_strbuf_append(sb, ",\"confirmation_code\":"); he_strbuf_append_json_str(sb, b->confirmation_code);
    he_strbuf_append(sb, ",\"created_at\":"); he_strbuf_append_json_str(sb, b->created_at);
    he_strbuf_append(sb, ",\"updated_at\":"); he_strbuf_append_json_str(sb, b->updated_at);
    he_strbuf_append(sb, "}");
}

int he_bookings_check_availability(sqlite3 *db, int hall_id, const char *booking_date,
                                   const char *start_time, const char *end_time,
                                   int exclude_booking_id,
                                   bool *is_available_out, char *reason_out, size_t reason_size) {
    if (is_available_out) *is_available_out = false;

    HeHall hall;
    if (!he_halls_get_by_id(db, hall_id, &hall)) {
        he_strlcpy(reason_out, "Community hall not found.", reason_size);
        return 404;
    }
    if (!he_validate_date(booking_date)) {
        he_strlcpy(reason_out, "Invalid booking date format (expected YYYY-MM-DD).", reason_size);
        return 400;
    }
    int start_min = he_time_to_minutes(start_time);
    int end_min = he_time_to_minutes(end_time);
    if (start_min < 0 || end_min < 0 || end_min <= start_min) {
        he_strlcpy(reason_out, "End time must be after start time in HH:MM format.", reason_size);
        return 400;
    }
    if (end_min - start_min < 60) {
        he_strlcpy(reason_out, "Minimum booking duration is 1 hour (60 minutes).", reason_size);
        return 400;
    }

    if (strcmp(hall.status, "Available") != 0) {
        snprintf(reason_out, reason_size, "Hall is currently marked as %s and cannot accept new bookings.", hall.status);
        return 200;
    }

    /* Check scheduled/active maintenance overlapping booking_date */
    const char *sql_m =
        "SELECT title, start_date, end_date FROM Maintenance "
        "WHERE hall_id = ? AND status IN ('Scheduled', 'In Progress') "
        "  AND start_date <= ? AND end_date >= ? LIMIT 1;";
    sqlite3_stmt *stm = NULL;
    if (sqlite3_prepare_v2(db, sql_m, -1, &stm, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stm, 1, hall_id);
        sqlite3_bind_text(stm, 2, booking_date, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stm, 3, booking_date, -1, SQLITE_TRANSIENT);
        if (sqlite3_step(stm) == SQLITE_ROW) {
            const char *m_title = (const char *)sqlite3_column_text(stm, 0);
            const char *m_s = (const char *)sqlite3_column_text(stm, 1);
            const char *m_e = (const char *)sqlite3_column_text(stm, 2);
            snprintf(reason_out, reason_size,
                     "Unavailable due to scheduled maintenance: %s (%s to %s).",
                     m_title ? m_title : "Maintenance", m_s ? m_s : "", m_e ? m_e : "");
            sqlite3_finalize(stm);
            return 200;
        }
        sqlite3_finalize(stm);
    }

    /* Check overlapping Pending or Approved bookings */
    const char *sql_b =
        "SELECT booking_code, start_time, end_time, status FROM Bookings "
        "WHERE hall_id = ? AND booking_date = ? AND id != ? "
        "  AND status IN ('Pending', 'Approved') "
        "  AND NOT (end_time <= ? OR start_time >= ?) LIMIT 1;";
    sqlite3_stmt *stb = NULL;
    if (sqlite3_prepare_v2(db, sql_b, -1, &stb, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stb, 1, hall_id);
        sqlite3_bind_text(stb, 2, booking_date, -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(stb, 3, exclude_booking_id);
        sqlite3_bind_text(stb, 4, start_time, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stb, 5, end_time, -1, SQLITE_TRANSIENT);
        if (sqlite3_step(stb) == SQLITE_ROW) {
            const char *b_code = (const char *)sqlite3_column_text(stb, 0);
            const char *b_st = (const char *)sqlite3_column_text(stb, 1);
            const char *b_et = (const char *)sqlite3_column_text(stb, 2);
            const char *b_status = (const char *)sqlite3_column_text(stb, 3);
            snprintf(reason_out, reason_size,
                     "Time slot overlaps an existing %s reservation (%s: %s - %s).",
                     b_status ? b_status : "active",
                     b_code ? b_code : "", b_st ? b_st : "", b_et ? b_et : "");
            sqlite3_finalize(stb);
            return 200;
        }
        sqlite3_finalize(stb);
    }

    if (is_available_out) *is_available_out = true;
    he_strlcpy(reason_out, "Hall is available for the requested date and time slot.", reason_size);
    return 200;
}

int he_bookings_create(sqlite3 *db, int user_id, int hall_id,
                       const char *event_title, const char *event_type,
                       int attendees, const char *booking_date,
                       const char *start_time, const char *end_time,
                       const char *notes, HeBooking *booking_out,
                       char *err_msg, size_t err_size) {
    if (user_id <= 0 || hall_id <= 0) {
        he_strlcpy(err_msg, "Valid user and hall are required.", err_size);
        return 400;
    }
    if (!he_validate_nonempty(event_title, 3, 150)) {
        he_strlcpy(err_msg, "Event title must be between 3 and 150 characters.", err_size);
        return 400;
    }
    if (attendees <= 0) {
        he_strlcpy(err_msg, "Expected attendees must be at least 1.", err_size);
        return 400;
    }

    HeHall hall;
    if (!he_halls_get_by_id(db, hall_id, &hall)) {
        he_strlcpy(err_msg, "Selected community hall does not exist.", err_size);
        return 404;
    }
    if (attendees > hall.capacity) {
        snprintf(err_msg, err_size, "Attendees (%d) exceed hall maximum capacity of %d guests.",
                 attendees, hall.capacity);
        return 400;
    }

    int start_min = he_time_to_minutes(start_time);
    int end_min = he_time_to_minutes(end_time);
    if (!he_validate_date(booking_date) || start_min < 0 || end_min < 0 || end_min <= start_min) {
        he_strlcpy(err_msg, "Please provide a valid date and time range (end time after start time).", err_size);
        return 400;
    }
    if (end_min - start_min < 60) {
        he_strlcpy(err_msg, "Minimum booking duration is 1 hour.", err_size);
        return 400;
    }

    double duration_hours = (double)(end_min - start_min) / 60.0;
    double total_price = duration_hours * hall.price_per_hour;

    char code[32];
    if (!he_generate_code("HE", code, sizeof(code))) {
        he_strlcpy(err_msg, "Failed to generate booking reference code.", err_size);
        return 500;
    }

    /* Atomic transaction to prevent concurrent double-booking */
    if (sqlite3_exec(db, "BEGIN IMMEDIATE;", NULL, NULL, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Could not acquire booking transaction lock.", err_size);
        return 503;
    }

    bool avail = false;
    char reason[256] = {0};
    int chk_code = he_bookings_check_availability(db, hall_id, booking_date, start_time, end_time,
                                                  0, &avail, reason, sizeof(reason));
    if (chk_code != 200 || !avail) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, reason, err_size);
        return (chk_code == 200) ? 409 : chk_code;
    }

    const char *sql_ins =
        "INSERT INTO Bookings "
        "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending');";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql_ins, -1, &stmt, NULL) != SQLITE_OK) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Database error creating booking.", err_size);
        return 500;
    }

    sqlite3_bind_text(stmt, 1, code, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 2, hall_id);
    sqlite3_bind_int(stmt, 3, user_id);
    sqlite3_bind_text(stmt, 4, event_title, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, (event_type && strlen(event_type) > 0) ? event_type : "Community Gathering", -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 6, attendees);
    sqlite3_bind_text(stmt, 7, booking_date, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 8, start_time, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 9, end_time, -1, SQLITE_TRANSIENT);
    sqlite3_bind_double(stmt, 10, total_price);
    sqlite3_bind_text(stmt, 11, notes ? notes : "", -1, SQLITE_TRANSIENT);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Failed to save booking request.", err_size);
        return 500;
    }

    int new_id = (int)sqlite3_last_insert_rowid(db);
    sqlite3_exec(db, "COMMIT;", NULL, NULL, NULL);

    if (booking_out) {
        he_bookings_get_by_id(db, new_id, booking_out);
    }
    return 201;
}

static const char *BOOKING_SELECT_PREFIX =
    "SELECT b.id, b.booking_code, b.hall_id, h.name, h.location, "
    "       b.user_id, u.full_name, u.email, u.phone, "
    "       b.event_title, b.event_type, b.attendees, b.booking_date, "
    "       b.start_time, b.end_time, b.total_price, b.notes, b.status, "
    "       b.admin_remarks, b.confirmation_code, b.created_at, b.updated_at "
    "FROM Bookings b "
    "JOIN Halls h ON h.id = b.hall_id "
    "JOIN Users u ON u.id = b.user_id ";

bool he_bookings_get_by_id(sqlite3 *db, int booking_id, HeBooking *booking_out) {
    char sql[1024];
    snprintf(sql, sizeof(sql), "%s WHERE b.id = ? LIMIT 1;", BOOKING_SELECT_PREFIX);
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, booking_id);

    bool found = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (booking_out) populate_booking_from_stmt(stmt, booking_out);
        found = true;
    }
    sqlite3_finalize(stmt);
    return found;
}

bool he_bookings_list_by_user_json(sqlite3 *db, int user_id, const char *status_filter,
                                   HeStrBuf *json_out) {
    char sql[1024];
    snprintf(sql, sizeof(sql),
             "%s WHERE b.user_id = ?1 AND (?2 = '' OR b.status = ?2) "
             "ORDER BY b.booking_date DESC, b.created_at DESC;",
             BOOKING_SELECT_PREFIX);
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, user_id);
    sqlite3_bind_text(stmt, 2, status_filter ? status_filter : "", -1, SQLITE_TRANSIENT);

    he_strbuf_append(json_out, "[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        HeBooking b;
        populate_booking_from_stmt(stmt, &b);
        if (!first) he_strbuf_append(json_out, ",");
        first = false;
        he_booking_to_json(&b, json_out);
    }
    he_strbuf_append(json_out, "]");
    sqlite3_finalize(stmt);
    return true;
}

bool he_bookings_list_all_json(sqlite3 *db, const char *status_filter, int hall_id_filter,
                               HeStrBuf *json_out) {
    char sql[1024];
    snprintf(sql, sizeof(sql),
             "%s WHERE (?1 = '' OR b.status = ?1) AND (?2 <= 0 OR b.hall_id = ?2) "
             "ORDER BY CASE WHEN b.status = 'Pending' THEN 0 ELSE 1 END, b.booking_date ASC, b.start_time ASC;",
             BOOKING_SELECT_PREFIX);
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_text(stmt, 1, status_filter ? status_filter : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 2, hall_id_filter);

    he_strbuf_append(json_out, "[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        HeBooking b;
        populate_booking_from_stmt(stmt, &b);
        if (!first) he_strbuf_append(json_out, ",");
        first = false;
        he_booking_to_json(&b, json_out);
    }
    he_strbuf_append(json_out, "]");
    sqlite3_finalize(stmt);
    return true;
}

int he_bookings_admin_decide(sqlite3 *db, int booking_id, const char *new_status,
                             const char *admin_remarks, HeBooking *booking_out,
                             char *err_msg, size_t err_size) {
    if (!new_status || (strcmp(new_status, "Approved") != 0 && strcmp(new_status, "Rejected") != 0)) {
        he_strlcpy(err_msg, "Decision status must be Approved or Rejected.", err_size);
        return 400;
    }

    if (sqlite3_exec(db, "BEGIN IMMEDIATE;", NULL, NULL, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database busy, please retry.", err_size);
        return 503;
    }

    HeBooking b;
    if (!he_bookings_get_by_id(db, booking_id, &b)) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Booking record not found.", err_size);
        return 404;
    }
    if (strcmp(b.status, "Cancelled") == 0) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Cannot decide on a booking that was already cancelled.", err_size);
        return 409;
    }

    char conf_code[32] = "";
    if (strcmp(new_status, "Approved") == 0) {
        bool avail = false;
        char reason[256] = {0};
        int chk = he_bookings_check_availability(db, b.hall_id, b.booking_date, b.start_time, b.end_time,
                                                 b.id, &avail, reason, sizeof(reason));
        if (chk != 200 || !avail) {
            sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
            he_strlcpy(err_msg, reason, err_size);
            return 409;
        }
        if (strlen(b.confirmation_code) > 0) {
            he_strlcpy(conf_code, b.confirmation_code, sizeof(conf_code));
        } else {
            he_generate_code("CONF", conf_code, sizeof(conf_code));
        }
    }

    const char *sql_upd =
        "UPDATE Bookings SET status = ?, admin_remarks = ?, confirmation_code = ?, updated_at = datetime('now') "
        "WHERE id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql_upd, -1, &stmt, NULL) != SQLITE_OK) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Database error updating booking.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, new_status, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, admin_remarks ? admin_remarks : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, conf_code, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 4, booking_id);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Failed to update booking decision.", err_size);
        return 500;
    }

    sqlite3_exec(db, "COMMIT;", NULL, NULL, NULL);
    if (booking_out) he_bookings_get_by_id(db, booking_id, booking_out);
    return 200;
}

int he_bookings_cancel(sqlite3 *db, int booking_id, int actor_user_id, bool is_admin,
                       HeBooking *booking_out, char *err_msg, size_t err_size) {
    HeBooking b;
    if (!he_bookings_get_by_id(db, booking_id, &b)) {
        he_strlcpy(err_msg, "Booking not found.", err_size);
        return 404;
    }
    if (!is_admin && b.user_id != actor_user_id) {
        he_strlcpy(err_msg, "You do not have permission to cancel this booking.", err_size);
        return 403;
    }
    if (strcmp(b.status, "Rejected") == 0 || strcmp(b.status, "Cancelled") == 0) {
        snprintf(err_msg, err_size, "Booking is already %s and cannot be cancelled.", b.status);
        return 409;
    }

    const char *sql =
        "UPDATE Bookings SET status = 'Cancelled', updated_at = datetime('now') WHERE id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error cancelling booking.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, booking_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Failed to cancel booking.", err_size);
        return 500;
    }

    if (booking_out) he_bookings_get_by_id(db, booking_id, booking_out);
    return 200;
}
