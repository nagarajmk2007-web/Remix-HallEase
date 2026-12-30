#include "halls.h"
#include "security.h"

#include <ctype.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/stat.h>
#include <unistd.h>

#define HALL_SELECT_COLS \
    "h.id, h.hall_code, h.name, h.location, h.full_address, h.village_or_town, h.city, h.district, h.state, h.pin_code, " \
    "h.capacity, h.price_per_hour, h.price_per_day, h.latitude, h.longitude, " \
    "h.description, h.facilities, " \
    "COALESCE(NULLIF((SELECT p.file_path FROM HallPhotos p WHERE p.hall_id = h.id ORDER BY p.is_cover DESC, p.sort_order ASC, p.id ASC LIMIT 1), ''), h.image_url) AS image_url, " \
    "h.contact_name, h.contact_phone, h.contact_email, " \
    "h.status, h.created_at, " \
    "(SELECT COUNT(*) FROM HallPhotos p WHERE p.hall_id = h.id) AS photo_count, " \
    "COALESCE((SELECT AVG(CAST(r.rating AS REAL)) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible'), 0.0) AS avg_rating, " \
    "(SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible') AS review_count"

static void populate_hall_from_stmt(sqlite3_stmt *stmt, HeHall *h) {
    memset(h, 0, sizeof(*h));
    h->id = sqlite3_column_int(stmt, 0);
    he_strlcpy(h->hall_code, (const char *)sqlite3_column_text(stmt, 1), sizeof(h->hall_code));
    if (h->hall_code[0] == '\0' && h->id > 0) {
        snprintf(h->hall_code, sizeof(h->hall_code), "HALL%03d", h->id);
    }
    he_strlcpy(h->name, (const char *)sqlite3_column_text(stmt, 2), sizeof(h->name));
    he_strlcpy(h->location, (const char *)sqlite3_column_text(stmt, 3), sizeof(h->location));
    he_strlcpy(h->full_address, (const char *)sqlite3_column_text(stmt, 4), sizeof(h->full_address));
    he_strlcpy(h->village_or_town, (const char *)sqlite3_column_text(stmt, 5), sizeof(h->village_or_town));
    he_strlcpy(h->city, (const char *)sqlite3_column_text(stmt, 6), sizeof(h->city));
    he_strlcpy(h->district, (const char *)sqlite3_column_text(stmt, 7), sizeof(h->district));
    he_strlcpy(h->state, (const char *)sqlite3_column_text(stmt, 8), sizeof(h->state));
    he_strlcpy(h->pin_code, (const char *)sqlite3_column_text(stmt, 9), sizeof(h->pin_code));
    h->capacity = sqlite3_column_int(stmt, 10);
    h->price_per_hour = sqlite3_column_double(stmt, 11);
    h->price_per_day = sqlite3_column_double(stmt, 12);
    h->latitude = sqlite3_column_double(stmt, 13);
    h->longitude = sqlite3_column_double(stmt, 14);
    he_strlcpy(h->description, (const char *)sqlite3_column_text(stmt, 15), sizeof(h->description));
    he_strlcpy(h->facilities, (const char *)sqlite3_column_text(stmt, 16), sizeof(h->facilities));
    he_strlcpy(h->image_url, (const char *)sqlite3_column_text(stmt, 17), sizeof(h->image_url));
    he_strlcpy(h->contact_name, (const char *)sqlite3_column_text(stmt, 18), sizeof(h->contact_name));
    he_strlcpy(h->contact_phone, (const char *)sqlite3_column_text(stmt, 19), sizeof(h->contact_phone));
    he_strlcpy(h->contact_email, (const char *)sqlite3_column_text(stmt, 20), sizeof(h->contact_email));
    he_strlcpy(h->status, (const char *)sqlite3_column_text(stmt, 21), sizeof(h->status));
    he_strlcpy(h->created_at, (const char *)sqlite3_column_text(stmt, 22), sizeof(h->created_at));
    h->photo_count = sqlite3_column_int(stmt, 23);
    h->avg_rating = sqlite3_column_double(stmt, 24);
    h->review_count = sqlite3_column_int(stmt, 25);

    if (h->price_per_day <= 0 && h->price_per_hour > 0) {
        h->price_per_day = h->price_per_hour * 8.0;
    }
}

static void populate_photo_from_stmt(sqlite3_stmt *stmt, HeHallPhoto *p) {
    memset(p, 0, sizeof(*p));
    p->id = sqlite3_column_int(stmt, 0);
    p->hall_id = sqlite3_column_int(stmt, 1);
    he_strlcpy(p->file_path, (const char *)sqlite3_column_text(stmt, 2), sizeof(p->file_path));
    he_strlcpy(p->caption, (const char *)sqlite3_column_text(stmt, 3), sizeof(p->caption));
    p->is_cover = sqlite3_column_int(stmt, 4);
    p->file_size = sqlite3_column_int(stmt, 5);
    he_strlcpy(p->mime_type, (const char *)sqlite3_column_text(stmt, 6), sizeof(p->mime_type));
    p->sort_order = sqlite3_column_int(stmt, 7);
    he_strlcpy(p->created_at, (const char *)sqlite3_column_text(stmt, 8), sizeof(p->created_at));
}

void he_hall_to_json(const HeHall *h, HeStrBuf *sb) {
    double day_price = h->price_per_day > 0 ? h->price_per_day : h->price_per_hour * 8.0;
    he_strbuf_append(sb, "{");
    he_strbuf_appendf(sb, "\"id\":%d,", h->id);
    he_strbuf_append(sb, "\"hall_code\":"); he_strbuf_append_json_str(sb, h->hall_code);
    he_strbuf_append(sb, ",\"name\":"); he_strbuf_append_json_str(sb, h->name);
    he_strbuf_append(sb, ",\"location\":"); he_strbuf_append_json_str(sb, h->location);
    he_strbuf_append(sb, ",\"full_address\":"); he_strbuf_append_json_str(sb, h->full_address);
    he_strbuf_append(sb, ",\"village_or_town\":"); he_strbuf_append_json_str(sb, h->village_or_town);
    he_strbuf_append(sb, ",\"city\":"); he_strbuf_append_json_str(sb, h->city);
    he_strbuf_append(sb, ",\"district\":"); he_strbuf_append_json_str(sb, h->district);
    he_strbuf_append(sb, ",\"state\":"); he_strbuf_append_json_str(sb, h->state);
    he_strbuf_append(sb, ",\"pin_code\":"); he_strbuf_append_json_str(sb, h->pin_code);
    he_strbuf_appendf(sb, ",\"capacity\":%d,", h->capacity);
    he_strbuf_appendf(sb, "\"price_per_hour\":%.2f,", h->price_per_hour);
    he_strbuf_appendf(sb, "\"price_per_day\":%.2f,", day_price);
    he_strbuf_appendf(sb, "\"latitude\":%.6f,", h->latitude);
    he_strbuf_appendf(sb, "\"longitude\":%.6f,", h->longitude);
    he_strbuf_append(sb, "\"description\":"); he_strbuf_append_json_str(sb, h->description);
    he_strbuf_append(sb, ",\"facilities\":"); he_strbuf_append_json_str(sb, h->facilities);
    he_strbuf_append(sb, ",\"image_url\":"); he_strbuf_append_json_str(sb, h->image_url);
    he_strbuf_append(sb, ",\"contact_name\":"); he_strbuf_append_json_str(sb, h->contact_name);
    he_strbuf_append(sb, ",\"contact_phone\":"); he_strbuf_append_json_str(sb, h->contact_phone);
    he_strbuf_append(sb, ",\"contact_email\":"); he_strbuf_append_json_str(sb, h->contact_email);
    he_strbuf_append(sb, ",\"status\":"); he_strbuf_append_json_str(sb, h->status);
    he_strbuf_append(sb, ",\"created_at\":"); he_strbuf_append_json_str(sb, h->created_at);
    he_strbuf_appendf(sb, ",\"photo_count\":%d,", h->photo_count);
    he_strbuf_appendf(sb, "\"avg_rating\":%.2f,", h->avg_rating);
    he_strbuf_appendf(sb, "\"review_count\":%d", h->review_count);
    he_strbuf_append(sb, "}");
}

void he_hall_photo_to_json(const HeHallPhoto *p, HeStrBuf *sb) {
    he_strbuf_append(sb, "{");
    he_strbuf_appendf(sb, "\"id\":%d,", p->id);
    he_strbuf_appendf(sb, "\"hall_id\":%d,", p->hall_id);
    he_strbuf_append(sb, "\"file_path\":"); he_strbuf_append_json_str(sb, p->file_path);
    he_strbuf_append(sb, ",\"caption\":"); he_strbuf_append_json_str(sb, p->caption);
    he_strbuf_appendf(sb, ",\"is_cover\":%s,", p->is_cover ? "true" : "false");
    he_strbuf_appendf(sb, "\"file_size\":%d,", p->file_size);
    he_strbuf_append(sb, "\"mime_type\":"); he_strbuf_append_json_str(sb, p->mime_type);
    he_strbuf_appendf(sb, ",\"sort_order\":%d,", p->sort_order);
    he_strbuf_append(sb, "\"created_at\":"); he_strbuf_append_json_str(sb, p->created_at);
    he_strbuf_append(sb, "}");
}

