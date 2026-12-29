#include "owners.h"
#include "bookings.h"
#include "halls.h"
#include "maintenance.h"
#include "security.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <time.h>

static void normalize_hall_code(const char *src, char *dst, size_t dst_size) {
    if (!dst || dst_size == 0) return;
    dst[0] = '\0';
    if (!src) return;
    char tmp[64];
    he_strlcpy(tmp, src, sizeof(tmp));
    he_trim(tmp);
    size_t i = 0;
    for (; tmp[i] && i + 1 < dst_size; ++i) {
        dst[i] = (char)toupper((unsigned char)tmp[i]);
    }
    dst[i] = '\0';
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

static void prune_expired_owner_sessions(sqlite3 *db) {
    sqlite3_exec(db, "DELETE FROM OwnerSessions WHERE expires_at <= datetime('now');", NULL, NULL, NULL);
}

static void populate_owner_from_stmt(sqlite3_stmt *stmt, HeHallOwner *o) {
    memset(o, 0, sizeof(*o));
    o->id = sqlite3_column_int(stmt, 0);
    o->hall_id = sqlite3_column_int(stmt, 1);
    he_strlcpy(o->hall_code, (const char *)sqlite3_column_text(stmt, 2), sizeof(o->hall_code));
    he_strlcpy(o->hall_name, (const char *)sqlite3_column_text(stmt, 3), sizeof(o->hall_name));
    he_strlcpy(o->hall_location, (const char *)sqlite3_column_text(stmt, 4), sizeof(o->hall_location));
    he_strlcpy(o->owner_name, (const char *)sqlite3_column_text(stmt, 5), sizeof(o->owner_name));
    he_strlcpy(o->email, (const char *)sqlite3_column_text(stmt, 6), sizeof(o->email));
    he_strlcpy(o->phone, (const char *)sqlite3_column_text(stmt, 7), sizeof(o->phone));
    o->is_active = sqlite3_column_int(stmt, 8) ? 1 : 0;
    he_strlcpy(o->last_login_at, (const char *)sqlite3_column_text(stmt, 9), sizeof(o->last_login_at));
    he_strlcpy(o->created_at, (const char *)sqlite3_column_text(stmt, 10), sizeof(o->created_at));
}

void he_owner_to_json(const HeHallOwner *o, HeStrBuf *sb) {
    he_strbuf_append(sb, "{");
    he_strbuf_appendf(sb, "\"id\":%d,", o->id);
    he_strbuf_appendf(sb, "\"hall_id\":%d,", o->hall_id);
    he_strbuf_append(sb, "\"hall_code\":"); he_strbuf_append_json_str(sb, o->hall_code);
    he_strbuf_append(sb, ",\"hall_name\":"); he_strbuf_append_json_str(sb, o->hall_name);
    he_strbuf_append(sb, ",\"hall_location\":"); he_strbuf_append_json_str(sb, o->hall_location);
    he_strbuf_append(sb, ",\"owner_name\":"); he_strbuf_append_json_str(sb, o->owner_name);
    he_strbuf_append(sb, ",\"email\":"); he_strbuf_append_json_str(sb, o->email);
    he_strbuf_append(sb, ",\"phone\":"); he_strbuf_append_json_str(sb, o->phone);
    he_strbuf_appendf(sb, ",\"is_active\":%s", o->is_active ? "true" : "false");
    he_strbuf_append(sb, ",\"last_login_at\":"); he_strbuf_append_json_str(sb, o->last_login_at);
    he_strbuf_append(sb, ",\"created_at\":"); he_strbuf_append_json_str(sb, o->created_at);
    he_strbuf_append(sb, "}");
}

static bool get_owner_by_hall_id(sqlite3 *db, int hall_id, HeHallOwner *out) {
    const char *sql =
        "SELECT o.id, h.id, h.hall_code, h.name, h.location, "
        "       o.owner_name, o.email, o.phone, o.is_active, o.last_login_at, o.created_at "
        "FROM HallOwnerHalls hoh "
        "JOIN HallOwners o ON o.id = hoh.owner_id "
        "JOIN Halls h ON h.id = hoh.hall_id "
        "WHERE h.id = ? LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, hall_id);
    bool found = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (out) populate_owner_from_stmt(stmt, out);
        found = true;
    }
    sqlite3_finalize(stmt);
    return found;
}

