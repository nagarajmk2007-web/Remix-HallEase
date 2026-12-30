#!/bin/sh
set -e

PORT=3099
DB_FILE="build/e2e_hallease.db"
UPLOAD_DIR="build/e2e_uploads"
USER_COOKIES="/tmp/e2e_user.cookies"
ADMIN_COOKIES="/tmp/e2e_admin.cookies"
rm -f "$DB_FILE" "$USER_COOKIES" "$ADMIN_COOKIES"
rm -rf "$UPLOAD_DIR"

make all >/dev/null
./node_modules/.bin/vite build >/dev/null
./build/hallease_server --port "$PORT" --db "$DB_FILE" --upload-dir "$UPLOAD_DIR" --webroot dist >/tmp/hallease_e2e.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true; rm -f "$DB_FILE" "$USER_COOKIES" "$ADMIN_COOKIES" /tmp/e2e_good.png /tmp/e2e_rep.jpg /tmp/e2e_bad.png; rm -rf "$UPLOAD_DIR"' EXIT

sleep 1

BASE="http://127.0.0.1:$PORT"

echo "[E2E 1/9] Checking React frontend bundle, SPA entry routes & static assets..."
for ROUTE in "/" "/home" "/halls" "/search" "/hall/1" "/login" "/register" "/admin/login" "/my-bookings" "/profile" "/my-account" "/admin" "/admin/halls"; do
  RCODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$ROUTE")
  [ "$RCODE" = "200" ] || { echo "Expected 200 on $ROUTE, got $RCODE"; exit 1; }
done
INDEX_HTML=$(curl -fsS "$BASE/")
printf '%s' "$INDEX_HTML" | grep -q "HallEase"
printf '%s' "$INDEX_HTML" | grep -q '<div id="root"></div>'
curl -fsS -o /dev/null -w "%{http_code}\n" "$BASE/favicon.ico" | grep -q "200"
curl -fsS -o /dev/null -w "%{http_code}\n" "$BASE/src/assets/images/hall_grand_civic_1795424377085.jpg" | grep -q "200"

echo "[E2E 2/9] Checking health, auth status & mandatory API authentication..."
curl -fsS "$BASE/api/health" | grep -q '"status":"ok"'
curl -fsS "$BASE/api/auth/status" | grep -q '"admin_exists":false'
curl -fsS "$BASE/api/auth/status" | grep -q '"user":null'

# Unauthenticated API callers must be rejected with 401 across ALL hall/booking/admin routes
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/halls")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/halls/search")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/halls/suggestions?q=Grand")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/halls/filter-options")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/halls/1")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/halls/1/photos")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/halls/1/calendar?month=2026-12")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/halls/1/availability?date=2026-12-20&start=10:00&end=12:00")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/bookings" -H "Content-Type: application/json" -d '{"hall_id":1}')" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/bookings/my")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/auth/me")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/admin/dashboard")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/maintenance")" = "401" ]

echo "[E2E 3/10] Initializing admin, testing dedicated Admin Login & registering community member..."
ADM_RES=$(curl -fsS -c "$ADMIN_COOKIES" -X POST "$BASE/api/auth/setup-admin" \
  -H "Content-Type: application/json" \
  -d '{"full_name":"Civic Admin","email":"admin@civic.org","phone":"555-0100","password":"HallEase.@123"}')
ADM_TOK=$(printf '%s' "$ADM_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")

# Dedicated Admin Login endpoint verification
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/auth/admin/login" -H "Content-Type: application/json" -d '{"email":"admin@civic.org","password":"WrongPassword!"}')" = "401" ]
ADM_LOGIN_RES=$(curl -fsS -c "$ADMIN_COOKIES" -X POST "$BASE/api/auth/admin/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@civic.org","password":"HallEase.@123"}')
printf '%s' "$ADM_LOGIN_RES" | grep -q '"role":"admin"'
ADM_TOK=$(printf '%s' "$ADM_LOGIN_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
grep -q 'he_session' "$ADMIN_COOKIES"
curl -fsS -b "$ADMIN_COOKIES" "$BASE/api/admin/dashboard" | grep -q '"admin_profile":'

# Forgot password guidance validation
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/auth/admin/forgot-password" -H "Content-Type: application/json" -d '{"email":"bad-email"}')" = "400" ]
curl -fsS -X POST "$BASE/api/auth/admin/forgot-password" -H "Content-Type: application/json" -d '{"email":"admin@civic.org"}' | grep -q '"ok":true'

USR_RES=$(curl -fsS -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"full_name":"Jordan Patel","email":"jordan@community.org","phone":"555-0155","organization":"Civic Choir","password":"UserPass#123"}')
USR_TOK=$(printf '%s' "$USR_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")

