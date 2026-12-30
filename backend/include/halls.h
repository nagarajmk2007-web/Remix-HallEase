#ifndef HALLEASE_HALLS_H
#define HALLEASE_HALLS_H

#include "common.h"
#include "sqlite3.h"
#include <stdbool.h>
#include <stddef.h>

typedef struct {
    char query[160];
    char state[128];
    char district[128];
    char city[128];
    char village[128];
    char pin_code[16];
    double min_price;
    double max_price;
    double min_rating;
    char price_basis[16];       /* "day" (default) or "hour" */
    int min_capacity;
    int max_capacity;
    char capacity_category[16]; /* "", "small", "medium", "large" */
    char facilities[256];
    char event_date[16];        /* YYYY-MM-DD */
    char start_time[16];        /* optional HH:MM */
    char end_time[16];          /* optional HH:MM */
    bool available_only;
    char sort[32];
    int page;
    int limit;
} HeHallSearchParams;

/* List halls with optional search, location, min_capacity, max_price, status filters */
bool he_halls_list_json(sqlite3 *db, const char *search, const char *location,
                        int min_capacity, double max_price, const char *status,
                        HeStrBuf *json_out);

/* Smart search & multi-filter with pagination, sorting & availability checks */
int he_halls_search_json(sqlite3 *db, const HeHallSearchParams *params,
                         HeStrBuf *json_out, char *err_msg, size_t err_size);

/* Real-time search suggestions for hall names & locations */
bool he_halls_suggestions_json(sqlite3 *db, const char *query, int limit, HeStrBuf *json_out);

/* Distinct location filter values from Halls table */
bool he_halls_filter_options_json(sqlite3 *db, HeStrBuf *json_out);

/* Get single hall by ID */
bool he_halls_get_by_id(sqlite3 *db, int hall_id, HeHall *hall_out);

/* Create a new community hall (Admin) */
int he_halls_create(sqlite3 *db, const HeHall *hall_in, HeHall *hall_out,
                    char *err_msg, size_t err_size);

/* Update existing community hall details (Admin) */
int he_halls_update(sqlite3 *db, int hall_id, const HeHall *hall_in, HeHall *hall_out,
                    char *err_msg, size_t err_size);

/* Update structured location details & coordinates (Admin) */
int he_halls_update_location(sqlite3 *db, int hall_id, const HeHall *loc_in, HeHall *hall_out,
                             char *err_msg, size_t err_size);

/* Delete a hall record if no active bookings exist (Admin) */
int he_halls_delete(sqlite3 *db, const char *upload_dir, int hall_id, char *err_msg, size_t err_size);

/* Get monthly calendar availability (bookings + maintenance windows for YYYY-MM) */
int he_halls_get_calendar_json(sqlite3 *db, int hall_id, const char *month_yyyy_mm,
                               HeStrBuf *json_out, char *err_msg, size_t err_size);

/* Serialize hall to JSON */
void he_hall_to_json(const HeHall *h, HeStrBuf *sb);

/* Serialize photo to JSON */
void he_hall_photo_to_json(const HeHallPhoto *p, HeStrBuf *sb);

/* Ensure directory exists recursively (best-effort POSIX helper) */
bool he_ensure_dir_recursive(const char *path);

/* Validate image magic bytes (JPG/PNG/WEBP) & size limit */
bool he_photo_validate_image(const unsigned char *bytes, size_t len, const char *orig_filename,
                             char *ext_out, size_t ext_size, char *mime_out, size_t mime_size,
                             char *err_msg, size_t err_size);

/* List all photos for a hall as JSON array */
bool he_hall_photos_list_json(sqlite3 *db, int hall_id, HeStrBuf *json_out);

/* Add uploaded photo bytes cleanly to disk and HallPhotos table */
int he_hall_photos_add(sqlite3 *db, const char *upload_dir, int hall_id,
                       const unsigned char *bytes, size_t len, const char *orig_filename,
                       const char *caption, int set_cover, HeHallPhoto *photo_out,
                       char *err_msg, size_t err_size);

/* Replace existing uploaded photo with new image bytes */
int he_hall_photos_replace(sqlite3 *db, const char *upload_dir, int hall_id, int photo_id,
                           const unsigned char *bytes, size_t len, const char *orig_filename,
                           const char *caption, HeHallPhoto *photo_out,
                           char *err_msg, size_t err_size);

/* Mark a photo as the main cover image and sync Halls.image_url */
int he_hall_photos_set_cover(sqlite3 *db, int hall_id, int photo_id, HeHallPhoto *photo_out,
                             char *err_msg, size_t err_size);

/* Delete a photo record and clean up file on disk */
int he_hall_photos_delete(sqlite3 *db, const char *upload_dir, int hall_id, int photo_id,
                          char *err_msg, size_t err_size);

#endif /* HALLEASE_HALLS_H */
