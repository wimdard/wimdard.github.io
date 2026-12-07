const API = "https://uzgciarcoxmyhgrvhkkd.supabase.co/functions/v1/smart-api";
const tg = window.Telegram.WebApp;
tg.ready(); tg.expand();
try { tg.setHeaderColor("secondary_bg_color"); tg.setBackgroundColor("secondary_bg_color"); } catch (e) {}
try { tg.disableVerticalSwipes(); } catch (e) {}

const KINDS = {
  breakfast: { e: "🍳", t: "Завтрак" },
  lunch:     { e: "🥗", t: "Обед" },
  dinner:    { e: "🍝", t: "Ужин" },
};
const MEALS = Object.keys(KINDS);
const RATES = {
  great: { e: "😋", t: "отлично", c: "#22c55e" },
  good:  { e: "🙂", t: "хорошо",  c: "#84cc16" },
  bad:   { e: "😕", t: "плохо",   c: "#f97316" },
  skip:  { e: "🚫", t: "не ел(а)", c: "#9ca3af" },
};
const RATE_ORDER = ["great", "good", "bad", "skip"];
const COL = ["#6366f1", "#f43f5e"];
const WD = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"];
const MON = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const DOW = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

let data = null, tab = "today", statMode = "sleep", sheet = null;
let meal = {}, sending = false;

// ---------- utils ----------
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hm = (m) => (m ? `${Math.floor(m / 60)}ч ${String(Math.round(m) % 60).padStart(2, "0")}м` : "—");
const hShort = (m) => (m ? (m / 60).toFixed(1).replace(".", ",") + "ч" : "—");
const fmtDay = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
const dow = (d) => DOW[new Date(d + "T12:00:00Z").getUTCDay()];
const clock = (iso) => new Date(iso).toLocaleTimeString("ru", { hour: "2-digit", minute: "2-digit" });
const todayOf = (p) => p.days[p.days.length - 1] || { sleep_min: 0, quality: null, food: {} };
const foodOf = (d) => d?.food || {};
const fline = (f) => MEALS.map((k) => (f[k] ? RATES[f[k].rating].e : "▫️")).join("");
const tap = () => tg.HapticFeedback?.impactOccurred("light");
const select = () => tg.HapticFeedback?.selectionChanged();
const success = () => tg.HapticFeedback?.notificationOccurred("success");
function guessKind() { const h = new Date().getHours(); return h < 11 ? "breakfast" : h < 16 ? "lunch" : h < 21 ? "dinner" : "snack"; }
function greeting() { const h = new Date().getHours(); return h < 5 ? "Доброй ночи" : h < 12 ? "Доброе утро" : h < 18 ? "Добрый день" : "Добрый вечер"; }
function avg(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null; }

function toast(t) {
  const el = $("#toast"); el.textContent = t; el.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("show"), 1900);
}
function fail(t) {
  $("#msg").innerHTML = esc(t); $("#msg").classList.remove("hidden");
  $("#app").classList.add("hidden"); $("#tabs").classList.add("hidden");
}

// ---------- api ----------
async function call(action, extra = {}, okMsg) {
  try {
    const r = await fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json", "x-init-data": tg.initData },
      body: JSON.stringify({ action, ...extra }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === "not_registered") { fail("Сначала открой бота, нажми /start и отправь код приглашения."); return false; }
      if (j.error === "auth") { fail("Закрой и открой приложение заново через кнопку в боте."); return false; }
      if (j.error === "no_open") { toast("Не вижу, когда ты лёг(ла). Введи сон вручную"); openSleep(); return false; }
      tg.HapticFeedback?.notificationOccurred("error");
      toast(j.error || "Что-то пошло не так");
      return false;
    }
    data = j; render();
    if (okMsg) { success(); toast(okMsg); }
    return true;
  } catch (e) {
    if (!data) fail("Нет связи с сервером 😕 Попробуй открыть ещё раз."); else toast("Нет связи 😕");
    return false;
  }
}

// ---------- render ----------
function render() {
  $("#msg").classList.add("hidden"); $("#app").classList.remove("hidden"); $("#tabs").classList.remove("hidden");
  const now = new Date();
  $("#date").textContent = `${WD[now.getDay()]}, ${now.getDate()} ${MON[now.getMonth()]}`;
  $("#title").textContent = {
    today: `${greeting()}, ${data.me.name}`,
    week: "Статистика",
    pair: data.partner ? data.partner.name : "Пара",
    settings: "Настройки",
  }[tab];
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  $("#view").innerHTML = { today: viewToday, week: viewWeek, pair: viewPair, settings: viewSettings }[tab]();
}

