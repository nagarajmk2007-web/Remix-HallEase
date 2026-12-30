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

#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define ASSERT_TRUE(cond, msg) do { \
    if (!(cond)) { \
        fprintf(stderr, "FAIL [%s:%d]: %s\n", __FILE__, __LINE__, msg); \
        return 1; \
    } \
} while (0)

int main(void) {
    const char *test_db = "build/test_hallease.db";
    const char *test_uploads = "build/test_uploads";
    unlink(test_db);
    (void)system("rm -rf build/test_uploads");

    sqlite3 *db = NULL;
    ASSERT_TRUE(he_db_init(&db, test_db), "SQLite DB initialization should succeed");

    printf("[1/7] Testing PBKDF2-HMAC-SHA256 password hashing & validators...\n");
    char hash[HE_MAX_HASH];
    ASSERT_TRUE(he_hash_password("SecurePass#2026", hash, sizeof(hash)), "Hash generation succeeds");
    ASSERT_TRUE(he_verify_password("SecurePass#2026", hash), "Correct password verifies");
    ASSERT_TRUE(!he_verify_password("WrongPass", hash), "Wrong password fails verification");
    ASSERT_TRUE(he_validate_email("member@community.org"), "Valid email passes");
    ASSERT_TRUE(!he_validate_email("invalid-email"), "Invalid email rejected");
    ASSERT_TRUE(he_validate_date("2026-12-20"), "Valid date passes");
    ASSERT_TRUE(!he_validate_date("2026-02-30"), "Invalid calendar date rejected");
    ASSERT_TRUE(he_validate_time("14:30"), "Valid time passes");
    ASSERT_TRUE(!he_validate_time("25:00"), "Invalid hour rejected");

    printf("[2/7] Testing initial admin claim, user registration & session tokens...\n");
    bool has_admin = true;
    ASSERT_TRUE(he_users_has_admin(db, &has_admin) && !has_admin, "Initially no admin exists");

    char admin_tok[HE_MAX_TOKEN] = {0}, err[256] = {0};
    HeUser admin_user;
    int rc = he_users_setup_initial_admin(db, "Civic Admin", "admin@hallease.local", "+91-80-2200-0001",
                                          "AdminSecret#99", admin_tok, sizeof(admin_tok),
                                          &admin_user, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Initial admin bootstrap succeeds");
    ASSERT_TRUE(strcmp(admin_user.role, "admin") == 0, "Admin role assigned");

    /* Second admin setup attempt must be blocked */
    rc = he_users_setup_initial_admin(db, "Rogue Admin", "rogue@hallease.local", "", "AdminSecret#99",
                                      admin_tok, sizeof(admin_tok), NULL, err, sizeof(err));
    ASSERT_TRUE(rc == 409, "Second initial admin claim blocked with 409");

    char user_tok[HE_MAX_TOKEN] = {0};
    HeUser member;
    rc = he_users_register(db, "Maya Lin", "maya@neighborhood.org", "+91-98450-01999", "Arts Guild",
                           "MemberPass123", user_tok, sizeof(user_tok), &member, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Member registration succeeds");
    HeUser verified;
    ASSERT_TRUE(he_users_verify_token(db, user_tok, &verified) && verified.id == member.id,
                "Bearer token verifies user identity");

    HeUser updated_prof;
    rc = he_users_update_profile(db, member.id, "Maya Lin-Rao", "+91-98450-88888",
                                 "Civic Chorus", &updated_prof, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(updated_prof.full_name, "Maya Lin-Rao") == 0 &&
                strcmp(updated_prof.organization, "Civic Chorus") == 0,
                "Authenticated user profile update persists in SQLite");

    /* Dedicated Admin Login verification, wrong-password rejection, customer-role rejection, and session expiry */
    char admin_login_tok[HE_MAX_TOKEN] = {0};
    HeUser logged_admin;
    rc = he_users_login_with_role(db, "admin@hallease.local", "AdminSecret#99", "admin",
                                  admin_login_tok, sizeof(admin_login_tok), &logged_admin, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(logged_admin.role, "admin") == 0 &&
                he_users_is_admin_record(db, logged_admin.id),
                "Admin login succeeds with verified admin credentials and Admin record");

    char rejected_tok[HE_MAX_TOKEN] = {0};
    rc = he_users_login_with_role(db, "admin@hallease.local", "WrongPassword", "admin",
                                  rejected_tok, sizeof(rejected_tok), NULL, err, sizeof(err));
    ASSERT_TRUE(rc == 401 && rejected_tok[0] == '\0', "Admin login rejects wrong password with 401");

    rc = he_users_login_with_role(db, "maya@neighborhood.org", "MemberPass123", "admin",
                                  rejected_tok, sizeof(rejected_tok), NULL, err, sizeof(err));
    ASSERT_TRUE(rc == 403 && rejected_tok[0] == '\0', "Customer account rejected on Admin Login with 403");

    sqlite3_stmt *st_exp = NULL;
    ASSERT_TRUE(sqlite3_prepare_v2(db, "UPDATE Sessions SET expires_at = datetime('now', '-5 minutes') WHERE token = ?;", -1, &st_exp, NULL) == SQLITE_OK,
                "Prepare session expiry update");
    sqlite3_bind_text(st_exp, 1, admin_login_tok, -1, SQLITE_TRANSIENT);
    ASSERT_TRUE(sqlite3_step(st_exp) == SQLITE_DONE, "Mark admin session expired in SQLite");
    sqlite3_finalize(st_exp);
    ASSERT_TRUE(!he_users_verify_token(db, admin_login_tok, &verified), "Expired session token is rejected");

    printf("[3/7] Testing hall management CRUD, structured location & search...\n");
    HeHall new_hall;
    memset(&new_hall, 0, sizeof(new_hall));
    he_strlcpy(new_hall.name, "Riverfront Studio Annex", sizeof(new_hall.name));
    he_strlcpy(new_hall.location, "Riverfront District", sizeof(new_hall.location));
    he_strlcpy(new_hall.full_address, "42 Cauvery Bank Road", sizeof(new_hall.full_address));
    he_strlcpy(new_hall.village_or_town, "Srirangapatna", sizeof(new_hall.village_or_town));
    he_strlcpy(new_hall.city, "Srirangapatna", sizeof(new_hall.city));
    he_strlcpy(new_hall.district, "Mandya", sizeof(new_hall.district));
    he_strlcpy(new_hall.state, "Karnataka", sizeof(new_hall.state));
    he_strlcpy(new_hall.pin_code, "571438", sizeof(new_hall.pin_code));
    new_hall.capacity = 90;
    new_hall.price_per_hour = 85.0;
    new_hall.price_per_day = 650.0;
    new_hall.latitude = 12.423700;
    new_hall.longitude = 76.682900;
    he_strlcpy(new_hall.description, "Intimate riverfront meeting annex.", sizeof(new_hall.description));
    he_strlcpy(new_hall.facilities, "Projector, Wi-Fi, Kitchenette", sizeof(new_hall.facilities));
    he_strlcpy(new_hall.contact_name, "Karthik Rao", sizeof(new_hall.contact_name));
    he_strlcpy(new_hall.contact_phone, "+91-98450-99887", sizeof(new_hall.contact_phone));
    he_strlcpy(new_hall.contact_email, "riverfront@hallease.org", sizeof(new_hall.contact_email));
    he_strlcpy(new_hall.status, "Available", sizeof(new_hall.status));

    HeHall created_hall;
    rc = he_halls_create(db, &new_hall, &created_hall, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && created_hall.id > 0, "Hall creation succeeds");
    ASSERT_TRUE(created_hall.latitude > 12.0 && created_hall.longitude > 76.0, "Hall coordinates persisted");
    ASSERT_TRUE(strcmp(created_hall.district, "Mandya") == 0 && strcmp(created_hall.pin_code, "571438") == 0,
                "Structured location fields persisted");

    HeHall loc_update = created_hall;
    he_strlcpy(loc_update.village_or_town, "Paschimavahini", sizeof(loc_update.village_or_town));
    loc_update.latitude = 12.425100;
    loc_update.longitude = 76.684100;
    HeHall updated_hall;
    rc = he_halls_update_location(db, created_hall.id, &loc_update, &updated_hall, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(updated_hall.village_or_town, "Paschimavahini") == 0,
                "Dedicated hall location update succeeds");

    HeStrBuf halls_json;
    he_strbuf_init(&halls_json, 1024);
    ASSERT_TRUE(he_halls_list_json(db, "Mandya", "", 50, 100.0, "Available", &halls_json),
                "Hall search by district succeeds");
    ASSERT_TRUE(strstr(halls_json.data, "Riverfront Studio Annex") != NULL, "Search returns new hall");
    he_strbuf_free(&halls_json);

    printf("[4/7] Testing hall photo validation, multi-upload, cover switching, replace & delete...\n");
    const unsigned char bad_bytes[] = "NOT_AN_IMAGE_PAYLOAD";
    char ext_out[16], mime_out[32];
    ASSERT_TRUE(!he_photo_validate_image(bad_bytes, sizeof(bad_bytes) - 1, "test.png",
                                         ext_out, sizeof(ext_out), mime_out, sizeof(mime_out),
                                         err, sizeof(err)),
                "Spoofed image content fails magic-byte check");

    const unsigned char fake_png[] = {0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0x00, 0x00, 0x00, 0x0D, 'I', 'H', 'D', 'R'};
    const unsigned char fake_jpg[] = {0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 'J', 'F', 'I', 'F', 0x00, 0x01};
    const unsigned char fake_webp[] = {'R', 'I', 'F', 'F', 0x24, 0x00, 0x00, 0x00, 'W', 'E', 'B', 'P', 'V', 'P', '8', ' '};

    HeHallPhoto p1, p2, p3;
    rc = he_hall_photos_add(db, test_uploads, created_hall.id, fake_png, sizeof(fake_png),
                            "stage.png", "Stage View", 0, &p1, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && strncmp(p1.file_path, "/uploads/halls/", 15) == 0, "PNG photo upload stored cleanly");

    rc = he_hall_photos_add(db, test_uploads, created_hall.id, fake_jpg, sizeof(fake_jpg),
                            "seating.jpg", "Seating Layout", 1, &p2, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && p2.is_cover == 1, "JPG photo marked as cover photo");

    HeHall after_cover;
    ASSERT_TRUE(he_halls_get_by_id(db, created_hall.id, &after_cover) &&
                strcmp(after_cover.image_url, p2.file_path) == 0,
                "Halls.image_url synced to selected cover photo");

    rc = he_hall_photos_replace(db, test_uploads, created_hall.id, p2.id, fake_webp, sizeof(fake_webp),
                                "updated.webp", "Updated Cover", &p3, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(p3.mime_type, "image/webp") == 0 && p3.is_cover == 1,
                "Photo replace updates file, MIME type & preserves cover flag");

    rc = he_hall_photos_delete(db, test_uploads, created_hall.id, p3.id, err, sizeof(err));
    ASSERT_TRUE(rc == 200, "Deleting cover photo succeeds");
    ASSERT_TRUE(he_halls_get_by_id(db, created_hall.id, &after_cover) &&
                strcmp(after_cover.image_url, p2.file_path) != 0,
                "Cover automatically promoted to remaining photo on deletion");

    printf("[5/7] Testing booking creation, server pricing & double-booking prevention...\n");
    HeBooking b1;
    rc = he_bookings_create(db, member.id, created_hall.id, "Neighborhood Design Meetup",
                            "Workshop", 60, "2027-01-22", "10:00", "13:00",
                            "Need chairs in U-shape.", &b1, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "First booking succeeds");
    ASSERT_TRUE(b1.total_price == 255.0, "Server calculates 3 hours * 85 = 255");

    HeBooking b_conflict;
    rc = he_bookings_create(db, member.id, created_hall.id, "Overlapping Session",
                            "Meeting", 30, "2027-01-22", "12:00", "15:00",
                            "", &b_conflict, err, sizeof(err));
    ASSERT_TRUE(rc == 409, "Overlapping booking rejected with 409 Conflict");

    HeBooking b2;
    rc = he_bookings_create(db, member.id, created_hall.id, "Afternoon Book Club",
                            "Community Gathering", 40, "2027-01-22", "13:00", "15:00",
                            "", &b2, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Adjacent non-overlapping slot succeeds");

    printf("[6/7] Testing admin approval, confirmation codes & maintenance blocking...\n");
    HeBooking b1_approved;
    rc = he_bookings_admin_decide(db, b1.id, "Approved", "Approved for morning slot.",
                                  &b1_approved, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(b1_approved.status, "Approved") == 0, "Booking approved");
    ASSERT_TRUE(strncmp(b1_approved.confirmation_code, "CONF-", 5) == 0, "Confirmation code issued");

    HeMaintenance m_conflict;
    rc = he_maintenance_create(db, created_hall.id, "Floor Waxing", "Annual waxing",
                               "2027-01-22", "2027-01-23", admin_user.id,
                               &m_conflict, err, sizeof(err));
    ASSERT_TRUE(rc == 409, "Maintenance overlapping approved booking rejected");

    HeMaintenance m_ok;
    rc = he_maintenance_create(db, created_hall.id, "Lighting Upgrade", "LED retrofit",
                               "2027-01-26", "2027-01-27", admin_user.id,
                               &m_ok, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Maintenance on clear dates succeeds");

    rc = he_bookings_create(db, member.id, created_hall.id, "Blocked Holiday Party",
                            "Party", 50, "2027-01-26", "14:00", "17:00",
                            "", &b_conflict, err, sizeof(err));
    ASSERT_TRUE(rc == 409, "Booking during scheduled maintenance rejected with 409");

    printf("[7/8] Testing cancellation, logout & admin dashboard stats...\n");
    HeBooking b2_cancelled;
    rc = he_bookings_cancel(db, b2.id, member.id, false, &b2_cancelled, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(b2_cancelled.status, "Cancelled") == 0, "Owner cancellation succeeds");

    HeDashboardStats stats;
    ASSERT_TRUE(he_admin_get_stats(db, &stats), "Admin stats query succeeds");
    ASSERT_TRUE(stats.total_halls == 6, "Total halls equals 5 seeded + 1 created");
    ASSERT_TRUE(stats.approved_bookings >= 3, "Approved bookings tallied accurately");

    ASSERT_TRUE(he_users_logout(db, user_tok), "Logout revokes session token");
    ASSERT_TRUE(!he_users_verify_token(db, user_tok, &verified), "Revoked token no longer valid");

    printf("[8/8] Testing smart search, multi-filters, sorting, date/maintenance availability & suggestions...\n");
    HeHallSearchParams sp;
    HeStrBuf sjson;
    he_strbuf_init(&sjson, 2048);

    /* Search by hall name with irregular spaces & mixed case */
    memset(&sp, 0, sizeof(sp));
    he_strlcpy(sp.query, "   rIvErFrOnT    aNnEx  ", sizeof(sp.query));
    sp.page = 1; sp.limit = 6;
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(sjson.data, "Riverfront Studio Annex") != NULL &&
                strstr(sjson.data, "\"total\":1") != NULL,
                "Case-insensitive partial search with space normalization matches hall name");

    /* Search by village & district + PIN code */
    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 2048);
    memset(&sp, 0, sizeof(sp));
    he_strlcpy(sp.village, "Paschimavahini", sizeof(sp.village));
    he_strlcpy(sp.district, "Mandya", sizeof(sp.district));
    he_strlcpy(sp.pin_code, "571438", sizeof(sp.pin_code));
    sp.page = 1; sp.limit = 6;
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(sjson.data, "Riverfront Studio Annex") != NULL,
                "Search by village, district, and PIN code returns hall");

    /* Filter by daily price range & seating capacity + facilities */
    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 2048);
    memset(&sp, 0, sizeof(sp));
    sp.min_price = 6000.0;
    sp.max_price = 15000.0;
    sp.min_capacity = 200;
    he_strlcpy(sp.capacity_category, "large", sizeof(sp.capacity_category));
    he_strlcpy(sp.facilities, "Air Conditioning,Parking,Stage,Wi-Fi", sizeof(sp.facilities));
    he_strlcpy(sp.sort, "price_asc", sizeof(sp.sort));
    sp.page = 1; sp.limit = 6;
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(sjson.data, "Grand Civic Auditorium") != NULL &&
                strstr(sjson.data, "Riverfront Studio Annex") == NULL,
                "Combined price + large capacity + multi-facility search returns matching venues");

    /* Event date availability check: 2027-01-22 has approved booking b1 on created_hall */
    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 2048);
    memset(&sp, 0, sizeof(sp));
    he_strlcpy(sp.query, "Riverfront", sizeof(sp.query));
    he_strlcpy(sp.event_date, "2027-01-22", sizeof(sp.event_date));
    sp.page = 1; sp.limit = 6;
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(sjson.data, "\"total\":0") != NULL,
                "Search by event_date excludes hall with existing approved booking");

    /* Event date maintenance check: 2027-01-26 has Scheduled maintenance m_ok on created_hall */
    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 2048);
    he_strlcpy(sp.event_date, "2027-01-26", sizeof(sp.event_date));
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(sjson.data, "\"total\":0") != NULL,
                "Search by event_date excludes hall with scheduled maintenance");

    /* Clear date 2027-01-29 makes created_hall available again */
    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 2048);
    he_strlcpy(sp.event_date, "2027-01-29", sizeof(sp.event_date));
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(sjson.data, "Riverfront Studio Annex") != NULL,
                "Search by open event_date returns available hall");

    /* Pagination verification (limit=2 out of 6 halls -> total_pages=3) */
    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 2048);
    memset(&sp, 0, sizeof(sp));
    he_strlcpy(sp.sort, "name_asc", sizeof(sp.sort));
    sp.page = 2; sp.limit = 2;
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(sjson.data, "\"total\":6") != NULL &&
                strstr(sjson.data, "\"total_pages\":3") != NULL &&
                strstr(sjson.data, "\"page\":2") != NULL,
                "Pagination returns exact total, page, and total_pages");

    /* Validation checks: invalid sort, min_price > max_price, SQL injection safely handled */
    memset(&sp, 0, sizeof(sp));
    sp.min_price = 5000; sp.max_price = 1000;
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 400, "Invalid price range returns 400");

    memset(&sp, 0, sizeof(sp));
    he_strlcpy(sp.sort, "name; DROP TABLE Halls;--", sizeof(sp.sort));
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 400, "Invalid sort token rejected by allowlist with 400");

    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 2048);
    memset(&sp, 0, sizeof(sp));
    he_strlcpy(sp.query, "' OR 1=1 --", sizeof(sp.query));
    sp.page = 1; sp.limit = 6;
    rc = he_halls_search_json(db, &sp, &sjson, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(sjson.data, "\"total\":0") != NULL,
                "SQL injection payload safely treated as literal search text with 0 matches");

    /* Suggestions & filter options */
    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 1024);
    ASSERT_TRUE(he_halls_suggestions_json(db, "Mandya", 8, &sjson) &&
                strstr(sjson.data, "Mandya") != NULL,
                "Real-time suggestions return matching location & hall suggestions");

    he_strbuf_free(&sjson); he_strbuf_init(&sjson, 1024);
    ASSERT_TRUE(he_halls_filter_options_json(db, &sjson) &&
                strstr(sjson.data, "Karnataka") != NULL &&
                strstr(sjson.data, "Mandya") != NULL,
                "Filter options endpoint extracts distinct states and districts");
    he_strbuf_free(&sjson);

    printf("[9/9] Testing Emergency Booking IST rules, admin settings, acknowledgment & stats...\n");
    HeEmergencySettings es;
    ASSERT_TRUE(he_emergency_settings_get(db, &es) && es.is_enabled == 1 && es.emergency_charge == 2000.0,
                "Default EmergencySettings seeded as enabled with ₹2000 charge");

    /* Fixed reference UTC: 2026-12-20 12:00:00 UTC == 2026-12-20 17:30:00 IST */
    /* 1797768000 is checked dynamically using timegm or struct tm? Wait: compute cleanly via struct tm */
    struct tm ref_tm;
    memset(&ref_tm, 0, sizeof(ref_tm));
    ref_tm.tm_year = 2026 - 1900;
    ref_tm.tm_mon = 11; /* December */
    ref_tm.tm_mday = 20;
    ref_tm.tm_hour = 12; /* 12:00 UTC */
    ref_tm.tm_min = 0;
    ref_tm.tm_sec = 0;
    /* Convert ref_tm in UTC without relying on TZ by using mktime + offset or direct epoch: */
    /* 2026-12-20 12:00:00 UTC epoch: days from 1970-01-01 to 2026-12-20 is 20807 -> 20807*86400 + 43200 = 1797768000 */
    time_t fixed_now_utc = (time_t)1797768000LL;
    (void)ref_tm;

    /* A. Normal booking >24h ahead in IST: 2026-12-21 18:00 IST is +24.5h -> NOT emergency */
    HeAvailabilityQuote q_norm;
    rc = he_bookings_evaluate_quote(db, created_hall.id, "2026-12-21", "18:00", "20:00", 0, fixed_now_utc, &q_norm);
    ASSERT_TRUE(rc == 200 && q_norm.available && !q_norm.is_emergency &&
                q_norm.normal_price == 170.0 && q_norm.emergency_charge == 0.0 && q_norm.total_price == 170.0,
                ">24h IST booking is normal and excludes emergency charge");

    /* B. Exact 24h boundary & <24h in IST: 2026-12-21 17:30 IST is +24.0h -> Emergency */
    HeAvailabilityQuote q_emerg;
    rc = he_bookings_evaluate_quote(db, created_hall.id, "2026-12-21", "17:30", "19:30", 0, fixed_now_utc, &q_emerg);
    ASSERT_TRUE(rc == 200 && q_emerg.available && q_emerg.is_emergency && q_emerg.emergency_enabled &&
                q_emerg.normal_price == 170.0 && q_emerg.emergency_charge == 2000.0 && q_emerg.total_price == 2170.0,
                "<=24h IST booking triggers Emergency Booking with single surcharge applied");

    /* C. Unacknowledged emergency booking rejected with 400 */
    HeBooking b_em;
    rc = he_bookings_create_at(db, member.id, created_hall.id, "Urgent Town Meeting", "Meeting",
                               40, "2026-12-21", "10:00", "12:00", "", false, fixed_now_utc,
                               &b_em, err, sizeof(err));
    ASSERT_TRUE(rc == 400, "Emergency booking without customer acknowledgment rejected with 400");

    /* D. Acknowledged emergency booking succeeds and persists breakdown in SQLite */
    rc = he_bookings_create_at(db, member.id, created_hall.id, "Urgent Town Meeting", "Meeting",
                               40, "2026-12-21", "10:00", "12:00", "Urgent chairs", true, fixed_now_utc,
                               &b_em, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && b_em.is_emergency == 1 && b_em.base_price == 170.0 &&
                b_em.emergency_charge == 2000.0 && b_em.total_price == 2170.0,
                "Emergency booking stores is_emergency, base_price, emergency_charge, and total_price");

    /* E. Past IST event time rejected */
    HeBooking b_past;
    rc = he_bookings_create_at(db, member.id, created_hall.id, "Past Slot", "Meeting",
                               20, "2026-12-20", "17:00", "18:00", "", true, fixed_now_utc,
                               &b_past, err, sizeof(err));
    ASSERT_TRUE(rc == 400, "Past IST event start time rejected with 400");

    /* F. Admin updates charge to ₹3500; invalid negative charge rejected */
    rc = he_emergency_settings_update(db, true, -100.0, &es, err, sizeof(err));
    ASSERT_TRUE(rc == 400, "Negative emergency charge rejected with 400");

    rc = he_emergency_settings_update(db, true, 3500.0, &es, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && es.emergency_charge == 3500.0, "Admin updates emergency charge to 3500");

    HeBooking b_em2;
    rc = he_bookings_create_at(db, member.id, created_hall.id, "Second Urgent Session", "Meeting",
                               30, "2026-12-21", "13:00", "15:00", "", true, fixed_now_utc,
                               &b_em2, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && b_em2.emergency_charge == 3500.0 && b_em2.total_price == 3670.0,
                "Subsequent emergency booking uses updated ₹3500 surcharge");

    HeBooking b_em_reloaded;
    ASSERT_TRUE(he_bookings_get_by_id(db, b_em.id, &b_em_reloaded) && b_em_reloaded.emergency_charge == 2000.0,
                "Earlier emergency booking retains historical ₹2000 charge");

    /* G. Admin disables Emergency Booking -> <=24h rejected, >24h normal allowed */
    rc = he_emergency_settings_update(db, false, 3500.0, &es, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && es.is_enabled == 0, "Admin disables Emergency Booking");

    rc = he_bookings_create_at(db, member.id, created_hall.id, "Blocked Emergency", "Meeting",
                               20, "2026-12-21", "15:00", "17:00", "", true, fixed_now_utc,
                               &b_past, err, sizeof(err));
    ASSERT_TRUE(rc == 400, "Within-24h booking rejected when Emergency Booking is disabled");

    HeBooking b_norm_after_disable;
    rc = he_bookings_create_at(db, member.id, created_hall.id, "Future Normal Event", "Meeting",
                               20, "2026-12-23", "10:00", "12:00", "", false, fixed_now_utc,
                               &b_norm_after_disable, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && b_norm_after_disable.is_emergency == 0 && b_norm_after_disable.emergency_charge == 0.0,
                "Normal >24h booking still succeeds when Emergency Booking is disabled");

    /* H. Filtered admin emergency query & stats */
    HeStrBuf em_json;
    he_strbuf_init(&em_json, 2048);
    ASSERT_TRUE(he_bookings_list_all_filtered_json(db, "", 0, 1, &em_json) &&
                strstr(em_json.data, "Urgent Town Meeting") != NULL &&
                strstr(em_json.data, "Future Normal Event") == NULL,
                "Emergency-only filter returns only emergency bookings");
    he_strbuf_free(&em_json);

    rc = he_bookings_admin_decide(db, b_em.id, "Approved", "Priority clearance", &b_em_reloaded, err, sizeof(err));
    ASSERT_TRUE(rc == 200, "Admin approves emergency booking");
    ASSERT_TRUE(he_admin_get_stats(db, &stats) && stats.emergency_bookings == 2 && stats.emergency_revenue == 2000.0,
                "Dashboard stats tally emergency bookings and approved emergency surcharge revenue");

    printf("[10/10] Testing Hall Owner Portal, PBKDF2 login & strict single-hall isolation...\n");
    HeHall h1, h2;
    ASSERT_TRUE(he_halls_get_by_id(db, 1, &h1) && strcmp(h1.hall_code, "HALL001") == 0,
                "Seeded hall 1 assigned hall_code HALL001");
    ASSERT_TRUE(he_halls_get_by_id(db, 2, &h2) && strcmp(h2.hall_code, "HALL002") == 0,
                "Seeded hall 2 assigned hall_code HALL002");

    HeHallOwner ow1, ow2;
    rc = he_owners_create_or_assign(db, 1, "HALL001", "Arjun Mehta", "arjun@hall1.org",
                                    "+91-98450-11111", "OwnerOne#2026", &ow1, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && ow1.hall_id == 1 && strcmp(ow1.hall_code, "HALL001") == 0,
                "Admin creates Hall Owner 1 for HALL001");

    rc = he_owners_create_or_assign(db, 2, "HALL002", "Priya Nair", "priya@hall2.org",
                                    "+91-98450-22222", "OwnerTwo#2026", &ow2, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && ow2.hall_id == 2 && strcmp(ow2.hall_code, "HALL002") == 0,
                "Admin creates Hall Owner 2 for HALL002");

    char ow1_tok[HE_MAX_TOKEN] = {0}, ow2_tok[HE_MAX_TOKEN] = {0}, ow_bad_tok[HE_MAX_TOKEN] = {0};
    HeHallOwner ow_ver;
    rc = he_owners_login(db, "hall001", "WrongPass!", ow_bad_tok, sizeof(ow_bad_tok),
                         &ow_ver, NULL, err, sizeof(err));
    ASSERT_TRUE(rc == 401 && ow_bad_tok[0] == '\0', "Owner login rejects wrong password with 401");

    rc = he_owners_login(db, "hall001", "OwnerOne#2026", ow1_tok, sizeof(ow1_tok),
                         &ow_ver, NULL, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && ow_ver.hall_id == 1 && strcmp(ow_ver.hall_code, "HALL001") == 0,
                "Owner 1 login succeeds (case-insensitive Hall ID)");

    rc = he_owners_login(db, "HALL002", "OwnerTwo#2026", ow2_tok, sizeof(ow2_tok),
                         &ow_ver, NULL, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && ow_ver.hall_id == 2 && strcmp(ow_ver.hall_code, "HALL002") == 0,
                "Owner 2 login succeeds");

    /* Session isolation: owner token must NEVER authenticate as a customer/admin */
    ASSERT_TRUE(!he_users_verify_token(db, ow1_tok, &verified),
                "OwnerSessions token rejected by customer/admin session verifier");
    ASSERT_TRUE(he_owners_verify_token(db, ow1_tok, &ow_ver) && ow_ver.hall_id == 1,
                "OwnerSessions token verifies Owner 1 and HALL001");
    ASSERT_TRUE(he_owners_verify_hall_access(db, ow1.id, 1),
                "Owner 1 allowed access to HALL001");
    ASSERT_TRUE(!he_owners_verify_hall_access(db, ow1.id, 2),
                "Owner 1 denied access to HALL002");

    /* Distinct bookings on HALL001 and HALL002 */
    HeBooking b_h1, b_h2;
    rc = he_bookings_create(db, member.id, 1, "HALL001 Exclusive Gala", "Reception",
                            100, "2027-01-24", "10:00", "12:00", "Decor set", &b_h1, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && strcmp(b_h1.hall_code, "HALL001") == 0 &&
                strcmp(b_h1.payment_status, "Pending") == 0,
                "Booking on HALL001 carries hall_code and default payment_status");

    rc = he_bookings_create(db, member.id, 2, "HALL002 Exclusive Seminar", "Seminar",
                            40, "2027-01-24", "14:00", "16:00", "Projector", &b_h2, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && strcmp(b_h2.hall_code, "HALL002") == 0,
                "Booking on HALL002 created");

    /* Strict booking visibility isolation */
    HeStrBuf ow_json;
    he_strbuf_init(&ow_json, 4096);
    rc = he_owners_list_bookings_json(db, 1, "all", "", "", "", "", &ow_json, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(ow_json.data, "HALL001 Exclusive Gala") != NULL &&
                strstr(ow_json.data, "HALL002 Exclusive Seminar") == NULL,
                "Owner 1 sees ONLY HALL001 bookings");
    he_strbuf_free(&ow_json);

    he_strbuf_init(&ow_json, 4096);
    rc = he_owners_list_bookings_json(db, 2, "all", "", "", "", "", &ow_json, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(ow_json.data, "HALL002 Exclusive Seminar") != NULL &&
                strstr(ow_json.data, "HALL001 Exclusive Gala") == NULL,
                "Owner 2 sees ONLY HALL002 bookings");
    he_strbuf_free(&ow_json);

    /* Specific date, daily, weekly, monthly, and search filters */
    he_strbuf_init(&ow_json, 4096);
    rc = he_owners_list_bookings_json(db, 1, "daily", "2027-01-24", "", "", "", &ow_json, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(ow_json.data, "HALL001 Exclusive Gala") != NULL,
                "Owner daily filter returns matching event");
    he_strbuf_free(&ow_json);

    he_strbuf_init(&ow_json, 4096);
    rc = he_owners_list_bookings_json(db, 1, "weekly", "2027-01-23", "", "", "", &ow_json, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(ow_json.data, "HALL001 Exclusive Gala") != NULL,
                "Owner weekly filter returns matching event");
    he_strbuf_free(&ow_json);

    he_strbuf_init(&ow_json, 4096);
    rc = he_owners_list_bookings_json(db, 1, "monthly", "2027-01-01", "", "", "", &ow_json, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(ow_json.data, "HALL001 Exclusive Gala") != NULL,
                "Owner monthly filter returns matching event");
    he_strbuf_free(&ow_json);

    he_strbuf_init(&ow_json, 4096);
    rc = he_owners_list_bookings_json(db, 1, "all", "", "2027-01-24", "", b_h1.booking_code, &ow_json, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strstr(ow_json.data, "HALL001 Exclusive Gala") != NULL,
                "Owner search by exact booking code returns matching booking");
    he_strbuf_free(&ow_json);

    /* Cross-hall mutation attempts MUST fail with 403 */
    HeBooking dummy_b;
    rc = he_owners_decide_booking(db, 1, b_h2.id, "Approved", "Cross-hall attempt", &dummy_b, err, sizeof(err));
    ASSERT_TRUE(rc == 403, "Owner 1 cannot approve HALL002 booking (403)");
    rc = he_owners_update_payment_status(db, 1, b_h2.id, "Paid", &dummy_b, err, sizeof(err));
    ASSERT_TRUE(rc == 403, "Owner 1 cannot change payment status on HALL002 booking (403)");

    /* Own-hall decision & payment status update succeed */
    rc = he_owners_decide_booking(db, 1, b_h1.id, "Approved", "Ready for setup", &dummy_b, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(dummy_b.status, "Approved") == 0,
                "Owner 1 approves own HALL001 booking");
    rc = he_owners_update_payment_status(db, 1, b_h1.id, "Paid", &dummy_b, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(dummy_b.payment_status, "Paid") == 0,
                "Owner 1 updates payment status on HALL001 booking");

    /* Owner deactivation immediately revokes token & blocks login */
    rc = he_owners_set_active(db, ow2.id, 0, err, sizeof(err));
    ASSERT_TRUE(rc == 200, "Admin deactivates Owner 2");
    ASSERT_TRUE(!he_owners_verify_token(db, ow2_tok, &ow_ver),
                "Deactivated Owner 2 session token immediately revoked");
    rc = he_owners_login(db, "HALL002", "OwnerTwo#2026", ow_bad_tok, sizeof(ow_bad_tok),
                         &ow_ver, NULL, err, sizeof(err));
    ASSERT_TRUE(rc == 403, "Deactivated Owner 2 login blocked with 403");

    /* Owner logout revokes OwnerSessions token */
    ASSERT_TRUE(he_owners_logout(db, ow1_tok), "Owner 1 logout succeeds");
    ASSERT_TRUE(!he_owners_verify_token(db, ow1_tok, &ow_ver), "Logged out Owner 1 token invalid");

    /* ------------------------------------------------------------------ */
    printf("[11/11] Testing Hall Rating & Review System...\n");
    /* Re-activate Owner 2 for cross-hall review response testing */
    ASSERT_TRUE(he_owners_set_active(db, ow2.id, 1, err, sizeof(err)) == 200,
                "Admin re-activates Owner 2 for review tests");

    /* Register a second customer account */
    HeUser member2;
    char member2_tok[128] = {0};
    rc = he_users_register(db, "Kiran Rao", "kiran.rao@example.org", "+91-98450-33333",
                           "Community Arts Circle", "MemberTwo#2026",
                           member2_tok, sizeof(member2_tok), &member2, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Second customer registered for review authorization tests");

    /* Seed past Approved, future Approved, Pending, Rejected, Cancelled bookings directly */
    const char *seed_rev_bks =
        "INSERT INTO Bookings (booking_code, hall_id, user_id, event_title, event_type, attendees,"
        "  booking_date, start_time, end_time, base_price, emergency_charge, total_price, status)"
        " VALUES "
        "('HE-REV-PAST1', 1, 2, 'Past Gala 1', 'Reception', 80, '2026-10-10', '10:00', '13:00', 3600, 0, 3600, 'Approved'),"
        "('HE-REV-PAST2', 1, 3, 'Past Cultural 2', 'Cultural Performance', 100, '2026-10-15', '14:00', '17:00', 3600, 0, 3600, 'Approved'),"
        "('HE-REV-PASTH2', 2, 2, 'Past Hall2 Workshop', 'Workshop', 30, '2026-10-18', '09:00', '12:00', 1800, 0, 1800, 'Approved'),"
        "('HE-REV-PEND', 1, 2, 'Past Pending', 'Meeting', 20, '2026-10-12', '10:00', '12:00', 2400, 0, 2400, 'Pending'),"
        "('HE-REV-REJ', 1, 2, 'Past Rejected', 'Meeting', 20, '2026-10-13', '10:00', '12:00', 2400, 0, 2400, 'Rejected'),"
        "('HE-REV-CAN', 1, 2, 'Past Cancelled', 'Meeting', 20, '2026-10-14', '10:00', '12:00', 2400, 0, 2400, 'Cancelled'),"
        "('HE-REV-FUT', 1, 2, 'Future Approved', 'Reception', 50, '2027-02-01', '10:00', '12:00', 2400, 0, 2400, 'Approved');";
    ASSERT_TRUE(sqlite3_exec(db, seed_rev_bks, NULL, NULL, NULL) == SQLITE_OK,
                "Seed bookings for review eligibility tests");

    int id_past1 = 0, id_past2 = 0, id_pasth2 = 0, id_pend = 0, id_rej = 0, id_can = 0, id_fut = 0;
    {
        sqlite3_stmt *q = NULL;
        const char *codes[] = {"HE-REV-PAST1", "HE-REV-PAST2", "HE-REV-PASTH2",
                               "HE-REV-PEND", "HE-REV-REJ", "HE-REV-CAN", "HE-REV-FUT"};
        int *targets[] = {&id_past1, &id_past2, &id_pasth2, &id_pend, &id_rej, &id_can, &id_fut};
        ASSERT_TRUE(sqlite3_prepare_v2(db, "SELECT id, user_id FROM Bookings WHERE booking_code = ?1;",
                                       -1, &q, NULL) == SQLITE_OK, "Prepare booking lookup");
        for (int i = 0; i < 7; i++) {
            sqlite3_reset(q);
            sqlite3_bind_text(q, 1, codes[i], -1, SQLITE_STATIC);
            ASSERT_TRUE(sqlite3_step(q) == SQLITE_ROW, "Found seeded booking");
            *targets[i] = sqlite3_column_int(q, 0);
        }
        sqlite3_finalize(q);
    }

    /* Resolve real user IDs for member, member2, admin */
    int uid_m1 = member.id, uid_m2 = member2.id;
    {
        sqlite3_stmt *u = NULL;
        ASSERT_TRUE(sqlite3_prepare_v2(db, "UPDATE Bookings SET user_id = ?1 WHERE booking_code IN ('HE-REV-PAST1','HE-REV-PASTH2','HE-REV-PEND','HE-REV-REJ','HE-REV-CAN','HE-REV-FUT');", -1, &u, NULL) == SQLITE_OK, "Prepare u1 update");
        sqlite3_bind_int(u, 1, uid_m1);
        ASSERT_TRUE(sqlite3_step(u) == SQLITE_DONE, "Assign member1 bookings");
        sqlite3_finalize(u);

        ASSERT_TRUE(sqlite3_prepare_v2(db, "UPDATE Bookings SET user_id = ?1 WHERE booking_code = 'HE-REV-PAST2';", -1, &u, NULL) == SQLITE_OK, "Prepare u2 update");
        sqlite3_bind_int(u, 1, uid_m2);
        ASSERT_TRUE(sqlite3_step(u) == SQLITE_DONE, "Assign member2 booking");
        sqlite3_finalize(u);
    }

    time_t now_fixed = 1798588800; /* 2026-12-30T00:00:00Z */
    HeHallReview rv1, rv2, rv_h2, rv_tmp;
    HeRatingSummary rsum;

    /* 1. Invalid rating values rejected (400) */
    ASSERT_TRUE(he_reviews_create_at(db, uid_m1, id_past1, 0, "Bad", now_fixed, &rv_tmp, err, sizeof(err)) == 400,
                "Rating 0 rejected with 400");
    ASSERT_TRUE(he_reviews_create_at(db, uid_m1, id_past1, 6, "Bad", now_fixed, &rv_tmp, err, sizeof(err)) == 400,
                "Rating 6 rejected with 400");

    /* 2. Ineligible bookings rejected (Pending, Rejected, Cancelled, Future) */
    ASSERT_TRUE(he_reviews_create_at(db, uid_m1, id_pend, 5, "Pending", now_fixed, &rv_tmp, err, sizeof(err)) == 400,
                "Pending booking cannot be reviewed (400)");
    ASSERT_TRUE(he_reviews_create_at(db, uid_m1, id_rej, 5, "Rejected", now_fixed, &rv_tmp, err, sizeof(err)) == 400,
                "Rejected booking cannot be reviewed (400)");
    ASSERT_TRUE(he_reviews_create_at(db, uid_m1, id_can, 5, "Cancelled", now_fixed, &rv_tmp, err, sizeof(err)) == 400,
                "Cancelled booking cannot be reviewed (400)");
    ASSERT_TRUE(he_reviews_create_at(db, uid_m1, id_fut, 5, "Future", now_fixed, &rv_tmp, err, sizeof(err)) == 400,
                "Future Approved booking cannot be reviewed (400)");

    /* 3. Another customer cannot review someone else's booking (403) */
    ASSERT_TRUE(he_reviews_create_at(db, uid_m2, id_past1, 1, "Fake", now_fixed, &rv_tmp, err, sizeof(err)) == 403,
                "Customer 2 blocked from reviewing Customer 1 booking (403)");

    /* 4. Eligible customer submits 5-star review -> avg 5.0, count 1 */
    rc = he_reviews_create_at(db, uid_m1, id_past1, 5, "Excellent acoustics and clean stage.",
                              now_fixed, &rv1, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && rv1.rating == 5 && rv1.hall_id == 1,
                "Eligible completed booking review submitted (201)");
    ASSERT_TRUE(he_reviews_get_hall_summary(db, 1, &rsum) && rsum.review_count == 1 &&
                rsum.avg_rating > 4.99 && rsum.star_counts[5] == 1,
                "Hall 1 rating summary updated to 5.0 (1 review)");

    /* 5. Duplicate review for same booking rejected (409) */
    ASSERT_TRUE(he_reviews_create_at(db, uid_m1, id_past1, 4, "Dup", now_fixed, &rv_tmp, err, sizeof(err)) == 409,
                "Duplicate review for same booking rejected (409)");

    /* 6. Second customer submits 3-star review on Hall 1 -> avg 4.0, count 2 */
    rc = he_reviews_create_at(db, uid_m2, id_past2, 3, "Good space, parking could be smoother.",
                              now_fixed, &rv2, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Second customer submits review for Hall 1");
    ASSERT_TRUE(he_reviews_get_hall_summary(db, 1, &rsum) && rsum.review_count == 2 &&
                rsum.avg_rating > 3.99 && rsum.avg_rating < 4.01 &&
                rsum.star_counts[5] == 1 && rsum.star_counts[3] == 1,
                "Hall 1 rating summary updated to 4.0 (2 reviews)");

    /* 7. Customer 1 submits 2-star review on Hall 2 */
    rc = he_reviews_create_at(db, uid_m1, id_pasth2, 2, "Needs better ventilation.",
                              now_fixed, &rv_h2, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && rv_h2.hall_id == 2, "Hall 2 review submitted");

    /* 8. Unauthorized edit / delete blocked (403) */
    ASSERT_TRUE(he_reviews_update(db, uid_m2, rv1.id, 1, "Hijack", &rv_tmp, err, sizeof(err)) == 403,
                "Customer 2 blocked from editing Customer 1 review (403)");
    {
        int hid_out = 0;
        ASSERT_TRUE(he_reviews_delete(db, uid_m2, rv1.id, &hid_out, err, sizeof(err)) == 403,
                    "Customer 2 blocked from deleting Customer 1 review (403)");
    }

    /* 9. Search min_rating=4 and rating sort modes */
    HeHallSearchParams rsp;
    memset(&rsp, 0, sizeof(rsp));
    rsp.min_rating = 4.0;
    strcpy(rsp.sort, "rating_desc");
    rsp.page = 1;
    rsp.limit = 10;
    HeStrBuf sr_json;
    he_strbuf_init(&sr_json, 4096);
    ASSERT_TRUE(he_halls_search_json(db, &rsp, &sr_json, err, sizeof(err)) == 200,
                "Search with min_rating=4 succeeds");
    ASSERT_TRUE(strstr(sr_json.data, "HALL001") != NULL &&
                strstr(sr_json.data, "HALL002") == NULL,
                "min_rating=4 includes HALL001 (4.0) and excludes HALL002 (2.0)");
    he_strbuf_free(&sr_json);

    /* 10. Hall Owner isolation & response */
    HeStrBuf rv_ow_json;
    he_strbuf_init(&rv_ow_json, 4096);
    ASSERT_TRUE(he_reviews_list_owner_json(db, 1, &rv_ow_json, err, sizeof(err)) == 200 &&
                strstr(rv_ow_json.data, "Excellent acoustics") != NULL &&
                strstr(rv_ow_json.data, "Needs better ventilation") == NULL,
                "Owner 1 sees ONLY HALL001 reviews");
    he_strbuf_free(&rv_ow_json);

    ASSERT_TRUE(he_reviews_owner_respond(db, 2, rv1.id, "Cross-hall response", &rv_tmp, err, sizeof(err)) == 403,
                "Owner 2 blocked from responding to HALL001 review (403)");
    ASSERT_TRUE(he_reviews_owner_respond(db, 1, rv1.id, "Thank you for celebrating with us!", &rv_tmp, err, sizeof(err)) == 200 &&
                strcmp(rv_tmp.owner_response, "Thank you for celebrating with us!") == 0,
                "Owner 1 posts official response to HALL001 review");

    /* 11. Admin moderation (requires reason for Hide/Remove) & visibility exclusion from avg */
    ASSERT_TRUE(he_reviews_admin_moderate(db, rv2.id, "Hidden", "", &rv_tmp, err, sizeof(err)) == 400,
                "Admin hiding review without reason rejected (400)");
    ASSERT_TRUE(he_reviews_admin_moderate(db, rv2.id, "Hidden", "Pending verification", &rv_tmp, err, sizeof(err)) == 200,
                "Admin hides review with recorded reason");
    ASSERT_TRUE(he_reviews_get_hall_summary(db, 1, &rsum) && rsum.review_count == 1 &&
                rsum.avg_rating > 4.99,
                "Hidden review excluded from public average (back to 5.0)");
    ASSERT_TRUE(he_reviews_admin_moderate(db, rv2.id, "Visible", "Verified genuine", &rv_tmp, err, sizeof(err)) == 200,
                "Admin restores hidden review");
    ASSERT_TRUE(he_reviews_get_hall_summary(db, 1, &rsum) && rsum.review_count == 2 &&
                rsum.avg_rating > 3.99 && rsum.avg_rating < 4.01,
                "Restored review included in average (4.0)");

    /* 12. Edit & Delete update averages accurately */
    ASSERT_TRUE(he_reviews_update(db, uid_m2, rv2.id, 5, "Updated after follow-up!", &rv_tmp, err, sizeof(err)) == 200,
                "Customer 2 edits review rating from 3 to 5");
    ASSERT_TRUE(he_reviews_get_hall_summary(db, 1, &rsum) && rsum.review_count == 2 &&
                rsum.avg_rating > 4.99,
                "Hall 1 average recalculated to 5.0 after edit");
    {
        int hid_out = 0;
        ASSERT_TRUE(he_reviews_delete(db, uid_m2, rv2.id, &hid_out, err, sizeof(err)) == 200 && hid_out == 1,
                    "Customer 2 deletes own review");
    }
    ASSERT_TRUE(he_reviews_get_hall_summary(db, 1, &rsum) && rsum.review_count == 1,
                "Hall 1 count recalculated to 1 after delete");

    he_db_close(db);
    unlink(test_db);
    (void)system("rm -rf build/test_uploads");
    printf("ALL C MODULE TESTS PASSED SUCCESSFULLY.\n");
    return 0;
}
