#include "reviews.h"
#include "bookings.h"
#include "halls.h"
#include "security.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>

#define IST_OFFSET_SECONDS 19800 /* UTC + 05:30 */

#define REVIEW_SELECT_COLS \
    "r.id, r.booking_id, b.booking_code, r.hall_id, h.hall_code, h.name, " \
    "r.user_id, u.full_name, b.event_title, b.booking_date, " \
    "r.rating, r.comment, r.status, r.moderation_reason, " \
    "r.owner_response, r.owner_responded_at, r.created_at, r.updated_at"

#define REVIEW_FROM_JOIN \
    "FROM HallReviews r " \
    "JOIN Bookings b ON b.id = r.booking_id " \
    "JOIN Halls h ON h.id = r.hall_id " \
    "JOIN Users u ON u.id = r.user_id "

static void copy_col_text(sqlite3_stmt *stmt, int col, char *dst, size_t dst_size) {
    const unsigned char *txt = sqlite3_column_text(stmt, col);
    he_strlcpy(dst, txt ? (const char *)txt : "", dst_size);
}

static void populate_review_from_stmt(sqlite3_stmt *stmt, HeHallReview *r) {
    memset(r, 0, sizeof(*r));
    r->id = sqlite3_column_int(stmt, 0);
    r->booking_id = sqlite3_column_int(stmt, 1);
    copy_col_text(stmt, 2, r->booking_code, sizeof(r->booking_code));
    r->hall_id = sqlite3_column_int(stmt, 3);
    copy_col_text(stmt, 4, r->hall_code, sizeof(r->hall_code));
    if (r->hall_code[0] == '\0' && r->hall_id > 0) {
        snprintf(r->hall_code, sizeof(r->hall_code), "HALL%03d", r->hall_id);
    }
    copy_col_text(stmt, 5, r->hall_name, sizeof(r->hall_name));
    r->user_id = sqlite3_column_int(stmt, 6);
    copy_col_text(stmt, 7, r->user_name, sizeof(r->user_name));
    copy_col_text(stmt, 8, r->event_title, sizeof(r->event_title));
    copy_col_text(stmt, 9, r->booking_date, sizeof(r->booking_date));
    r->rating = sqlite3_column_int(stmt, 10);
    copy_col_text(stmt, 11, r->comment, sizeof(r->comment));
    copy_col_text(stmt, 12, r->status, sizeof(r->status));
    copy_col_text(stmt, 13, r->moderation_reason, sizeof(r->moderation_reason));
    copy_col_text(stmt, 14, r->owner_response, sizeof(r->owner_response));
    copy_col_text(stmt, 15, r->owner_responded_at, sizeof(r->owner_responded_at));
    copy_col_text(stmt, 16, r->created_at, sizeof(r->created_at));
    copy_col_text(stmt, 17, r->updated_at, sizeof(r->updated_at));
}

static void escape_like_term(const char *src, char *dst, size_t dst_size) {
    if (!dst || dst_size == 0) return;
    dst[0] = '\0';
    if (!src) return;
    size_t di = 0;
    for (size_t i = 0; src[i] != '\0' && di + 2 < dst_size; ++i) {
        char c = src[i];
        if (c == '\\' || c == '%' || c == '_') {
            dst[di++] = '\\';
        }
        dst[di++] = c;
    }
    dst[di] = '\0';
}

