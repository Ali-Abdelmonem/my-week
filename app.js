// My Week: renders schedule.json, plus my own changes (add / edit / cancel / delete) and a habit tracker.
// Everything I change is saved on this device. A new weekId in schedule.json starts a fresh set of changes.
const CATS = { exam: "Exam", class: "Class", project: "Project", career: "Career", rest: "Rest", sleep: "Sleep" };
const DEFAULT_HABITS = [
  { id: "h1", name: "Sleep by 2 AM" },
  { id: "h2", name: "Review today's lectures" },
  { id: "h3", name: "No phone during deep work" },
  { id: "h4", name: "Move for 20 minutes" },
];
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, "0");
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const localISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function load(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function store(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} }

// Night-owl day: anything before 5 AM still belongs to the previous day.
function scheduleToday() { const d = new Date(); if (d.getHours() < 5) d.setDate(d.getDate() - 1); return localISO(d); }
function nowMinutes() { const d = new Date(); let m = d.getHours() * 60 + d.getMinutes(); if (d.getHours() < 5) m += 1440; return m; }

// "HH:MM" (24h, from time inputs) <-> minutes. Times before 5 AM count as after midnight.
function toMin(hhmm) { const [h, m] = hhmm.split(":").map(Number); let v = h * 60 + m; if (h < 5) v += 1440; return v; }
function toHHMM(min) { const v = ((min % 1440) + 1440) % 1440; return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`; }
function h12(min) { const h = Math.floor(min / 60) % 24; return `${h % 12 === 0 ? 12 : h % 12}:${pad(min % 60)}`; }

let data = null, ticks = {}, edits = null, habits = [], habitLog = {};
const blankEdits = () => ({ add: {}, edit: {}, cancel: {}, remove: {} });
const saveEdits = () => store(`edits-${data.weekId}`, edits);
const saveTicks = () => store(`ticks-${data.weekId}`, ticks);
const saveHabits = () => { store("habits", habits); store("habitLog", habitLog); };

// Base schedule times are 12-hour without AM/PM and in order, so infer AM/PM by walking the day.
function baseRanges(day) {
  let prev = 9 * 60;
  return (day.blocks || []).map((b) => {
    const m = /^(\d{1,2}):(\d{2})\s*[–-]\s*(\d{1,2}):(\d{2})/.exec(b.time || "");
    if (!m) return null;
    const mins = (h, mm) => (Number(h) % 12) * 60 + Number(mm);
    let start = mins(m[1], m[2]);
    while (start < prev && start + 720 < 1440 + 300) start += 720;
    let end = mins(m[3], m[4]);
    while (end <= start) end += 720;
    prev = end;
    return [start, end];
  });
}

// The day as I see it: base blocks with my edits applied, plus anything I added, sorted by time.
function dayItems(day, includeRemoved = false) {
  const ranges = baseRanges(day);
  let last = 9 * 60;
  const items = (day.blocks || []).map((b, i) => {
    const key = `${day.date}-${i}`;
    const e = edits.edit[key];
    let [start, end] = ranges[i] || [null, null];
    let time = b.time;
    if (e) { start = toMin(e.start); end = toMin(e.end); if (end <= start) end += 1440; time = `${h12(start)}–${h12(end)}`; }
    const sort = start ?? last + 1;
    last = sort;
    return { key, date: day.date, source: "base", time, start, end, sort, cat: e?.cat || b.cat, title: e?.title || b.title,
      detail: e ? e.detail : b.detail, fixed: e ? e.cat === "class" : !!b.fixed, edited: !!e,
      cancelled: !!edits.cancel[key], removed: !!edits.remove[key] };
  });
  (edits.add[day.date] || []).forEach((u) => {
    const start = toMin(u.start); let end = toMin(u.end); if (end <= start) end += 1440;
    const key = `u-${u.id}`;
    items.push({ key, date: day.date, source: "user", id: u.id, time: `${h12(start)}–${h12(end)}`, start, end, sort: start,
      cat: u.cat, title: u.title, detail: u.detail, fixed: u.cat === "class", added: true, cancelled: !!edits.cancel[key], removed: false });
  });
  items.sort((a, b) => a.sort - b.sort);
  return includeRemoved ? items : items.filter((i) => !i.removed);
}
const findItem = (key, date) => dayItems(data.days.find((d) => d.date === date), true).find((i) => i.key === key);

// ---------- rendering ----------
function itemHTML(it, current) {
  const tags = [it.cancelled && `<span class="tag tag-cancel">Cancelled</span>`, it.added && `<span class="tag">Added</span>`,
    it.edited && !it.cancelled && `<span class="tag">Changed</span>`].filter(Boolean).join("");
  const body = `<div class="t">${esc(it.time)}${tags}</div><div class="w">${esc(it.title)}</div>${it.detail ? `<div class="d">${esc(it.detail)}</div>` : ""}`;
  const done = ticks[it.key] && !it.cancelled;
  const cls = `blk c-${CATS[it.cat] ? it.cat : "rest"}${done ? " done" : ""}${it.cancelled ? " cancelled" : ""}${current ? " now" : ""}`;
  const menu = `<button class="more" data-menu="${esc(it.key)}" data-date="${it.date}" aria-label="Options for ${esc(it.title)}">⋯</button>`;
  if (it.fixed || it.cancelled) return `<li class="${cls}"><span class="dot" aria-hidden="true"></span><div class="body">${body}</div>${menu}</li>`;
  const id = `cb-${it.key}`;
  return `<li class="${cls}"><input type="checkbox" id="${id}" data-tick="${esc(it.key)}" ${done ? "checked" : ""}><label class="body" for="${id}">${body}</label>${menu}</li>`;
}

function dayCard(day, today, dim = false) {
  const dt = new Date(day.date + "T12:00:00");
  const name = dt.toLocaleDateString("en-GB", { weekday: "long" });
  const label = dt.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const all = dayItems(day, true);
  const items = all.filter((i) => !i.removed);
  const removed = all.length - items.length;
  let currentKey = null;
  if (day.date === today) { const m = nowMinutes(); currentKey = items.find((i) => !i.cancelled && i.start != null && m >= i.start && m < i.end)?.key; }
  return `<article class="day${day.date === today ? " is-today" : ""}"${dim ? ' style="opacity:.8"' : ""}>
    <div class="day-head"><h3>${esc(name)}${day.date === today ? '<span class="today-tag">TODAY</span>' : ""}</h3><span class="date">${esc(label)}</span></div>
    ${day.theme ? `<div class="theme">${esc(day.theme)}</div>` : ""}
    <div class="wake">${day.wake ? `<span>☀ wake ${esc(day.wake)}</span>` : ""}${day.sleep ? `<span>☾ sleep ${esc(day.sleep)}</span>` : ""}</div>
    <ul class="blocks">${items.map((i) => itemHTML(i, i.key === currentKey)).join("") || `<li class="none">Nothing planned.</li>`}</ul>
    <div class="day-actions">
      <button class="add-btn" data-add="${day.date}">+ Add</button>
      ${removed ? `<button class="link-btn" data-restore="${day.date}">Restore ${removed} deleted</button>` : ""}
    </div>
  </article>`;
}

// ---------- habits ----------
function streak(id) {
  const d = new Date(scheduleToday() + "T12:00:00");
  if (!habitLog[localISO(d)]?.[id]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (habitLog[localISO(d)]?.[id]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function habitsTodayHTML(today) {
  if (!habits.length) return "";
  return `<section class="habits-today">
    <div class="row-head"><span class="eyebrow">Habits today</span><button class="link-btn" data-view-go="habits">All habits</button></div>
    <div class="chips">${habits.map((h) => {
      const on = !!habitLog[today]?.[h.id];
      return `<button class="habit-chip${on ? " on" : ""}" data-habit="${h.id}" data-hdate="${today}" aria-pressed="${on}">${on ? "✓ " : ""}${esc(h.name)}</button>`;
    }).join("")}</div></section>`;
}
function habitsViewHTML(today) {
  const days = data.days.map((d) => d.date);
  const head = days.map((d) => `<span>${new Date(d + "T12:00:00").toLocaleDateString("en-GB", { weekday: "narrow" })}</span>`).join("");
  const rows = habits.map((h) => {
    const cells = days.map((d) => {
      const on = !!habitLog[d]?.[h.id];
      const future = d > today;
      return `<button class="cell${on ? " on" : ""}${d === today ? " is-today" : ""}" data-habit="${h.id}" data-hdate="${d}" ${future ? "disabled" : ""}
        aria-label="${esc(h.name)} on ${d}${on ? ", done" : ""}" aria-pressed="${on}">${on ? "✓" : ""}</button>`;
    }).join("");
    const count = days.filter((d) => habitLog[d]?.[h.id]).length;
    const s = streak(h.id);
    return `<div class="habit">
      <div class="habit-top"><div><div class="habit-name">${esc(h.name)}</div>
        <div class="habit-meta">${s ? `🔥 ${s} day${s > 1 ? "s" : ""} streak · ` : ""}${count} / ${days.length} this week</div></div>
        <button class="more" data-habit-menu="${h.id}" aria-label="Options for ${esc(h.name)}">⋯</button></div>
      <div class="grid"><div class="grid-head">${head}</div><div class="grid-cells">${cells}</div></div>
    </div>`;
  }).join("");
  return `${rows || `<div class="empty">No habits yet. Add one below.</div>`}
    <form class="habit-add" id="habit-add">
      <label for="habit-new" class="sr">New habit</label>
      <input id="habit-new" placeholder="New habit, e.g. Drink 2L of water" maxlength="60" autocomplete="off">
      <button type="submit">Add</button>
    </form>`;
}

// ---------- stats + charts (hand-drawn SVG, no library so it works offline) ----------
const CHART_ORDER = ["exam", "class", "project", "career", "rest"];
const fmtH = (h) => (Math.round(h * 10) / 10).toString().replace(/\.0$/, "");
function barUp(x, y, w, h, r = 4) { // rounded top, square at the baseline
  if (h <= 0) return "";
  r = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
function barRight(x, y, w, h, r = 4) { // rounded right end, square at the left baseline
  if (w <= 0) return "";
  r = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h - r}Q${x + w},${y + h} ${x + w - r},${y + h}H${x}Z`;
}
const dayShort = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short" });

