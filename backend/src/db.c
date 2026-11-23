#include "db.h"
#include "common.h"
#include "security.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static bool exec_sql(sqlite3 *db, const char *sql) {
    char *err_msg = NULL;
    int rc = sqlite3_exec(db, sql, NULL, NULL, &err_msg);
    if (rc != SQLITE_OK) {
        fprintf(stderr, "[DB] SQL error: %s\n", err_msg ? err_msg : "unknown");
        sqlite3_free(err_msg);
        return false;
    }
    return true;
}

static bool column_exists(sqlite3 *db, const char *table_name, const char *col_name) {
    char sql[128];
    snprintf(sql, sizeof(sql), "PRAGMA table_info(%s);", table_name);
    sqlite3_stmt *stmt = NULL;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) != SQLITE_OK) return false;
    bool found = false;
    while (sqlite3_step(stmt) == SQLITE_ROW) {
        const char *name = (const char *)sqlite3_column_text(stmt, 1);
        if (name && strcmp(name, col_name) == 0) {
            found = true;
            break;
        }
    }
    sqlite3_finalize(stmt);
    return found;
}

bool he_db_init(sqlite3 **db_out, const char *db_path) {
    if (!db_out || !db_path) return false;

    sqlite3 *db = NULL;
    int rc = sqlite3_open(db_path, &db);
    if (rc != SQLITE_OK) {
        fprintf(stderr, "[DB] Failed to open database %s: %s\n",
                db_path, db ? sqlite3_errmsg(db) : "out of memory");
        if (db) sqlite3_close(db);
        return false;
    }

    sqlite3_busy_timeout(db, 5000);
    exec_sql(db, "PRAGMA foreign_keys = ON;");
    exec_sql(db, "PRAGMA journal_mode = WAL;");

    /* 1. Users Table */
    const char *sql_users =
        "CREATE TABLE IF NOT EXISTS Users ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  full_name TEXT NOT NULL,"
        "  email TEXT NOT NULL UNIQUE,"
        "  phone TEXT NOT NULL DEFAULT '',"
        "  organization TEXT NOT NULL DEFAULT '',"
        "  password_hash TEXT NOT NULL,"
        "  role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user', 'admin')),"
        "  is_active INTEGER NOT NULL DEFAULT 1,"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now'))"
        ");";

    /* 2. Halls Table */
    const char *sql_halls =
        "CREATE TABLE IF NOT EXISTS Halls ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  name TEXT NOT NULL UNIQUE,"
        "  location TEXT NOT NULL,"
        "  capacity INTEGER NOT NULL CHECK(capacity > 0),"
        "  price_per_hour REAL NOT NULL CHECK(price_per_hour >= 0),"
        "  latitude REAL NOT NULL DEFAULT 0,"
        "  longitude REAL NOT NULL DEFAULT 0,"
        "  description TEXT NOT NULL DEFAULT '',"
        "  facilities TEXT NOT NULL DEFAULT '',"
        "  image_url TEXT NOT NULL DEFAULT '',"
        "  status TEXT NOT NULL DEFAULT 'Available' CHECK(status IN ('Available', 'Maintenance', 'Inactive')),"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now'))"
        ");";

    /* 3. Bookings Table */
    const char *sql_bookings =
        "CREATE TABLE IF NOT EXISTS Bookings ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  booking_code TEXT NOT NULL UNIQUE,"
        "  hall_id INTEGER NOT NULL,"
        "  user_id INTEGER NOT NULL,"
        "  event_title TEXT NOT NULL,"
        "  event_type TEXT NOT NULL DEFAULT 'Community Gathering',"
        "  attendees INTEGER NOT NULL CHECK(attendees > 0),"
        "  booking_date TEXT NOT NULL,"
        "  start_time TEXT NOT NULL,"
        "  end_time TEXT NOT NULL,"
        "  total_price REAL NOT NULL DEFAULT 0,"
        "  notes TEXT NOT NULL DEFAULT '',"
        "  status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),"
        "  admin_remarks TEXT NOT NULL DEFAULT '',"
        "  confirmation_code TEXT NOT NULL DEFAULT '',"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  updated_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  FOREIGN KEY(hall_id) REFERENCES Halls(id) ON DELETE RESTRICT,"
        "  FOREIGN KEY(user_id) REFERENCES Users(id) ON DELETE CASCADE"
        ");";

    /* 4. Maintenance Table */
    const char *sql_maintenance =
        "CREATE TABLE IF NOT EXISTS Maintenance ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  hall_id INTEGER NOT NULL,"
        "  title TEXT NOT NULL,"
        "  description TEXT NOT NULL DEFAULT '',"
        "  start_date TEXT NOT NULL,"
        "  end_date TEXT NOT NULL,"
        "  status TEXT NOT NULL DEFAULT 'Scheduled' CHECK(status IN ('Scheduled', 'In Progress', 'Completed', 'Cancelled')),"
        "  created_by INTEGER,"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  FOREIGN KEY(hall_id) REFERENCES Halls(id) ON DELETE CASCADE,"
        "  FOREIGN KEY(created_by) REFERENCES Users(id) ON DELETE SET NULL"
        ");";

    /* 5. Admin Table */
    const char *sql_admin =
        "CREATE TABLE IF NOT EXISTS Admin ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  user_id INTEGER NOT NULL UNIQUE,"
        "  department TEXT NOT NULL DEFAULT 'Civic Facilities & Operations',"
        "  designation TEXT NOT NULL DEFAULT 'Facility Administrator',"
        "  permissions_level TEXT NOT NULL DEFAULT 'full',"
        "  last_login_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  FOREIGN KEY(user_id) REFERENCES Users(id) ON DELETE CASCADE"
        ");";

    /* Sessions Table for Bearer Authentication */
    const char *sql_sessions =
        "CREATE TABLE IF NOT EXISTS Sessions ("
        "  token TEXT PRIMARY KEY,"
        "  user_id INTEGER NOT NULL,"
        "  role TEXT NOT NULL,"
        "  expires_at TEXT NOT NULL,"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  FOREIGN KEY(user_id) REFERENCES Users(id) ON DELETE CASCADE"
        ");";

    const char *sql_indexes =
        "CREATE INDEX IF NOT EXISTS idx_bookings_hall_date ON Bookings(hall_id, booking_date);"
        "CREATE INDEX IF NOT EXISTS idx_bookings_user ON Bookings(user_id);"
        "CREATE INDEX IF NOT EXISTS idx_maintenance_hall_dates ON Maintenance(hall_id, start_date, end_date);"
        "CREATE INDEX IF NOT EXISTS idx_sessions_user ON Sessions(user_id);";

    if (!exec_sql(db, sql_users) ||
        !exec_sql(db, sql_halls) ||
        !exec_sql(db, sql_bookings) ||
        !exec_sql(db, sql_maintenance) ||
        !exec_sql(db, sql_admin) ||
        !exec_sql(db, sql_sessions) ||
        !exec_sql(db, sql_indexes)) {
        sqlite3_close(db);
        return false;
    }

    /* Migrate pre-existing Halls table if latitude/longitude columns are absent */
    if (!column_exists(db, "Halls", "latitude")) {
        if (!exec_sql(db, "ALTER TABLE Halls ADD COLUMN latitude REAL NOT NULL DEFAULT 0;")) {
            sqlite3_close(db);
            return false;
        }
    }
    if (!column_exists(db, "Halls", "longitude")) {
        if (!exec_sql(db, "ALTER TABLE Halls ADD COLUMN longitude REAL NOT NULL DEFAULT 0;")) {
            sqlite3_close(db);
            return false;
        }
    }

    *db_out = db;
    return he_db_seed(db);
}

