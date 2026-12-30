#include "common.h"
#include "security.h"
#include "db.h"
#include "users.h"
#include "halls.h"
#include "bookings.h"
#include "maintenance.h"
#include "admin.h"
#include "owners.h"
#include "reviews.h"
#include "mongoose.h"

#include <ctype.h>
#include <errno.h>
#include <math.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <time.h>

static volatile sig_atomic_t s_signo = 0;

static void signal_handler(int signo) {
    s_signo = signo;
}

typedef struct {
    sqlite3 *db;
    char webroot[256];
    char assets_root[256];
    char upload_dir[256];
} HeServerCtx;

static const char *JSON_HEADERS =
    "Content-Type: application/json; charset=utf-8\r\n"
    "X-Content-Type-Options: nosniff\r\n"
    "Cache-Control: no-store\r\n";

static void send_json(struct mg_connection *c, int status_code, const char *json_body) {
    mg_http_reply(c, status_code, JSON_HEADERS, "%s", json_body ? json_body : "{}");
}

static void send_error(struct mg_connection *c, int status_code, const char *message) {
    HeStrBuf sb;
    he_strbuf_init(&sb, 256);
    he_strbuf_append(&sb, "{\"error\":");
    he_strbuf_append_json_str(&sb, message ? message : "Request failed.");
    he_strbuf_append(&sb, "}");
    send_json(c, status_code, sb.data);
    he_strbuf_free(&sb);
}

static bool method_is(const struct mg_http_message *hm, const char *m) {
    return hm->method.len == strlen(m) && memcmp(hm->method.buf, m, hm->method.len) == 0;
}

static void json_copy_str(struct mg_str json, const char *path, char *out, size_t out_size) {
    if (!out || out_size == 0) return;
    out[0] = '\0';
    char *val = mg_json_get_str(json, path);
    if (val) {
        he_strlcpy(out, val, out_size);
        he_trim(out);
        free(val);
    }
}

static void mg_str_copy(struct mg_str s, char *out, size_t out_size) {
    if (!out || out_size == 0) return;
    out[0] = '\0';
    if (!s.buf || s.len == 0) return;
    size_t n = s.len < out_size - 1 ? s.len : out_size - 1;
    memcpy(out, s.buf, n);
    out[n] = '\0';
}

static void parse_hall_json_fields(struct mg_str body, HeHall *hin) {
    memset(hin, 0, sizeof(*hin));
    json_copy_str(body, "$.name", hin->name, sizeof(hin->name));
    json_copy_str(body, "$.location", hin->location, sizeof(hin->location));
    json_copy_str(body, "$.full_address", hin->full_address, sizeof(hin->full_address));
    json_copy_str(body, "$.village_or_town", hin->village_or_town, sizeof(hin->village_or_town));
    json_copy_str(body, "$.city", hin->city, sizeof(hin->city));
    json_copy_str(body, "$.district", hin->district, sizeof(hin->district));
    json_copy_str(body, "$.state", hin->state, sizeof(hin->state));
    json_copy_str(body, "$.pin_code", hin->pin_code, sizeof(hin->pin_code));
    json_copy_str(body, "$.description", hin->description, sizeof(hin->description));
    json_copy_str(body, "$.facilities", hin->facilities, sizeof(hin->facilities));
    json_copy_str(body, "$.image_url", hin->image_url, sizeof(hin->image_url));
    json_copy_str(body, "$.contact_name", hin->contact_name, sizeof(hin->contact_name));
    json_copy_str(body, "$.contact_phone", hin->contact_phone, sizeof(hin->contact_phone));
    json_copy_str(body, "$.contact_email", hin->contact_email, sizeof(hin->contact_email));
    json_copy_str(body, "$.status", hin->status, sizeof(hin->status));
    hin->capacity = (int)mg_json_get_long(body, "$.capacity", 0);
    mg_json_get_num(body, "$.price_per_hour", &hin->price_per_hour);
    mg_json_get_num(body, "$.price_per_day", &hin->price_per_day);
    mg_json_get_num(body, "$.latitude", &hin->latitude);
    mg_json_get_num(body, "$.longitude", &hin->longitude);
}

static bool extract_bearer_token(struct mg_http_message *hm, char *token_out, size_t token_size) {
    if (!token_out || token_size == 0) return false;
    token_out[0] = '\0';
    struct mg_str *auth = mg_http_get_header(hm, "Authorization");
    if (!auth || auth->len <= 7) return false;
    if (strncasecmp(auth->buf, "Bearer ", 7) != 0) return false;
    size_t tlen = auth->len - 7;
    if (tlen >= token_size) tlen = token_size - 1;
    memcpy(token_out, auth->buf + 7, tlen);
    token_out[tlen] = '\0';
    he_trim(token_out);
    return strlen(token_out) >= 32;
}

static bool extract_cookie_token(struct mg_http_message *hm, const char *cookie_name,
                                 char *token_out, size_t token_size) {
    if (!token_out || token_size == 0) return false;
    token_out[0] = '\0';
    struct mg_str *cookie = mg_http_get_header(hm, "Cookie");
    if (!cookie || cookie->len == 0) return false;
    size_t nlen = strlen(cookie_name);
    const char *p = cookie->buf;
    const char *end = cookie->buf + cookie->len;
    while (p < end) {
        while (p < end && (*p == ' ' || *p == '\t' || *p == ';')) p++;
        const char *eq = NULL;
        const char *semi = p;
        while (semi < end && *semi != ';') {
            if (!eq && *semi == '=') eq = semi;
            semi++;
        }
        if (eq && (size_t)(eq - p) == nlen && memcmp(p, cookie_name, nlen) == 0) {
            const char *vstart = eq + 1;
            size_t vlen = (size_t)(semi - vstart);
            if (vlen >= token_size) vlen = token_size - 1;
            memcpy(token_out, vstart, vlen);
            token_out[vlen] = '\0';
            he_trim(token_out);
            return strlen(token_out) >= 32;
        }
        p = semi + 1;
    }
    return false;
}

static bool extract_session_token(struct mg_http_message *hm, char *token_out,
                                  size_t token_size, bool *from_cookie_out) {
    if (from_cookie_out) *from_cookie_out = false;
    if (extract_bearer_token(hm, token_out, token_size)) {
        return true;
    }
    if (extract_cookie_token(hm, "he_session", token_out, token_size)) {
        if (from_cookie_out) *from_cookie_out = true;
        return true;
    }
    return false;
}

static bool is_https_request(struct mg_http_message *hm) {
    struct mg_str *xfp = mg_http_get_header(hm, "X-Forwarded-Proto");
    if (xfp && xfp->len >= 5 && strncasecmp(xfp->buf, "https", 5) == 0) return true;
    struct mg_str *orig = mg_http_get_header(hm, "Origin");
    if (orig && orig->len >= 8 && strncasecmp(orig->buf, "https://", 8) == 0) return true;
    return false;
}

static bool verify_cookie_csrf(struct mg_http_message *hm) {
    if (method_is(hm, "GET") || method_is(hm, "HEAD")) return true;
    struct mg_str *xrw = mg_http_get_header(hm, "X-Requested-With");
    if (xrw && xrw->len == 12 && memcmp(xrw->buf, "HallEase-SPA", 12) == 0) return true;
    struct mg_str *orig = mg_http_get_header(hm, "Origin");
    struct mg_str *xfh = mg_http_get_header(hm, "X-Forwarded-Host");
    struct mg_str *host = xfh ? xfh : mg_http_get_header(hm, "Host");
    if (orig && host && orig->len > 8 && host->len > 0) {
        const char *scheme_end = strstr(orig->buf, "://");
        if (scheme_end && scheme_end < orig->buf + orig->len) {
            const char *ohost = scheme_end + 3;
            size_t ohost_len = (size_t)((orig->buf + orig->len) - ohost);
            if (ohost_len == host->len && strncasecmp(ohost, host->buf, host->len) == 0) {
                return true;
            }
        }
    }
    return false;
}

static void build_session_cookie_headers(struct mg_http_message *hm, const char *token,
                                         int max_age, char *out, size_t out_size) {
    if (is_https_request(hm)) {
        snprintf(out, out_size,
                 "%sSet-Cookie: he_session=%s; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=%d\r\n",
                 JSON_HEADERS, token ? token : "", max_age);
    } else {
        snprintf(out, out_size,
                 "%sSet-Cookie: he_session=%s; Path=/; HttpOnly; SameSite=Lax; Max-Age=%d\r\n",
                 JSON_HEADERS, token ? token : "", max_age);
    }
}

static bool require_auth(struct mg_connection *c, struct mg_http_message *hm,
                         sqlite3 *db, HeUser *user_out, bool admin_required) {
    char token[HE_MAX_TOKEN];
    bool from_cookie = false;
    if (!extract_session_token(hm, token, sizeof(token), &from_cookie) ||
        !he_users_verify_token(db, token, user_out)) {
        send_error(c, 401, "Authentication required. Please sign in.");
        return false;
    }
    if (from_cookie && !verify_cookie_csrf(hm)) {
        send_error(c, 403, "CSRF verification failed.");
        return false;
    }
    if (admin_required &&
        (strcmp(user_out->role, "admin") != 0 || !he_users_is_admin_record(db, user_out->id))) {
        send_error(c, 403, "Administrator access required.");
        return false;
    }
    return true;
}

static bool require_owner_auth(struct mg_connection *c, struct mg_http_message *hm,
                               sqlite3 *db, HeHallOwner *owner_out) {
    char token[HE_MAX_TOKEN];
    bool from_cookie = false;
    if (!extract_session_token(hm, token, sizeof(token), &from_cookie) ||
        !he_owners_verify_token(db, token, owner_out)) {
        send_error(c, 401, "Hall Owner authentication required. Please sign in with your Hall ID.");
        return false;
    }
    if (from_cookie && !verify_cookie_csrf(hm)) {
        send_error(c, 403, "CSRF verification failed.");
        return false;
    }
    if (!he_owners_verify_hall_access(db, owner_out->id, owner_out->hall_id)) {
        send_error(c, 403, "Assigned hall access revoked.");
        return false;
    }
    return true;
}