void he_review_to_json(const HeHallReview *r, bool include_moderation, HeStrBuf *sb) {
    he_strbuf_append(sb, "{");
    he_strbuf_appendf(sb, "\"id\":%d,", r->id);
    he_strbuf_appendf(sb, "\"booking_id\":%d,", r->booking_id);
    he_strbuf_append(sb, "\"booking_code\":"); he_strbuf_append_json_str(sb, r->booking_code);
    he_strbuf_appendf(sb, ",\"hall_id\":%d,", r->hall_id);
    he_strbuf_append(sb, "\"hall_code\":"); he_strbuf_append_json_str(sb, r->hall_code);
    he_strbuf_append(sb, ",\"hall_name\":"); he_strbuf_append_json_str(sb, r->hall_name);
    he_strbuf_appendf(sb, ",\"user_id\":%d,", r->user_id);
    he_strbuf_append(sb, "\"user_name\":"); he_strbuf_append_json_str(sb, r->user_name);
    he_strbuf_append(sb, ",\"event_title\":"); he_strbuf_append_json_str(sb, r->event_title);
    he_strbuf_append(sb, ",\"booking_date\":"); he_strbuf_append_json_str(sb, r->booking_date);
    he_strbuf_appendf(sb, ",\"rating\":%d,", r->rating);
    he_strbuf_append(sb, "\"comment\":"); he_strbuf_append_json_str(sb, r->comment);
    he_strbuf_append(sb, ",\"status\":"); he_strbuf_append_json_str(sb, r->status);
    if (include_moderation) {
        he_strbuf_append(sb, ",\"moderation_reason\":");
        he_strbuf_append_json_str(sb, r->moderation_reason);
    }
    he_strbuf_append(sb, ",\"owner_response\":"); he_strbuf_append_json_str(sb, r->owner_response);
    he_strbuf_append(sb, ",\"owner_responded_at\":"); he_strbuf_append_json_str(sb, r->owner_responded_at);
    he_strbuf_append(sb, ",\"created_at\":"); he_strbuf_append_json_str(sb, r->created_at);
    he_strbuf_append(sb, ",\"updated_at\":"); he_strbuf_append_json_str(sb, r->updated_at);
    he_strbuf_append(sb, "}");
}

bool he_booking_event_has_passed_ist(const char *booking_date, const char *end_time, time_t now_utc) {
    if (!booking_date || !he_validate_date(booking_date)) return false;

    int by = 0, bm = 0, bd = 0;
    if (sscanf(booking_date, "%4d-%2d-%2d", &by, &bm, &bd) != 3) return false;
    int bday_key = by * 10000 + bm * 100 + bd;

    int eh = 23, em = 59;
    if (end_time && he_validate_time(end_time)) {
        sscanf(end_time, "%2d:%2d", &eh, &em);
    }
    int end_min = eh * 60 + em;

    time_t ist = now_utc + IST_OFFSET_SECONDS;
    struct tm tm_ist;
    gmtime_r(&ist, &tm_ist);
    int cur_day_key = (tm_ist.tm_year + 1900) * 10000 + (tm_ist.tm_mon + 1) * 100 + tm_ist.tm_mday;
    int cur_min = tm_ist.tm_hour * 60 + tm_ist.tm_min;

    if (bday_key < cur_day_key) return true;
    if (bday_key == cur_day_key && end_min <= cur_min) return true;
    return false;
}

bool he_reviews_get_hall_summary(sqlite3 *db, int hall_id, HeRatingSummary *out) {
    if (!db || !out || hall_id <= 0) return false;
    memset(out, 0, sizeof(*out));

    const char *sql =
        "SELECT rating, COUNT(*) FROM HallReviews "
        "WHERE hall_id = ? AND status = 'Visible' "
        "GROUP BY rating;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, hall_id);

    int total = 0;
    int weighted = 0;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        int star = sqlite3_column_int(stmt, 0);
        int cnt = sqlite3_column_int(stmt, 1);
        if (star >= 1 && star <= 5 && cnt >= 0) {
            out->star_counts[star] = cnt;
            total += cnt;
            weighted += star * cnt;
        }
    }
    sqlite3_finalize(stmt);

    out->review_count = total;
    out->avg_rating = total > 0 ? ((double)weighted / (double)total) : 0.0;
    return true;
}

static void append_distribution_json(const HeRatingSummary *sum, HeStrBuf *sb) {
    he_strbuf_appendf(sb,
        "{\"5\":%d,\"4\":%d,\"3\":%d,\"2\":%d,\"1\":%d}",
        sum->star_counts[5], sum->star_counts[4], sum->star_counts[3],
        sum->star_counts[2], sum->star_counts[1]);
}

bool he_reviews_get_by_id(sqlite3 *db, int review_id, HeHallReview *out) {
    if (!db || review_id <= 0) return false;
    const char *sql = "SELECT " REVIEW_SELECT_COLS " " REVIEW_FROM_JOIN "WHERE r.id = ? LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, review_id);
    bool found = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (out) populate_review_from_stmt(stmt, out);
        found = true;
    }
    sqlite3_finalize(stmt);
    return found;
}