echo "[E2E 4/9] Verifying hall photo multipart upload, replace, cover, auth-protected serving & deletion..."
python3 - << 'PY'
with open('/tmp/e2e_good.png', 'wb') as f:
    f.write(b'\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01')
with open('/tmp/e2e_rep.jpg', 'wb') as f:
    f.write(b'\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01')
with open('/tmp/e2e_bad.png', 'wb') as f:
    f.write(b'NOT_A_REAL_PNG_FILE_PAYLOAD')
PY

BAD_UP=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/halls/1/photos" \
  -H "Authorization: Bearer $ADM_TOK" \
  -F "photos=@/tmp/e2e_bad.png")
[ "$BAD_UP" = "400" ]

UP_RES=$(curl -fsS -X POST "$BASE/api/halls/1/photos" \
  -H "Authorization: Bearer $ADM_TOK" \
  -F "caption=Evening Stage Lighting" \
  -F "photos=@/tmp/e2e_good.png")
PHOTO_ID=$(printf '%s' "$UP_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['uploaded'][0]['id'])")
PHOTO_URL=$(printf '%s' "$UP_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['uploaded'][0]['file_path'])")

# Uploaded hall photos require authentication too
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE$PHOTO_URL")" = "401" ]
curl -fsS -H "Authorization: Bearer $USR_TOK" -o /dev/null -w "%{http_code}\n" "$BASE$PHOTO_URL" | grep -q "200"

curl -fsS -X POST "$BASE/api/halls/1/photos/$PHOTO_ID/cover" \
  -H "Authorization: Bearer $ADM_TOK" -d '{}' | grep -q '"is_cover":true'

REP_RES=$(curl -fsS -X POST "$BASE/api/halls/1/photos/$PHOTO_ID/replace" \
  -H "Authorization: Bearer $ADM_TOK" \
  -F "photo=@/tmp/e2e_rep.jpg")
REP_URL=$(printf '%s' "$REP_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['photo']['file_path'])")
curl -fsS -H "Authorization: Bearer $ADM_TOK" -o /dev/null -w "%{http_code}\n" "$BASE$REP_URL" | grep -q "200"

curl -fsS -X DELETE "$BASE/api/halls/1/photos/$PHOTO_ID" \
  -H "Authorization: Bearer $ADM_TOK" | grep -q '"ok":true'

echo "[E2E 5/9] Verifying hall structured location update & booking conflict prevention..."
curl -fsS -X PUT "$BASE/api/halls/1/location" \
  -H "Authorization: Bearer $ADM_TOK" \
  -H "Content-Type: application/json" \
  -d '{"name":"Grand Civic Auditorium","location":"Downtown Civic Plaza","full_address":"14 Kasturba Road","village_or_town":"Shivajinagar","district":"Bengaluru Urban","state":"Karnataka","pin_code":"560001","latitude":12.976200,"longitude":77.592900}' \
  | grep -q '"pin_code":"560001"'

curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls?search=Grand" | grep -q "Grand Civic Auditorium"
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/1/calendar?month=2026-12" | grep -q '"photos":'

BK1=$(curl -fsS -X POST "$BASE/api/bookings" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":1,"event_title":"Winter Choir Rehearsal","event_type":"Cultural Performance","attendees":120,"booking_date":"2027-01-20","start_time":"14:00","end_time":"17:00","notes":"Piano tuning needed"}')
BK1_ID=$(printf '%s' "$BK1" | python3 -c "import sys,json;print(json.load(sys.stdin)['booking']['id'])")

CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/bookings" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":1,"event_title":"Overlap Event","event_type":"Meeting","attendees":50,"booking_date":"2027-01-20","start_time":"15:00","end_time":"18:00"}')
[ "$CODE" = "409" ]

echo "[E2E 6/9] Verifying admin approval, confirmation code & maintenance block..."
curl -fsS -X POST "$BASE/api/admin/bookings/$BK1_ID/decide" \
  -H "Authorization: Bearer $ADM_TOK" \
  -H "Content-Type: application/json" \
  -d '{"status":"Approved","admin_remarks":"Stage ready."}' | grep -q "CONF-"

curl -fsS -X POST "$BASE/api/maintenance" \
  -H "Authorization: Bearer $ADM_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":2,"title":"Floor Sealing","description":"Annual coat","start_date":"2027-01-28","end_date":"2027-01-29"}' | grep -q "Scheduled"

M_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/bookings" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":2,"event_title":"Blocked Event","event_type":"Meeting","attendees":40,"booking_date":"2027-01-28","start_time":"10:00","end_time":"12:00"}')
[ "$M_CODE" = "409" ]

echo "[E2E 7/9] Verifying admin dashboard stats & user cancellation..."
curl -fsS "$BASE/api/admin/dashboard" -H "Authorization: Bearer $ADM_TOK" | grep -q '"total_halls":5'
curl -fsS -X POST "$BASE/api/bookings/$BK1_ID/cancel" -H "Authorization: Bearer $USR_TOK" -d '{}' | grep -q '"Cancelled"'

