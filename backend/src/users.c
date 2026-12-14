#include "users.h"
#include "security.h"

#include <stdio.h>
#include <string.h>

static void populate_user_from_stmt(sqlite3_stmt *stmt, HeUser *u) {
    memset(u, 0, sizeof(*u));
    u->id = sqlite3_column_int(stmt, 0);
    he_strlcpy(u->full_name, (const char *)sqlite3_column_text(stmt, 1), sizeof(u->full_name));
    he_strlcpy(u->email, (const char *)sqlite3_column_text(stmt, 2), sizeof(u->email));
    he_strlcpy(u->phone, (const char *)sqlite3_column_text(stmt, 3), sizeof(u->phone));
    he_strlcpy(u->organization, (const char *)sqlite3_column_text(stmt, 4), sizeof(u->organization));
    he_strlcpy(u->role, (const char *)sqlite3_column_text(stmt, 5), sizeof(u->role));
    u->is_active = sqlite3_column_int(stmt, 6);
    he_strlcpy(u->created_at, (const char *)sqlite3_column_text(stmt, 7), sizeof(u->created_at));
}

void he_user_to_json(const HeUser *u, HeStrBuf *sb) {
    he_strbuf_append(sb, "{");
    he_strbuf_appendf(sb, "\"id\":%d,", u->id);
    he_strbuf_append(sb, "\"full_name\":"); he_strbuf_append_json_str(sb, u->full_name);
    he_strbuf_append(sb, ",\"email\":"); he_strbuf_append_json_str(sb, u->email);
    he_strbuf_append(sb, ",\"phone\":"); he_strbuf_append_json_str(sb, u->phone);
    he_strbuf_append(sb, ",\"organization\":"); he_strbuf_append_json_str(sb, u->organization);
    he_strbuf_append(sb, ",\"role\":"); he_strbuf_append_json_str(sb, u->role);
    he_strbuf_appendf(sb, ",\"is_active\":%s,", u->is_active ? "true" : "false");
    he_strbuf_appendf(sb, "\"booking_count\":%d,", u->booking_count);
    he_strbuf_append(sb, "\"created_at\":"); he_strbuf_append_json_str(sb, u->created_at);
    he_strbuf_append(sb, "}");
}

static void prune_expired_sessions(sqlite3 *db) {
    if (!db) return;
    sqlite3_exec(db, "DELETE FROM Sessions WHERE expires_at <= datetime('now');", NULL, NULL, NULL);
}

static bool create_session_token(sqlite3 *db, int user_id, const char *role,
                                 char *out_token, size_t token_size) {
    if (token_size < 65) return false;
    if (!he_generate_token(out_token, 32)) return false;

    prune_expired_sessions(db);

    const char *sql =
        "INSERT INTO Sessions (token, user_id, role, expires_at) "
        "VALUES (?, ?, ?, datetime('now', '+7 days'));";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;

    sqlite3_bind_text(stmt, 1, out_token, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 2, user_id);
    sqlite3_bind_text(stmt, 3, role, -1, SQLITE_TRANSIENT);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    return rc == SQLITE_DONE;
}

bool he_users_has_admin(sqlite3 *db, bool *has_admin_out) {
    if (!db || !has_admin_out) return false;
    *has_admin_out = false;
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "SELECT COUNT(*) FROM Admin;", -1, &stmt, NULL) != SQLITE_OK) {
        return false;
    }
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        *has_admin_out = sqlite3_column_int(stmt, 0) > 0;
    }
    sqlite3_finalize(stmt);
    return true;
}

bool he_users_is_admin_record(sqlite3 *db, int user_id) {
    if (!db || user_id <= 0) return false;
    const char *sql =
        "SELECT 1 FROM Users u "
        "JOIN Admin a ON a.user_id = u.id "
        "WHERE u.id = ? AND u.role = 'admin' AND u.is_active = 1 "
        "LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, user_id);
    bool is_adm = (sqlite3_step(stmt) == SQLITE_ROW);
    sqlite3_finalize(stmt);
    return is_adm;
}