void he_db_close(sqlite3 *db) {
    if (db) {
        sqlite3_close(db);
    }
}

static int query_count(sqlite3 *db, const char *sql) {
    sqlite3_stmt *stmt = NULL;
    int count = 0;
    if (sqlite3_prepare_v2(db, sql, -1, &stmt, NULL) == SQLITE_OK) {
        if (sqlite3_step(stmt) == SQLITE_ROW) {
            count = sqlite3_column_int(stmt, 0);
        }
        sqlite3_finalize(stmt);
    }
    return count;
}

bool he_db_seed(sqlite3 *db) {
    if (!db) return false;

    /* Provision env-configured admin if provided and not yet present */
    const char *env_admin_email = getenv("HALLEASE_ADMIN_EMAIL");
    const char *env_admin_pass = getenv("HALLEASE_ADMIN_PASSWORD");
    if (env_admin_email && env_admin_pass &&
        he_validate_email(env_admin_email) && strlen(env_admin_pass) >= 8) {
        int admin_count = query_count(db, "SELECT COUNT(*) FROM Admin;");
        if (admin_count == 0) {
            char hash[HE_MAX_HASH];
            if (he_hash_password(env_admin_pass, hash, sizeof(hash))) {
                sqlite3_stmt *st = NULL;
                const char *ins_u =
                    "INSERT OR IGNORE INTO Users (full_name, email, phone, organization, password_hash, role) "
                    "VALUES ('Civic Facilities Admin', ?, '+1-555-0100', 'Municipal Operations', ?, 'admin');";
                if (sqlite3_prepare_v2(db, ins_u, -1, &st, NULL) == SQLITE_OK) {
                    sqlite3_bind_text(st, 1, env_admin_email, -1, SQLITE_TRANSIENT);
                    sqlite3_bind_text(st, 2, hash, -1, SQLITE_TRANSIENT);
                    if (sqlite3_step(st) == SQLITE_DONE) {
                        sqlite3_int64 uid = sqlite3_last_insert_rowid(db);
                        if (uid > 0) {
                            sqlite3_stmt *st_a = NULL;
                            if (sqlite3_prepare_v2(db,
                                "INSERT OR IGNORE INTO Admin (user_id, department, designation) VALUES (?, 'Civic Facilities & Operations', 'Chief Hall Administrator');",
                                -1, &st_a, NULL) == SQLITE_OK) {
                                sqlite3_bind_int64(st_a, 1, uid);
                                sqlite3_step(st_a);
                                sqlite3_finalize(st_a);
                            }
                        }
                    }
                    sqlite3_finalize(st);
                }
            }
        }
    }

    /* Sample halls with district coordinates */
    const struct {
        const char *name;
        const char *location;
        int capacity;
        double price;
        double latitude;
        double longitude;
        const char *desc;
        const char *facilities;
        const char *img;
    } halls[] = {
        {
            "Grand Civic Auditorium",
            "Downtown Civic Plaza",
            450,
            185.0,
            45.515200,
            -122.678400,
            "Flagship oak-paneled civic hall with high clerestory daylight windows, full stage rigging, and modular banquet or theater seating for town halls, concerts, and galas.",
            "Stage Lighting, Concert Audio, 4K Dual Projection, Green Room, Catering Pantry, Wheelchair Access, High-Speed Wi-Fi",
            "/src/assets/images/hall_grand_civic_1795424377085.jpg"
        },
        {
            "Cedar Courtyard Pavilion",
            "Westside Botanical District",
            140,
            110.0,
            45.519100,
            -122.705600,
            "Sunlit cedar and steel-framed glass pavilion opening directly onto landscaped courtyard gardens. Ideal for neighborhood receptions, workshops, and daytime ceremonies.",
            "Courtyard Access, Acoustic Ceiling, Wireless Microphones, Prep Kitchen, Natural Daylight, EV Parking",
            "/src/assets/images/hall_garden_pavilion_1795424381429.jpg"
        },
        {
            "Heritage Limestone Rotunda",
            "Old Town Square",
            220,
            150.0,
            45.523600,
            -122.671200,
            "Restored 1928 civic assembly hall featuring vaulted limestone arches, herringbone oak floors, and warm brass chandeliers for formal assemblies and cultural showcases.",
            "Grand Piano, Brass Lighting Dimmer, Mezzanine Gallery, Coat Check, Catering Staging, Accessible Elevator",
            "/src/assets/images/hall_heritage_rotunda_1795424380352.jpg"
        },
        {
            "Commons Lecture & Workshop Hall",
            "Northgate Innovation Hub",
            110,
            75.0,
            45.534500,
            -122.662000,
            "Flexible architectural studio hall equipped with slatted ash acoustic baffles, mobile collaboration tables, and an integrated 180-inch presentation screen.",
            "180-in Laser Projector, Modular Tables, Whiteboard Walls, Livestream Rig, Fiber Gigabit Wi-Fi, Coffee Bar",
            "/src/assets/images/hall_studio_commons_1795424381368.jpg"
        },
        {
            "Lakeside Terrace Banquet Hall",
            "Eastshore Waterfront Park",
            280,
            165.0,
            45.516800,
            -122.666500,
            "Panoramic waterfront reception venue with retractable glass walls opening to a stone promenade overlooking the lake, paired with full commercial banquet support.",
            "Waterfront Terrace, Commercial Kitchen, Banquet Linen Package, Ambient LED Uplighting, Bridal Suite, Valet Bay",
            "/src/assets/images/hall_lakeside_banquet_1795424381231.jpg"
        }
    };

    /* Seed sample halls only if Halls table is empty */
    if (query_count(db, "SELECT COUNT(*) FROM Halls;") == 0) {
        const char *ins_h =
            "INSERT INTO Halls (name, location, capacity, price_per_hour, latitude, longitude, description, facilities, image_url, status) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available');";
        for (size_t i = 0; i < sizeof(halls) / sizeof(halls[0]); ++i) {
            sqlite3_stmt *st = NULL;
            if (sqlite3_prepare_v2(db, ins_h, -1, &st, NULL) == SQLITE_OK) {
                sqlite3_bind_text(st, 1, halls[i].name, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 2, halls[i].location, -1, SQLITE_STATIC);
                sqlite3_bind_int(st, 3, halls[i].capacity);
                sqlite3_bind_double(st, 4, halls[i].price);
                sqlite3_bind_double(st, 5, halls[i].latitude);
                sqlite3_bind_double(st, 6, halls[i].longitude);
                sqlite3_bind_text(st, 7, halls[i].desc, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 8, halls[i].facilities, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 9, halls[i].img, -1, SQLITE_STATIC);
                sqlite3_step(st);
                sqlite3_finalize(st);
            }
        }
    } else {
        /* Backfill coordinates on pre-existing seeded halls created before migration */
        const char *upd_coords =
            "UPDATE Halls SET latitude = ?, longitude = ? "
            "WHERE name = ? AND latitude = 0 AND longitude = 0;";
        for (size_t i = 0; i < sizeof(halls) / sizeof(halls[0]); ++i) {
            sqlite3_stmt *st = NULL;
            if (sqlite3_prepare_v2(db, upd_coords, -1, &st, NULL) == SQLITE_OK) {
                sqlite3_bind_double(st, 1, halls[i].latitude);
                sqlite3_bind_double(st, 2, halls[i].longitude);
                sqlite3_bind_text(st, 3, halls[i].name, -1, SQLITE_STATIC);
                sqlite3_step(st);
                sqlite3_finalize(st);
            }
        }
    }

    /* Seed sample community members & realistic bookings/maintenance if Bookings is empty */
    if (query_count(db, "SELECT COUNT(*) FROM Users WHERE role = 'user';") == 0) {
        char hash1[HE_MAX_HASH], hash2[HE_MAX_HASH];
        /* Note: sample directory accounts with unique random non-static hashes for ledger display; users register their own credentials via UI */
        char rnd1[33], rnd2[33];
        if (he_generate_token(rnd1, 16) && he_generate_token(rnd2, 16) &&
            he_hash_password(rnd1, hash1, sizeof(hash1)) &&
            he_hash_password(rnd2, hash2, sizeof(hash2))) {
            sqlite3_stmt *st = NULL;
            const char *ins_u =
                "INSERT OR IGNORE INTO Users (full_name, email, phone, organization, password_hash, role) VALUES (?, ?, ?, ?, ?, 'user');";
            if (sqlite3_prepare_v2(db, ins_u, -1, &st, NULL) == SQLITE_OK) {
                sqlite3_bind_text(st, 1, "Elena Vance", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 2, "elena.vance@civicarts.org", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 3, "+1-555-0142", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 4, "Civic Chamber Ensemble", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 5, hash1, -1, SQLITE_TRANSIENT);
                sqlite3_step(st);
                sqlite3_finalize(st);
            }
            if (sqlite3_prepare_v2(db, ins_u, -1, &st, NULL) == SQLITE_OK) {
                sqlite3_bind_text(st, 1, "Marcus Chen", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 2, "m.chen@northgateneighbors.org", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 3, "+1-555-0188", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 4, "Northgate Neighborhood Council", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 5, hash2, -1, SQLITE_TRANSIENT);
                sqlite3_step(st);
                sqlite3_finalize(st);
            }
        }
    }

    if (query_count(db, "SELECT COUNT(*) FROM Bookings;") == 0) {
        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202611-1042', 1, id, 'Autumn Symphony Community Concert', 'Cultural Performance', 380, '2026-11-28', '18:00', '22:00', 740.00, 'Requires grand acoustic shell and stage lighting preset.', 'Approved', 'Stage crew assigned for 16:30 load-in.', 'CONF-842910' "
            "FROM Users WHERE email = 'elena.vance@civicarts.org' LIMIT 1;");

        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202612-1043', 4, id, 'Annual Neighborhood Transit Forum', 'Town Hall Meeting', 85, '2026-12-03', '17:00', '20:00', 225.00, 'Livestream podium and Q&A microphones requested.', 'Pending', '', '' "
            "FROM Users WHERE email = 'm.chen@northgateneighbors.org' LIMIT 1;");

        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202612-1044', 2, id, 'Botanical Volunteer Appreciation Brunch', 'Community Gathering', 95, '2026-12-06', '10:00', '14:00', 440.00, 'Courtyard doors open weather permitting.', 'Approved', 'Prep kitchen access confirmed.', 'CONF-773125' "
            "FROM Users WHERE email = 'elena.vance@civicarts.org' LIMIT 1;");

        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202612-1045', 5, id, 'Winter Solstice Charity Gala', 'Fundraiser Banquet', 240, '2026-12-12', '18:00', '23:00', 825.00, 'Full round-table linen setup and catering bay.', 'Pending', '', '' "
            "FROM Users WHERE email = 'm.chen@northgateneighbors.org' LIMIT 1;");

        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202611-1039', 3, id, 'Late Night Sound Equipment Demo', 'Private Showcase', 180, '2026-11-29', '21:00', '23:30', 375.00, 'High-decibel PA testing.', 'Rejected', 'Exceeds Old Town Square historic acoustic curfew after 21:30.', '' "
            "FROM Users WHERE email = 'm.chen@northgateneighbors.org' LIMIT 1;");
    }

    if (query_count(db, "SELECT COUNT(*) FROM Maintenance;") == 0) {
        exec_sql(db,
            "INSERT INTO Maintenance (hall_id, title, description, start_date, end_date, status) VALUES "
            "(3, 'Herringbone Hardwood Refinishing', 'Scheduled annual floor sealing and brass chandelier inspection.', '2026-12-08', '2026-12-10', 'Scheduled'),"
            "(1, 'HVAC Acoustic Duct Balancing', 'Quarterly climate calibration and stage hoist safety certification.', '2026-12-15', '2026-12-16', 'Scheduled'),"
            "(2, 'Courtyard Glass Sealant Inspection', 'Completed seasonal weatherstripping check prior to winter.', '2026-11-10', '2026-11-11', 'Completed');");
    }

    return true;
}