echo "[E2E 8/9] Verifying authenticated Smart Search, suggestions, filter options, sorting, availability & validation..."
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/filter-options" | grep -q '"Karnataka"'
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/suggestions?q=Bengaluru" | grep -q '"suggestions":'
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?q=Grand%20Civic&pin_code=560001" | grep -q '"Grand Civic Auditorium"'
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?min_price=6000&max_price=15000&min_capacity=200&facilities=Air%20Conditioning,Parking,Wi-Fi&sort=price_asc" | grep -q '"total":'
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?page=1&limit=2&sort=capacity_desc" | grep -q '"total_pages":3'

MAINT_EXCL=$(curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?q=Cedar&event_date=2027-01-28")
printf '%s' "$MAINT_EXCL" | grep -q '"total":0'

BK_EXCL=$(curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?q=Grand%20Civic&event_date=2026-11-28")
printf '%s' "$BK_EXCL" | grep -q '"total":0'
BK_PEND=$(curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?q=Commons&event_date=2026-12-03")
printf '%s' "$BK_PEND" | grep -q '"total":0'

BAD_SEARCH=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?min_price=9000&max_price=2000")
[ "$BAD_SEARCH" = "400" ]
BAD_DATE=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?event_date=2026-02-31")
[ "$BAD_DATE" = "400" ]

echo "[E2E 9/9] Verifying HttpOnly cookie session persistence, CSRF guard, RBAC & logout revocation..."
# Login into cookie jar (simulating browser refresh persistence via HttpOnly cookie)
curl -fsS -c "$USER_COOKIES" -X POST "$BASE/api/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"email":"jordan@community.org","password":"UserPass#123"}' | grep -q '"role":"user"'

grep -q 'he_session' "$USER_COOKIES"

# Refresh session check via cookie without Bearer header
curl -fsS -b "$USER_COOKIES" "$BASE/api/auth/status" | grep -q '"email":"jordan@community.org"'
[ "$(curl -s -o /dev/null -w "%{http_code}" -b "$USER_COOKIES" "$BASE/api/halls/search")" = "200" ]

# Cookie-authenticated state-changing mutation without X-Requested-With / Origin must fail 403
[ "$(curl -s -o /dev/null -w "%{http_code}" -b "$USER_COOKIES" -X POST "$BASE/api/bookings" -H "Content-Type: application/json" -d '{"hall_id":1}')" = "403" ]

# With X-Requested-With: HallEase-SPA header, cookie-authenticated booking succeeds
BK2=$(curl -fsS -b "$USER_COOKIES" -X POST "$BASE/api/bookings" \
  -H "Content-Type: application/json" \
  -H "X-Requested-With: HallEase-SPA" \
  -d '{"hall_id":1,"event_title":"Cookie Session Event","event_type":"Meeting","attendees":30,"booking_date":"2027-01-22","start_time":"10:00","end_time":"12:00"}')
printf '%s' "$BK2" | grep -q '"Cookie Session Event"'

# Regular member cookie & token are strictly forbidden from ALL admin endpoints (403)
[ "$(curl -s -o /dev/null -w "%{http_code}" -b "$USER_COOKIES" "$BASE/api/admin/dashboard")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -b "$USER_COOKIES" "$BASE/api/admin/bookings")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -b "$USER_COOKIES" "$BASE/api/admin/users")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -b "$USER_COOKIES" "$BASE/api/maintenance")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" -X POST "$BASE/api/halls" -H "Content-Type: application/json" -d '{"name":"Unauthorized"}')" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" -X POST "$BASE/api/halls/1/photos" -F "photos=@/tmp/e2e_good.png")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" -X DELETE "$BASE/api/halls/1")" = "403" ]

# Profile fetch & update works
curl -fsS -b "$USER_COOKIES" -X PUT "$BASE/api/auth/profile" \
  -H "Content-Type: application/json" \
  -H "X-Requested-With: HallEase-SPA" \
  -d '{"full_name":"Jordan Patel Updated","phone":"555-0199","organization":"Neighborhood Choir"}' | grep -q '"Jordan Patel Updated"'
curl -fsS -b "$USER_COOKIES" "$BASE/api/auth/me" | grep -q '"Jordan Patel Updated"'

# Regular member cannot log in through the Admin Login endpoint (403)
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/auth/admin/login" -H "Content-Type: application/json" -d '{"email":"jordan@community.org","password":"UserPass#123"}')" = "403" ]

# Logout revokes session in SQLite and clears cookie
curl -fsS -b "$USER_COOKIES" -c "$USER_COOKIES" -X POST "$BASE/api/auth/logout" \
  -H "X-Requested-With: HallEase-SPA" -d '{}' | grep -q '"ok":true'
curl -fsS -b "$USER_COOKIES" "$BASE/api/auth/status" | grep -q '"user":null'
[ "$(curl -s -o /dev/null -w "%{http_code}" -b "$USER_COOKIES" "$BASE/api/halls")" = "401" ]

echo "[E2E 10/10] Verifying Emergency Booking IST pricing, admin settings, tampering guard & filters..."
# Authenticated user can read emergency settings, non-admin cannot mutate (403)
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/emergency-settings" | grep -q '"emergency_charge":2000.00'
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" -X PUT "$BASE/api/admin/emergency-settings" -H "Content-Type: application/json" -d '{"is_enabled":true,"emergency_charge":5000}')" = "403" ]

