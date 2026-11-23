#include "common.h"
#include "security.h"
#include "db.h"
#include "users.h"
#include "halls.h"
#include "bookings.h"
#include "maintenance.h"
#include "admin.h"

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
    unlink(test_db);

    sqlite3 *db = NULL;
    ASSERT_TRUE(he_db_init(&db, test_db), "SQLite DB initialization should succeed");

    printf("[1/6] Testing PBKDF2-HMAC-SHA256 password hashing & validators...\n");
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

    printf("[2/6] Testing initial admin claim, user registration & session tokens...\n");
    bool has_admin = true;
    ASSERT_TRUE(he_users_has_admin(db, &has_admin) && !has_admin, "Initially no admin exists");

    char admin_tok[HE_MAX_TOKEN] = {0}, err[256] = {0};
    HeUser admin_user;
    int rc = he_users_setup_initial_admin(db, "Civic Admin", "admin@hallease.local", "+1-555-0001",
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
    rc = he_users_register(db, "Maya Lin", "maya@neighborhood.org", "+1-555-0199", "Arts Guild",
                           "MemberPass123", user_tok, sizeof(user_tok), &member, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Member registration succeeds");
    HeUser verified;
    ASSERT_TRUE(he_users_verify_token(db, user_tok, &verified) && verified.id == member.id,
                "Bearer token verifies user identity");

    printf("[3/6] Testing hall management CRUD & search...\n");
    HeHall new_hall;
    memset(&new_hall, 0, sizeof(new_hall));
    he_strlcpy(new_hall.name, "Riverfront Studio Annex", sizeof(new_hall.name));
    he_strlcpy(new_hall.location, "Riverfront District", sizeof(new_hall.location));
    new_hall.capacity = 90;
    new_hall.price_per_hour = 85.0;
    new_hall.latitude = 45.520200;
    new_hall.longitude = -122.674200;
    he_strlcpy(new_hall.description, "Intimate riverfront meeting annex.", sizeof(new_hall.description));
    he_strlcpy(new_hall.facilities, "Projector, Wi-Fi, Kitchenette", sizeof(new_hall.facilities));
    he_strlcpy(new_hall.status, "Available", sizeof(new_hall.status));

    HeHall created_hall;
    rc = he_halls_create(db, &new_hall, &created_hall, err, sizeof(err));
    ASSERT_TRUE(rc == 201 && created_hall.id > 0, "Hall creation succeeds");
    ASSERT_TRUE(created_hall.latitude > 45.5 && created_hall.longitude < -122.6, "Hall coordinates persisted");

    HeStrBuf halls_json;
    he_strbuf_init(&halls_json, 1024);
    ASSERT_TRUE(he_halls_list_json(db, "Riverfront", "", 50, 100.0, "Available", &halls_json),
                "Hall search query succeeds");
    ASSERT_TRUE(strstr(halls_json.data, "Riverfront Studio Annex") != NULL, "Search returns new hall");
    he_strbuf_free(&halls_json);

    printf("[4/6] Testing booking creation, server pricing & double-booking prevention...\n");
    HeBooking b1;
    rc = he_bookings_create(db, member.id, created_hall.id, "Neighborhood Design Meetup",
                            "Workshop", 60, "2026-12-22", "10:00", "13:00",
                            "Need chairs in U-shape.", &b1, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "First booking succeeds");
    ASSERT_TRUE(b1.total_price == 255.0, "Server calculates 3 hours * $85 = $255");

    /* Overlapping slot on same hall & date must fail with 409 */
    HeBooking b_conflict;
    rc = he_bookings_create(db, member.id, created_hall.id, "Overlapping Session",
                            "Meeting", 30, "2026-12-22", "12:00", "15:00",
                            "", &b_conflict, err, sizeof(err));
    ASSERT_TRUE(rc == 409, "Overlapping booking rejected with 409 Conflict");

    /* Adjacent non-overlapping slot must succeed */
    HeBooking b2;
    rc = he_bookings_create(db, member.id, created_hall.id, "Afternoon Book Club",
                            "Community Gathering", 40, "2026-12-22", "13:00", "15:00",
                            "", &b2, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Adjacent non-overlapping slot succeeds");

    printf("[5/6] Testing admin approval, confirmation codes & maintenance blocking...\n");
    HeBooking b1_approved;
    rc = he_bookings_admin_decide(db, b1.id, "Approved", "Approved for morning slot.",
                                  &b1_approved, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(b1_approved.status, "Approved") == 0, "Booking approved");
    ASSERT_TRUE(strncmp(b1_approved.confirmation_code, "CONF-", 5) == 0, "Confirmation code issued");

    /* Scheduling maintenance on same day as Approved booking must fail with 409 */
    HeMaintenance m_conflict;
    rc = he_maintenance_create(db, created_hall.id, "Floor Waxing", "Annual waxing",
                               "2026-12-22", "2026-12-23", admin_user.id,
                               &m_conflict, err, sizeof(err));
    ASSERT_TRUE(rc == 409, "Maintenance overlapping approved booking rejected");

    /* Scheduling maintenance on clear dates succeeds and blocks bookings on those dates */
    HeMaintenance m_ok;
    rc = he_maintenance_create(db, created_hall.id, "Lighting Upgrade", "LED retrofit",
                               "2026-12-26", "2026-12-27", admin_user.id,
                               &m_ok, err, sizeof(err));
    ASSERT_TRUE(rc == 201, "Maintenance on clear dates succeeds");

    rc = he_bookings_create(db, member.id, created_hall.id, "Blocked Holiday Party",
                            "Party", 50, "2026-12-26", "14:00", "17:00",
                            "", &b_conflict, err, sizeof(err));
    ASSERT_TRUE(rc == 409, "Booking during scheduled maintenance rejected with 409");

    printf("[6/6] Testing cancellation, logout & admin dashboard stats...\n");
    HeBooking b2_cancelled;
    rc = he_bookings_cancel(db, b2.id, member.id, false, &b2_cancelled, err, sizeof(err));
    ASSERT_TRUE(rc == 200 && strcmp(b2_cancelled.status, "Cancelled") == 0, "Owner cancellation succeeds");

    HeDashboardStats stats;
    ASSERT_TRUE(he_admin_get_stats(db, &stats), "Admin stats query succeeds");
    ASSERT_TRUE(stats.total_halls == 6, "Total halls equals 5 seeded + 1 created");
    ASSERT_TRUE(stats.approved_bookings >= 3, "Approved bookings tallied accurately");

    ASSERT_TRUE(he_users_logout(db, user_tok), "Logout revokes session token");
    ASSERT_TRUE(!he_users_verify_token(db, user_tok, &verified), "Revoked token no longer valid");

    he_db_close(db);
    unlink(test_db);
    printf("ALL C MODULE TESTS PASSED SUCCESSFULLY.\n");
    return 0;
}
