/* =========================================================================
 * HallEase — Community Hall Booking Management System Frontend Controller
 * Pure Vanilla JavaScript (ES6+) backed by C / Mongoose / SQLite REST API
 * ========================================================================= */

(function () {
  const API = window.HallEaseAPI;
  const Calendar = window.HallEaseCalendar;

  const PRESET_HALL_IMAGES = [
    { label: "Grand Civic Auditorium", url: "/src/assets/images/hall_grand_civic_1795424377085.jpg" },
    { label: "Cedar Courtyard Pavilion", url: "/src/assets/images/hall_garden_pavilion_1795424381429.jpg" },
    { label: "Heritage Limestone Rotunda", url: "/src/assets/images/hall_heritage_rotunda_1795424380352.jpg" },
    { label: "Commons Lecture & Workshop Hall", url: "/src/assets/images/hall_studio_commons_1795424381368.jpg" },
    { label: "Lakeside Terrace Banquet Hall", url: "/src/assets/images/hall_lakeside_banquet_1795424381231.jpg" }
  ];

  const state = {
    view: "halls", /* halls | hall-detail | my-bookings | admin-dashboard | admin-bookings | admin-halls | admin-maintenance | admin-users */
    user: null,
    adminExists: true,
    halls: [],
    hallFilters: {
      search: "",
      location: "",
      min_capacity: "",
      max_price: "",
      status: ""
    },
    selectedHall: null,
    calendarMonth: getCurrentMonth(),
    calendarDate: getTodayDate(),
    calendarData: { bookings: [], maintenance: [] },
    myBookings: [],
    myBookingsFilter: "",
    adminDashboard: null,
    adminBookings: [],
    adminBookingsFilter: "",
    adminMaintenance: [],
    adminUsers: []
  };

  function getTodayDate() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  function getCurrentMonth() {
    return getTodayDate().slice(0, 7);
  }

  function esc(str) {
    const div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
  }

  function statusClass(status) {
    const s = String(status || "").toLowerCase().replace(/\s+/g, "-");
    return "status-" + s;
  }

  function formatMoney(val) {
    const n = Number(val || 0);
    return "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function toast(message, type) {
    const container = document.getElementById("toast-container");
    const el = document.createElement("div");
    el.className = "toast" + (type === "error" ? " is-error" : type === "success" ? " is-success" : "");
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 4200);
  }

  /* =========================================================================
   * Modal Helpers
   * ========================================================================= */

  function openModal(title, htmlContent) {
    const root = document.getElementById("modal-root");
    document.getElementById("modal-title").textContent = title;
    document.getElementById("modal-body").innerHTML = htmlContent;
    root.classList.remove("hidden");
  }

  function closeModal() {
    const root = document.getElementById("modal-root");
    root.classList.add("hidden");
    document.getElementById("modal-body").innerHTML = "";
  }

  /* =========================================================================
   * Navigation & Chrome Sync
   * ========================================================================= */

  function toggleMobileSidebar(open) {
    const sb = document.getElementById("sidebar");
    const bd = document.getElementById("sidebar-backdrop");
    if (open) {
      sb.classList.add("is-open");
      bd.classList.add("is-open");
    } else {
      sb.classList.remove("is-open");
      bd.classList.remove("is-open");
    }
  }

  function syncChrome() {
    const isAdmin = state.user && state.user.role === "admin";

    /* Sidebar user summary */
    const nameEl = document.getElementById("sidebar-user-name");
    const metaEl = document.getElementById("sidebar-user-meta");
    const authBtn = document.getElementById("btn-sidebar-auth");
    const logoutBtn = document.getElementById("btn-sidebar-logout");
    const topAction = document.getElementById("btn-topbar-action");
    const adminGroup = document.getElementById("admin-nav-group");

    if (state.user) {
      nameEl.textContent = state.user.full_name;
      metaEl.textContent = (isAdmin ? "Administrator" : "Member") + " · " + state.user.email;
      authBtn.classList.add("hidden");
      logoutBtn.classList.remove("hidden");
      topAction.textContent = isAdmin ? "Admin Dashboard" : "My Bookings";
      topAction.onclick = () => navigate(isAdmin ? "admin-dashboard" : "my-bookings");
    } else {
      nameEl.textContent = "Guest Visitor";
      metaEl.textContent = "Sign in to reserve halls";
      authBtn.classList.remove("hidden");
      logoutBtn.classList.add("hidden");
      topAction.textContent = "Sign In / Register";
      topAction.onclick = () => openAuthModal("login");
    }

    /* Admin nav visibility: show to admins, or show a clean entry point if no admin initialized yet */
    adminGroup.classList.toggle("hidden", !isAdmin);

    /* Bootstrap notice banner if no admin account exists yet */
    const banner = document.getElementById("admin-bootstrap-banner");
    banner.classList.toggle("hidden", state.adminExists);

    /* Highlight active sidebar item */
    document.querySelectorAll(".nav-item").forEach((btn) => {
      const target = btn.getAttribute("data-nav");
      const active = target === state.view || (state.view === "hall-detail" && target === "halls");
      btn.classList.toggle("is-active", active);
    });

    /* Contextual breadcrumb */
    const titles = {
      "halls": "Community Portal / Browse Halls",
      "hall-detail": "Community Portal / Hall Availability & Booking",
      "my-bookings": "Community Portal / My Bookings",
      "admin-dashboard": "Administration / Dashboard",
      "admin-bookings": "Administration / Booking Requests",
      "admin-halls": "Administration / Manage Halls",
      "admin-maintenance": "Administration / Maintenance Schedule",
      "admin-users": "Administration / User Directory"
    };
    document.getElementById("topbar-breadcrumb").textContent = titles[state.view] || "HallEase";
  }

  async function navigate(view, opts) {
    state.view = view;
    toggleMobileSidebar(false);

    if (view.startsWith("admin-") && (!state.user || state.user.role !== "admin")) {
      syncChrome();
      renderProtectedPrompt("Administrator Access Required",
        "Sign in with an administrator account to manage halls, approve bookings, and schedule facility maintenance.");
      return;
    }

    if (view === "my-bookings" && !state.user) {
      syncChrome();
      renderProtectedPrompt("Member Sign-In Required",
        "Sign in or create a free community member account to view your booking history and confirmation records.");
      return;
    }

    syncChrome();

    if (view === "halls") await loadAndRenderHalls();
    else if (view === "hall-detail") await loadAndRenderHallDetail(opts && opts.hallId);
    else if (view === "my-bookings") await loadAndRenderMyBookings();
    else if (view === "admin-dashboard") await loadAndRenderAdminDashboard();
    else if (view === "admin-bookings") await loadAndRenderAdminBookings();
    else if (view === "admin-halls") await loadAndRenderAdminHalls();
    else if (view === "admin-maintenance") await loadAndRenderAdminMaintenance();
    else if (view === "admin-users") await loadAndRenderAdminUsers();
  }

  function renderProtectedPrompt(title, message) {
    const vp = document.getElementById("main-viewport");
    vp.innerHTML = `
      <div class="empty-state">
        <h2>${esc(title)}</h2>
        <p>${esc(message)}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap;justify-content:center;margin-top:6px;">
          <button type="button" class="btn btn-primary" id="prompt-signin-btn">Sign In</button>
          <button type="button" class="btn btn-secondary" id="prompt-register-btn">Create Member Account</button>
          ${!state.adminExists ? `<button type="button" class="btn btn-secondary" id="prompt-admin-setup-btn">Initialize Admin</button>` : ""}
        </div>
      </div>
    `;
    vp.querySelector("#prompt-signin-btn").addEventListener("click", () => openAuthModal("login"));
    vp.querySelector("#prompt-register-btn").addEventListener("click", () => openAuthModal("register"));
    const admBtn = vp.querySelector("#prompt-admin-setup-btn");
    if (admBtn) admBtn.addEventListener("click", () => openAuthModal("setup-admin"));
  }

  /* =========================================================================
   * Authentication Modals (Sign In / Register / One-Time Admin Setup)
   * ========================================================================= */

  function openAuthModal(initialTab) {
    const tab = initialTab || "login";
    const showAdminSetup = !state.adminExists;

    openModal("Account Access", `
      <div style="display:flex;flex-direction:column;gap:16px;">
        <div class="segmented-tabs" id="auth-tabs">
          <button type="button" class="seg-tab ${tab === "login" ? "is-active" : ""}" data-auth-tab="login">Sign In</button>
          <button type="button" class="seg-tab ${tab === "register" ? "is-active" : ""}" data-auth-tab="register">Register Member</button>
          ${showAdminSetup ? `<button type="button" class="seg-tab ${tab === "setup-admin" ? "is-active" : ""}" data-auth-tab="setup-admin">Claim Admin</button>` : ""}
        </div>
        <div id="auth-form-container"></div>
      </div>
    `);

    function renderAuthTab(activeTab) {
      document.querySelectorAll("[data-auth-tab]").forEach((b) => {
        b.classList.toggle("is-active", b.getAttribute("data-auth-tab") === activeTab);
      });
      const container = document.getElementById("auth-form-container");

      if (activeTab === "login") {
        container.innerHTML = `
          <form id="form-login" class="form-grid">
            <div class="form-field span-2">
              <label class="form-label" for="login-email">Email Address</label>
              <input class="input" id="login-email" type="email" required placeholder="you@organization.org" />
            </div>
            <div class="form-field span-2">
              <label class="form-label" for="login-password">Password</label>
              <input class="input" id="login-password" type="password" required placeholder="Enter your password" />
            </div>
            <div id="auth-error" class="form-field span-2 availability-feedback bad hidden"></div>
            <div class="form-field span-2">
              <button type="submit" class="btn btn-primary btn-full">Sign In</button>
            </div>
          </form>
        `;
        container.querySelector("#form-login").addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = container.querySelector("#auth-error");
          errEl.classList.add("hidden");
          try {
            const res = await API.login({
              email: container.querySelector("#login-email").value,
              password: container.querySelector("#login-password").value
            });
            API.setToken(res.token);
            state.user = res.user;
            closeModal();
            toast("Signed in as " + res.user.full_name, "success");
            navigate(res.user.role === "admin" ? "admin-dashboard" : state.view);
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove("hidden");
          }
        });
      } else if (activeTab === "register") {
        container.innerHTML = `
          <form id="form-register" class="form-grid">
            <div class="form-field span-2">
              <label class="form-label" for="reg-name">Full Name</label>
              <input class="input" id="reg-name" type="text" required minlength="2" placeholder="Alex Rivera" />
            </div>
            <div class="form-field">
              <label class="form-label" for="reg-email">Email Address</label>
              <input class="input" id="reg-email" type="email" required placeholder="alex@community.org" />
            </div>
            <div class="form-field">
              <label class="form-label" for="reg-phone">Phone Number</label>
              <input class="input" id="reg-phone" type="tel" placeholder="+1-555-0123" />
            </div>
            <div class="form-field span-2">
              <label class="form-label" for="reg-org">Organization / Group (Optional)</label>
              <input class="input" id="reg-org" type="text" placeholder="Neighborhood Arts Council" />
            </div>
            <div class="form-field span-2">
              <label class="form-label" for="reg-pass">Password (min 6 characters)</label>
              <input class="input" id="reg-pass" type="password" required minlength="6" placeholder="Create a password" />
            </div>
            <div id="auth-error" class="form-field span-2 availability-feedback bad hidden"></div>
            <div class="form-field span-2">
              <button type="submit" class="btn btn-primary btn-full">Create Member Account</button>
            </div>
          </form>
        `;
        container.querySelector("#form-register").addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = container.querySelector("#auth-error");
          errEl.classList.add("hidden");
          try {
            const res = await API.register({
              full_name: container.querySelector("#reg-name").value,
              email: container.querySelector("#reg-email").value,
              phone: container.querySelector("#reg-phone").value,
              organization: container.querySelector("#reg-org").value,
              password: container.querySelector("#reg-pass").value
            });
            API.setToken(res.token);
            state.user = res.user;
            closeModal();
            toast("Welcome to HallEase, " + res.user.full_name, "success");
            navigate(state.view);
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove("hidden");
          }
        });
      } else if (activeTab === "setup-admin") {
        container.innerHTML = `
          <form id="form-admin-setup" class="form-grid">
            <div class="form-field span-2" style="font-size:13.5px;color:var(--ink-secondary);">
              Initialize the primary Facility Administrator account for this HallEase workspace. This one-time setup locks automatically once claimed.
            </div>
            <div class="form-field span-2">
              <label class="form-label" for="adm-name">Administrator Name</label>
              <input class="input" id="adm-name" type="text" required minlength="2" placeholder="Facilities Director" />
            </div>
            <div class="form-field">
              <label class="form-label" for="adm-email">Admin Email</label>
              <input class="input" id="adm-email" type="email" required placeholder="admin@civicportal.org" />
            </div>
            <div class="form-field">
              <label class="form-label" for="adm-phone">Direct Phone</label>
              <input class="input" id="adm-phone" type="tel" placeholder="+1-555-0100" />
            </div>
            <div class="form-field span-2">
              <label class="form-label" for="adm-pass">Admin Password (min 8 characters)</label>
              <input class="input" id="adm-pass" type="password" required minlength="8" placeholder="Choose a strong password" />
            </div>
            <div id="auth-error" class="form-field span-2 availability-feedback bad hidden"></div>
            <div class="form-field span-2">
              <button type="submit" class="btn btn-primary btn-full">Initialize Admin Account</button>
            </div>
          </form>
        `;
        container.querySelector("#form-admin-setup").addEventListener("submit", async (e) => {
          e.preventDefault();
          const errEl = container.querySelector("#auth-error");
          errEl.classList.add("hidden");
          try {
            const res = await API.setupAdmin({
              full_name: container.querySelector("#adm-name").value,
              email: container.querySelector("#adm-email").value,
              phone: container.querySelector("#adm-phone").value,
              password: container.querySelector("#adm-pass").value
            });
            API.setToken(res.token);
            state.user = res.user;
            state.adminExists = true;
            closeModal();
            toast("Administrator account initialized.", "success");
            navigate("admin-dashboard");
          } catch (err) {
            errEl.textContent = err.message;
            errEl.classList.remove("hidden");
          }
        });
      }
    }

    document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
      btn.addEventListener("click", () => renderAuthTab(btn.getAttribute("data-auth-tab")));
    });
    renderAuthTab(tab);
  }

  /* =========================================================================
   * View 1: Browse Community Halls & Search / Filter
   * ========================================================================= */

  async function loadAndRenderHalls() {
    const vp = document.getElementById("main-viewport");
    try {
      const data = await API.listHalls(state.hallFilters);
      state.halls = data.halls || [];
    } catch (err) {
      toast(err.message, "error");
      state.halls = [];
    }

    const totalCap = state.halls.reduce((acc, h) => acc + (h.capacity || 0), 0);
    const availCount = state.halls.filter((h) => h.status === "Available").length;
    const minRate = state.halls.length ? Math.min(...state.halls.map((h) => h.price_per_hour)) : 0;

    vp.innerHTML = `
      <section class="hero-split" aria-label="Civic Venue Overview">
        <div class="hero-copy">
          <div>
            <h1 class="hero-headline">Reserve civic halls with live calendar clarity</h1>
            <p class="hero-desc">Explore municipal auditoriums, neighborhood pavilions, and lakeside banquet venues. Check real-time availability, compare capacity and facilities, and submit instant booking requests.</p>
          </div>
          <div class="hero-metrics">
            <div>
              <div class="hero-metric-val">${state.halls.length}</div>
              <div class="hero-metric-lbl">Listed Venues</div>
            </div>
            <div>
              <div class="hero-metric-val">${availCount}</div>
              <div class="hero-metric-lbl">Open for Booking</div>
            </div>
            <div>
              <div class="hero-metric-val">${totalCap.toLocaleString()}</div>
              <div class="hero-metric-lbl">Combined Guest Capacity</div>
            </div>
            <div>
              <div class="hero-metric-val">${formatMoney(minRate)}</div>
              <div class="hero-metric-lbl">Starting Hourly Rate</div>
            </div>
          </div>
        </div>
        <div class="hero-media">
          <img src="/src/assets/images/hall_grand_civic_1795424377085.jpg" alt="Grand Civic Auditorium interior" referrerpolicy="no-referrer"
               onerror="this.style.display='none';this.nextElementSibling.classList.remove('hidden');" />
          <div class="hall-media-fallback hidden">Grand Civic Auditorium</div>
        </div>
      </section>

      <form id="hall-filter-form" class="filter-bar" aria-label="Search and filter halls">
        <div class="form-field">
          <label class="form-label" for="f-search">Search Hall or Facility</label>
          <input class="input" id="f-search" type="search" value="${esc(state.hallFilters.search)}" placeholder="Auditorium, kitchen, projector..." />
        </div>
        <div class="form-field">
          <label class="form-label" for="f-location">Location / District</label>
          <input class="input" id="f-location" type="text" value="${esc(state.hallFilters.location)}" placeholder="Downtown, Old Town..." />
        </div>
        <div class="form-field">
          <label class="form-label" for="f-cap">Min Guests</label>
          <input class="input" id="f-cap" type="number" min="0" value="${esc(state.hallFilters.min_capacity)}" placeholder="100" />
        </div>
        <div class="form-field">
          <label class="form-label" for="f-price">Max ₹/hr</label>
          <input class="input" id="f-price" type="number" min="0" step="5" value="${esc(state.hallFilters.max_price)}" placeholder="200" />
        </div>
        <div style="display:flex;gap:8px;">
          <button type="submit" class="btn btn-primary">Filter</button>
          <button type="button" class="btn btn-secondary" id="f-reset">Reset</button>
        </div>
      </form>

      ${state.halls.length === 0 ? `
        <div class="empty-state">
          <h3>No matching community halls</h3>
          <p>Try widening your guest capacity, price ceiling, or location search terms.</p>
          <button type="button" class="btn btn-secondary" id="empty-reset-btn">Clear Filters</button>
        </div>
      ` : `
        <div class="halls-grid">
          ${state.halls.map((h) => `
            <article class="hall-card">
              <div class="hall-media">
                <img src="${esc(h.image_url)}" alt="${esc(h.name)}" referrerpolicy="no-referrer"
                     onerror="this.style.display='none';this.nextElementSibling.classList.remove('hidden');" />
                <div class="hall-media-fallback hidden">${esc(h.name)}</div>
              </div>
              <div class="hall-card-body">
                <div class="hall-title-row">
                  <h2 class="hall-name">${esc(h.name)}</h2>
                  <span class="status-label ${statusClass(h.status)}">${esc(h.status)}</span>
                </div>
                <div class="hall-meta-line">
                  <span>${esc(h.location)}</span>
                  <span aria-hidden="true">·</span>
                  <span class="tabular">${h.capacity} guests</span>
                </div>
                <p class="hall-desc">${esc(h.description)}</p>
                <div class="hall-facilities-text">${esc(h.facilities)}</div>
                <div class="hall-card-footer">
                  <div class="hall-price">${formatMoney(h.price_per_hour)} <span>/ hour</span></div>
                  <button type="button" class="btn btn-primary btn-sm" data-open-hall="${h.id}">Check Availability</button>
                </div>
              </div>
            </article>
          `).join("")}
        </div>
      `}
    `;

    const form = vp.querySelector("#hall-filter-form");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      state.hallFilters = {
        search: vp.querySelector("#f-search").value.trim(),
        location: vp.querySelector("#f-location").value.trim(),
        min_capacity: vp.querySelector("#f-cap").value.trim(),
        max_price: vp.querySelector("#f-price").value.trim(),
        status: ""
      };
      loadAndRenderHalls();
    });

    const resetAction = () => {
      state.hallFilters = { search: "", location: "", min_capacity: "", max_price: "", status: "" };
      loadAndRenderHalls();
    };
    vp.querySelector("#f-reset").addEventListener("click", resetAction);
    const emptyReset = vp.querySelector("#empty-reset-btn");
    if (emptyReset) emptyReset.addEventListener("click", resetAction);

    vp.querySelectorAll("[data-open-hall]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const hallId = parseInt(btn.getAttribute("data-open-hall"), 10);
        navigate("hall-detail", { hallId });
      });
    });
  }

  /* =========================================================================
   * View 2: Hall Detail, Interactive Monthly Calendar & Booking Form
   * ========================================================================= */

  async function loadAndRenderHallDetail(hallId) {
    const id = hallId || (state.selectedHall && state.selectedHall.id);
    if (!id) { navigate("halls"); return; }

    const vp = document.getElementById("main-viewport");
    try {
      const calData = await API.getHallCalendar(id, state.calendarMonth);
      state.selectedHall = calData.hall;
      state.calendarData = { bookings: calData.bookings || [], maintenance: calData.maintenance || [] };
    } catch (err) {
      toast(err.message, "error");
      navigate("halls");
      return;
    }

    const h = state.selectedHall;
    const facilitiesList = (h.facilities || "").split(",").map((s) => s.trim()).filter(Boolean);

    vp.innerHTML = `
      <div class="page-header">
        <div>
          <button type="button" class="btn btn-secondary btn-sm" id="btn-back-halls" style="margin-bottom:12px;">Back to Halls</button>
          <h1 class="page-title">${esc(h.name)}</h1>
          <div class="hall-meta-line" style="margin-top:6px;">
            <span>${esc(h.location)}</span>
            <span aria-hidden="true">·</span>
            <span class="tabular">Capacity ${h.capacity} guests</span>
            <span aria-hidden="true">·</span>
            <span class="tabular">${formatMoney(h.price_per_hour)} / hour</span>
            <span aria-hidden="true">·</span>
            <span class="status-label ${statusClass(h.status)}">${esc(h.status)}</span>
          </div>
        </div>
      </div>

      <div class="detail-layout">
        <div style="display:flex;flex-direction:column;gap:24px;">
          <section class="panel">
            <div class="detail-photo">
              <img src="${esc(h.image_url)}" alt="${esc(h.name)}" referrerpolicy="no-referrer"
                   onerror="this.style.display='none';this.nextElementSibling.classList.remove('hidden');" />
              <div class="hall-media-fallback hidden">${esc(h.name)}</div>
            </div>
            <p style="color:var(--ink-secondary);margin-bottom:16px;">${esc(h.description)}</p>
            <div style="padding-top:14px;border-top:1px solid var(--border);">
              <strong style="font-size:13.5px;display:block;margin-bottom:8px;">Included Facilities & Amenities</strong>
              <div style="font-size:13.5px;color:var(--muted);">${esc(facilitiesList.join(" · "))}</div>
            </div>
          </section>

          <section class="panel">
            <div class="panel-header">
              <h2 class="panel-title">Availability Calendar</h2>
              <span style="font-size:12.5px;color:var(--muted);">Select a date to inspect time slots</span>
            </div>
            <div id="hall-calendar-mount"></div>
          </section>
        </div>

        <section class="panel" style="position:sticky;top:88px;">
          <div class="panel-header">
            <h2 class="panel-title">Request Reservation</h2>
            <span class="tabular" style="font-weight:600;color:var(--accent);">${formatMoney(h.price_per_hour)}/hr</span>
          </div>

          <form id="booking-request-form" class="form-grid">
            <div class="form-field span-2">
              <label class="form-label" for="bk-title">Event Title</label>
              <input class="input" id="bk-title" type="text" required minlength="3" placeholder="Annual Community Town Hall" />
            </div>
            <div class="form-field">
              <label class="form-label" for="bk-type">Event Type</label>
              <select class="select" id="bk-type">
                <option value="Community Gathering">Community Gathering</option>
                <option value="Town Hall Meeting">Town Hall Meeting</option>
                <option value="Cultural Performance">Cultural Performance</option>
                <option value="Workshop & Seminar">Workshop & Seminar</option>
                <option value="Fundraiser Banquet">Fundraiser Banquet</option>
                <option value="Private Celebration">Private Celebration</option>
              </select>
            </div>
            <div class="form-field">
              <label class="form-label" for="bk-attendees">Expected Guests (Max ${h.capacity})</label>
              <input class="input" id="bk-attendees" type="number" min="1" max="${h.capacity}" value="${Math.min(50, h.capacity)}" required />
            </div>
            <div class="form-field span-2">
              <label class="form-label" for="bk-date">Event Date</label>
              <input class="input tabular" id="bk-date" type="date" value="${esc(state.calendarDate)}" required />
            </div>
            <div class="form-field">
              <label class="form-label" for="bk-start">Start Time</label>
              <input class="input tabular" id="bk-start" type="time" value="10:00" required />
            </div>
            <div class="form-field">
              <label class="form-label" for="bk-end">End Time</label>
              <input class="input tabular" id="bk-end" type="time" value="13:00" required />
            </div>
            <div class="form-field span-2">
              <label class="form-label" for="bk-notes">Setup & Equipment Notes</label>
              <textarea class="textarea" id="bk-notes" placeholder="Seating layout, microphone count, catering access..."></textarea>
            </div>

            <div class="form-field span-2">
              <div class="price-summary-box">
                <span style="font-size:13.5px;color:var(--ink-secondary);" id="bk-duration-label">3.0 hours estimated</span>
                <strong class="tabular" style="font-size:1.15rem;" id="bk-total-label">${formatMoney(h.price_per_hour * 3)}</strong>
              </div>
            </div>

            <div id="bk-avail-result" class="form-field span-2 availability-feedback hidden"></div>

            <div class="form-field span-2" style="display:flex;flex-direction:row;gap:10px;">
              <button type="button" class="btn btn-secondary" id="btn-check-slot" style="flex:1;">Check Slot</button>
              <button type="submit" class="btn btn-primary" style="flex:1.4;">${state.user ? "Submit Booking Request" : "Sign In to Book"}</button>
            </div>
          </form>
        </section>
      </div>
    `;

    vp.querySelector("#btn-back-halls").addEventListener("click", () => navigate("halls"));

    function mountCalendar() {
      Calendar.render(vp.querySelector("#hall-calendar-mount"), {
        month: state.calendarMonth,
        selectedDate: state.calendarDate,
        bookings: state.calendarData.bookings,
        maintenance: state.calendarData.maintenance,
        onMonthChange: async (newMonth) => {
          state.calendarMonth = newMonth;
          await loadAndRenderHallDetail(h.id);
        },
        onSelectDate: (dateStr) => {
          state.calendarDate = dateStr;
          const dateInput = vp.querySelector("#bk-date");
          if (dateInput) dateInput.value = dateStr;
          mountCalendar();
          runSlotCheck(true);
        }
      });
    }
    mountCalendar();

    const bkDate = vp.querySelector("#bk-date");
    const bkStart = vp.querySelector("#bk-start");
    const bkEnd = vp.querySelector("#bk-end");
    const durLabel = vp.querySelector("#bk-duration-label");
    const totLabel = vp.querySelector("#bk-total-label");
    const availEl = vp.querySelector("#bk-avail-result");

    function updatePricePreview() {
      const [sh, sm] = (bkStart.value || "00:00").split(":").map(Number);
      const [eh, em] = (bkEnd.value || "00:00").split(":").map(Number);
      const mins = (eh * 60 + em) - (sh * 60 + sm);
      if (mins > 0) {
        const hrs = mins / 60;
        durLabel.textContent = hrs.toFixed(1) + " hours estimated";
        totLabel.textContent = formatMoney(hrs * h.price_per_hour);
      } else {
        durLabel.textContent = "Invalid time range";
        totLabel.textContent = "₹0.00";
      }
    }

    async function runSlotCheck(silentErrors) {
      updatePricePreview();
      if (!bkDate.value || !bkStart.value || !bkEnd.value) return;
      try {
        const res = await API.checkAvailability(h.id, bkDate.value, bkStart.value, bkEnd.value);
        availEl.textContent = res.reason;
        availEl.className = "form-field span-2 availability-feedback " + (res.available ? "ok" : "bad");
      } catch (err) {
        if (!silentErrors) {
          availEl.textContent = err.message;
          availEl.className = "form-field span-2 availability-feedback bad";
        }
      }
    }

    [bkDate, bkStart, bkEnd].forEach((inp) => inp.addEventListener("change", () => runSlotCheck(true)));
    vp.querySelector("#btn-check-slot").addEventListener("click", () => runSlotCheck(false));
    runSlotCheck(true);

    vp.querySelector("#booking-request-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.user) {
        openAuthModal("login");
        return;
      }
      try {
        const payload = {
          hall_id: h.id,
          event_title: vp.querySelector("#bk-title").value.trim(),
          event_type: vp.querySelector("#bk-type").value,
          attendees: parseInt(vp.querySelector("#bk-attendees").value, 10),
          booking_date: bkDate.value,
          start_time: bkStart.value,
          end_time: bkEnd.value,
          notes: vp.querySelector("#bk-notes").value.trim()
        };
        const res = await API.createBooking(payload);
        toast("Booking request submitted (" + res.booking.booking_code + ")", "success");
        openConfirmationModal(res.booking);
        await loadAndRenderHallDetail(h.id);
      } catch (err) {
        availEl.textContent = err.message;
        availEl.className = "form-field span-2 availability-feedback bad";
        toast(err.message, "error");
      }
    });
  }

  /* =========================================================================
   * Confirmation Record Modal (Printable Certificate)
   * ========================================================================= */

  function openConfirmationModal(b) {
    openModal("Booking Confirmation Record", `
      <div class="certificate-box">
        <div class="certificate-head">
          <div>
            <div style="font-size:12px;color:var(--muted);">HallEase Official Reservation Record</div>
            <h3 style="font-size:1.25rem;margin-top:2px;">${esc(b.event_title)}</h3>
            <div class="tabular" style="font-size:13px;color:var(--muted);margin-top:4px;">Ref: ${esc(b.booking_code)}${b.confirmation_code ? " · Confirmation: " + esc(b.confirmation_code) : ""}</div>
          </div>
          <span class="status-label ${statusClass(b.status)}">${esc(b.status)}</span>
        </div>

        <div class="certificate-grid">
          <div><div class="cert-label">Community Hall</div><div class="cert-val">${esc(b.hall_name)}</div></div>
          <div><div class="cert-label">Location</div><div class="cert-val">${esc(b.hall_location)}</div></div>
          <div><div class="cert-label">Event Date</div><div class="cert-val tabular">${esc(b.booking_date)}</div></div>
          <div><div class="cert-label">Time Window</div><div class="cert-val tabular">${esc(b.start_time)} – ${esc(b.end_time)}</div></div>
          <div><div class="cert-label">Organizer</div><div class="cert-val">${esc(b.user_name)}</div></div>
          <div><div class="cert-label">Expected Guests</div><div class="cert-val tabular">${b.attendees} guests</div></div>
          <div><div class="cert-label">Event Category</div><div class="cert-val">${esc(b.event_type)}</div></div>
          <div><div class="cert-label">Total Fee</div><div class="cert-val tabular">${formatMoney(b.total_price)}</div></div>
        </div>

        ${b.notes ? `<div style="font-size:13px;color:var(--ink-secondary);padding-top:10px;border-top:1px solid var(--border);"><strong>Organizer Notes:</strong> ${esc(b.notes)}</div>` : ""}
        ${b.admin_remarks ? `<div style="font-size:13px;color:var(--ink-secondary);padding-top:10px;border-top:1px solid var(--border);"><strong>Administrator Remarks:</strong> ${esc(b.admin_remarks)}</div>` : ""}

        <div class="no-print" style="display:flex;justify-content:flex-end;gap:10px;padding-top:8px;">
          <button type="button" class="btn btn-secondary" id="cert-print-btn">Print Record</button>
          <button type="button" class="btn btn-primary" id="cert-close-btn">Done</button>
        </div>
      </div>
    `);

    document.getElementById("cert-print-btn").addEventListener("click", () => window.print());
    document.getElementById("cert-close-btn").addEventListener("click", closeModal);
  }

  /* =========================================================================
   * View 3: My Bookings History & Cancellation
   * ========================================================================= */

  async function loadAndRenderMyBookings() {
    const vp = document.getElementById("main-viewport");
    try {
      const data = await API.myBookings(state.myBookingsFilter);
      state.myBookings = data.bookings || [];
    } catch (err) {
      toast(err.message, "error");
      state.myBookings = [];
    }

    const statuses = ["", "Pending", "Approved", "Rejected", "Cancelled"];

    vp.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">My Bookings</h1>
          <p class="page-subtitle">Track reservation requests, download confirmation records, or cancel eligible bookings.</p>
        </div>
        <button type="button" class="btn btn-primary" id="mybk-browse-btn">Book Another Hall</button>
      </div>

      <div style="margin-bottom:18px;">
        <div class="segmented-tabs">
          ${statuses.map((st) => `
            <button type="button" class="seg-tab ${state.myBookingsFilter === st ? "is-active" : ""}" data-mybk-filter="${esc(st)}">
              ${st || "All Requests"}
            </button>
          `).join("")}
        </div>
      </div>

      ${state.myBookings.length === 0 ? `
        <div class="empty-state">
          <h3>No booking records found</h3>
          <p>Browse our community halls to check live calendar dates and submit your first booking request.</p>
          <button type="button" class="btn btn-primary" id="empty-browse-btn">Browse Community Halls</button>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Community Hall</th>
                <th>Event Title</th>
                <th>Date</th>
                <th>Time</th>
                <th class="num-col">Fee</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${state.myBookings.map((b) => `
                <tr>
                  <td class="tabular">${esc(b.booking_code)}</td>
                  <td><strong>${esc(b.hall_name)}</strong><div style="font-size:12px;color:var(--muted);">${esc(b.hall_location)}</div></td>
                  <td>${esc(b.event_title)}${b.admin_remarks ? `<div style="font-size:12px;color:var(--muted);">Note: ${esc(b.admin_remarks)}</div>` : ""}</td>
                  <td class="tabular">${esc(b.booking_date)}</td>
                  <td class="tabular">${esc(b.start_time)}–${esc(b.end_time)}</td>
                  <td class="num-col">${formatMoney(b.total_price)}</td>
                  <td><span class="status-label ${statusClass(b.status)}">${esc(b.status)}</span></td>
                  <td>
                    <div class="row-actions">
                      <button type="button" class="btn btn-secondary btn-sm" data-view-conf="${b.id}">Record</button>
                      ${(b.status === "Pending" || b.status === "Approved") ? `
                        <button type="button" class="btn btn-danger btn-sm" data-cancel-bk="${b.id}" data-cancel-code="${esc(b.booking_code)}">Cancel</button>
                      ` : ""}
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    `;

    const browseFn = () => navigate("halls");
    vp.querySelector("#mybk-browse-btn").addEventListener("click", browseFn);
    const eb = vp.querySelector("#empty-browse-btn");
    if (eb) eb.addEventListener("click", browseFn);

    vp.querySelectorAll("[data-mybk-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.myBookingsFilter = btn.getAttribute("data-mybk-filter");
        loadAndRenderMyBookings();
      });
    });

    vp.querySelectorAll("[data-view-conf]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-view-conf"), 10);
        const found = state.myBookings.find((x) => x.id === id);
        if (found) openConfirmationModal(found);
      });
    });

    vp.querySelectorAll("[data-cancel-bk]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-cancel-bk"), 10);
        const code = btn.getAttribute("data-cancel-code");
        openConfirmDialog(
          "Cancel Reservation",
          `Are you sure you want to cancel booking ${code}? This immediately frees the time slot for other community members.`,
          "Confirm Cancellation",
          async () => {
            await API.cancelBooking(id);
            toast("Booking " + code + " cancelled.", "success");
            loadAndRenderMyBookings();
          }
        );
      });
    });
  }

  function openConfirmDialog(title, message, confirmLabel, onConfirm) {
    openModal(title, `
      <p style="color:var(--ink-secondary);margin-bottom:20px;">${esc(message)}</p>
      <div style="display:flex;justify-content:flex-end;gap:10px;">
        <button type="button" class="btn btn-secondary" id="dlg-cancel">Keep</button>
        <button type="button" class="btn btn-danger" id="dlg-confirm">${esc(confirmLabel)}</button>
      </div>
    `);
    document.getElementById("dlg-cancel").addEventListener("click", closeModal);
    document.getElementById("dlg-confirm").addEventListener("click", async () => {
      try {
        await onConfirm();
        closeModal();
      } catch (err) {
        toast(err.message, "error");
      }
    });
  }

  /* =========================================================================
   * View 4: Admin Dashboard
   * ========================================================================= */

  async function loadAndRenderAdminDashboard() {
    const vp = document.getElementById("main-viewport");
    try {
      const [dash, bks, mnt] = await Promise.all([
        API.adminDashboard(),
        API.adminBookings({ status: "Pending" }),
        API.listMaintenance({ status: "Scheduled" })
      ]);
      state.adminDashboard = dash;
      state.adminBookings = bks.bookings || [];
      state.adminMaintenance = mnt.maintenance || [];
    } catch (err) {
      toast(err.message, "error");
      return;
    }

    const s = state.adminDashboard.stats;
    const prof = state.adminDashboard.admin_profile;

    vp.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Operations Dashboard</h1>
          <p class="page-subtitle">${esc(prof.designation || "Facility Administrator")} · ${esc(prof.department || "Civic Facilities & Operations")}</p>
        </div>
        <div style="display:flex;gap:10px;">
          <button type="button" class="btn btn-secondary" id="dash-add-maint">Schedule Maintenance</button>
          <button type="button" class="btn btn-primary" id="dash-add-hall">Add Community Hall</button>
        </div>
      </div>

      <section class="kpi-grid" aria-label="Key facility metrics">
        <div class="kpi-card">
          <div class="kpi-label">Total Halls</div>
          <div class="kpi-value">${s.total_halls}</div>
          <div class="kpi-sub">${s.available_halls} currently available</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Total Bookings</div>
          <div class="kpi-value">${s.total_bookings}</div>
          <div class="kpi-sub">${formatMoney(s.confirmed_revenue)} approved revenue</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Pending Requests</div>
          <div class="kpi-value" style="color:var(--status-warn);">${s.pending_bookings}</div>
          <div class="kpi-sub">Awaiting review</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Approved Bookings</div>
          <div class="kpi-value" style="color:var(--status-ok);">${s.approved_bookings}</div>
          <div class="kpi-sub">${s.rejected_bookings} rejected · ${s.cancelled_bookings} cancelled</div>
        </div>
      </section>

      <section class="kpi-grid" aria-label="Operations summary">
        <div class="kpi-card">
          <div class="kpi-label">Rejected Bookings</div>
          <div class="kpi-value">${s.rejected_bookings}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Upcoming Maintenance</div>
          <div class="kpi-value">${s.upcoming_maintenance}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Registered Members</div>
          <div class="kpi-value">${s.total_users}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Confirmed Revenue</div>
          <div class="kpi-value">${formatMoney(s.confirmed_revenue)}</div>
        </div>
      </section>

      <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:24px;align-items:start;">
        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Pending Booking Queue</h2>
            <button type="button" class="btn btn-secondary btn-sm" id="dash-all-bk">View All Bookings</button>
          </div>
          ${state.adminBookings.length === 0 ? `
            <p style="color:var(--muted);font-size:14px;">All booking requests have been reviewed.</p>
          ` : `
            <div class="table-wrap" style="border:none;">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Event & Organizer</th>
                    <th>Hall</th>
                    <th>Date & Time</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  ${state.adminBookings.map((b) => `
                    <tr>
                      <td><strong>${esc(b.event_title)}</strong><div style="font-size:12px;color:var(--muted);">${esc(b.user_name)} · ${b.attendees} guests</div></td>
                      <td>${esc(b.hall_name)}</td>
                      <td class="tabular">${esc(b.booking_date)}<div style="font-size:12px;color:var(--muted);">${esc(b.start_time)}–${esc(b.end_time)}</div></td>
                      <td>
                        <div class="row-actions">
                          <button type="button" class="btn btn-primary btn-sm" data-decide-id="${b.id}" data-decide-act="Approved">Approve</button>
                          <button type="button" class="btn btn-danger btn-sm" data-decide-id="${b.id}" data-decide-act="Rejected">Reject</button>
                        </div>
                      </td>
                    </tr>
                  `).join("")}
                </tbody>
              </table>
            </div>
          `}
        </section>

        <section class="panel">
          <div class="panel-header">
            <h2 class="panel-title">Upcoming Maintenance</h2>
            <button type="button" class="btn btn-secondary btn-sm" id="dash-all-maint">Manage</button>
          </div>
          ${state.adminMaintenance.length === 0 ? `
            <p style="color:var(--muted);font-size:14px;">No scheduled maintenance windows.</p>
          ` : `
            <div style="display:flex;flex-direction:column;gap:10px;">
              ${state.adminMaintenance.map((m) => `
                <div class="slot-row">
                  <div>
                    <div style="font-weight:600;">${esc(m.title)}</div>
                    <div style="font-size:12px;color:var(--muted);">${esc(m.hall_name)} · <span class="tabular">${esc(m.start_date)} to ${esc(m.end_date)}</span></div>
                  </div>
                  <span class="status-label ${statusClass(m.status)}">${esc(m.status)}</span>
                </div>
              `).join("")}
            </div>
          `}
        </section>
      </div>
    `;

    vp.querySelector("#dash-add-hall").addEventListener("click", () => openHallModal(null, () => loadAndRenderAdminDashboard()));
    vp.querySelector("#dash-add-maint").addEventListener("click", () => openMaintenanceModal(() => loadAndRenderAdminDashboard()));
    vp.querySelector("#dash-all-bk").addEventListener("click", () => navigate("admin-bookings"));
    vp.querySelector("#dash-all-maint").addEventListener("click", () => navigate("admin-maintenance"));

    vp.querySelectorAll("[data-decide-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-decide-id"), 10);
        const act = btn.getAttribute("data-decide-act");
        openDecisionModal(id, act, () => loadAndRenderAdminDashboard());
      });
    });
  }

  function openDecisionModal(bookingId, decision, onDone) {
    openModal(decision === "Approved" ? "Approve Booking Request" : "Reject Booking Request", `
      <form id="form-decide" class="form-grid">
        <div class="form-field span-2">
          <label class="form-label" for="dec-remarks">Administrator Remarks (Optional)</label>
          <textarea class="textarea" id="dec-remarks" placeholder="${decision === "Approved" ? "Load-in details, AV contact, or access instructions..." : "Reason for rejection (e.g., curfew or capacity mismatch)..."}"></textarea>
        </div>
        <div id="dec-err" class="form-field span-2 availability-feedback bad hidden"></div>
        <div class="form-field span-2" style="display:flex;flex-direction:row;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-secondary" id="dec-cancel">Cancel</button>
          <button type="submit" class="btn ${decision === "Approved" ? "btn-primary" : "btn-danger"}">Confirm ${esc(decision)}</button>
        </div>
      </form>
    `);
    document.getElementById("dec-cancel").addEventListener("click", closeModal);
    document.getElementById("form-decide").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const res = await API.adminDecideBooking(bookingId, {
          status: decision,
          admin_remarks: document.getElementById("dec-remarks").value.trim()
        });
        closeModal();
        toast("Booking " + res.booking.booking_code + " marked as " + decision, "success");
        if (onDone) onDone();
      } catch (err) {
        const errEl = document.getElementById("dec-err");
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    });
  }

  /* =========================================================================
   * View 5: Admin Manage Bookings
   * ========================================================================= */

  async function loadAndRenderAdminBookings() {
    const vp = document.getElementById("main-viewport");
    try {
      const data = await API.adminBookings({ status: state.adminBookingsFilter });
      state.adminBookings = data.bookings || [];
    } catch (err) {
      toast(err.message, "error");
      return;
    }

    const statuses = ["", "Pending", "Approved", "Rejected", "Cancelled"];

    vp.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Booking Requests & Ledger</h1>
          <p class="page-subtitle">Review incoming reservation requests, prevent scheduling conflicts, and issue confirmation records.</p>
        </div>
      </div>

      <div style="margin-bottom:18px;">
        <div class="segmented-tabs">
          ${statuses.map((st) => `
            <button type="button" class="seg-tab ${state.adminBookingsFilter === st ? "is-active" : ""}" data-admbk-filter="${esc(st)}">
              ${st || "All Bookings"}
            </button>
          `).join("")}
        </div>
      </div>

      ${state.adminBookings.length === 0 ? `
        <div class="empty-state">
          <h3>No bookings in this view</h3>
          <p>Switch status filters above to inspect other booking records.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Community Hall</th>
                <th>Event & Member</th>
                <th>Date</th>
                <th>Window</th>
                <th class="num-col">Fee</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${state.adminBookings.map((b) => `
                <tr>
                  <td class="tabular">${esc(b.booking_code)}${b.confirmation_code ? `<div style="font-size:11.5px;color:var(--accent);">${esc(b.confirmation_code)}</div>` : ""}</td>
                  <td>${esc(b.hall_name)}</td>
                  <td><strong>${esc(b.event_title)}</strong><div style="font-size:12px;color:var(--muted);">${esc(b.user_name)} (${esc(b.user_email)})</div></td>
                  <td class="tabular">${esc(b.booking_date)}</td>
                  <td class="tabular">${esc(b.start_time)}–${esc(b.end_time)}</td>
                  <td class="num-col">${formatMoney(b.total_price)}</td>
                  <td><span class="status-label ${statusClass(b.status)}">${esc(b.status)}</span></td>
                  <td>
                    <div class="row-actions">
                      <button type="button" class="btn btn-secondary btn-sm" data-rec-id="${b.id}">Record</button>
                      ${b.status === "Pending" ? `
                        <button type="button" class="btn btn-primary btn-sm" data-dec-id="${b.id}" data-dec-act="Approved">Approve</button>
                        <button type="button" class="btn btn-danger btn-sm" data-dec-id="${b.id}" data-dec-act="Rejected">Reject</button>
                      ` : ""}
                      ${b.status === "Approved" ? `
                        <button type="button" class="btn btn-danger btn-sm" data-adm-cancel="${b.id}" data-adm-code="${esc(b.booking_code)}">Cancel</button>
                      ` : ""}
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    `;

    vp.querySelectorAll("[data-admbk-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.adminBookingsFilter = btn.getAttribute("data-admbk-filter");
        loadAndRenderAdminBookings();
      });
    });

    vp.querySelectorAll("[data-rec-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-rec-id"), 10);
        const b = state.adminBookings.find((x) => x.id === id);
        if (b) openConfirmationModal(b);
      });
    });

    vp.querySelectorAll("[data-dec-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-dec-id"), 10);
        const act = btn.getAttribute("data-dec-act");
        openDecisionModal(id, act, () => loadAndRenderAdminBookings());
      });
    });

    vp.querySelectorAll("[data-adm-cancel]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-adm-cancel"), 10);
        const code = btn.getAttribute("data-adm-code");
        openConfirmDialog("Cancel Approved Booking",
          `Cancel booking ${code}? This will release the reserved hall slot.`,
          "Cancel Booking",
          async () => {
            await API.cancelBooking(id);
            toast("Booking " + code + " cancelled.", "success");
            loadAndRenderAdminBookings();
          });
      });
    });
  }

  /* =========================================================================
   * View 6: Admin Manage Halls (Add / Edit / Delete)
   * ========================================================================= */

  async function loadAndRenderAdminHalls() {
    const vp = document.getElementById("main-viewport");
    try {
      const data = await API.listHalls({});
      state.halls = data.halls || [];
    } catch (err) {
      toast(err.message, "error");
      return;
    }

    vp.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Manage Community Halls</h1>
          <p class="page-subtitle">Add new civic venues, adjust capacities and hourly rates, or update operational availability.</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-add-hall">Add Community Hall</button>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Hall Name</th>
              <th>Location</th>
              <th class="num-col">Capacity</th>
              <th class="num-col">Rate / Hr</th>
              <th>Facilities</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            ${state.halls.map((h) => `
              <tr>
                <td><strong>${esc(h.name)}</strong></td>
                <td>${esc(h.location)}</td>
                <td class="num-col">${h.capacity}</td>
                <td class="num-col">${formatMoney(h.price_per_hour)}</td>
                <td style="max-width:260px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(h.facilities)}</td>
                <td><span class="status-label ${statusClass(h.status)}">${esc(h.status)}</span></td>
                <td>
                  <div class="row-actions">
                    <button type="button" class="btn btn-secondary btn-sm" data-edit-hall="${h.id}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-hall="${h.id}" data-del-name="${esc(h.name)}">Delete</button>
                  </div>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    vp.querySelector("#btn-add-hall").addEventListener("click", () => openHallModal(null, () => loadAndRenderAdminHalls()));

    vp.querySelectorAll("[data-edit-hall]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-edit-hall"), 10);
        const h = state.halls.find((x) => x.id === id);
        if (h) openHallModal(h, () => loadAndRenderAdminHalls());
      });
    });

    vp.querySelectorAll("[data-del-hall]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = parseInt(btn.getAttribute("data-del-hall"), 10);
        const name = btn.getAttribute("data-del-name");
        openConfirmDialog("Delete Community Hall",
          `Delete "${name}"? Halls with active pending or approved bookings cannot be deleted until those bookings are resolved.`,
          "Delete Hall",
          async () => {
            await API.deleteHall(id);
            toast("Deleted " + name, "success");
            loadAndRenderAdminHalls();
          });
      });
    });
  }

  function openHallModal(existingHall, onSaved) {
    const isEdit = Boolean(existingHall);
    const h = existingHall || {
      name: "", location: "", capacity: 120, price_per_hour: 100,
      description: "", facilities: "", image_url: PRESET_HALL_IMAGES[0].url, status: "Available"
    };

    openModal(isEdit ? "Edit Community Hall" : "Add Community Hall", `
      <form id="form-hall" class="form-grid">
        <div class="form-field span-2">
          <label class="form-label" for="hl-name">Hall Name</label>
          <input class="input" id="hl-name" type="text" required value="${esc(h.name)}" placeholder="Westside Community Forum" />
        </div>
        <div class="form-field">
          <label class="form-label" for="hl-loc">Location / District</label>
          <input class="input" id="hl-loc" type="text" required value="${esc(h.location)}" placeholder="Westside Civic Square" />
        </div>
        <div class="form-field">
          <label class="form-label" for="hl-status">Operational Status</label>
          <select class="select" id="hl-status">
            <option value="Available" ${h.status === "Available" ? "selected" : ""}>Available</option>
            <option value="Maintenance" ${h.status === "Maintenance" ? "selected" : ""}>Maintenance</option>
            <option value="Inactive" ${h.status === "Inactive" ? "selected" : ""}>Inactive</option>
          </select>
        </div>
        <div class="form-field">
          <label class="form-label" for="hl-cap">Guest Capacity</label>
          <input class="input tabular" id="hl-cap" type="number" min="1" required value="${h.capacity}" />
        </div>
        <div class="form-field">
          <label class="form-label" for="hl-price">Price per Hour (₹)</label>
          <input class="input tabular" id="hl-price" type="number" min="0" step="0.5" required value="${h.price_per_hour}" />
        </div>
        <div class="form-field span-2">
          <label class="form-label" for="hl-img">Architectural Photo Preset</label>
          <select class="select" id="hl-img">
            ${PRESET_HALL_IMAGES.map((p) => `<option value="${esc(p.url)}" ${h.image_url === p.url ? "selected" : ""}>${esc(p.label)}</option>`).join("")}
          </select>
        </div>
        <div class="form-field span-2">
          <label class="form-label" for="hl-fac">Facilities (comma-separated)</label>
          <input class="input" id="hl-fac" type="text" value="${esc(h.facilities)}" placeholder="Stage Lighting, Catering Pantry, Wheelchair Access, Wi-Fi" />
        </div>
        <div class="form-field span-2">
          <label class="form-label" for="hl-desc">Description</label>
          <textarea class="textarea" id="hl-desc">${esc(h.description)}</textarea>
        </div>
        <div id="hl-err" class="form-field span-2 availability-feedback bad hidden"></div>
        <div class="form-field span-2" style="display:flex;flex-direction:row;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-secondary" id="hl-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Create Hall"}</button>
        </div>
      </form>
    `);

    document.getElementById("hl-cancel").addEventListener("click", closeModal);
    document.getElementById("form-hall").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        name: document.getElementById("hl-name").value.trim(),
        location: document.getElementById("hl-loc").value.trim(),
        status: document.getElementById("hl-status").value,
        capacity: parseInt(document.getElementById("hl-cap").value, 10),
        price_per_hour: parseFloat(document.getElementById("hl-price").value),
        image_url: document.getElementById("hl-img").value,
        facilities: document.getElementById("hl-fac").value.trim(),
        description: document.getElementById("hl-desc").value.trim()
      };
      try {
        if (isEdit) await API.updateHall(h.id, payload);
        else await API.createHall(payload);
        closeModal();
        toast(isEdit ? "Hall updated." : "Hall added to catalog.", "success");
        if (onSaved) onSaved();
      } catch (err) {
        const errEl = document.getElementById("hl-err");
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    });
  }

  /* =========================================================================
   * View 7: Admin Maintenance Management
   * ========================================================================= */

  async function loadAndRenderAdminMaintenance() {
    const vp = document.getElementById("main-viewport");
    try {
      const [mData, hData] = await Promise.all([
        API.listMaintenance({}),
        API.listHalls({})
      ]);
      state.adminMaintenance = mData.maintenance || [];
      state.halls = hData.halls || [];
    } catch (err) {
      toast(err.message, "error");
      return;
    }

    vp.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">Facility Maintenance Schedule</h1>
          <p class="page-subtitle">Schedule preventive maintenance windows that automatically block conflicting hall bookings.</p>
        </div>
        <button type="button" class="btn btn-primary" id="btn-sched-maint">Schedule Maintenance</button>
      </div>

      ${state.adminMaintenance.length === 0 ? `
        <div class="empty-state">
          <h3>No maintenance records</h3>
          <p>Schedule your first hall maintenance window to block dates during servicing.</p>
        </div>
      ` : `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Community Hall</th>
                <th>Maintenance Task</th>
                <th>Start Date</th>
                <th>End Date</th>
                <th>Status</th>
                <th>Update Status</th>
              </tr>
            </thead>
            <tbody>
              ${state.adminMaintenance.map((m) => `
                <tr>
                  <td><strong>${esc(m.hall_name)}</strong><div style="font-size:12px;color:var(--muted);">${esc(m.hall_location)}</div></td>
                  <td><strong>${esc(m.title)}</strong><div style="font-size:12px;color:var(--muted);">${esc(m.description)}</div></td>
                  <td class="tabular">${esc(m.start_date)}</td>
                  <td class="tabular">${esc(m.end_date)}</td>
                  <td><span class="status-label ${statusClass(m.status)}">${esc(m.status)}</span></td>
                  <td>
                    <div class="row-actions">
                      ${m.status === "Scheduled" ? `<button type="button" class="btn btn-secondary btn-sm" data-mst-id="${m.id}" data-mst-val="In Progress">Start</button>` : ""}
                      ${(m.status === "Scheduled" || m.status === "In Progress") ? `<button type="button" class="btn btn-primary btn-sm" data-mst-id="${m.id}" data-mst-val="Completed">Complete</button>` : ""}
                      ${m.status === "Scheduled" ? `<button type="button" class="btn btn-danger btn-sm" data-mst-id="${m.id}" data-mst-val="Cancelled">Cancel</button>` : ""}
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      `}
    `;

    vp.querySelector("#btn-sched-maint").addEventListener("click", () => openMaintenanceModal(() => loadAndRenderAdminMaintenance()));

    vp.querySelectorAll("[data-mst-id]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = parseInt(btn.getAttribute("data-mst-id"), 10);
        const val = btn.getAttribute("data-mst-val");
        try {
          await API.updateMaintenanceStatus(id, val);
          toast("Maintenance updated to " + val, "success");
          loadAndRenderAdminMaintenance();
        } catch (err) {
          toast(err.message, "error");
        }
      });
    });
  }

  async function openMaintenanceModal(onSaved) {
    if (!state.halls.length) {
      const data = await API.listHalls({});
      state.halls = data.halls || [];
    }
    const today = getTodayDate();
    openModal("Schedule Hall Maintenance", `
      <form id="form-maint" class="form-grid">
        <div class="form-field span-2">
          <label class="form-label" for="mnt-hall">Community Hall</label>
          <select class="select" id="mnt-hall" required>
            ${state.halls.map((h) => `<option value="${h.id}">${esc(h.name)} (${esc(h.location)})</option>`).join("")}
          </select>
        </div>
        <div class="form-field span-2">
          <label class="form-label" for="mnt-title">Maintenance Title</label>
          <input class="input" id="mnt-title" type="text" required minlength="3" placeholder="HVAC Duct Inspection & Acoustic Calibration" />
        </div>
        <div class="form-field">
          <label class="form-label" for="mnt-start">Start Date</label>
          <input class="input tabular" id="mnt-start" type="date" required value="${today}" />
        </div>
        <div class="form-field">
          <label class="form-label" for="mnt-end">End Date</label>
          <input class="input tabular" id="mnt-end" type="date" required value="${today}" />
        </div>
        <div class="form-field span-2">
          <label class="form-label" for="mnt-desc">Scope of Work</label>
          <textarea class="textarea" id="mnt-desc" placeholder="Describe work crew requirements and hall closure scope..."></textarea>
        </div>
        <div id="mnt-err" class="form-field span-2 availability-feedback bad hidden"></div>
        <div class="form-field span-2" style="display:flex;flex-direction:row;justify-content:flex-end;gap:10px;">
          <button type="button" class="btn btn-secondary" id="mnt-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">Schedule Window</button>
        </div>
      </form>
    `);

    document.getElementById("mnt-cancel").addEventListener("click", closeModal);
    document.getElementById("form-maint").addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        await API.createMaintenance({
          hall_id: parseInt(document.getElementById("mnt-hall").value, 10),
          title: document.getElementById("mnt-title").value.trim(),
          start_date: document.getElementById("mnt-start").value,
          end_date: document.getElementById("mnt-end").value,
          description: document.getElementById("mnt-desc").value.trim()
        });
        closeModal();
        toast("Maintenance window scheduled.", "success");
        if (onSaved) onSaved();
      } catch (err) {
        const errEl = document.getElementById("mnt-err");
        errEl.textContent = err.message;
        errEl.classList.remove("hidden");
      }
    });
  }

  /* =========================================================================
   * View 8: Admin User Directory Management
   * ========================================================================= */

  async function loadAndRenderAdminUsers() {
    const vp = document.getElementById("main-viewport");
    try {
      const data = await API.adminUsers();
      state.adminUsers = data.users || [];
    } catch (err) {
      toast(err.message, "error");
      return;
    }

    vp.innerHTML = `
      <div class="page-header">
        <div>
          <h1 class="page-title">User Directory</h1>
          <p class="page-subtitle">Manage registered community organizers, review booking activity, and control account access.</p>
        </div>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Organization</th>
              <th>Role</th>
              <th class="num-col">Bookings</th>
              <th>Status</th>
              <th>Access Control</th>
            </tr>
          </thead>
          <tbody>
            ${state.adminUsers.map((u) => `
              <tr>
                <td><strong>${esc(u.full_name)}</strong><div style="font-size:12px;color:var(--muted);">${esc(u.phone || "No phone")}</div></td>
                <td>${esc(u.email)}</td>
                <td>${esc(u.organization || "—")}</td>
                <td style="text-transform:capitalize;">${esc(u.role)}</td>
                <td class="num-col">${u.booking_count}</td>
                <td><span class="status-label ${u.is_active ? "status-active" : "status-inactive"}">${u.is_active ? "Active" : "Inactive"}</span></td>
                <td>
                  ${u.id === state.user.id ? `<span style="font-size:12.5px;color:var(--muted);">Current session</span>` : `
                    <button type="button" class="btn ${u.is_active ? "btn-danger" : "btn-secondary"} btn-sm"
                            data-toggle-usr="${u.id}" data-next-active="${u.is_active ? "0" : "1"}">
                      ${u.is_active ? "Deactivate" : "Activate"}
                    </button>
                  `}
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    vp.querySelectorAll("[data-toggle-usr]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const uid = parseInt(btn.getAttribute("data-toggle-usr"), 10);
        const nextActive = btn.getAttribute("data-next-active") === "1";
        try {
          await API.adminSetUserActive(uid, nextActive);
          toast("User account " + (nextActive ? "activated" : "deactivated") + ".", "success");
          loadAndRenderAdminUsers();
        } catch (err) {
          toast(err.message, "error");
        }
      });
    });
  }

  /* =========================================================================
   * Bootstrap & Event Wiring
   * ========================================================================= */

  async function init() {
    document.querySelectorAll("[data-nav]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        navigate(el.getAttribute("data-nav"));
      });
    });

    document.getElementById("btn-mobile-menu").addEventListener("click", () => toggleMobileSidebar(true));
    document.getElementById("sidebar-backdrop").addEventListener("click", () => toggleMobileSidebar(false));
    document.getElementById("btn-modal-close").addEventListener("click", closeModal);
    document.getElementById("modal-root").addEventListener("click", (e) => {
      if (e.target.id === "modal-root") closeModal();
    });

    document.getElementById("btn-sidebar-auth").addEventListener("click", () => openAuthModal("login"));
    document.getElementById("btn-open-admin-setup").addEventListener("click", () => openAuthModal("setup-admin"));
    document.getElementById("btn-sidebar-logout").addEventListener("click", async () => {
      try { await API.logout(); } catch (_) {}
      API.setToken(null);
      state.user = null;
      toast("Signed out cleanly.", "success");
      navigate("halls");
    });

    try {
      const status = await API.authStatus();
      state.adminExists = Boolean(status.admin_exists);
      state.user = status.user || null;
    } catch (_) {}

    navigate("halls");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