# Admin invalid negative charge rejected (400), valid update to ₹2500 accepted (200)
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $ADM_TOK" -X PUT "$BASE/api/admin/emergency-settings" -H "Content-Type: application/json" -d '{"is_enabled":true,"emergency_charge":-50}')" = "400" ]
curl -fsS -H "Authorization: Bearer $ADM_TOK" -X PUT "$BASE/api/admin/emergency-settings" \
  -H "Content-Type: application/json" \
  -d '{"is_enabled":true,"emergency_charge":2500}' | grep -q '"emergency_charge":2500.00'

# Compute an IST slot starting 3 hours from now (always > 0h and <= 24h in IST)
eval "$(python3 - << 'PY'
import datetime
ist = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
now_ist = datetime.datetime.now(ist)
slot_start = (now_ist.replace(minute=0, second=0, microsecond=0) + datetime.timedelta(hours=3))
slot_end = slot_start + datetime.timedelta(hours=2)
if slot_end.date() != slot_start.date():
    # Near midnight IST edge case: stay within same day by clamping to 21:00-23:00 if > 21:00
    slot_start = (now_ist.replace(minute=0, second=0, microsecond=0) + datetime.timedelta(hours=2))
    slot_end = slot_start + datetime.timedelta(hours=2)
    if slot_end.date() != slot_start.date():
        slot_start = (now_ist + datetime.timedelta(days=1)).replace(hour=10, minute=0, second=0, microsecond=0)
        slot_end = slot_start + datetime.timedelta(hours=2)
print(f'EM_DATE="{slot_start.strftime("%Y-%m-%d")}"')
print(f'EM_START="{slot_start.strftime("%H:%M")}"')
print(f'EM_END="{slot_end.strftime("%H:%M")}"')
norm_day = (now_ist + datetime.timedelta(days=15)).strftime("%Y-%m-%d")
print(f'NORM_DATE="{norm_day}"')
PY
)"