int he_users_setup_initial_admin(sqlite3 *db, const char *full_name, const char *email,
                                 const char *phone, const char *password,
                                 char *out_token, size_t token_size,
                                 HeUser *user_out, char *err_msg, size_t err_size) {
    if (!he_validate_nonempty(full_name, 2, 100)) {
        he_strlcpy(err_msg, "Full name must be between 2 and 100 characters.", err_size);
        return 400;
    }
    if (!he_validate_email(email)) {
        he_strlcpy(err_msg, "Please enter a valid administrator email address.", err_size);
        return 400;
    }
    if (!password || strlen(password) < 8 || strlen(password) > 128) {
        he_strlcpy(err_msg, "Administrator password must be at least 8 characters.", err_size);
        return 400;
    }

    char hash[HE_MAX_HASH];
    if (!he_hash_password(password, hash, sizeof(hash))) {
        he_strlcpy(err_msg, "Failed to hash administrator password.", err_size);
        return 500;
    }

    /* Atomic check + insert so initial admin can only be claimed once */
    sqlite3_exec(db, "BEGIN IMMEDIATE;", NULL, NULL, NULL);

    bool has_admin = false;
    if (!he_users_has_admin(db, &has_admin) || has_admin) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Administrator account has already been initialized.", err_size);
        return 409;
    }

    const char *ins_u =
        "INSERT INTO Users (full_name, email, phone, organization, password_hash, role, is_active) "
        "VALUES (?, LOWER(?), ?, 'Municipal Operations', ?, 'admin', 1);";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, ins_u, -1, &stmt, NULL) != SQLITE_OK) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Database error preparing admin insert.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, full_name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, email, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, phone ? phone : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, hash, -1, SQLITE_TRANSIENT);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Email is already registered in the system.", err_size);
        return 409;
    }

    int uid = (int)sqlite3_last_insert_rowid(db);

    const char *ins_a =
        "INSERT INTO Admin (user_id, department, designation, permissions_level) "
        "VALUES (?, 'Civic Facilities & Operations', 'Chief Hall Administrator', 'full');";
    sqlite3_stmt *st_a = NULL;
    if (sqlite3_prepare_v2(db, ins_a, -1, &st_a, NULL) != SQLITE_OK) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Database error creating admin profile.", err_size);
        return 500;
    }
    sqlite3_bind_int(st_a, 1, uid);
    rc = sqlite3_step(st_a);
    sqlite3_finalize(st_a);
    if (rc != SQLITE_DONE) {
        sqlite3_exec(db, "ROLLBACK;", NULL, NULL, NULL);
        he_strlcpy(err_msg, "Failed to save admin profile.", err_size);
        return 500;
    }

    sqlite3_exec(db, "COMMIT;", NULL, NULL, NULL);

    if (!create_session_token(db, uid, "admin", out_token, token_size)) {
        he_strlcpy(err_msg, "Admin created, but failed to issue session token.", err_size);
        return 500;
    }

    if (user_out) {
        he_users_verify_token(db, out_token, user_out);
    }
    return 201;
}

int he_users_register(sqlite3 *db, const char *full_name, const char *email,
                      const char *phone, const char *organization, const char *password,
                      char *out_token, size_t token_size,
                      HeUser *user_out, char *err_msg, size_t err_size) {
    if (!he_validate_nonempty(full_name, 2, 100)) {
        he_strlcpy(err_msg, "Full name must be between 2 and 100 characters.", err_size);
        return 400;
    }
    if (!he_validate_email(email)) {
        he_strlcpy(err_msg, "Please provide a valid email address.", err_size);
        return 400;
    }
    if (!password || strlen(password) < 6 || strlen(password) > 128) {
        he_strlcpy(err_msg, "Password must be at least 6 characters.", err_size);
        return 400;
    }

    char hash[HE_MAX_HASH];
    if (!he_hash_password(password, hash, sizeof(hash))) {
        he_strlcpy(err_msg, "Failed to secure password.", err_size);
        return 500;
    }

    const char *sql =
        "INSERT INTO Users (full_name, email, phone, organization, password_hash, role, is_active) "
        "VALUES (?, LOWER(?), ?, ?, ?, 'user', 1);";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error during registration.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, full_name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, email, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, phone ? phone : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, organization ? organization : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, hash, -1, SQLITE_TRANSIENT);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "An account with this email already exists.", err_size);
        return 409;
    }

    int uid = (int)sqlite3_last_insert_rowid(db);
    if (!create_session_token(db, uid, "user", out_token, token_size)) {
        he_strlcpy(err_msg, "Account created, but failed to issue session token.", err_size);
        return 500;
    }
    if (user_out) {
        he_users_verify_token(db, out_token, user_out);
    }
    return 201;
}