function statsHTML(today) {
  // per-day task completion
  const perDay = data.days.map((d) => {
    const tasks = dayItems(d).filter((i) => !i.fixed && !i.cancelled);
    return { date: d.date, total: tasks.length, done: tasks.filter((i) => ticks[i.key]).length };
  });
  const totDone = perDay.reduce((s, d) => s + d.done, 0), totAll = perDay.reduce((s, d) => s + d.total, 0);

  // planned hours by type
  const hours = {};
  data.days.forEach((d) => dayItems(d).forEach((i) => {
    if (i.cancelled || i.start == null || i.cat === "sleep") return;
    hours[i.cat] = (hours[i.cat] || 0) + (i.end - i.start) / 60;
  }));
  const cats = CHART_ORDER.filter((c) => hours[c]).sort((a, b) => hours[b] - hours[a]);
  const focus = (hours.project || 0) + (hours.exam || 0);

  // habits
  const dates = data.days.map((d) => d.date);
  const habitRows = habits.map((h) => ({ name: h.name, n: dates.filter((d) => habitLog[d]?.[h.id]).length, streak: streak(h.id) }));
  const best = habitRows.reduce((m, r) => (r.streak > m.streak ? r : m), { streak: 0, name: "" });

  // Chart A: tasks done each day (vertical bars on a 100% track)
  const A = { w: 340, h: 170, top: 22, bottom: 34, left: 6, right: 6 };
  const plotH = A.h - A.top - A.bottom, slot = (A.w - A.left - A.right) / perDay.length, bw = Math.min(26, slot - 10);
  const barsA = perDay.map((d, i) => {
    const x = A.left + i * slot + (slot - bw) / 2;
    const pct = d.total ? d.done / d.total : 0;
    const bh = pct * plotH, y = A.top + plotH - bh;
    const isToday = d.date === today, future = d.date > today;
    return `<g class="hit" data-tip="${esc(`${dayShort(d.date)} ${new Date(d.date + "T12:00:00").getDate()}: ${d.done} of ${d.total} tasks done`)}">
      <rect x="${x - 4}" y="${A.top - 18}" width="${bw + 8}" height="${plotH + 52}" fill="transparent"/>
      <path d="${barUp(x, A.top, bw, plotH)}" class="track"/>
      <path d="${barUp(x, y, bw, bh)}" fill="var(--ch-done)"/>
      <text x="${x + bw / 2}" y="${A.top - 7}" text-anchor="middle" class="val${future ? " faint" : ""}">${d.done}/${d.total}</text>
      <text x="${x + bw / 2}" y="${A.h - 16}" text-anchor="middle" class="axis${isToday ? " strong" : ""}">${dayShort(d.date).slice(0, 2)}</text>
      <text x="${x + bw / 2}" y="${A.h - 3}" text-anchor="middle" class="axis small${isToday ? " strong" : ""}">${new Date(d.date + "T12:00:00").getDate()}</text>
    </g>`;
  }).join("");
  const chartA = `<svg viewBox="0 0 ${A.w} ${A.h}" class="chart" role="img" aria-label="Tasks done each day">
    <line x1="${A.left}" x2="${A.w - A.right}" y1="${A.top + plotH}" y2="${A.top + plotH}" class="base"/>${barsA}</svg>`;

  // Chart B: where the week's time goes (horizontal bars, colored by type, direct-labeled)
  const maxH = Math.max(...cats.map((c) => hours[c]), 1);
  const rowH = 30, B = { w: 340, labelW: 74, valW: 46 };
  const plotW = B.w - B.labelW - B.valW;
  const barsB = cats.map((c, i) => {
    const y = i * rowH + 6, w = (hours[c] / maxH) * plotW;
    return `<g class="hit" data-tip="${esc(`${CATS[c]}: ${fmtH(hours[c])} hours planned`)}">
      <rect x="0" y="${y - 4}" width="${B.w}" height="${rowH}" fill="transparent"/>
      <text x="0" y="${y + 14}" class="lbl">${CATS[c]}</text>
      <path d="${barRight(B.labelW, y, w, 18)}" fill="var(--ch-${c})"/>
      <text x="${B.labelW + w + 6}" y="${y + 14}" class="val">${fmtH(hours[c])} h</text>
    </g>`;
  }).join("");
  const chartB = cats.length ? `<svg viewBox="0 0 ${B.w} ${cats.length * rowH + 4}" class="chart" role="img" aria-label="Planned hours by type">
    <line x1="${B.labelW}" x2="${B.labelW}" y1="0" y2="${cats.length * rowH}" class="base"/>${barsB}</svg>` : `<p class="hint">No timed items this week.</p>`;

  // Chart C: habits this week (horizontal bars on an 8-day track)
  const C = { w: 340, labelW: 150, valW: 40 }, cW = C.w - C.labelW - C.valW;
  const barsC = habitRows.map((r, i) => {
    const y = i * rowH + 6, w = (r.n / dates.length) * cW;
    const name = r.name.length > 22 ? r.name.slice(0, 21) + "…" : r.name;
    return `<g class="hit" data-tip="${esc(`${r.name}: ${r.n} of ${dates.length} days${r.streak ? ` · ${r.streak}-day streak` : ""}`)}">
      <rect x="0" y="${y - 4}" width="${C.w}" height="${rowH}" fill="transparent"/>
      <text x="0" y="${y + 14}" class="lbl">${esc(name)}</text>
      <path d="${barRight(C.labelW, y, cW, 18)}" class="track"/>
      <path d="${barRight(C.labelW, y, w, 18)}" fill="var(--ch-done)"/>
      <text x="${C.w}" y="${y + 14}" text-anchor="end" class="val">${r.n}/${dates.length}</text>
    </g>`;
  }).join("");
  const chartC = habits.length ? `<svg viewBox="0 0 ${C.w} ${habits.length * rowH + 4}" class="chart" role="img" aria-label="Habit days this week">${barsC}</svg>`
    : `<p class="hint">Add habits in the Habits tab to see them here.</p>`;

  const table = (head, rows) => `<details class="numbers"><summary>See the numbers</summary><div class="table-wrap"><table>
    <thead><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr></thead>
    <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(String(c))}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details>`;

  return `
    <div class="tiles">
      <div class="tile"><span class="eyebrow">Tasks done</span><b>${totAll ? Math.round((totDone / totAll) * 100) : 0}%</b><span>${totDone} of ${totAll} this week</span></div>
      <div class="tile"><span class="eyebrow">Best streak</span><b>${best.streak} day${best.streak === 1 ? "" : "s"}</b><span>${best.streak ? esc(best.name) : "Tick a habit to start one"}</span></div>
      <div class="tile"><span class="eyebrow">Focus time</span><b>${fmtH(focus)} h</b><span>planned for projects + exam</span></div>
    </div>
    <section class="panel"><h3>Tasks done each day</h3><p class="hint">Done out of planned. Classes don't count.</p>${chartA}
      ${table(["Day", "Done", "Planned"], perDay.map((d) => [`${dayShort(d.date)} ${new Date(d.date + "T12:00:00").getDate()}`, d.done, d.total]))}</section>
    <section class="panel"><h3>Where your week's time goes</h3><p class="hint">Planned hours by type, after your changes.</p>${chartB}
      ${table(["Type", "Hours"], cats.map((c) => [CATS[c], fmtH(hours[c])]))}</section>
    <section class="panel"><h3>Habits this week</h3><p class="hint">Days ticked out of ${dates.length}.</p>${chartC}
      ${table(["Habit", "Days", "Streak"], habitRows.map((r) => [r.name, `${r.n}/${dates.length}`, r.streak]))}</section>`;
}