static bool reject_mismatched_hall_query(struct mg_connection *c, struct mg_http_message *hm,
                                         const HeHallOwner *owner) {
    char hid_s[32] = {0}, hcode_s[32] = {0};
    if (mg_http_get_var(&hm->query, "hall_id", hid_s, sizeof(hid_s)) > 0) {
        he_trim(hid_s);
        if (hid_s[0] != '\0') {
            int req_id = atoi(hid_s);
            if (req_id != owner->hall_id) {
                send_error(c, 403, "Access denied: you may only access your assigned hall.");
                return false;
            }
        }
    }
    if (mg_http_get_var(&hm->query, "hall_code", hcode_s, sizeof(hcode_s)) > 0) {
        he_trim(hcode_s);
        if (hcode_s[0] != '\0' && strcasecmp(hcode_s, owner->hall_code) != 0) {
            send_error(c, 403, "Access denied: you may only access your assigned hall.");
            return false;
        }
    }
    return true;
}

static int parse_positive_int(struct mg_str s) {
    if (!s.buf || s.len == 0 || s.len > 10) return -1;
    char tmp[16];
    memcpy(tmp, s.buf, s.len);
    tmp[s.len] = '\0';
    for (size_t i = 0; i < s.len; ++i) {
        if (tmp[i] < '0' || tmp[i] > '9') return -1;
    }
    long v = strtol(tmp, NULL, 10);
    return (v > 0 && v < 2147483647L) ? (int)v : -1;
}

static bool is_safe_upload_segment(const char *s, bool allow_dot) {
    if (!s || strlen(s) == 0 || strlen(s) > 96) return false;
    for (const char *p = s; *p; ++p) {
        unsigned char c = (unsigned char)*p;
        if (isalnum(c) || c == '_' || c == '-') continue;
        if (allow_dot && c == '.') continue;
        return false;
    }
    if (strstr(s, "..") != NULL) return false;
    return true;
}

static bool parse_optional_nonneg_int_param(struct mg_str query, const char *name,
                                            int default_val, int *out_val,
                                            const char *label, char *err, size_t err_size) {
    *out_val = default_val;
    char buf[32] = {0};
    int rc = mg_http_get_var(&query, name, buf, sizeof(buf));
    if (rc <= 0) return true;
    he_trim(buf);
    if (buf[0] == '\0') return true;
    for (size_t i = 0; buf[i] != '\0'; ++i) {
        if (!isdigit((unsigned char)buf[i])) {
            snprintf(err, err_size, "%s must be a non-negative whole number.", label);
            return false;
        }
    }
    errno = 0;
    char *endp = NULL;
    long v = strtol(buf, &endp, 10);
    if (errno == ERANGE || !endp || *endp != '\0' || v < 0 || v > 1000000L) {
        snprintf(err, err_size, "%s is out of valid range.", label);
        return false;
    }
    *out_val = (int)v;
    return true;
}

static bool parse_optional_nonneg_double_param(struct mg_str query, const char *name,
                                               double default_val, double *out_val,
                                               const char *label, char *err, size_t err_size) {
    *out_val = default_val;
    char buf[40] = {0};
    int rc = mg_http_get_var(&query, name, buf, sizeof(buf));
    if (rc <= 0) return true;
    he_trim(buf);
    if (buf[0] == '\0') return true;
    errno = 0;
    char *endp = NULL;
    double v = strtod(buf, &endp);
    if (errno == ERANGE || !endp || *endp != '\0' || !(v >= 0.0 && v <= 100000000.0)) {
        snprintf(err, err_size, "%s must be a valid non-negative number.", label);
        return false;
    }
    *out_val = v;
    return true;
}

