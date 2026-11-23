#!/bin/sh
set -e

PORT=3099
DB_FILE="build/e2e_hallease.db"
rm -f "$DB_FILE"

make all >/dev/null
./node_modules/.bin/vite build >/dev/null
./build/hallease_server --port "$PORT" --db "$DB_FILE" --webroot dist >/tmp/hallease_e2e.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true; rm -f "$DB_FILE"' EXIT

sleep 1

BASE="http://127.0.0.1:$PORT"

echo "[E2E 1/6] Checking React frontend bundle & static assets..."
INDEX_HTML=$(curl -fsS "$BASE/")
printf '%s' "$INDEX_HTML" | grep -q "HallEase"
printf '%s' "$INDEX_HTML" | grep -q '<div id="root"></div>'
curl -fsS -o /dev/null -w "%{http_code}\n" "$BASE/favicon.ico" | grep -q "200"
curl -fsS -o /dev/null -w "%{http_code}\n" "$BASE/src/assets/images/hall_grand_civic_1795424377085.jpg" | grep -q "200"

echo "[E2E 2/6] Checking health & auth status..."
curl -fsS "$BASE/api/health" | grep -q '"status":"ok"'
curl -fsS "$BASE/api/auth/status" | grep -q '"admin_exists":false'

echo "[E2E 3/6] Initializing admin & registering community member..."
ADM_RES=$(curl -fsS -X POST "$BASE/api/auth/setup-admin" \
  -H "Content-Type: application/json" \
  -d '{"full_name":"Civic Admin","email":"admin@civic.org","phone":"555-0100","password":"AdminPass#2026"}')
ADM_TOK=$(printf '%s' "$ADM_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")

USR_RES=$(curl -fsS -X POST "$BASE/api/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"full_name":"Jordan Patel","email":"jordan@community.org","phone":"555-0155","organization":"Civic Choir","password":"UserPass#123"}')
USR_TOK=$(printf '%s' "$USR_RES" | python3 -c "import sys,json;print(json.load(sys.stdin)['token'])")

echo "[E2E 4/6] Verifying hall listing, calendar & booking conflict prevention..."
curl -fsS "$BASE/api/halls?search=Grand" | grep -q "Grand Civic Auditorium"
curl -fsS "$BASE/api/halls/1/calendar?month=2026-12" | grep -q "bookings"

BK1=$(curl -fsS -X POST "$BASE/api/bookings" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":1,"event_title":"Winter Choir Rehearsal","event_type":"Cultural Performance","attendees":120,"booking_date":"2026-12-20","start_time":"14:00","end_time":"17:00","notes":"Piano tuning needed"}')
BK1_ID=$(printf '%s' "$BK1" | python3 -c "import sys,json;print(json.load(sys.stdin)['booking']['id'])")

CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/bookings" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":1,"event_title":"Overlap Event","event_type":"Meeting","attendees":50,"booking_date":"2026-12-20","start_time":"15:00","end_time":"18:00"}')
[ "$CODE" = "409" ]

echo "[E2E 5/6] Verifying admin approval, confirmation code & maintenance block..."
curl -fsS -X POST "$BASE/api/admin/bookings/$BK1_ID/decide" \
  -H "Authorization: Bearer $ADM_TOK" \
  -H "Content-Type: application/json" \
  -d '{"status":"Approved","admin_remarks":"Stage ready."}' | grep -q "CONF-"

curl -fsS -X POST "$BASE/api/maintenance" \
  -H "Authorization: Bearer $ADM_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":2,"title":"Floor Sealing","description":"Annual coat","start_date":"2026-12-28","end_date":"2026-12-29"}' | grep -q "Scheduled"

M_CODE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE/api/bookings" \
  -H "Authorization: Bearer $USR_TOK" \
  -H "Content-Type: application/json" \
  -d '{"hall_id":2,"event_title":"Blocked Event","event_type":"Meeting","attendees":40,"booking_date":"2026-12-28","start_time":"10:00","end_time":"12:00"}')
[ "$M_CODE" = "409" ]

echo "[E2E 6/6] Verifying admin dashboard stats & user cancellation..."
curl -fsS "$BASE/api/admin/dashboard" -H "Authorization: Bearer $ADM_TOK" | grep -q '"total_halls":5'
curl -fsS -X POST "$BASE/api/bookings/$BK1_ID/cancel" -H "Authorization: Bearer $USR_TOK" -d '{}' | grep -q '"Cancelled"'

echo "ALL HTTP END-TO-END TESTS PASSED SUCCESSFULLY."
