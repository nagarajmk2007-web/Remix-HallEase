#include "maintenance.h"
#include "halls.h"
#include "security.h"

#include <stdio.h>
#include <string.h>

static void populate_maint_from_stmt(sqlite3_stmt *stmt, HeMaintenance *m) {
    memset(m, 0, sizeof(*m));
    m->id = sqlite3_column_int(stmt, 0);
    m->hall_id = sqlite3_column_int(stmt, 1);
    he_strlcpy(m->hall_name, (const char *)sqlite3_column_text(stmt, 2), sizeof(m->hall_name));
    he_strlcpy(m->hall_location, (const char *)sqlite3_column_text(stmt, 3), sizeof(m->hall_location));
    he_strlcpy(m->title, (const char *)sqlite3_column_text(stmt, 4), sizeof(m->title));
    he_strlcpy(m->description, (const char *)sqlite3_column_text(stmt, 5), sizeof(m->description));
    he_strlcpy(m->start_date, (const char *)sqlite3_column_text(stmt, 6), sizeof(m->start_date));
    he_strlcpy(m->end_date, (const char *)sqlite3_column_text(stmt, 7), sizeof(m->end_date));
    he_strlcpy(m->status, (const char *)sqlite3_column_text(stmt, 8), sizeof(m->status));
    m->created_by = sqlite3_column_int(stmt, 9);
    he_strlcpy(m->created_at, (const char *)sqlite3_column_text(stmt, 10), sizeof(m->created_at));
}

void he_maintenance_to_json(const HeMaintenance *m, HeStrBuf *sb) {
    he_strbuf_append(sb, "{");
    he_strbuf_appendf(sb, "\"id\":%d,", m->id);
    he_strbuf_appendf(sb, "\"hall_id\":%d,", m->hall_id);
    he_strbuf_append(sb, "\"hall_name\":"); he_strbuf_append_json_str(sb, m->hall_name);
    he_strbuf_append(sb, ",\"hall_location\":"); he_strbuf_append_json_str(sb, m->hall_location);
    he_strbuf_append(sb, ",\"title\":"); he_strbuf_append_json_str(sb, m->title);
    he_strbuf_append(sb, ",\"description\":"); he_strbuf_append_json_str(sb, m->description);
    he_strbuf_append(sb, ",\"start_date\":"); he_strbuf_append_json_str(sb, m->start_date);
    he_strbuf_append(sb, ",\"end_date\":"); he_strbuf_append_json_str(sb, m->end_date);
    he_strbuf_append(sb, ",\"status\":"); he_strbuf_append_json_str(sb, m->status);
    he_strbuf_appendf(sb, ",\"created_by\":%d,", m->created_by);
    he_strbuf_append(sb, "\"created_at\":"); he_strbuf_append_json_str(sb, m->created_at);
    he_strbuf_append(sb, "}");
}

static bool get_maint_by_id(sqlite3 *db, int maint_id, HeMaintenance *out) {
    const char *sql =
        "SELECT m.id, m.hall_id, h.name, h.location, m.title, m.description, "
        "       m.start_date, m.end_date, m.status, IFNULL(m.created_by, 0), m.created_at "
        "FROM Maintenance m JOIN Halls h ON h.id = m.hall_id WHERE m.id = ? LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, maint_id);
    bool found = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (out) populate_maint_from_stmt(stmt, out);
        found = true;
    }
    sqlite3_finalize(stmt);
    return found;
}

bool he_maintenance_list_json(sqlite3 *db, int hall_id_filter, const char *status_filter,
                                HeStrBuf *json_out) {
    const char *sql =
        "SELECT m.id, m.hall_id, h.name, h.location, m.title, m.description, "
        "       m.start_date, m.end_date, m.status, IFNULL(m.created_by, 0), m.created_at "
        "FROM Maintenance m "
        "JOIN Halls h ON h.id = m.hall_id "
        "WHERE (?1 <= 0 OR m.hall_id = ?1) AND (?2 = '' OR m.status = ?2) "
        "ORDER BY CASE WHEN m.status IN ('In Progress', 'Scheduled') THEN 0 ELSE 1 END, m.start_date ASC;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, hall_id_filter);
    sqlite3_bind_text(stmt, 2, status_filter ? status_filter : "", -1, SQLITE_TRANSIENT);

    he_strbuf_append(json_out, "[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        HeMaintenance m;
        populate_maint_from_stmt(stmt, &m);
        if (!first) he_strbuf_append(json_out, ",");
        first = false;
        he_maintenance_to_json(&m, json_out);
    }
    he_strbuf_append(json_out, "]");
    sqlite3_finalize(stmt);
    return true;
}