bool he_reviews_get_by_booking_id(sqlite3 *db, int booking_id, HeHallReview *out) {
    if (!db || booking_id <= 0) return false;
    const char *sql = "SELECT " REVIEW_SELECT_COLS " " REVIEW_FROM_JOIN "WHERE r.booking_id = ? LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, booking_id);
    bool found = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (out) populate_review_from_stmt(stmt, out);
        found = true;
    }
    sqlite3_finalize(stmt);
    return found;
}

static bool sanitize_review_text(const char *src, char *dst, size_t dst_size,
                                 size_t max_len, bool required,
                                 const char *label, char *err_msg, size_t err_size) {
    dst[0] = '\0';
    if (src) he_strlcpy(dst, src, dst_size);
    he_trim(dst);
    size_t len = strlen(dst);
    if (required && len < 2) {
        snprintf(err_msg, err_size, "%s must be at least 2 characters.", label);
        return false;
    }
    if (len > max_len) {
        snprintf(err_msg, err_size, "%s cannot exceed %zu characters.", label, max_len);
        return false;
    }
    return true;
}

int he_reviews_list_hall_json(sqlite3 *db, int hall_id, HeStrBuf *json_out,
                              char *err_msg, size_t err_size) {
    HeHall h;
    if (!db || hall_id <= 0 || !he_halls_get_by_id(db, hall_id, &h)) {
        he_strlcpy(err_msg, "Community hall not found.", err_size);
        return 404;
    }

    HeRatingSummary sum;
    he_reviews_get_hall_summary(db, hall_id, &sum);

    he_strbuf_append(json_out, "{");
    he_strbuf_appendf(json_out, "\"hall_id\":%d,", h.id);
    he_strbuf_append(json_out, "\"hall_code\":"); he_strbuf_append_json_str(json_out, h.hall_code);
    he_strbuf_append(json_out, ",\"hall_name\":"); he_strbuf_append_json_str(json_out, h.name);
    he_strbuf_appendf(json_out, ",\"avg_rating\":%.2f,", sum.avg_rating);
    he_strbuf_appendf(json_out, "\"review_count\":%d,", sum.review_count);
    he_strbuf_append(json_out, "\"distribution\":");
    append_distribution_json(&sum, json_out);
    he_strbuf_append(json_out, ",\"reviews\":[");

    const char *sql =
        "SELECT " REVIEW_SELECT_COLS " " REVIEW_FROM_JOIN
        "WHERE r.hall_id = ? AND r.status = 'Visible' "
        "ORDER BY r.created_at DESC, r.id DESC;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stmt, 1, hall_id);
        bool first = true;
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            HeHallReview r;
            populate_review_from_stmt(stmt, &r);
            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_review_to_json(&r, false, json_out);
        }
        sqlite3_finalize(stmt);
    }
    he_strbuf_append(json_out, "]}");
    return 200;
}