// tooltip for chart marks (hover on desktop, tap on phone)
const tip = document.createElement("div");
tip.id = "chart-tip"; tip.hidden = true; document.body.appendChild(tip);
function showTip(g, x, y) {
  tip.textContent = g.dataset.tip; tip.hidden = false;
  const r = tip.getBoundingClientRect();
  tip.style.left = Math.max(8, Math.min(innerWidth - r.width - 8, x - r.width / 2)) + "px";
  tip.style.top = Math.max(8, y - r.height - 14) + "px";
  document.querySelectorAll(".hit.active").forEach((n) => n.classList.remove("active"));
  g.classList.add("active");
}
function hideTip() { tip.hidden = true; document.querySelectorAll(".hit.active").forEach((n) => n.classList.remove("active")); }
document.addEventListener("pointermove", (e) => {
  if (e.pointerType !== "mouse") return;
  const g = e.target.closest?.(".hit"); g ? showTip(g, e.clientX, e.clientY) : hideTip();
});
document.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse") return;
  const g = e.target.closest?.(".hit"); g ? showTip(g, e.clientX, e.clientY) : hideTip();
});
addEventListener("scroll", hideTip, { passive: true });

function render() {
  const today = scheduleToday();
  $("label").textContent = data.label || "";
  $("title").textContent = data.title || "My Week";
  $("subtitle").textContent = data.subtitle || "";
  document.title = data.title || "My Week";
  $("legend").innerHTML = Object.entries(CATS)
    .filter(([k]) => data.days.some((d) => dayItems(d).some((b) => b.cat === k)))
    .map(([k, v]) => `<span class="chip c-${k}">${v}</span>`).join("");

  $("view-week").innerHTML = data.days.map((d) => dayCard(d, today)).join("") +
    `<div class="export"><button class="add-btn" data-export>Copy my changes for Claude</button>
     <span class="hint">Paste it to Claude when you plan next week.</span></div>`;

  const idx = data.days.findIndex((d) => d.date === today);
  let todayHTML;
  if (idx >= 0) {
    todayHTML = dayCard(data.days[idx], today) + habitsTodayHTML(today) +
      (data.days[idx + 1] ? `<div class="eyebrow">Tomorrow</div>` + dayCard(data.days[idx + 1], today, true) : "");
  } else {
    const first = data.days[0]?.date;
    todayHTML = `<div class="empty">${first && today < first ? "This week's plan hasn't started yet. Check the Week tab." :
      "This week's plan is over. Ask Claude for next week's schedule, then reopen the app."}</div>` + habitsTodayHTML(today);
  }
  $("view-today").innerHTML = todayHTML;
  $("view-habits").innerHTML = habitsViewHTML(today);
  $("view-stats").innerHTML = statsHTML(today);
  $("view-road").innerHTML = (data.roadmap || []).map((s) => `
    <div class="step"><span class="n">${esc(s.when)}</span><h3>${esc(s.title)}</h3>
    <ul>${(s.items || []).map((i) => `<li>${esc(i)}</li>`).join("")}</ul></div>`).join("");
  updateProgress();
}