bool he_ensure_dir_recursive(const char *path) {
    if (!path || strlen(path) == 0 || strlen(path) >= 500) return false;
    char tmp[512];
    he_strlcpy(tmp, path, sizeof(tmp));
    size_t len = strlen(tmp);
    if (len > 1 && tmp[len - 1] == '/') tmp[len - 1] = '\0';

    for (char *p = tmp + 1; *p; ++p) {
        if (*p == '/') {
            *p = '\0';
            if (mkdir(tmp, 0755) != 0 && errno != EEXIST) return false;
            *p = '/';
        }
    }
    if (mkdir(tmp, 0755) != 0 && errno != EEXIST) return false;
    return true;
}

static bool is_valid_pin_code(const char *pin) {
    if (!pin || strlen(pin) == 0) return true; /* Optional unless supplied */
    size_t len = strlen(pin);
    if (len < 4 || len > 12) return false;
    for (size_t i = 0; i < len; ++i) {
        unsigned char ch = (unsigned char)pin[i];
        if (!isalnum(ch) && ch != '-' && ch != ' ') return false;
    }
    return true;
}

static bool validate_location_fields(const HeHall *h, char *err_msg, size_t err_size) {
    if (!he_validate_nonempty(h->name, 2, 120)) {
        he_strlcpy(err_msg, "Hall name must be between 2 and 120 characters.", err_size);
        return false;
    }
    if (!he_validate_nonempty(h->location, 2, 120)) {
        he_strlcpy(err_msg, "Hall location summary is required.", err_size);
        return false;
    }
    if (!is_valid_pin_code(h->pin_code)) {
        he_strlcpy(err_msg, "PIN code must be 4 to 12 alphanumeric characters.", err_size);
        return false;
    }
    if (h->latitude < -90.0 || h->latitude > 90.0 || h->longitude < -180.0 || h->longitude > 180.0) {
        he_strlcpy(err_msg, "Coordinates must be valid latitude (-90 to 90) and longitude (-180 to 180).", err_size);
        return false;
    }
    return true;
}

