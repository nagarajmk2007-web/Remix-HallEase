# HallEase — Community Hall Booking Management System

HallEase is a full-stack community hall booking, availability calendar, maintenance scheduling, photo gallery, and location management platform built with a **pure C11 backend** (**Mongoose** embedded HTTP server + **SQLite** C API) and a **React 19 + TypeScript + Tailwind CSS v4** frontend served directly by the C binary.

---

## Technology Stack

- **Backend Language**: C11 (`gcc -std=c11 -Wall -Wextra -Werror`)
- **HTTP Server**: Cesanta Mongoose (`backend/vendor/mongoose.c`, configured with `MG_MAX_RECV_SIZE=64MB` for multi-photo uploads)
- **Database**: SQLite3 C API amalgamation (`backend/vendor/sqlite3.c`)
- **Authentication & Security**:
  - Pure C **PBKDF2-HMAC-SHA256** (10,000 iterations, random 16-byte `/dev/urandom` salt)
  - 256-bit cryptographic Bearer session tokens stored in SQLite `Sessions`
  - Parameterized prepared statements (`sqlite3_prepare_v2` / `sqlite3_bind_*`) across all queries
  - Atomic `BEGIN IMMEDIATE` transactions for double-booking and maintenance-conflict prevention
  - Server-side image magic-byte inspection (`JPG/JPEG`, `PNG`, `WEBP`), 5 MB per-photo size limit, 20-photo cap per hall, randomized safe hex filenames, and strict `/uploads/halls/<id>/<file>` routing that never exposes `hallease.db`
- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons, and **Leaflet + OpenStreetMap**
- **Maps & Directions (100% Free)**:
  - Interactive venue maps and admin marker placement run on **Leaflet + OpenStreetMap** tiles (plus free Nominatim address lookup) requiring **zero paid map API keys or billing accounts**.
  - **"Get Directions"** links open Google Maps navigation directly via standard URL (`https://www.google.com/maps/dir/?api=1&destination=LAT,LNG`).

---

## Project Structure

```text
backend/
  include/        # C headers (common.h, security.h, db.h, users.h, halls.h, bookings.h, maintenance.h, admin.h)
  src/            # Modular C implementations + main.c Mongoose HTTP router
  vendor/         # SQLite3 amalgamation & Mongoose C library
src/
  components/     # SearchFilterBar, LeafletMap, MiniMapPreview, HallGallery, HallPhotoManagerModal, HallLocationModal, Modals, CalendarPanel
  App.tsx         # Airbnb-inspired venue browsing, Smart Search & Filters, Hall Details page, Member portal & Admin Dashboard
  api.ts          # REST API client (search, suggestions, filter options, multipart uploads)
  types.ts        # Shared TypeScript interfaces
tests/
  test_suite.c    # C unit & integration tests (8 test groups)
  e2e_test.sh     # Live HTTP REST API end-to-end verification script (8 steps)
data/
  hallease.db     # Persistent SQLite database
  uploads/halls/  # Persistent hall photo storage organized by hall ID
Makefile          # Build, lint, test, and clean targets
Dockerfile        # Multi-stage container for zero-cost cloud hosting
```

---

## SQLite Database Schema

1. **`Users`** — Community members & administrators (`id`, `full_name`, `email`, `phone`, `organization`, `password_hash`, `role`, `is_active`, `created_at`)
2. **`Halls`** — Venue catalog & structured location (`id`, `name`, `location`, `full_address`, `village_or_town`, `city`, `district`, `state`, `pin_code`, `latitude`, `longitude`, `capacity`, `price_per_hour`, `price_per_day`, `description`, `facilities`, `image_url`, `contact_name`, `contact_phone`, `contact_email`, `status`, `created_at`)
3. **`HallPhotos`** — Venue photo gallery (`id`, `hall_id` FK -> `Halls(id) ON DELETE CASCADE`, `file_name`, `file_path`, `mime_type`, `file_size`, `is_cover`, `caption`, `sort_order`, `created_at`)
4. **`Bookings`** — Reservations (`id`, `booking_code`, `hall_id`, `user_id`, `event_title`, `event_type`, `attendees`, `booking_date`, `start_time`, `end_time`, `total_price`, `notes`, `status`, `admin_remarks`, `confirmation_code`, `created_at`, `updated_at`)
5. **`Maintenance`** — Facility maintenance windows (`id`, `hall_id`, `title`, `description`, `start_date`, `end_date`, `status`, `created_by`, `created_at`)
6. **`Admin`** — Administrator profile metadata linked to `Users` (`id`, `user_id`, `department`, `designation`, `permissions_level`, `last_login_at`, `created_at`)
7. **`Sessions`** — Active Bearer authentication sessions (`token`, `user_id`, `role`, `expires_at`, `created_at`)

