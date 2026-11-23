#ifndef HALLEASE_HALLS_H
#define HALLEASE_HALLS_H

#include "common.h"
#include "sqlite3.h"
#include <stdbool.h>

/* List halls with optional search, location, min_capacity, max_price, status filters */
bool he_halls_list_json(sqlite3 *db, const char *search, const char *location,
                        int min_capacity, double max_price, const char *status,
                        HeStrBuf *json_out);

/* Get single hall by ID */
bool he_halls_get_by_id(sqlite3 *db, int hall_id, HeHall *hall_out);

/* Create a new community hall (Admin) */
int he_halls_create(sqlite3 *db, const HeHall *hall_in, HeHall *hall_out,
                    char *err_msg, size_t err_size);

/* Update existing community hall details (Admin) */
int he_halls_update(sqlite3 *db, int hall_id, const HeHall *hall_in, HeHall *hall_out,
                    char *err_msg, size_t err_size);

/* Delete a hall record if no active bookings exist (Admin) */
int he_halls_delete(sqlite3 *db, int hall_id, char *err_msg, size_t err_size);

/* Get monthly calendar availability (bookings + maintenance windows for YYYY-MM) */
int he_halls_get_calendar_json(sqlite3 *db, int hall_id, const char *month_yyyy_mm,
                               HeStrBuf *json_out, char *err_msg, size_t err_size);

/* Serialize hall to JSON */
void he_hall_to_json(const HeHall *h, HeStrBuf *sb);

#endif /* HALLEASE_HALLS_H */