static bool validate_hall_input(const HeHall *h, char *err_msg, size_t err_size) {
    if (!validate_location_fields(h, err_msg, err_size)) return false;
    if (h->capacity <= 0 || h->capacity > 50000) {
        he_strlcpy(err_msg, "Hall capacity must be between 1 and 50,000 guests.", err_size);
        return false;
    }
    if (h->price_per_hour < 0 || h->price_per_hour > 1000000.0) {
        he_strlcpy(err_msg, "Hourly price must be a valid non-negative rate.", err_size);
        return false;
    }
    if (h->price_per_day < 0 || h->price_per_day > 10000000.0) {
        he_strlcpy(err_msg, "Daily price must be a valid non-negative rate.", err_size);
        return false;
    }
    if (strlen(h->contact_email) > 0 && !he_validate_email(h->contact_email)) {
        he_strlcpy(err_msg, "Contact email format is invalid.", err_size);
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
        "SELECT " HALL_SELECT_COLS " "
        "FROM Halls h "
        "WHERE (?1 = '' OR LOWER(h.name) LIKE '%' || LOWER(?1) || '%' "
        "   OR LOWER(h.hall_code) LIKE '%' || LOWER(?1) || '%' "
        "   OR LOWER(h.location) LIKE '%' || LOWER(?1) || '%' "
        "   OR LOWER(h.full_address) LIKE '%' || LOWER(?1) || '%' "
        "   OR LOWER(h.village_or_town) LIKE '%' || LOWER(?1) || '%' "
        "   OR LOWER(h.city) LIKE '%' || LOWER(?1) || '%' "
        "   OR LOWER(h.district) LIKE '%' || LOWER(?1) || '%' "
        "   OR LOWER(h.state) LIKE '%' || LOWER(?1) || '%' "
        "   OR h.pin_code LIKE '%' || ?1 || '%' "
        "   OR LOWER(h.facilities) LIKE '%' || LOWER(?1) || '%') "
        "  AND (?2 = '' OR LOWER(h.location) LIKE '%' || LOWER(?2) || '%' "
        "   OR LOWER(h.village_or_town) LIKE '%' || LOWER(?2) || '%' "
        "   OR LOWER(h.city) LIKE '%' || LOWER(?2) || '%' "
        "   OR LOWER(h.district) LIKE '%' || LOWER(?2) || '%' "
        "   OR LOWER(h.state) LIKE '%' || LOWER(?2) || '%' "
        "   OR h.pin_code LIKE '%' || ?2 || '%') "
        "  AND (?3 <= 0 OR h.capacity >= ?3) "
        "  AND (?4 <= 0 OR h.price_per_hour <= ?4) "
        "  AND (?5 = '' OR h.status = ?5) "
        "ORDER BY h.id ASC;";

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

typedef enum {
    HE_BIND_TEXT = 1,
    HE_BIND_INT = 2,
    HE_BIND_DOUBLE = 3
} HeBindKind;

typedef struct {
    HeBindKind kind;
    char text[256];
    int ival;
    double dval;
} HeSqlBind;

typedef struct {
    HeSqlBind items[64];
    int count;
} HeSqlBindList;

static int bind_add_text(HeSqlBindList *bl, const char *val) {
    if (bl->count >= 64) return -1;
    int idx = bl->count++;
    bl->items[idx].kind = HE_BIND_TEXT;
    he_strlcpy(bl->items[idx].text, val ? val : "", sizeof(bl->items[idx].text));
    return idx + 1; /* 1-based SQLite parameter index */
}

static int bind_add_int(HeSqlBindList *bl, int val) {
    if (bl->count >= 64) return -1;
    int idx = bl->count++;
    bl->items[idx].kind = HE_BIND_INT;
    bl->items[idx].ival = val;
    return idx + 1;
}

static int bind_add_double(HeSqlBindList *bl, double val) {
    if (bl->count >= 64) return -1;
    int idx = bl->count++;
    bl->items[idx].kind = HE_BIND_DOUBLE;
    bl->items[idx].dval = val;
    return idx + 1;
}

static void bind_apply_all(sqlite3_stmt *stmt, const HeSqlBindList *bl) {
    for (int i = 0; i < bl->count; ++i) {
        int param_idx = i + 1;
        if (bl->items[i].kind == HE_BIND_TEXT) {
            sqlite3_bind_text(stmt, param_idx, bl->items[i].text, -1, SQLITE_TRANSIENT);
        } else if (bl->items[i].kind == HE_BIND_INT) {
            sqlite3_bind_int(stmt, param_idx, bl->items[i].ival);
        } else if (bl->items[i].kind == HE_BIND_DOUBLE) {
            sqlite3_bind_double(stmt, param_idx, bl->items[i].dval);
        }
    }
}

static void normalize_spaces_and_copy(const char *src, char *dst, size_t dst_size) {
    if (!dst || dst_size == 0) return;
    dst[0] = '\0';
    if (!src) return;
    size_t di = 0;
    bool prev_space = true;
    for (size_t i = 0; src[i] != '\0' && di + 1 < dst_size; ++i) {
        unsigned char c = (unsigned char)src[i];
        if (isspace(c)) {
            if (!prev_space) {
                dst[di++] = ' ';
                prev_space = true;
            }
        } else {
            dst[di++] = (char)c;
            prev_space = false;
        }
    }
    if (di > 0 && dst[di - 1] == ' ') di--;
    dst[di] = '\0';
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

static const char *resolve_sort_order_clause(const char *sort_key, bool *valid_out) {
    if (valid_out) *valid_out = true;
    if (!sort_key || sort_key[0] == '\0' || strcmp(sort_key, "default") == 0) {
        return "ORDER BY h.id ASC";
    }
    if (strcmp(sort_key, "price_asc") == 0) {
        return "ORDER BY (CASE WHEN h.price_per_day > 0 THEN h.price_per_day ELSE h.price_per_hour * 8.0 END) ASC, h.id ASC";
    }
    if (strcmp(sort_key, "price_desc") == 0) {
        return "ORDER BY (CASE WHEN h.price_per_day > 0 THEN h.price_per_day ELSE h.price_per_hour * 8.0 END) DESC, h.id ASC";
    }
    if (strcmp(sort_key, "capacity_desc") == 0) {
        return "ORDER BY h.capacity DESC, h.id ASC";
    }
    if (strcmp(sort_key, "capacity_asc") == 0) {
        return "ORDER BY h.capacity ASC, h.id ASC";
    }
    if (strcmp(sort_key, "name_asc") == 0) {
        return "ORDER BY LOWER(h.name) ASC, h.id ASC";
    }
    if (strcmp(sort_key, "location_asc") == 0) {
        return "ORDER BY LOWER(COALESCE(NULLIF(h.city, ''), NULLIF(h.village_or_town, ''), h.district, h.location)) ASC, LOWER(h.name) ASC";
    }
    if (strcmp(sort_key, "rating_desc") == 0) {
        return "ORDER BY (SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible') > 0 DESC, "
               "COALESCE((SELECT AVG(CAST(r.rating AS REAL)) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible'), 0.0) DESC, "
               "(SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible') DESC, h.id ASC";
    }
    if (strcmp(sort_key, "rating_asc") == 0) {
        return "ORDER BY (SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible') > 0 DESC, "
               "COALESCE((SELECT AVG(CAST(r.rating AS REAL)) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible'), 0.0) ASC, "
               "(SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible') DESC, h.id ASC";
    }
    if (strcmp(sort_key, "reviews_desc") == 0) {
        return "ORDER BY (SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible') DESC, "
               "COALESCE((SELECT AVG(CAST(r.rating AS REAL)) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible'), 0.0) DESC, h.id ASC";
    }
    if (valid_out) *valid_out = false;
    return "ORDER BY h.id ASC";
}

static bool append_facility_clause(HeStrBuf *where, HeSqlBindList *bl, const char *raw_facility) {
    char clean[64];
    normalize_spaces_and_copy(raw_facility, clean, sizeof(clean));
    if (clean[0] == '\0') return true;

    for (size_t i = 0; clean[i]; ++i) {
        clean[i] = (char)tolower((unsigned char)clean[i]);
    }

    if (strcmp(clean, "air conditioning") == 0 || strcmp(clean, "air_conditioning") == 0 || strcmp(clean, "ac") == 0) {
        he_strbuf_append(where,
            " AND (LOWER(h.facilities) LIKE '%air condition%' "
            "   OR LOWER(h.facilities) LIKE '%hvac%' "
            "   OR LOWER(h.facilities) LIKE '%climate%' "
            "   OR (',' || LOWER(REPLACE(h.facilities, ' ', '')) || ',') LIKE '%,ac,%')");
        return true;
    }
    if (strcmp(clean, "parking") == 0) {
        he_strbuf_append(where,
            " AND (LOWER(h.facilities) LIKE '%parking%' OR LOWER(h.facilities) LIKE '%valet%')");
        return true;
    }
    if (strcmp(clean, "stage") == 0) {
        he_strbuf_append(where, " AND LOWER(h.facilities) LIKE '%stage%'");
        return true;
    }
    if (strcmp(clean, "catering") == 0) {
        he_strbuf_append(where,
            " AND (LOWER(h.facilities) LIKE '%catering%' "
            "   OR LOWER(h.facilities) LIKE '%kitchen%' "
            "   OR LOWER(h.facilities) LIKE '%pantry%' "
            "   OR LOWER(h.facilities) LIKE '%banquet%')");
        return true;
    }
    if (strcmp(clean, "generator") == 0) {
        he_strbuf_append(where,
            " AND (LOWER(h.facilities) LIKE '%generator%' "
            "   OR LOWER(h.facilities) LIKE '%power backup%' "
            "   OR LOWER(h.facilities) LIKE '%dg backup%')");
        return true;
    }
    if (strcmp(clean, "sound system") == 0 || strcmp(clean, "sound_system") == 0 || strcmp(clean, "sound") == 0) {
        he_strbuf_append(where,
            " AND (LOWER(h.facilities) LIKE '%sound%' "
            "   OR LOWER(h.facilities) LIKE '%audio%' "
            "   OR LOWER(h.facilities) LIKE '%microphone%')");
        return true;
    }
    if (strcmp(clean, "decoration") == 0) {
        he_strbuf_append(where,
            " AND (LOWER(h.facilities) LIKE '%decor%' "
            "   OR LOWER(h.facilities) LIKE '%lighting%' "
            "   OR LOWER(h.facilities) LIKE '%uplighting%')");
        return true;
    }
    if (strcmp(clean, "wi-fi") == 0 || strcmp(clean, "wifi") == 0) {
        he_strbuf_append(where,
            " AND (LOWER(h.facilities) LIKE '%wi-fi%' "
            "   OR LOWER(h.facilities) LIKE '%wifi%' "
            "   OR LOWER(h.facilities) LIKE '%fiber%' "
            "   OR LOWER(h.facilities) LIKE '%internet%')");
        return true;
    }

    char escaped[128];
    escape_like_term(clean, escaped, sizeof(escaped));
    int pidx = bind_add_text(bl, escaped);
    if (pidx < 0) return false;
    he_strbuf_appendf(where, " AND LOWER(h.facilities) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'", pidx);
    return true;
}

int he_halls_search_json(sqlite3 *db, const HeHallSearchParams *params,
                         HeStrBuf *json_out, char *err_msg, size_t err_size) {
    if (!db || !params || !json_out) {
        he_strlcpy(err_msg, "Invalid search request.", err_size);
        return 400;
    }

    /* Validate numerical and date inputs */
    if (params->min_price < 0 || params->max_price < 0 ||
        (params->max_price > 0 && params->min_price > params->max_price)) {
        he_strlcpy(err_msg, "Price range is invalid: minimum price cannot exceed maximum price.", err_size);
        return 400;
    }
    if (params->min_rating < 0.0 || params->min_rating > 5.0) {
        he_strlcpy(err_msg, "Minimum rating must be between 0 and 5.", err_size);
        return 400;
    }
    if (params->min_capacity < 0 || params->max_capacity < 0 ||
        (params->max_capacity > 0 && params->min_capacity > params->max_capacity)) {
        he_strlcpy(err_msg, "Capacity range is invalid: minimum guests cannot exceed maximum guests.", err_size);
        return 400;
    }
    if (params->capacity_category[0] != '\0' &&
        strcmp(params->capacity_category, "small") != 0 &&
        strcmp(params->capacity_category, "medium") != 0 &&
        strcmp(params->capacity_category, "large") != 0 &&
        strcmp(params->capacity_category, "all") != 0) {
        he_strlcpy(err_msg, "Capacity category must be small, medium, large, or all.", err_size);
        return 400;
    }
    if (params->event_date[0] != '\0' && !he_validate_date(params->event_date)) {
        he_strlcpy(err_msg, "Invalid event date format. Expected YYYY-MM-DD.", err_size);
        return 400;
    }
    bool has_time_window = (params->start_time[0] != '\0' || params->end_time[0] != '\0');
    if (has_time_window) {
        int smin = he_time_to_minutes(params->start_time);
        int emin = he_time_to_minutes(params->end_time);
        if (smin < 0 || emin < 0 || emin <= smin) {
            he_strlcpy(err_msg, "Invalid time range. End time must be after start time (HH:MM).", err_size);
            return 400;
        }
    }

    bool valid_sort = true;
    const char *order_clause = resolve_sort_order_clause(params->sort, &valid_sort);
    if (!valid_sort) {
        he_strlcpy(err_msg, "Unsupported sort parameter.", err_size);
        return 400;
    }

    int page = params->page > 0 ? params->page : 1;
    int limit = params->limit > 0 ? params->limit : 6;
    if (limit > 50) limit = 50;
    int offset = (page - 1) * limit;

    HeSqlBindList binds;
    memset(&binds, 0, sizeof(binds));

    HeStrBuf where;
    he_strbuf_init(&where, 1024);
    he_strbuf_append(&where, "WHERE 1=1");

    /* 1. Multi-word case-insensitive search query normalized for extra spaces */
    char norm_q[160];
    normalize_spaces_and_copy(params->query, norm_q, sizeof(norm_q));
    if (norm_q[0] != '\0') {
        char q_copy[160];
        he_strlcpy(q_copy, norm_q, sizeof(q_copy));
        char *saveptr = NULL;
        char *tok = strtok_r(q_copy, " ", &saveptr);
        int tok_count = 0;
        while (tok && tok_count < 8) {
            char escaped[160];
            escape_like_term(tok, escaped, sizeof(escaped));
            int p = bind_add_text(&binds, escaped);
            if (p < 0) break;
            he_strbuf_appendf(&where,
                " AND (LOWER(h.name) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.hall_code) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.location) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.full_address) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.village_or_town) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.city) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.district) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.state) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.pin_code) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.facilities) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\')",
                p, p, p, p, p, p, p, p, p, p);
            tok_count++;
            tok = strtok_r(NULL, " ", &saveptr);
        }
    }

    /* 2. Structured location filters */
    char clean_val[128], escaped_val[256];
    normalize_spaces_and_copy(params->state, clean_val, sizeof(clean_val));
    if (clean_val[0] != '\0') {
        escape_like_term(clean_val, escaped_val, sizeof(escaped_val));
        int p = bind_add_text(&binds, escaped_val);
        if (p > 0) he_strbuf_appendf(&where, " AND LOWER(h.state) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'", p);
    }

    normalize_spaces_and_copy(params->district, clean_val, sizeof(clean_val));
    if (clean_val[0] != '\0') {
        escape_like_term(clean_val, escaped_val, sizeof(escaped_val));
        int p = bind_add_text(&binds, escaped_val);
        if (p > 0) he_strbuf_appendf(&where, " AND LOWER(h.district) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'", p);
    }

    normalize_spaces_and_copy(params->city, clean_val, sizeof(clean_val));
    if (clean_val[0] != '\0') {
        escape_like_term(clean_val, escaped_val, sizeof(escaped_val));
        int p = bind_add_text(&binds, escaped_val);
        if (p > 0) {
            he_strbuf_appendf(&where,
                " AND (LOWER(h.city) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.village_or_town) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\')", p, p);
        }
    }

    normalize_spaces_and_copy(params->village, clean_val, sizeof(clean_val));
    if (clean_val[0] != '\0') {
        escape_like_term(clean_val, escaped_val, sizeof(escaped_val));
        int p = bind_add_text(&binds, escaped_val);
        if (p > 0) {
            he_strbuf_appendf(&where,
                " AND (LOWER(h.village_or_town) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'"
                "   OR LOWER(h.location) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\')", p, p);
        }
    }

    normalize_spaces_and_copy(params->pin_code, clean_val, sizeof(clean_val));
    if (clean_val[0] != '\0') {
        escape_like_term(clean_val, escaped_val, sizeof(escaped_val));
        int p = bind_add_text(&binds, escaped_val);
        if (p > 0) he_strbuf_appendf(&where, " AND LOWER(h.pin_code) LIKE '%%' || LOWER(?%d) || '%%' ESCAPE '\\'", p);
    }

    /* 3. Price filters (default daily price; optional hourly) */
    const char *price_expr = (strcmp(params->price_basis, "hour") == 0)
        ? "h.price_per_hour"
        : "(CASE WHEN h.price_per_day > 0 THEN h.price_per_day ELSE h.price_per_hour * 8.0 END)";
    if (params->min_price > 0) {
        int p = bind_add_double(&binds, params->min_price);
        if (p > 0) he_strbuf_appendf(&where, " AND %s >= ?%d", price_expr, p);
    }
    if (params->max_price > 0) {
        int p = bind_add_double(&binds, params->max_price);
        if (p > 0) he_strbuf_appendf(&where, " AND %s <= ?%d", price_expr, p);
    }

    /* 3b. Minimum average rating filter (live from visible reviews) */
    if (params->min_rating > 0.0) {
        int p = bind_add_double(&binds, params->min_rating);
        if (p > 0) {
            he_strbuf_appendf(&where,
                " AND (SELECT COUNT(*) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible') > 0"
                " AND (SELECT AVG(CAST(r.rating AS REAL)) FROM HallReviews r WHERE r.hall_id = h.id AND r.status = 'Visible') >= ?%d",
                p);
        }
    }

    /* 4. Seating capacity & category filters */
    if (params->min_capacity > 0) {
        int p = bind_add_int(&binds, params->min_capacity);
        if (p > 0) he_strbuf_appendf(&where, " AND h.capacity >= ?%d", p);
    }
    if (params->max_capacity > 0) {
        int p = bind_add_int(&binds, params->max_capacity);
        if (p > 0) he_strbuf_appendf(&where, " AND h.capacity <= ?%d", p);
    }
    if (strcmp(params->capacity_category, "small") == 0) {
        he_strbuf_append(&where, " AND h.capacity <= 150");
    } else if (strcmp(params->capacity_category, "medium") == 0) {
        he_strbuf_append(&where, " AND h.capacity >= 151 AND h.capacity <= 300");
    } else if (strcmp(params->capacity_category, "large") == 0) {
        he_strbuf_append(&where, " AND h.capacity >= 301");
    }

    /* 5. Facilities multi-filter */
    if (params->facilities[0] != '\0') {
        char fac_copy[256];
        he_strlcpy(fac_copy, params->facilities, sizeof(fac_copy));
        char *f_save = NULL;
        char *ftok = strtok_r(fac_copy, ",", &f_save);
        int fac_count = 0;
        while (ftok && fac_count < 12) {
            if (!append_facility_clause(&where, &binds, ftok)) {
                he_strbuf_free(&where);
                he_strlcpy(err_msg, "Too many filter terms.", err_size);
                return 400;
            }
            fac_count++;
            ftok = strtok_r(NULL, ",", &f_save);
        }
    }

    /* 6. Availability & maintenance exclusion filter */
    int date_bind_idx = -1;
    if (params->event_date[0] != '\0') {
        date_bind_idx = bind_add_text(&binds, params->event_date);
        he_strbuf_append(&where, " AND h.status = 'Available'");
        he_strbuf_appendf(&where,
            " AND NOT EXISTS ("
            "   SELECT 1 FROM Maintenance m "
            "   WHERE m.hall_id = h.id AND m.status IN ('Scheduled', 'In Progress') "
            "     AND m.start_date <= ?%d AND m.end_date >= ?%d"
            " )",
            date_bind_idx, date_bind_idx);

        if (has_time_window) {
            int st_idx = bind_add_text(&binds, params->start_time);
            int et_idx = bind_add_text(&binds, params->end_time);
            he_strbuf_appendf(&where,
                " AND NOT EXISTS ("
                "   SELECT 1 FROM Bookings b "
                "   WHERE b.hall_id = h.id AND b.booking_date = ?%d "
                "     AND b.status IN ('Pending', 'Approved') "
                "     AND NOT (b.end_time <= ?%d OR b.start_time >= ?%d)"
                " )",
                date_bind_idx, st_idx, et_idx);
        } else {
            he_strbuf_appendf(&where,
                " AND NOT EXISTS ("
                "   SELECT 1 FROM Bookings b "
                "   WHERE b.hall_id = h.id AND b.booking_date = ?%d "
                "     AND b.status IN ('Pending', 'Approved')"
                " )",
                date_bind_idx);
        }
    } else if (params->available_only) {
        he_strbuf_append(&where,
            " AND h.status = 'Available'"
            " AND NOT EXISTS ("
            "   SELECT 1 FROM Maintenance m "
            "   WHERE m.hall_id = h.id AND m.status = 'In Progress'"
            " )");
    }

    /* Total count query */
    HeStrBuf count_sql;
    he_strbuf_init(&count_sql, 1280);
    he_strbuf_appendf(&count_sql, "SELECT COUNT(*) FROM Halls h %s;", where.data);

    sqlite3_stmt *st_cnt = NULL;
    if (sqlite3_prepare_v2(db, count_sql.data, -1, &st_cnt, NULL) != SQLITE_OK) {
        he_strbuf_free(&count_sql);
        he_strbuf_free(&where);
        he_strlcpy(err_msg, "Database error counting search results.", err_size);
        return 500;
    }
    bind_apply_all(st_cnt, &binds);
    int total = 0;
    if (sqlite3_step(st_cnt) == SQLITE_ROW) {
        total = sqlite3_column_int(st_cnt, 0);
    }
    sqlite3_finalize(st_cnt);
    he_strbuf_free(&count_sql);

    int total_pages = total > 0 ? (total + limit - 1) / limit : 1;
    if (page > total_pages) {
        page = total_pages;
        offset = (page - 1) * limit;
    }

    /* Paginated rows query with live maintenance flag */
    int p_limit = bind_add_int(&binds, limit);
    int p_offset = bind_add_int(&binds, offset);

    HeStrBuf data_sql;
    he_strbuf_init(&data_sql, 2048);
    he_strbuf_appendf(&data_sql,
        "SELECT " HALL_SELECT_COLS ", "
        "  EXISTS (SELECT 1 FROM Maintenance m WHERE m.hall_id = h.id AND m.status = 'In Progress') AS in_maint "
        "FROM Halls h %s %s LIMIT ?%d OFFSET ?%d;",
        where.data, order_clause, p_limit, p_offset);

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, data_sql.data, -1, &stmt, NULL) != SQLITE_OK) {
        he_strbuf_free(&data_sql);
        he_strbuf_free(&where);
        he_strlcpy(err_msg, "Database error executing hall search.", err_size);
        return 500;
    }
    bind_apply_all(stmt, &binds);

    he_strbuf_append(json_out, "{\"halls\":[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        HeHall h;
        populate_hall_from_stmt(stmt, &h);
        int in_maint = sqlite3_column_int(stmt, 26);

        bool is_avail = (strcmp(h.status, "Available") == 0) && (in_maint == 0);
        const char *avail_label = is_avail ? "Available" : (in_maint ? "Maintenance" : h.status);

        if (!first) he_strbuf_append(json_out, ",");
        first = false;

        /* Serialize hall object with live availability fields */
        double day_price = h.price_per_day > 0 ? h.price_per_day : h.price_per_hour * 8.0;
        he_strbuf_append(json_out, "{");
        he_strbuf_appendf(json_out, "\"id\":%d,", h.id);
        he_strbuf_append(json_out, "\"hall_code\":"); he_strbuf_append_json_str(json_out, h.hall_code);
        he_strbuf_append(json_out, ",\"name\":"); he_strbuf_append_json_str(json_out, h.name);
        he_strbuf_append(json_out, ",\"location\":"); he_strbuf_append_json_str(json_out, h.location);
        he_strbuf_append(json_out, ",\"full_address\":"); he_strbuf_append_json_str(json_out, h.full_address);
        he_strbuf_append(json_out, ",\"village_or_town\":"); he_strbuf_append_json_str(json_out, h.village_or_town);
        he_strbuf_append(json_out, ",\"city\":"); he_strbuf_append_json_str(json_out, h.city);
        he_strbuf_append(json_out, ",\"district\":"); he_strbuf_append_json_str(json_out, h.district);
        he_strbuf_append(json_out, ",\"state\":"); he_strbuf_append_json_str(json_out, h.state);
        he_strbuf_append(json_out, ",\"pin_code\":"); he_strbuf_append_json_str(json_out, h.pin_code);
        he_strbuf_appendf(json_out, ",\"capacity\":%d,", h.capacity);
        he_strbuf_appendf(json_out, "\"price_per_hour\":%.2f,", h.price_per_hour);
        he_strbuf_appendf(json_out, "\"price_per_day\":%.2f,", day_price);
        he_strbuf_appendf(json_out, "\"latitude\":%.6f,", h.latitude);
        he_strbuf_appendf(json_out, "\"longitude\":%.6f,", h.longitude);
        he_strbuf_append(json_out, "\"description\":"); he_strbuf_append_json_str(json_out, h.description);
        he_strbuf_append(json_out, ",\"facilities\":"); he_strbuf_append_json_str(json_out, h.facilities);
        he_strbuf_append(json_out, ",\"image_url\":"); he_strbuf_append_json_str(json_out, h.image_url);
        he_strbuf_append(json_out, ",\"contact_name\":"); he_strbuf_append_json_str(json_out, h.contact_name);
        he_strbuf_append(json_out, ",\"contact_phone\":"); he_strbuf_append_json_str(json_out, h.contact_phone);
        he_strbuf_append(json_out, ",\"contact_email\":"); he_strbuf_append_json_str(json_out, h.contact_email);
        he_strbuf_append(json_out, ",\"status\":"); he_strbuf_append_json_str(json_out, h.status);
        he_strbuf_append(json_out, ",\"created_at\":"); he_strbuf_append_json_str(json_out, h.created_at);
        he_strbuf_appendf(json_out, ",\"photo_count\":%d,", h.photo_count);
        he_strbuf_appendf(json_out, "\"avg_rating\":%.2f,", h.avg_rating);
        he_strbuf_appendf(json_out, "\"review_count\":%d,", h.review_count);
        he_strbuf_appendf(json_out, "\"is_available\":%s,", is_avail ? "true" : "false");
        he_strbuf_append(json_out, "\"availability_status\":"); he_strbuf_append_json_str(json_out, avail_label);
        he_strbuf_append(json_out, "}");
    }
    sqlite3_finalize(stmt);
    he_strbuf_free(&data_sql);
    he_strbuf_free(&where);

    he_strbuf_appendf(json_out, "],\"total\":%d,\"page\":%d,\"limit\":%d,\"total_pages\":%d}",
                      total, page, limit, total_pages);
    return 200;
}

bool he_halls_suggestions_json(sqlite3 *db, const char *query, int limit, HeStrBuf *json_out) {
    if (!db || !json_out) return false;
    char norm[160];
    normalize_spaces_and_copy(query, norm, sizeof(norm));
    if (norm[0] == '\0') {
        he_strbuf_append(json_out, "[]");
        return true;
    }

    if (limit <= 0 || limit > 15) limit = 8;

    char escaped[180];
    escape_like_term(norm, escaped, sizeof(escaped));

    /* Collect distinct matching hall names and location names via prepared queries */
    he_strbuf_append(json_out, "[");
    bool first = true;
    int emitted = 0;

    /* 1. Matching halls (name or address/pin match) */
    const char *sql_halls =
        "SELECT id, name, "
        "  COALESCE(NULLIF(village_or_town, ''), NULLIF(city, ''), district) AS loc_a, "
        "  district, state, pin_code "
        "FROM Halls "
        "WHERE LOWER(name) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "   OR LOWER(hall_code) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "   OR LOWER(location) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "   OR LOWER(full_address) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "   OR LOWER(village_or_town) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "   OR LOWER(city) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "   OR LOWER(district) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "   OR LOWER(state) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "   OR LOWER(pin_code) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
        "ORDER BY CASE WHEN LOWER(name) LIKE LOWER(?1) || '%' ESCAPE '\\' THEN 0 ELSE 1 END, LOWER(name) ASC "
        "LIMIT ?2;";

    sqlite3_stmt *sth = NULL;
    if (sqlite3_prepare_v2(db, sql_halls, -1, &sth, NULL) == SQLITE_OK) {
        sqlite3_bind_text(sth, 1, escaped, -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(sth, 2, limit > 5 ? 5 : limit);
        while (sqlite3_step(sth) == SQLITE_ROW && emitted < limit) {
            int hid = sqlite3_column_int(sth, 0);
            const char *hname = (const char *)sqlite3_column_text(sth, 1);
            const char *loc_a = (const char *)sqlite3_column_text(sth, 2);
            const char *dist = (const char *)sqlite3_column_text(sth, 3);
            const char *st = (const char *)sqlite3_column_text(sth, 4);
            const char *pin = (const char *)sqlite3_column_text(sth, 5);

            char sublabel[256] = {0};
            snprintf(sublabel, sizeof(sublabel), "%s%s%s%s%s%s%s",
                     loc_a ? loc_a : "",
                     (dist && dist[0] && (!loc_a || strcmp(loc_a, dist) != 0)) ? ", " : "",
                     (dist && dist[0] && (!loc_a || strcmp(loc_a, dist) != 0)) ? dist : "",
                     (st && st[0]) ? ", " : "",
                     st ? st : "",
                     (pin && pin[0]) ? " · PIN " : "",
                     pin ? pin : "");

            if (!first) he_strbuf_append(json_out, ",");
            first = false;
            he_strbuf_append(json_out, "{\"type\":\"hall\",");
            he_strbuf_appendf(json_out, "\"hall_id\":%d,", hid);
            he_strbuf_append(json_out, "\"label\":"); he_strbuf_append_json_str(json_out, hname);
            he_strbuf_append(json_out, ",\"sublabel\":"); he_strbuf_append_json_str(json_out, sublabel);
            he_strbuf_append(json_out, ",\"query\":"); he_strbuf_append_json_str(json_out, hname);
            he_strbuf_append(json_out, "}");
            emitted++;
        }
        sqlite3_finalize(sth);
    }

    /* 2. Distinct matching location suggestions (city, village, district, state, pin) */
    if (emitted < limit) {
        const char *sql_locs =
            "SELECT DISTINCT val, kind, ctx FROM ("
            "  SELECT city AS val, 'City' AS kind, state AS ctx FROM Halls WHERE city != '' AND LOWER(city) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
            "  UNION "
            "  SELECT village_or_town AS val, 'Town / Village' AS kind, district || ', ' || state AS ctx FROM Halls WHERE village_or_town != '' AND LOWER(village_or_town) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
            "  UNION "
            "  SELECT district AS val, 'District' AS kind, state AS ctx FROM Halls WHERE district != '' AND LOWER(district) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
            "  UNION "
            "  SELECT state AS val, 'State' AS kind, 'Region' AS ctx FROM Halls WHERE state != '' AND LOWER(state) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
            "  UNION "
            "  SELECT pin_code AS val, 'PIN Code' AS kind, district || ', ' || state AS ctx FROM Halls WHERE pin_code != '' AND LOWER(pin_code) LIKE '%' || LOWER(?1) || '%' ESCAPE '\\' "
            ") ORDER BY LOWER(val) ASC LIMIT ?2;";

        sqlite3_stmt *stl = NULL;
        if (sqlite3_prepare_v2(db, sql_locs, -1, &stl, NULL) == SQLITE_OK) {
            sqlite3_bind_text(stl, 1, escaped, -1, SQLITE_TRANSIENT);
            sqlite3_bind_int(stl, 2, limit - emitted);
            while (sqlite3_step(stl) == SQLITE_ROW && emitted < limit) {
                const char *val = (const char *)sqlite3_column_text(stl, 0);
                const char *kind = (const char *)sqlite3_column_text(stl, 1);
                const char *ctx = (const char *)sqlite3_column_text(stl, 2);

                char sublabel[256] = {0};
                snprintf(sublabel, sizeof(sublabel), "%s%s%s",
                         kind ? kind : "Location",
                         (ctx && ctx[0]) ? " · " : "",
                         ctx ? ctx : "");

                if (!first) he_strbuf_append(json_out, ",");
                first = false;
                he_strbuf_append(json_out, "{\"type\":\"location\",\"hall_id\":0,");
                he_strbuf_append(json_out, "\"label\":"); he_strbuf_append_json_str(json_out, val);
                he_strbuf_append(json_out, ",\"sublabel\":"); he_strbuf_append_json_str(json_out, sublabel);
                he_strbuf_append(json_out, ",\"query\":"); he_strbuf_append_json_str(json_out, val);
                he_strbuf_append(json_out, "}");
                emitted++;
            }
            sqlite3_finalize(stl);
        }
    }

    he_strbuf_append(json_out, "]");
    return true;
}

static void append_distinct_column_array(sqlite3 *db, const char *col_name, HeStrBuf *sb) {
    char sql[256];
    snprintf(sql, sizeof(sql),
             "SELECT DISTINCT %s FROM Halls WHERE %s != '' ORDER BY LOWER(%s) ASC;",
             col_name, col_name, col_name);
    sqlite3_stmt *stmt = NULL;
    he_strbuf_append(sb, "[");
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) == SQLITE_OK) {
        bool first = true;
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            const char *val = (const char *)sqlite3_column_text(stmt, 0);
            if (!val || val[0] == '\0') continue;
            if (!first) he_strbuf_append(sb, ",");
            first = false;
            he_strbuf_append_json_str(sb, val);
        }
        sqlite3_finalize(stmt);
    }
    he_strbuf_append(sb, "]");
}