int he_reviews_create_at(sqlite3 *db, int user_id, int booking_id, int rating,
                         const char *comment, time_t now_utc,
                         HeHallReview *out, char *err_msg, size_t err_size) {
    if (!db || user_id <= 0 || booking_id <= 0) {
        he_strlcpy(err_msg, "A valid booking ID is required to submit a review.", err_size);
        return 400;
    }
    if (rating < 1 || rating > 5) {
        he_strlcpy(err_msg, "Star rating must be an integer between 1 and 5.", err_size);
        return 400;
    }

    char clean_comment[HE_MAX_TEXT];
    if (!sanitize_review_text(comment, clean_comment, sizeof(clean_comment), 1500, false,
                              "Review comment", err_msg, err_size)) {
        return 400;
    }

    /* Verify caller is a customer account (admins cannot create fake reviews) */
    char role[24] = "";
    sqlite3_stmt *st_u = NULL;
    if (sqlite3_prepare_v2(db, "SELECT role, is_active FROM Users WHERE id = ? LIMIT 1;", -1, &st_u, NULL) == SQLITE_OK) {
        sqlite3_bind_int(st_u, 1, user_id);
        if (sqlite3_step(st_u) == SQLITE_ROW) {
            copy_col_text(st_u, 0, role, sizeof(role));
            int active = sqlite3_column_int(st_u, 1);
            if (!active) {
                sqlite3_finalize(st_u);
                he_strlcpy(err_msg, "Account is inactive.", err_size);
                return 403;
            }
        }
        sqlite3_finalize(st_u);
    }
    if (strcmp(role, "user") != 0) {
        he_strlcpy(err_msg, "Only customer accounts with completed bookings can submit hall reviews.", err_size);
        return 403;
    }

    HeBooking b;
    if (!he_bookings_get_by_id(db, booking_id, &b)) {
        he_strlcpy(err_msg, "Booking record not found.", err_size);
        return 404;
    }
    if (b.user_id != user_id) {
        he_strlcpy(err_msg, "You can only review your own completed bookings.", err_size);
        return 403;
    }
    if (strcmp(b.status, "Approved") != 0 && strcmp(b.status, "Completed") != 0) {
        if (strcmp(b.status, "Cancelled") == 0 || strcmp(b.status, "Rejected") == 0) {
            he_strlcpy(err_msg, "Cancelled or rejected bookings are not eligible for reviews.", err_size);
        } else {
            he_strlcpy(err_msg, "Only approved and completed bookings are eligible for reviews.", err_size);
        }
        return 400;
    }
    if (!he_booking_event_has_passed_ist(b.booking_date, b.end_time, now_utc)) {
        he_strlcpy(err_msg, "You can rate and review this hall only after your event has finished.", err_size);
        return 400;
    }

    /* Duplicate check before insert (SQLite UNIQUE(booking_id) also guarantees atomicity) */
    HeHallReview existing;
    if (he_reviews_get_by_booking_id(db, booking_id, &existing)) {
        he_strlcpy(err_msg, "A review has already been submitted for this booking.", err_size);
        return 409;
    }

    const char *sql =
        "INSERT INTO HallReviews (booking_id, hall_id, user_id, rating, comment, status) "
        "VALUES (?, ?, ?, ?, ?, 'Visible');";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error while saving review.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, b.id);
    sqlite3_bind_int(stmt, 2, b.hall_id);
    sqlite3_bind_int(stmt, 3, user_id);
    sqlite3_bind_int(stmt, 4, rating);
    sqlite3_bind_text(stmt, 5, clean_comment, -1, SQLITE_TRANSIENT);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        if (rc == SQLITE_CONSTRAINT || rc == SQLITE_CONSTRAINT_UNIQUE) {
            he_strlcpy(err_msg, "A review has already been submitted for this booking.", err_size);
            return 409;
        }
        he_strlcpy(err_msg, "Could not save review. Please try again.", err_size);
        return 500;
    }

    int new_id = (int)sqlite3_last_insert_rowid(db);
    if (out) he_reviews_get_by_id(db, new_id, out);
    return 201;
}

int he_reviews_create(sqlite3 *db, int user_id, int booking_id, int rating,
                      const char *comment, HeHallReview *out,
                      char *err_msg, size_t err_size) {
    return he_reviews_create_at(db, user_id, booking_id, rating, comment, time(NULL), out, err_msg, err_size);
}

int he_reviews_update(sqlite3 *db, int user_id, int review_id, int rating,
                      const char *comment, HeHallReview *out,
                      char *err_msg, size_t err_size) {
    if (!db || user_id <= 0 || review_id <= 0) {
        he_strlcpy(err_msg, "Invalid review update request.", err_size);
        return 400;
    }
    if (rating < 1 || rating > 5) {
        he_strlcpy(err_msg, "Star rating must be an integer between 1 and 5.", err_size);
        return 400;
    }
    char clean_comment[HE_MAX_TEXT];
    if (!sanitize_review_text(comment, clean_comment, sizeof(clean_comment), 1500, false,
                              "Review comment", err_msg, err_size)) {
        return 400;
    }

    HeHallReview r;
    if (!he_reviews_get_by_id(db, review_id, &r)) {
        he_strlcpy(err_msg, "Review not found.", err_size);
        return 404;
    }
    if (r.user_id != user_id) {
        he_strlcpy(err_msg, "You can only edit your own reviews.", err_size);
        return 403;
    }
    if (strcmp(r.status, "Removed") == 0) {
        he_strlcpy(err_msg, "This review was removed by moderation and cannot be edited.", err_size);
        return 403;
    }

    const char *sql =
        "UPDATE HallReviews SET rating = ?, comment = ?, updated_at = datetime('now') "
        "WHERE id = ? AND user_id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating review.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, rating);
    sqlite3_bind_text(stmt, 2, clean_comment, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 3, review_id);
    sqlite3_bind_int(stmt, 4, user_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Failed to update review.", err_size);
        return 500;
    }
    if (out) he_reviews_get_by_id(db, review_id, out);
    return 200;
}

