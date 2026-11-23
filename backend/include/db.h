#ifndef HALLEASE_DB_H
#define HALLEASE_DB_H

#include "sqlite3.h"
#include <stdbool.h>

/* Initialize and open SQLite database, create schema tables, and seed initial data */
bool he_db_init(sqlite3 **db_out, const char *db_path);

/* Close SQLite database cleanly */
void he_db_close(sqlite3 *db);

/* Seed initial halls, sample community data, and optional env-configured admin */
bool he_db_seed(sqlite3 *db);

#endif /* HALLEASE_DB_H */
