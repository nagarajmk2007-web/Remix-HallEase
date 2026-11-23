#include "halls.h"
#include "security.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static void populate_hall_from_stmt(sqlite3_stmt *stmt, HeHall *h) {
    memset(h, 0, sizeof(*h));
    h->id = sqlite3_column_int(stmt, 0);
    he_strlcpy(h->name, (const char *)sqlite3_column_text(stmt, 1), sizeof(h->name));
    he_strlcpy(h->location, (const char *)sqlite3_column_text(stmt, 2), sizeof(h->location));
    h->capacity = sqlite3_column_int(stmt, 3);
    h->price_per_hour = sqlite3_column_double(stmt, 4);
    he_strlcpy(h->description, (const char *)sqlite3_column_text(stmt, 5), sizeof(h->description));
    he_strlcpy(h->facilities, (const char *)sqlite3_column_text(stmt, 6), sizeof(h->facilities));
    he_strlcpy(h->image_url, (const char *)sqlite3_column_text(stmt, 7), sizeof(h->image_url));
    he_strlcpy(h->status, (const char *)sqlite3_column_text(stmt, 8), sizeof(h->status));
    he_strlcpy(h->created_at, (const char *)sqlite3_column_text(stmt, 9), sizeof(h->created_at));
    h->latitude = sqlite3_column_double(stmt, 10);
    h->longitude = sqlite3_column_double(stmt, 11);
}

void he_hall_to_json(const HeHall *h, HeStrBuf *sb) {
    he_strbuf_append(sb, "{");
    he_strbuf_appendf(sb, "\"id\":%d,", h->id);
    he_strbuf_append(sb, "\"name\":"); he_strbuf_append_json_str(sb, h->name);
    he_strbuf_append(sb, ",\"location\":"); he_strbuf_append_json_str(sb, h->location);
    he_strbuf_appendf(sb, ",\"capacity\":%d,", h->capacity);
    he_strbuf_appendf(sb, "\"price_per_hour\":%.2f,", h->price_per_hour);
    he_strbuf_appendf(sb, "\"latitude\":%.6f,", h->latitude);
    he_strbuf_appendf(sb, "\"longitude\":%.6f,", h->longitude);
    he_strbuf_append(sb, "\"description\":"); he_strbuf_append_json_str(sb, h->description);
    he_strbuf_append(sb, ",\"facilities\":"); he_strbuf_append_json_str(sb, h->facilities);
    he_strbuf_append(sb, ",\"image_url\":"); he_strbuf_append_json_str(sb, h->image_url);
    he_strbuf_append(sb, ",\"status\":"); he_strbuf_append_json_str(sb, h->status);
    he_strbuf_append(sb, ",\"created_at\":"); he_strbuf_append_json_str(sb, h->created_at);
    he_strbuf_append(sb, "}");
}

static bool validate_hall_input(const HeHall *h, char *err_msg, size_t err_size) {
    if (!he_validate_nonempty(h->name, 2, 120)) {
        he_strlcpy(err_msg, "Hall name must be between 2 and 120 characters.", err_size);
        return false;
    }
    if (!he_validate_nonempty(h->location, 2, 120)) {
        he_strlcpy(err_msg, "Hall location is required.", err_size);
        return false;
    }
    if (h->capacity <= 0 || h->capacity > 50000) {
        he_strlcpy(err_msg, "Hall capacity must be between 1 and 50,000 guests.", err_size);
        return false;
    }
    if (h->price_per_hour < 0 || h->price_per_hour > 100000.0) {
        he_strlcpy(err_msg, "Hourly price must be a valid non-negative rate.", err_size);
        return false;
    }
    if (h->latitude < -90.0 || h->latitude > 90.0 || h->longitude < -180.0 || h->longitude > 180.0) {
        he_strlcpy(err_msg, "Coordinates must be valid latitude (-90 to 90) and longitude (-180 to 180).", err_size);
        return false;
    }
    if (strcmp(h->status, "Available") != 0 &&
        strcmp(h->status, "Maintenance") != 0 &&
        strcmp(h->status, "Inactive") != 0) {
        he_strlcpy(err_msg, "Status must be Available, Maintenance, or Inactive.", err_size);
        return false;
    }
    return true;
}

bool he_halls_list_json(sqlite3 *db, const char *search, const char *location,
                        int min_capacity, double max_price, const char *status,
                        HeStrBuf *json_out) {
    const char *sql =
        "SELECT id, name, location, capacity, price_per_hour, description, facilities, image_url, status, created_at, latitude, longitude "
        "FROM Halls "
        "WHERE (?1 = '' OR LOWER(name) LIKE '%' || LOWER(?1) || '%' OR LOWER(location) LIKE '%' || LOWER(?1) || '%' OR LOWER(facilities) LIKE '%' || LOWER(?1) || '%') "
        "  AND (?2 = '' OR LOWER(location) LIKE '%' || LOWER(?2) || '%') "
        "  AND (?3 <= 0 OR capacity >= ?3) "
        "  AND (?4 <= 0 OR price_per_hour <= ?4) "
        "  AND (?5 = '' OR status = ?5) "
        "ORDER BY id ASC;";

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;

    sqlite3_bind_text(stmt, 1, search ? search : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, location ? location : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 3, min_capacity);
    sqlite3_bind_double(stmt, 4, max_price);
    sqlite3_bind_text(stmt, 5, status ? status : "", -1, SQLITE_TRANSIENT);

    he_strbuf_append(json_out, "[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        HeHall h;
        populate_hall_from_stmt(stmt, &h);
        if (!first) he_strbuf_append(json_out, ",");
        first = false;
        he_hall_to_json(&h, json_out);
    }
    he_strbuf_append(json_out, "]");
    sqlite3_finalize(stmt);
    return true;
}