int he_reviews_delete(sqlite3 *db, int user_id, int review_id,
                      int *hall_id_out, char *err_msg, size_t err_size) {
    if (!db || user_id <= 0 || review_id <= 0) {
        he_strlcpy(err_msg, "Invalid review delete request.", err_size);
        return 400;
    }

    HeHallReview r;
    if (!he_reviews_get_by_id(db, review_id, &r)) {
        he_strlcpy(err_msg, "Review not found.", err_size);
        return 404;
    }
    if (r.user_id != user_id) {
        he_strlcpy(err_msg, "You can only delete your own reviews.", err_size);
        return 403;
    }

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "DELETE FROM HallReviews WHERE id = ? AND user_id = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error deleting review.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, review_id);
    sqlite3_bind_int(stmt, 2, user_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Failed to delete review.", err_size);
        return 500;
    }
    if (hall_id_out) *hall_id_out = r.hall_id;
    return 200;
}

bool he_reviews_list_customer_json(sqlite3 *db, int user_id, time_t now_utc, HeStrBuf *json_out) {
    if (!db || user_id <= 0 || !json_out) return false;

    he_strbuf_append(json_out, "{\"reviews\":[");
    const char *sql_r =
        "SELECT " REVIEW_SELECT_COLS " " REVIEW_FROM_JOIN
        "WHERE r.user_id = ? ORDER BY r.updated_at DESC, r.id DESC;";
    sqlite3_stmt *st = NULL;
    if (sqlite3_prepare_v2(db, sql_r, -1, &st, NULL) == SQLITE_OK) {
        sqlite3_bind_int(st, 1, user_id);
        bool first = true;
        while (sqlite3_step(st) == SQLITE_ROW) {
            HeHallReview r;
            populate_review_from_stmt(st, &r);
            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_review_to_json(&r, true, json_out);
        }
        sqlite3_finalize(st);
    }

    he_strbuf_append(json_out, "],\"eligible_bookings\":[");
    const char *sql_b =
        "SELECT b.id, b.booking_code, b.hall_id, h.hall_code, h.name, b.event_title, "
        "       b.booking_date, b.start_time, b.end_time, b.status, "
        "       COALESCE((SELECT r.id FROM HallReviews r WHERE r.booking_id = b.id LIMIT 1), 0) AS review_id "
        "FROM Bookings b "
        "JOIN Halls h ON h.id = b.hall_id "
        "WHERE b.user_id = ? AND b.status IN ('Approved', 'Completed') "
        "ORDER BY b.booking_date DESC, b.id DESC;";
    sqlite3_stmt *stb = NULL;
    if (sqlite3_prepare_v2(db, sql_b, -1, &stb, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stb, 1, user_id);
        bool first = true;
        while (sqlite3_step(stb) == SQLITE_ROW) {
            char bdate[16], etime[16];
            copy_col_text(stb, 6, bdate, sizeof(bdate));
            copy_col_text(stb, 8, etime, sizeof(etime));
            if (!he_booking_event_has_passed_ist(bdate, etime, now_utc)) continue;

            int bid = sqlite3_column_int(stb, 0);
            int hid = sqlite3_column_int(stb, 2);
            int rev_id = sqlite3_column_int(stb, 10);
            char bcode[32], hcode[24], hname[128], etitle[160], stime[16], bstatus[24];
            copy_col_text(stb, 1, bcode, sizeof(bcode));
            copy_col_text(stb, 3, hcode, sizeof(hcode));
            copy_col_text(stb, 4, hname, sizeof(hname));
            copy_col_text(stb, 5, etitle, sizeof(etitle));
            copy_col_text(stb, 7, stime, sizeof(stime));
            copy_col_text(stb, 9, bstatus, sizeof(bstatus));

            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_strbuf_append(json_out, "{");
            he_strbuf_appendf(json_out, "\"booking_id\":%d,", bid);
            he_strbuf_append(json_out, "\"booking_code\":"); he_strbuf_append_json_str(json_out, bcode);
            he_strbuf_appendf(json_out, ",\"hall_id\":%d,", hid);
            he_strbuf_append(json_out, "\"hall_code\":"); he_strbuf_append_json_str(json_out, hcode);
            he_strbuf_append(json_out, ",\"hall_name\":"); he_strbuf_append_json_str(json_out, hname);
            he_strbuf_append(json_out, ",\"event_title\":"); he_strbuf_append_json_str(json_out, etitle);
            he_strbuf_append(json_out, ",\"booking_date\":"); he_strbuf_append_json_str(json_out, bdate);
            he_strbuf_append(json_out, ",\"start_time\":"); he_strbuf_append_json_str(json_out, stime);
            he_strbuf_append(json_out, ",\"end_time\":"); he_strbuf_append_json_str(json_out, etime);
            he_strbuf_append(json_out, ",\"status\":"); he_strbuf_append_json_str(json_out, bstatus);
            he_strbuf_appendf(json_out, ",\"has_review\":%s,", rev_id > 0 ? "true" : "false");
            he_strbuf_appendf(json_out, "\"review_id\":%d", rev_id);
            he_strbuf_append(json_out, "}");
        }
        sqlite3_finalize(stb);
    }
    he_strbuf_append(json_out, "]}");
    return true;
}

