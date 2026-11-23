/* =========================================================================
 * HallEase Interactive Monthly Calendar Availability Component
 * Renders month grid, highlights booked dates & maintenance windows,
 * and allows date selection to inspect time slots and prefill booking forms.
 * ========================================================================= */

window.HallEaseCalendar = (function () {
  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function shiftMonth(yyyyMm, delta) {
    const parts = yyyyMm.split("-");
    let y = parseInt(parts[0], 10);
    let m = parseInt(parts[1], 10) + delta;
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return y + "-" + pad2(m);
  }

  function formatMonthLabel(yyyyMm) {
    const parts = yyyyMm.split("-");
    const y = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    return (MONTH_NAMES[m] || "") + " " + y;
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str == null ? "" : String(str);
    return div.innerHTML;
  }

  function render(container, opts) {
    const {
      month,
      selectedDate,
      bookings,
      maintenance,
      onMonthChange,
      onSelectDate
    } = opts;

    const [yStr, mStr] = month.split("-");
    const year = parseInt(yStr, 10);
    const monthIndex = parseInt(mStr, 10) - 1;
    const firstWeekday = new Date(year, monthIndex, 1).getDay();
    const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

    const bookingsByDate = {};
    (bookings || []).forEach((b) => {
      if (!bookingsByDate[b.booking_date]) bookingsByDate[b.booking_date] = [];
      bookingsByDate[b.booking_date].push(b);
    });

    function getMaintForDate(dateStr) {
      return (maintenance || []).filter((m) => m.start_date <= dateStr && m.end_date >= dateStr);
    }

    let html = `
      <div class="calendar-header">
        <button type="button" class="btn btn-secondary btn-sm" id="cal-prev-btn">Prev</button>
        <div class="calendar-month-label">${escapeHtml(formatMonthLabel(month))}</div>
        <button type="button" class="btn btn-secondary btn-sm" id="cal-next-btn">Next</button>
      </div>
      <div class="calendar-legend">
        <span class="legend-item"><span class="legend-swatch avail"></span> Available</span>
        <span class="legend-item"><span class="legend-swatch booked"></span> Partial Bookings</span>
        <span class="legend-item"><span class="legend-swatch maint"></span> Maintenance Block</span>
      </div>
      <div class="calendar-grid">
        ${WEEKDAYS.map((w) => `<div class="cal-weekday">${w}</div>`).join("")}
    `;

    for (let i = 0; i < firstWeekday; i++) {
      html += `<div class="cal-day is-empty" aria-hidden="true"></div>`;
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = year + "-" + pad2(monthIndex + 1) + "-" + pad2(d);
      const dayBookings = bookingsByDate[dateStr] || [];
      const dayMaint = getMaintForDate(dateStr);

      let cls = "cal-day";
      let tag = "Open";
      if (dayMaint.length > 0) {
        cls += " has-maint";
        tag = "Maint";
      } else if (dayBookings.length > 0) {
        cls += " has-bookings";
        tag = dayBookings.length + " slot" + (dayBookings.length > 1 ? "s" : "");
      }
      if (selectedDate === dateStr) {
        cls += " is-selected";
      }

      html += `
        <button type="button" class="${cls}" data-cal-date="${dateStr}" aria-label="Select ${dateStr}">
          <span>${d}</span>
          <span class="cal-day-tag">${escapeHtml(tag)}</span>
        </button>
      `;
    }

    html += `</div>`;

    /* Day Inspector Drawer inside calendar panel */
    if (selectedDate) {
      const selBookings = bookingsByDate[selectedDate] || [];
      const selMaint = getMaintForDate(selectedDate);
      html += `<div class="slot-list">`;
      html += `<div style="display:flex;justify-content:space-between;align-items:center;">
        <strong style="font-size:13.5px;">Schedule for <span class="tabular">${escapeHtml(selectedDate)}</span></strong>
      </div>`;

      if (selMaint.length > 0) {
        selMaint.forEach((m) => {
          html += `
            <div class="slot-row">
              <span><strong>Maintenance:</strong> ${escapeHtml(m.title)}</span>
              <span class="status-label status-maintenance">${escapeHtml(m.status)}</span>
            </div>
          `;
        });
      }
      if (selBookings.length > 0) {
        selBookings.forEach((b) => {
          const stCls = b.status === "Approved" ? "status-approved" : "status-pending";
          html += `
            <div class="slot-row">
              <span><span class="tabular">${escapeHtml(b.start_time)}–${escapeHtml(b.end_time)}</span> · ${escapeHtml(b.event_title)}</span>
              <span class="status-label ${stCls}">${escapeHtml(b.status)}</span>
            </div>
          `;
        });
      }
      if (selMaint.length === 0 && selBookings.length === 0) {
        html += `<div class="slot-row"><span>All daytime and evening slots are open for reservation.</span><span class="status-label status-available">Available</span></div>`;
      }
      html += `</div>`;
    }

    container.innerHTML = html;

    const prevBtn = container.querySelector("#cal-prev-btn");
    const nextBtn = container.querySelector("#cal-next-btn");
    if (prevBtn) prevBtn.addEventListener("click", () => onMonthChange(shiftMonth(month, -1)));
    if (nextBtn) nextBtn.addEventListener("click", () => onMonthChange(shiftMonth(month, 1)));

    container.querySelectorAll("[data-cal-date]").forEach((btn) => {
      btn.addEventListener("click", () => {
        onSelectDate(btn.getAttribute("data-cal-date"));
      });
    });
  }

  return { render };
})();