bool he_halls_get_by_id(sqlite3 *db, int hall_id, HeHall *hall_out) {
    if (!db || hall_id <= 0) return false;
    const char *sql =
        "SELECT id, name, location, capacity, price_per_hour, description, facilities, image_url, status, created_at, latitude, longitude "
        "FROM Halls WHERE id = ? LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, hall_id);

    bool found = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (hall_out) populate_hall_from_stmt(stmt, hall_out);
        found = true;
    }
    sqlite3_finalize(stmt);
    return found;
}

int he_halls_create(sqlite3 *db, const HeHall *hall_in, HeHall *hall_out,
                    char *err_msg, size_t err_size) {
    HeHall clean = *hall_in;
    if (strlen(clean.status) == 0) he_strlcpy(clean.status, "Available", sizeof(clean.status));
    if (!validate_hall_input(&clean, err_msg, err_size)) return 400;

    const char *img = strlen(clean.image_url) > 0
        ? clean.image_url
        : "/src/assets/images/hall_grand_civic_1795424377085.jpg";

    const char *sql =
        "INSERT INTO Halls (name, location, capacity, price_per_hour, latitude, longitude, description, facilities, image_url, status) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error creating hall.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, clean.name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, clean.location, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 3, clean.capacity);
    sqlite3_bind_double(stmt, 4, clean.price_per_hour);
    sqlite3_bind_double(stmt, 5, clean.latitude);
    sqlite3_bind_double(stmt, 6, clean.longitude);
    sqlite3_bind_text(stmt, 7, clean.description, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 8, clean.facilities, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 9, img, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 10, clean.status, -1, SQLITE_TRANSIENT);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "A hall with that name already exists.", err_size);
        return 409;
    }

    int new_id = (int)sqlite3_last_insert_rowid(db);
    if (hall_out) he_halls_get_by_id(db, new_id, hall_out);
    return 201;
}

int he_halls_update(sqlite3 *db, int hall_id, const HeHall *hall_in, HeHall *hall_out,
                    char *err_msg, size_t err_size) {
    HeHall existing;
    if (!he_halls_get_by_id(db, hall_id, &existing)) {
        he_strlcpy(err_msg, "Hall not found.", err_size);
        return 404;
    }

    HeHall clean = *hall_in;
    if (strlen(clean.status) == 0) he_strlcpy(clean.status, existing.status, sizeof(clean.status));
    if (strlen(clean.image_url) == 0) he_strlcpy(clean.image_url, existing.image_url, sizeof(clean.image_url));
    if (!validate_hall_input(&clean, err_msg, err_size)) return 400;

    const char *sql =
        "UPDATE Halls SET name = ?, location = ?, capacity = ?, price_per_hour = ?, "
        "latitude = ?, longitude = ?, description = ?, facilities = ?, image_url = ?, status = ? WHERE id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating hall.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, clean.name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, clean.location, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 3, clean.capacity);
    sqlite3_bind_double(stmt, 4, clean.price_per_hour);
    sqlite3_bind_double(stmt, 5, clean.latitude);
    sqlite3_bind_double(stmt, 6, clean.longitude);
    sqlite3_bind_text(stmt, 7, clean.description, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 8, clean.facilities, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 9, clean.image_url, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 10, clean.status, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 11, hall_id);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Hall name conflicts with an existing hall.", err_size);
        return 409;
    }
    if (hall_out) he_halls_get_by_id(db, hall_id, hall_out);
    return 200;
}

int he_halls_delete(sqlite3 *db, int hall_id, char *err_msg, size_t err_size) {
    HeHall existing;
    if (!he_halls_get_by_id(db, hall_id, &existing)) {
        he_strlcpy(err_msg, "Hall not found.", err_size);
        return 404;
    }

    /* Check for active Pending or Approved bookings */
    sqlite3_stmt *st_chk = NULL;
    if (sqlite3_prepare_v2(db,
        "SELECT COUNT(*) FROM Bookings WHERE hall_id = ? AND status IN ('Pending', 'Approved');",
        -1, &st_chk, NULL) == SQLITE_OK) {
        sqlite3_bind_int(st_chk, 1, hall_id);
        int active_count = 0;
        if (sqlite3_step(st_chk) == SQLITE_ROW) {
            active_count = sqlite3_column_int(st_chk, 0);
        }
        sqlite3_finalize(st_chk);
        if (active_count > 0) {
            he_strlcpy(err_msg, "Cannot delete hall with active pending or approved bookings. Cancel or resolve bookings first.", err_size);
            return 409;
        }
    }

    /* Delete historical Rejected/Cancelled bookings first to satisfy FK RESTRICT */
    sqlite3_stmt *st_del_b = NULL;
    if (sqlite3_prepare_v2(db, "DELETE FROM Bookings WHERE hall_id = ?;", -1, &st_del_b, NULL) == SQLITE_OK) {
        sqlite3_bind_int(st_del_b, 1, hall_id);
        sqlite3_step(st_del_b);
        sqlite3_finalize(st_del_b);
    }

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "DELETE FROM Halls WHERE id = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error deleting hall.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, hall_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);

    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Unable to delete hall record.", err_size);
        return 500;
    }
    return 200;
}

