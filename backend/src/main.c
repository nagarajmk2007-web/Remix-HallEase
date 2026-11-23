#include "common.h"
#include "security.h"
#include "db.h"
#include "users.h"
#include "halls.h"
#include "bookings.h"
#include "maintenance.h"
#include "admin.h"
#include "mongoose.h"

#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>

static volatile sig_atomic_t s_signo = 0;

static void signal_handler(int signo) {
    s_signo = signo;
}

typedef struct {
    sqlite3 *db;
    char webroot[256];
    char assets_root[256];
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

static bool require_auth(struct mg_connection *c, struct mg_http_message *hm,
                         sqlite3 *db, HeUser *user_out, bool admin_required) {
    char token[HE_MAX_TOKEN];
    if (!extract_bearer_token(hm, token, sizeof(token)) ||
        !he_users_verify_token(db, token, user_out)) {
        send_error(c, 401, "Authentication required. Please sign in.");
        return false;
    }
    if (admin_required && strcmp(user_out->role, "admin") != 0) {
        send_error(c, 403, "Administrator access required.");
        return false;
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

static void handle_api(struct mg_connection *c, struct mg_http_message *hm, HeServerCtx *ctx) {
    sqlite3 *db = ctx->db;
    struct mg_str caps[4];

    /* Health check */
    if (mg_match(hm->uri, mg_str("/api/health"), NULL) && method_is(hm, "GET")) {
        send_json(c, 200, "{\"status\":\"ok\",\"service\":\"HallEase C/SQLite\",\"server\":\"Mongoose\"}");
        return;
    }

    /* Auth status */
    if (mg_match(hm->uri, mg_str("/api/auth/status"), NULL) && method_is(hm, "GET")) {
        bool has_admin = false;
        he_users_has_admin(db, &has_admin);
        char token[HE_MAX_TOKEN];
        HeUser u;
        bool authed = extract_bearer_token(hm, token, sizeof(token)) &&
                      he_users_verify_token(db, token, &u);
        HeStrBuf sb;
        he_strbuf_init(&sb, 512);
        he_strbuf_appendf(&sb, "{\"admin_exists\":%s,\"user\":", has_admin ? "true" : "false");
        if (authed) he_user_to_json(&u, &sb);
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
        send_json(c, 201, sb.data);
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
        send_json(c, 201, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Login */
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
        send_json(c, 200, sb.data);
        he_strbuf_free(&sb);
        return;
    }

    /* Logout */
    if (mg_match(hm->uri, mg_str("/api/auth/logout"), NULL) && method_is(hm, "POST")) {
        char token[HE_MAX_TOKEN];
        if (extract_bearer_token(hm, token, sizeof(token))) {
            he_users_logout(db, token);
        }
        send_json(c, 200, "{\"ok\":true}");
        return;
    }

    /* Me */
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

    /* Halls list & create */
    if (mg_match(hm->uri, mg_str("/api/halls"), NULL)) {
        if (method_is(hm, "GET")) {
            char search[128] = "", location[128] = "", min_cap_s[16] = "", max_price_s[32] = "", status[32] = "";
            mg_http_get_var(&hm->query, "search", search, sizeof(search));
            mg_http_get_var(&hm->query, "location", location, sizeof(location));
            mg_http_get_var(&hm->query, "min_capacity", min_cap_s, sizeof(min_cap_s));
            mg_http_get_var(&hm->query, "max_price", max_price_s, sizeof(max_price_s));
            mg_http_get_var(&hm->query, "status", status, sizeof(status));

            int min_cap = atoi(min_cap_s);
            double max_price = atof(max_price_s);

            HeStrBuf sb;
            he_strbuf_init(&sb, 2048);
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
            memset(&hin, 0, sizeof(hin));
            json_copy_str(hm->body, "$.name", hin.name, sizeof(hin.name));
            json_copy_str(hm->body, "$.location", hin.location, sizeof(hin.location));
            json_copy_str(hm->body, "$.description", hin.description, sizeof(hin.description));
            json_copy_str(hm->body, "$.facilities", hin.facilities, sizeof(hin.facilities));
            json_copy_str(hm->body, "$.image_url", hin.image_url, sizeof(hin.image_url));
            json_copy_str(hm->body, "$.status", hin.status, sizeof(hin.status));
            hin.capacity = (int)mg_json_get_long(hm->body, "$.capacity", 0);
            mg_json_get_num(hm->body, "$.price_per_hour", &hin.price_per_hour);
            mg_json_get_num(hm->body, "$.latitude", &hin.latitude);
            mg_json_get_num(hm->body, "$.longitude", &hin.longitude);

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

    /* Hall calendar: /api/halls/:id/calendar */
    if (mg_match(hm->uri, mg_str("/api/halls/*/calendar"), caps) && method_is(hm, "GET")) {
        int hall_id = parse_positive_int(caps[0]);
        if (hall_id <= 0) { send_error(c, 400, "Invalid hall ID."); return; }

        char month[16] = "2026-12";
        mg_http_get_var(&hm->query, "month", month, sizeof(month));

        HeStrBuf sb;
        he_strbuf_init(&sb, 2048);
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
        int hall_id = parse_positive_int(caps[0]);
        if (hall_id <= 0) { send_error(c, 400, "Invalid hall ID."); return; }

        char date[16] = "", start[16] = "", end[16] = "";
        mg_http_get_var(&hm->query, "date", date, sizeof(date));
        mg_http_get_var(&hm->query, "start", start, sizeof(start));
        mg_http_get_var(&hm->query, "end", end, sizeof(end));

        bool avail = false;
        char reason[256] = {0};
        int code = he_bookings_check_availability(db, hall_id, date, start, end, 0,
                                                  &avail, reason, sizeof(reason));
        if (code != 200) {
            send_error(c, code, reason);
            return;
        }
        HeStrBuf sb;
        he_strbuf_init(&sb, 384);
        he_strbuf_appendf(&sb, "{\"available\":%s,\"reason\":", avail ? "true" : "false");
        he_strbuf_append_json_str(&sb, reason);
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
            HeHall h;
            if (!he_halls_get_by_id(db, hall_id, &h)) {
                send_error(c, 404, "Hall not found.");
                return;
            }
            HeStrBuf sb;
            he_strbuf_init(&sb, 1024);
            he_strbuf_append(&sb, "{\"hall\":");
            he_hall_to_json(&h, &sb);
            he_strbuf_append(&sb, "}");
            send_json(c, 200, sb.data);
            he_strbuf_free(&sb);
            return;
        }
        if (method_is(hm, "PUT")) {
            HeUser u;
            if (!require_auth(c, hm, db, &u, true)) return;

            HeHall hin;
            memset(&hin, 0, sizeof(hin));
            json_copy_str(hm->body, "$.name", hin.name, sizeof(hin.name));
            json_copy_str(hm->body, "$.location", hin.location, sizeof(hin.location));
            json_copy_str(hm->body, "$.description", hin.description, sizeof(hin.description));
            json_copy_str(hm->body, "$.facilities", hin.facilities, sizeof(hin.facilities));
            json_copy_str(hm->body, "$.image_url", hin.image_url, sizeof(hin.image_url));
            json_copy_str(hm->body, "$.status", hin.status, sizeof(hin.status));
            hin.capacity = (int)mg_json_get_long(hm->body, "$.capacity", 0);
            mg_json_get_num(hm->body, "$.price_per_hour", &hin.price_per_hour);
            mg_json_get_num(hm->body, "$.latitude", &hin.latitude);
            mg_json_get_num(hm->body, "$.longitude", &hin.longitude);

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
            int code = he_halls_delete(db, hall_id, err, sizeof(err));
            if (code != 200) { send_error(c, code, err); return; }
            send_json(c, 200, "{\"ok\":true}");
            return;
        }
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

        HeBooking bout;
        char err[256] = {0};
        int code = he_bookings_create(db, u.id, hall_id, event_title, event_type,
                                      attendees, bdate, stime, etime, notes,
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

    /* Maintenance list & create */
    if (mg_match(hm->uri, mg_str("/api/maintenance"), NULL)) {
        if (method_is(hm, "GET")) {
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

    /* Admin Bookings List: GET /api/admin/bookings */
    if (mg_match(hm->uri, mg_str("/api/admin/bookings"), NULL) && method_is(hm, "GET")) {
        HeUser u;
        if (!require_auth(c, hm, db, &u, true)) return;
        char status[24] = "", hall_s[16] = "";
        mg_http_get_var(&hm->query, "status", status, sizeof(status));
        mg_http_get_var(&hm->query, "hall_id", hall_s, sizeof(hall_s));
        int hall_id = atoi(hall_s);

        HeStrBuf sb;
        he_strbuf_init(&sb, 4096);
        he_strbuf_append(&sb, "{\"bookings\":");
        if (!he_bookings_list_all_json(db, status, hall_id, &sb)) {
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

    send_error(c, 404, "API endpoint not found.");
}

static void ev_handler(struct mg_connection *c, int ev, void *ev_data) {
    if (ev != MG_EV_HTTP_MSG) return;

    struct mg_http_message *hm = (struct mg_http_message *)ev_data;
    HeServerCtx *ctx = (HeServerCtx *)c->fn_data;

    if (mg_match(hm->uri, mg_str("/api/#"), NULL)) {
        handle_api(c, hm, ctx);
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

    /* Serve HTML5 / CSS3 / JS frontend with clean fallback to frontend/index.html */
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

    printf("HallEase C/SQLite server listening on %s (webroot=%s, db=%s)\n",
           listen_url, webroot, db_path);
    fflush(stdout);

    while (s_signo == 0) {
        mg_mgr_poll(&mgr, 250);
    }

    printf("Shutting down HallEase server cleanly...\n");
    mg_mgr_free(&mgr);
    he_db_close(db);
    return 0;
}
