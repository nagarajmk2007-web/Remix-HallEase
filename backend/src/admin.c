#include "admin.h"
#include "bookings.h"

#include <stdio.h>
#include <string.h>

static int query_int(sqlite3 *db, const char *sql) {
    sqlite3_stmt *stmt = NULL;
    int val = 0;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) == SQLITE_OK) {
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            val = sqlite3_column_int(stmt, 0);
        }
        sqlite3_finalize(stmt);
    }
    return val;
}

static double query_double(sqlite3 *db, const char *sql) {
    sqlite3_stmt *stmt = NULL;
    double val = 0.0;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) == SQLITE_OK) {
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            val = sqlite3_column_double(stmt, 0);
        }
        sqlite3_finalize(stmt);
    }
    return val;
}

bool he_admin_get_stats(sqlite3 *db, HeDashboardStats *s) {
    if (!db || !s) return false;
    memset(s, 0, sizeof(*s));

    s->total_halls          = query_int(db, "SELECT COUNT(*) FROM Halls;");
    s->available_halls      = query_int(db, "SELECT COUNT(*) FROM Halls WHERE status = 'Available';");
    s->total_bookings       = query_int(db, "SELECT COUNT(*) FROM Bookings;");
    s->pending_bookings     = query_int(db, "SELECT COUNT(*) FROM Bookings WHERE status = 'Pending';");
    s->approved_bookings    = query_int(db, "SELECT COUNT(*) FROM Bookings WHERE status = 'Approved';");
    s->rejected_bookings    = query_int(db, "SELECT COUNT(*) FROM Bookings WHERE status = 'Rejected';");
    s->cancelled_bookings   = query_int(db, "SELECT COUNT(*) FROM Bookings WHERE status = 'Cancelled';");
    s->emergency_bookings   = query_int(db, "SELECT COUNT(*) FROM Bookings WHERE is_emergency = 1;");
    s->upcoming_maintenance = query_int(db, "SELECT COUNT(*) FROM Maintenance WHERE status IN ('Scheduled', 'In Progress');");
    s->total_users          = query_int(db, "SELECT COUNT(*) FROM Users WHERE role = 'user';");
    s->confirmed_revenue    = query_double(db, "SELECT IFNULL(SUM(total_price), 0) FROM Bookings WHERE status = 'Approved';");
    s->emergency_revenue    = query_double(db, "SELECT IFNULL(SUM(emergency_charge), 0) FROM Bookings WHERE is_emergency = 1 AND status = 'Approved';");
    return true;
}

bool he_admin_dashboard_json(sqlite3 *db, int admin_user_id, HeStrBuf *json_out) {
    HeDashboardStats s;
    if (!he_admin_get_stats(db, &s)) return false;

    HeEmergencySettings es;
    he_emergency_settings_get(db, &es);

    HeAdminProfile prof;
    memset(&prof, 0, sizeof(prof));
    const char *sql_prof =
        "SELECT a.id, a.user_id, u.full_name, u.email, a.department, a.designation, a.permissions_level, a.last_login_at "
        "FROM Admin a JOIN Users u ON u.id = a.user_id WHERE a.user_id = ? LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql_prof, -1, &stmt, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stmt, 1, admin_user_id);
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            prof.id = sqlite3_column_int(stmt, 0);
            prof.user_id = sqlite3_column_int(stmt, 1);
            he_strlcpy(prof.full_name, (const char *)sqlite3_column_text(stmt, 2), sizeof(prof.full_name));
            he_strlcpy(prof.email, (const char *)sqlite3_column_text(stmt, 3), sizeof(prof.email));
            he_strlcpy(prof.department, (const char *)sqlite3_column_text(stmt, 4), sizeof(prof.department));
            he_strlcpy(prof.designation, (const char *)sqlite3_column_text(stmt, 5), sizeof(prof.designation));
            he_strlcpy(prof.permissions_level, (const char *)sqlite3_column_text(stmt, 6), sizeof(prof.permissions_level));
            he_strlcpy(prof.last_login_at, (const char *)sqlite3_column_text(stmt, 7), sizeof(prof.last_login_at));
        }
        sqlite3_finalize(stmt);
    }

    he_strbuf_append(json_out, "{");
    he_strbuf_append(json_out, "\"stats\":{");
    he_strbuf_appendf(json_out, "\"total_halls\":%d,", s.total_halls);
    he_strbuf_appendf(json_out, "\"available_halls\":%d,", s.available_halls);
    he_strbuf_appendf(json_out, "\"total_bookings\":%d,", s.total_bookings);
    he_strbuf_appendf(json_out, "\"pending_bookings\":%d,", s.pending_bookings);
    he_strbuf_appendf(json_out, "\"approved_bookings\":%d,", s.approved_bookings);
    he_strbuf_appendf(json_out, "\"rejected_bookings\":%d,", s.rejected_bookings);
    he_strbuf_appendf(json_out, "\"cancelled_bookings\":%d,", s.cancelled_bookings);
    he_strbuf_appendf(json_out, "\"emergency_bookings\":%d,", s.emergency_bookings);
    he_strbuf_appendf(json_out, "\"upcoming_maintenance\":%d,", s.upcoming_maintenance);
    he_strbuf_appendf(json_out, "\"total_users\":%d,", s.total_users);
    he_strbuf_appendf(json_out, "\"confirmed_revenue\":%.2f,", s.confirmed_revenue);
    he_strbuf_appendf(json_out, "\"emergency_revenue\":%.2f", s.emergency_revenue);
    he_strbuf_append(json_out, "},\"admin_profile\":{");
    he_strbuf_appendf(json_out, "\"id\":%d,\"user_id\":%d,", prof.id, prof.user_id);
    he_strbuf_append(json_out, "\"full_name\":"); he_strbuf_append_json_str(json_out, prof.full_name);
    he_strbuf_append(json_out, ",\"email\":"); he_strbuf_append_json_str(json_out, prof.email);
    he_strbuf_append(json_out, ",\"department\":"); he_strbuf_append_json_str(json_out, prof.department);
    he_strbuf_append(json_out, ",\"designation\":"); he_strbuf_append_json_str(json_out, prof.designation);
    he_strbuf_append(json_out, ",\"permissions_level\":"); he_strbuf_append_json_str(json_out, prof.permissions_level);
    he_strbuf_append(json_out, ",\"last_login_at\":"); he_strbuf_append_json_str(json_out, prof.last_login_at);
    he_strbuf_append(json_out, "},\"emergency_settings\":");
    he_emergency_settings_to_json(&es, json_out);
    he_strbuf_append(json_out, "}");
    return true;
}
