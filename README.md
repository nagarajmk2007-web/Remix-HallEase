# HallEase — Community Hall Booking Management System

HallEase is a full-stack community hall booking, availability calendar, maintenance scheduling, and administrative management platform built with a **pure C11 backend** (**Mongoose** embedded HTTP server + **SQLite** C API) and a **vanilla HTML5, CSS3, and JavaScript frontend**.

---

## Technology Stack

- **Backend Language**: C11 (`gcc -std=c11 -Wall -Wextra -Werror`)
- **HTTP Server**: Cesanta Mongoose (`backend/vendor/mongoose.c`)
- **Database**: SQLite3 C API amalgamation (`backend/vendor/sqlite3.c`)
- **Authentication & Security**:
  - Pure C **PBKDF2-HMAC-SHA256** (10,000 iterations, random 16-byte `/dev/urandom` salt)
  - 256-bit cryptographic Bearer session tokens stored in SQLite `Sessions`
  - Parameterized prepared statements (`sqlite3_prepare_v2` / `sqlite3_bind_*`) across all queries
  - Atomic `BEGIN IMMEDIATE` transactions for double-booking and maintenance-conflict prevention
- **Frontend**: Pure HTML5 (`frontend/index.html`), CSS3 (`frontend/css/styles.css`), Vanilla ES6+ JavaScript (`frontend/js/api.js`, `frontend/js/calendar.js`, `frontend/js/app.js`)

---

## Project Structure

```text
backend/
  include/        # C headers (common.h, security.h, db.h, users.h, halls.h, bookings.h, maintenance.h, admin.h)
  src/            # Modular C implementations + main.c Mongoose HTTP router
  vendor/         # SQLite3 amalgamation & Mongoose C library
frontend/
  index.html      # Responsive SPA shell
  css/styles.css  # Civic architectural design system & print stylesheet
  js/             # api.js, calendar.js, app.js
tests/
  test_suite.c    # C unit & integration tests
  e2e_test.sh     # Live HTTP REST API end-to-end verification script
data/             # Persistent SQLite database (hallease.db)
Makefile          # Build, lint, test, and clean targets
Dockerfile        # Multi-stage container for zero-cost cloud hosting
```

---

## SQLite Database Schema

1. **`Users`** — Community members & administrators (`id`, `full_name`, `email`, `phone`, `organization`, `password_hash`, `role`, `is_active`, `created_at`)
2. **`Halls`** — Venue catalog (`id`, `name`, `location`, `capacity`, `price_per_hour`, `description`, `facilities`, `image_url`, `status`, `created_at`)
3. **`Bookings`** — Reservations (`id`, `booking_code`, `hall_id`, `user_id`, `event_title`, `event_type`, `attendees`, `booking_date`, `start_time`, `end_time`, `total_price`, `notes`, `status`, `admin_remarks`, `confirmation_code`, `created_at`, `updated_at`)
4. **`Maintenance`** — Facility maintenance windows (`id`, `hall_id`, `title`, `description`, `start_date`, `end_date`, `status`, `created_by`, `created_at`)
5. **`Admin`** — Administrator profile metadata linked to `Users` (`id`, `user_id`, `department`, `designation`, `permissions_level`, `last_login_at`, `created_at`)
6. **`Sessions`** — Active Bearer authentication sessions (`token`, `user_id`, `role`, `expires_at`, `created_at`)

---

## Local Setup & Running

### Prerequisites
- GCC (`gcc` >= 10) and `make`
- Standard POSIX Linux/macOS environment

### Build & Start
```bash
make all
./build/hallease_server --port 3000
```
Open `http://localhost:3000` in your browser.

### First-Run Administrator Setup
- On first launch, if `HALLEASE_ADMIN_EMAIL` and `HALLEASE_ADMIN_PASSWORD` are not set in the environment, click **Initialize Admin** in the top banner (or **Claim Admin** inside the Sign In dialog) to create the primary Facility Administrator account. Once claimed, the one-time setup endpoint permanently locks.
- Community members can register directly via **Sign In / Register -> Register Member**.

---

## Testing Instructions

### 1. C Module Unit & Integration Test Suite
```bash
make lint
make test
```
Verifies PBKDF2-HMAC-SHA256 hashing, input validators, one-time admin bootstrap, user auth, hall CRUD & search, server-side pricing, double-booking rejection (`409 Conflict`), maintenance-window booking prevention, cancellation ownership rules, and admin dashboard aggregates.

### 2. End-to-End HTTP API Test
```bash
sh tests/e2e_test.sh
```
Starts a temporary server instance on an isolated test database and exercises all REST API endpoints via `curl`.

---

## Free Deployment Instructions (Render / Railway / Fly.io)

HallEase includes a production multi-stage `Dockerfile` that compiles the C binary and serves the frontend directly on `$PORT` (default `3000`) with zero external runtime dependencies.

### Option A: Render (Free Web Service)
1. Push this repository to GitHub.
2. In Render, choose **New + -> Web Service** and connect your repository.
3. Select **Docker** as the Runtime and select the **Free** instance tier.
4. Add environment variables if desired: `HALLEASE_ADMIN_EMAIL`, `HALLEASE_ADMIN_PASSWORD`.
5. Deploy — Render builds the Dockerfile and exposes your public `https://<app-name>.onrender.com` URL.

### Option B: Railway or Fly.io
1. Install the Railway or Fly CLI (`fly launch`).
2. Deploy directly from the `Dockerfile` (`fly deploy` or `railway up`).
3. Mount a persistent volume to `/app/data` to retain `hallease.db` across container restarts.