int he_users_login_with_role(sqlite3 *db, const char *email, const char *password,
                             const char *required_role,
                             char *out_token, size_t token_size,
                             HeUser *user_out, char *err_msg, size_t err_size) {
    bool is_admin_portal = (required_role && strcmp(required_role, "admin") == 0);
    if (!he_validate_email(email) || !password || strlen(password) == 0) {
        he_strlcpy(err_msg,
                   is_admin_portal ? "Administrator email and password are required."
                                   : "Email and password are required.",
                   err_size);
        return 400;
    }

    const char *sql =
        "SELECT id, full_name, email, phone, organization, role, is_active, created_at, password_hash, "
        "(SELECT COUNT(*) FROM Bookings b WHERE b.user_id = Users.id) AS booking_count "
        "FROM Users WHERE LOWER(email) = LOWER(?) LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error during sign in.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, email, -1, SQLITE_TRANSIENT);

    if (sqlite3_step(stmt) != SQLITE_ROW) {
        sqlite3_finalize(stmt);
        he_strlcpy(err_msg,
                   is_admin_portal ? "Invalid administrator email or password."
                                   : "Invalid email or password.",
                   err_size);
        return 401;
    }

    HeUser u;
    populate_user_from_stmt(stmt, &u);
    char stored_hash[HE_MAX_HASH];
    he_strlcpy(stored_hash, (const char *)sqlite3_column_text(stmt, 8), sizeof(stored_hash));
    u.booking_count = sqlite3_column_int(stmt, 9);
    sqlite3_finalize(stmt);

    if (!he_verify_password(password, stored_hash)) {
        he_strlcpy(err_msg,
                   is_admin_portal ? "Invalid administrator email or password."
                                   : "Invalid email or password.",
                   err_size);
        return 401;
    }

    if (!u.is_active) {
        he_strlcpy(err_msg, "This account has been deactivated. Contact an administrator.", err_size);
        return 403;
    }

    if (required_role && strcmp(u.role, required_role) != 0) {
        he_strlcpy(err_msg,
                   is_admin_portal
                       ? "Access denied: administrator credentials are required for Admin Login."
                       : "Please use the Admin Login portal to sign in as an administrator.",
                   err_size);
        return 403;
    }

    if (is_admin_portal && !he_users_is_admin_record(db, u.id)) {
        he_strlcpy(err_msg, "Administrator record verification failed.", err_size);
        return 403;
    }

    if (!create_session_token(db, u.id, u.role, out_token, token_size)) {
        he_strlcpy(err_msg, "Failed to create session.", err_size);
        return 500;
    }

    if (strcmp(u.role, "admin") == 0) {
        sqlite3_stmt *st_adm = NULL;
        if (sqlite3_prepare_v2(db,
            "UPDATE Admin SET last_login_at = datetime('now') WHERE user_id = ?;",
            -1, &st_adm, NULL) == SQLITE_OK) {
            sqlite3_bind_int(st_adm, 1, u.id);
            sqlite3_step(st_adm);
            sqlite3_finalize(st_adm);
        }
    }

    if (user_out) {
        *user_out = u;
    }
    return 200;
}

int he_users_login(sqlite3 *db, const char *email, const char *password,
                   char *out_token, size_t token_size,
                   HeUser *user_out, char *err_msg, size_t err_size) {
    return he_users_login_with_role(db, email, password, NULL,
                                    out_token, token_size, user_out, err_msg, err_size);
}

bool he_users_verify_token(sqlite3 *db, const char *token, HeUser *user_out) {
    if (!db || !token || strlen(token) < 32) return false;

    const char *sql =
        "SELECT u.id, u.full_name, u.email, u.phone, u.organization, u.role, u.is_active, u.created_at, "
        "(SELECT COUNT(*) FROM Bookings b WHERE b.user_id = u.id) AS booking_count "
        "FROM Sessions s "
        "JOIN Users u ON u.id = s.user_id "
        "WHERE s.token = ? AND s.expires_at > datetime('now') AND u.is_active = 1 AND s.role = u.role "
        "LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_text(stmt, 1, token, -1, SQLITE_TRANSIENT);

    bool ok = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (user_out) {
            populate_user_from_stmt(stmt, user_out);
            user_out->booking_count = sqlite3_column_int(stmt, 8);
        }
        ok = true;
    }
    sqlite3_finalize(stmt);
    return ok;
}