int he_reviews_list_owner_json(sqlite3 *db, int authorized_hall_id, HeStrBuf *json_out,
                               char *err_msg, size_t err_size) {
    HeHall h;
    if (!db || authorized_hall_id <= 0 || !he_halls_get_by_id(db, authorized_hall_id, &h)) {
        he_strlcpy(err_msg, "Authorized hall not found.", err_size);
        return 403;
    }

    HeRatingSummary sum;
    he_reviews_get_hall_summary(db, authorized_hall_id, &sum);

    he_strbuf_append(json_out, "{");
    he_strbuf_appendf(json_out, "\"hall_id\":%d,", h.id);
    he_strbuf_append(json_out, "\"hall_code\":"); he_strbuf_append_json_str(json_out, h.hall_code);
    he_strbuf_append(json_out, ",\"hall_name\":"); he_strbuf_append_json_str(json_out, h.name);
    he_strbuf_appendf(json_out, ",\"avg_rating\":%.2f,", sum.avg_rating);
    he_strbuf_appendf(json_out, "\"review_count\":%d,", sum.review_count);
    he_strbuf_append(json_out, "\"distribution\":");
    append_distribution_json(&sum, json_out);
    he_strbuf_append(json_out, ",\"reviews\":[");

    /* Owners see Visible reviews ONLY for their assigned hall */
    const char *sql =
        "SELECT " REVIEW_SELECT_COLS " " REVIEW_FROM_JOIN
        "WHERE r.hall_id = ? AND r.status = 'Visible' "
        "ORDER BY r.created_at DESC, r.id DESC;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stmt, 1, authorized_hall_id);
        bool first = true;
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            HeHallReview r;
            populate_review_from_stmt(stmt, &r);
            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_review_to_json(&r, false, json_out);
        }
        sqlite3_finalize(stmt);
    }
    he_strbuf_append(json_out, "]}");
    return 200;
}

int he_reviews_owner_respond(sqlite3 *db, int authorized_hall_id, int review_id,
                             const char *response, HeHallReview *out,
                             char *err_msg, size_t err_size) {
    if (!db || authorized_hall_id <= 0 || review_id <= 0) {
        he_strlcpy(err_msg, "Invalid owner response request.", err_size);
        return 400;
    }

    HeHallReview r;
    if (!he_reviews_get_by_id(db, review_id, &r)) {
        he_strlcpy(err_msg, "Review not found.", err_size);
        return 404;
    }
    if (r.hall_id != authorized_hall_id) {
        he_strlcpy(err_msg, "Access denied: you can only respond to reviews for your assigned hall.", err_size);
        return 403;
    }
    if (strcmp(r.status, "Visible") != 0) {
        he_strlcpy(err_msg, "Cannot respond to a hidden or removed review.", err_size);
        return 400;
    }

    char clean_resp[HE_MAX_TEXT];
    if (!sanitize_review_text(response, clean_resp, sizeof(clean_resp), 1000, false,
                              "Owner response", err_msg, err_size)) {
        return 400;
    }

    const char *sql = clean_resp[0] != '\0'
        ? "UPDATE HallReviews SET owner_response = ?, owner_responded_at = datetime('now'), updated_at = datetime('now') "
          "WHERE id = ? AND hall_id = ?;"
        : "UPDATE HallReviews SET owner_response = '', owner_responded_at = '', updated_at = datetime('now') "
          "WHERE id = ? AND hall_id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error saving owner response.", err_size);
        return 500;
    }
    if (clean_resp[0] != '\0') {
        sqlite3_bind_text(stmt, 1, clean_resp, -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(stmt, 2, review_id);
        sqlite3_bind_int(stmt, 3, authorized_hall_id);
    } else {
        sqlite3_bind_int(stmt, 1, review_id);
        sqlite3_bind_int(stmt, 2, authorized_hall_id);
    }
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Failed to save owner response.", err_size);
        return 500;
    }
    if (out) he_reviews_get_by_id(db, review_id, out);
    return 200;
}