function updateProgress() {
  const all = data.days.flatMap((d) => dayItems(d)).filter((i) => !i.fixed && !i.cancelled);
  const done = all.filter((i) => ticks[i.key]).length;
  $("pct").textContent = `${done} / ${all.length} done`;
  $("barfill").style.width = (all.length ? (done / all.length) * 100 : 0) + "%";
}

// ---------- sheet (bottom dialog) ----------
const sheet = $("sheet");
function openSheet(html) { $("sheet-body").innerHTML = html; if (!sheet.open) sheet.showModal(); }
function closeSheet() { if (sheet.open) sheet.close(); }
sheet.addEventListener("click", (e) => { if (e.target === sheet) closeSheet(); });

function openActions(key, date) {
  const it = findItem(key, date);
  if (!it) return;
  openSheet(`
    <div class="sheet-title"><span class="eyebrow">${esc(it.time)}</span><h3>${esc(it.title)}</h3></div>
    <div class="sheet-actions">
      <button data-act="edit" data-key="${esc(key)}" data-date="${date}">Edit time or details</button>
      <button data-act="cancel" data-key="${esc(key)}" data-date="${date}">${it.cancelled ? "Undo cancel" : it.cat === "class" ? "Mark as cancelled (lecture off)" : "Mark as cancelled"}</button>
      <button data-act="delete" data-key="${esc(key)}" data-date="${date}" class="danger">Delete</button>
      <button data-act="close" class="quiet">Close</button>
    </div>`);
}