function personCard(p, color) {
  const d = todayOf(p);
  return `<div class="person" style="--c:${color}">
    <div class="name">${esc(p.name)} ${p.open ? '<span class="badge">🌙 спит</span>' : ""}</div>
    <div class="stat"><span>Сон</span><b>${hm(d.sleep_min)}</b></div>
    <div class="stat"><span>Еда</span><b class="fline">${fline(foodOf(d))}</b></div>
  </div>`;
}

// оценка приёмов пищи: пока не оценено — 4 круглые кнопки; после — одна плашка (нажми, чтобы изменить)
let editing = null;
function mealRate(f) {
  return MEALS.map((k) => {
    const cur = f[k]?.rating, R = cur && RATES[cur];
    const right = R && editing !== k
      ? `<button class="chosen" style="--cb:${R.c}26" onclick="editing='${k}';select();render()"><b>${R.e}</b>${R.t}</button>`
      : `<div class="rates">${RATE_ORDER.map((r) =>
          `<button class="rate" style="${cur === r ? `background:${RATES[r].c}33;box-shadow:inset 0 0 0 2px ${RATES[r].c}` : ""}" onclick="rateMeal('${k}','${r}')" aria-label="${RATES[r].t}">${RATES[r].e}</button>`).join("")}</div>`;
    return `<div class="mrow">
      <div class="mi">${KINDS[k].e}</div>
      <div class="mk">${KINDS[k].t}${R && editing !== k ? "" : `<span>${editing === k ? "выбери новую оценку" : "как поел(а)?"}</span>`}</div>
      ${right}
    </div>`;
  }).join("");
}
function mealView(f) {
  return MEALS.map((k) => {
    const r = f[k]?.rating, R = r && RATES[r];
    return `<div class="ro"><span>${KINDS[k].e} ${KINDS[k].t}</span>${R
      ? `<span class="pill" style="background:${R.c}22">${R.e} ${R.t}</span>`
      : `<span class="muted">—</span>`}</div>`;
  }).join("");
}
function foodSummary(f) {
  const n = MEALS.filter((k) => f[k]).length;
  if (!n) return "Ещё ничего не оценено";
  const good = MEALS.filter((k) => ["great", "good"].includes(f[k]?.rating)).length;
  return n === 3 ? `Все приёмы оценены · хороших ${good} из 3` : `Оценено ${n} из 3`;
}

function stars(id, q) {
  return `<div class="stars">${[1, 2, 3, 4, 5].map((n) =>
    `<button class="${n <= q ? "on" : ""}" onclick="rate(${id},${n})">⭐</button>`).join("")}</div>`;
}

function viewToday() {
  const me = data.me, d = todayOf(me), p = data.partner;
  const strip = `<div class="strip fade">${personCard(me, COL[0])}${p ? personCard(p, COL[1]) :
    `<div class="person wait">💌<br>Ждём вторую<br>половинку</div>`}</div>`;

  let sleepSub, sleepBtn;
  if (me.open) {
    sleepSub = `<div class="sub">Спишь с ${clock(me.open.bed_at)} · нажми, когда проснёшься</div>`;
    sleepBtn = `<button class="hbtn" onclick="act('wake')" aria-label="Проснулся">☀️</button>`;
  } else {
    sleepSub = d.sleep_min && me.last
      ? (me.last.quality ? stars(me.last.id, me.last.quality) : `<div class="sub">Как спалось?</div>${stars(me.last.id, 0)}`)
      : `<div class="sub">Нажми луну, когда ляжешь</div>`;
    sleepBtn = `<button class="hbtn" onclick="act('bed')" aria-label="Иду спать">🌙</button>`;
  }
  const night = me.open || new Date().getHours() >= 19 || new Date().getHours() < 6;

  return strip + `
  <div class="hero fade ${night ? "" : "day"}">
    <div class="label">Сон <button class="link" onclick="openSleep()">вручную</button></div>
    <div class="num">${hm(d.sleep_min)}</div>
    ${sleepSub}
    <div style="height:56px"></div>${sleepBtn}
  </div>
  <div class="card fade">
    <div class="label">Еда <span style="text-transform:none;letter-spacing:0;font-weight:500">${foodSummary(foodOf(d))}</span></div>
    ${mealRate(foodOf(d))}
  </div>`;
}