bool he_reviews_list_admin_json(sqlite3 *db, const char *hall_code_filter, int hall_id_filter,
                                const char *status_filter, const char *search_q,
                                HeStrBuf *json_out) {
    if (!db || !json_out) return false;

    int total_visible = 0, total_hidden = 0, total_removed = 0;
    double overall_avg = 0.0;
    sqlite3_stmt *st_tot = NULL;
    const char *sql_tot =
        "SELECT "
        "  SUM(CASE WHEN status = 'Visible' THEN 1 ELSE 0 END), "
        "  SUM(CASE WHEN status = 'Hidden' THEN 1 ELSE 0 END), "
        "  SUM(CASE WHEN status = 'Removed' THEN 1 ELSE 0 END), "
        "  COALESCE(AVG(CASE WHEN status = 'Visible' THEN CAST(rating AS REAL) END), 0.0) "
        "FROM HallReviews;";
    if (sqlite3_prepare_v2(db, sql_tot, -1, &st_tot, NULL) == SQLITE_OK) {
        if (sqlite3_step(st_tot) == SQLITE_ROW) {
            total_visible = sqlite3_column_int(st_tot, 0);
            total_hidden = sqlite3_column_int(st_tot, 1);
            total_removed = sqlite3_column_int(st_tot, 2);
            overall_avg = sqlite3_column_double(st_tot, 3);
        }
        sqlite3_finalize(st_tot);
    }

    he_strbuf_append(json_out, "{");
    he_strbuf_appendf(json_out, "\"overall_avg_rating\":%.2f,", overall_avg);
    he_strbuf_appendf(json_out, "\"total_visible_reviews\":%d,", total_visible);
    he_strbuf_appendf(json_out, "\"total_hidden_reviews\":%d,", total_hidden);
    he_strbuf_appendf(json_out, "\"total_removed_reviews\":%d,", total_removed);
    he_strbuf_append(json_out, "\"hall_summaries\":[");

    const char *sql_hs =
        "SELECT h.id, h.hall_code, h.name, h.location, "
        "  COALESCE((SELECT AVG(CAST(r.rating AS REAL)) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible'), 0.0), "
        "  (SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible'), "
        "  (SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Hidden'), "
        "  (SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Removed') "
        "FROM Halls h ORDER BY h.id ASC;";
    sqlite3_stmt *st_hs = NULL;
    if (sqlite3_prepare_v2(db, sql_hs, -1, &st_hs, NULL) == SQLITE_OK) {
        bool first = true;
        while (sqlite3_step(st_hs) == SQLITE_ROW) {
            char hcode[24], hname[128], hloc[128];
            copy_col_text(st_hs, 1, hcode, sizeof(hcode));
            copy_col_text(st_hs, 2, hname, sizeof(hname));
            copy_col_text(st_hs, 3, hloc, sizeof(hloc));
            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_strbuf_append(json_out, "{");
            he_strbuf_appendf(json_out, "\"hall_id\":%d,", sqlite3_column_int(st_hs, 0));
            he_strbuf_append(json_out, "\"hall_code\":"); he_strbuf_append_json_str(json_out, hcode);
            he_strbuf_append(json_out, ",\"hall_name\":"); he_strbuf_append_json_str(json_out, hname);
            he_strbuf_append(json_out, ",\"hall_location\":"); he_strbuf_append_json_str(json_out, hloc);
            he_strbuf_appendf(json_out, ",\"avg_rating\":%.2f,", sqlite3_column_double(st_hs, 4));
            he_strbuf_appendf(json_out, "\"visible_count\":%d,", sqlite3_column_int(st_hs, 5));
            he_strbuf_appendf(json_out, "\"hidden_count\":%d,", sqlite3_column_int(st_hs, 6));
            he_strbuf_appendf(json_out, "\"removed_count\":%d", sqlite3_column_int(st_hs, 7));
            he_strbuf_append(json_out, "}");
        }
        sqlite3_finalize(st_hs);
    }

    char norm_code[32] = "";
    if (hall_code_filter && hall_code_filter[0]) {
        he_strlcpy(norm_code, hall_code_filter, sizeof(norm_code));
        he_trim(norm_code);
        for (size_t i = 0; norm_code[i]; ++i) norm_code[i] = (char)toupper((unsigned char)norm_code[i]);
    }
    char clean_status[24] = "";
    if (status_filter && status_filter[0]) {
        he_strlcpy(clean_status, status_filter, sizeof(clean_status));
        he_trim(clean_status);
    }
    char clean_q[160] = "", escaped_q[320] = "";
    if (search_q && search_q[0]) {
        he_strlcpy(clean_q, search_q, sizeof(clean_q));
        he_trim(clean_q);
        escape_like_term(clean_q, escaped_q, sizeof(escaped_q));
    }

    he_strbuf_append(json_out, "],\"reviews\":[");
    const char *sql_r =
        "SELECT " REVIEW_SELECT_COLS " " REVIEW_FROM_JOIN
        "WHERE (?1 <= 0 OR r.hall_id = ?1) "
        "  AND (?2 = '' OR UPPER(h.hall_code) = ?2) "
        "  AND (?3 = '' OR r.status = ?3) "
        "  AND (?4 = '' OR LOWER(h.hall_code) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\' "
        "               OR LOWER(h.name) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\' "
        "               OR LOWER(u.full_name) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\' "
        "               OR LOWER(b.booking_code) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\' "
        "               OR LOWER(r.comment) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\') "
        "ORDER BY r.created_at DESC, r.id DESC;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql_r, -1, &stmt, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stmt, 1, hall_id_filter);
        sqlite3_bind_text(stmt, 2, norm_code, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stmt, 3, clean_status, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stmt, 4, escaped_q, -1, SQLITE_TRANSIENT);
        bool first = true;
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            HeHallReview r;
            populate_review_from_stmt(stmt, &r);
            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_review_to_json(&r, true, json_out);
        }
        sqlite3_finalize(stmt);
    }
    he_strbuf_append(json_out, "]}");
    return true;
}

