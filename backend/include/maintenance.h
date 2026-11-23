#ifndef HALLEASE_MAINTENANCE_H
#define HALLEASE_MAINTENANCE_H

#include "common.h"
#include "sqlite3.h"
#include <stdbool.h>

/* List maintenance records with optional hall_id and status filters */
bool he_maintenance_list_json(sqlite3 *db, int hall_id_filter, const char *status_filter,
                                HeStrBuf *json_out);

/* Schedule a new maintenance window (prevents conflict with Approved bookings) */
int he_maintenance_create(sqlite3 *db, int hall_id, const char *title, const char *description,
                          const char *start_date, const char *end_date, int created_by,
                          HeMaintenance *maint_out, char *err_msg, size_t err_size);

/* Update maintenance status (Scheduled, In Progress, Completed, Cancelled) */
int he_maintenance_update_status(sqlite3 *db, int maint_id, const char *new_status,
                                 HeMaintenance *maint_out, char *err_msg, size_t err_size);

/* Delete a maintenance record */
int he_maintenance_delete(sqlite3 *db, int maint_id, char *err_msg, size_t err_size);

/* Serialize maintenance record to JSON */
void he_maintenance_to_json(const HeMaintenance *m, HeStrBuf *sb);

#endif /* HALLEASE_MAINTENANCE_H */