function bars(get, fmt) {
  const S = [data.me, data.partner].filter(Boolean);
  const days = data.me.days, n = days.length;
  const vals = S.map((s) => days.map((_, i) => (s.days[i] ? get(s.days[i]) : null)));
  const max = Math.max(1, ...vals.flat().filter((v) => v != null));
  const W = 340, H = 170, top = 20, bot = 22, gw = W / n;
  const bw = Math.min(10, (gw - 5) / S.length);
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="100%">
    <line x1="0" x2="${W}" y1="${top}" y2="${top}" stroke="currentColor" opacity=".1" stroke-dasharray="3 4"/>
    <text x="${W}" y="${top - 6}" text-anchor="end" font-size="10" fill="currentColor" opacity=".45">${fmt(max)}</text>
    <line x1="0" x2="${W}" y1="${H - bot}" y2="${H - bot}" stroke="currentColor" opacity=".08"/>`;
  days.forEach((d, i) => {
    const cx = i * gw + gw / 2, group = S.length * bw + (S.length - 1) * 2;
    S.forEach((_, si) => {
      const v = vals[si][i], x = cx - group / 2 + si * (bw + 2);
      if (v == null) { svg += `<rect x="${x.toFixed(1)}" y="${H - bot - 3}" width="${bw}" height="3" rx="1.5" fill="currentColor" opacity=".08"/>`; return; }
      const h = Math.max(4, (v / max) * (H - top - bot));
      svg += `<rect x="${x.toFixed(1)}" y="${(H - bot - h).toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" rx="${Math.min(4, bw / 2)}" fill="${COL[si]}"/>`;
    });
    const last = i === n - 1;
    if (last || (n - 1 - i) % 2 === 0) {
      svg += `<text x="${cx}" y="${H - 6}" text-anchor="middle" font-size="9.5" fill="currentColor" opacity="${last ? 0.9 : 0.45}" font-weight="${last ? 600 : 400}">${last ? "сег." : d.day.slice(8, 10)}</text>`;
    }
  });
  return svg + "</svg>";
}

function legend() {
  return `<div class="legend">${[data.me, data.partner].filter(Boolean)
    .map((s, i) => `<span><i class="dot" style="background:${COL[i]}"></i>${esc(s.name)}</span>`).join("")}</div>`;
}

function tilesFor(p) {
  const w = p.days.slice(-7);
  if (statMode === "sleep") {
    const sl = w.filter((d) => d.sleep_min > 0), q = w.filter((d) => d.quality);
    const best = sl.length ? sl.reduce((a, d) => (d.sleep_min > a.sleep_min ? d : a)) : null;
    return `<div class="tiles">
      <div class="tile"><b>${sl.length ? hm(avg(sl.map((d) => d.sleep_min))) : "—"}</b><span>в среднем</span></div>
      <div class="tile"><b>${q.length ? "⭐ " + avg(q.map((d) => +d.quality)).toFixed(1).replace(".", ",") : "—"}</b><span>качество</span></div>
      <div class="tile"><b>${best ? hShort(best.sleep_min) : "—"}</b><span>${best ? "лучшая · " + dow(best.day) : "лучшая ночь"}</span></div>
    </div>`;
  }
  const rated = w.flatMap((d) => MEALS.map((k) => foodOf(d)[k]?.rating).filter(Boolean));
  const c = (r) => rated.filter((x) => x === r).length;
  const eaten = rated.filter((r) => r !== "skip");
  const goodPct = eaten.length ? Math.round(((c("great") + c("good")) / eaten.length) * 100) + "%" : "—";
  return `<div class="tiles">
    <div class="tile"><b>😋 ${c("great")}</b><span>отлично</span></div>
    <div class="tile"><b>${goodPct}</b><span>хорошей еды</span></div>
    <div class="tile"><b>🚫 ${c("skip")}</b><span>пропусков</span></div>
  </div>`;
}

function heatmap() {
  const S = [data.me, data.partner].filter(Boolean);
  const n = data.me.days.length;
  const cells = (s) => MEALS.map((k) => `<div class="e">${KINDS[k].e}</div>` + s.days.map((d) => {
    const r = foodOf(d)[k]?.rating;
    return `<div class="c" style="${r ? `background:${RATES[r].c}` : ""}" title="${r ? RATES[r].t : ""}"></div>`;
  }).join("")).join("");
  const axis = `<div></div>` + data.me.days.map((d, i) =>
    `<div class="d">${i === n - 1 ? "сег" : (n - 1 - i) % 3 === 0 ? d.day.slice(8, 10) : ""}</div>`).join("");
  return S.map((s, i) => `<div class="heat-name"><i class="dot" style="background:${COL[i]}"></i>${esc(s.name)}</div>
    <div class="heat">${cells(s)}${axis}</div>`).join("") +
    `<div class="hlegend">${RATE_ORDER.map((r) => `<span><i class="sq" style="background:${RATES[r].c}"></i>${RATES[r].t}</span>`).join("")}</div>`;
}

function viewWeek() {
  const S = [data.me, data.partner].filter(Boolean);
  const get = (d) => (d.sleep_min ? d.sleep_min / 60 : null);
  const fmt = (v) => v.toFixed(1).replace(".", ",") + " ч";
  const cell = (d) => (statMode === "sleep" ? hm(d?.sleep_min) : fline(foodOf(d)));
  const rows = data.me.days.slice(-7).map((d, i) => {
    const idx = data.me.days.length - 7 + i;
    return `<div class="row"><span>${dow(d.day)} ${fmtDay(d.day)}</span>${S.map((s, si) =>
      `<span style="color:${COL[si]}">${cell(s.days[idx])}</span>`).join("")}</div>`;
  }).reverse().join("");
  return `
  <div class="seg">
    <button class="${statMode === "sleep" ? "on" : ""}" onclick="setMode('sleep')">😴 Сон</button>
    <button class="${statMode === "food" ? "on" : ""}" onclick="setMode('food')">🍽 Еда</button>
  </div>
  <div class="card fade"><div class="label">Твои 7 дней</div>${tilesFor(data.me)}</div>
  <div class="card fade"><div class="label">${statMode === "sleep" ? "Сон за 14 дней" : "Еда за 14 дней"}</div>${statMode === "sleep" ? bars(get, fmt) + legend() : heatmap()}</div>
  <div class="card fade days">
    <div class="row"><span>День</span>${S.map((s) => `<span>${esc(s.name)}</span>`).join("")}</div>
    ${rows}
  </div>`;
}

function viewPair() {
  const p = data.partner;
  if (!p) return `<div class="card fade center" style="padding:32px 20px">
    <div style="font-size:44px">💌</div>
    <div style="font-weight:600;margin:8px 0 4px">Вторая половинка ещё не подключилась</div>
    <div class="muted">Отправь ей ссылку на бота и код приглашения</div></div>`;
  const d = todayOf(p);
  const status = p.open ? `🌙 Спит с ${clock(p.open.bed_at)}` : d.sleep_min ? `😴 Сон ${hm(d.sleep_min)}${d.quality ? " · ⭐ " + d.quality : ""}` : "Сон сегодня не записан";
  return `
  <div class="card fade">
    <div class="label">Сегодня</div>
    <div class="sub" style="margin:-2px 0 6px">${status}</div>
    ${mealView(foodOf(d))}
  </div>
  <div class="card fade">
    <div class="label">Отправить</div>
    <div class="nudges">
      <button class="nudge" onclick="nudge('heart')"><b>💌</b>скучаю</button>
      <button class="nudge" onclick="nudge('eat')"><b>🍽</b>поешь</button>
      <button class="nudge" onclick="nudge('water')"><b>💧</b>вода</button>
      <button class="nudge" onclick="nudge('sleep')"><b>🌙</b>спать</button>
    </div>
  </div>
  <div class="seg">
    <button class="${statMode === "sleep" ? "on" : ""}" onclick="setMode('sleep')">😴 Сон</button>
    <button class="${statMode === "food" ? "on" : ""}" onclick="setMode('food')">🍽 Еда</button>
  </div>
  <div class="card fade"><div class="label">7 дней · ${esc(p.name)}</div>${tilesFor(p)}</div>`;
}

function viewSettings() {
  const m = data.me, t = m.times;
  const rows = [["sleep", "🌅", "Записать сон"], ["lunch", "🥗", "Обед"], ["dinner", "🍝", "Ужин"], ["bed", "🌙", "Пора спать"]];
  const phoneTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return `
  <div class="card fade">
    <div class="label">Профиль</div>
    <label class="muted" style="font-size:13px">Имя<input class="field" id="s-name" value="${esc(m.name)}" maxlength="30"></label>
    <div class="gap"></div>
    <label class="muted" style="font-size:13px">Часовой пояс<input class="field" id="s-tz" value="${esc(m.tz)}"></label>
    ${phoneTz && phoneTz !== m.tz ? `<button class="link" style="margin-top:8px" onclick="$('#s-tz').value='${esc(phoneTz)}'">📍 Как на телефоне: ${esc(phoneTz)}</button>` : ""}
  </div>
  <div class="card fade">
    <div class="label">Напоминания</div>
    <div class="item"><span>Присылать в Telegram</span><label class="sw"><input type="checkbox" id="s-rem" ${m.reminders ? "checked" : ""} onchange="select()"><i></i></label></div>
    ${rows.map(([k, e, l]) => `<div class="item"><span>${e} ${l}</span><input class="time" type="time" id="s-${k}" value="${t[k]}"></div>`).join("")}
    <div class="sub" style="font-size:12px">Бот промолчит, если ты уже записал(а) еду или сон.</div>
  </div>
  <button class="btn" id="s-save" onclick="saveSettings()">Сохранить</button>`;
}

// ---------- sheets ----------
function openSheet(html) {
  $("#sheet").innerHTML = `<div class="grab"></div>${html}`;
  document.body.classList.add("sheet-open");
  tg.BackButton.show(); tap();
}
function closeSheet() {
  document.body.classList.remove("sheet-open");
  tg.BackButton.hide(); sheet = null;
  document.activeElement?.blur();
}
tg.BackButton.onClick(closeSheet);

// оценка приёма пищи: повторное нажатие на ту же оценку снимает её
async function rateMeal(kind, rating) {
  if (sending) return;
  const cur = foodOf(todayOf(data.me))[kind];
  sending = true; tap(); editing = null;
  if (cur && cur.rating === rating) await call("delete_meal", { id: cur.id }, "Оценка снята");
  else await call("meal", { kind, rating }, `${KINDS[kind].e} ${KINDS[kind].t}: ${RATES[rating].e} ${RATES[rating].t}`);
  sending = false;
}

function openSleep() {
  sheet = "sleep";
  openSheet(`
    <h3>Сон вручную</h3>
    <div class="times">
      <label>Лёг(ла)<input type="time" id="z-bed" value="23:30"></label>
      <label>Встал(а)<input type="time" id="z-wake" value="07:30"></label>
    </div>
    <button class="btn" id="z-save" onclick="saveSleep()">Сохранить</button>`);
}
async function saveSleep() {
  if (sending) return; sending = true; $("#z-save").disabled = true;
  const ok = await call("sleep", { bed: $("#z-bed").value, wake: $("#z-wake").value }, "😴 Сон записан");
  sending = false;
  if (ok) closeSheet(); else if ($("#z-save")) $("#z-save").disabled = false;
}

// ---------- actions ----------
function act(a) { tap(); call(a, {}, a === "bed" ? "🌙 Спокойной ночи" : "☀️ Доброе утро! Оцени сон"); }
function rate(id, n) { tap(); call("quality", { id, n }, "⭐".repeat(n)); }
function setMode(m) { statMode = m; select(); render(); }
function nudge(type) { tap(); call("nudge", { type }, "Отправлено 💌"); }
function delMeal(id) {
  tg.showConfirm("Удалить эту запись?", (ok) => ok && call("delete_meal", { id }, "Удалено"));
}
function undo() {
  tg.showConfirm("Удалить последнюю запись (еду или сон)?", (ok) => ok && call("undo", {}, "↩️ Отменено"));
}
async function saveSettings() {
  $("#s-save").disabled = true;
  await call("settings", {
    name: $("#s-name").value.trim(), tz: $("#s-tz").value.trim(), reminders: $("#s-rem").checked,
    times: { sleep: $("#s-sleep").value, lunch: $("#s-lunch").value, dinner: $("#s-dinner").value, bed: $("#s-bed").value },
  }, "Сохранено ✅");
  if ($("#s-save")) $("#s-save").disabled = false;
}

// ---------- start ----------
document.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => {
  if (tab === b.dataset.tab) return;
  tab = b.dataset.tab; select(); render(); window.scrollTo(0, 0);
}));
document.addEventListener("visibilitychange", () => { if (!document.hidden && data && !sheet) call("dashboard"); });

if (!tg.initData) fail("Открой это приложение из Telegram, через кнопку «Приложение» в боте.");
else call("dashboard");
