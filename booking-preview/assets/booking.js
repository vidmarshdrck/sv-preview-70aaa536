(function () {
  "use strict";
  var form = document.querySelector("[data-booking]");
  if (!form) return;

  var ZONE = "Africa/Lusaka";
  var OFFSET = "+02:00"; // Zambia has no daylight saving
  var LEAD_MS = 60 * 60 * 1000; // a time must start at least an hour from now
  var MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  var endpoint = (form.getAttribute("data-endpoint") || "").replace(/\/+$/, "");
  var key = form.getAttribute("data-key") || "";
  var source = form.getAttribute("data-source") || "shadrick-site";
  var daysAhead = Number(form.getAttribute("data-days-ahead")) || 60;
  var minutes = Number(form.getAttribute("data-minutes")) || 10;
  var closed = (form.getAttribute("data-closed") || "").split(",").filter(Boolean);
  var schedule = {};
  try { schedule = JSON.parse(form.getAttribute("data-schedule") || "{}"); } catch (e) { schedule = {}; }

  var $ = function (id) { return document.getElementById(id); };
  var gridBody = form.querySelector("[data-cal-grid]");
  var grid = form.querySelector(".cal-grid");
  var label = $("cal-label");
  var prevBtn = form.querySelector("[data-cal-prev]");
  var nextBtn = form.querySelector("[data-cal-next]");
  var slotsBox = form.querySelector("[data-slots]");
  var slotDay = $("slot-day");
  var slotLocal = $("slot-local");
  var pick = $("booking-pick");
  var submit = $("booking-submit");
  var sendError = $("booking-send-error");
  var errors = $("booking-errors");
  var done = $("booking-done");
  var summary = $("booking-summary");
  var again = $("booking-again");

  var visitorZone = ZONE;
  try { visitorZone = Intl.DateTimeFormat().resolvedOptions().timeZone || ZONE; } catch (e) {}

  var taken = {}; // ms timestamp -> true
  var calendarOpen = null; // ms timestamp -> true, once the calendar helper answers
  var selectedDay = "";
  var selectedSlot = 0; // ms timestamp
  var sending = false;

  function pad(n) { return String(n).padStart(2, "0"); }
  function isoOf(y, m, d) { return y + "-" + pad(m + 1) + "-" + pad(d); }
  function partsOf(iso) { var p = iso.split("-"); return { y: +p[0], m: +p[1] - 1, d: +p[2] }; }
  function weekday(iso) { var p = partsOf(iso); return new Date(Date.UTC(p.y, p.m, p.d)).getUTCDay(); }
  function isoWeekday(iso) { var w = weekday(iso); return w === 0 ? 7 : w; }
  function addDays(iso, n) {
    var p = partsOf(iso);
    var t = new Date(Date.UTC(p.y, p.m, p.d + n));
    return isoOf(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  }
  function lusakaToday() {
    var t = new Date(Date.now() + 2 * 3600 * 1000);
    return isoOf(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate());
  }
  function slotMs(iso, hhmm) { return Date.parse(iso + "T" + hhmm + ":00" + OFFSET); }
  function longDay(iso) {
    var p = partsOf(iso);
    return DAYS[weekday(iso)] + " " + p.d + " " + MONTHS[p.m] + " " + p.y;
  }
  function clock(ms, zone) {
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(ms));
    } catch (e) { return ""; }
  }
  function dayInZone(ms, zone) {
    try {
      return new Intl.DateTimeFormat("en-GB", { timeZone: zone, weekday: "long", day: "numeric", month: "long" }).format(new Date(ms));
    } catch (e) { return ""; }
  }
  function lusakaClock(ms) {
    var t = new Date(ms + 2 * 3600 * 1000);
    return pad(t.getUTCHours()) + ":" + pad(t.getUTCMinutes());
  }

  var today = lusakaToday();
  var lastDay = addDays(today, daysAhead);
  var view = partsOf(today);

  function openSlots(iso) {
    var times = schedule[String(isoWeekday(iso))] || [];
    var now = Date.now();
    return times.map(function (hhmm) {
      var ms = slotMs(iso, hhmm);
      var free = !calendarOpen || calendarOpen[ms] === true;
      return { hhmm: hhmm, ms: ms, open: ms > now + LEAD_MS && !taken[ms] && free };
    });
  }
  function dayOpen(iso) {
    if (iso < today || iso > lastDay || closed.indexOf(iso) !== -1) return false;
    return openSlots(iso).some(function (s) { return s.open; });
  }

  function renderCalendar() {
    label.textContent = MONTHS[view.m] + " " + view.y;
    gridBody.textContent = "";
    var first = isoOf(view.y, view.m, 1);
    var lead = (weekday(first) + 6) % 7;
    var count = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate();
    var row = document.createElement("tr");
    for (var i = 0; i < lead; i++) row.appendChild(document.createElement("td"));
    for (var d = 1; d <= count; d++) {
      var iso = isoOf(view.y, view.m, d);
      var td = document.createElement("td");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day";
      btn.textContent = String(d);
      btn.setAttribute("data-date", iso);
      btn.setAttribute("aria-label", longDay(iso));
      if (iso === today) btn.setAttribute("aria-current", "date");
      if (!dayOpen(iso)) btn.disabled = true;
      btn.setAttribute("aria-pressed", iso === selectedDay ? "true" : "false");
      td.appendChild(btn);
      row.appendChild(td);
      if ((lead + d) % 7 === 0) { gridBody.appendChild(row); row = document.createElement("tr"); }
    }
    if (row.children.length) {
      while (row.children.length < 7) row.appendChild(document.createElement("td"));
      gridBody.appendChild(row);
    }
    var t = partsOf(today), l = partsOf(lastDay);
    prevBtn.disabled = view.y === t.y && view.m === t.m;
    nextBtn.disabled = view.y === l.y && view.m === l.m;
  }

  function renderSlots() {
    slotsBox.textContent = "";
    slotLocal.hidden = true;
    if (!selectedDay) {
      slotDay.textContent = "Choose a day first.";
      return;
    }
    slotDay.textContent = longDay(selectedDay);
    openSlots(selectedDay).forEach(function (s) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "slot";
      b.textContent = s.hhmm;
      b.setAttribute("data-ms", String(s.ms));
      b.setAttribute("aria-pressed", s.ms === selectedSlot ? "true" : "false");
      if (!s.open) {
        b.disabled = true;
        b.setAttribute("aria-label", s.hhmm + ", not available");
      }
      slotsBox.appendChild(b);
    });
    if (selectedSlot && visitorZone !== ZONE && clock(selectedSlot, visitorZone) !== lusakaClock(selectedSlot)) {
      slotLocal.textContent = "That is " + clock(selectedSlot, visitorZone) + " on " + dayInZone(selectedSlot, visitorZone) + " where you are (" + visitorZone.replace(/_/g, " ") + ").";
      slotLocal.hidden = false;
    }
  }

  function renderPick() {
    if (selectedSlot) {
      pick.textContent = "You are asking for " + longDay(selectedDay) + " at " + lusakaClock(selectedSlot) + " Zambia time, for " + minutes + " minutes.";
      pick.classList.add("has-pick");
    } else {
      pick.textContent = "No time chosen yet.";
      pick.classList.remove("has-pick");
    }
  }

  function renderAll() { renderCalendar(); renderSlots(); renderPick(); }

  function fieldError(id, message) {
    var input = $(id);
    var box = $(id + "-error");
    if (box) { box.textContent = message; box.hidden = !message; }
    if (input) {
      if (message) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
    }
    return message;
  }
  function stepError(id, message) {
    var box = $(id);
    box.textContent = message;
    box.hidden = !message;
    return message;
  }

  function choiceValue(id) {
    var sel = $(id);
    if (sel.value === "__other") return $(id + "-other").value.trim();
    return sel.value;
  }
  function choiceCheck(id, list, pickMsg, typeMsg) {
    var sel = $(id), other = $(id + "-other");
    other.removeAttribute("aria-invalid");
    if (!sel.value) { list.push({ focus: sel, message: fieldError(id, pickMsg) }); return ""; }
    if (sel.value === "__other" && other.value.trim().length < 2) {
      fieldError(id, typeMsg);
      sel.removeAttribute("aria-invalid");
      other.setAttribute("aria-invalid", "true");
      list.push({ focus: other, message: typeMsg });
      return "";
    }
    fieldError(id, "");
    return choiceValue(id);
  }

  function validate() {
    var list = [];
    var name = $("booking-name").value.trim();
    var email = $("booking-email").value.trim();
    var purpose = $("booking-purpose").value.trim();
    if (!selectedDay) list.push({ focus: form.querySelector(".cal-day:not([disabled])"), message: stepError("booking-day-error", "Choose a day.") });
    else stepError("booking-day-error", "");
    if (selectedDay && !selectedSlot) list.push({ focus: slotsBox.querySelector(".slot:not([disabled])"), message: stepError("booking-time-error", "Choose a time.") });
    else stepError("booking-time-error", "");
    if (name.length < 2) list.push({ focus: $("booking-name"), message: fieldError("booking-name", "Enter your name.") });
    else fieldError("booking-name", "");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) list.push({ focus: $("booking-email"), message: fieldError("booking-email", "Enter an email address so I can reply.") });
    else fieldError("booking-email", "");
    var topic = choiceCheck("booking-topic", list, "Choose what you want to talk about.", "Type what you want to talk about.");
    var project = choiceCheck("booking-project", list, "Choose a project, or Other.", "Type the project or system you have in mind.");
    return { list: list, name: name, email: email, topic: topic, project: project, purpose: purpose };
  }

  function showErrors(list) {
    errors.textContent = "";
    var p = document.createElement("p");
    p.textContent = list.length === 1 ? "One thing to fix:" : list.length + " things to fix:";
    errors.appendChild(p);
    var ul = document.createElement("ul");
    list.forEach(function (item) {
      var li = document.createElement("li");
      var b = document.createElement("button");
      b.type = "button";
      b.className = "link-btn";
      b.textContent = item.message;
      b.addEventListener("click", function () { if (item.focus) item.focus.focus(); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    errors.appendChild(ul);
    errors.hidden = false;
    errors.focus();
  }

  function headers() {
    var h = { "apikey": key, "Content-Type": "application/json" };
    if (/^eyJ/.test(key)) h["Authorization"] = "Bearer " + key;
    return h;
  }

  function loadTaken() {
    if (!endpoint || !key || !window.fetch) return Promise.resolve();
    var from = new Date(Date.now()).toISOString();
    var to = new Date(slotMs(lastDay, "23:59")).toISOString();
    var takenCall = fetch(endpoint + "/rest/v1/rpc/site_appointment_taken_slots", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ p_from: from, p_to: to })
    }).then(function (res) {
      if (!res.ok) return [];
      return res.json();
    }).then(function (rows) {
      (rows || []).forEach(function (r) {
        var v = typeof r === "string" ? r : (r && (r.site_appointment_taken_slots || r.slot_start));
        var ms = Date.parse(v);
        if (!isNaN(ms)) taken[ms] = true;
      });
    }).catch(function () {});
    // Open times from the calendar helper: only free/busy is read there.
    // If it is not linked yet or does not answer, the schedule alone applies.
    var calendarCall = fetch(endpoint + "/functions/v1/site-availability", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ from: from, to: to })
    }).then(function (res) {
      if (!res.ok) return null;
      return res.json();
    }).then(function (data) {
      if (!data || data.calendar_linked !== true || !Array.isArray(data.slots)) return;
      var open = {};
      data.slots.forEach(function (s) { var ms = Date.parse(s); if (!isNaN(ms)) open[ms] = true; });
      calendarOpen = open;
    }).catch(function () {});
    return Promise.all([takenCall, calendarCall]);
  }

  // Ask the calendar helper to copy any saved request that is not on
  // Shadrick's calendar yet. It only ever copies rows already in the table,
  // and the page never waits on it.
  function syncCalendar() {
    if (!endpoint || !key || !window.fetch) return;
    fetch(endpoint + "/functions/v1/site-booking-alert", {
      method: "POST",
      headers: headers(),
      body: "{}",
      keepalive: true
    }).catch(function () {});
  }

  function setSending(on) {
    sending = on;
    submit.disabled = on;
    submit.textContent = on ? "Sending\u2026" : "Request this time";
    form.setAttribute("aria-busy", on ? "true" : "false");
  }

  function addSummary(term, value) {
    var wrap = document.createElement("div");
    var dt = document.createElement("dt");
    var dd = document.createElement("dd");
    dt.textContent = term;
    dd.textContent = value;
    wrap.appendChild(dt);
    wrap.appendChild(dd);
    summary.appendChild(wrap);
  }

  function showDone(result) {
    summary.textContent = "";
    addSummary("When", longDay(selectedDay) + ", " + lusakaClock(selectedSlot) + " Zambia time (" + minutes + " minutes)");
    if (visitorZone !== ZONE && clock(selectedSlot, visitorZone) !== lusakaClock(selectedSlot)) {
      addSummary("Your time", clock(selectedSlot, visitorZone) + ", " + dayInZone(selectedSlot, visitorZone));
    }
    addSummary("Name", result.name);
    addSummary("Email", result.email);
    addSummary("Topic", result.topic);
    addSummary("Project", result.project);
    if (result.purpose) addSummary("Notes", result.purpose);
    form.hidden = true;
    errors.hidden = true;
    done.hidden = false;
    done.focus();
  }

  function send(e) {
    if (e) e.preventDefault();
    if (sending) return;
    stepError("booking-send-error", "");
    var result = validate();
    if (result.list.length) { showErrors(result.list); return; }
    errors.hidden = true;
    if (!endpoint || !key || !window.fetch) {
      stepError("booking-send-error", "Booking is not switched on for this copy of the site yet, so your request was not sent.");
      return;
    }
    if (selectedSlot <= Date.now() + LEAD_MS) {
      selectedSlot = 0;
      renderAll();
      stepError("booking-time-error", "That time is too soon now. Choose a later one.");
      return;
    }
    setSending(true);
    fetch(endpoint + "/rest/v1/site_appointments", {
      method: "POST",
      headers: Object.assign(headers(), { "Prefer": "return=minimal" }),
      body: JSON.stringify({
        slot_start: new Date(selectedSlot).toISOString(),
        duration_minutes: minutes,
        name: result.name,
        email: result.email,
        topic: result.topic,
        project: result.project,
        purpose: result.purpose || null,
        visitor_time_zone: visitorZone.slice(0, 64),
        source: source
      })
    }).then(function (res) {
      if (res.ok) { setSending(false); showDone(result); syncCalendar(); return; }
      return res.text().then(function (body) {
        setSending(false);
        if (res.status === 409 || /23505/.test(body)) {
          taken[selectedSlot] = true;
          selectedSlot = 0;
          renderAll();
          stepError("booking-time-error", "Someone has just taken that time. Choose another.");
          var first = slotsBox.querySelector(".slot:not([disabled])");
          if (first) first.focus();
          return;
        }
        stepError("booking-send-error", "Your request did not go through. Check the details and try again.");
      });
    }).catch(function () {
      setSending(false);
      stepError("booking-send-error", "Your request did not go through because the connection failed. Try again in a moment.");
    });
  }

  gridBody.addEventListener("click", function (e) {
    var btn = e.target.closest(".cal-day");
    if (!btn || btn.disabled) return;
    selectedDay = btn.getAttribute("data-date");
    selectedSlot = 0;
    stepError("booking-day-error", "");
    renderAll();
    var b = gridBody.querySelector('[data-date="' + selectedDay + '"]');
    if (b) b.focus();
    if (window.matchMedia && window.matchMedia("(max-width: 900px)").matches) {
      var target = form.querySelector(".step-time");
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
  gridBody.addEventListener("keydown", function (e) {
    var btn = e.target.closest(".cal-day");
    if (!btn) return;
    var move = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!move) return;
    e.preventDefault();
    var next = gridBody.querySelector('[data-date="' + addDays(btn.getAttribute("data-date"), move) + '"]');
    if (next) next.focus();
  });
  slotsBox.addEventListener("click", function (e) {
    var b = e.target.closest(".slot");
    if (!b || b.disabled) return;
    selectedSlot = Number(b.getAttribute("data-ms"));
    stepError("booking-time-error", "");
    renderSlots();
    renderPick();
    var again = slotsBox.querySelector('[data-ms="' + selectedSlot + '"]');
    if (again) again.focus();
  });
  prevBtn.addEventListener("click", function () {
    view = view.m === 0 ? { y: view.y - 1, m: 11 } : { y: view.y, m: view.m - 1 };
    renderCalendar();
  });
  nextBtn.addEventListener("click", function () {
    view = view.m === 11 ? { y: view.y + 1, m: 0 } : { y: view.y, m: view.m + 1 };
    renderCalendar();
  });
  Array.prototype.forEach.call(form.querySelectorAll("[data-choice] select"), function (sel) {
    var wrap = sel.parentNode.querySelector(".other-wrap");
    sel.addEventListener("change", function () {
      var other = sel.value === "__other";
      wrap.hidden = !other;
      fieldError(sel.id, "");
      if (other) $(sel.id + "-other").focus();
    });
  });
  form.addEventListener("submit", send);
  again.addEventListener("click", function () {
    done.hidden = true;
    form.hidden = false;
    selectedSlot = 0;
    form.reset();
    Array.prototype.forEach.call(form.querySelectorAll(".other-wrap"), function (w) { w.hidden = true; });
    loadTaken().then(renderAll);
    var first = form.querySelector(".cal-day:not([disabled])");
    if (first) first.focus();
  });

  // If today has nothing left, open on the month of the first open day.
  var firstOpen = today;
  while (firstOpen <= lastDay && !dayOpen(firstOpen)) firstOpen = addDays(firstOpen, 1);
  if (firstOpen <= lastDay) view = { y: partsOf(firstOpen).y, m: partsOf(firstOpen).m };
  renderAll();
  loadTaken().then(renderAll);
  syncCalendar();
})();