bool he_halls_filter_options_json(sqlite3 *db, HeStrBuf *json_out) {
    if (!db || !json_out) return false;
    he_strbuf_append(json_out, "{\"states\":");
    append_distinct_column_array(db, "state", json_out);
    he_strbuf_append(json_out, ",\"districts\":");
    append_distinct_column_array(db, "district", json_out);
    he_strbuf_append(json_out, ",\"cities\":");
    append_distinct_column_array(db, "city", json_out);
    he_strbuf_append(json_out, ",\"villages\":");
    append_distinct_column_array(db, "village_or_town", json_out);
    he_strbuf_append(json_out, "}");
    return true;
}

bool he_halls_get_by_id(sqlite3 *db, int hall_id, HeHall *hall_out) {
    if (!db || hall_id <= 0) return false;
    const char *sql =
        "SELECT " HALL_SELECT_COLS " FROM Halls h WHERE h.id = ? LIMIT 1;";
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
    if (clean.price_per_day <= 0 && clean.price_per_hour > 0) {
        clean.price_per_day = clean.price_per_hour * 8.0;
    }
    if (!validate_hall_input(&clean, err_msg, err_size)) return 400;

    const char *img = strlen(clean.image_url) > 0
        ? clean.image_url
        : "/src/assets/images/hall_grand_civic_1795424377085.jpg";

    char tmp_code[32];
    he_generate_code("TMP", tmp_code, sizeof(tmp_code));

    const char *sql =
        "INSERT INTO Halls (hall_code, name, location, full_address, village_or_town, city, district, state, pin_code, "
        "capacity, price_per_hour, price_per_day, latitude, longitude, description, facilities, image_url, "
        "contact_name, contact_phone, contact_email, status) "
        "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error creating hall.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, tmp_code, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, clean.name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, clean.location, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, clean.full_address, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, clean.village_or_town, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 6, clean.city, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 7, clean.district, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 8, clean.state, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 9, clean.pin_code, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 10, clean.capacity);
    sqlite3_bind_double(stmt, 11, clean.price_per_hour);
    sqlite3_bind_double(stmt, 12, clean.price_per_day);
    sqlite3_bind_double(stmt, 13, clean.latitude);
    sqlite3_bind_double(stmt, 14, clean.longitude);
    sqlite3_bind_text(stmt, 15, clean.description, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 16, clean.facilities, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 17, img, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 18, clean.contact_name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 19, clean.contact_phone, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 20, clean.contact_email, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 21, clean.status, -1, SQLITE_TRANSIENT);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "A hall with that name already exists.", err_size);
        return 409;
    }

    int new_id = (int)sqlite3_last_insert_rowid(db);

    char final_code[24];
    snprintf(final_code, sizeof(final_code), "HALL%03d", new_id);
    sqlite3_stmt *st_code = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE Halls SET hall_code = ? WHERE id = ?;", -1, &st_code, NULL) == SQLITE_OK) {
        sqlite3_bind_text(st_code, 1, final_code, -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(st_code, 2, new_id);
        sqlite3_step(st_code);
        sqlite3_finalize(st_code);
    }

    /* Ensure initial cover entry in HallPhotos */
    sqlite3_stmt *stp = NULL;
    if (sqlite3_prepare_v2(db,
        "INSERT INTO HallPhotos (hall_id, file_path, caption, is_cover, file_size, mime_type, sort_order) "
        "VALUES (?, ?, ?, 1, 0, 'image/jpeg', 0);", -1, &stp, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stp, 1, new_id);
        sqlite3_bind_text(stp, 2, img, -1, SQLITE_TRANSIENT);
        sqlite3_bind_text(stp, 3, "Main Cover Photo", -1, SQLITE_STATIC);
        sqlite3_step(stp);
        sqlite3_finalize(stp);
    }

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
    if (clean.price_per_day <= 0 && clean.price_per_hour > 0) {
        clean.price_per_day = existing.price_per_day > 0 ? existing.price_per_day : clean.price_per_hour * 8.0;
    }
    if (!validate_hall_input(&clean, err_msg, err_size)) return 400;

    const char *sql =
        "UPDATE Halls SET name = ?, location = ?, full_address = ?, village_or_town = ?, city = ?, "
        "district = ?, state = ?, pin_code = ?, capacity = ?, price_per_hour = ?, price_per_day = ?, "
        "latitude = ?, longitude = ?, description = ?, facilities = ?, image_url = ?, "
        "contact_name = ?, contact_phone = ?, contact_email = ?, status = ? WHERE id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating hall.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, clean.name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, clean.location, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, clean.full_address, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, clean.village_or_town, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, clean.city, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 6, clean.district, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 7, clean.state, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 8, clean.pin_code, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 9, clean.capacity);
    sqlite3_bind_double(stmt, 10, clean.price_per_hour);
    sqlite3_bind_double(stmt, 11, clean.price_per_day);
    sqlite3_bind_double(stmt, 12, clean.latitude);
    sqlite3_bind_double(stmt, 13, clean.longitude);
    sqlite3_bind_text(stmt, 14, clean.description, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 15, clean.facilities, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 16, clean.image_url, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 17, clean.contact_name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 18, clean.contact_phone, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 19, clean.contact_email, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 20, clean.status, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 21, hall_id);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Hall name conflicts with an existing hall.", err_size);
        return 409;
    }
    if (hall_out) he_halls_get_by_id(db, hall_id, hall_out);
    return 200;
}