static int resolve_hall_id(sqlite3 *db, int hall_id, const char *hall_code_in) {
    if (hall_id > 0) {
        HeHall h;
        return he_halls_get_by_id(db, hall_id, &h) ? h.id : -1;
    }
    char code[32];
    normalize_hall_code(hall_code_in, code, sizeof(code));
    if (code[0] == '\0') return -1;

    sqlite3_stmt *stmt = NULL;
    int resolved = -1;
    if (sqlite3_prepare_v2(db, "SELECT id FROM Halls WHERE UPPER(hall_code) = ? LIMIT 1;", -1, &stmt, NULL) == SQLITE_OK) {
        sqlite3_bind_text(stmt, 1, code, -1, SQLITE_TRANSIENT);
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            resolved = sqlite3_column_int(stmt, 0);
        }
        sqlite3_finalize(stmt);
    }
    return resolved;
}

static bool create_owner_session(sqlite3 *db, int owner_id, int hall_id,
                                 char *token_out, size_t token_size) {
    prune_expired_owner_sessions(db);
    if (!he_generate_token(token_out, 32)) return false;

    const char *sql =
        "INSERT INTO OwnerSessions (token, owner_id, active_hall_id, expires_at) "
        "VALUES (?, ?, ?, datetime('now', '+7 days'));";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_text(stmt, 1, token_out, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 2, owner_id);
    sqlite3_bind_int(stmt, 3, hall_id);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    (void)token_size;
    return rc == SQLITE_DONE;
}

static void revoke_owner_sessions(sqlite3 *db, int owner_id) {
    sqlite3_stmt *st = NULL;
    if (sqlite3_prepare_v2(db, "DELETE FROM OwnerSessions WHERE owner_id = ?;", -1, &st, NULL) == SQLITE_OK) {
        sqlite3_bind_int(st, 1, owner_id);
        sqlite3_step(st);
        sqlite3_finalize(st);
    }
}

