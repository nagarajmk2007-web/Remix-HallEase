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

static bool ensure_column(sqlite3 *db, const char *table_name, const char *col_name, const char *col_def) {
    if (column_exists(db, table_name, col_name)) return true;
    char sql[256];
    snprintf(sql, sizeof(sql), "ALTER TABLE %s ADD COLUMN %s %s;", table_name, col_name, col_def);
    return exec_sql(db, sql);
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
        "  hall_code TEXT NOT NULL DEFAULT '',"
        "  name TEXT NOT NULL UNIQUE,"
        "  location TEXT NOT NULL,"
        "  full_address TEXT NOT NULL DEFAULT '',"
        "  village_or_town TEXT NOT NULL DEFAULT '',"
        "  city TEXT NOT NULL DEFAULT '',"
        "  district TEXT NOT NULL DEFAULT '',"
        "  state TEXT NOT NULL DEFAULT '',"
        "  pin_code TEXT NOT NULL DEFAULT '',"
        "  capacity INTEGER NOT NULL CHECK(capacity > 0),"
        "  price_per_hour REAL NOT NULL CHECK(price_per_hour >= 0),"
        "  price_per_day REAL NOT NULL DEFAULT 0 CHECK(price_per_day >= 0),"
        "  latitude REAL NOT NULL DEFAULT 0,"
        "  longitude REAL NOT NULL DEFAULT 0,"
        "  description TEXT NOT NULL DEFAULT '',"
        "  facilities TEXT NOT NULL DEFAULT '',"
        "  image_url TEXT NOT NULL DEFAULT '',"
        "  contact_name TEXT NOT NULL DEFAULT '',"
        "  contact_phone TEXT NOT NULL DEFAULT '',"
        "  contact_email TEXT NOT NULL DEFAULT '',"
        "  status TEXT NOT NULL DEFAULT 'Available' CHECK(status IN ('Available', 'Maintenance', 'Inactive')),"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now'))"
        ");";

    /* 2b. HallPhotos Table */
    const char *sql_hall_photos =
        "CREATE TABLE IF NOT EXISTS HallPhotos ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  hall_id INTEGER NOT NULL,"
        "  file_path TEXT NOT NULL,"
        "  caption TEXT NOT NULL DEFAULT '',"
        "  is_cover INTEGER NOT NULL DEFAULT 0,"
        "  file_size INTEGER NOT NULL DEFAULT 0,"
        "  mime_type TEXT NOT NULL DEFAULT 'image/jpeg',"
        "  sort_order INTEGER NOT NULL DEFAULT 0,"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  FOREIGN KEY(hall_id) REFERENCES Halls(id) ON DELETE CASCADE"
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
        "  is_emergency INTEGER NOT NULL DEFAULT 0,"
        "  base_price REAL NOT NULL DEFAULT 0,"
        "  emergency_charge REAL NOT NULL DEFAULT 0,"
        "  notes TEXT NOT NULL DEFAULT '',"
        "  status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending', 'Approved', 'Rejected', 'Cancelled')),"
        "  payment_status TEXT NOT NULL DEFAULT 'Pending' CHECK(payment_status IN ('Pending', 'Paid', 'Unpaid', 'Refunded')),"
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

    /* 6. Emergency Booking Configuration Table */
    const char *sql_emergency_settings =
        "CREATE TABLE IF NOT EXISTS EmergencySettings ("
        "  id INTEGER PRIMARY KEY CHECK(id = 1),"
        "  is_enabled INTEGER NOT NULL DEFAULT 1,"
        "  emergency_charge REAL NOT NULL DEFAULT 2000.0 CHECK(emergency_charge >= 0),"
        "  updated_at TEXT NOT NULL DEFAULT (datetime('now'))"
        ");";

    /* Sessions Table for Bearer/Cookie Authentication (Customer & Admin) */
    const char *sql_sessions =
        "CREATE TABLE IF NOT EXISTS Sessions ("
        "  token TEXT PRIMARY KEY,"
        "  user_id INTEGER NOT NULL,"
        "  role TEXT NOT NULL,"
        "  expires_at TEXT NOT NULL,"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  FOREIGN KEY(user_id) REFERENCES Users(id) ON DELETE CASCADE"
        ");";

    /* 7. Hall Owners & Dedicated Owner Sessions Tables (Isolated from Customer/Admin Sessions) */
    const char *sql_hall_owners =
        "CREATE TABLE IF NOT EXISTS HallOwners ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  owner_name TEXT NOT NULL,"
        "  email TEXT NOT NULL DEFAULT '',"
        "  phone TEXT NOT NULL DEFAULT '',"
        "  password_hash TEXT NOT NULL,"
        "  is_active INTEGER NOT NULL DEFAULT 1,"
        "  last_login_at TEXT NOT NULL DEFAULT '',"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now'))"
        ");";

    const char *sql_hall_owner_halls =
        "CREATE TABLE IF NOT EXISTS HallOwnerHalls ("
        "  owner_id INTEGER NOT NULL,"
        "  hall_id INTEGER NOT NULL,"
        "  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  PRIMARY KEY(owner_id, hall_id),"
        "  FOREIGN KEY(owner_id) REFERENCES HallOwners(id) ON DELETE CASCADE,"
        "  FOREIGN KEY(hall_id) REFERENCES Halls(id) ON DELETE CASCADE"
        ");";

    const char *sql_owner_sessions =
        "CREATE TABLE IF NOT EXISTS OwnerSessions ("
        "  token TEXT PRIMARY KEY,"
        "  owner_id INTEGER NOT NULL,"
        "  active_hall_id INTEGER NOT NULL,"
        "  expires_at TEXT NOT NULL,"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  FOREIGN KEY(owner_id) REFERENCES HallOwners(id) ON DELETE CASCADE,"
        "  FOREIGN KEY(active_hall_id) REFERENCES Halls(id) ON DELETE CASCADE"
        ");";

    /* 8. Hall Reviews & Ratings Table (DB-enforced 1 review per booking, 1..5 stars) */
    const char *sql_hall_reviews =
        "CREATE TABLE IF NOT EXISTS HallReviews ("
        "  id INTEGER PRIMARY KEY AUTOINCREMENT,"
        "  booking_id INTEGER NOT NULL UNIQUE,"
        "  hall_id INTEGER NOT NULL,"
        "  user_id INTEGER NOT NULL,"
        "  rating INTEGER NOT NULL CHECK(rating >= 1 AND rating <= 5),"
        "  comment TEXT NOT NULL DEFAULT '',"
        "  status TEXT NOT NULL DEFAULT 'Visible' CHECK(status IN ('Visible', 'Hidden', 'Removed')),"
        "  moderation_reason TEXT NOT NULL DEFAULT '',"
        "  owner_response TEXT NOT NULL DEFAULT '',"
        "  owner_responded_at TEXT NOT NULL DEFAULT '',"
        "  created_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  updated_at TEXT NOT NULL DEFAULT (datetime('now')),"
        "  FOREIGN KEY(booking_id) REFERENCES Bookings(id) ON DELETE CASCADE,"
        "  FOREIGN KEY(hall_id) REFERENCES Halls(id) ON DELETE CASCADE,"
        "  FOREIGN KEY(user_id) REFERENCES Users(id) ON DELETE CASCADE"
        ");";

    const char *sql_indexes =
        "CREATE INDEX IF NOT EXISTS idx_bookings_hall_date ON Bookings(hall_id, booking_date);"
        "CREATE INDEX IF NOT EXISTS idx_bookings_hall_date_status ON Bookings(hall_id, booking_date, status);"
        "CREATE INDEX IF NOT EXISTS idx_bookings_emergency ON Bookings(is_emergency, status, booking_date);"
        "CREATE INDEX IF NOT EXISTS idx_bookings_user ON Bookings(user_id);"
        "CREATE INDEX IF NOT EXISTS idx_maintenance_hall_dates ON Maintenance(hall_id, start_date, end_date);"
        "CREATE INDEX IF NOT EXISTS idx_maintenance_hall_status_dates ON Maintenance(hall_id, status, start_date, end_date);"
        "CREATE INDEX IF NOT EXISTS idx_sessions_user ON Sessions(user_id);"
        "CREATE INDEX IF NOT EXISTS idx_hall_photos_hall ON HallPhotos(hall_id, is_cover, sort_order, id);"
        "CREATE INDEX IF NOT EXISTS idx_halls_name ON Halls(name);"
        "CREATE INDEX IF NOT EXISTS idx_halls_status ON Halls(status);"
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_halls_code ON Halls(hall_code);"
        "CREATE INDEX IF NOT EXISTS idx_halls_location_fields ON Halls(state, district, city, village_or_town, pin_code);"
        "CREATE INDEX IF NOT EXISTS idx_halls_price_cap ON Halls(price_per_day, price_per_hour, capacity);"
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_hall_owner_halls_hall ON HallOwnerHalls(hall_id);"
        "CREATE INDEX IF NOT EXISTS idx_owner_sessions_owner ON OwnerSessions(owner_id);"
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_hall_reviews_booking ON HallReviews(booking_id);"
        "CREATE INDEX IF NOT EXISTS idx_hall_reviews_hall_status ON HallReviews(hall_id, status, created_at);"
        "CREATE INDEX IF NOT EXISTS idx_hall_reviews_user ON HallReviews(user_id);";

    if (!exec_sql(db, sql_users) ||
        !exec_sql(db, sql_halls) ||
        !exec_sql(db, sql_hall_photos) ||
        !exec_sql(db, sql_bookings) ||
        !exec_sql(db, sql_maintenance) ||
        !exec_sql(db, sql_admin) ||
        !exec_sql(db, sql_emergency_settings) ||
        !exec_sql(db, sql_sessions) ||
        !exec_sql(db, sql_hall_owners) ||
        !exec_sql(db, sql_hall_owner_halls) ||
        !exec_sql(db, sql_owner_sessions) ||
        !exec_sql(db, sql_hall_reviews)) {
        sqlite3_close(db);
        return false;
    }

    /* Idempotent migrations for pre-existing databases BEFORE indexing */
    if (!ensure_column(db, "Halls", "hall_code", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "latitude", "REAL NOT NULL DEFAULT 0") ||
        !ensure_column(db, "Halls", "longitude", "REAL NOT NULL DEFAULT 0") ||
        !ensure_column(db, "Halls", "full_address", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "village_or_town", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "city", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "district", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "state", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "pin_code", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "price_per_day", "REAL NOT NULL DEFAULT 0") ||
        !ensure_column(db, "Halls", "contact_name", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "contact_phone", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Halls", "contact_email", "TEXT NOT NULL DEFAULT ''") ||
        !ensure_column(db, "Bookings", "is_emergency", "INTEGER NOT NULL DEFAULT 0") ||
        !ensure_column(db, "Bookings", "base_price", "REAL NOT NULL DEFAULT 0") ||
        !ensure_column(db, "Bookings", "emergency_charge", "REAL NOT NULL DEFAULT 0") ||
        !ensure_column(db, "Bookings", "payment_status", "TEXT NOT NULL DEFAULT 'Pending'")) {
        sqlite3_close(db);
        return false;
    }

    /* Safely backfill unique hall_code (HALL001, HALL002, ...) for existing halls */
    exec_sql(db,
        "UPDATE Halls SET hall_code = printf('HALL%03d', id) "
        "WHERE hall_code IS NULL OR TRIM(hall_code) = '';");

    /* Safely backfill base_price for existing non-emergency booking records */
    exec_sql(db,
        "UPDATE Bookings SET base_price = total_price "
        "WHERE base_price = 0 AND total_price > 0 AND is_emergency = 0;");

    /* Ensure default EmergencySettings row exists */
    exec_sql(db,
        "INSERT OR IGNORE INTO EmergencySettings (id, is_enabled, emergency_charge) "
        "VALUES (1, 1, 2000.0);");

    /* Create all indexes after columns are guaranteed to exist */
    if (!exec_sql(db, sql_indexes)) {
        sqlite3_close(db);
        return false;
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
                    "VALUES ('Civic Facilities Admin', ?, '+91-80-2222-0100', 'Municipal Operations', ?, 'admin');";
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

    /* Seed sample halls with full structured Indian civic addresses & Leaflet coordinates */
    const struct {
        const char *name;
        const char *location;
        const char *full_address;
        const char *village_or_town;
        const char *city;
        const char *district;
        const char *state;
        const char *pin_code;
        int capacity;
        double price_per_hour;
        double price_per_day;
        double latitude;
        double longitude;
        const char *desc;
        const char *facilities;
        const char *legacy_facilities;
        const char *img;
        const char *contact_name;
        const char *contact_phone;
        const char *contact_email;
    } halls[] = {
        {
            "Grand Civic Auditorium",
            "Downtown Civic Plaza",
            "14 Kasturba Road, Cubbon Park Precinct",
            "Shivajinagar",
            "Bengaluru",
            "Bengaluru Urban",
            "Karnataka",
            "560001",
            450,
            1850.0,
            14000.0,
            12.976200,
            77.592900,
            "Flagship oak-paneled civic hall with high clerestory daylight windows, full stage rigging, and modular banquet or theater seating for town halls, concerts, and galas.",
            "Air Conditioning, Stage, Sound System, Parking, Generator, Catering Pantry, Decoration Lighting, High-Speed Wi-Fi, Wheelchair Access",
            "Stage Lighting, Concert Audio, 4K Dual Projection, Green Room, Catering Pantry, Wheelchair Access, High-Speed Wi-Fi",
            "/src/assets/images/hall_grand_civic_1795424377085.jpg",
            "Ananya Deshmukh",
            "+91 80 2286 4100",
            "civic.auditorium@hallease.org"
        },
        {
            "Cedar Courtyard Pavilion",
            "Westside Botanical District",
            "28 Mavalli Botanical Avenue, Near Glass House Gate",
            "Basavanagudi",
            "Bengaluru",
            "Bengaluru Urban",
            "Karnataka",
            "560004",
            140,
            1100.0,
            8200.0,
            12.950700,
            77.584800,
            "Sunlit cedar and steel-framed glass pavilion opening directly onto landscaped courtyard gardens. Ideal for neighborhood receptions, workshops, and daytime ceremonies.",
            "Parking, Catering Kitchen, Sound System, Decoration, Generator, Courtyard Access, Wi-Fi",
            "Courtyard Access, Acoustic Ceiling, Wireless Microphones, Prep Kitchen, Natural Daylight, EV Parking",
            "/src/assets/images/hall_garden_pavilion_1795424381429.jpg",
            "Raghavendra Kulkarni",
            "+91 80 2657 3210",
            "cedar.pavilion@hallease.org"
        },
        {
            "Heritage Limestone Rotunda",
            "Old Town Square",
            "52 Sayyaji Rao Heritage Marg, Palace North Plaza",
            "Devaraja Mohalla",
            "Mysuru",
            "Mysuru",
            "Karnataka",
            "570001",
            220,
            1500.0,
            11500.0,
            12.305100,
            76.655100,
            "Restored 1928 civic assembly hall featuring vaulted limestone arches, herringbone oak floors, and warm brass chandeliers for formal assemblies and cultural showcases.",
            "Air Conditioning, Stage, Catering Staging, Decoration, Generator, Sound System, Accessible Elevator",
            "Grand Piano, Brass Lighting Dimmer, Mezzanine Gallery, Coat Check, Catering Staging, Accessible Elevator",
            "/src/assets/images/hall_heritage_rotunda_1795424380352.jpg",
            "Meera Narasimhan",
            "+91 821 242 5890",
            "heritage.rotunda@hallease.org"
        },
        {
            "Commons Lecture & Workshop Hall",
            "Northgate Innovation Hub",
            "7 Lane 6, Koregaon Civic Commons",
            "Koregaon Park",
            "Pune",
            "Pune",
            "Maharashtra",
            "411001",
            110,
            750.0,
            5800.0,
            18.536200,
            73.893900,
            "Flexible architectural studio hall equipped with slatted ash acoustic baffles, mobile collaboration tables, and an integrated 180-inch presentation screen.",
            "Air Conditioning, Fiber Wi-Fi, Sound System, Parking, Generator, Modular Seating, 180-in Laser Projector",
            "180-in Laser Projector, Modular Tables, Whiteboard Walls, Livestream Rig, Fiber Gigabit Wi-Fi, Coffee Bar",
            "/src/assets/images/hall_studio_commons_1795424381368.jpg",
            "Siddharth Joshi",
            "+91 20 2615 7400",
            "commons.hall@hallease.org"
        },
        {
            "Lakeside Terrace Banquet Hall",
            "Eastshore Waterfront Park",
            "102 Shanmugham Promenade, Marine Waterfront",
            "Marine Drive",
            "Kochi",
            "Ernakulam",
            "Kerala",
            "682031",
            280,
            1650.0,
            12500.0,
            9.977200,
            76.277200,
            "Panoramic waterfront reception venue with retractable glass walls opening to a stone promenade overlooking the lake, paired with full commercial banquet support.",
            "Air Conditioning, Catering Kitchen, Stage, Decoration, Valet Parking, Generator, Sound System, Wi-Fi",
            "Waterfront Terrace, Commercial Kitchen, Banquet Linen Package, Ambient LED Uplighting, Bridal Suite, Valet Bay",
            "/src/assets/images/hall_lakeside_banquet_1795424381231.jpg",
            "Lakshmi Menon",
            "+91 484 236 9120",
            "lakeside.banquet@hallease.org"
        }
    };

    if (query_count(db, "SELECT COUNT(*) FROM Halls;") == 0) {
        const char *ins_h =
            "INSERT INTO Halls (hall_code, name, location, full_address, village_or_town, city, district, state, pin_code, "
            "capacity, price_per_hour, price_per_day, latitude, longitude, description, facilities, image_url, "
            "contact_name, contact_phone, contact_email, status) "
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Available');";
        for (size_t i = 0; i < sizeof(halls) / sizeof(halls[0]); ++i) {
            char seed_code[24];
            snprintf(seed_code, sizeof(seed_code), "HALL%03zu", i + 1);
            sqlite3_stmt *st = NULL;
            if (sqlite3_prepare_v2(db, ins_h, -1, &st, NULL) == SQLITE_OK) {
                sqlite3_bind_text(st, 1, seed_code, -1, SQLITE_TRANSIENT);
                sqlite3_bind_text(st, 2, halls[i].name, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 3, halls[i].location, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 4, halls[i].full_address, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 5, halls[i].village_or_town, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 6, halls[i].city, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 7, halls[i].district, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 8, halls[i].state, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 9, halls[i].pin_code, -1, SQLITE_STATIC);
                sqlite3_bind_int(st, 10, halls[i].capacity);
                sqlite3_bind_double(st, 11, halls[i].price_per_hour);
                sqlite3_bind_double(st, 12, halls[i].price_per_day);
                sqlite3_bind_double(st, 13, halls[i].latitude);
                sqlite3_bind_double(st, 14, halls[i].longitude);
                sqlite3_bind_text(st, 15, halls[i].desc, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 16, halls[i].facilities, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 17, halls[i].img, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 18, halls[i].contact_name, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 19, halls[i].contact_phone, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 20, halls[i].contact_email, -1, SQLITE_STATIC);
                sqlite3_step(st);
                sqlite3_finalize(st);
            }
        }
    } else {
        /* Backfill structured location, city, daily rate & contact fields on pre-existing halls */
        const char *upd_meta =
            "UPDATE Halls SET "
            "  full_address = CASE WHEN full_address = '' THEN ? ELSE full_address END, "
            "  village_or_town = CASE WHEN village_or_town = '' THEN ? ELSE village_or_town END, "
            "  city = CASE WHEN city = '' THEN ? ELSE city END, "
            "  district = CASE WHEN district = '' THEN ? ELSE district END, "
            "  state = CASE WHEN state = '' THEN ? ELSE state END, "
            "  pin_code = CASE WHEN pin_code = '' THEN ? ELSE pin_code END, "
            "  price_per_day = CASE WHEN price_per_day <= 0 THEN ? ELSE price_per_day END, "
            "  facilities = CASE WHEN facilities = ? THEN ? ELSE facilities END, "
            "  contact_name = CASE WHEN contact_name = '' THEN ? ELSE contact_name END, "
            "  contact_phone = CASE WHEN contact_phone = '' THEN ? ELSE contact_phone END, "
            "  contact_email = CASE WHEN contact_email = '' THEN ? ELSE contact_email END, "
            "  latitude = CASE WHEN (latitude = 0 AND longitude = 0) OR (latitude BETWEEN 45.4 AND 45.6 AND longitude BETWEEN -122.9 AND -122.5) THEN ? ELSE latitude END, "
            "  longitude = CASE WHEN (latitude = 0 AND longitude = 0) OR (latitude BETWEEN 45.4 AND 45.6 AND longitude BETWEEN -122.9 AND -122.5) THEN ? ELSE longitude END "
            "WHERE name = ?;";
        for (size_t i = 0; i < sizeof(halls) / sizeof(halls[0]); ++i) {
            sqlite3_stmt *st = NULL;
            if (sqlite3_prepare_v2(db, upd_meta, -1, &st, NULL) == SQLITE_OK) {
                sqlite3_bind_text(st, 1, halls[i].full_address, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 2, halls[i].village_or_town, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 3, halls[i].city, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 4, halls[i].district, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 5, halls[i].state, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 6, halls[i].pin_code, -1, SQLITE_STATIC);
                sqlite3_bind_double(st, 7, halls[i].price_per_day);
                sqlite3_bind_text(st, 8, halls[i].legacy_facilities, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 9, halls[i].facilities, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 10, halls[i].contact_name, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 11, halls[i].contact_phone, -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 12, halls[i].contact_email, -1, SQLITE_STATIC);
                sqlite3_bind_double(st, 13, halls[i].latitude);
                sqlite3_bind_double(st, 14, halls[i].longitude);
                sqlite3_bind_text(st, 15, halls[i].name, -1, SQLITE_STATIC);
                sqlite3_step(st);
                sqlite3_finalize(st);
            }
        }
        exec_sql(db,
            "UPDATE Halls SET price_per_day = ROUND(price_per_hour * 8, 2) "
            "WHERE price_per_day <= 0 AND price_per_hour > 0;");
    }

    /* Ensure every hall (including newly seeded halls) has a unique hall_code */
    exec_sql(db,
        "UPDATE Halls SET hall_code = printf('HALL%03d', id) "
        "WHERE hall_code IS NULL OR TRIM(hall_code) = '';");

    /* Ensure every hall has at least one initial cover photo row in HallPhotos */
    exec_sql(db,
        "INSERT INTO HallPhotos (hall_id, file_path, caption, is_cover, file_size, mime_type, sort_order) "
        "SELECT h.id, h.image_url, h.name || ' — Main View', 1, 0, 'image/jpeg', 0 "
        "FROM Halls h "
        "WHERE h.image_url != '' "
        "  AND NOT EXISTS (SELECT 1 FROM HallPhotos p WHERE p.hall_id = h.id);");

    /* Seed sample community members & realistic bookings/maintenance if Bookings is empty */
    if (query_count(db, "SELECT COUNT(*) FROM Users WHERE role = 'user';") == 0) {
        char hash1[HE_MAX_HASH], hash2[HE_MAX_HASH];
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
                sqlite3_bind_text(st, 3, "+91-98450-11223", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 4, "Civic Chamber Ensemble", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 5, hash1, -1, SQLITE_TRANSIENT);
                sqlite3_step(st);
                sqlite3_finalize(st);
            }
            if (sqlite3_prepare_v2(db, ins_u, -1, &st, NULL) == SQLITE_OK) {
                sqlite3_bind_text(st, 1, "Marcus Chen", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 2, "m.chen@northgateneighbors.org", -1, SQLITE_STATIC);
                sqlite3_bind_text(st, 3, "+91-98801-44556", -1, SQLITE_STATIC);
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
            "SELECT 'HE-202611-1042', 1, id, 'Autumn Symphony Community Concert', 'Cultural Performance', 380, '2026-11-28', '18:00', '22:00', 7400.00, 'Requires grand acoustic shell and stage lighting preset.', 'Approved', 'Stage crew assigned for 16:30 load-in.', 'CONF-842910' "
            "FROM Users WHERE email = 'elena.vance@civicarts.org' LIMIT 1;");

        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202612-1043', 4, id, 'Annual Neighborhood Transit Forum', 'Town Hall Meeting', 85, '2026-12-03', '17:00', '20:00', 2250.00, 'Livestream podium and Q&A microphones requested.', 'Pending', '', '' "
            "FROM Users WHERE email = 'm.chen@northgateneighbors.org' LIMIT 1;");

        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202612-1044', 2, id, 'Botanical Volunteer Appreciation Brunch', 'Community Gathering', 95, '2026-12-06', '10:00', '14:00', 4400.00, 'Courtyard doors open weather permitting.', 'Approved', 'Prep kitchen access confirmed.', 'CONF-773125' "
            "FROM Users WHERE email = 'elena.vance@civicarts.org' LIMIT 1;");

        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202612-1045', 5, id, 'Winter Solstice Charity Gala', 'Fundraiser Banquet', 240, '2026-12-12', '18:00', '23:00', 8250.00, 'Full round-table linen setup and catering bay.', 'Pending', '', '' "
            "FROM Users WHERE email = 'm.chen@northgateneighbors.org' LIMIT 1;");

        exec_sql(db,
            "INSERT OR IGNORE INTO Bookings "
            "(booking_code, hall_id, user_id, event_title, event_type, attendees, booking_date, start_time, end_time, total_price, notes, status, admin_remarks, confirmation_code) "
            "SELECT 'HE-202611-1039', 3, id, 'Late Night Sound Equipment Demo', 'Private Showcase', 180, '2026-11-29', '21:00', '23:30', 3750.00, 'High-decibel PA testing.', 'Rejected', 'Exceeds Old Town Square historic acoustic curfew after 21:30.', '' "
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
