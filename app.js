// My Week: renders schedule.json. Ticks are saved on this device, per week.
const CATS = { exam: "Exam", class: "Class", project: "Project", career: "Career", rest: "Rest", sleep: "Sleep" };
const $ = (id) => document.getElementById(id);

const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const localISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Before 5 AM still counts as the previous day (night owl schedule).
function scheduleToday() {
  const d = new Date();
  if (d.getHours() < 5) d.setDate(d.getDate() - 1);
  return localISO(d);
}

function load(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} }

let data = null;
let ticks = {};

// Times are written 12-hour without AM/PM ("12:30–3:30"). Blocks within a day are in order and
// the day starts at 9 AM or later, so walk them in sequence and add 12h whenever a time goes backwards.
function dayRanges(day) {
  let prev = 9 * 60;
  return (day.blocks || []).map((b) => {
    const m = /^(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/.exec(b.time || "");
    if (!m) return null;
    const mins = (h, mm) => (Number(h) % 12) * 60 + Number(mm);
    let start = mins(m[1], m[2]);
    while (start < prev && start + 720 < 24 * 60) start += 720;
    let end = mins(m[3], m[4]);
    while (end <= start) end += 720;
    prev = end;
    return [start, end];
  });
}
function nowIndex(day) {
  if (day.date !== localISO(new Date())) return -1;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  return dayRanges(day).findIndex((r) => r && mins >= r[0] && mins < r[1]);
}

function dayCard(day, di, today) {
  const dt = new Date(day.date + "T12:00:00");
  const name = dt.toLocaleDateString("en-GB", { weekday: "long" });
  const label = dt.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const el = document.createElement("article");
  el.className = "day" + (day.date === today ? " is-today" : "");
  el.innerHTML = `
    <div class="day-head"><h3>${esc(name)}${day.date === today ? '<span class="today-tag">TODAY</span>' : ""}</h3><span class="date">${esc(label)}</span></div>
    ${day.theme ? `<div class="theme">${esc(day.theme)}</div>` : ""}
    <div class="wake">${day.wake ? `<span>☀ wake ${esc(day.wake)}</span>` : ""}${day.sleep ? `<span>☾ sleep ${esc(day.sleep)}</span>` : ""}</div>
    <ul class="blocks"></ul>`;
  const ul = el.querySelector(".blocks");
  const current = nowIndex(day);
  (day.blocks || []).forEach((b, bi) => {
    const id = `${day.date}-${bi}`;
    const li = document.createElement("li");
    li.className = `blk c-${CATS[b.cat] ? b.cat : "rest"}` + (ticks[id] ? " done" : "") + (bi === current ? " now" : "");
    const body = `<div class="t">${esc(b.time)}</div><div class="w">${esc(b.title)}</div>${b.detail ? `<div class="d">${esc(b.detail)}</div>` : ""}`;
    if (b.fixed) {
      li.innerHTML = `<span class="dot" aria-hidden="true"></span><div>${body}</div>`;
    } else {
      const inputId = `cb-${di}-${bi}-${Math.random().toString(36).slice(2, 7)}`;
      li.innerHTML = `<input type="checkbox" id="${inputId}" data-tick="${id}" ${ticks[id] ? "checked" : ""}><label for="${inputId}">${body}</label>`;
    }
    ul.appendChild(li);
  });
  return el;
}

function render() {
  const today = scheduleToday();
  $("label").textContent = data.label || "";
  $("title").textContent = data.title || "My Week";
  $("subtitle").textContent = data.subtitle || "";
  document.title = data.title || "My Week";

  $("legend").innerHTML = Object.entries(CATS)
    .filter(([k]) => data.days.some((d) => (d.blocks || []).some((b) => b.cat === k)))
    .map(([k, v]) => `<span class="chip c-${k}">${v}</span>`).join("");

  const week = $("view-week");
  week.innerHTML = "";
  data.days.forEach((d, i) => week.appendChild(dayCard(d, i, today)));

  const tv = $("view-today");
  tv.innerHTML = "";
  const idx = data.days.findIndex((d) => d.date === today);
  if (idx >= 0) {
    tv.appendChild(dayCard(data.days[idx], idx, today));
    if (data.days[idx + 1]) {
      const next = dayCard(data.days[idx + 1], idx + 1, today);
      next.style.opacity = ".75";
      const h = document.createElement("div");
      h.className = "eyebrow";
      h.textContent = "Tomorrow";
      tv.append(h, next);
    }
  } else {
    const first = data.days[0]?.date;
    tv.innerHTML = `<div class="empty">${first && today < first
      ? "This week's plan hasn't started yet. Check the Week tab."
      : "This week's plan is over. Ask Claude for next week's schedule, then refresh."}</div>`;
  }

  $("view-road").innerHTML = (data.roadmap || []).map((s) => `
    <div class="step"><span class="n">${esc(s.when)}</span><h3>${esc(s.title)}</h3>
    <ul>${(s.items || []).map((i) => `<li>${esc(i)}</li>`).join("")}</ul></div>`).join("");

  updateProgress();
}

function updateProgress() {
  const all = data.days.flatMap((d) => (d.blocks || []).map((b, bi) => (b.fixed ? null : `${d.date}-${bi}`))).filter(Boolean);
  const done = all.filter((id) => ticks[id]).length;
  $("pct").textContent = `${done} / ${all.length} done`;
  $("barfill").style.width = (all.length ? (done / all.length) * 100 : 0) + "%";
}

document.addEventListener("change", (e) => {
  const id = e.target.dataset?.tick;
  if (!id) return;
  ticks[id] = e.target.checked;
  if (!e.target.checked) delete ticks[id];
  store(`ticks-${data.weekId}`, ticks);
  // keep both views in sync
  document.querySelectorAll(`[data-tick="${CSS.escape(id)}"]`).forEach((cb) => {
    cb.checked = e.target.checked;
    cb.closest(".blk").classList.toggle("done", e.target.checked);
  });
  updateProgress();
});

function showView(view) {
  ["today", "week", "road"].forEach((v) => {
    $(`view-${v}`).hidden = v !== view;
    $(`tab-${v}`).setAttribute("aria-selected", String(v === view));
  });
  $("subtitle").hidden = view === "today";
  $("legend").hidden = view === "road";
  store("view", view);
}
document.querySelectorAll(".tabs button").forEach((b) => b.addEventListener("click", () => showView(b.dataset.view)));

function installTip() {
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const tip = $("install-tip");
  tip.textContent = ios
    ? "Install: tap the Share button in Safari, then “Add to Home Screen”."
    : "Install: open the browser menu (⋮), then “Add to Home screen” or “Install app”.";
  tip.hidden = false;
}

async function start() {
  try {
    const res = await fetch("schedule.json", { cache: "no-store" });
    data = await res.json();
    store("lastSchedule", data);
  } catch {
    data = load("lastSchedule", null);
  }
  if (!data) {
    $("view-today").innerHTML = `<div class="empty">Couldn't load the schedule. Connect to the internet once, then reopen the app.</div>`;
    return;
  }
  ticks = load(`ticks-${data.weekId}`, {});
  render();
  showView(load("view", "today"));
  installTip();
  $("foot").textContent = `Schedule ${data.weekId}. Ticks are saved on this device.`;
}

// Refresh "now" highlight every few minutes and when the app comes back to the front.
setInterval(() => data && render(), 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && data) start(); });

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
start();