int he_halls_update_location(sqlite3 *db, int hall_id, const HeHall *loc_in, HeHall *hall_out,
                             char *err_msg, size_t err_size) {
    HeHall existing;
    if (!he_halls_get_by_id(db, hall_id, &existing)) {
        he_strlcpy(err_msg, "Hall not found.", err_size);
        return 404;
    }

    HeHall clean = existing;
    if (strlen(loc_in->name) > 0) he_strlcpy(clean.name, loc_in->name, sizeof(clean.name));
    if (strlen(loc_in->location) > 0) he_strlcpy(clean.location, loc_in->location, sizeof(clean.location));
    he_strlcpy(clean.full_address, loc_in->full_address, sizeof(clean.full_address));
    he_strlcpy(clean.village_or_town, loc_in->village_or_town, sizeof(clean.village_or_town));
    he_strlcpy(clean.city, loc_in->city, sizeof(clean.city));
    he_strlcpy(clean.district, loc_in->district, sizeof(clean.district));
    he_strlcpy(clean.state, loc_in->state, sizeof(clean.state));
    he_strlcpy(clean.pin_code, loc_in->pin_code, sizeof(clean.pin_code));
    clean.latitude = loc_in->latitude;
    clean.longitude = loc_in->longitude;

    if (!validate_location_fields(&clean, err_msg, err_size)) return 400;

    const char *sql =
        "UPDATE Halls SET name = ?, location = ?, full_address = ?, village_or_town = ?, city = ?, "
        "district = ?, state = ?, pin_code = ?, latitude = ?, longitude = ? WHERE id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating hall location.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, clean.name, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, clean.location, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, clean.full_address, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 4, clean.village_or_town, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 5, clean.city, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 6, clean.district, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 7, clean.state, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 8, clean.pin_code, -1, SQLITE_TRANSIENT);
    sqlite3_bind_double(stmt, 9, clean.latitude);
    sqlite3_bind_double(stmt, 10, clean.longitude);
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

static void safe_unlink_uploaded_photo(const char *upload_dir, const char *file_path) {
    if (!upload_dir || !file_path) return;
    const char *prefix = "/uploads/";
    size_t plen = strlen(prefix);
    if (strncmp(file_path, prefix, plen) != 0) return;

    const char *rel = file_path + plen;
    if (strstr(rel, "..") != NULL || strchr(rel, '\\') != NULL) return;
    if (strncmp(rel, "halls/", 6) != 0) return;

    char disk_path[512];
    snprintf(disk_path, sizeof(disk_path), "%s/%s", upload_dir, rel);
    unlink(disk_path);
}

int he_halls_delete(sqlite3 *db, const char *upload_dir, int hall_id, char *err_msg, size_t err_size) {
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

    /* Collect uploaded file paths to remove cleanly after deletion */
    char paths[HE_MAX_HALL_PHOTOS][256];
    int n_paths = 0;
    sqlite3_stmt *stp = NULL;
    if (sqlite3_prepare_v2(db, "SELECT file_path FROM HallPhotos WHERE hall_id = ?;", -1, &stp, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stp, 1, hall_id);
        while (sqlite3_step(stp) == SQLITE_ROW && n_paths < HE_MAX_HALL_PHOTOS) {
            const char *fp = (const char *)sqlite3_column_text(stp, 0);
            if (fp) he_strlcpy(paths[n_paths++], fp, sizeof(paths[0]));
        }
        sqlite3_finalize(stp);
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

    for (int i = 0; i < n_paths; ++i) {
        safe_unlink_uploaded_photo(upload_dir, paths[i]);
    }
    return 200;
}

static bool has_allowed_extension(const char *filename) {
    if (!filename || strlen(filename) == 0) return true;
    const char *dot = strrchr(filename, '.');
    if (!dot) return true;
    return strcasecmp(dot, ".jpg") == 0 ||
           strcasecmp(dot, ".jpeg") == 0 ||
           strcasecmp(dot, ".png") == 0 ||
           strcasecmp(dot, ".webp") == 0;
}

bool he_photo_validate_image(const unsigned char *bytes, size_t len, const char *orig_filename,
                             char *ext_out, size_t ext_size, char *mime_out, size_t mime_size,
                             char *err_msg, size_t err_size) {
    if (!bytes || len < 12) {
        he_strlcpy(err_msg, "Uploaded file is empty or too small to be a valid image.", err_size);
        return false;
    }
    if (len > HE_MAX_PHOTO_BYTES) {
        he_strlcpy(err_msg, "Image exceeds maximum allowed file size of 5 MB.", err_size);
        return false;
    }
    if (!has_allowed_extension(orig_filename)) {
        he_strlcpy(err_msg, "Unsupported file extension. Allowed formats: JPG, JPEG, PNG, WEBP.", err_size);
        return false;
    }

    /* Magic-byte signature inspection (prevents spoofed Content-Type or extension) */
    if (bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) {
        he_strlcpy(ext_out, ".jpg", ext_size);
        he_strlcpy(mime_out, "image/jpeg", mime_size);
        return true;
    }
    if (bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47 &&
        bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) {
        he_strlcpy(ext_out, ".png", ext_size);
        he_strlcpy(mime_out, "image/png", mime_size);
        return true;
    }
    if (memcmp(bytes, "RIFF", 4) == 0 && memcmp(bytes + 8, "WEBP", 4) == 0) {
        he_strlcpy(ext_out, ".webp", ext_size);
        he_strlcpy(mime_out, "image/webp", mime_size);
        return true;
    }

    he_strlcpy(err_msg, "Invalid image content. Only valid JPG, JPEG, PNG, or WEBP image files are accepted.", err_size);
    return false;
}

static bool write_photo_file(const char *upload_dir, int hall_id, const char *ext,
                             const unsigned char *bytes, size_t len,
                             char *web_path_out, size_t web_path_size,
                             char *err_msg, size_t err_size) {
    char hall_dir[512];
    snprintf(hall_dir, sizeof(hall_dir), "%s/halls/%d", upload_dir, hall_id);
    if (!he_ensure_dir_recursive(hall_dir)) {
        he_strlcpy(err_msg, "Server failed to initialize upload directory.", err_size);
        return false;
    }

    char rand_hex[48] = {0};
    if (!he_generate_token(rand_hex, 16)) {
        he_strlcpy(err_msg, "Failed to generate secure image filename.", err_size);
        return false;
    }

    char filename[64];
    snprintf(filename, sizeof(filename), "photo_%s%s", rand_hex, ext);

    char disk_path[600];
    snprintf(disk_path, sizeof(disk_path), "%s/%s", hall_dir, filename);

    FILE *fp = fopen(disk_path, "wb");
    if (!fp) {
        he_strlcpy(err_msg, "Failed to store uploaded photo on disk.", err_size);
        return false;
    }
    size_t written = fwrite(bytes, 1, len, fp);
    int close_rc = fclose(fp);
    if (written != len || close_rc != 0) {
        unlink(disk_path);
        he_strlcpy(err_msg, "Failed while writing image bytes to storage.", err_size);
        return false;
    }

    snprintf(web_path_out, web_path_size, "/uploads/halls/%d/%s", hall_id, filename);
    return true;
}

bool he_hall_photos_list_json(sqlite3 *db, int hall_id, HeStrBuf *json_out) {
    const char *sql =
        "SELECT id, hall_id, file_path, caption, is_cover, file_size, mime_type, sort_order, created_at "
        "FROM HallPhotos WHERE hall_id = ? "
        "ORDER BY is_cover DESC, sort_order ASC, id ASC;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, hall_id);

    he_strbuf_append(json_out, "[");
    bool first = true;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        HeHallPhoto p;
        populate_photo_from_stmt(stmt, &p);
        if (!first) he_strbuf_append(json_out, ",");
        first = false;
        he_hall_photo_to_json(&p, json_out);
    }
    he_strbuf_append(json_out, "]");
    sqlite3_finalize(stmt);
    return true;
}

static bool get_photo_by_id(sqlite3 *db, int hall_id, int photo_id, HeHallPhoto *out) {
    const char *sql =
        "SELECT id, hall_id, file_path, caption, is_cover, file_size, mime_type, sort_order, created_at "
        "FROM HallPhotos WHERE id = ? AND hall_id = ? LIMIT 1;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    sqlite3_bind_int(stmt, 1, photo_id);
    sqlite3_bind_int(stmt, 2, hall_id);
    bool found = false;
    if (sqlite3_step(stmt) == SQLITE_ROW) {
        if (out) populate_photo_from_stmt(stmt, out);
        found = true;
    }
    sqlite3_finalize(stmt);
    return found;
}

static void sync_hall_cover_image(sqlite3 *db, int hall_id, const char *image_url) {
    sqlite3_stmt *st = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE Halls SET image_url = ? WHERE id = ?;", -1, &st, NULL) == SQLITE_OK) {
        sqlite3_bind_text(st, 1, image_url, -1, SQLITE_TRANSIENT);
        sqlite3_bind_int(st, 2, hall_id);
        sqlite3_step(st);
        sqlite3_finalize(st);
    }
}