static bool validate_yyyy_mm(const char *m) {
    if (!m || strlen(m) != 7) return false;
    for (int i = 0; i < 7; ++i) {
        if (i == 4) {
            if (m[i] != '-') return false;
        } else if (!isdigit((unsigned char)m[i])) {
            return false;
        }
    }
    int mo = atoi(m + 5);
    return mo >= 1 && mo <= 12;
}

int he_halls_get_calendar_json(sqlite3 *db, int hall_id, const char *month_yyyy_mm,
                               HeStrBuf *json_out, char *err_msg, size_t err_size) {
    HeHall hall;
    if (!he_halls_get_by_id(db, hall_id, &hall)) {
        he_strlcpy(err_msg, "Hall not found.", err_size);
        return 404;
    }
    if (!validate_yyyy_mm(month_yyyy_mm)) {
        he_strlcpy(err_msg, "Month parameter must be in YYYY-MM format.", err_size);
        return 400;
    }

    char month_start[16], month_end[16];
    snprintf(month_start, sizeof(month_start), "%s-01", month_yyyy_mm);
    snprintf(month_end, sizeof(month_end), "%s-31", month_yyyy_mm);

    he_strbuf_append(json_out, "{");
    he_strbuf_append(json_out, "\"hall\":");
    he_hall_to_json(&hall, json_out);
    he_strbuf_append(json_out, ",\"month\":");
    he_strbuf_append_json_str(json_out, month_yyyy_mm);

    /* Bookings for this month */
    he_strbuf_append(json_out, ",\"bookings\":[");
    const char *sql_b =
        "SELECT booking_code, booking_date, start_time, end_time, status, event_title "
        "FROM Bookings "
        "WHERE hall_id = ? AND booking_date >= ? AND booking_date <= ? "
        "  AND status IN ('Pending', 'Approved') "
        "ORDER BY booking_date ASC, start_time ASC;";
    sqlite3_stmt *stb = NULL;
    if (sqlite3_prepare_v2(db, sql_b, -1, &stb, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stb, 1, hall_id);
        sqlite3_bind_text(stb, 2, month_start, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stb, 3, month_end, -1, SQLITE_TRANSIENT);
        bool first = true;
        while (sqlite3_step(stb) == SQLITE_ROW) {
            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_strbuf_append(json_out, "{");
            he_strbuf_append(json_out, "\"booking_code\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stb, 0));
            he_strbuf_append(json_out, ",\"booking_date\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stb, 1));
            he_strbuf_append(json_out, ",\"start_time\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stb, 2));
            he_strbuf_append(json_out, ",\"end_time\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stb, 3));
            he_strbuf_append(json_out, ",\"status\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stb, 4));
            he_strbuf_append(json_out, ",\"event_title\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stb, 5));
            he_strbuf_append(json_out, "}");
        }
        sqlite3_finalize(stb);
    }
    he_strbuf_append(json_out, "]");

    /* Maintenance windows overlapping this month */
    he_strbuf_append(json_out, ",\"maintenance\":[");
    const char *sql_m =
        "SELECT id, title, start_date, end_date, status "
        "FROM Maintenance "
        "WHERE hall_id = ? AND status IN ('Scheduled', 'In Progress') "
        "  AND start_date <= ? AND end_date >= ? "
        "ORDER BY start_date ASC;";
    sqlite3_stmt *stm = NULL;
    if (sqlite3_prepare_v2(db, sql_m, -1, &stm, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stm, 1, hall_id);
        sqlite3_bind_text(stm, 2, month_end, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stm, 3, month_start, -1, SQLITE_TRANSIENT);
        bool first = true;
        while (sqlite3_step(stm) == SQLITE_ROW) {
            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_strbuf_append(json_out, "{");
            he_strbuf_appendf(json_out, "\"id\":%d,", sqlite3_column_int(stm, 0));
            he_strbuf_append(json_out, "\"title\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stm, 1));
            he_strbuf_append(json_out, ",\"start_date\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stm, 2));
            he_strbuf_append(json_out, ",\"end_date\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stm, 3));
            he_strbuf_append(json_out, ",\"status\":");
            he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stm, 4));
            he_strbuf_append(json_out, "}");
        }
        sqlite3_finalize(stm);
    }
    he_strbuf_append(json_out, "]}");
    return 200;
}