Search & Availability Indexes: `idx_halls_name`, `idx_halls_status`, `idx_halls_location_fields`, `idx_halls_price_cap`, `idx_bookings_hall_date_status`, `idx_maintenance_hall_status_dates`.

---

## Key Search, Photo & Location API Endpoints

- `GET /api/halls/search` — Smart multi-filter search supporting `q`, `state`, `district`, `city`, `village`, `pin_code`, `min_price`, `max_price`, `min_capacity`, `max_capacity`, `capacity_category` (`small`/`medium`/`large`), `facilities`, `event_date` (excluding booked and under-maintenance halls), `available_only`, `sort` (`price_asc`, `price_desc`, `capacity_desc`, `name_asc`, `location_asc`), and pagination (`page`, `limit`).
- `GET /api/halls/suggestions?q=...&limit=...` — Real-time suggestions matching hall names, cities, towns/villages, districts, states, and PIN codes.
- `GET /api/halls/filter-options` — Distinct `states`, `districts`, `cities`, and `villages` populated from SQLite.
- `GET /api/halls/:id` — Returns complete hall details, structured address, contact info, and full `photos` array.
- `PUT /api/halls/:id/location` — Admin endpoint to update structured address fields and `latitude` / `longitude`.
- `GET /api/halls/:id/photos` — Lists all photos stored for a hall.
- `POST /api/halls/:id/photos` — Admin `multipart/form-data` multi-photo upload (supports JPG, JPEG, PNG, WEBP up to 5 MB each, up to 20 photos per hall).
- `POST /api/halls/:id/photos/:photo_id/replace` — Admin endpoint to replace an existing photo file while keeping its record.
- `POST /api/halls/:id/photos/:photo_id/cover` — Admin endpoint to promote a photo as the main cover image (`Halls.image_url` synced automatically).
- `DELETE /api/halls/:id/photos/:photo_id` — Admin endpoint to remove a photo from SQLite and disk (auto-promotes next photo if cover was deleted).
- `GET /uploads/halls/:hall_id/:file_name` — Serves uploaded hall images safely from persistent disk storage.

---

## Local Setup & Running

### Prerequisites
- GCC (`gcc` >= 10) and `make`
- Node.js & npm (to bundle the React frontend into `dist/`)
- Standard POSIX Linux/macOS environment

### Build & Start
```bash
npm install
npm run build
./build/hallease_server --webroot dist --port 3000
```
Or run in development mode:
```bash
npm run dev
```
Open `http://localhost:3000` in your browser.

### First-Run Administrator Setup
- On first launch, if `HALLEASE_ADMIN_EMAIL` and `HALLEASE_ADMIN_PASSWORD` are not set in the environment, click **Initialize Admin** in the top banner (or **Claim Admin** inside the Sign In dialog) to create the primary Facility Administrator account. Once claimed, the one-time setup endpoint permanently locks.
- Community members can register directly via **Sign In / Register -> Register Member**.

---

## Testing Instructions

### 1. C Module Unit & Integration Test Suite & Linting
```bash
npm run lint
make test
```
Verifies PBKDF2-HMAC-SHA256 hashing, input validators, one-time admin bootstrap, user auth, hall CRUD & search, magic-byte image validation, multi-photo uploads, cover selection, photo replacement/deletion, structured location updates, server-side pricing in `₹`, double-booking rejection (`409 Conflict`), maintenance-window booking prevention, cancellation ownership rules, and admin dashboard aggregates.

### 2. End-to-End HTTP API Test
```bash
sh tests/e2e_test.sh
```
Starts a temporary server instance on an isolated test database and upload directory, exercising authentication, hall creation, multipart photo uploads, `/uploads/...` serving, invalid file rejection (`400`), cover switching, replacement, deletion, location updates, bookings, and maintenance conflict checks via `curl`.

---

## Free Deployment Instructions (Render / Railway / Fly.io)

HallEase includes a production multi-stage `Dockerfile` that bundles the frontend, compiles the C binary, and serves everything directly on `$PORT` (default `3000`) with zero external runtime dependencies.

### Option A: Render (Free Web Service)
1. Push this repository to GitHub.
2. In Render, choose **New + -> Web Service** and connect your repository.
3. Select **Docker** as the Runtime and select the **Free** instance tier.
4. Add environment variables if desired: `HALLEASE_ADMIN_EMAIL`, `HALLEASE_ADMIN_PASSWORD`, `HALLEASE_UPLOAD_DIR=/app/data/uploads`.
5. Deploy — Render builds the Dockerfile and exposes your public `https://<app-name>.onrender.com` URL.

### Option B: Railway or Fly.io
1. Install the Railway or Fly CLI (`fly launch`).
2. Deploy directly from the `Dockerfile` (`fly deploy` or `railway up`).
3. Mount a persistent volume to `/app/data` to retain `hallease.db` and `/app/data/uploads/halls` across container restarts.