int he_hall_photos_add(sqlite3 *db, const char *upload_dir, int hall_id,
                       const unsigned char *bytes, size_t len, const char *orig_filename,
                       const char *caption, int set_cover, HeHallPhoto *photo_out,
                       char *err_msg, size_t err_size) {
    HeHall hall;
    if (!he_halls_get_by_id(db, hall_id, &hall)) {
        he_strlcpy(err_msg, "Hall not found.", err_size);
        return 404;
    }

    int existing_count = 0;
    sqlite3_stmt *stc = NULL;
    if (sqlite3_prepare_v2(db, "SELECT COUNT(*) FROM HallPhotos WHERE hall_id = ?;", -1, &stc, NULL) == SQLITE_OK) {
        sqlite3_bind_int(stc, 1, hall_id);
        if (sqlite3_step(stc) == SQLITE_ROW) existing_count = sqlite3_column_int(stc, 0);
        sqlite3_finalize(stc);
    }
    if (existing_count >= HE_MAX_HALL_PHOTOS) {
        snprintf(err_msg, err_size, "Maximum of %d photos per hall reached. Delete or replace an existing photo first.", HE_MAX_HALL_PHOTOS);
        return 400;
    }

    char ext[16] = {0}, mime[32] = {0};
    if (!he_photo_validate_image(bytes, len, orig_filename, ext, sizeof(ext), mime, sizeof(mime), err_msg, err_size)) {
        return 400;
    }

    char web_path[256] = {0};
    if (!write_photo_file(upload_dir ? upload_dir : "data/uploads", hall_id, ext, bytes, len,
                          web_path, sizeof(web_path), err_msg, err_size)) {
        return 500;
    }

    int make_cover = (existing_count == 0 || set_cover != 0) ? 1 : 0;
    if (make_cover) {
        sqlite3_stmt *st_clear = NULL;
        if (sqlite3_prepare_v2(db, "UPDATE HallPhotos SET is_cover = 0 WHERE hall_id = ?;", -1, &st_clear, NULL) == SQLITE_OK) {
            sqlite3_bind_int(st_clear, 1, hall_id);
            sqlite3_step(st_clear);
            sqlite3_finalize(st_clear);
        }
    }

    char clean_caption[256] = {0};
    if (caption && strlen(caption) > 0) {
        he_strlcpy(clean_caption, caption, sizeof(clean_caption));
        he_trim(clean_caption);
    }

    const char *sql =
        "INSERT INTO HallPhotos (hall_id, file_path, caption, is_cover, file_size, mime_type, sort_order) "
        "VALUES (?, ?, ?, ?, ?, ?, ?);";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        safe_unlink_uploaded_photo(upload_dir ? upload_dir : "data/uploads", web_path);
        he_strlcpy(err_msg, "Database error saving photo metadata.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, hall_id);
    sqlite3_bind_text(stmt, 2, web_path, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 3, clean_caption, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 4, make_cover);
    sqlite3_bind_int(stmt, 5, (int)len);
    sqlite3_bind_text(stmt, 6, mime, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 7, existing_count);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        safe_unlink_uploaded_photo(upload_dir ? upload_dir : "data/uploads", web_path);
        he_strlcpy(err_msg, "Failed to record hall photo in database.", err_size);
        return 500;
    }

    int photo_id = (int)sqlite3_last_insert_rowid(db);
    if (make_cover) {
        sync_hall_cover_image(db, hall_id, web_path);
    }
    if (photo_out) {
        get_photo_by_id(db, hall_id, photo_id, photo_out);
    }
    return 201;
}