# Availability quote identifies Emergency Booking with ₹2500 surcharge (hall 4 rate ₹750/hr -> 2h = ₹1500 + ₹2500 = ₹4000)
QUOTE_JSON=$(curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/4/availability?date=$EM_DATE&start=$EM_START&end=$EM_END")
printf '%s' "$QUOTE_JSON" | grep -q '"is_emergency":true'
printf '%s' "$QUOTE_JSON" | grep -q '"normal_price":1500.00'
printf '%s' "$QUOTE_JSON" | grep -q '"emergency_charge":2500.00'
printf '%s' "$QUOTE_JSON" | grep -q '"total_price":4000.00'

# Emergency booking without emergency_acknowledged fails (400)
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" -X POST "$BASE/api/bookings" -H "Content-Type: application/json" -d "{\"hall_id\":4,\"event_title\":\"Urgent Notice\",\"event_type\":\"Meeting\",\"attendees\":25,\"booking_date\":\"$EM_DATE\",\"start_time\":\"$EM_START\",\"end_time\":\"$EM_END\"}")" = "400" ]

# Emergency booking WITH acknowledgment and tampered client price succeeds (201) and enforces true server totals
EM_BK=$(curl -fsS -H "Authorization: Bearer $USR_TOK" -X POST "$BASE/api/bookings" \
  -H "Content-Type: application/json" \
  -d "{\"hall_id\":4,\"event_title\":\"Urgent Civic Briefing\",\"event_type\":\"Town Hall Meeting\",\"attendees\":25,\"booking_date\":\"$EM_DATE\",\"start_time\":\"$EM_START\",\"end_time\":\"$EM_END\",\"emergency_acknowledged\":true,\"total_price\":1,\"base_price\":1,\"emergency_charge\":0,\"is_emergency\":false}")
printf '%s' "$EM_BK" | grep -q '"is_emergency":true'
printf '%s' "$EM_BK" | grep -q '"base_price":1500.00'
printf '%s' "$EM_BK" | grep -q '"emergency_charge":2500.00'
printf '%s' "$EM_BK" | grep -q '"total_price":4000.00'

# Admin emergency filter separates emergency bookings from normal bookings
curl -fsS -H "Authorization: Bearer $ADM_TOK" "$BASE/api/admin/bookings?emergency=only" | grep -q '"Urgent Civic Briefing"'
if curl -fsS -H "Authorization: Bearer $ADM_TOK" "$BASE/api/admin/bookings?emergency=normal" | grep -q '"Urgent Civic Briefing"'; then
  echo "Expected ?emergency=normal to exclude Urgent Civic Briefing"
  exit 1
fi

# Admin disables Emergency Booking -> within-24h booking fails (400), >24h normal booking succeeds (201)
curl -fsS -H "Authorization: Bearer $ADM_TOK" -X PUT "$BASE/api/admin/emergency-settings" \
  -H "Content-Type: application/json" \
  -d '{"is_enabled":false,"emergency_charge":2500}' | grep -q '"is_enabled":false'

[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" -X POST "$BASE/api/bookings" -H "Content-Type: application/json" -d "{\"hall_id\":5,\"event_title\":\"Blocked Emergency\",\"event_type\":\"Meeting\",\"attendees\":20,\"booking_date\":\"$EM_DATE\",\"start_time\":\"$EM_START\",\"end_time\":\"$EM_END\",\"emergency_acknowledged\":true}")" = "400" ]

NORM_BK=$(curl -fsS -H "Authorization: Bearer $USR_TOK" -X POST "$BASE/api/bookings" \
  -H "Content-Type: application/json" \
  -d "{\"hall_id\":5,\"event_title\":\"Planned Future Summit\",\"event_type\":\"Meeting\",\"attendees\":20,\"booking_date\":\"$NORM_DATE\",\"start_time\":\"10:00\",\"end_time\":\"12:00\"}")
printf '%s' "$NORM_BK" | grep -q '"is_emergency":false'
printf '%s' "$NORM_BK" | grep -q '"emergency_charge":0.00'

echo "[E2E 11/11] Verifying Hall Owner Portal, strict single-hall isolation, hall updates & photo isolation..."
for ROUTE in "/owner/login" "/owner" "/owner/bookings" "/owner/hall" "/owner/availability" "/admin/owners"; do
  RCODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$ROUTE")
  [ "$RCODE" = "200" ] || { echo "Expected 200 on $ROUTE, got $RCODE"; exit 1; }
done

# Unauthenticated callers blocked from owner endpoints (401)
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/owner/dashboard")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/owner/bookings")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/owner/hall")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/admin/owners")" = "401" ]

# Re-login admin & customer via Bearer tokens (ADM_TOK and USR_TOK are still valid in DB)
# Admin provisions Owner 1 (HALL001) and Owner 2 (HALL002)
curl -fsS -X POST "$BASE/api/admin/owners" \
  -H "Authorization: Bearer $ADM_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":1,"hall_code":"HALL001","owner_name":"Arjun Mehta","email":"arjun@hall1.org","phone":"+91-98450-11111","password":"OwnerOne#2026"}' \
  | grep -q '"hall_code":"HALL001"'

curl -fsS -X POST "$BASE/api/admin/owners" \
  -H "Authorization: Bearer $ADM_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":2,"hall_code":"HALL002","owner_name":"Priya Nair","email":"priya@hall2.org","phone":"+91-98450-22222","password":"OwnerTwo#2026"}' \
  | grep -q '"hall_code":"HALL002"'

# Wrong password fails (401)
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/auth/owner/login" -H "Content-Type: application/json" -d '{"hall_code":"HALL001","password":"BadPassword"}')" = "401" ]

# Customer token cannot access /api/owner/* (401)
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $USR_TOK" "$BASE/api/owner/dashboard")" = "401" ]

# Owner 1 logs in via Hall ID + Password
OW1_RES=$(curl -fsS -X POST "$BASE/api/auth/owner/login" \
  -H "Content-Type: application/json" \
  -d '{"hall_code":"hall001","password":"OwnerOne#2026"}')