int he_maintenance_create(sqlite3 *db, int hall_id, const char *title, const char *description,
                          const char *start_date, const char *end_date, int created_by,
                          HeMaintenance *maint_out, char *err_msg, size_t err_size) {
    HeHall hall;
    if (!he_halls_get_by_id(db, hall_id, &hall)) {
        he_strlcpy(err_msg, "Selected community hall does not exist.", err_size);
        return 404;
    }
    if (!he_validate_nonempty(title, 3, 150)) {
        he_strlcpy(err_msg, "Maintenance title must be between 3 and 150 characters.", err_size);
        return 400;
    }
    if (!he_validate_date(start_date) || !he_validate_date(end_date)) {
        he_strlcpy(err_msg, "Start and end dates must be valid YYYY-MM-DD dates.", err_size);
        return 400;
    }
    if (strcmp(end_date, start_date) < 0) {
        he_strlcpy(err_msg, "End date cannot be earlier than start date.", err_size);
        return 400;
    }

    if (sqlite3_exec(db, "BEGIN IMMEDIATE;", NULL, NULL, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database lock error.", err_size);
        return 503;
    }

    /* Prevent scheduling maintenance over already Approved bookings */
    const char *sql_chk =
        "SELECT booking_code, booking_date FROM Bookings "
        "WHERE hall_id = ? AND status = 'Approved' AND booking_date >= ? AND booking_date <= ? LIMIT 1;";
    sqlite3_stmt *st_chk = NULL;
    if (sqlite3_prepare_v2(db, sql_chk, -1, &st_chk, NULL) == SQLITE_OK) {
        sqlite3_bind_int(st_chk, 1, hall_id);
        sqlite3_bind_text(st_chk, 2, start_date, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(st_chk, 3, end_date, -1, SQLITE_TRANSIENT);
        if (sqlite3_step(st_chk) == SQLITE_ROW) {
            const char *bcode = (const char *)sqlite3_column_text(st_chk, 0);
            const char *bdate = (const char *)sqlite3_column_text(st_chk, 1);
            snprintf(err_msg, err_size,
                     "Maintenance window conflicts with approved booking %s on %s. Cancel or reschedule that booking first.",
                     bcode ? bcode : "", bdate ? bdate : "");
            sqlite3_finalize(st_chk);
            sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
            return 409;
        }
        sqlite3_finalize(st_chk);
    }

    const char *sql_ins =
        "INSERT INTO Maintenance (hall_id, title, description, start_date, end_date, status, created_by) "
        "VALUES (?, ?, ?, ?, ?, 'Scheduled', ?);";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql_ins, -1, &stmt, NULL) != SQLITE_OK) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Database error scheduling maintenance.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, hall_id);
    sqlite3_bind_text(stmt, 2, title, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, description ? description : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, start_date, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, end_date, -1, SQLITE_TRANSIENT);
    if (created_by > 0) sqlite3_bind_int(stmt, 6, created_by);
    else sqlite3_bind_null(stmt, 6);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Failed to save maintenance record.", err_size);
        return 500;
    }

    int new_id = (int)sqlite3_last_insert_rowid(db);
    sqlite3_exec(db, "COMMIT;", NULL, NULL, NULL);

    if (maint_out) get_maint_by_id(db, new_id, maint_out);
    return 201;
}

int he_maintenance_update_status(sqlite3 *db, int maint_id, const char *new_status,
                                 HeMaintenance *maint_out, char *err_msg, size_t err_size) {
    if (!new_status ||
        (strcmp(new_status, "Scheduled") != 0 &&
         strcmp(new_status, "In Progress") != 0 &&
         strcmp(new_status, "Completed") != 0 &&
         strcmp(new_status, "Cancelled") != 0)) {
        he_strlcpy(err_msg, "Status must be Scheduled, In Progress, Completed, or Cancelled.", err_size);
        return 400;
    }

    HeMaintenance existing;
    if (!get_maint_by_id(db, maint_id, &existing)) {
        he_strlcpy(err_msg, "Maintenance record not found.", err_size);
        return 404;
    }

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE Maintenance SET status = ? WHERE id = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating maintenance status.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, new_status, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 2, maint_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Failed to update maintenance status.", err_size);
        return 500;
    }

    /* Sync Hall operational status if maintenance enters or leaves In Progress */
    if (strcmp(new_status, "In Progress") == 0) {
        sqlite3_stmt *sth = NULL;
        if (sqlite3_prepare_v2(db, "UPDATE Halls SET status = 'Maintenance' WHERE id = ?;", -1, &sth, NULL) == SQLITE_OK) {
            sqlite3_bind_int(sth, 1, existing.hall_id);
            sqlite3_step(sth);
            sqlite3_finalize(sth);
        }
    } else if (strcmp(existing.status, "In Progress") == 0 &&
               (strcmp(new_status, "Completed") == 0 || strcmp(new_status, "Cancelled") == 0)) {
        sqlite3_stmt *sth = NULL;
        if (sqlite3_prepare_v2(db,
            "UPDATE Halls SET status = 'Available' "
            "WHERE id = ? AND NOT EXISTS (SELECT 1 FROM Maintenance WHERE hall_id = ? AND status = 'In Progress');",
            -1, &sth, NULL) == SQLITE_OK) {
            sqlite3_bind_int(sth, 1, existing.hall_id);
            sqlite3_bind_int(sth, 2, existing.hall_id);
            sqlite3_step(sth);
            sqlite3_finalize(sth);
        }
    }

    if (maint_out) get_maint_by_id(db, maint_id, maint_out);
    return 200;
}

int he_maintenance_delete(sqlite3 *db, int maint_id, char *err_msg, size_t err_size) {
    HeMaintenance existing;
    if (!get_maint_by_id(db, maint_id, &existing)) {
        he_strlcpy(err_msg, "Maintenance record not found.", err_size);
        return 404;
    }

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "DELETE FROM Maintenance WHERE id = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error deleting maintenance.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, maint_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Failed to delete maintenance record.", err_size);
        return 500;
    }
    return 200;
}
