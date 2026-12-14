#ifndef HALLEASE_USERS_H
#define HALLEASE_USERS_H

#include "common.h"
#include "sqlite3.h"
#include <stdbool.h>

/* Check whether at least one admin exists in the Admin table */
bool he_users_has_admin(sqlite3 *db, bool *has_admin_out);

/* One-time bootstrap to claim the first admin account if none exists */
int he_users_setup_initial_admin(sqlite3 *db, const char *full_name, const char *email,
                                 const char *phone, const char *password,
                                 char *out_token, size_t token_size,
                                 HeUser *user_out, char *err_msg, size_t err_size);

/* Register a new community user (role='user') */
int he_users_register(sqlite3 *db, const char *full_name, const char *email,
                      const char *phone, const char *organization, const char *password,
                      char *out_token, size_t token_size,
                      HeUser *user_out, char *err_msg, size_t err_size);

/* Authenticate user or admin and issue a Bearer session token */
int he_users_login(sqlite3 *db, const char *email, const char *password,
                   char *out_token, size_t token_size,
                   HeUser *user_out, char *err_msg, size_t err_size);

/* Authenticate user enforcing an optional required role ('admin' or 'user') */
int he_users_login_with_role(sqlite3 *db, const char *email, const char *password,
                             const char *required_role,
                             char *out_token, size_t token_size,
                             HeUser *user_out, char *err_msg, size_t err_size);

/* Verify Bearer token and load user record */
bool he_users_verify_token(sqlite3 *db, const char *token, HeUser *user_out);

/* Verify user_id belongs to an active admin in both Users and Admin tables */
bool he_users_is_admin_record(sqlite3 *db, int user_id);

/* Revoke session token */
bool he_users_logout(sqlite3 *db, const char *token);

/* Authenticated user: update full_name, phone, and organization */
int he_users_update_profile(sqlite3 *db, int user_id, const char *full_name,
                            const char *phone, const char *organization,
                            HeUser *user_out, char *err_msg, size_t err_size);

/* Admin: list all registered users with booking counts */
bool he_users_list_all_json(sqlite3 *db, HeStrBuf *json_out);

/* Admin: activate or deactivate a user account */
int he_users_set_active(sqlite3 *db, int target_user_id, int actor_user_id, int is_active,
                        char *err_msg, size_t err_size);

/* Serialize single user to JSON */
void he_user_to_json(const HeUser *u, HeStrBuf *sb);

#endif /* HALLEASE_USERS_H */