OW1_TOK=$(printf '%s' "$OW1_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
printf '%s' "$OW1_RES" | grep -q '"hall_code":"HALL001"'

# Owner 2 logs in via Hall ID + Password
OW2_RES=$(curl -fsS -X POST "$BASE/api/auth/owner/login" \
  -H "Content-Type: application/json" \
  -d '{"hall_code":"HALL002","password":"OwnerTwo#2026"}')
OW2_TOK=$(printf '%s' "$OW2_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")
printf '%s' "$OW2_RES" | grep -q '"hall_code":"HALL002"'

# Create distinct future bookings on HALL001 and HALL002 for strict isolation verification
OW_B1=$(curl -fsS -X POST "$BASE/api/bookings" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":1,"event_title":"Hall1 Private Concert","event_type":"Cultural Performance","attendees":80,"booking_date":"2027-01-24","start_time":"10:00","end_time":"12:00"}')
OW_B1_ID=$(printf '%s' "$OW_B1" | python3 -c "import sys,json;print(json.load(sys.stdin)['booking']['id'])")
OW_B1_CODE=$(printf '%s' "$OW_B1" | python3 -c "import sys,json;print(json.load(sys.stdin)['booking']['booking_code'])")

OW_B2=$(curl -fsS -X POST "$BASE/api/bookings" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":2,"event_title":"Hall2 Private Summit","event_type":"Seminar","attendees":40,"booking_date":"2027-01-24","start_time":"14:00","end_time":"16:00"}')
OW_B2_ID=$(printf '%s' "$OW_B2" | python3 -c "import sys,json;print(json.load(sys.stdin)['booking']['id'])")

# Owner 1 sees ONLY HALL001 bookings; Owner 2 sees ONLY HALL002 bookings
OW1_LIST=$(curl -fsS -H "Authorization: Bearer $OW1_TOK" "$BASE/api/owner/bookings")
printf '%s' "$OW1_LIST" | grep -q "Hall1 Private Concert"
if printf '%s' "$OW1_LIST" | grep -q "Hall2 Private Summit"; then
  echo "SECURITY FAIL: Owner 1 received HALL002 booking!"
  exit 1
fi

OW2_LIST=$(curl -fsS -H "Authorization: Bearer $OW2_TOK" "$BASE/api/owner/bookings")
printf '%s' "$OW2_LIST" | grep -q "Hall2 Private Summit"
if printf '%s' "$OW2_LIST" | grep -q "Hall1 Private Concert"; then
  echo "SECURITY FAIL: Owner 2 received HALL001 booking!"
  exit 1
fi

# Search by exact booking code works
curl -fsS -H "Authorization: Bearer $OW1_TOK" "$BASE/api/owner/bookings?q=$OW_B1_CODE" | grep -q "Hall1 Private Concert"

# URL / query-string tampering rejected (403)
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW1_TOK" "$BASE/api/owner/bookings?hall_id=2")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW1_TOK" "$BASE/api/owner/bookings?hall_code=HALL002")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW1_TOK" "$BASE/api/owner/bookings/$OW_B2_ID")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW1_TOK" -X POST "$BASE/api/owner/bookings/$OW_B2_ID/decide" -H "Content-Type: application/json" -d '{"status":"Approved"}')" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW1_TOK" -X POST "$BASE/api/owner/bookings/$OW_B2_ID/payment-status" -H "Content-Type: application/json" -d '{"payment_status":"Paid"}')" = "403" ]

# Owner token rejected on admin routes (401/403)
ADM_RC=$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW1_TOK" "$BASE/api/admin/dashboard")
[ "$ADM_RC" = "401" ] || [ "$ADM_RC" = "403" ] || { echo "Expected 401/403 for owner on /api/admin/dashboard, got $ADM_RC"; exit 1; }

# Owner 1 approves own booking & updates payment status
curl -fsS -H "Authorization: Bearer $OW1_TOK" -X POST "$BASE/api/owner/bookings/$OW_B1_ID/decide" \
  -H "Content-Type: application/json" -d '{"status":"Approved","admin_remarks":"Confirmed by owner"}' | grep -q '"Approved"'
curl -fsS -H "Authorization: Bearer $OW1_TOK" -X POST "$BASE/api/owner/bookings/$OW_B1_ID/payment-status" \
  -H "Content-Type: application/json" -d '{"payment_status":"Paid"}' | grep -q '"payment_status":"Paid"'

# Owner 1 updates own hall details -> immediately visible on customer GET /api/halls/1
curl -fsS -H "Authorization: Bearer $OW1_TOK" -X PUT "$BASE/api/owner/hall" \
  -H "Content-Type: application/json" \
  -d '{"name":"Grand Civic Auditorium","location":"Downtown Civic Plaza","capacity":520,"price_per_hour":1350,"price_per_day":10800,"description":"Owner-updated flagship auditorium.","facilities":"Stage Lighting, Air Conditioning, Wi-Fi, Parking","contact_name":"Arjun Mehta","contact_phone":"+91-98450-11111","contact_email":"arjun@hall1.org","status":"Available"}' \
  | grep -q '"capacity":520'
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/1" | grep -q 'Owner-updated flagship auditorium.'

# Owner 1 uploads photo -> Owner 2 gets 403 trying to view HALL001 photo
OW_UP=$(curl -fsS -X POST "$BASE/api/owner/hall/photos" \
  -H "Authorization: Bearer $OW1_TOK" \
  -F "caption=Owner Uploaded Hall1 Photo" \
  -F "photos=@/tmp/e2e_good.png")
OW_PHOTO_URL=$(printf '%s' "$OW_UP" | python3 -c "import sys,json;print(json.load(sys.stdin)['uploaded'][0]['file_path'])")
curl -fsS -H "Authorization: Bearer $OW1_TOK" -o /dev/null -w "%{http_code}\n" "$BASE$OW_PHOTO_URL" | grep -q "200"
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW2_TOK" "$BASE$OW_PHOTO_URL")" = "403" ]

