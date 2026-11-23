/* =========================================================================
 * HallEase API Client (Communicates with C/Mongoose/SQLite Backend)
 * Holds Bearer auth token strictly in JS memory (never localStorage/sessionStorage).
 * ========================================================================= */

window.HallEaseAPI = (function () {
  let authToken = null;

  function setToken(token) {
    authToken = token || null;
  }

  function getToken() {
    return authToken;
  }

  async function request(method, path, body) {
    const headers = {
      "Accept": "application/json"
    };
    if (authToken) {
      headers["Authorization"] = "Bearer " + authToken;
    }
    const opts = { method, headers };
    if (body !== undefined && body !== null) {
      headers["Content-Type"] = "application/json";
      opts.body = JSON.stringify(body);
    } else if (method === "POST" || method === "PUT" || method === "PATCH") {
      headers["Content-Type"] = "application/json";
      opts.body = "{}";
    }

    const res = await fetch(path, opts);
    let data = {};
    try {
      data = await res.json();
    } catch (_) {
      data = {};
    }
    if (!res.ok) {
      const err = new Error(data.error || ("Request failed (" + res.status + ")"));
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function buildQuery(params) {
    const sp = new URLSearchParams();
    Object.keys(params || {}).forEach((k) => {
      const v = params[k];
      if (v !== undefined && v !== null && String(v).trim() !== "") {
        sp.set(k, String(v).trim());
      }
    });
    const q = sp.toString();
    return q ? "?" + q : "";
  }

  return {
    setToken,
    getToken,
    authStatus: () => request("GET", "/api/auth/status"),
    setupAdmin: (payload) => request("POST", "/api/auth/setup-admin", payload),
    register: (payload) => request("POST", "/api/auth/register", payload),
    login: (payload) => request("POST", "/api/auth/login", payload),
    logout: () => request("POST", "/api/auth/logout"),
    me: () => request("GET", "/api/auth/me"),

    listHalls: (filters) => request("GET", "/api/halls" + buildQuery(filters)),
    getHall: (id) => request("GET", "/api/halls/" + encodeURIComponent(id)),
    getHallCalendar: (id, month) => request("GET", "/api/halls/" + encodeURIComponent(id) + "/calendar" + buildQuery({ month })),
    checkAvailability: (id, date, start, end) =>
      request("GET", "/api/halls/" + encodeURIComponent(id) + "/availability" + buildQuery({ date, start, end })),
    createHall: (payload) => request("POST", "/api/halls", payload),
    updateHall: (id, payload) => request("PUT", "/api/halls/" + encodeURIComponent(id), payload),
    deleteHall: (id) => request("DELETE", "/api/halls/" + encodeURIComponent(id)),

    createBooking: (payload) => request("POST", "/api/bookings", payload),
    myBookings: (status) => request("GET", "/api/bookings/my" + buildQuery({ status })),
    getBooking: (id) => request("GET", "/api/bookings/" + encodeURIComponent(id)),
    cancelBooking: (id) => request("POST", "/api/bookings/" + encodeURIComponent(id) + "/cancel"),

    adminDashboard: () => request("GET", "/api/admin/dashboard"),
    adminBookings: (filters) => request("GET", "/api/admin/bookings" + buildQuery(filters)),
    adminDecideBooking: (id, payload) => request("POST", "/api/admin/bookings/" + encodeURIComponent(id) + "/decide", payload),
    adminUsers: () => request("GET", "/api/admin/users"),
    adminSetUserActive: (id, isActive) =>
      request("POST", "/api/admin/users/" + encodeURIComponent(id) + "/active", { is_active: isActive }),

    listMaintenance: (filters) => request("GET", "/api/maintenance" + buildQuery(filters)),
    createMaintenance: (payload) => request("POST", "/api/maintenance", payload),
    updateMaintenanceStatus: (id, status) =>
      request("POST", "/api/maintenance/" + encodeURIComponent(id) + "/status", { status }),
    deleteMaintenance: (id) => request("DELETE", "/api/maintenance/" + encodeURIComponent(id))
  };
})();