function openForm({ date, key = null }) {
  const it = key ? findItem(key, date) : null;
  const cats = Object.entries(CATS).filter(([k]) => k !== "sleep");
  const start = it?.start != null ? toHHMM(it.start) : "";
  const end = it?.end != null ? toHHMM(it.end) : "";
  const dayName = new Date(date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" });
  openSheet(`
    <form id="item-form" class="form" data-date="${date}" data-key="${key ? esc(key) : ""}">
      <div class="sheet-title"><span class="eyebrow">${esc(dayName)}</span><h3>${key ? "Edit item" : "Add to this day"}</h3></div>
      <label>What<input id="f-title" required maxlength="80" value="${esc(it?.title || "")}" placeholder="e.g. Gym, Study session, Lecture moved"></label>
      <div class="two">
        <label>Start<input id="f-start" type="time" required value="${start}"></label>
        <label>End<input id="f-end" type="time" required value="${end}"></label>
      </div>
      <label>Type<select id="f-cat">${cats.map(([k, v]) => `<option value="${k}" ${(it?.cat || "project") === k ? "selected" : ""}>${v}</option>`).join("")}</select></label>
      <label><span>Note <span class="opt">(optional)</span></span><input id="f-detail" maxlength="120" value="${esc(it?.detail || "")}" placeholder="e.g. Room 204"></label>
      <p class="form-error" id="f-error" hidden></p>
      <div class="form-buttons"><button type="button" data-act="close" class="quiet">Cancel</button><button type="submit">${key ? "Save" : "Add"}</button></div>
    </form>`);
  setTimeout(() => $("f-title")?.focus(), 50);
}

let undoSnapshot = null, toastTimer = null;
function toast(msg, canUndo) {
  const t = $("toast");
  t.innerHTML = `<span>${esc(msg)}</span>${canUndo ? `<button data-undo>Undo</button>` : ""}`;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; undoSnapshot = null; }, 5000);
}
function snapshot() { undoSnapshot = JSON.stringify(edits); }