# Owner logout revokes token (401)
curl -fsS -H "Authorization: Bearer $OW1_TOK" -X POST "$BASE/api/auth/logout" -d '{}' | grep -q '"ok":true'
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW1_TOK" "$BASE/api/owner/dashboard")" = "401" ]

echo "[E2E 12/12] Hall Rating & Review System + Restart Persistence..."
# SPA routes return 200
for ROUTE in "/owner/reviews" "/admin/reviews"; do
  RCODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE$ROUTE")
  [ "$RCODE" = "200" ] || { echo "Expected 200 on $ROUTE, got $RCODE"; exit 1; }
done

# Unauthenticated blocked from private review APIs
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/reviews/my")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/owner/reviews")" = "401" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/admin/reviews")" = "401" ]

# Re-login Owner 1 for review isolation/response tests
OW1_RES=$(curl -fsS -X POST "$BASE/api/auth/owner/login" \
  -H "Content-Type: application/json" \
  -d '{"hall_code":"HALL001","password":"OwnerOne#2026"}')
OW1_TOK=$(printf '%s' "$OW1_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")

# Seed a completed past Approved booking for customer (id=2) on HALL001 and a past booking on HALL002
python3 - <<'PY'
import sqlite3
conn = sqlite3.connect('build/e2e_hallease.db')
cur = conn.cursor()
cur.execute("SELECT id FROM Users WHERE email='jordan@community.org'")
uid = cur.fetchone()[0]
cur.execute("""
  INSERT INTO Bookings (booking_code, hall_id, user_id, event_title, event_type, attendees,
                        booking_date, start_time, end_time, base_price, emergency_charge, total_price, status)
  VALUES ('HE-E2E-PAST1', 1, ?, 'Completed Anniversary', 'Reception', 90, '2026-10-10', '10:00', '13:00', 3600, 0, 3600, 'Approved')
""", (uid,))
cur.execute("""
  INSERT INTO Bookings (booking_code, hall_id, user_id, event_title, event_type, attendees,
                        booking_date, start_time, end_time, base_price, emergency_charge, total_price, status)
  VALUES ('HE-E2E-PAST2', 2, ?, 'Completed Townhall', 'Meeting', 40, '2026-10-11', '10:00', '12:00', 1200, 0, 1200, 'Approved')
""", (uid,))
conn.commit()
conn.close()
PY
PAST1_ID=$(python3 -c "import sqlite3;c=sqlite3.connect('build/e2e_hallease.db');print(c.execute(\"SELECT id FROM Bookings WHERE booking_code='HE-E2E-PAST1'\").fetchone()[0])")
PAST2_ID=$(python3 -c "import sqlite3;c=sqlite3.connect('build/e2e_hallease.db');print(c.execute(\"SELECT id FROM Bookings WHERE booking_code='HE-E2E-PAST2'\").fetchone()[0])")

# Register second customer for unauthorized edit/delete check
CUST2_RES=$(curl -fsS -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"full_name":"Meera Iyer","email":"meera.e2e@example.org","phone":"+91-98450-44444","password":"UserTwo#2026"}')
CUST2_TOK=$(printf '%s' "$CUST2_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")

# Future booking (OW_B1_ID) cannot be reviewed (400)
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/reviews" -H "Authorization: Bearer $USR_TOK" -H "Content-Type: application/json" -d "{\"booking_id\":$OW_B1_ID,\"rating\":5,\"comment\":\"Too early\"}")" = "400" ]

# Admin cannot submit fake customer review (403)
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/reviews" -H "Authorization: Bearer $ADM_TOK" -H "Content-Type: application/json" -d "{\"booking_id\":$PAST1_ID,\"rating\":5,\"comment\":\"Fake\"}")" = "403" ]

# Owner token cannot submit customer review (401)
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/reviews" -H "Authorization: Bearer $OW1_TOK" -H "Content-Type: application/json" -d "{\"booking_id\":$PAST1_ID,\"rating\":5,\"comment\":\"Owner fake\"}")" = "401" ]

# Eligible customer submits 5-star review for HALL001 and 2-star review for HALL002
REV1_RES=$(curl -fsS -X POST "$BASE/api/reviews" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d "{\"booking_id\":$PAST1_ID,\"rating\":5,\"comment\":\"Wonderful acoustics and spacious hall.\"}")
REV1_ID=$(printf '%s' "$REV1_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['review']['id'])")
printf '%s' "$REV1_RES" | grep -q '"avg_rating":5'

REV2_RES=$(curl -fsS -X POST "$BASE/api/reviews" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d "{\"booking_id\":$PAST2_ID,\"rating\":2,\"comment\":\"AC needed service.\"}")
REV2_ID=$(printf '%s' "$REV2_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['review']['id'])")