int he_hall_photos_replace(sqlite3 *db, const char *upload_dir, int hall_id, int photo_id,
                           const unsigned char *bytes, size_t len, const char *orig_filename,
                           const char *caption, HeHallPhoto *photo_out,
                           char *err_msg, size_t err_size) {
    HeHallPhoto existing;
    if (!get_photo_by_id(db, hall_id, photo_id, &existing)) {
        he_strlcpy(err_msg, "Hall photo not found.", err_size);
        return 404;
    }

    char ext[16] = {0}, mime[32] = {0};
    if (!he_photo_validate_image(bytes, len, orig_filename, ext, sizeof(ext), mime, sizeof(mime), err_msg, err_size)) {
        return 400;
    }

    const char *dir = upload_dir ? upload_dir : "data/uploads";
    char web_path[256] = {0};
    if (!write_photo_file(dir, hall_id, ext, bytes, len, web_path, sizeof(web_path), err_msg, err_size)) {
        return 500;
    }

    char final_caption[256];
    if (caption && strlen(caption) > 0) {
        he_strlcpy(final_caption, caption, sizeof(final_caption));
        he_trim(final_caption);
    } else {
        he_strlcpy(final_caption, existing.caption, sizeof(final_caption));
    }

    const char *sql =
        "UPDATE HallPhotos SET file_path = ?, caption = ?, file_size = ?, mime_type = ? "
        "WHERE id = ? AND hall_id = ?;";
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) {
        safe_unlink_uploaded_photo(dir, web_path);
        he_strlcpy(err_msg, "Database error replacing photo.", err_size);
        return 500;
    }
    sqlite3_bind_text(stmt, 1, web_path, -1, SQLITE_TRANSIENT);
    sqlite3_bind_text(stmt, 2, final_caption, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 3, (int)len);
    sqlite3_bind_text(stmt, 4, mime, -1, SQLITE_TRANSIENT);
    sqlite3_bind_int(stmt, 5, photo_id);
    sqlite3_bind_int(stmt, 6, hall_id);

    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        safe_unlink_uploaded_photo(dir, web_path);
        he_strlcpy(err_msg, "Failed to update hall photo record.", err_size);
        return 500;
    }

    safe_unlink_uploaded_photo(dir, existing.file_path);
    if (existing.is_cover) {
        sync_hall_cover_image(db, hall_id, web_path);
    }
    if (photo_out) {
        get_photo_by_id(db, hall_id, photo_id, photo_out);
    }
    return 200;
}