static void handle_api(struct mg_connection *c, struct mg_http_message *hm, HeServerCtx *ctx) {
    sqlite3 *db = ctx->db;
    struct mg_str caps[4];

    /* Health check */
    if (mg_match(hm->uri, mg_str("/api/health"), NULL) && method_is(hm, "GET")) {
        send_json(c, 200, "{\"status\":\"ok\",\"service\":\"HallEase C/SQLite\",\"server\":\"Mongoose\"}");
        return;
    }

    /* Auth status (supports Customer, Admin, and Hall Owner isolated sessions) */
    if (mg_match(hm->uri, mg_str("/api/auth/status"), NULL) && method_is(hm, "GET")) {
        bool has_admin = false;
        he_users_has_admin(db, &has_admin);
        char token[HE_MAX_TOKEN];
        bool from_cookie = false;
        HeUser u;
        HeHallOwner ow;
        bool has_token = extract_session_token(hm, token, sizeof(token), &from_cookie);
        bool authed_user = has_token && he_users_verify_token(db, token, &u);
        bool authed_owner = has_token && !authed_user && he_owners_verify_token(db, token, &ow);

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_appendf(&sb, "{\"admin_exists\":%s,\"user\":", has_admin ? "true" : "false");
        if (authed_user) he_user_to_json(&u, &sb);
        else he_strbuf_append(&sb, "null");
        he_strbuf_append(&sb, ",\"owner\":");
        if (authed_owner) he_owner_to_json(&ow, &sb);
        else he_strbuf_append(&sb, "null");
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* One-time initial admin claim */
    if (mg_match(hm->uri, mg_str("/api/auth/setup-admin"), NULL) && method_is(hm, "POST")) {
        char full_name[128], email[128], phone[32], password[130];
        json_copy_str(hm->body, "$.full_name", full_name, sizeof(full_name));
        json_copy_str(hm->body, "$.email", email, sizeof(email));
        json_copy_str(hm->body, "$.phone", phone, sizeof(phone));
        json_copy_str(hm->body, "$.password", password, sizeof(password));

        char token[HE_MAX_TOKEN] = {0}, err[256] = {0};
        HeUser u;
        int code = he_users_setup_initial_admin(db, full_name, email, phone, password,
                                                token, sizeof(token), &u, err, sizeof(err));
        if (code != 201) {
            send_error(c, code, err);
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 512);
        he_strbuf_append(&sb, "{\"token\":");
        he_strbuf_append_json_str(&sb, token);
        he_strbuf_append(&sb, ",\"user\":");
        he_user_to_json(&u, &sb);
        he_strbuf_append(&sb, "}");
        char hdrs[512];
        build_session_cookie_headers(hm, token, 604800, hdrs, sizeof(hdrs));
        mg_http_reply(c, 201, hdrs, "%s", sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* User Registration */
    if (mg_match(hm->uri, mg_str("/api/auth/register"), NULL) && method_is(hm, "POST")) {
        char full_name[128], email[128], phone[32], org[128], password[130];
        json_copy_str(hm->body, "$.full_name", full_name, sizeof(full_name));
        json_copy_str(hm->body, "$.email", email, sizeof(email));
        json_copy_str(hm->body, "$.phone", phone, sizeof(phone));
        json_copy_str(hm->body, "$.organization", org, sizeof(org));
        json_copy_str(hm->body, "$.password", password, sizeof(password));

        char token[HE_MAX_TOKEN] = {0}, err[256] = {0};
        HeUser u;
        int code = he_users_register(db, full_name, email, phone, org, password,
                                     token, sizeof(token), &u, err, sizeof(err));
        if (code != 201) {
            send_error(c, code, err);
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 512);
        he_strbuf_append(&sb, "{\"token\":");
        he_strbuf_append_json_str(&sb, token);
        he_strbuf_append(&sb, ",\"user\":");
        he_user_to_json(&u, &sb);
        he_strbuf_append(&sb, "}");
        char hdrs[512];
        build_session_cookie_headers(hm, token, 604800, hdrs, sizeof(hdrs));
        mg_http_reply(c, 201, hdrs, "%s", sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Login (Customer / General) */
    if (mg_match(hm->uri, mg_str("/api/auth/login"), NULL) && method_is(hm, "POST")) {
        char email[128], password[130];
        json_copy_str(hm->body, "$.email", email, sizeof(email));
        json_copy_str(hm->body, "$.password", password, sizeof(password));

        char token[HE_MAX_TOKEN] = {0}, err[256] = {0};
        HeUser u;
        int code = he_users_login(db, email, password, token, sizeof(token), &u, err, sizeof(err));
        if (code != 200) {
            send_error(c, code, err);
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 512);
        he_strbuf_append(&sb, "{\"token\":");
        he_strbuf_append_json_str(&sb, token);
        he_strbuf_append(&sb, ",\"user\":");
        he_user_to_json(&u, &sb);
        he_strbuf_append(&sb, "}");
        char hdrs[512];
        build_session_cookie_headers(hm, token, 604800, hdrs, sizeof(hdrs));
        mg_http_reply(c, 200, hdrs, "%s", sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Admin Login (Strictly role='admin' verified against Users + Admin tables) */
    if (mg_match(hm->uri, mg_str("/api/auth/admin/login"), NULL) && method_is(hm, "POST")) {
        char email[128], password[130];
        json_copy_str(hm->body, "$.email", email, sizeof(email));
        json_copy_str(hm->body, "$.password", password, sizeof(password));

        char token[HE_MAX_TOKEN] = {0}, err[256] = {0};
        HeUser u;
        int code = he_users_login_with_role(db, email, password, "admin",
                                            token, sizeof(token), &u, err, sizeof(err));
        if (code != 200) {
            send_error(c, code, err);
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 512);
        he_strbuf_append(&sb, "{\"token\":");
        he_strbuf_append_json_str(&sb, token);
        he_strbuf_append(&sb, ",\"user\":");
        he_user_to_json(&u, &sb);
        he_strbuf_append(&sb, "}");
        char hdrs[512];
        build_session_cookie_headers(hm, token, 604800, hdrs, sizeof(hdrs));
        mg_http_reply(c, 200, hdrs, "%s", sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Admin Forgot Password guidance (non-enumerating, no unauthenticated reset) */
    if (mg_match(hm->uri, mg_str("/api/auth/admin/forgot-password"), NULL) && method_is(hm, "POST")) {
        char email[128];
        json_copy_str(hm->body, "$.email", email, sizeof(email));
        if (!he_validate_email(email)) {
            send_error(c, 400, "Please enter a valid administrator email address.");
            return;
        }
        send_json(c, 200,
                  "{\"ok\":true,\"email_delivery_configured\":false,"
                  "\"message\":\"Automated password-reset email delivery is not enabled on this server. "
                  "To recover administrator access, contact your system administrator or configure "
                  "HALLEASE_ADMIN_EMAIL / HALLEASE_ADMIN_PASSWORD in the backend environment before startup.\"}");
        return;
    }

    /* Hall Owner Login (Strictly Hall ID + Password verified against HallOwners + HallOwnerHalls) */
    if (mg_match(hm->uri, mg_str("/api/auth/owner/login"), NULL) && method_is(hm, "POST")) {
        char hall_code[64] = {0}, password[130] = {0};
        json_copy_str(hm->body, "$.hall_id", hall_code, sizeof(hall_code));
        if (hall_code[0] == '\0') {
            json_copy_str(hm->body, "$.hall_code", hall_code, sizeof(hall_code));
        }
        json_copy_str(hm->body, "$.password", password, sizeof(password));

        char token[HE_MAX_TOKEN] = {0}, err[256] = {0};
        HeHallOwner ow;
        HeHall h;
        int code = he_owners_login(db, hall_code, password,
                                   token, sizeof(token), &ow, &h, err, sizeof(err));
        if (code != 200) {
            send_error(c, code, err);
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"token\":");
        he_strbuf_append_json_str(&sb, token);
        he_strbuf_append(&sb, ",\"owner\":");
        he_owner_to_json(&ow, &sb);
        he_strbuf_append(&sb, ",\"hall\":");
        he_hall_to_json(&h, &sb);
        he_strbuf_append(&sb, "}");
        char hdrs[512];
        build_session_cookie_headers(hm, token, 604800, hdrs, sizeof(hdrs));
        mg_http_reply(c, 200, hdrs, "%s", sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Logout (revokes token in both Sessions and OwnerSessions) */
    if (mg_match(hm->uri, mg_str("/api/auth/logout"), NULL) && method_is(hm, "POST")) {
        char token[HE_MAX_TOKEN];
        bool from_cookie = false;
        if (extract_session_token(hm, token, sizeof(token), &from_cookie)) {
            if (!from_cookie || verify_cookie_csrf(hm)) {
                he_users_logout(db, token);
                he_owners_logout(db, token);
            }
        }
        char hdrs[512];
        build_session_cookie_headers(hm, "", 0, hdrs, sizeof(hdrs));
        mg_http_reply(c, 200, hdrs, "%s", "{\"ok\":true}");
        return;
    }

    /* Me & Profile Update */
    if (mg_match(hm->uri, mg_str("/api/auth/me"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;
        HeStrBuf sb;
        he_strbuf_init(&sb, 512);
        he_strbuf_append(&sb, "{\"user\":");
        he_user_to_json(&u, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/auth/profile"), NULL) && method_is(hm, "PUT")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        char full_name[128], phone[32], org[128];
        json_copy_str(hm->body, "$.full_name", full_name, sizeof(full_name));
        json_copy_str(hm->body, "$.phone", phone, sizeof(phone));
        json_copy_str(hm->body, "$.organization", org, sizeof(org));

        HeUser updated;
        char err[256] = {0};
        int code = he_users_update_profile(db, u.id, full_name, phone, org, &updated, err, sizeof(err));
        if (code != 200) {
            send_error(c, code, err);
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 512);
        he_strbuf_append(&sb, "{\"user\":");
        he_user_to_json(&updated, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Halls list & create */
    if (mg_match(hm->uri, mg_str("/api/halls"), NULL)) {
        if (method_is(hm, "GET")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, false)) return;

            char search[128] = "", location[128] = "", min_cap_s[16] = "", max_price_s[32] = "", status[32] = "";
            mg_http_get_var(&hm->query, "search", search, sizeof(search));
            mg_http_get_var(&hm->query, "location", location, sizeof(location));
            mg_http_get_var(&hm->query, "min_capacity", min_cap_s, sizeof(min_cap_s));
            mg_http_get_var(&hm->query, "max_price", max_price_s, sizeof(max_price_s));
            mg_http_get_var(&hm->query, "status", status, sizeof(status));

            int min_cap = atoi(min_cap_s);
            double max_price = atof(max_price_s);

            HeStrBuf sb;
            he_strbuf_init(&sb, 4096);
            he_strbuf_append(&sb, "{\"halls\":");
            if (!he_halls_list_json(db, search, location, min_cap, max_price, status, &sb)) {
                he_strbuf_free(&sb);
                send_error(c, 500, "Failed to load halls.");
                return;
            }
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "POST")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;

            HeHall hin;
            parse_hall_json_fields(hm->body, &hin);

            HeHall hout;
            char err[256] = {0};
            int code = he_halls_create(db, &hin, &hout, err, sizeof(err));
            if (code != 201) {
                send_error(c, code, err);
                return;
            }
            HeStrBuf sb;
            he_strbuf_init(&sb, 1024);
            he_strbuf_append(&sb, "{\"hall\":");
            he_hall_to_json(&hout, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 201, sb.data);
            he_strbuf_free(&sb);
            return;
        }
    }

    /* Smart search filter dropdown options: GET /api/halls/filter-options */
    if (mg_match(hm->uri, mg_str("/api/halls/filter-options"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        if (!he_halls_filter_options_json(db, &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load location filter options.");
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Real-time search suggestions: GET /api/halls/suggestions?q=...&limit=... */
    if (mg_match(hm->uri, mg_str("/api/halls/suggestions"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        char q[160] = {0};
        mg_http_get_var(&hm->query, "q", q, sizeof(q));
        if (q[0] == '\0') {
            mg_http_get_var(&hm->query, "query", q, sizeof(q));
        }

        int limit = 8;
        char err[256] = {0};
        if (!parse_optional_nonneg_int_param(hm->query, "limit", 8, &limit, "Suggestion limit", err, sizeof(err))) {
            send_error(c, 400, err);
            return;
        }

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"suggestions\":");
        if (!he_halls_suggestions_json(db, q, limit, &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load search suggestions.");
            return;
        }
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Smart search & multi-filter: GET /api/halls/search */
    if (mg_match(hm->uri, mg_str("/api/halls/search"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        HeHallSearchParams sp;
        memset(&sp, 0, sizeof(sp));

        mg_http_get_var(&hm->query, "q", sp.query, sizeof(sp.query));
        if (sp.query[0] == '\0') {
            mg_http_get_var(&hm->query, "search", sp.query, sizeof(sp.query));
        }
        mg_http_get_var(&hm->query, "state", sp.state, sizeof(sp.state));
        mg_http_get_var(&hm->query, "district", sp.district, sizeof(sp.district));
        mg_http_get_var(&hm->query, "city", sp.city, sizeof(sp.city));
        mg_http_get_var(&hm->query, "village", sp.village, sizeof(sp.village));
        mg_http_get_var(&hm->query, "pin_code", sp.pin_code, sizeof(sp.pin_code));
        mg_http_get_var(&hm->query, "price_basis", sp.price_basis, sizeof(sp.price_basis));
        mg_http_get_var(&hm->query, "capacity_category", sp.capacity_category, sizeof(sp.capacity_category));
        mg_http_get_var(&hm->query, "facilities", sp.facilities, sizeof(sp.facilities));
        mg_http_get_var(&hm->query, "event_date", sp.event_date, sizeof(sp.event_date));
        if (sp.event_date[0] == '\0') {
            mg_http_get_var(&hm->query, "date", sp.event_date, sizeof(sp.event_date));
        }
        mg_http_get_var(&hm->query, "start_time", sp.start_time, sizeof(sp.start_time));
        mg_http_get_var(&hm->query, "end_time", sp.end_time, sizeof(sp.end_time));
        mg_http_get_var(&hm->query, "sort", sp.sort, sizeof(sp.sort));

        char avail_s[16] = {0};
        mg_http_get_var(&hm->query, "available_only", avail_s, sizeof(avail_s));
        he_trim(avail_s);
        sp.available_only = (strcasecmp(avail_s, "true") == 0 ||
                             strcmp(avail_s, "1") == 0 ||
                             strcasecmp(avail_s, "yes") == 0);

        char err[256] = {0};
        if (!parse_optional_nonneg_double_param(hm->query, "min_price", 0.0, &sp.min_price, "Minimum price", err, sizeof(err)) ||
            !parse_optional_nonneg_double_param(hm->query, "max_price", 0.0, &sp.max_price, "Maximum price", err, sizeof(err)) ||
            !parse_optional_nonneg_double_param(hm->query, "min_rating", 0.0, &sp.min_rating, "Minimum rating", err, sizeof(err)) ||
            !parse_optional_nonneg_int_param(hm->query, "min_capacity", 0, &sp.min_capacity, "Minimum capacity", err, sizeof(err)) ||
            !parse_optional_nonneg_int_param(hm->query, "max_capacity", 0, &sp.max_capacity, "Maximum capacity", err, sizeof(err)) ||
            !parse_optional_nonneg_int_param(hm->query, "page", 1, &sp.page, "Page number", err, sizeof(err)) ||
            !parse_optional_nonneg_int_param(hm->query, "limit", 6, &sp.limit, "Page limit", err, sizeof(err))) {
            send_error(c, 400, err);
            return;
        }
        if (sp.page <= 0) sp.page = 1;
        if (sp.limit <= 0) sp.limit = 6;

        HeStrBuf sb;
        he_strbuf_init(&sb, 8192);
        int code = he_halls_search_json(db, &sp, &sb, err, sizeof(err));
        if (code != 200) {
            he_strbuf_free(&sb);
            send_error(c, code, err);
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Replace hall photo: POST /api/halls/:id/photos/:photo_id/replace */
    if (mg_match(hm->uri, mg_str("/api/halls/*/photos/*/replace"), caps) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int hall_id = parse_positive_int(caps[0]);
        int photo_id = parse_positive_int(caps[1]);
        if (hall_id <= 0 || photo_id <= 0) { send_error(c, 400, "Invalid hall or photo ID."); return; }

        char caption[256] = {0};
        struct mg_http_part part;
        size_t ofs = 0;
        const unsigned char *img_bytes = NULL;
        size_t img_len = 0;
        char filename[128] = {0};

        while ((ofs = mg_http_next_multipart(hm->body, ofs, &part)) > 0) {
            char pname[64];
            mg_str_copy(part.name, pname, sizeof(pname));
            if (strcmp(pname, "caption") == 0) {
                mg_str_copy(part.body, caption, sizeof(caption));
            } else if (part.filename.len > 0 && img_bytes == NULL) {
                mg_str_copy(part.filename, filename, sizeof(filename));
                img_bytes = (const unsigned char *)part.body.buf;
                img_len = part.body.len;
            }
        }

        if (!img_bytes || img_len == 0) {
            send_error(c, 400, "Please attach a valid replacement image file (JPG, JPEG, PNG, or WEBP).");
            return;
        }

        HeHallPhoto pout;
        char err[256] = {0};
        int code = he_hall_photos_replace(db, ctx->upload_dir, hall_id, photo_id,
                                          img_bytes, img_len, filename, caption,
                                          &pout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeHall h;
        he_halls_get_by_id(db, hall_id, &h);
        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"photo\":");
        he_hall_photo_to_json(&pout, &sb);
        he_strbuf_append(&sb, ",\"hall\":");
        he_hall_to_json(&h, &sb);
        he_strbuf_append(&sb, ",\"photos\":");
        he_hall_photos_list_json(db, hall_id, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Set cover photo: POST /api/halls/:id/photos/:photo_id/cover */
    if (mg_match(hm->uri, mg_str("/api/halls/*/photos/*/cover"), caps) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int hall_id = parse_positive_int(caps[0]);
        int photo_id = parse_positive_int(caps[1]);
        if (hall_id <= 0 || photo_id <= 0) { send_error(c, 400, "Invalid hall or photo ID."); return; }

        HeHallPhoto pout;
        char err[256] = {0};
        int code = he_hall_photos_set_cover(db, hall_id, photo_id, &pout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeHall h;
        he_halls_get_by_id(db, hall_id, &h);
        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"photo\":");
        he_hall_photo_to_json(&pout, &sb);
        he_strbuf_append(&sb, ",\"hall\":");
        he_hall_to_json(&h, &sb);
        he_strbuf_append(&sb, ",\"photos\":");
        he_hall_photos_list_json(db, hall_id, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Delete photo: DELETE /api/halls/:id/photos/:photo_id */
    if (mg_match(hm->uri, mg_str("/api/halls/*/photos/*"), caps) && method_is(hm, "DELETE")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int hall_id = parse_positive_int(caps[0]);
        int photo_id = parse_positive_int(caps[1]);
        if (hall_id <= 0 || photo_id <= 0) { send_error(c, 400, "Invalid hall or photo ID."); return; }

        char err[256] = {0};
        int code = he_hall_photos_delete(db, ctx->upload_dir, hall_id, photo_id, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeHall h;
        he_halls_get_by_id(db, hall_id, &h);
        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"ok\":true,\"hall\":");
        he_hall_to_json(&h, &sb);
        he_strbuf_append(&sb, ",\"photos\":");
        he_hall_photos_list_json(db, hall_id, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* List / upload multiple photos: /api/halls/:id/photos */
    if (mg_match(hm->uri, mg_str("/api/halls/*/photos"), caps)) {
        int hall_id = parse_positive_int(caps[0]);
        if (hall_id <= 0) { send_error(c, 400, "Invalid hall ID."); return; }

        if (method_is(hm, "GET")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, false)) return;

            HeHall h;
            if (!he_halls_get_by_id(db, hall_id, &h)) {
                send_error(c, 404, "Hall not found.");
                return;
            }
            HeStrBuf sb;
            he_strbuf_init(&sb, 2048);
            he_strbuf_append(&sb, "{\"hall\":");
            he_hall_to_json(&h, &sb);
            he_strbuf_append(&sb, ",\"photos\":");
            he_hall_photos_list_json(db, hall_id, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }

        if (method_is(hm, "POST")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;

            HeHall h_check;
            if (!he_halls_get_by_id(db, hall_id, &h_check)) {
                send_error(c, 404, "Hall not found.");
                return;
            }

            char shared_caption[256] = {0};
            int cover_index = -1;
            int set_first_cover = 0;

            /* First pass: collect form metadata (caption, cover_index, set_cover) */
            struct mg_http_part part;
            size_t ofs = 0;
            while ((ofs = mg_http_next_multipart(hm->body, ofs, &part)) > 0) {
                if (part.filename.len == 0) {
                    char pname[64], pval[256];
                    mg_str_copy(part.name, pname, sizeof(pname));
                    mg_str_copy(part.body, pval, sizeof(pval));
                    if (strcmp(pname, "caption") == 0) {
                        he_strlcpy(shared_caption, pval, sizeof(shared_caption));
                    } else if (strcmp(pname, "cover_index") == 0) {
                        cover_index = atoi(pval);
                    } else if (strcmp(pname, "set_cover") == 0 && (strcmp(pval, "1") == 0 || strcmp(pval, "true") == 0)) {
                        set_first_cover = 1;
                    }
                }
            }

            /* Second pass: validate every uploaded file BEFORE persisting or fail fast */
            ofs = 0;
            int file_count = 0;
            while ((ofs = mg_http_next_multipart(hm->body, ofs, &part)) > 0) {
                if (part.filename.len > 0) {
                    char filename[128], ext[16], mime[32], err[256] = {0};
                    mg_str_copy(part.filename, filename, sizeof(filename));
                    if (!he_photo_validate_image((const unsigned char *)part.body.buf, part.body.len,
                                                 filename, ext, sizeof(ext), mime, sizeof(mime),
                                                 err, sizeof(err))) {
                        send_error(c, 400, err);
                        return;
                    }
                    file_count++;
                }
            }

            if (file_count == 0) {
                send_error(c, 400, "No image files attached. Select one or more JPG, PNG, or WEBP photos.");
                return;
            }

            ofs = 0;
            int idx = 0;
            HeStrBuf uploaded_json;
            he_strbuf_init(&uploaded_json, 1024);
            he_strbuf_append(&uploaded_json, "[");
            bool first_added = true;

            while ((ofs = mg_http_next_multipart(hm->body, ofs, &part)) > 0) {
                if (part.filename.len > 0) {
                    char filename[128], err[256] = {0};
                    mg_str_copy(part.filename, filename, sizeof(filename));
                    int is_cov = ((cover_index >= 0 && idx == cover_index) || (set_first_cover && idx == 0)) ? 1 : 0;
                    HeHallPhoto pout;
                    int code = he_hall_photos_add(db, ctx->upload_dir, hall_id,
                                                  (const unsigned char *)part.body.buf, part.body.len,
                                                  filename, shared_caption, is_cov,
                                                  &pout, err, sizeof(err));
                    if (code != 201) {
                        he_strbuf_free(&uploaded_json);
                        send_error(c, code, err);
                        return;
                    }
                    if (!first_added) he_strbuf_append(&uploaded_json, ",");
                    first_added = false;
                    he_hall_photo_to_json(&pout, &uploaded_json);
                    idx++;
                }
            }
            he_strbuf_append(&uploaded_json, "]");

            HeHall updated_hall;
            he_halls_get_by_id(db, hall_id, &updated_hall);

            HeStrBuf sb;
            he_strbuf_init(&sb, 4096);
            he_strbuf_append(&sb, "{\"uploaded\":");
            he_strbuf_append(&sb, uploaded_json.data);
            he_strbuf_append(&sb, ",\"hall\":");
            he_hall_to_json(&updated_hall, &sb);
            he_strbuf_append(&sb, ",\"photos\":");
            he_hall_photos_list_json(db, hall_id, &sb);
            he_strbuf_append(&sb, "}");
            he_strbuf_free(&uploaded_json);
            send_json(c, 201, sb.data);
            he_strbuf_free(&sb);
            return;
        }
    }

    /* Update hall location: PUT /api/halls/:id/location */
    if (mg_match(hm->uri, mg_str("/api/halls/*/location"), caps) && method_is(hm, "PUT")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int hall_id = parse_positive_int(caps[0]);
        if (hall_id <= 0) { send_error(c, 400, "Invalid hall ID."); return; }

        HeHall loc_in;
        parse_hall_json_fields(hm->body, &loc_in);

        HeHall hout;
        char err[256] = {0};
        int code = he_halls_update_location(db, hall_id, &loc_in, &hout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"hall\":");
        he_hall_to_json(&hout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Hall calendar: /api/halls/:id/calendar */
    if (mg_match(hm->uri, mg_str("/api/halls/*/calendar"), caps) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        int hall_id = parse_positive_int(caps[0]);
        if (hall_id <= 0) { send_error(c, 400, "Invalid hall ID."); return; }

        char month[16] = "2026-12";
        mg_http_get_var(&hm->query, "month", month, sizeof(month));

        HeStrBuf sb;
        he_strbuf_init(&sb, 4096);
        char err[256] = {0};
        int code = he_halls_get_calendar_json(db, hall_id, month, &sb, err, sizeof(err));
        if (code != 200) {
            he_strbuf_free(&sb);
            send_error(c, code, err);
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Hall availability check: /api/halls/:id/availability */
    if (mg_match(hm->uri, mg_str("/api/halls/*/availability"), caps) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        int hall_id = parse_positive_int(caps[0]);
        if (hall_id <= 0) { send_error(c, 400, "Invalid hall ID."); return; }

        char date[16] = "", start[16] = "", end[16] = "";
        mg_http_get_var(&hm->query, "date", date, sizeof(date));
        mg_http_get_var(&hm->query, "start", start, sizeof(start));
        mg_http_get_var(&hm->query, "end", end, sizeof(end));

        HeAvailabilityQuote q;
        int code = he_bookings_evaluate_quote(db, hall_id, date, start, end, 0, time(NULL), &q);
        if (code != 200) {
            send_error(c, code, q.reason);
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 512);
        he_strbuf_appendf(&sb, "{\"available\":%s,\"reason\":", q.available ? "true" : "false");
        he_strbuf_append_json_str(&sb, q.reason);
        he_strbuf_appendf(&sb, ",\"is_emergency\":%s", q.is_emergency ? "true" : "false");
        he_strbuf_appendf(&sb, ",\"emergency_enabled\":%s", q.emergency_enabled ? "true" : "false");
        he_strbuf_appendf(&sb, ",\"is_past\":%s", q.is_past ? "true" : "false");
        he_strbuf_appendf(&sb, ",\"hours_until_start\":%.2f", q.hours_until_start);
        he_strbuf_appendf(&sb, ",\"normal_price\":%.2f", q.normal_price);
        he_strbuf_appendf(&sb, ",\"emergency_charge\":%.2f", q.emergency_charge);
        he_strbuf_appendf(&sb, ",\"total_price\":%.2f", q.total_price);
        he_strbuf_append(&sb, ",\"ist_now\":");
        he_strbuf_append_json_str(&sb, q.ist_now);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Single hall GET / PUT / DELETE: /api/halls/:id */
    if (mg_match(hm->uri, mg_str("/api/halls/*"), caps)) {
        int hall_id = parse_positive_int(caps[0]);
        if (hall_id <= 0) { send_error(c, 400, "Invalid hall ID."); return; }

        if (method_is(hm, "GET")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, false)) return;

            HeHall h;
            if (!he_halls_get_by_id(db, hall_id, &h)) {
                send_error(c, 404, "Hall not found.");
                return;
            }
            HeStrBuf sb;
            he_strbuf_init(&sb, 2048);
            he_strbuf_append(&sb, "{\"hall\":");
            he_hall_to_json(&h, &sb);
            he_strbuf_append(&sb, ",\"photos\":");
            he_hall_photos_list_json(db, hall_id, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "PUT")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;

            HeHall hin;
            parse_hall_json_fields(hm->body, &hin);

            HeHall hout;
            char err[256] = {0};
            int code = he_halls_update(db, hall_id, &hin, &hout, err, sizeof(err));
            if (code != 200) { send_error(c, code, err); return; }

            HeStrBuf sb;
            he_strbuf_init(&sb, 1024);
            he_strbuf_append(&sb, "{\"hall\":");
            he_hall_to_json(&hout, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "DELETE")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;

            char err[256] = {0};
            int code = he_halls_delete(db, ctx->upload_dir, hall_id, err, sizeof(err));
            if (code != 200) { send_error(c, code, err); return; }
            send_json(c, 200, "{\"ok\":true}");
            return;
        }
    }

    /* Emergency Booking Settings (Authenticated Read): GET /api/emergency-settings */
    if (mg_match(hm->uri, mg_str("/api/emergency-settings"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        HeEmergencySettings s;
        if (!he_emergency_settings_get(db, &s)) {
            send_error(c, 500, "Failed to load Emergency Booking settings.");
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 256);
        he_strbuf_append(&sb, "{\"settings\":");
        he_emergency_settings_to_json(&s, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Bookings: POST /api/bookings */
    if (mg_match(hm->uri, mg_str("/api/bookings"), NULL) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        int hall_id = (int)mg_json_get_long(hm->body, "$.hall_id", 0);
        int attendees = (int)mg_json_get_long(hm->body, "$.attendees", 0);
        char event_title[160], event_type[64], bdate[16], stime[16], etime[16], notes[HE_MAX_STR];
        json_copy_str(hm->body, "$.event_title", event_title, sizeof(event_title));
        json_copy_str(hm->body, "$.event_type", event_type, sizeof(event_type));
        json_copy_str(hm->body, "$.booking_date", bdate, sizeof(bdate));
        json_copy_str(hm->body, "$.start_time", stime, sizeof(stime));
        json_copy_str(hm->body, "$.end_time", etime, sizeof(etime));
        json_copy_str(hm->body, "$.notes", notes, sizeof(notes));

        bool emergency_ack = false;
        mg_json_get_bool(hm->body, "$.emergency_acknowledged", &emergency_ack);

        HeBooking bout;
        char err[256] = {0};
        int code = he_bookings_create_at(db, u.id, hall_id, event_title, event_type,
                                         attendees, bdate, stime, etime, notes,
                                         emergency_ack, time(NULL),
                                         &bout, err, sizeof(err));
        if (code != 201) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"booking\":");
        he_booking_to_json(&bout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 201, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* User's booking history: GET /api/bookings/my */
    if (mg_match(hm->uri, mg_str("/api/bookings/my"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;
        char status[24] = "";
        mg_http_get_var(&hm->query, "status", status, sizeof(status));

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"bookings\":");
        if (!he_bookings_list_by_user_json(db, u.id, status, &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load booking history.");
            return;
        }
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Cancel booking: POST /api/bookings/:id/cancel */
    if (mg_match(hm->uri, mg_str("/api/bookings/*/cancel"), caps) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;
        int booking_id = parse_positive_int(caps[0]);
        if (booking_id <= 0) { send_error(c, 400, "Invalid booking ID."); return; }

        HeBooking bout;
        char err[256] = {0};
        bool is_admin = strcmp(u.role, "admin") == 0;
        int code = he_bookings_cancel(db, booking_id, u.id, is_admin, &bout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"booking\":");
        he_booking_to_json(&bout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Single booking confirmation record: GET /api/bookings/:id */
    if (mg_match(hm->uri, mg_str("/api/bookings/*"), caps) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;
        int booking_id = parse_positive_int(caps[0]);
        if (booking_id <= 0) { send_error(c, 400, "Invalid booking ID."); return; }

        HeBooking b;
        if (!he_bookings_get_by_id(db, booking_id, &b)) {
            send_error(c, 404, "Booking record not found.");
            return;
        }
        if (strcmp(u.role, "admin") != 0 && b.user_id != u.id) {
            send_error(c, 403, "Access denied.");
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"booking\":");
        he_booking_to_json(&b, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Maintenance list & create (Admin-only management ledger; public dates exposed via /api/halls/:id/calendar) */
    if (mg_match(hm->uri, mg_str("/api/maintenance"), NULL)) {
        if (method_is(hm, "GET")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;

            char hall_s[16] = "", status[24] = "";
            mg_http_get_var(&hm->query, "hall_id", hall_s, sizeof(hall_s));
            mg_http_get_var(&hm->query, "status", status, sizeof(status));
            int hall_id = atoi(hall_s);

            HeStrBuf sb;
            he_strbuf_init(&sb, 2048);
            he_strbuf_append(&sb, "{\"maintenance\":");
            if (!he_maintenance_list_json(db, hall_id, status, &sb)) {
                he_strbuf_free(&sb);
                send_error(c, 500, "Failed to load maintenance records.");
                return;
            }
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "POST")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;

            int hall_id = (int)mg_json_get_long(hm->body, "$.hall_id", 0);
            char title[160], desc[HE_MAX_STR], sdate[16], edate[16];
            json_copy_str(hm->body, "$.title", title, sizeof(title));
            json_copy_str(hm->body, "$.description", desc, sizeof(desc));
            json_copy_str(hm->body, "$.start_date", sdate, sizeof(sdate));
            json_copy_str(hm->body, "$.end_date", edate, sizeof(edate));

            HeMaintenance mout;
            char err[256] = {0};
            int code = he_maintenance_create(db, hall_id, title, desc, sdate, edate,
                                             u.id, &mout, err, sizeof(err));
            if (code != 201) { send_error(c, code, err); return; }

            HeStrBuf sb;
            he_strbuf_init(&sb, 1024);
            he_strbuf_append(&sb, "{\"maintenance\":");
            he_maintenance_to_json(&mout, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 201, sb.data);
            he_strbuf_free(&sb);
            return;
        }
    }

    /* Maintenance status update: POST /api/maintenance/:id/status */
    if (mg_match(hm->uri, mg_str("/api/maintenance/*/status"), caps) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int maint_id = parse_positive_int(caps[0]);
        if (maint_id <= 0) { send_error(c, 400, "Invalid maintenance ID."); return; }

        char status[24];
        json_copy_str(hm->body, "$.status", status, sizeof(status));

        HeMaintenance mout;
        char err[256] = {0};
        int code = he_maintenance_update_status(db, maint_id, status, &mout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"maintenance\":");
        he_maintenance_to_json(&mout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Maintenance delete: DELETE /api/maintenance/:id */
    if (mg_match(hm->uri, mg_str("/api/maintenance/*"), caps) && method_is(hm, "DELETE")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int maint_id = parse_positive_int(caps[0]);
        if (maint_id <= 0) { send_error(c, 400, "Invalid maintenance ID."); return; }

        char err[256] = {0};
        int code = he_maintenance_delete(db, maint_id, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }
        send_json(c, 200, "{\"ok\":true}");
        return;
    }

    /* Admin Dashboard: GET /api/admin/dashboard */
    if (mg_match(hm->uri, mg_str("/api/admin/dashboard"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        if (!he_admin_dashboard_json(db, u.id, &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load admin metrics.");
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Admin Emergency Settings: PUT /api/admin/emergency-settings */
    if (mg_match(hm->uri, mg_str("/api/admin/emergency-settings"), NULL) && method_is(hm, "PUT")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;

        bool is_enabled = false;
        double emergency_charge = -1.0;
        if (!mg_json_get_bool(hm->body, "$.is_enabled", &is_enabled) ||
            !mg_json_get_num(hm->body, "$.emergency_charge", &emergency_charge) ||
            !isfinite(emergency_charge)) {
            send_error(c, 400, "Both is_enabled (boolean) and emergency_charge (number) are required.");
            return;
        }

        HeEmergencySettings updated;
        char err[256] = {0};
        int code = he_emergency_settings_update(db, is_enabled, emergency_charge, &updated, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 256);
        he_strbuf_append(&sb, "{\"settings\":");
        he_emergency_settings_to_json(&updated, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Admin Bookings List: GET /api/admin/bookings */
    if (mg_match(hm->uri, mg_str("/api/admin/bookings"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        char status[24] = "", hall_s[16] = "", emergency_s[16] = "";
        mg_http_get_var(&hm->query, "status", status, sizeof(status));
        mg_http_get_var(&hm->query, "hall_id", hall_s, sizeof(hall_s));
        mg_http_get_var(&hm->query, "emergency", emergency_s, sizeof(emergency_s));
        int hall_id = atoi(hall_s);
        int emergency_filter = -1;
        if (strcasecmp(emergency_s, "only") == 0 || strcmp(emergency_s, "1") == 0 ||
            strcasecmp(emergency_s, "true") == 0) {
            emergency_filter = 1;
        } else if (strcasecmp(emergency_s, "normal") == 0 || strcmp(emergency_s, "0") == 0 ||
                   strcasecmp(emergency_s, "false") == 0) {
            emergency_filter = 0;
        }

        HeStrBuf sb;
        he_strbuf_init(&sb, 4096);
        he_strbuf_append(&sb, "{\"bookings\":");
        if (!he_bookings_list_all_filtered_json(db, status, hall_id, emergency_filter, &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load bookings.");
            return;
        }
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Admin Decide Booking: POST /api/admin/bookings/:id/decide */
    if (mg_match(hm->uri, mg_str("/api/admin/bookings/*/decide"), caps) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int booking_id = parse_positive_int(caps[0]);
        if (booking_id <= 0) { send_error(c, 400, "Invalid booking ID."); return; }

        char status[24], remarks[HE_MAX_STR];
        json_copy_str(hm->body, "$.status", status, sizeof(status));
        json_copy_str(hm->body, "$.admin_remarks", remarks, sizeof(remarks));

        HeBooking bout;
        char err[256] = {0};
        int code = he_bookings_admin_decide(db, booking_id, status, remarks, &bout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"booking\":");
        he_booking_to_json(&bout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Admin Users List: GET /api/admin/users */
    if (mg_match(hm->uri, mg_str("/api/admin/users"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"users\":");
        if (!he_users_list_all_json(db, &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load user directory.");
            return;
        }
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Admin Toggle User Active: POST /api/admin/users/:id/active */
    if (mg_match(hm->uri, mg_str("/api/admin/users/*/active"), caps) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int target_id = parse_positive_int(caps[0]);
        if (target_id <= 0) { send_error(c, 400, "Invalid user ID."); return; }

        bool active = true;
        mg_json_get_bool(hm->body, "$.is_active", &active);

        char err[256] = {0};
        int code = he_users_set_active(db, target_id, u.id, active ? 1 : 0, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }
        send_json(c, 200, "{\"ok\":true}");
        return;
    }

    /* ================================================================ */
    /* Admin Hall Owners Management API                                 */
    /* ================================================================ */

    if (mg_match(hm->uri, mg_str("/api/admin/owners"), NULL)) {
        if (method_is(hm, "GET")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;
            HeStrBuf sb;
            he_strbuf_init(&sb, 4096);
            he_strbuf_append(&sb, "{\"halls\":");
            if (!he_owners_list_all_json(db, &sb)) {
                he_strbuf_free(&sb);
                send_error(c, 500, "Failed to load hall owner assignments.");
                return;
            }
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "POST")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;

            int hall_id = (int)mg_json_get_long(hm->body, "$.hall_id", 0);
            char hall_code[32], owner_name[128], email[128], phone[32], password[130];
            json_copy_str(hm->body, "$.hall_code", hall_code, sizeof(hall_code));
            json_copy_str(hm->body, "$.owner_name", owner_name, sizeof(owner_name));
            json_copy_str(hm->body, "$.email", email, sizeof(email));
            json_copy_str(hm->body, "$.phone", phone, sizeof(phone));
            json_copy_str(hm->body, "$.password", password, sizeof(password));

            HeHallOwner ow;
            char err[256] = {0};
            int code = he_owners_create_or_assign(db, hall_id, hall_code,
                                                  owner_name, email, phone, password,
                                                  &ow, err, sizeof(err));
            if (code != 200 && code != 201) {
                send_error(c, code, err);
                return;
            }
            HeStrBuf sb;
            he_strbuf_init(&sb, 1024);
            he_strbuf_append(&sb, "{\"owner\":");
            he_owner_to_json(&ow, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, code, sb.data);
            he_strbuf_free(&sb);
            return;
        }
    }

    if (mg_match(hm->uri, mg_str("/api/admin/owners/*/password"), caps) && method_is(hm, "PUT")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int owner_id = parse_positive_int(caps[0]);
        if (owner_id <= 0) { send_error(c, 400, "Invalid hall owner ID."); return; }

        char new_password[130];
        json_copy_str(hm->body, "$.password", new_password, sizeof(new_password));

        char err[256] = {0};
        int code = he_owners_reset_password(db, owner_id, new_password, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }
        send_json(c, 200, "{\"ok\":true}");
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/admin/owners/*/active"), caps) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int owner_id = parse_positive_int(caps[0]);
        if (owner_id <= 0) { send_error(c, 400, "Invalid hall owner ID."); return; }

        bool active = true;
        mg_json_get_bool(hm->body, "$.is_active", &active);

        char err[256] = {0};
        int code = he_owners_set_active(db, owner_id, active ? 1 : 0, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }
        send_json(c, 200, "{\"ok\":true}");
        return;
    }

    /* ================================================================ */
    /* Strictly Scoped Hall Owner Portal API (OwnerSessions ONLY)       */
    /* NEVER trusts client-supplied hall_id / hall_code!                */
    /* ================================================================ */

    if (mg_match(hm->uri, mg_str("/api/owner/dashboard"), NULL) && method_is(hm, "GET")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        if (!reject_mismatched_hall_query(c, hm, &ow)) return;

        HeStrBuf sb;
        he_strbuf_init(&sb, 4096);
        if (!he_owners_get_dashboard_json(db, &ow, &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load Hall Owner dashboard.");
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/bookings"), NULL) && method_is(hm, "GET")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        if (!reject_mismatched_hall_query(c, hm, &ow)) return;

        char period[16] = "all", ref_date[16] = "", specific_date[16] = "", status[24] = "", q[128] = "";
        mg_http_get_var(&hm->query, "period", period, sizeof(period));
        mg_http_get_var(&hm->query, "ref_date", ref_date, sizeof(ref_date));
        mg_http_get_var(&hm->query, "date", specific_date, sizeof(specific_date));
        mg_http_get_var(&hm->query, "status", status, sizeof(status));
        mg_http_get_var(&hm->query, "q", q, sizeof(q));

        HeStrBuf sb;
        he_strbuf_init(&sb, 4096);
        he_strbuf_append(&sb, "{\"hall_code\":");
        he_strbuf_append_json_str(&sb, ow.hall_code);
        he_strbuf_append(&sb, ",\"bookings\":");
        char err[256] = {0};
        int code = he_owners_list_bookings_json(db, ow.hall_id, period, ref_date, specific_date,
                                                status, q, &sb, err, sizeof(err));
        if (code != 200) {
            he_strbuf_free(&sb);
            send_error(c, code, err);
            return;
        }
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/bookings/*/decide"), caps) && method_is(hm, "POST")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        int booking_id = parse_positive_int(caps[0]);
        if (booking_id <= 0) { send_error(c, 400, "Invalid booking ID."); return; }

        char status[24], remarks[HE_MAX_STR];
        json_copy_str(hm->body, "$.status", status, sizeof(status));
        json_copy_str(hm->body, "$.admin_remarks", remarks, sizeof(remarks));

        HeBooking bout;
        char err[256] = {0};
        int code = he_owners_decide_booking(db, ow.hall_id, booking_id, status, remarks, &bout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"booking\":");
        he_booking_to_json(&bout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/bookings/*/payment-status"), caps) && method_is(hm, "POST")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        int booking_id = parse_positive_int(caps[0]);
        if (booking_id <= 0) { send_error(c, 400, "Invalid booking ID."); return; }

        char payment_status[24];
        json_copy_str(hm->body, "$.payment_status", payment_status, sizeof(payment_status));

        HeBooking bout;
        char err[256] = {0};
        int code = he_owners_update_payment_status(db, ow.hall_id, booking_id, payment_status, &bout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"booking\":");
        he_booking_to_json(&bout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/bookings/*"), caps) && method_is(hm, "GET")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        int booking_id = parse_positive_int(caps[0]);
        if (booking_id <= 0) { send_error(c, 400, "Invalid booking ID."); return; }

        HeBooking b;
        if (!he_bookings_get_by_id(db, booking_id, &b)) {
            send_error(c, 404, "Booking record not found.");
            return;
        }
        if (b.hall_id != ow.hall_id) {
            send_error(c, 403, "Access denied: booking does not belong to your assigned hall.");
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"booking\":");
        he_booking_to_json(&b, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Owner Hall Photo Management (strictly scoped to ow.hall_id) */
    if (mg_match(hm->uri, mg_str("/api/owner/hall/photos/*/replace"), caps) && method_is(hm, "POST")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        int photo_id = parse_positive_int(caps[0]);
        if (photo_id <= 0) { send_error(c, 400, "Invalid photo ID."); return; }

        char caption[256] = {0};
        struct mg_http_part part;
        size_t ofs = 0;
        const unsigned char *img_bytes = NULL;
        size_t img_len = 0;
        char filename[128] = {0};

        while ((ofs = mg_http_next_multipart(hm->body, ofs, &part)) > 0) {
            char pname[64];
            mg_str_copy(part.name, pname, sizeof(pname));
            if (strcmp(pname, "caption") == 0) {
                mg_str_copy(part.body, caption, sizeof(caption));
            } else if (part.filename.len > 0 && img_bytes == NULL) {
                mg_str_copy(part.filename, filename, sizeof(filename));
                img_bytes = (const unsigned char *)part.body.buf;
                img_len = part.body.len;
            }
        }
        if (!img_bytes || img_len == 0) {
            send_error(c, 400, "Please attach a valid replacement image file (JPG, JPEG, PNG, or WEBP).");
            return;
        }

        HeHallPhoto pout;
        char err[256] = {0};
        int code = he_hall_photos_replace(db, ctx->upload_dir, ow.hall_id, photo_id,
                                          img_bytes, img_len, filename, caption,
                                          &pout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeHall h;
        he_halls_get_by_id(db, ow.hall_id, &h);
        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"photo\":");
        he_hall_photo_to_json(&pout, &sb);
        he_strbuf_append(&sb, ",\"hall\":");
        he_hall_to_json(&h, &sb);
        he_strbuf_append(&sb, ",\"photos\":");
        he_hall_photos_list_json(db, ow.hall_id, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/hall/photos/*/cover"), caps) && method_is(hm, "POST")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        int photo_id = parse_positive_int(caps[0]);
        if (photo_id <= 0) { send_error(c, 400, "Invalid photo ID."); return; }

        HeHallPhoto pout;
        char err[256] = {0};
        int code = he_hall_photos_set_cover(db, ow.hall_id, photo_id, &pout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeHall h;
        he_halls_get_by_id(db, ow.hall_id, &h);
        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"photo\":");
        he_hall_photo_to_json(&pout, &sb);
        he_strbuf_append(&sb, ",\"hall\":");
        he_hall_to_json(&h, &sb);
        he_strbuf_append(&sb, ",\"photos\":");
        he_hall_photos_list_json(db, ow.hall_id, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/hall/photos/*"), caps) && method_is(hm, "DELETE")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        int photo_id = parse_positive_int(caps[0]);
        if (photo_id <= 0) { send_error(c, 400, "Invalid photo ID."); return; }

        char err[256] = {0};
        int code = he_hall_photos_delete(db, ctx->upload_dir, ow.hall_id, photo_id, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeHall h;
        he_halls_get_by_id(db, ow.hall_id, &h);
        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"ok\":true,\"hall\":");
        he_hall_to_json(&h, &sb);
        he_strbuf_append(&sb, ",\"photos\":");
        he_hall_photos_list_json(db, ow.hall_id, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/hall/photos"), NULL)) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        if (!reject_mismatched_hall_query(c, hm, &ow)) return;

        if (method_is(hm, "GET")) {
            HeHall h;
            if (!he_halls_get_by_id(db, ow.hall_id, &h)) {
                send_error(c, 404, "Hall not found.");
                return;
            }
            HeStrBuf sb;
            he_strbuf_init(&sb, 2048);
            he_strbuf_append(&sb, "{\"hall\":");
            he_hall_to_json(&h, &sb);
            he_strbuf_append(&sb, ",\"photos\":");
            he_hall_photos_list_json(db, ow.hall_id, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "POST")) {
            char shared_caption[256] = {0};
            int cover_index = -1;
            int set_first_cover = 0;

            struct mg_http_part part;
            size_t ofs = 0;
            while ((ofs = mg_http_next_multipart(hm->body, ofs, &part)) > 0) {
                if (part.filename.len == 0) {
                    char pname[64], pval[256];
                    mg_str_copy(part.name, pname, sizeof(pname));
                    mg_str_copy(part.body, pval, sizeof(pval));
                    if (strcmp(pname, "caption") == 0) he_strlcpy(shared_caption, pval, sizeof(shared_caption));
                    else if (strcmp(pname, "cover_index") == 0) cover_index = atoi(pval);
                    else if (strcmp(pname, "set_cover") == 0 && (strcmp(pval, "1") == 0 || strcmp(pval, "true") == 0)) set_first_cover = 1;
                }
            }
            ofs = 0;
            int file_count = 0;
            while ((ofs = mg_http_next_multipart(hm->body, ofs, &part)) > 0) {
                if (part.filename.len > 0) {
                    char filename[128], ext[16], mime[32], err[256] = {0};
                    mg_str_copy(part.filename, filename, sizeof(filename));
                    if (!he_photo_validate_image((const unsigned char *)part.body.buf, part.body.len,
                                                 filename, ext, sizeof(ext), mime, sizeof(mime),
                                                 err, sizeof(err))) {
                        send_error(c, 400, err);
                        return;
                    }
                    file_count++;
                }
            }
            if (file_count == 0) {
                send_error(c, 400, "No image files attached. Select one or more JPG, PNG, or WEBP photos.");
                return;
            }

            ofs = 0;
            int idx = 0;
            HeStrBuf uploaded_json;
            he_strbuf_init(&uploaded_json, 1024);
            he_strbuf_append(&uploaded_json, "[");
            bool first_added = true;
            while ((ofs = mg_http_next_multipart(hm->body, ofs, &part)) > 0) {
                if (part.filename.len > 0) {
                    char filename[128], err[256] = {0};
                    mg_str_copy(part.filename, filename, sizeof(filename));
                    int is_cov = ((cover_index >= 0 && idx == cover_index) || (set_first_cover && idx == 0)) ? 1 : 0;
                    HeHallPhoto pout;
                    int code = he_hall_photos_add(db, ctx->upload_dir, ow.hall_id,
                                                  (const unsigned char *)part.body.buf, part.body.len,
                                                  filename, shared_caption, is_cov,
                                                  &pout, err, sizeof(err));
                    if (code != 201) {
                        he_strbuf_free(&uploaded_json);
                        send_error(c, code, err);
                        return;
                    }
                    if (!first_added) he_strbuf_append(&uploaded_json, ",");
                    first_added = false;
                    he_hall_photo_to_json(&pout, &uploaded_json);
                    idx++;
                }
            }
            he_strbuf_append(&uploaded_json, "]");

            HeHall updated_hall;
            he_halls_get_by_id(db, ow.hall_id, &updated_hall);
            HeStrBuf sb;
            he_strbuf_init(&sb, 4096);
            he_strbuf_append(&sb, "{\"uploaded\":");
            he_strbuf_append(&sb, uploaded_json.data);
            he_strbuf_append(&sb, ",\"hall\":");
            he_hall_to_json(&updated_hall, &sb);
            he_strbuf_append(&sb, ",\"photos\":");
            he_hall_photos_list_json(db, ow.hall_id, &sb);
            he_strbuf_append(&sb, "}");
            he_strbuf_free(&uploaded_json);
            send_json(c, 201, sb.data);
            he_strbuf_free(&sb);
            return;
        }
    }

    if (mg_match(hm->uri, mg_str("/api/owner/hall/location"), NULL) && method_is(hm, "PUT")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        HeHall loc_in;
        parse_hall_json_fields(hm->body, &loc_in);

        HeHall hout;
        char err[256] = {0};
        int code = he_halls_update_location(db, ow.hall_id, &loc_in, &hout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"hall\":");
        he_hall_to_json(&hout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/hall"), NULL)) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        if (!reject_mismatched_hall_query(c, hm, &ow)) return;

        if (method_is(hm, "GET")) {
            HeHall h;
            if (!he_halls_get_by_id(db, ow.hall_id, &h)) {
                send_error(c, 404, "Hall not found.");
                return;
            }
            HeStrBuf sb;
            he_strbuf_init(&sb, 2048);
            he_strbuf_append(&sb, "{\"hall\":");
            he_hall_to_json(&h, &sb);
            he_strbuf_append(&sb, ",\"photos\":");
            he_hall_photos_list_json(db, ow.hall_id, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "PUT")) {
            long body_hid = mg_json_get_long(hm->body, "$.id", 0);
            if (body_hid > 0 && (int)body_hid != ow.hall_id) {
                send_error(c, 403, "Access denied: you can only update your assigned hall.");
                return;
            }
            HeHall hin;
            parse_hall_json_fields(hm->body, &hin);
            HeHall hout;
            char err[256] = {0};
            int code = he_halls_update(db, ow.hall_id, &hin, &hout, err, sizeof(err));
            if (code != 200) { send_error(c, code, err); return; }

            HeStrBuf sb;
            he_strbuf_init(&sb, 1024);
            he_strbuf_append(&sb, "{\"hall\":");
            he_hall_to_json(&hout, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
    }

    if (mg_match(hm->uri, mg_str("/api/owner/maintenance/*/status"), caps) && method_is(hm, "POST")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        int maint_id = parse_positive_int(caps[0]);
        if (maint_id <= 0) { send_error(c, 400, "Invalid maintenance ID."); return; }

        char status[24];
        json_copy_str(hm->body, "$.status", status, sizeof(status));

        HeMaintenance mout;
        char err[256] = {0};
        int code = he_owners_update_maintenance_status(db, ow.hall_id, maint_id, status, &mout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 1024);
        he_strbuf_append(&sb, "{\"maintenance\":");
        he_maintenance_to_json(&mout, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    if (mg_match(hm->uri, mg_str("/api/owner/maintenance"), NULL)) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        if (!reject_mismatched_hall_query(c, hm, &ow)) return;

        if (method_is(hm, "GET")) {
            HeStrBuf sb;
            he_strbuf_init(&sb, 2048);
            he_strbuf_append(&sb, "{\"maintenance\":");
            if (!he_owners_list_maintenance_json(db, ow.hall_id, &sb)) {
                he_strbuf_free(&sb);
                send_error(c, 500, "Failed to load hall maintenance schedule.");
                return;
            }
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "POST")) {
            char title[160], desc[HE_MAX_STR], sdate[16], edate[16];
            json_copy_str(hm->body, "$.title", title, sizeof(title));
            json_copy_str(hm->body, "$.description", desc, sizeof(desc));
            json_copy_str(hm->body, "$.start_date", sdate, sizeof(sdate));
            json_copy_str(hm->body, "$.end_date", edate, sizeof(edate));

            HeMaintenance mout;
            char err[256] = {0};
            /* Always force ow.hall_id and NULL created_by (Users FK) */
            int code = he_maintenance_create(db, ow.hall_id, title, desc, sdate, edate,
                                             0, &mout, err, sizeof(err));
            if (code != 201) { send_error(c, code, err); return; }

            HeStrBuf sb;
            he_strbuf_init(&sb, 1024);
            he_strbuf_append(&sb, "{\"maintenance\":");
            he_maintenance_to_json(&mout, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 201, sb.data);
            he_strbuf_free(&sb);
            return;
        }
    }

    /* ================= Hall Ratings & Reviews APIs ================= */

    /* GET /api/halls/:id/reviews (Authenticated customer/admin — visible reviews + summary) */
    if (mg_match(hm->uri, mg_str("/api/halls/*/reviews"), caps) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;
        int hall_id = parse_positive_int(caps[0]);
        if (hall_id <= 0) { send_error(c, 400, "Invalid hall ID."); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 4096);
        char err[256] = {0};
        int code = he_reviews_list_hall_json(db, hall_id, &sb, err, sizeof(err));
        if (code != 200) {
            he_strbuf_free(&sb);
            send_error(c, code, err);
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* GET /api/reviews/my (Customer's own reviews + completed eligible bookings) */
    if (mg_match(hm->uri, mg_str("/api/reviews/my"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        HeStrBuf sb;
        he_strbuf_init(&sb, 4096);
        if (!he_reviews_list_customer_json(db, u.id, time(NULL), &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load your reviews.");
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* POST /api/reviews (Customer submits rating/review for their own completed booking) */
    if (mg_match(hm->uri, mg_str("/api/reviews"), NULL) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;

        long booking_id = mg_json_get_long(hm->body, "$.booking_id", 0);
        long rating = mg_json_get_long(hm->body, "$.rating", 0);
        double rating_dbl = 0.0;
        if (mg_json_get_num(hm->body, "$.rating", &rating_dbl)) {
            if (fabs(rating_dbl - floor(rating_dbl)) > 1e-9) {
                send_error(c, 400, "Star rating must be a whole number between 1 and 5.");
                return;
            }
            rating = (long)rating_dbl;
        }
        char comment[HE_MAX_TEXT] = "";
        json_copy_str(hm->body, "$.comment", comment, sizeof(comment));

        HeHallReview rout;
        char err[256] = {0};
        int code = he_reviews_create(db, u.id, (int)booking_id, (int)rating, comment, &rout, err, sizeof(err));
        if (code != 201) { send_error(c, code, err); return; }

        HeRatingSummary sum;
        he_reviews_get_hall_summary(db, rout.hall_id, &sum);

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"review\":");
        he_review_to_json(&rout, false, &sb);
        he_strbuf_appendf(&sb, ",\"avg_rating\":%.2f,\"review_count\":%d}", sum.avg_rating, sum.review_count);
        send_json(c, 201, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* PUT /api/reviews/:id (Customer edits own review) */
    if (mg_match(hm->uri, mg_str("/api/reviews/*"), caps) && method_is(hm, "PUT")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;
        int review_id = parse_positive_int(caps[0]);
        if (review_id <= 0) { send_error(c, 400, "Invalid review ID."); return; }

        long rating = mg_json_get_long(hm->body, "$.rating", 0);
        double rating_dbl = 0.0;
        if (mg_json_get_num(hm->body, "$.rating", &rating_dbl)) {
            if (fabs(rating_dbl - floor(rating_dbl)) > 1e-9) {
                send_error(c, 400, "Star rating must be a whole number between 1 and 5.");
                return;
            }
            rating = (long)rating_dbl;
        }
        char comment[HE_MAX_TEXT] = "";
        json_copy_str(hm->body, "$.comment", comment, sizeof(comment));

        HeHallReview rout;
        char err[256] = {0};
        int code = he_reviews_update(db, u.id, review_id, (int)rating, comment, &rout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeRatingSummary sum;
        he_reviews_get_hall_summary(db, rout.hall_id, &sum);

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"review\":");
        he_review_to_json(&rout, false, &sb);
        he_strbuf_appendf(&sb, ",\"avg_rating\":%.2f,\"review_count\":%d}", sum.avg_rating, sum.review_count);
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* DELETE /api/reviews/:id (Customer deletes own review) */
    if (mg_match(hm->uri, mg_str("/api/reviews/*"), caps) && method_is(hm, "DELETE")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, false)) return;
        int review_id = parse_positive_int(caps[0]);
        if (review_id <= 0) { send_error(c, 400, "Invalid review ID."); return; }

        int hall_id = 0;
        char err[256] = {0};
        int code = he_reviews_delete(db, u.id, review_id, &hall_id, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeRatingSummary sum;
        memset(&sum, 0, sizeof(sum));
        if (hall_id > 0) he_reviews_get_hall_summary(db, hall_id, &sum);

        HeStrBuf sb;
        he_strbuf_init(&sb, 256);
        he_strbuf_appendf(&sb, "{\"ok\":true,\"avg_rating\":%.2f,\"review_count\":%d}", sum.avg_rating, sum.review_count);
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* GET /api/owner/reviews (Hall Owner — strictly scoped to OwnerSessions hall_id) */
    if (mg_match(hm->uri, mg_str("/api/owner/reviews"), NULL) && method_is(hm, "GET")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        if (!reject_mismatched_hall_query(c, hm, &ow)) return;

        HeStrBuf sb;
        he_strbuf_init(&sb, 4096);
        char err[256] = {0};
        int code = he_reviews_list_owner_json(db, ow.hall_id, &sb, err, sizeof(err));
        if (code != 200) {
            he_strbuf_free(&sb);
            send_error(c, code, err);
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* POST /api/owner/reviews/:id/response (Hall Owner responds to review on own hall only) */
    if (mg_match(hm->uri, mg_str("/api/owner/reviews/*/response"), caps) && method_is(hm, "POST")) {
        HeHallOwner ow;
        if (!require_owner_auth(c, hm, db, &ow)) return;
        int review_id = parse_positive_int(caps[0]);
        if (review_id <= 0) { send_error(c, 400, "Invalid review ID."); return; }

        char response_txt[HE_MAX_TEXT] = "";
        json_copy_str(hm->body, "$.response", response_txt, sizeof(response_txt));

        HeHallReview rout;
        char err[256] = {0};
        int code = he_reviews_owner_respond(db, ow.hall_id, review_id, response_txt, &rout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"review\":");
        he_review_to_json(&rout, false, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* GET /api/admin/reviews (Admin — all halls ratings, filter by hall_code/hall_id/status/q) */
    if (mg_match(hm->uri, mg_str("/api/admin/reviews"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;

        char hall_code[32] = "", status_f[24] = "", q[160] = "";
        mg_http_get_var(&hm->query, "hall_code", hall_code, sizeof(hall_code));
        mg_http_get_var(&hm->query, "status", status_f, sizeof(status_f));
        mg_http_get_var(&hm->query, "q", q, sizeof(q));
        int hall_id = 0;
        char hid_s[24] = "";
        if (mg_http_get_var(&hm->query, "hall_id", hid_s, sizeof(hid_s)) > 0) {
            hall_id = atoi(hid_s);
        }

        HeStrBuf sb;
        he_strbuf_init(&sb, 8192);
        if (!he_reviews_list_admin_json(db, hall_code, hall_id, status_f, q, &sb)) {
            he_strbuf_free(&sb);
            send_error(c, 500, "Failed to load review directory.");
            return;
        }
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* POST /api/admin/reviews/:id/moderate (Admin hides/removes/restores review with reason) */
    if (mg_match(hm->uri, mg_str("/api/admin/reviews/*/moderate"), caps) && method_is(hm, "POST")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        int review_id = parse_positive_int(caps[0]);
        if (review_id <= 0) { send_error(c, 400, "Invalid review ID."); return; }

        char new_status[24] = "", reason[HE_MAX_STR] = "";
        json_copy_str(hm->body, "$.status", new_status, sizeof(new_status));
        json_copy_str(hm->body, "$.reason", reason, sizeof(reason));

        HeHallReview rout;
        char err[256] = {0};
        int code = he_reviews_admin_moderate(db, review_id, new_status, reason, &rout, err, sizeof(err));
        if (code != 200) { send_error(c, code, err); return; }

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
        he_strbuf_append(&sb, "{\"review\":");
        he_review_to_json(&rout, true, &sb);
        he_strbuf_append(&sb, "}");
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    send_error(c, 404, "API endpoint not found.");
}

static void ev_handler(struct mg_connection *c, int ev, void *ev_data) {
    if (ev != MG_EV_HTTP_MSG) return;

    struct mg_http_message *hm = (struct mg_http_message *)ev_data;
    HeServerCtx *ctx = (HeServerCtx *)c->fn_data;
    struct mg_str caps[4];

    if (mg_match(hm->uri, mg_str("/api/#"), NULL)) {
        handle_api(c, hm, ctx);
        return;
    }

    /* Securely serve persistently uploaded hall photos from /uploads/halls/<id>/<file> (authenticated user OR assigned owner ONLY) */
    if (mg_match(hm->uri, mg_str("/uploads/halls/*/*"), caps) && method_is(hm, "GET")) {
        int hall_id = parse_positive_int(caps[0]);
        char fname[128];
        mg_str_copy(caps[1], fname, sizeof(fname));
        if (hall_id <= 0 || !is_safe_upload_segment(fname, true)) {
            send_error(c, 400, "Invalid upload path.");
            return;
        }

        char token[HE_MAX_TOKEN];
        bool from_cookie = false;
        bool has_tok = extract_session_token(hm, token, sizeof(token), &from_cookie);
        HeUser u;
        HeHallOwner ow;
        if (has_tok && he_users_verify_token(ctx->db, token, &u)) {
            /* Authorized customer or admin */
        } else if (has_tok && he_owners_verify_token(ctx->db, token, &ow)) {
            if (ow.hall_id != hall_id) {
                send_error(c, 403, "Access denied: you may only view photos for your assigned hall.");
                return;
            }
        } else {
            send_error(c, 401, "Authentication required. Please sign in.");
            return;
        }
        char full_path[600];
        snprintf(full_path, sizeof(full_path), "%s/halls/%d/%s", ctx->upload_dir, hall_id, fname);

        FILE *probe = fopen(full_path, "rb");
        if (!probe) {
            send_error(c, 404, "Photo not found.");
            return;
        }
        fclose(probe);

        struct mg_http_serve_opts opts = {
            .mime_types = "jpg=image/jpeg,jpeg=image/jpeg,png=image/png,webp=image/webp",
            .extra_headers = "Cache-Control: private, max-age=3600\r\nX-Content-Type-Options: nosniff\r\n"
        };
        mg_http_serve_file(c, hm, full_path, &opts);
        return;
    }

    /* Serve generated architectural hall photography from /src/assets/images/... */
    if (mg_match(hm->uri, mg_str("/src/assets/#"), NULL)) {
        struct mg_http_serve_opts opts = {
            .root_dir = ".",
            .extra_headers = "Cache-Control: public, max-age=86400\r\nX-Content-Type-Options: nosniff\r\n"
        };
        mg_http_serve_dir(c, hm, &opts);
        return;
    }

    /* Serve HTML5 / CSS3 / JS frontend with clean fallback to dist/index.html */
    char page404_path[300];
    snprintf(page404_path, sizeof(page404_path), "%s/index.html", ctx->webroot);
    struct mg_http_serve_opts opts = {
        .root_dir = ctx->webroot,
        .extra_headers = "X-Content-Type-Options: nosniff\r\n",
        .page404 = page404_path
    };
    mg_http_serve_dir(c, hm, &opts);
}

int main(int argc, char **argv) {
    const char *host = "0.0.0.0";
    const char *port = getenv("PORT");
    if (!port || strlen(port) == 0) port = "3000";

    const char *db_path = getenv("HALLEASE_DB_PATH");
    if (!db_path || strlen(db_path) == 0) db_path = "data/hallease.db";

    const char *upload_dir = getenv("HALLEASE_UPLOAD_DIR");
    if (!upload_dir || strlen(upload_dir) == 0) upload_dir = "data/uploads";

    const char *webroot = NULL;

    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--port") == 0 && i + 1 < argc) {
            port = argv[++i];
        } else if (strncmp(argv[i], "--port=", 7) == 0) {
            port = argv[i] + 7;
        } else if (strcmp(argv[i], "--host") == 0 && i + 1 < argc) {
            host = argv[++i];
        } else if (strncmp(argv[i], "--host=", 7) == 0) {
            host = argv[i] + 7;
        } else if (strcmp(argv[i], "--db") == 0 && i + 1 < argc) {
            db_path = argv[++i];
        } else if (strcmp(argv[i], "--upload-dir") == 0 && i + 1 < argc) {
            upload_dir = argv[++i];
        } else if (strcmp(argv[i], "--webroot") == 0 && i + 1 < argc) {
            webroot = argv[++i];
        }
    }

    if (!webroot) {
        FILE *dist_probe = fopen("dist/index.html", "rb");
        if (dist_probe) {
            fclose(dist_probe);
            webroot = "dist";
        } else {
            webroot = "frontend";
        }
    }

    he_ensure_dir_recursive(upload_dir);

    signal(SIGINT, signal_handler);
    signal(SIGTERM, signal_handler);

    sqlite3 *db = NULL;
    if (!he_db_init(&db, db_path)) {
        fprintf(stderr, "Fatal: Could not initialize SQLite database at %s\n", db_path);
        return 1;
    }

    HeServerCtx ctx;
    memset(&ctx, 0, sizeof(ctx));
    ctx.db = db;
    he_strlcpy(ctx.webroot, webroot, sizeof(ctx.webroot));
    he_strlcpy(ctx.upload_dir, upload_dir, sizeof(ctx.upload_dir));

    char listen_url[128];
    snprintf(listen_url, sizeof(listen_url), "http://%s:%s", host, port);

    struct mg_mgr mgr;
    mg_mgr_init(&mgr);
    if (!mg_http_listen(&mgr, listen_url, ev_handler, &ctx)) {
        fprintf(stderr, "Fatal: Failed to bind Mongoose HTTP server on %s\n", listen_url);
        mg_mgr_free(&mgr);
        he_db_close(db);
        return 1;
    }

    printf("HallEase C/SQLite server listening on %s (webroot=%s, db=%s, uploads=%s)\n",
           listen_url, webroot, db_path, upload_dir);
    fflush(stdout);

    while (s_signo == 0) {
        mg_mgr_poll(&mgr, 250);
    }

    printf("Shutting down HallEase server cleanly...\n");
    mg_mgr_free(&mgr);
    he_db_close(db);
    return 0;
}
