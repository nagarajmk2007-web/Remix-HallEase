#ifndef HALLEASE_ADMIN_H
#define HALLEASE_ADMIN_H

#include "common.h"
#include "sqlite3.h"
#include <stdbool.h>

/* Compute real-time aggregate metrics for the Admin Dashboard */
bool he_admin_get_stats(sqlite3 *db, HeDashboardStats *stats_out);

/* Serialize dashboard metrics & admin profile to JSON */
bool he_admin_dashboard_json(sqlite3 *db, int admin_user_id, HeStrBuf *json_out);

#endif /* HALLEASE_ADMIN_H */