int he_reviews_admin_moderate(sqlite3 *db, int review_id, const char *new_status,
                              const char *reason, HeHallReview *out,
                              char *err_msg, size_t err_size) {
    if (!db || review_id <= 0 || !new_status) {
        he_strlcpy(err_msg, "Invalid moderation request.", err_size);
        return 400;
    }
    if (strcmp(new_status, "Visible") != 0 &&
        strcmp(new_status, "Hidden") != 0 &&
        strcmp(new_status, "Removed") != 0) {
        he_strlcpy(err_msg, "Status must be Visible, Hidden, or Removed.", err_size);
        return 400;
    }

    char clean_reason[HE_MAX_STR];
    bool require_reason = (strcmp(new_status, "Hidden") == 0 || strcmp(new_status, "Removed") == 0);
    if (!sanitize_review_text(reason, clean_reason, sizeof(clean_reason), 400, require_reason,
                              "Moderation reason", err_msg, err_size)) {
        return 400;
    }

    HeHallReview r;
    if (!he_reviews_get_by_id(db, review_id, &r)) {
        he_strlcpy(err_msg, "Review not found.", err_size);
        return 404;
    }

    const char *sql =
        "UPDATE HallReviews SET status = ?, moderation_reason = ?, updated_at = datetime('now') "
        "WHERE id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating review status.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, new_status, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, strcmp(new_status, "Visible") == 0 ? "" : clean_reason, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 3, review_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Failed to moderate review.", err_size);
        return 500;
    }
    if (out) he_reviews_get_by_id(db, review_id, out);
    return 200;
}