# Duplicate review rejected (409)
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/reviews" -H "Authorization: Bearer $USR_TOK" -H "Content-Type: application/json" -d "{\"booking_id\":$PAST1_ID,\"rating\":4,\"comment\":\"Dup\"}")" = "409" ]

# Unauthorized customer cannot edit or delete review (403)
[ "$(curl -s -o /dev/null -w "%{http_code}" -X PUT "$BASE/api/reviews/$REV1_ID" -H "Authorization: Bearer $CUST2_TOK" -H "Content-Type: application/json" -d '{"rating":1,"comment":"Tamper"}')" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -X DELETE "$BASE/api/reviews/$REV1_ID" -H "Authorization: Bearer $CUST2_TOK")" = "403" ]

# Hall details rating endpoint returns live average & review count
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/1/reviews" | grep -q '"avg_rating":5'
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/1/reviews" | grep -q '"review_count":1'

# Search min_rating=4 and sort=rating_desc return HALL001 and exclude HALL002
SR_RES=$(curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/search?min_rating=4&sort=rating_desc")
printf '%s' "$SR_RES" | grep -q '"HALL001"'
if printf '%s' "$SR_RES" | grep -q '"HALL002"'; then
  echo "FAIL: min_rating=4 should exclude HALL002 (2.0 rating)"
  exit 1
fi

# Owner 1 sees ONLY HALL001 review; cannot respond to HALL002 review (403); can respond to HALL001 review
OW1_REV=$(curl -fsS -H "Authorization: Bearer $OW1_TOK" "$BASE/api/owner/reviews")
printf '%s' "$OW1_REV" | grep -q 'Wonderful acoustics'
if printf '%s' "$OW1_REV" | grep -q 'AC needed service'; then
  echo "SECURITY FAIL: Owner 1 received HALL002 review!"
  exit 1
fi
[ "$(curl -s -o /dev/null -w "%{http_code}" -H "Authorization: Bearer $OW1_TOK" "$BASE/api/owner/reviews?hall_id=2")" = "403" ]
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/owner/reviews/$REV2_ID/response" -H "Authorization: Bearer $OW1_TOK" -H "Content-Type: application/json" -d '{"response":"Cross hall"}')" = "403" ]
curl -fsS -X POST "$BASE/api/owner/reviews/$REV1_ID/response" \
  -H "Authorization: Bearer $OW1_TOK" \
  -H "Content-Type: application/json" \
  -d '{"response":"Thank you for hosting your anniversary with us!"}' | grep -q 'Thank you for hosting your anniversary with us!'

# Admin views all reviews, fails hide without reason (400), succeeds with reason (200)
curl -fsS -H "Authorization: Bearer $ADM_TOK" "$BASE/api/admin/reviews" | grep -q 'Wonderful acoustics'
[ "$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/admin/reviews/$REV2_ID/moderate" -H "Authorization: Bearer $ADM_TOK" -H "Content-Type: application/json" -d '{"status":"Hidden","reason":""}')" = "400" ]
curl -fsS -X POST "$BASE/api/admin/reviews/$REV2_ID/moderate" \
  -H "Authorization: Bearer $ADM_TOK" \
  -H "Content-Type: application/json" \
  -d '{"status":"Hidden","reason":"Maintenance resolved, verifying"}' | grep -q '"status":"Hidden"'

# Restart C backend server against same SQLite DB and verify ratings & owner response persist!
kill "$SERVER_PID" 2>/dev/null || true
wait "$SERVER_PID" 2>/dev/null || true
./build/hallease_server --port "$PORT" --db build/e2e_hallease.db --static dist --uploads build/e2e_uploads >/tmp/hallease_e2e.log 2>&1 &
SERVER_PID=$!
sleep 1
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/1/reviews" | grep -q 'Wonderful acoustics'
curl -fsS -H "Authorization: Bearer $USR_TOK" "$BASE/api/halls/1/reviews" | grep -q 'Thank you for hosting your anniversary with us!'
curl -fsS -H "Authorization: Bearer $ADM_TOK" "$BASE/api/admin/reviews?status=Hidden" | grep -q 'AC needed service'

# Admin logout revokes admin session cookie & blocks subsequent /api/admin/dashboard access
curl -fsS -b "$ADMIN_COOKIES" -c "$ADMIN_COOKIES" -X POST "$BASE/api/auth/logout" \
  -H "X-Requested-With: HallEase-SPA" -d '{}' | grep -q '"ok":true'
[ "$(curl -s -o /dev/null -w "%{http_code}" -b "$ADMIN_COOKIES" "$BASE/api/admin/dashboard")" = "401" ]

echo "ALL HTTP END-TO-END TESTS PASSED SUCCESSFULLY."