bool he_users_logout(sqlite3 *db, const char *token) {
    if (!db || !token) return false;
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "DELETE FROM Sessions WHERE token = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        return false;
    }
    sqlite3_bind_text(stmt, 1, token, -1, SQLITE_TRANSIENT);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    return rc == SQLITE_DONE;
}

int he_users_update_profile(sqlite3 *db, int user_id, const char *full_name,
                            const char *phone, const char *organization,
                            HeUser *user_out, char *err_msg, size_t err_size) {
    if (!he_validate_nonempty(full_name, 2, 100)) {
        he_strlcpy(err_msg, "Full name must be between 2 and 100 characters.", err_size);
        return 400;
    }

    const char *sql =
        "UPDATE Users SET full_name = ?, phone = ?, organization = ? "
        "WHERE id = ? AND is_active = 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating profile.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, full_name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, phone ? phone : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, organization ? organization : "", -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 4, user_id);
    int rc = sqlite3_step(stmt);
    int changes = sqlite3_changes(db);
    sqlite3_finalize(stmt);

    if (rc != SQLITE_DONE || changes == 0) {
        he_strlcpy(err_msg, "Active user account not found.", err_size);
        return 404;
    }

    if (user_out) {
        const char *q =
            "SELECT id, full_name, email, phone, organization, role, is_active, created_at, "
            "(SELECT COUNT(*) FROM Bookings b WHERE b.user_id = Users.id) AS booking_count "
            "FROM Users WHERE id = ? LIMIT 1;";
        sqlite3_stmt *st_q = NULL;
        if (sqlite3_prepare_v2(db, q, -1, &st_q, NULL) == SQLITE_OK) {
            sqlite3_bind_int(st_q, 1, user_id);
            if (sqlite3_step(st_q) == SQLITE_ROW) {
                populate_user_from_stmt(st_q, user_out);
                user_out->booking_count = sqlite3_column_int(st_q, 8);
            }
            sqlite3_finalize(st_q);
        }
    }
    return 200;
}

bool he_users_list_all_json(sqlite3 *db, HeStrBuf *json_out) {
    const char *sql =
        "SELECT u.id, u.full_name, u.email, u.phone, u.organization, u.role, u.is_active, u.created_at, "
        "(SELECT COUNT(*) FROM Bookings b WHERE b.user_id = u.id) AS booking_count "
        "FROM Users u ORDER BY u.role ASC, u.created_at DESC;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;

    he_strbuf_append(json_out, "[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        HeUser u;
        populate_user_from_stmt(stmt, &u);
        u.booking_count = sqlite3_column_int(stmt, 8);
        if (!first) he_strbuf_append(json_out, ",");
        first = false;
        he_user_to_json(&u, json_out);
    }
    he_strbuf_append(json_out, "]");
    sqlite3_finalize(stmt);
    return true;
}

int he_users_set_active(sqlite3 *db, int target_user_id, int actor_user_id, int is_active,
                        char *err_msg, size_t err_size) {
    if (target_user_id == actor_user_id && !is_active) {
        he_strlcpy(err_msg, "Administrators cannot deactivate their own active account.", err_size);
        return 400;
    }

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE Users SET is_active = ? WHERE id = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating user status.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, is_active ? 1 : 0);
    sqlite3_bind_int(stmt, 2, target_user_id);
    int rc = sqlite3_step(stmt);
    int changes = sqlite3_changes(db);
    sqlite3_finalize(stmt);

    if (rc != SQLITE_DONE || changes == 0) {
        he_strlcpy(err_msg, "User account not found.", err_size);
        return 404;
    }

    if (!is_active) {
        sqlite3_stmt *st_del = NULL;
        if (sqlite3_prepare_v2(db, "DELETE FROM Sessions WHERE user_id = ?;", -1, &st_del, NULL) == SQLITE_OK) {
            sqlite3_bind_int(st_del, 1, target_user_id);
            sqlite3_step(st_del);
            sqlite3_finalize(st_del);
        }
    }
    return 200;
}