int he_hall_photos_set_cover(sqlite3 *db, int hall_id, int photo_id, HeHallPhoto *photo_out,
                             char *err_msg, size_t err_size) {
    HeHallPhoto existing;
    if (!get_photo_by_id(db, hall_id, photo_id, &existing)) {
        he_strlcpy(err_msg, "Hall photo not found.", err_size);
        return 404;
    }

    sqlite3_stmt *st1 = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE HallPhotos SET is_cover = 0 WHERE hall_id = ?;", -1, &st1, NULL) == SQLITE_OK) {
        sqlite3_bind_int(st1, 1, hall_id);
        sqlite3_step(st1);
        sqlite3_finalize(st1);
    }

    sqlite3_stmt *st2 = NULL;
    if (sqlite3_prepare_v2(db, "UPDATE HallPhotos SET is_cover = 1 WHERE id = ? AND hall_id = ?;", -1, &st2, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error updating cover photo.", err_size);
        return 500;
    }
    sqlite3_bind_int(st2, 1, photo_id);
    sqlite3_bind_int(st2, 2, hall_id);
    sqlite3_step(st2);
    sqlite3_finalize(st2);

    sync_hall_cover_image(db, hall_id, existing.file_path);
    if (photo_out) {
        get_photo_by_id(db, hall_id, photo_id, photo_out);
    }
    return 200;
}

int he_hall_photos_delete(sqlite3 *db, const char *upload_dir, int hall_id, int photo_id,
                          char *err_msg, size_t err_size) {
    HeHallPhoto existing;
    if (!get_photo_by_id(db, hall_id, photo_id, &existing)) {
        he_strlcpy(err_msg, "Hall photo not found.", err_size);
        return 404;
    }

    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, "DELETE FROM HallPhotos WHERE id = ? AND hall_id = ?;", -1, &stmt, NULL) != SQLITE_OK) {
        he_strlcpy(err_msg, "Database error deleting photo.", err_size);
        return 500;
    }
    sqlite3_bind_int(stmt, 1, photo_id);
    sqlite3_bind_int(stmt, 2, hall_id);
    int rc = sqlite3_step(stmt);
    sqlite3_finalize(stmt);
    if (rc != SQLITE_DONE) {
        he_strlcpy(err_msg, "Unable to delete hall photo.", err_size);
        return 500;
    }

    safe_unlink_uploaded_photo(upload_dir ? upload_dir : "data/uploads", existing.file_path);

    /* Promote next available photo as cover if needed */
    if (existing.is_cover) {
        sqlite3_stmt *st_next = NULL;
        int next_id = 0;
        char next_path[256] = {0};
        if (sqlite3_prepare_v2(db,
            "SELECT id, file_path FROM HallPhotos WHERE hall_id = ? ORDER BY sort_order ASC, id ASC LIMIT 1;",
            -1, &st_next, NULL) == SQLITE_OK) {
            sqlite3_bind_int(st_next, 1, hall_id);
            if (sqlite3_step(st_next) == SQLITE_ROW) {
                next_id = sqlite3_column_int(st_next, 0);
                he_strlcpy(next_path, (const char *)sqlite3_column_text(st_next, 1), sizeof(next_path));
            }
            sqlite3_finalize(st_next);
        }
        if (next_id > 0) {
            sqlite3_stmt *st_prom = NULL;
            if (sqlite3_prepare_v2(db, "UPDATE HallPhotos SET is_cover = 1 WHERE id = ?;", -1, &st_prom, NULL) == SQLITE_OK) {
                sqlite3_bind_int(st_prom, 1, next_id);
                sqlite3_step(st_prom);
                sqlite3_finalize(st_prom);
            }
            sync_hall_cover_image(db, hall_id, next_path);
        } else {
            sync_hall_cover_image(db, hall_id, "/src/assets/images/hall_grand_civic_1795424377085.jpg");
        }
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
    he_strbuf_append(json_out, ",\"photos\":");
    if (!he_hall_photos_list_json(db, hall_id, json_out)) {
        he_strbuf_append(json_out, "[]");
    }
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