function exportText() {
  const lines = [`My Week changes (${data.weekId})`];
  data.days.forEach((d) => {
    const name = new Date(d.date + "T12:00:00").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
    const all = dayItems(d, true);
    const notes = [];
    all.forEach((i) => {
      if (i.removed) notes.push(`deleted: ${i.title}`);
      else if (i.cancelled) notes.push(`cancelled: ${i.title} (${i.time})`);
      else if (i.added) notes.push(`added: ${i.title} ${i.time}`);
      else if (i.edited) notes.push(`changed: ${i.title} → ${i.time}`);
    });
    const ticked = all.filter((i) => !i.fixed && !i.removed && !i.cancelled);
    const done = ticked.filter((i) => ticks[i.key]).length;
    lines.push(`${name}: ${done}/${ticked.length} done${notes.length ? " · " + notes.join("; ") : ""}`);
  });
  if (habits.length) {
    lines.push("Habits:");
    habits.forEach((h) => lines.push(`- ${h.name}: ${data.days.filter((d) => habitLog[d.date]?.[h.id]).length}/${data.days.length} days, streak ${streak(h.id)}`));
  }
  return lines.join("\n");
}

// ---------- events ----------
document.addEventListener("change", (e) => {
  const key = e.target.dataset?.tick;
  if (!key) return;
  if (e.target.checked) ticks[key] = true; else delete ticks[key];
  saveTicks();
  $("view-stats").innerHTML = statsHTML(scheduleToday());
  document.querySelectorAll(`[data-tick="${CSS.escape(key)}"]`).forEach((cb) => {
    cb.checked = e.target.checked;
    cb.closest(".blk").classList.toggle("done", e.target.checked);
  });
  updateProgress();
});