int he_owners_create_or_assign(sqlite3 *db, int hall_id, const char *hall_code_in,
                               const char *owner_name, const char *email, const char *phone,
                               const char *password, HeHallOwner *owner_out,
                               char *err_msg, size_t err_size) {
    int target_hall_id = resolve_hall_id(db, hall_id, hall_code_in);
    if (target_hall_id <= 0) {
        he_strlcpy(err_msg, "Selected community hall was not found.", err_size);
        return 404;
    }

    char clean_name[128], clean_email[128], clean_phone[32];
    he_strlcpy(clean_name, owner_name ? owner_name : "", sizeof(clean_name));
    he_strlcpy(clean_email, email ? email : "", sizeof(clean_email));
    he_strlcpy(clean_phone, phone ? phone : "", sizeof(clean_phone));
    he_trim(clean_name);
    he_trim(clean_email);
    he_trim(clean_phone);

    if (!he_validate_nonempty(clean_name, 2, 120)) {
        he_strlcpy(err_msg, "Hall Owner name must be between 2 and 120 characters.", err_size);
        return 400;
    }
    if (clean_email[0] != '\0' && !he_validate_email(clean_email)) {
        he_strlcpy(err_msg, "Owner email format is invalid.", err_size);
        return 400;
    }
    if (!password || strlen(password) < 8) {
        he_strlcpy(err_msg, "Assigned password must be at least 8 characters long.", err_size);
        return 400;
    }

    char hash[HE_MAX_HASH];
    if (!he_hash_password(password, hash, sizeof(hash))) {
        he_strlcpy(err_msg, "Failed to hash owner password securely.", err_size);
        return 500;
    }

    if (sqlite3_exec(db, "BEGIN IMMEDIATE;", NULL, NULL, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database busy, please retry.", err_size);
        return 503;
    }

    HeHallOwner existing;
    bool has_existing = get_owner_by_hall_id(db, target_hall_id, &existing);

    if (has_existing) {
        const char *upd_sql =
            "UPDATE HallOwners SET owner_name = ?, email = ?, phone = ?, password_hash = ?, is_active = 1 "
            "WHERE id = ?;";
        sqlite3_stmt *stmt = NULL;
        if (sqlite3_prepare_v2(db, upd_sql, -1, &stmt, NULL) != SQLITE_OK) {
            sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
            he_strlcpy(err_msg, "Database error updating hall owner.", err_size);
            return 500;
        }
        sqlite3_bind_text(stmt, 1, clean_name, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stmt, 2, clean_email, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stmt, 3, clean_phone, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stmt, 4, hash, -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(stmt, 5, existing.id);
        int rc = sqlite3_step(stmt);
        sqlite3_finalize(stmt);
        if (rc != SQLITE_DONE) {
            sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
            he_strlcpy(err_msg, "Failed to update hall owner record.", err_size);
            return 500;
        }
        revoke_owner_sessions(db, existing.id);
        sqlite3_exec(db, "COMMIT;", NULL, NULL, NULL);
        if (owner_out) get_owner_by_hall_id(db, target_hall_id, owner_out);
        return 200;
    }

    const char *ins_owner =
        "INSERT INTO HallOwners (owner_name, email, phone, password_hash, is_active) "
        "VALUES (?, ?, ?, ?, 1);";
    sqlite3_stmt *sto = NULL;
    if (sqlite3_prepare_v2(db, ins_owner, -1, &sto, NULL) != SQLITE_OK) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Database error creating hall owner.", err_size);
        return 500;
    }
    sqlite3_bind_text(sto, 1, clean_name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(sto, 2, clean_email, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(sto, 3, clean_phone, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(sto, 4, hash, -1, SQLITE_TRANSIENT);
    int rc = sqlite3_step(sto);
    sqlite3_finalize(sto);
    if (rc != SQLITE_DONE) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Failed to create hall owner account.", err_size);
        return 500;
    }
    int owner_id = (int)sqlite3_last_insert_rowid(db);

    sqlite3_stmt *stl = NULL;
    if (sqlite3_prepare_v2(db, "INSERT INTO HallOwnerHalls (owner_id, hall_id) VALUES (?, ?);", -1, &stl, NULL) != SQLITE_OK) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Database error linking owner to hall.", err_size);
        return 500;
    }
    sqlite3_bind_int(stl, 1, owner_id);
    sqlite3_bind_int(stl, 2, target_hall_id);
    rc = sqlite3_step(stl);
    sqlite3_finalize(stl);
    if (rc != SQLITE_DONE) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Failed to assign hall to owner account.", err_size);
        return 409;
    }

    sqlite3_exec(db, "COMMIT;", NULL, NULL, NULL);
    if (owner_out) get_owner_by_hall_id(db, target_hall_id, owner_out);
    return 201;
}

bool he_owners_list_all_json(sqlite3 *db, HeStrBuf *json_out) {
    const char *sql =
        "SELECT h.id, h.hall_code, h.name, h.location, h.contact_name, h.contact_phone, h.contact_email, "
        "       COALESCE(o.id, 0), COALESCE(o.owner_name, ''), COALESCE(o.email, ''), COALESCE(o.phone, ''), "
        "       COALESCE(o.is_active, 0), COALESCE(o.last_login_at, ''), COALESCE(o.created_at, ''), "
        "       (SELECT COUNT(*) FROM Bookings b WHERE b.hall_id = h.id) AS booking_count "
        "FROM Halls h "
        "LEFT JOIN HallOwnerHalls hoh ON hoh.hall_id = h.id "
        "LEFT JOIN HallOwners o ON o.id = hoh.owner_id "
        "ORDER BY h.id ASC;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;

    he_strbuf_append(json_out, "[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        if (!first) he_strbuf_append(json_out, ",");
        first = false;
        int owner_id = sqlite3_column_int(stmt, 7);
        he_strbuf_append(json_out, "{");
        he_strbuf_appendf(json_out, "\"hall_id\":%d,", sqlite3_column_int(stmt, 0));
        he_strbuf_append(json_out, "\"hall_code\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 1));
        he_strbuf_append(json_out, ",\"hall_name\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 2));
        he_strbuf_append(json_out, ",\"hall_location\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 3));
        he_strbuf_append(json_out, ",\"suggested_contact_name\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 4));
        he_strbuf_append(json_out, ",\"suggested_contact_phone\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 5));
        he_strbuf_append(json_out, ",\"suggested_contact_email\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 6));
        he_strbuf_appendf(json_out, ",\"booking_count\":%d,", sqlite3_column_int(stmt, 14));
        he_strbuf_append(json_out, "\"owner\":");
        if (owner_id > 0) {
            he_strbuf_append(json_out, "{");
            he_strbuf_appendf(json_out, "\"id\":%d,", owner_id);
            he_strbuf_appendf(json_out, "\"hall_id\":%d,", sqlite3_column_int(stmt, 0));
            he_strbuf_append(json_out, "\"hall_code\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 1));
            he_strbuf_append(json_out, ",\"hall_name\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 2));
            he_strbuf_append(json_out, ",\"hall_location\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 3));
            he_strbuf_append(json_out, ",\"owner_name\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 8));
            he_strbuf_append(json_out, ",\"email\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 9));
            he_strbuf_append(json_out, ",\"phone\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 10));
            he_strbuf_appendf(json_out, ",\"is_active\":%s,", sqlite3_column_int(stmt, 11) ? "true" : "false");
            he_strbuf_append(json_out, "\"last_login_at\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 12));
            he_strbuf_append(json_out, ",\"created_at\":"); he_strbuf_append_json_str(json_out, (const char *)sqlite3_column_text(stmt, 13));
            he_strbuf_append(json_out, "}");
        } else {
            he_strbuf_append(json_out, "null");
        }
        he_strbuf_append(json_out, "}");
    }
    he_strbuf_append(json_out, "]");
    sqlite3_finalize(stmt);
    return true;
}

int he_owners_reset_password(sqlite3 *db, int owner_id, const char *new_password,
                             char *err_msg, size_t err_size) {
    if (owner_id <= 0) {
        he_strlcpy(err_msg, "Invalid hall owner ID.", err_size);
        return 400;
    }
    if (!new_password || strlen(new_password) < 8) {
        he_strlcpy(err_msg, "New password must be at least 8 characters long.", err_size);
        return 400;
    }
    char hash[HE_MAX_HASH];
    if (!he_hash_password(new_password, hash, sizeof(hash))) {
        he_strlcpy(err_msg, "Failed to hash password securely.", err_size);
        return 500;
    }

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE HallOwners SET password_hash = ? WHERE id = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error resetting owner password.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, hash, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 2, owner_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE || sqlite3_changes(db) == 0) {
        he_strlcpy(err_msg, "Hall owner account not found.", err_size);
        return 404;
    }
    revoke_owner_sessions(db, owner_id);
    return 200;
}

int he_owners_set_active(sqlite3 *db, int owner_id, int is_active,
                         char *err_msg, size_t err_size) {
    if (owner_id <= 0) {
        he_strlcpy(err_msg, "Invalid hall owner ID.", err_size);
        return 400;
    }
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE HallOwners SET is_active = ? WHERE id = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating owner status.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, is_active ? 1 : 0);
    sqlite3_bind_int(stmt, 2, owner_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE || sqlite3_changes(db) == 0) {
        he_strlcpy(err_msg, "Hall owner account not found.", err_size);
        return 404;
    }
    if (!is_active) {
        revoke_owner_sessions(db, owner_id);
    }
    return 200;
}

int he_owners_login(sqlite3 *db, const char *hall_code, const char *password,
                    char *token_out, size_t token_size,
                    HeHallOwner *owner_out, HeHall *hall_out,
                    char *err_msg, size_t err_size) {
    char code[32];
    normalize_hall_code(hall_code, code, sizeof(code));
    if (code[0] == '\0' || !password || strlen(password) == 0) {
        he_strlcpy(err_msg, "Hall ID and password are required.", err_size);
        return 400;
    }

    const char *sql =
        "SELECT o.id, h.id, h.hall_code, h.name, h.location, "
        "       o.owner_name, o.email, o.phone, o.is_active, o.last_login_at, o.created_at, o.password_hash "
        "FROM Halls h "
        "JOIN HallOwnerHalls hoh ON hoh.hall_id = h.id "
        "JOIN HallOwners o ON o.id = hoh.owner_id "
        "WHERE UPPER(h.hall_code) = ? LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error during Hall Owner sign-in.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, code, -1, SQLITE_TRANSIENT);

    if (sqlite3_step(stmt) != SQLITE_ROW) {
        sqlite3_finalize(stmt);
        he_strlcpy(err_msg, "Invalid Hall ID or password.", err_size);
        return 401;
    }

    HeHallOwner o;
    populate_owner_from_stmt(stmt, &o);
    char stored_hash[HE_MAX_HASH];
    he_strlcpy(stored_hash, (const char *)sqlite3_column_text(stmt, 11), sizeof(stored_hash));
    sqlite3_finalize(stmt);

    if (!he_verify_password(password, stored_hash)) {
        he_strlcpy(err_msg, "Invalid Hall ID or password.", err_size);
        return 401;
    }
    if (!o.is_active) {
        he_strlcpy(err_msg, "This Hall Owner account has been deactivated by the administrator.", err_size);
        return 403;
    }

    if (!create_owner_session(db, o.id, o.hall_id, token_out, token_size)) {
        he_strlcpy(err_msg, "Failed to create secure Hall Owner session.", err_size);
        return 500;
    }

    sqlite3_stmt *stu = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE HallOwners SET last_login_at = datetime('now') WHERE id = ?;", -1, &stu, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stu, 1, o.id);
        sqlite3_step(stu);
        sqlite3_finalize(stu);
    }

    if (owner_out) get_owner_by_hall_id(db, o.hall_id, owner_out);
    if (hall_out) he_halls_get_by_id(db, o.hall_id, hall_out);
    return 200;
}

bool he_owners_verify_token(sqlite3 *db, const char *token, HeHallOwner *owner_out) {
    if (!token || strlen(token) < 32) return false;
    const char *sql =
        "SELECT o.id, h.id, h.hall_code, h.name, h.location, "
        "       o.owner_name, o.email, o.phone, o.is_active, o.last_login_at, o.created_at "
        "FROM OwnerSessions s "
        "JOIN HallOwners o ON o.id = s.owner_id "
        "JOIN HallOwnerHalls hoh ON hoh.owner_id = s.owner_id AND hoh.hall_id = s.active_hall_id "
        "JOIN Halls h ON h.id = s.active_hall_id "
        "WHERE s.token = ? AND s.expires_at > datetime('now') AND o.is_active = 1 "
        "LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_text(stmt, 1, token, -1, SQLITE_TRANSIENT);

    bool valid = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (owner_out) populate_owner_from_stmt(stmt, owner_out);
        valid = true;
    }
    sqlite3_finalize(stmt);
    return valid;
}

bool he_owners_logout(sqlite3 *db, const char *token) {
    if (!token || strlen(token) == 0) return false;
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "DELETE FROM OwnerSessions WHERE token = ?;", -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_text(stmt, 1, token, -1, SQLITE_TRANSIENT);
    sqlite3_step(stmt);
    int changed = sqlite3_changes(db);
    sqlite3_finalize(stmt);
    return changed > 0;
}

bool he_owners_verify_hall_access(sqlite3 *db, int owner_id, int hall_id) {
    if (!db || owner_id <= 0 || hall_id <= 0) return false;
    const char *sql =
        "SELECT 1 FROM HallOwnerHalls hoh "
        "JOIN HallOwners o ON o.id = hoh.owner_id "
        "WHERE hoh.owner_id = ? AND hoh.hall_id = ? AND o.is_active = 1 LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, owner_id);
    sqlite3_bind_int(stmt, 2, hall_id);
    bool ok = (sqlite3_step(stmt) == SQLITE_ROW);
    sqlite3_finalize(stmt);
    return ok;
}

static int query_int_for_hall(sqlite3 *db, const char *sql, int hall_id) {
    sqlite3_stmt *stmt = NULL;
    int val = 0;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stmt, 1, hall_id);
        if (sqlite3_step(stmt) == SQLITE_ROW) val = sqlite3_column_int(stmt, 0);
        sqlite3_finalize(stmt);
    }
    return val;
}

static double query_double_for_hall(sqlite3 *db, const char *sql, int hall_id) {
    sqlite3_stmt *stmt = NULL;
    double val = 0.0;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stmt, 1, hall_id);
        if (sqlite3_step(stmt) == SQLITE_ROW) val = sqlite3_column_double(stmt, 0);
        sqlite3_finalize(stmt);
    }
    return val;
}

bool he_owners_get_dashboard_json(sqlite3 *db, const HeHallOwner *owner, HeStrBuf *json_out) {
    if (!db || !owner || !json_out || owner->hall_id <= 0) return false;
    int hid = owner->hall_id;

    HeHall hall;
    if (!he_halls_get_by_id(db, hid, &hall)) return false;

    HeOwnerDashboardStats st;
    memset(&st, 0, sizeof(st));
    st.total_bookings = query_int_for_hall(db, "SELECT COUNT(*) FROM Bookings WHERE hall_id = ?;", hid);
    st.pending_bookings = query_int_for_hall(db, "SELECT COUNT(*) FROM Bookings WHERE hall_id = ? AND status = 'Pending';", hid);
    st.approved_bookings = query_int_for_hall(db, "SELECT COUNT(*) FROM Bookings WHERE hall_id = ? AND status = 'Approved';", hid);
    st.rejected_bookings = query_int_for_hall(db, "SELECT COUNT(*) FROM Bookings WHERE hall_id = ? AND status = 'Rejected';", hid);
    st.cancelled_bookings = query_int_for_hall(db, "SELECT COUNT(*) FROM Bookings WHERE hall_id = ? AND status = 'Cancelled';", hid);
    st.emergency_bookings = query_int_for_hall(db, "SELECT COUNT(*) FROM Bookings WHERE hall_id = ? AND is_emergency = 1;", hid);
    st.upcoming_maintenance = query_int_for_hall(db, "SELECT COUNT(*) FROM Maintenance WHERE hall_id = ? AND status IN ('Scheduled', 'In Progress');", hid);
    st.confirmed_revenue = query_double_for_hall(db, "SELECT COALESCE(SUM(total_price), 0) FROM Bookings WHERE hall_id = ? AND status = 'Approved';", hid);
    st.pending_revenue = query_double_for_hall(db, "SELECT COALESCE(SUM(total_price), 0) FROM Bookings WHERE hall_id = ? AND status = 'Pending';", hid);

    he_strbuf_append(json_out, "{\"owner\":");
    he_owner_to_json(owner, json_out);
    he_strbuf_append(json_out, ",\"hall\":");
    he_hall_to_json(&hall, json_out);
    he_strbuf_append(json_out, ",\"photos\":");
    if (!he_hall_photos_list_json(db, hid, json_out)) {
        he_strbuf_append(json_out, "[]");
    }
    he_strbuf_append(json_out, ",\"stats\":{");
    he_strbuf_appendf(json_out, "\"total_bookings\":%d,", st.total_bookings);
    he_strbuf_appendf(json_out, "\"pending_bookings\":%d,", st.pending_bookings);
    he_strbuf_appendf(json_out, "\"approved_bookings\":%d,", st.approved_bookings);
    he_strbuf_appendf(json_out, "\"rejected_bookings\":%d,", st.rejected_bookings);
    he_strbuf_appendf(json_out, "\"cancelled_bookings\":%d,", st.cancelled_bookings);
    he_strbuf_appendf(json_out, "\"emergency_bookings\":%d,", st.emergency_bookings);
    he_strbuf_appendf(json_out, "\"upcoming_maintenance\":%d,", st.upcoming_maintenance);
    he_strbuf_appendf(json_out, "\"confirmed_revenue\":%.2f,", st.confirmed_revenue);
    he_strbuf_appendf(json_out, "\"pending_revenue\":%.2f", st.pending_revenue);
    he_strbuf_append(json_out, "}}");
    return true;
}

static void today_ist_yyyy_mm_dd(char *out, size_t out_size) {
    time_t now_utc = time(NULL);
    time_t ist = now_utc + 19800;
    struct tm tm_ist;
    gmtime_r(&ist, &tm_ist);
    if (out_size > 0 && strftime(out, out_size, "%Y-%m-%d", &tm_ist) == 0) {
        out[0] = '\0';
    }
}

int he_owners_list_bookings_json(sqlite3 *db, int authorized_hall_id,
                                 const char *period, const char *ref_date,
                                 const char *specific_date, const char *status_filter,
                                 const char *search_q, HeStrBuf *json_out,
                                 char *err_msg, size_t err_size) {
    if (!db || authorized_hall_id <= 0 || !json_out) {
        he_strlcpy(err_msg, "Authorized hall context missing.", err_size);
        return 403;
    }

    char clean_period[16] = "all";
    if (period && period[0]) {
        he_strlcpy(clean_period, period, sizeof(clean_period));
        he_trim(clean_period);
        for (size_t i = 0; clean_period[i]; ++i) clean_period[i] = (char)tolower((unsigned char)clean_period[i]);
    }
    if (strcmp(clean_period, "all") != 0 &&
        strcmp(clean_period, "daily") != 0 &&
        strcmp(clean_period, "weekly") != 0 &&
        strcmp(clean_period, "monthly") != 0) {
        he_strlcpy(err_msg, "Period filter must be all, daily, weekly, or monthly.", err_size);
        return 400;
    }

    char clean_specific[16] = "";
    if (specific_date && specific_date[0]) {
        he_strlcpy(clean_specific, specific_date, sizeof(clean_specific));
        he_trim(clean_specific);
        if (clean_specific[0] && !he_validate_date(clean_specific)) {
            he_strlcpy(err_msg, "Date filter must be in YYYY-MM-DD format.", err_size);
            return 400;
        }
    }

    char clean_ref[16] = "";
    if (ref_date && ref_date[0]) {
        he_strlcpy(clean_ref, ref_date, sizeof(clean_ref));
        he_trim(clean_ref);
        if (!he_validate_date(clean_ref)) {
            he_strlcpy(err_msg, "Reference date must be in YYYY-MM-DD format.", err_size);
            return 400;
        }
    } else {
        today_ist_yyyy_mm_dd(clean_ref, sizeof(clean_ref));
    }

    char clean_status[24] = "";
    if (status_filter && status_filter[0]) {
        he_strlcpy(clean_status, status_filter, sizeof(clean_status));
        he_trim(clean_status);
        if (strcmp(clean_status, "Pending") != 0 &&
            strcmp(clean_status, "Approved") != 0 &&
            strcmp(clean_status, "Rejected") != 0 &&
            strcmp(clean_status, "Cancelled") != 0) {
            he_strlcpy(err_msg, "Invalid booking status filter.", err_size);
            return 400;
        }
    }

    char clean_q[128] = "", escaped_q[256] = "";
    if (search_q && search_q[0]) {
        he_strlcpy(clean_q, search_q, sizeof(clean_q));
        he_trim(clean_q);
        escape_like_term(clean_q, escaped_q, sizeof(escaped_q));
    }

    /* Strictly locked to authorized_hall_id from verified OwnerSessions token */
    HeStrBuf sql;
    he_strbuf_init(&sql, 1600);
    he_strbuf_append(&sql,
        "SELECT b.id, b.booking_code, b.hall_id, h.name, h.location, "
        "       b.user_id, u.full_name, u.email, u.phone, "
        "       b.event_title, b.event_type, b.attendees, b.booking_date, "
        "       b.start_time, b.end_time, b.total_price, b.is_emergency, "
        "       b.base_price, b.emergency_charge, b.notes, b.status, "
        "       b.admin_remarks, b.confirmation_code, b.created_at, b.updated_at, "
        "       h.hall_code, b.payment_status "
        "FROM Bookings b "
        "JOIN Halls h ON h.id = b.hall_id "
        "JOIN Users u ON u.id = b.user_id "
        "WHERE b.hall_id = ?1 ");

    if (clean_status[0]) {
        he_strbuf_append(&sql, " AND b.status = ?2 ");
    } else {
        he_strbuf_append(&sql, " AND (?2 = '' OR b.status = ?2) ");
    }

    if (clean_specific[0]) {
        he_strbuf_append(&sql, " AND b.booking_date = ?3 ");
    } else if (strcmp(clean_period, "daily") == 0) {
        he_strbuf_append(&sql, " AND b.booking_date = ?3 ");
    } else if (strcmp(clean_period, "weekly") == 0) {
        /* ISO week (Mon–Sun) containing ?3 */
        he_strbuf_append(&sql,
            " AND b.booking_date >= date(?3, 'weekday 0', '-6 days') "
            " AND b.booking_date <= date(?3, 'weekday 0') ");
    } else if (strcmp(clean_period, "monthly") == 0) {
        he_strbuf_append(&sql, " AND substr(b.booking_date, 1, 7) = substr(?3, 1, 7) ");
    }

    if (escaped_q[0]) {
        he_strbuf_append(&sql,
            " AND (LOWER(b.booking_code) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\' "
            "   OR LOWER(u.full_name) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\' "
            "   OR LOWER(b.event_title) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\' "
            "   OR LOWER(u.phone) LIKE '%' || LOWER(?4) || '%' ESCAPE '\\') ");
    }

    he_strbuf_append(&sql,
        " ORDER BY CASE WHEN b.status = 'Pending' THEN 0 ELSE 1 END, "
        "          b.booking_date DESC, b.start_time ASC, b.id DESC;");

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql.data, -1, &stmt, NULL) != SQLITE_OK) {
        he_strbuf_free(&sql);
        he_strlcpy(err_msg, "Database error loading hall bookings.", err_size);
        return 500;
    }

    sqlite3_bind_int(stmt, 1, authorized_hall_id);
    sqlite3_bind_text(stmt, 2, clean_status, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, clean_specific[0] ? clean_specific : clean_ref, -1, SQLITE_TRANSIENT);
    if (escaped_q[0]) {
        sqlite3_bind_text(stmt, 4, escaped_q, -1, SQLITE_TRANSIENT);
    }

    he_strbuf_append(json_out, "[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        HeBooking b;
        memset(&b, 0, sizeof(b));
        b.id = sqlite3_column_int(stmt, 0);
        he_strlcpy(b.booking_code, (const char *)sqlite3_column_text(stmt, 1), sizeof(b.booking_code));
        b.hall_id = sqlite3_column_int(stmt, 2);
        he_strlcpy(b.hall_name, (const char *)sqlite3_column_text(stmt, 3), sizeof(b.hall_name));
        he_strlcpy(b.hall_location, (const char *)sqlite3_column_text(stmt, 4), sizeof(b.hall_location));
        b.user_id = sqlite3_column_int(stmt, 5);
        he_strlcpy(b.user_name, (const char *)sqlite3_column_text(stmt, 6), sizeof(b.user_name));
        he_strlcpy(b.user_email, (const char *)sqlite3_column_text(stmt, 7), sizeof(b.user_email));
        he_strlcpy(b.user_phone, (const char *)sqlite3_column_text(stmt, 8), sizeof(b.user_phone));
        he_strlcpy(b.event_title, (const char *)sqlite3_column_text(stmt, 9), sizeof(b.event_title));
        he_strlcpy(b.event_type, (const char *)sqlite3_column_text(stmt, 10), sizeof(b.event_type));
        b.attendees = sqlite3_column_int(stmt, 11);
        he_strlcpy(b.booking_date, (const char *)sqlite3_column_text(stmt, 12), sizeof(b.booking_date));
        he_strlcpy(b.start_time, (const char *)sqlite3_column_text(stmt, 13), sizeof(b.start_time));
        he_strlcpy(b.end_time, (const char *)sqlite3_column_text(stmt, 14), sizeof(b.end_time));
        b.total_price = sqlite3_column_double(stmt, 15);
        b.is_emergency = sqlite3_column_int(stmt, 16) ? 1 : 0;
        b.base_price = sqlite3_column_double(stmt, 17);
        b.emergency_charge = sqlite3_column_double(stmt, 18);
        if (b.base_price <= 0.0 && b.total_price > 0.0 && b.is_emergency == 0) {
            b.base_price = b.total_price;
        }
        he_strlcpy(b.notes, (const char *)sqlite3_column_text(stmt, 19), sizeof(b.notes));
        he_strlcpy(b.status, (const char *)sqlite3_column_text(stmt, 20), sizeof(b.status));
        he_strlcpy(b.admin_remarks, (const char *)sqlite3_column_text(stmt, 21), sizeof(b.admin_remarks));
        he_strlcpy(b.confirmation_code, (const char *)sqlite3_column_text(stmt, 22), sizeof(b.confirmation_code));
        he_strlcpy(b.created_at, (const char *)sqlite3_column_text(stmt, 23), sizeof(b.created_at));
        he_strlcpy(b.updated_at, (const char *)sqlite3_column_text(stmt, 24), sizeof(b.updated_at));
        he_strlcpy(b.hall_code, (const char *)sqlite3_column_text(stmt, 25), sizeof(b.hall_code));
        const char *ps = (const char *)sqlite3_column_text(stmt, 26);
        he_strlcpy(b.payment_status, (ps && ps[0]) ? ps : "Pending", sizeof(b.payment_status));

        if (!first) he_strbuf_append(json_out, ",");
        first = false;
        he_booking_to_json(&b, json_out);
    }
    he_strbuf_append(json_out, "]");

    sqlite3_finalize(stmt);
    he_strbuf_free(&sql);
    return 200;
}

int he_owners_decide_booking(sqlite3 *db, int authorized_hall_id, int booking_id,
                             const char *new_status, const char *remarks,
                             HeBooking *booking_out, char *err_msg, size_t err_size) {
    HeBooking b;
    if (!he_bookings_get_by_id(db, booking_id, &b)) {
        he_strlcpy(err_msg, "Booking record not found.", err_size);
        return 404;
    }
    if (b.hall_id != authorized_hall_id) {
        he_strlcpy(err_msg, "Access denied: booking does not belong to your assigned hall.", err_size);
        return 403;
    }
    return he_bookings_admin_decide(db, booking_id, new_status, remarks, booking_out, err_msg, err_size);
}

int he_owners_update_payment_status(sqlite3 *db, int authorized_hall_id, int booking_id,
                                    const char *payment_status, HeBooking *booking_out,
                                    char *err_msg, size_t err_size) {
    if (!payment_status ||
        (strcmp(payment_status, "Pending") != 0 &&
         strcmp(payment_status, "Paid") != 0 &&
         strcmp(payment_status, "Unpaid") != 0 &&
         strcmp(payment_status, "Refunded") != 0)) {
        he_strlcpy(err_msg, "Payment status must be Pending, Paid, Unpaid, or Refunded.", err_size);
        return 400;
    }
    HeBooking b;
    if (!he_bookings_get_by_id(db, booking_id, &b)) {
        he_strlcpy(err_msg, "Booking record not found.", err_size);
        return 404;
    }
    if (b.hall_id != authorized_hall_id) {
        he_strlcpy(err_msg, "Access denied: booking does not belong to your assigned hall.", err_size);
        return 403;
    }

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db,
        "UPDATE Bookings SET payment_status = ?, updated_at = datetime('now') WHERE id = ? AND hall_id = ?;",
        -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating payment status.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, payment_status, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 2, booking_id);
    sqlite3_bind_int(stmt, 3, authorized_hall_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Failed to update payment status.", err_size);
        return 500;
    }
    if (booking_out) he_bookings_get_by_id(db, booking_id, booking_out);
    return 200;
}

bool he_owners_list_maintenance_json(sqlite3 *db, int authorized_hall_id, HeStrBuf *json_out) {
    return he_maintenance_list_json(db, authorized_hall_id, "", json_out);
}

int he_owners_update_maintenance_status(sqlite3 *db, int authorized_hall_id, int maint_id,
                                        const char *status, HeMaintenance *maint_out,
                                        char *err_msg, size_t err_size) {
    sqlite3_stmt *chk = NULL;
    int hall_id = -1;
    if (sqlite3_prepare_v2(db, "SELECT hall_id FROM Maintenance WHERE id = ? LIMIT 1;", -1, &chk, NULL) == SQLITE_OK) {
        sqlite3_bind_int(chk, 1, maint_id);
        if (sqlite3_step(chk) == SQLITE_ROW) hall_id = sqlite3_column_int(chk, 0);
        sqlite3_finalize(chk);
    }
    if (hall_id <= 0) {
        he_strlcpy(err_msg, "Maintenance record not found.", err_size);
        return 404;
    }
    if (hall_id != authorized_hall_id) {
        he_strlcpy(err_msg, "Access denied: maintenance record does not belong to your assigned hall.", err_size);
        return 403;
    }
    return he_maintenance_update_status(db, maint_id, status, maint_out, err_msg, err_size);
}