document.addEventListener("click", async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const ds = b.dataset;

  if (ds.view) return showView(ds.view);
  if (ds.viewGo) return showView(ds.viewGo);
  if (ds.add) return openForm({ date: ds.add });
  if (ds.menu) return openActions(ds.menu, ds.date);
  if (ds.restore) {
    snapshot();
    Object.keys(edits.remove).filter((k) => k.startsWith(ds.restore + "-")).forEach((k) => delete edits.remove[k]);
    saveEdits(); render(); return toast("Restored", true);
  }
  if (ds.undo !== undefined && undoSnapshot) {
    edits = JSON.parse(undoSnapshot); undoSnapshot = null; saveEdits(); render(); $("toast").hidden = true; return;
  }
  if (ds.habit) {
    const day = (habitLog[ds.hdate] ||= {});
    if (day[ds.habit]) delete day[ds.habit]; else day[ds.habit] = true;
    saveHabits(); return render();
  }
  if (ds.habitMenu) {
    const h = habits.find((x) => x.id === ds.habitMenu);
    return openSheet(`
      <form id="habit-form" class="form" data-id="${h.id}">
        <div class="sheet-title"><span class="eyebrow">Habit</span><h3>${esc(h.name)}</h3></div>
        <label>Name<input id="h-name" required maxlength="60" value="${esc(h.name)}"></label>
        <div class="form-buttons"><button type="button" data-act="habit-delete" data-id="${h.id}" class="danger">Delete habit</button><button type="submit">Save</button></div>
      </form>`);
  }
  if (ds.export !== undefined) {
    const text = exportText();
    try { await navigator.clipboard.writeText(text); toast("Copied. Paste it to Claude."); }
    catch { openSheet(`<div class="sheet-title"><h3>Copy this</h3></div><textarea class="export-box" readonly>${esc(text)}</textarea>
      <div class="form-buttons"><button data-act="close">Done</button></div>`); document.querySelector(".export-box")?.select(); }
    return;
  }

  switch (ds.act) {
    case "close": return closeSheet();
    case "edit": return openForm({ date: ds.date, key: ds.key });
    case "cancel": {
      snapshot();
      if (edits.cancel[ds.key]) delete edits.cancel[ds.key]; else edits.cancel[ds.key] = true;
      saveEdits(); closeSheet(); render(); return toast(edits.cancel[ds.key] ? "Marked as cancelled" : "Cancel undone", true);
    }
    case "delete": {
      snapshot();
      if (ds.key.startsWith("u-")) {
        const id = ds.key.slice(2);
        edits.add[ds.date] = (edits.add[ds.date] || []).filter((u) => u.id !== id);
        delete edits.cancel[ds.key];
      } else edits.remove[ds.key] = true;
      saveEdits(); closeSheet(); render(); return toast("Deleted", true);
    }
    case "habit-delete": {
      habits = habits.filter((h) => h.id !== ds.id);
      saveHabits(); closeSheet(); render(); return toast("Habit deleted");
    }
  }
});

document.addEventListener("submit", (e) => {
  e.preventDefault();
  const f = e.target;
  if (f.id === "habit-add") {
    const name = $("habit-new").value.trim();
    if (!name) return;
    habits.push({ id: uid(), name }); saveHabits(); render();
    return toast("Habit added");
  }
  if (f.id === "habit-form") {
    const h = habits.find((x) => x.id === f.dataset.id);
    h.name = $("h-name").value.trim() || h.name; saveHabits(); closeSheet(); return render();
  }
  if (f.id === "item-form") {
    const val = { title: $("f-title").value.trim(), start: $("f-start").value, end: $("f-end").value, cat: $("f-cat").value, detail: $("f-detail").value.trim() };
    const err = $("f-error");
    if (!val.title || !val.start || !val.end) { err.textContent = "Add a name, a start time and an end time."; err.hidden = false; return; }
    if (val.start === val.end) { err.textContent = "Start and end can't be the same time."; err.hidden = false; return; }
    const { date, key } = f.dataset;
    snapshot();
    if (!key) (edits.add[date] ||= []).push({ id: uid(), ...val });
    else if (key.startsWith("u-")) Object.assign(edits.add[date].find((u) => u.id === key.slice(2)), val);
    else edits.edit[key] = val;
    saveEdits(); closeSheet(); render();
    toast(key ? "Saved" : "Added", true);
  }
});

const VIEWS = ["today", "week", "habits", "stats", "road"];
function showView(view) {
  if (!VIEWS.includes(view)) view = "today";
  VIEWS.forEach((v) => { $(`view-${v}`).hidden = v !== view; $(`tab-${v}`).setAttribute("aria-selected", String(v === view)); });
  $("subtitle").hidden = view !== "week";
  $("legend").hidden = view !== "today" && view !== "week";
  hideTip();
  store("view", view);
  window.scrollTo({ top: 0 });
}

function installTip() {
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (standalone) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const tip = $("install-tip");
  tip.textContent = ios ? "Install: tap the Share button in Safari, then “Add to Home Screen”."
    : "Install: open the browser menu (⋮), then “Add to Home screen” or “Install app”.";
  tip.hidden = false;
}

let started = false;
async function start() {
  try {
    const res = await fetch("schedule.json", { cache: "no-store" });
    data = await res.json();
    store("lastSchedule", data);
  } catch { data = load("lastSchedule", null); }
  if (!data) { $("view-today").innerHTML = `<div class="empty">Couldn't load the schedule. Connect to the internet once, then reopen the app.</div>`; return; }
  ticks = load(`ticks-${data.weekId}`, {});
  edits = { ...blankEdits(), ...load(`edits-${data.weekId}`, {}) };
  habits = load("habits", DEFAULT_HABITS);
  habitLog = load("habitLog", {});
  render();
  if (!started) { showView(load("view", "today")); installTip(); started = true; }
  $("foot").textContent = `Schedule ${data.weekId}. Your ticks, changes and habits are saved on this device.`;
}

setInterval(() => data && !sheet.open && render(), 5 * 60 * 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden && data && !sheet.open) start(); });

if ("serviceWorker" in navigator) {
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
start();
