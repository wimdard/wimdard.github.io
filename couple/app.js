const API = "https://uzgciarcoxmyhgrvhkkd.supabase.co/functions/v1/smart-api";
const tg = window.Telegram.WebApp;
tg.ready(); tg.expand();
try { tg.setHeaderColor("#050508"); tg.setBackgroundColor("#050508"); tg.setBottomBarColor?.("#050508"); } catch (e) {}
try { tg.disableVerticalSwipes(); } catch (e) {}
// настройки — в системном меню ⋯ Telegram, «назад» — системной стрелкой
try { tg.SettingsButton.show(); tg.SettingsButton.onClick(() => goTab("settings")); } catch (e) {}
try { tg.BackButton.onClick(() => (document.body.classList.contains("sheet-open") ? closeSheet() : goTab("today"))); } catch (e) {}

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
    if (sheet === "day" && editDay) { if (action === "delete_sleep") dq = 0; renderDay(); }
    if (sheet === "food") renderFood();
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
  if (tab === "pair" && data.me.solo) tab = "today";
  const now = new Date();
  $("#date").textContent = `${WD[now.getDay()]}, ${now.getDate()} ${MON[now.getMonth()]}`;
  $("#title").textContent = {
    today: `${greeting()}, ${data.me.name}`,
    week: "Статистика",
    pair: data.partner ? data.partner.name : "Пара",
    settings: "Настройки",
  }[tab];
  // в соло-режиме вкладка «Пара» скрыта
  $("#tabbtn-pair").classList.toggle("hidden", !!data.me.solo);
  $(".hdr").classList.toggle("hidden", tab === "today");
  $("#dock").classList.toggle("hidden", tab !== "today");
  $("#tabs").classList.toggle("hidden", tab === "today");
  $("#dock-pair").classList.toggle("hidden", !partnerOk());
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  $("#view").innerHTML = { today: viewToday, week: viewWeek, pair: viewPair, settings: viewSettings }[tab]();
  if (tab === "today") { bindCarousel(); if (typeof queueTilt === "function") queueTilt(); }
  // «Назад» Telegram на внутренних вкладках
  try { tab === "today" ? tg.BackButton.hide() : tg.BackButton.show(); } catch (e) {}
}

function personCard(p, color) {
  const d = todayOf(p);
  return `<div class="person" style="--c:${color}">
    <div class="name">${esc(p.name)} ${p.open ? '<span class="badge">🌙 спит</span>' : ""}</div>
    <div class="stat"><span>LI</span><b style="color:${liColor(d.li)}">${d.li ?? "—"}</b></div>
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

// ---------- пара / соло ----------
const partnerOk = () => !!(data.partner && !data.partner.solo && !data.me.solo);
const people = () => (partnerOk() ? [data.me, data.partner] : [data.me]);

// ---------- цели и серии ----------
const G = () => data.me.goals || { sleep: 450, food: 3, report: true };
const goodN = (f) => MEALS.filter((k) => ["great", "good"].includes(f?.[k]?.rating)).length;
const sleepOk = (g) => (d) => d.sleep_min >= g.sleep;
const foodOk = (g) => (d) => goodN(foodOf(d)) >= g.food;
function streak(days, ok) {
  let i = days.length - 1;
  if (i >= 0 && !ok(days[i])) i--; // сегодня ещё может быть не заполнено
  let n = 0;
  while (i >= 0 && ok(days[i])) { n++; i--; }
  return n;
}
function bestStreak(days, ok) { let b = 0, c = 0; for (const d of days) { c = ok(d) ? c + 1 : 0; b = Math.max(b, c); } return b; }
const dni = (n) => (n % 10 === 1 && n % 100 !== 11 ? "день" : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? "дня" : "дней");
const fmtClock = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
const WDN = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];

function streakChips(p) {
  const g = p.goals || G();
  const s = streak(p.days, sleepOk(g)), f = streak(p.days, foodOk(g));
  const chips = [];
  if (s >= 2) chips.push(`🔥 ${s} ${dni(s)} сон по цели`);
  if (f >= 2) chips.push(`🔥 ${f} ${dni(f)} хорошая еда`);
  return chips.length ? `<div class="chips-row fade">${chips.map((c) => `<span class="schip">${c}</span>`).join("")}</div>` : "";
}

// ---------- живое небо на карточке сна ----------
// спишь → ночь; до 2 часов после пробуждения → рассвет; дальше по часам: день, закат, ночь
function skyPhase(me, day) {
  if (me.open) return "night";
  const now = new Date(), min = now.getHours() * 60 + now.getMinutes();
  const woke = [...(me.nights || [])].reverse().find((n) => n.day === day && !n.nap);
  if (woke && min - woke.wake >= 0 && min - woke.wake <= 120) return "dawn";
  const h = now.getHours();
  if (h >= 22 || h < 5) return "night";
  if (h < 9) return "dawn";
  if (h < 18) return "sky";
  return "dusk";
}
function skyHtml(phase) {
  let seed = 7;
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const stars = (n) => Array.from({ length: n }, () => {
    const s = (1 + rnd() * 2).toFixed(1);
    return `<i class="star" style="left:${(rnd() * 100).toFixed(1)}%;top:${(rnd() * 75).toFixed(1)}%;width:${s}px;height:${s}px;animation-delay:${(rnd() * 4).toFixed(2)}s;animation-duration:${(2 + rnd() * 3).toFixed(1)}s"></i>`;
  }).join("");
  const parts = {
    night: `${stars(30)}<i class="moon"></i><i class="shoot"></i>`,
    dusk: `${stars(10)}<i class="sun low"></i>`,
    dawn: `<i class="sun rise"></i><i class="cloud c1"></i>`,
    sky: `<i class="sun"></i><i class="cloud c1"></i><i class="cloud c2"></i>`,
  };
  return `<div class="skybg">${parts[phase]}</div>`;
}

// ---------- точечные цифры (dot-matrix 5×7) ----------
const GLYPH = {
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  ".": ["0", "0", "0", "0", "0", "0", "1"],
  ",": ["0", "0", "0", "0", "0", "0", "1"],
  ":": ["0", "0", "1", "0", "0", "1", "0"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "-": ["000", "000", "000", "111", "000", "000", "000"],
  "—": ["000", "000", "000", "111", "000", "000", "000"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  h: ["1000", "1000", "1000", "1110", "1001", "1001", "1001"],
  L: ["1000", "1000", "1000", "1000", "1000", "1000", "1111"],
};
// число как SVG из точек; для экранных читалок — обычный текст в aria-label
function matrix(str, h = 40, color = "#F5F7FA") {
  const chars = String(str).split("");
  let x = 0, dots = "";
  for (const ch of chars) {
    const g = GLYPH[ch];
    if (!g) { x += 3; continue; }
    const w = g[0].length;
    for (let r = 0; r < 7; r++) for (let c = 0; c < w; c++) {
      const on = g[r][c] === "1";
      dots += `<circle cx="${x + c + 0.5}" cy="${r + 0.5}" r="${on ? 0.4 : 0.22}" fill="${color}" opacity="${on ? 1 : 0.07}"/>`;
    }
    x += w + 1;
  }
  const W = Math.max(1, x - 1);
  return `<span class="mx" role="img" aria-label="${esc(str)}"><svg viewBox="0 0 ${W} 7" height="${h}" width="${(h * W) / 7}" aria-hidden="true">${dots}</svg></span>`;
}
const liColor = (v) => (v == null ? "#8C92A4" : v >= 70 ? "#7CF2B0" : v >= 45 ? "#FFC46B" : "#FF7A59");
const fmtH = (min) => (min ? (Math.round(min / 6) / 10).toString() : "—");
const fmtL = (ml) => (ml ? (Math.round(ml / 50) / 20).toString() : "0");

// ---------- визуализации ----------
// восстановление: сетка точек, заполненная «контуром» от центра снизу
function vizContour(pct) {
  const C = 22, R = 7, p = (pct ?? 0) / 100;
  let s = "";
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    const dx = (c - (C - 1) / 2) / (C / 2), dy = (R - 1 - r) / R;
    const on = Math.sqrt(dx * dx * 0.55 + dy * dy) < p * 1.05;
    s += `<circle cx="${c * 10 + 5}" cy="${r * 10 + 5}" r="${on ? 2.6 : 1.4}" fill="#fff" opacity="${on ? 0.9 - dy * 0.4 : 0.12}"/>`;
  }
  return `<svg class="viz" viewBox="0 0 ${C * 10} ${R * 10}">${s}</svg>`;
}
// составляющие: 4 столбика по 6 уровней
function vizBars(parts) {
  return `<div class="mbars">${parts.map(([label, v, col]) => {
    const lvl = v == null ? 0 : Math.max(1, Math.round((v / 100) * 6));
    return `<div class="mbar"><div class="mcol">${[6, 5, 4, 3, 2, 1].map((k) => `<i style="${k <= lvl ? `background:${col};box-shadow:0 0 8px ${col}88` : ""}"></i>`).join("")}</div>
      <b>${v == null ? "—" : v}</b><span>${label}</span></div>`;
  }).join("")}</div>`;
}

// ---------- сегодня: каркас «телеметрии» ----------
// волны сна: 3 дуги — эта неделя (ярко), прошлая неделя (тускло), цель (пунктир); узлы только на текущей
function vizWave(days, goal) {
  const W = 300, H = 78, cur = days.slice(-7).map((d) => d.sleep_min / 60 || null), prev = days.slice(-14, -7).map((d) => d.sleep_min / 60 || null);
  const max = Math.max(goal / 60 + 1.5, ...cur.filter(Boolean), ...prev.filter(Boolean), 1);
  const X = (i) => 8 + (i * (W - 16)) / 6, Y = (h) => H - 10 - (h / max) * (H - 22);
  const curve = (arr) => {
    const pts = arr.map((h, i) => [X(i), Y(h ?? 0), h != null]).filter((p) => p[2]);
    if (pts.length < 2) return "";
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) { const cx = (pts[i - 1][0] + pts[i][0]) / 2; d += ` C${cx} ${pts[i - 1][1]} ${cx} ${pts[i][1]} ${pts[i][0]} ${pts[i][1]}`; }
    return d;
  };
  const gy = Y(goal / 60);
  return `<svg class="viz" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 ${gy} Q${W / 2} ${gy - 6} ${W} ${gy}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-dasharray="2 5"/>
    <path d="${curve(prev)}" fill="none" stroke="#E7A6FF" stroke-opacity=".3" stroke-width="1.4"/>
    <path d="${curve(cur)}" fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.8"/>
    ${cur.map((h, i) => `<circle cx="${X(i)}" cy="${Y(h ?? 0)}" r="${i === 6 ? 4.2 : 2.6}" fill="${h ? "#fff" : "#ffffff22"}"/>`).join("")}
  </svg>`;
}
// еда: дуговой трек с одной точкой-маркером; недобор/перегруз = смещение маркера, без красного
function vizArc(pct) {
  const known = pct != null, p = known ? Math.max(0, Math.min(1, pct / 100)) : 0, r = 40, cx = 50, cy = 50;
  const pt = (t) => [cx - r * Math.cos(Math.PI * t), cy - r * Math.sin(Math.PI * t)];
  const [ex, ey] = pt(p);
  return `<svg class="viz arc" viewBox="0 0 100 56" aria-hidden="true">
    <path d="M10 50 A40 40 0 0 1 90 50" fill="none" stroke="#fff" stroke-opacity=".12" stroke-width="6" stroke-linecap="round" ${known ? "" : 'stroke-dasharray="1 6"'}/>
    ${known ? `<circle cx="${ex.toFixed(2)}" cy="${ey.toFixed(2)}" r="6" fill="#FF8A3D" stroke="#fff" stroke-width="2"/>` : ""}
  </svg>`;
}
// вода: концентрические кольца-рябь + точки, сколько колец «залито»
function vizRipple(pct) {
  const p = pct == null ? 0 : Math.max(0, Math.min(1, pct / 100)), rings = 5;
  let s = "";
  for (let i = 1; i <= rings; i++) {
    const on = i / rings <= p + 1e-9;
    s += `<circle cx="50" cy="50" r="${i * 9}" fill="none" stroke="${on ? "#5B6CFF" : "#fff"}" stroke-opacity="${on ? 0.9 : 0.1}" stroke-width="${on ? 1.6 : 1}"/>`;
    for (let k = 0; k < i * 3; k++) {
      const a = (k / (i * 3)) * Math.PI * 2 + i;
      if (on) s += `<circle cx="${(50 + Math.cos(a) * i * 9).toFixed(1)}" cy="${(50 + Math.sin(a) * i * 9).toFixed(1)}" r="1.1" fill="#C7CEFF"/>`;
    }
  }
  return `<svg class="viz rip" viewBox="0 0 100 100" aria-hidden="true"><g class="ripg">${s}</g><circle cx="50" cy="50" r="3" fill="#fff"/></svg>`;
}
// энергия: 7 матричных столбиков по 6 уровней (восстановление за неделю) + точки-индикаторы
function vizEnergy(days) {
  return `<div class="ebars" aria-hidden="true">${days.slice(-7).map((d, i, a) => {
    const lvl = d.E == null ? 0 : Math.max(1, Math.round((d.E / 100) * 6));
    return `<div class="ecol ${i === a.length - 1 ? "now" : ""}">${[6, 5, 4, 3, 2, 1].map((k) => `<i class="${k <= lvl ? "on" : ""}"></i>`).join("")}</div>`;
  }).join("")}</div>`;
}

function confDots(d) {
  const have = [d.sleep_min > 0, d.quality != null, MEALS.some((k) => foodOf(d)[k]), d.water_ml > 0, d.E != null];
  const names = ["сон", "оценка сна", "еда", "вода", "восстановление"];
  return `<div class="cdots" aria-label="Заполнено: ${names.filter((_, i) => have[i]).join(", ") || "ничего"}">
    ${have.map((h) => `<i class="${h ? "on" : ""}"></i>`).join("")}</div>`;
}
// локальный акцент на карточке: нет данных → серая; балл < 45 → тёплая рамка только у неё
const cardState = (v) => (v == null ? "nodata" : v < 45 ? "low" : "");

// ---------- сегодня (макет v3.1: карточки управляют верхним индексом) ----------
const DOTDASH = 'fill="none" stroke="#fff" stroke-linecap="round" stroke-dasharray="0.1 6" stroke-width="2"';
const clamp = (v, a = 0, b = 100) => Math.max(a, Math.min(b, v));
const DASH = (h) => matrix("--", h, "#FFFFFF").replace('<span class="mx"', '<span class="mx off"');
const num = (v, h, col) => (v == null || Number.isNaN(v) ? DASH(h) : matrix(v, h, col));
const sgn = (v) => (v > 0 ? "+" + v : String(v));

// сон: пунктирные кривые — эта неделя, прошлая, цель; узлы по дням
function vizDots(days, goal) {
  const W = 320, H = 96, cur = days.slice(-7).map((d) => d.sleep_min / 60 || null), prev = days.slice(-14, -7).map((d) => d.sleep_min / 60 || null);
  const max = Math.max(goal / 60 + 1.5, ...cur.filter(Boolean), ...prev.filter(Boolean), 1);
  const X = (i) => 14 + (i * (W - 28)) / 6, Y = (h) => H - 8 - (h / max) * (H - 24);
  const curve = (arr) => {
    const pts = arr.map((h, i) => [X(i), Y(h ?? 0), h != null]).filter((p) => p[2]);
    if (pts.length < 2) return "";
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) { const cx = (pts[i - 1][0] + pts[i][0]) / 2; d += ` C${cx} ${pts[i - 1][1]} ${cx} ${pts[i][1]} ${pts[i][0]} ${pts[i][1]}`; }
    return d;
  };
  const gy = Y(goal / 60);
  return `<svg class="hviz" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
    <path d="M-10 ${gy + 8} Q${W / 2} ${gy - 14} ${W + 10} ${gy + 4}" ${DOTDASH} stroke-opacity=".22"/>
    <path d="${curve(prev)}" ${DOTDASH} stroke-opacity=".3"/>
    <path d="${curve(cur)}" ${DOTDASH} stroke-opacity=".75"/>
    ${cur.map((h, i) => (h ? `<circle cx="${X(i)}" cy="${Y(h)}" r="${i === cur.length - 1 ? 4.5 : 3}" fill="#fff"/>` : "")).join("")}
  </svg>`;
}
// 7 точечных столбиков (0..1), опц. линия цели; последний — ярче
function vizCols(vals, goal) {
  const W = 320, H = 92, R = 8, cw = W / 7;
  let s = "";
  vals.forEach((v, i) => {
    const lvl = v == null ? 0 : Math.round(clamp(v, 0, 1) * R), last = i === vals.length - 1;
    for (let r = 0; r < R; r++) {
      const on = r < lvl, cy = H - 8 - r * 10;
      s += `<circle cx="${(i + 0.5) * cw}" cy="${cy}" r="${on ? (last ? 3.4 : 2.8) : 1.4}" fill="#fff" fill-opacity="${on ? (last ? 1 : 0.7) : 0.16}"/>`;
    }
  });
  if (goal != null) { const gy = H - 8 - goal * R * 10 + 5; s += `<line x1="0" x2="${W}" y1="${gy}" y2="${gy}" stroke="#FFC46B" stroke-opacity=".7" stroke-dasharray="2 5"/>`; }
  return `<svg class="hviz cols" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>`;
}
// баланс Life Index: 4 столбика S/N/W/E
function vizBalance(d) {
  const parts = [["Сон", d.S], ["Еда", d.N], ["Вода", d.W], ["Восст.", d.E]];
  return `<div class="bal">${parts.map(([n, v]) => {
    const lvl = v == null ? 0 : Math.max(1, Math.round((v / 100) * 7));
    return `<div class="bcolx"><div class="bdots">${[7, 6, 5, 4, 3, 2, 1].map((k) => `<i class="${k <= lvl ? "on" : ""}"></i>`).join("")}</div><b>${v ?? "—"}</b><span>${n}</span></div>`;
  }).join("")}</div>`;
}
// режим: шкала 20:00 → 12:00, полоса сна от среднего отбоя до подъёма
function vizRegime(rs) {
  const W = 320, H = 70, from = 20 * 60, span = 16 * 60;
  const X = (m) => 14 + (clamp(((m - from + 1440) % 1440) / span, 0, 1) * (W - 28));
  let s = `<line x1="14" x2="${W - 14}" y1="40" y2="40" ${DOTDASH} stroke-opacity=".35"/>`;
  [20, 0, 4, 8, 12].forEach((h) => { const x = X(h * 60); s += `<text x="${x}" y="62" fill="#fff" fill-opacity=".5" font-size="10" text-anchor="middle" font-family="Inter">${String(h).padStart(2, "0")}</text>`; });
  if (rs) {
    const b = X(rs.bed % 1440), w = X(rs.wake);
    s += `<rect x="${b}" y="35" width="${Math.max(4, w - b)}" height="10" rx="5" fill="#fff" fill-opacity=".25"/>`;
    s += `<circle cx="${b}" cy="40" r="6" fill="#fff"/><circle cx="${w}" cy="40" r="6" fill="#FFC46B"/>`;
    // разброс как размытые хвосты
    const sp = (rs.spread / span) * (W - 28);
    s += `<rect x="${b - sp}" y="38" width="${sp * 2}" height="4" rx="2" fill="#fff" fill-opacity=".35"/>`;
  }
  return `<svg class="hviz" viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>`;
}
// серия: 14 дней точками, жёлтый маркер — сегодня
function vizTrack(days) {
  const last = days.slice(-14);
  return `<svg class="track" viewBox="0 0 140 14" aria-hidden="true">${last.map((d, i) => {
    const x = 5 + i * 10;
    return i === last.length - 1 ? `<circle cx="${x}" cy="7" r="5" fill="#FFC46B"/>` : `<circle cx="${x}" cy="7" r="${d.li >= 70 ? 2 : 1.2}" fill="#fff" fill-opacity="${d.li >= 70 ? 0.8 : 0.25}"/>`;
  }).join("")}</svg>`;
}
function vizFood(pct) {
  const known = pct != null, p = known ? clamp(pct / 100, 0, 1) : 0, a = Math.PI * (1 - p);
  const d = 'fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="0.1 7"';
  return `<svg class="fviz" viewBox="0 0 100 56" aria-hidden="true">
    <path d="M6 52 A44 44 0 0 1 94 52" ${d} stroke-opacity=".3"/><path d="M16 52 A34 34 0 0 1 84 52" ${d} stroke-opacity=".55"/>
    ${known ? `<circle cx="${(50 + 39 * Math.cos(a)).toFixed(1)}" cy="${(52 - 39 * Math.sin(a)).toFixed(1)}" r="6" fill="#fff"/>` : ""}</svg>`;
}
// мини-спарклайн для плитки «Тренд»
function vizSpark(vals) {
  const W = 120, H = 34, pts = vals.map((v, i) => [6 + (i * (W - 12)) / Math.max(1, vals.length - 1), v]).filter((p) => p[1] != null);
  if (pts.length < 2) return "";
  const Y = (v) => H - 4 - (v / 100) * (H - 8);
  return `<svg class="spark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><path d="${pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${Y(p[1]).toFixed(1)}`).join(" ")}" ${DOTDASH} stroke-opacity=".8"/>
    <circle cx="${pts[pts.length - 1][0]}" cy="${Y(pts[pts.length - 1][1])}" r="4" fill="#fff"/></svg>`;
}
const ICON = {
  heart: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z"/></svg>`,
  moon: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  sun: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`,
};

// все метрики дня в одном месте: верхний индекс берёт отсюда
let HEADS = {}, headKey = "li", cardKeys = [];
function metrics(me, d, g) {
  const last7 = me.days.slice(-7), prev7 = me.days.slice(-14, -7);
  const mean = (arr, f) => { const v = arr.map(f).filter((x) => x != null && !Number.isNaN(x)); return v.length ? avg(v) : null; };
  const slept = last7.filter((x) => x.sleep_min > 0);
  const debtMin = slept.reduce((a, x) => a + Math.max(0, g.sleep - x.sleep_min), 0);
  const fill = slept.length ? Math.round((slept.reduce((a, x) => a + Math.min(x.sleep_min, g.sleep), 0) / (g.sleep * slept.length)) * 100) : null;
  const rs = regimeStats(me);
  const reg = rs ? Math.round(clamp(100 - rs.spread * 1.2)) : null;
  const yest = me.days[me.days.length - 2];
  const eD = d.E != null && yest?.E != null ? d.E - yest.E : null;
  const li7 = mean(last7, (x) => x.li), liP = mean(prev7, (x) => x.li);
  const q7 = mean(last7, (x) => x.quality);
  const best = bestStreak(me.days, (x) => x.li >= 70);
  return { last7, debtMin, fill, rs, reg, eD, li7: li7 == null ? null : Math.round(li7), liD: li7 != null && liP != null ? Math.round(li7 - liP) : null, q7, best };
}

function viewToday() {
  const me = data.me, d = todayOf(me), g = G(), p = data.partner, m = metrics(me, d, g);
  const empty = d.li == null, conf = Math.round((d.conf ?? 0) * 100);
  document.body.classList.toggle("empty-day", empty);
  const wGoal = g.water || 2000;

  // что показывает верх для каждой карточки/плитки
  HEADS = {
    li:     { t: "Life Index", v: d.li, s: empty ? "нет данных за сегодня" : `Conf ${conf}%`, dots: true },
    sleep:  { t: "Sleep Score", v: d.S, s: d.sleep_min ? `${hm(d.sleep_min)} из ${hm(g.sleep)}` : "сон не записан" },
    rec:    { t: "Readiness", v: d.E, s: "восстановление по сну за 3 дня" },
    regime: { t: "Regularity", v: m.reg, s: m.rs ? `разброс ±${m.rs.spread} мин` : "нужно ≥ 2 ночей" },
    debt:   { t: "Sleep Fill", v: m.fill, s: m.fill == null ? "нет ночей за неделю" : `${m.debtMin ? "недосып " + hm(m.debtMin) : "без недосыпа"} за 7 дней` },
    water:  { t: "Hydration", v: d.W, s: `${d.water_ml || 0} из ${wGoal} мл` },
    streak: { t: "Лучшая серия", v: m.best, s: "дней подряд с LI ≥ 70", plain: true },
    trend:  { t: "LI за 7 дней", v: m.li7, s: m.liD == null ? "мало данных" : `${sgn(m.liD)} к прошлой неделе` },
    quality:{ t: "Sleep Quality", v: m.q7 == null ? null : Math.round(m.q7 * 20), s: m.q7 == null ? "оценок пока нет" : `средняя ${m.q7.toFixed(1)} из 5` },
    food:   { t: "Nutrition", v: d.N, s: `хороших приёмов: ${goodN(foodOf(d))} из ${g.food}` },
  };
  headKey = "li";

  const head = `<header class="tele fade">
    <div class="ttl" id="hd-t">Life Index</div>
    <div class="tscore" id="hd-v"></div>
    <div class="tsub" id="hd-s"></div>
    ${partnerOk() ? `<button class="pchip" onclick="goTab('pair')">${ICON.heart}${esc(p.name)} · LI ${todayOf(p).li ?? "—"}${p.open ? " · спит" : ""}</button>` : ""}
  </header>`;

  // карусель: каждая карточка = своя метрика наверху
  const naps = napsFor(me, d.day), napSum = naps.reduce((a, n) => a + n.dur, 0);
  const sleepBtn = me.open
    ? `<button class="hico" onclick="act('wake')" aria-label="Проснулся">${ICON.sun}</button>`
    : `<button class="hico" onclick="act('bed')" aria-label="Иду спать">${ICON.moon}</button>`;
  const rate = !me.open && d.sleep_min && me.last && !me.last.quality ? `<div class="hrate">${stars(me.last.id, 0)}</div>` : "";
  const card = (key, cls, name, top, val, unit, viz, nodata) =>
    `<div class="hcard ${cls} ${nodata ? "nodata" : ""}" data-key="${key}" data-name="${name}">
      <div class="htop"><span>${name}</span>${top || ""}</div>
      <div class="hval">${val}</div><div class="hunit">${unit}</div>${viz}</div>`;
  const cards = [
    ["li", card("li", "h-li", "Баланс", "", "", "", vizBalance(d), empty)],
    ["sleep", card("sleep", "h-sleep", "Сон", sleepBtn, d.sleep_min ? matrix(fmtH(d.sleep_min), 58) : DASH(58),
      me.open ? `спишь с ${clock(me.open.bed_at)}` : napSum ? `ночью ${hm(d.sleep_min - napSum)} · днём ${hm(napSum)}` : "часов сна", rate + vizDots(me.days, g.sleep), !d.sleep_min)],
    ["rec", card("rec", "h-rec", "Восстановление", "", m.eD == null ? DASH(58) : matrix(sgn(m.eD), 58),
      m.eD == null ? "изменение за сутки" : "к вчера · готовность за неделю", vizCols(m.last7.map((x) => (x.E == null ? null : x.E / 100))), d.E == null)],
    ["regime", card("regime", "h-reg", "Режим", "", m.rs ? matrix(fmtClock(m.rs.bed), 50) : DASH(50),
      m.rs ? `средний отбой · подъём ${fmtClock(m.rs.wake)}` : "запиши пару ночей", vizRegime(m.rs), !m.rs)],
    ["debt", card("debt", "h-debt", "Долг сна", "", m.fill == null ? DASH(58) : matrix(m.debtMin ? "-" + fmtH(m.debtMin) : "0", 58),
      m.fill == null ? "часов за 7 дней" : "часов за 7 дней · линия = цель", vizCols(m.last7.map((x) => (x.sleep_min ? x.sleep_min / (g.sleep * 1.25) : null)), 0.8), m.fill == null)],
  ];
  cardKeys = cards.map((c) => c[0]);
  const pager = `<div class="pager"><span id="pg-name">Баланс</span>${cards.map((_, i) => `<i class="${i ? "" : "on"}"></i>`).join("")}</div>`;

  // плитки: тап → их метрика поднимается наверх
  const st = me.li_streak ?? 0;
  const tile = (key, cls, inner, extra = "") => `<div class="tile ${cls}" data-key="${key}" onclick="pickTile('${key}')" ${extra}>${inner}</div>`;
  const streak = tile("streak", "t-streak", `<div class="tl">Серия</div><div class="tgrow"></div>
    <div class="tv">${matrix(st, 40)}<span>${dni(st)}</span></div><div class="ts">LI ≥ 70 подряд</div>${vizTrack(me.days)}`);
  const focusOn = !me.reminders;
  const focus = `<div data-grad="focus" class="tile t-focus ${focusOn ? "" : "dim"}"><div class="tl">Фокус</div>
    <label class="fsw"><input type="checkbox" ${focusOn ? "checked" : ""} onchange="setFocus(this.checked)"><i></i></label></div>`;
  const water = tile("water", `t-water ${d.water_ml ? "" : "dim"}`, `<div class="tl">Вода ${d.water_ml ? `<button class="tlink" onclick="event.stopPropagation();undoWater()" aria-label="Отменить последнюю">${ICON.undo}</button>` : ""}</div>
    <div class="tgrow"></div><div class="tv">${d.water_ml ? matrix(fmtL(d.water_ml), 30) : DASH(30)}<sup>L</sup></div><div class="ts">цель ${fmtL(wGoal)} L</div>
    <svg class="rings" viewBox="0 0 70 70" aria-hidden="true">${[20, 34, 48].map((r, i) => `<circle cx="70" cy="70" r="${r}" fill="none" stroke="#fff" stroke-opacity="${0.7 - i * 0.22}"/>`).join("")}</svg>`);
  const qDots = [1, 2, 3, 4, 5].map((k) => `<i class="${m.q7 != null && k <= Math.round(m.q7) ? "on" : ""}"></i>`).join("");
  const quality = tile("quality", `t-qual ${m.q7 == null ? "dim" : ""}`, `<div class="tl">Качество сна</div><div class="tgrow"></div>
    <div class="tv">${m.q7 == null ? DASH(30) : matrix(m.q7.toFixed(1), 30)}<span>/ 5</span></div><div class="qdots">${qDots}</div>`);
  const trend = tile("trend", `t-trend ${m.li7 == null ? "dim" : ""}`, `<div class="tl">Тренд</div><div class="tgrow"></div>
    <div class="tv">${m.liD == null ? DASH(30) : matrix(sgn(m.liD), 30)}<span>LI</span></div>${vizSpark(m.last7.map((x) => x.li))}`);
  const f = foodOf(d);
  const food = `<button class="tile t-food ${d.N == null ? "dim" : ""}" data-key="food" onclick="pickTile('food');openFood()">
    <div class="fl"><div class="tl">Еда</div><div class="tv">${num(d.N, 30)}<sup>%</sup></div>
      <div class="ts">${MEALS.map((k) => `${f[k] ? RATES[f[k].rating].e : "—"} ${KINDS[k].t.toLowerCase()}`).join(" · ")}</div></div>
    ${vizFood(d.N)}</button>`;

  return head + `
  <div class="carousel fade" id="car">${cards.map((c) => c[1]).join("")}</div>${pager}
  <div class="bento3 fade">${streak}<div class="bcol">${focus}${water}</div></div>
  <div class="bento3 fade">${quality}${trend}</div>
  ${food}`;
}

// верхний индекс: число + подпись меняются с лёгкой анимацией
function setHead(key) {
  const h = HEADS[key]; if (!h) return;
  headKey = key;
  const box = $(".tele"); if (!box) return;
  const d = todayOf(data.me);
  $("#hd-t").textContent = h.t;
  $("#hd-v").innerHTML = num(h.v, 64, h.plain ? "#FFFFFF" : liColor(h.v));
  $("#hd-s").innerHTML = (h.dots ? `Life Index Score ${confDots(d)}` : "") + `<span class="${h.dots ? "conf" : ""}">${esc(h.s)}</span>`;
  box.classList.remove("swap"); void box.offsetWidth; box.classList.add("swap");
  document.querySelectorAll(".tile[data-key]").forEach((t) => t.classList.toggle("sel", t.dataset.key === key));
}
function pickTile(key) { select(); setHead(headKey === key ? currentCard() : key); }
function currentCard() {
  const c = $("#car"); if (!c || c.children.length < 2) return "li";
  const step = c.children[1].offsetLeft - c.children[0].offsetLeft || 1;
  return cardKeys[clamp(Math.round(c.scrollLeft / step), 0, cardKeys.length - 1)];
}
let carIdx = 0; // после обновления данных остаёмся на той же карточке
function bindCarousel() {
  const c = $("#car"); if (!c) return;
  const mark = (i) => {
    document.querySelectorAll(".pager i").forEach((d, k) => d.classList.toggle("on", k === i));
    $("#pg-name").textContent = c.children[i]?.dataset.name || "";
  };
  carIdx = clamp(carIdx, 0, cardKeys.length - 1);
  if (carIdx && c.children[1]) c.scrollLeft = (c.children[1].offsetLeft - c.children[0].offsetLeft) * carIdx;
  let last = cardKeys[carIdx];
  mark(carIdx); setHead(last);
  c.onscroll = () => {
    const key = currentCard(); if (key === last) return;
    last = key; select();
    carIdx = cardKeys.indexOf(key);
    mark(carIdx); setHead(key);
  };
}

// фокус = тихий режим: бот не присылает напоминаний и пингов
function setFocus(on) { tap(); call("settings", { reminders: !on }, on ? "🎧 Фокус: бот молчит" : "🔔 Напоминания снова включены"); }
function goTab(t) { tab = t; select(); render(); window.scrollTo(0, 0); }

// ---------- шторка еды и вода ----------
function openFood() {
  sheet = "food"; renderFood(true);
}
function renderFood(first) {
  const html = `<h3>Еда сегодня</h3>${mealRate(foodOf(todayOf(data.me)))}`;
  if (first) openSheet(html); else $("#sheet").innerHTML = `<div class="grab"></div>${html}`;
}
async function addWater(ml) {
  if (sending) return; sending = true; tap();
  const pre = todayOf(data.me).li;
  const ok = await call("water", { ml });
  sending = false;
  if (ok) {
    const post = todayOf(data.me).li, dl = pre != null && post != null ? post - pre : null;
    success(); toast(`💧 +${ml} мл · LI ${post ?? "—"}${dl ? ` (${dl > 0 ? "+" : ""}${dl})` : ""}`);
  }
}
function undoWater() { tap(); call("undo_water", {}, "↩️ Вода отменена"); }

// ---------- статистика ----------
function bars(get, fmt) {
  const S = people();
  const off = data.me.days.length - 14, days = data.me.days.slice(-14), n = days.length;
  const vals = S.map((s) => days.map((_, i) => (s.days[off + i] ? get(s.days[off + i]) : null)));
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
  const S = people();
  return S.length < 2 ? "" : `<div class="legend">${S.map((s, i) => `<span><i class="dot" style="background:${COL[i]}"></i>${esc(s.name)}</span>`).join("")}</div>`;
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

function seriesCard(p) {
  const g = p.goals || G(), ok = statMode === "sleep" ? sleepOk(g) : foodOk(g);
  const cur = streak(p.days, ok), best = bestStreak(p.days, ok);
  const met = p.days.slice(-30).filter(ok).length;
  const goalTxt = statMode === "sleep" ? `сон от ${hm(g.sleep)}` : `${g.food} из 3 приёмов хорошо`;
  return `<div class="tiles">
    <div class="tile"><b>🔥 ${cur}</b><span>серия сейчас</span></div>
    <div class="tile"><b>🏆 ${best}</b><span>рекорд</span></div>
    <div class="tile"><b>${met}/30</b><span>дней по цели</span></div>
  </div><div class="sub" style="font-size:12px;margin-top:8px">Цель: ${goalTxt} · меняется в настройках</div>`;
}

function heatmap() {
  const S = people(), days = data.me.days.slice(-14), n = days.length;
  const cells = (s) => MEALS.map((k) => `<div class="e">${KINDS[k].e}</div>` + s.days.slice(-14).map((d) => {
    const r = foodOf(d)[k]?.rating;
    return `<div class="c" style="${r ? `background:${RATES[r].c}` : ""}"></div>`;
  }).join("")).join("");
  const axis = `<div></div>` + days.map((d, i) =>
    `<div class="d">${i === n - 1 ? "сег" : (n - 1 - i) % 3 === 0 ? d.day.slice(8, 10) : ""}</div>`).join("");
  return S.map((s, i) => `${S.length > 1 ? `<div class="heat-name"><i class="dot" style="background:${COL[i]}"></i>${esc(s.name)}</div>` : ""}
    <div class="heat">${cells(s)}${axis}</div>`).join("") +
    `<div class="hlegend">${RATE_ORDER.map((r) => `<span><i class="sq" style="background:${RATES[r].c}"></i>${RATES[r].t}</span>`).join("")}</div>`;
}

function regimeStats(p) {
  const n = (p.nights || []).filter((x) => !x.nap).slice(-14);
  if (n.length < 2) return null;
  const beds = n.map((x) => (x.bed < 720 ? x.bed + 1440 : x.bed)); // после полуночи = поздний отбой
  const wakes = n.map((x) => x.wake);
  const sd = (a) => { const m = avg(a); return Math.sqrt(avg(a.map((v) => (v - m) ** 2))); };
  return { bed: avg(beds), wake: avg(wakes), spread: Math.round((sd(beds) + sd(wakes)) / 2), n };
}
function regime() {
  const S = people(), rs = S.map(regimeStats);
  if (!rs[0]) return `<div class="empty">Появится после 2 ночей с кнопкой 🌙 / ☀️</div>`;
  const X = (m) => { let v = m - 1200; if (v < 0) v += 1440; return (Math.max(0, Math.min(960, v)) / 960) * 100; }; // шкала 20:00 → 12:00
  let html = S.map((s, i) => {
    const r = rs[i];
    if (!r) return "";
    const rows = r.n.slice(-7).map((x) => {
      const a = X(x.bed), b = X(x.wake);
      return `<div class="tl"><span>${dow(x.day)}</span><div class="tr"><i style="left:${a}%;width:${Math.max(2, b - a)}%;background:${COL[i]}"></i></div></div>`;
    }).join("");
    return `${S.length > 1 ? `<div class="heat-name"><i class="dot" style="background:${COL[i]}"></i>${esc(s.name)}</div>` : ""}
      <div class="tiles">
        <div class="tile"><b>${fmtClock(r.bed)}</b><span>отбой</span></div>
        <div class="tile"><b>${fmtClock(r.wake)}</b><span>подъём</span></div>
        <div class="tile"><b>±${r.spread}м</b><span>${r.spread <= 30 ? "стабильно 👍" : r.spread <= 60 ? "небольшой разброс" : "сильно скачет"}</span></div>
      </div>
      <div class="tlwrap">${rows}<div class="tl"><span></span><div class="tr ax"><b style="left:0">20</b><b style="left:25%">00</b><b style="left:50%">04</b><b style="left:75%">08</b><b style="left:100%">12</b></div></div></div>`;
  }).join("");
  if (rs[0] && rs[1]) {
    const diff = Math.round(Math.abs(rs[0].bed - rs[1].bed));
    html += `<div class="sub" style="font-size:13px;margin-top:10px">💞 Ложитесь с разницей примерно ${diff < 60 ? diff + " мин" : hm(diff)}</div>`;
  }
  return html;
}

function weekdays(p) {
  const g = p.goals || G(), sleep = statMode === "sleep";
  const order = [1, 2, 3, 4, 5, 6, 0];
  const by = order.map((w) => p.days.filter((d) => new Date(d.day + "T12:00:00Z").getUTCDay() === w));
  const val = sleep
    ? by.map((ds) => { const s = ds.filter((d) => d.sleep_min > 0); return s.length ? avg(s.map((d) => d.sleep_min)) : null; })
    : by.map((ds) => { const r = ds.filter((d) => MEALS.some((k) => foodOf(d)[k])); return r.length ? avg(r.map((d) => goodN(foodOf(d)))) : null; });
  const present = val.filter((v) => v != null);
  if (present.length < 3) return `<div class="empty">Появится, когда наберётся неделя записей</div>`;
  const max = sleep ? Math.max(g.sleep, ...present) : 3;
  const bi = val.indexOf(Math.max(...present)), wi = val.indexOf(Math.min(...present));
  const label = (v) => (v == null ? "—" : sleep ? hShort(v) : v.toFixed(1).replace(".", ","));
  return `<div class="wd">${val.map((v, i) => `<div class="wdc">
      <div class="wdb"><i style="height:${v == null ? 0 : Math.max(6, (v / max) * 100)}%;background:${i === bi ? "#22c55e" : i === wi ? "#f97316" : "var(--me)"}"></i></div>
      <b>${label(v)}</b><span>${WDN[i]}</span></div>`).join("")}</div>
    <div class="sub" style="font-size:12px;margin-top:8px">${sleep ? "Больше всего спишь" : "Лучше всего ешь"} — ${WDN[bi]}, ${sleep ? "меньше всего" : "хуже всего"} — ${WDN[wi]}</div>`;
}

function month(p) {
  const g = p.goals || G(), days = p.days, last = days[days.length - 1];
  if (!last) return "";
  const todayDow = (new Date(last.day + "T12:00:00Z").getUTCDay() + 6) % 7; // Пн = 0
  const start = days.length - (28 + todayDow + 1);
  const color = (d) => {
    if (statMode === "sleep") {
      if (!d.sleep_min) return "";
      const m = d.sleep_min;
      return m >= g.sleep ? "#22c55e" : m >= g.sleep - 60 ? "#84cc16" : m >= g.sleep - 120 ? "#f59e0b" : "#f97316";
    }
    const f = foodOf(d);
    return MEALS.some((k) => f[k]) ? ["#f97316", "#f59e0b", "#84cc16", "#22c55e"][goodN(f)] : "";
  };
  let cells = "";
  for (let i = start; i < days.length; i++) {
    const d = days[i];
    if (!d) { cells += `<div class="mc none"></div>`; continue; }
    const c = color(d);
    cells += `<div class="mc ${i === days.length - 1 ? "today" : ""} ${p === data.me ? "tap" : ""}" style="${c ? `background:${c};color:#fff` : ""}" ${p === data.me ? `onclick="openDay('${d.day}')"` : ""}>${+d.day.slice(8, 10)}</div>`;
  }
  for (let i = todayDow + 1; i < 7; i++) cells += `<div class="mc none"></div>`;
  const leg = statMode === "sleep"
    ? [["#22c55e", "по цели"], ["#84cc16", "до −1ч"], ["#f59e0b", "до −2ч"], ["#f97316", "меньше"]]
    : [["#22c55e", "3 хороших"], ["#84cc16", "2"], ["#f59e0b", "1"], ["#f97316", "0"]];
  return `<div class="mhead">${WDN.map((x) => `<span>${x}</span>`).join("")}</div>
    <div class="month">${cells}</div>
    <div class="hlegend">${leg.map(([c, t]) => `<span><i class="sq" style="background:${c}"></i>${t}</span>`).join("")}</div>`;
}

function viewWeek() {
  const S = people(), sleep = statMode === "sleep";
  const get = (d) => (d.sleep_min ? d.sleep_min / 60 : null);
  const fmt = (v) => v.toFixed(1).replace(".", ",") + " ч";
  const cell = (d) => (sleep ? hm(d?.sleep_min) : fline(foodOf(d)));
  const rows = data.me.days.slice(-7).map((d, i) => {
    const idx = data.me.days.length - 7 + i;
    return `<div class="row tap" onclick="openDay('${d.day}')" style="grid-template-columns:repeat(${S.length + 1},1fr)"><span>${dow(d.day)} ${fmtDay(d.day)} <i class="pen">✎</i></span>${S.map((s, si) =>
      `<span style="color:${COL[si]}">${cell(s.days[idx])}</span>`).join("")}</div>`;
  }).reverse().join("");
  return `
  <div class="seg">
    <button class="${sleep ? "on" : ""}" onclick="setMode('sleep')">😴 Сон</button>
    <button class="${!sleep ? "on" : ""}" onclick="setMode('food')">🍽 Еда</button>
  </div>
  <div class="card fade"><div class="label">Последние 7 дней</div>${tilesFor(data.me)}</div>
  <div class="card fade"><div class="label">Серии и цель</div>${seriesCard(data.me)}</div>
  <div class="card fade"><div class="label">14 дней</div>${sleep ? bars(get, fmt) + legend() : heatmap()}</div>
  ${sleep ? `<div class="card fade"><div class="label">Режим сна · 2 недели</div>${regime()}</div>` : ""}
  <div class="card fade"><div class="label">Дни недели</div>${weekdays(data.me)}</div>
  <div class="card fade"><div class="label">Месяц <button class="link" onclick="openYear()">Весь год →</button></div>${month(data.me)}
    <div class="sub" style="font-size:12px;margin-top:8px">Нажми на день, чтобы изменить</div></div>
  <div class="card fade days">
    <div class="row" style="grid-template-columns:repeat(${S.length + 1},1fr)"><span>День</span>${S.map((s) => `<span>${S.length > 1 ? esc(s.name) : sleep ? "Сон" : "Еда"}</span>`).join("")}</div>
    ${rows}
  </div>`;
}

// ---------- пара ----------
function viewPair() {
  const p = data.partner;
  if (data.me.solo) return `<div class="card fade center" style="padding:32px 20px">
    <div style="font-size:44px">🔒</div>
    <div style="font-weight:600;margin:8px 0 4px">Включён соло-режим</div>
    <div class="muted">Вы не видите данные друг друга</div><div class="gap"></div>
    <button class="btn ghost" onclick="setSolo(false)">Выключить соло-режим</button></div>`;
  if (!p) return `<div class="card fade center" style="padding:32px 20px">
    <div style="font-size:44px">💌</div>
    <div style="font-weight:600;margin:8px 0 4px">Вторая половинка ещё не подключилась</div>
    <div class="muted">Отправь ей ссылку на бота и код приглашения</div></div>`;
  if (p.solo) return `<div class="card fade center" style="padding:32px 20px">
    <div style="font-size:44px">🔒</div>
    <div style="font-weight:600;margin:8px 0 4px">${esc(p.name)} сейчас в соло-режиме</div>
    <div class="muted">Её данные скрыты, пока она не выключит режим</div></div>`;
  const d = todayOf(p);
  const status = p.open ? `🌙 Спит с ${clock(p.open.bed_at)}` : d.sleep_min ? `😴 Сон ${hm(d.sleep_min)}${d.quality ? " · ⭐ " + d.quality : ""}` : "Сон сегодня не записан";
  return streakChips(p) + `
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
  <div class="card fade"><div class="label">7 дней · ${esc(p.name)}</div>${tilesFor(p)}</div>
  <div class="card fade"><div class="label">Месяц · ${esc(p.name)}</div>${month(p)}</div>`;
}

// ---------- настройки ----------
let gFood = 3;
function viewSettings() {
  const m = data.me, t = m.times, g = G();
  gFood = g.food;
  const rows = [["sleep", "🌅", "Записать сон"], ["lunch", "🥗", "Обед"], ["dinner", "🍝", "Ужин"], ["bed", "🌙", "Пора спать"]];
  const phoneTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const sw = (id, on) => `<label class="sw"><input type="checkbox" id="${id}" ${on ? "checked" : ""} onchange="select()"><i></i></label>`;
  return `
  <div class="card fade">
    <div class="label">Цели</div>
    <div class="item"><span>😴 Сон</span><select class="time" id="s-gsleep">${[360, 390, 420, 450, 480, 510, 540, 570, 600]
      .map((v) => `<option value="${v}" ${v === g.sleep ? "selected" : ""}>${hm(v)}</option>`).join("")}</select></div>
    <div class="item"><span>🍽 Хороших приёмов в день</span><div class="seg mini">${[1, 2, 3].map((v) =>
      `<button class="${v === g.food ? "on" : ""}" onclick="gFood=${v};select();this.parentNode.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b===this))">${v}</button>`).join("")}</div></div>
    <div class="item"><span>💧 Вода в день</span><select class="time" id="s-gwater">${[1000, 1500, 2000, 2500, 3000, 3500]
      .map((v) => `<option value="${v}" ${v === (g.water || 2000) ? "selected" : ""}>${fmtL(v)} л</option>`).join("")}</select></div>
    <div class="item"><span>🗓 Итоги недели в вс, 20:00</span>${sw("s-report", g.report !== false)}</div>
  </div>
  <div class="card fade">
    <div class="label">Напоминания</div>
    <div class="item"><span>Присылать в Telegram</span>${sw("s-rem", m.reminders)}</div>
    ${rows.map(([k, e, l]) => `<div class="item"><span>${e} ${l}</span><input class="time" type="time" id="s-${k}" value="${t[k]}"></div>`).join("")}
    <div class="sub" style="font-size:12px">Бот промолчит, если ты уже записал(а) еду или сон.</div>
  </div>
  <div class="card fade">
    <div class="label">Пара</div>
    <div class="item"><span>🔒 Соло-режим<small class="hint">Вы не видите данные друг друга, «сердечки» не отправляются</small></span>${sw("s-solo", m.solo)}</div>
  </div>
  ${gradSection()}
  <div class="card fade">
    <div class="label">Профиль</div>
    <label class="muted" style="font-size:13px">Имя<input class="field" id="s-name" value="${esc(m.name)}" maxlength="30"></label>
    <div class="gap"></div>
    <label class="muted" style="font-size:13px">Часовой пояс<input class="field" id="s-tz" value="${esc(m.tz)}"></label>
    ${phoneTz && phoneTz !== m.tz ? `<button class="link" style="margin-top:8px" onclick="$('#s-tz').value='${esc(phoneTz)}'">📍 Как на телефоне: ${esc(phoneTz)}</button>` : ""}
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
  if (tab === "today") tg.BackButton.hide(); sheet = null;
  document.activeElement?.blur();
}
// «назад» обрабатывается в начале файла

// оценка приёма пищи: повторное нажатие на ту же оценку снимает её
async function rateMeal(kind, rating) {
  if (sending) return;
  const cur = foodOf(todayOf(data.me))[kind];
  sending = true; tap(); editing = null;
  if (cur && cur.rating === rating) await call("delete_meal", { id: cur.id }, "Оценка снята");
  else await call("meal", { kind, rating }, `${KINDS[kind].e} ${KINDS[kind].t}: ${RATES[rating].e} ${RATES[rating].t}`);
  sending = false;
}

// ---------- редактор дня: сон и еда за любой день (последние 8 недель) ----------
let editDay = null, dq = 0;
const todayStr = () => todayOf(data.me).day;
const sleepFor = (day) => [...(data.me.nights || [])].reverse().find((n) => n.day === day && !n.nap);
const napsFor = (p, day) => (p.nights || []).filter((n) => n.day === day && n.nap);
const NAP_CHIPS = [20, 30, 45, 60, 90, 120];
let napMin = 60;
const dayLabel = (day) => {
  if (day === todayStr()) return "Сегодня";
  const y = new Date(Date.parse(todayStr()) - 86400e3).toISOString().slice(0, 10);
  if (day === y) return "Вчера";
  const dt = new Date(day + "T12:00:00Z");
  return `${WD[dt.getUTCDay()][0].toUpperCase() + WD[dt.getUTCDay()].slice(1)}, ${dt.getUTCDate()} ${MON[dt.getUTCMonth()]}`;
};
function shiftDay(day, n) { return new Date(Date.parse(day + "T12:00:00Z") + n * 86400e3).toISOString().slice(0, 10); }

function openSleep() { openDay(todayStr()); }
function openDay(day) {
  editDay = day; sheet = "day";
  const s = sleepFor(day); dq = s?.quality || 0;
  renderDay(true);
}
function renderDay(first) {
  const day = editDay, s = sleepFor(day);
  const d = data.me.days.find((x) => x.day === day) || { food: {} };
  const f = d.food || {};
  const minDay = data.me.days[0]?.day, isToday = day === todayStr();
  const html = `
    <div class="dayhead">
      <button class="navb" onclick="goDay(-1)" ${day <= minDay ? "disabled" : ""}>‹</button>
      <div><h3 style="margin:0">${dayLabel(day)}</h3><div class="muted" style="font-size:12px">${fmtDay(day)}</div></div>
      <button class="navb" onclick="goDay(1)" ${isToday ? "disabled" : ""}>›</button>
    </div>

    <div class="label" style="margin-top:16px">😴 Сон${s ? ` · ${hm(((s.wake - s.bed) + 1440) % 1440)}` : ""}
      ${s ? `<button class="link danger" onclick="delSleep(${s.id})">удалить</button>` : ""}</div>
    <div class="times">
      <label>Лёг(ла)<input type="time" id="z-bed" value="${s ? fmtClock(s.bed) : "23:30"}"></label>
      <label>Встал(а)<input type="time" id="z-wake" value="${s ? fmtClock(s.wake) : "07:30"}"></label>
    </div>
    <div class="dstars">${[1, 2, 3, 4, 5].map((n) => `<button class="${n <= dq ? "on" : ""}" onclick="dq=${n === dq ? 0 : n};select();renderDay()">⭐</button>`).join("")}<span class="muted">${dq ? "" : "оценка сна"}</span></div>
    <button class="btn" id="z-save" onclick="saveDaySleep()">${s ? "Сохранить сон" : "Добавить сон"}</button>

    <div class="label" style="margin-top:22px">💤 Дневной сон${napsFor(data.me, day).length ? ` · ${hm(napsFor(data.me, day).reduce((a, n) => a + n.dur, 0))}` : ""}</div>
    ${napsFor(data.me, day).map((n) => `<div class="ro"><span>${fmtClock(n.bed)}–${fmtClock(n.wake)} · <b>${hm(n.dur)}</b></span>
      <button class="link danger" onclick="delNap(${n.id})">удалить</button></div>`).join("")}
    <div class="napadd">
      <label class="muted">Лёг(ла) в<input type="time" id="n-start" value="${isToday ? "" : "14:00"}" placeholder="только что"></label>
      ${napChips()}
      <button class="btn ghost" id="n-save" onclick="saveNap(true)">＋ Добавить дневной сон</button>
    </div>

    <div class="label" style="margin-top:22px">🍽 Еда</div>
    ${MEALS.map((k) => {
      const cur = f[k]?.rating;
      return `<div class="mrow"><div class="mi">${KINDS[k].e}</div><div class="mk">${KINDS[k].t}<span>${cur ? RATES[cur].t : "не оценён"}</span></div>
        <div class="rates">${RATE_ORDER.map((r) => `<button class="rate" style="${cur === r ? `background:${RATES[r].c}33;box-shadow:inset 0 0 0 2px ${RATES[r].c}` : ""}" onclick="dayMeal('${k}','${r}')">${RATES[r].e}</button>`).join("")}</div></div>`;
    }).join("")}`;
  if (first) openSheet(html);
  else $("#sheet").innerHTML = `<div class="grab"></div>${html}`;
}
function goDay(n) {
  const nd = shiftDay(editDay, n);
  if (nd > todayStr() || nd < data.me.days[0]?.day) return;
  select(); openDayKeep(nd);
}
function openDayKeep(day) { editDay = day; dq = sleepFor(day)?.quality || 0; renderDay(); }
async function saveDaySleep() {
  if (sending) return; sending = true; $("#z-save").disabled = true;
  const ok = await call("day_sleep", { day: editDay, bed: $("#z-bed").value, wake: $("#z-wake").value, quality: dq || null }, "😴 Сон сохранён");
  sending = false;
  if (!ok && $("#z-save")) $("#z-save").disabled = false;
}
function delSleep(id) {
  tg.showConfirm("Удалить сон за этот день?", (ok) => ok && call("delete_sleep", { id }, "Удалено"));
}
function delNap(id) {
  tg.showConfirm("Удалить этот дневной сон?", (ok) => ok && call("delete_sleep", { id }, "Удалено"));
}

// дневной сон
function napChips() {
  return `<div class="chips nap">${NAP_CHIPS.map((m) =>
    `<button class="chip ${m === napMin ? "on" : ""}" onclick="napMin=${m};select();this.parentNode.querySelectorAll('.chip').forEach(c=>c.classList.toggle('on',c===this))">${m < 60 ? m + "м" : (m / 60).toString().replace(".", ",") + "ч"}</button>`).join("")}</div>`;
}
function openNap() {
  sheet = "nap"; napMin = 60;
  openSheet(`
    <h3>💤 Дневной сон</h3>
    <div class="muted" style="margin:-8px 0 14px;font-size:14px">Сколько поспал(а)? Сложится с ночным сном.</div>
    ${napChips()}
    <label class="muted" style="font-size:13px">Во сколько лёг(ла) — можно не указывать<input class="field" type="time" id="n-start"></label>
    <div class="gap"></div>
    <button class="btn" id="n-save" onclick="saveNap(false)">Добавить</button>`);
}
async function saveNap(inDay) {
  if (sending) return;
  const start = $("#n-start")?.value || null;
  const day = inDay ? editDay : todayStr();
  if (!start && day !== todayStr()) { toast("Укажи, во сколько лёг(ла)"); return; }
  sending = true; $("#n-save").disabled = true;
  const ok = await call("add_nap", { day, minutes: napMin, start }, `💤 +${hm(napMin)} дневного сна`);
  sending = false;
  if (ok && !inDay) closeSheet();
  else if ($("#n-save")) $("#n-save").disabled = false;
}
async function dayMeal(kind, rating) {
  if (sending) return;
  const d = data.me.days.find((x) => x.day === editDay);
  const cur = d?.food?.[kind]?.rating;
  sending = true; tap();
  await call("day_meal", { day: editDay, kind, rating: cur === rating ? null : rating },
    cur === rating ? "Оценка снята" : `${KINDS[kind].e} ${RATES[rating].e} ${RATES[rating].t}`);
  sending = false;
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
    goals: { sleep: +$("#s-gsleep").value, food: gFood, water: +$("#s-gwater").value, report: $("#s-report").checked },
    solo: $("#s-solo").checked,
  }, "Сохранено ✅");
  if ($("#s-save")) $("#s-save").disabled = false;
}
function setSolo(on) { tap(); call("settings", { solo: on }, on ? "🔒 Соло-режим включён" : "💞 Снова вместе"); }

// ---------- start ----------
document.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => {
  if (tab === b.dataset.tab) return;
  tab = b.dataset.tab; select(); render(); window.scrollTo(0, 0);
}));
document.addEventListener("visibilitychange", () => { if (!document.hidden && data && !sheet) call("dashboard"); });

if (!tg.initData) fail("Открой это приложение из Telegram, через кнопку «Приложение» в боте.");
else call("dashboard");

// ---------- год в квадратиках ----------
let year = null, yearMode = "sleep";
const MON_SHORT = ["Янв", "Фев", "Мар", "Апр", "Май", "Июн", "Июл", "Авг", "Сен", "Окт", "Ноя", "Дек"];
async function openYear() {
  sheet = "year"; tap();
  openSheet(`<h3>Год</h3><div class="spin" style="margin:30px auto"></div>`);
  try {
    const r = await fetch(API, {
      method: "POST",
      headers: { "content-type": "application/json", "x-init-data": tg.initData },
      body: JSON.stringify({ action: "year" }),
    });
    if (!r.ok) throw 0;
    year = await r.json();
    if (sheet === "year") renderYear();
  } catch (e) { toast("Не получилось загрузить год 😕"); closeSheet(); }
}
function yColor(d, g, mode) {
  if (!d) return null;
  if (mode === "sleep") {
    if (!d.s) return null;
    return d.s >= g.sleep ? "#22c55e" : d.s >= g.sleep - 60 ? "#84cc16" : d.s >= g.sleep - 120 ? "#f59e0b" : "#f97316";
  }
  return d.f < 0 ? null : ["#f97316", "#f59e0b", "#84cc16", "#22c55e"][d.f];
}
function yearByDate() { const m = {}; for (const d of year.days) m[d.day] = d; return m; }
function renderYear() {
  const g = year.goals, map = yearByDate(), Y = +year.year, today = year.days[year.days.length - 1]?.day;
  const rows = MON_SHORT.map((name, mi) => {
    const len = new Date(Date.UTC(Y, mi + 1, 0)).getUTCDate();
    let cells = "";
    for (let dd = 1; dd <= 31; dd++) {
      if (dd > len) { cells += `<i class="yc none"></i>`; continue; }
      const key = `${Y}-${String(mi + 1).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      const c = yColor(map[key], g, yearMode);
      cells += `<i class="yc ${key > today ? "future" : ""} ${key === today ? "today" : ""}" style="${c ? `background:${c}` : ""}"></i>`;
    }
    return `<div class="yrow"><span>${name}</span><div class="ycells">${cells}</div></div>`;
  }).join("");
  const sleepDays = year.days.filter((d) => d.s > 0), foodDays = year.days.filter((d) => d.f >= 0);
  const okSleep = sleepDays.filter((d) => d.s >= g.sleep).length, okFood = foodDays.filter((d) => d.f >= g.food).length;
  const totalH = Math.round(sleepDays.reduce((a, d) => a + d.s, 0) / 60);
  $("#sheet").innerHTML = `<div class="grab"></div>
    <h3>${year.year} в квадратиках</h3>
    <div class="seg">
      <button class="${yearMode === "sleep" ? "on" : ""}" onclick="yearMode='sleep';select();renderYear()">😴 Сон</button>
      <button class="${yearMode === "food" ? "on" : ""}" onclick="yearMode='food';select();renderYear()">🍽 Еда</button>
    </div>
    <div class="tiles" style="margin-bottom:14px">${yearMode === "sleep"
      ? `<div class="tile"><b>${totalH} ч</b><span>проспано</span></div><div class="tile"><b>${okSleep}</b><span>ночей по цели</span></div><div class="tile"><b>${sleepDays.length}</b><span>дней с записью</span></div>`
      : `<div class="tile"><b>${okFood}</b><span>дней по цели</span></div><div class="tile"><b>${foodDays.filter((d) => d.f === 3).length}</b><span>идеальных</span></div><div class="tile"><b>${foodDays.length}</b><span>дней с записью</span></div>`}</div>
    <div class="year">${rows}</div>
    <div class="gap"></div>
    <button class="btn" onclick="makeWallpaper()">🖼 Сделать обои</button>
    <div id="wall"></div>`;
}

// рисуем обои 1170×2532 (под экран телефона) и показываем картинкой — её можно сохранить
function makeWallpaper() {
  tap();
  const W = 1170, H = 2532, cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const x = cv.getContext("2d");
  const bg = x.createLinearGradient(0, 0, 0, H);
  if (yearMode === "sleep") { bg.addColorStop(0, "#020617"); bg.addColorStop(0.6, "#1e1b4b"); bg.addColorStop(1, "#3b0764"); }
  else { bg.addColorStop(0, "#052e16"); bg.addColorStop(0.6, "#14532d"); bg.addColorStop(1, "#1e3a8a"); }
  x.fillStyle = bg; x.fillRect(0, 0, W, H);
  // звёзды на фоне
  let seed = 3; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (let i = 0; i < 140; i++) { x.globalAlpha = 0.15 + rnd() * 0.5; x.fillStyle = "#fff"; x.beginPath(); x.arc(rnd() * W, rnd() * H, 1 + rnd() * 2.5, 0, 7); x.fill(); }
  x.globalAlpha = 1;

  const g = year.goals, map = yearByDate(), Y = +year.year, today = year.days[year.days.length - 1]?.day;
  const font = "-apple-system,'SF Pro Display',system-ui,sans-serif";
  x.fillStyle = "#fff"; x.textAlign = "center";
  x.font = `800 150px ${font}`; x.fillText(String(Y), W / 2, 760);
  x.font = `500 46px ${font}`; x.globalAlpha = 0.7;
  x.fillText(yearMode === "sleep" ? "мой сон" : "моя еда", W / 2, 840); x.globalAlpha = 1;

  const left = 150, top = 960, cell = 26, gap = 4.5, step = cell + gap;
  x.textAlign = "right"; x.font = `600 26px ${font}`;
  const rr = (px, py, s, r) => { x.beginPath(); if (x.roundRect) x.roundRect(px, py, s, s, r); else x.rect(px, py, s, s); x.fill(); };
  for (let mi = 0; mi < 12; mi++) {
    const y = top + mi * (step + 34);
    x.fillStyle = "rgba(255,255,255,.55)"; x.fillText(MON_SHORT[mi], left - 18, y + cell - 3);
    const len = new Date(Date.UTC(Y, mi + 1, 0)).getUTCDate();
    for (let dd = 1; dd <= len; dd++) {
      const key = `${Y}-${String(mi + 1).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
      const c = yColor(map[key], g, yearMode);
      x.fillStyle = c || (key > today ? "rgba(255,255,255,.04)" : "rgba(255,255,255,.12)");
      rr(left + (dd - 1) * step, y, cell, 7);
    }
  }
  // подпись снизу
  const days = year.days.filter((d) => (yearMode === "sleep" ? d.s > 0 : d.f >= 0));
  const ok = yearMode === "sleep" ? days.filter((d) => d.s >= g.sleep).length : days.filter((d) => d.f >= g.food).length;
  x.textAlign = "center"; x.fillStyle = "#fff"; x.font = `700 52px ${font}`;
  x.fillText(`${ok} ${yearMode === "sleep" ? "ночей" : "дней"} по цели`, W / 2, 1900);
  x.globalAlpha = 0.5; x.font = `500 34px ${font}`;
  x.fillText(yearMode === "sleep" ? `цель — ${hm(g.sleep)}` : `цель — ${g.food} из 3 приёмов хорошо`, W / 2, 1956);
  x.globalAlpha = 1;

  const url = cv.toDataURL("image/png");
  $("#wall").innerHTML = `<div class="sub" style="text-align:center;margin:14px 0 8px">Нажми и удерживай картинку → «Сохранить»</div>
    <img src="${url}" alt="Обои" style="width:100%;border-radius:18px;display:block">`;
  success();
  setTimeout(() => $("#wall img")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
}

// ---------- редактируемые градиенты блоков ----------
// ---------- редактируемые меш-градиенты блоков ----------
// s — форма света: из-за неё блок «закругляется» цветом (светлые края, тёмный центр, светящиеся полосы)
const GSTYLES = {
  edge:   "Подушка",   // светлые края, тёмная середина
  band:   "Полоса",    // светящаяся полоса по центру
  top:    "Сияние",    // свечение сверху на тёмном
  orb:    "Сфера",     // светящийся шар
  blob:   "Пятна",     // мягкие пятна
  split:  "Сэндвич",   // свет сверху и снизу, тёмная середина
  sunset: "Закат",     // вертикальный переход + свет снизу
  diag:   "Вихрь",     // мягкие диагональные волны
  linear: "Линейный",
};
const ANGLED = ["linear", "sunset", "diag"];
const GRADS = {
  li:      { n: "Баланс",         s: "band",   a: 180, c: ["#C6FF4D", "#3E8F1E", "#071A06"] },
  sleep:   { n: "Сон",            s: "edge",   a: 180, c: ["#FF7AD9", "#8E2BB0", "#14031C"] },
  rec:     { n: "Восстановление", s: "top",    a: 180, c: ["#8A7CFF", "#3A2BA8", "#050508"] },
  regime:  { n: "Режим",          s: "band",   a: 180, c: ["#5BB8FF", "#1A4FD6", "#040A1F"] },
  debt:    { n: "Долг сна",       s: "sunset", a: 180, c: ["#FFB27A", "#FF6A1E", "#B3121B"] },
  streak:  { n: "Серия",          s: "top",    a: 180, c: ["#6B5BFF", "#24185E", "#050508"] },
  focus:   { n: "Фокус",          s: "diag",   a: 135, c: ["#2B3FA8", "#7EC8FF", "#050B1E"] },
  water:   { n: "Вода",           s: "orb",    a: 180, c: ["#9FD8FF", "#2F6BFF", "#060C26"] },
  quality: { n: "Качество сна",   s: "edge",   a: 180, c: ["#FF6FD8", "#7A1E6E", "#12030F"] },
  trend:   { n: "Тренд",          s: "blob",   a: 180, c: ["#C6FF4D", "#6B4BFF", "#0B140A"] },
  food:    { n: "Еда",            s: "split",  a: 180, c: ["#FF9A3D", "#FF5FA8", "#160708"] },
};
const PRESETS = [
  ["Закат", "sunset", ["#FFB27A", "#FF6A1E", "#B3121B"]], ["Кислота", "blob", ["#6B4BFF", "#2A9DFF", "#B6F03C"]],
  ["Неон-лес", "band", ["#C6FF4D", "#3E8F1E", "#071A06"]], ["Вихрь", "diag", ["#7EC8FF", "#C0307E", "#0E4A4A"]],
  ["Слива", "edge", ["#FF7AD9", "#8E2BB0", "#14031C"]], ["Цитрус", "diag", ["#FF8A1E", "#9AD0FF", "#000000"]],
  ["Сэндвич", "split", ["#FF9A3D", "#FF5FA8", "#160708"]], ["Лайм", "band", ["#D4FF5E", "#4E9A1E", "#071A06"]],
  ["Зефир", "linear", ["#FF5FA8", "#F2D9FF", "#8E9BFF"]], ["Туманность", "top", ["#8A6BFF", "#3A2BA8", "#050508"]],
  ["Электро", "band", ["#5BB8FF", "#1A4FD6", "#040A1F"]], ["Рубин", "orb", ["#FF6FD8", "#B0186E", "#1A0306"]],
];
let gradUser = {};
try { gradUser = JSON.parse(localStorage.getItem("grads") || "{}"); } catch (e) {}
const gradOf = (k) => ({ ...GRADS[k], ...(gradUser[k] || {}) });
function gradCss(g) {
  const [c0, c1, c2] = g.c, a = g.a ?? 180;
  switch (g.s) {
    case "edge":   return `radial-gradient(72% 62% at 50% 52%, ${c2} 0%, ${c2}d9 34%, ${c2}00 80%), radial-gradient(130% 130% at 50% 50%, ${c1} 35%, ${c0} 100%)`;
    case "band":   return `radial-gradient(150% 34% at 50% 52%, ${c0} 0%, ${c1} 42%, ${c1}00 88%), radial-gradient(120% 90% at 50% 50%, ${c1}55, ${c2} 75%)`;
    case "top":    return `radial-gradient(115% 72% at 50% -8%, ${c0} 0%, ${c1} 42%, ${c1}00 82%), ${c2}`;
    case "orb":    return `radial-gradient(34% 36% at 50% 44%, #ffffffcc 0%, ${c0} 24%, ${c1} 58%, ${c1}00 82%), radial-gradient(130% 110% at 50% 50%, ${c1}66, ${c2} 72%)`;
    case "blob":   return `radial-gradient(46% 42% at 32% 64%, ${c0} 0%, ${c0}00 72%), radial-gradient(48% 46% at 70% 36%, ${c1} 0%, ${c1}00 72%), ${c2}`;
    case "split":  return `radial-gradient(150% 48% at 50% -4%, ${c0} 0%, ${c0}00 78%), radial-gradient(150% 48% at 50% 104%, ${c1} 0%, ${c1}00 78%), ${c2}`;
    case "sunset": return `radial-gradient(95% 55% at 50% 108%, ${c0} 0%, ${c0}00 72%), linear-gradient(${a}deg, ${c2} 0%, ${c1} 55%, ${c0} 100%)`;
    case "diag":   return `radial-gradient(120% 80% at 50% 115%, ${c2}cc, ${c2}00 65%), repeating-linear-gradient(${a}deg, ${c0} 0%, ${c1} 17%, ${c0} 34%)`;
    default:       return `linear-gradient(${a}deg, ${c0} 0%, ${c1} 55%, ${c2} 100%)`;
  }
}
// ---------- цвет текста: авто-контраст ----------
const GSEL = { li: ".h-li", sleep: ".h-sleep", rec: ".h-rec", regime: ".h-reg", debt: ".h-debt", streak: ".t-streak",
  focus: ".t-focus", water: ".t-water", quality: ".t-qual", trend: ".t-trend", food: ".t-food" };
function lum(hex) {
  const h = hex.replace("#", ""), v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
// какой цвет оказывается под цифрой в центре блока — зависит от формы света
function underText(g) {
  const [c0, c1, c2] = g.c.map(lum);
  return { edge: c2 * 0.7 + c1 * 0.3, band: c0 * 0.6 + c1 * 0.4, top: c1 * 0.5 + c2 * 0.5, orb: c0 * 0.7 + 0.3,
    blob: (c0 + c1 + c2) / 3, split: c2 * 0.6 + (c0 + c1) * 0.2, sunset: c1, diag: (c0 + c1) / 2, linear: c1 }[g.s] ?? c1;
}
const inkOf = (g) => (g.ink === "dark" || (g.ink !== "light" && underText(g) > 0.36) ? "dark" : "light");
const INK_RULES = (S) => {
  const s = (sub) => S.map((x) => `${x} ${sub}`).join(",");
  return `${S.join(",")}{color:#0B0B12}
  ${s(".htop")},${s(".tl")},${s(".hunit")},${s(".ts")},${s(".tv span")},${s(".tv sup")},${s(".bcolx span")},${s("span")}{color:rgba(11,11,18,.72)!important}
  ${s(".bcolx b")}{color:#0B0B12}
  ${s('svg circle[fill="#fff"]')},${s('svg circle[fill="#FFFFFF"]')},${s('svg circle[fill="#F5F7FA"]')}{fill:#0B0B12}
  ${s('svg [stroke="#fff"]')},${s("svg line")}{stroke:#0B0B12}
  ${s(".hico")},${s(".tlink")}{color:#0B0B12;background:rgba(0,0,0,.07);box-shadow:inset 0 0 0 1px rgba(0,0,0,.22)}
  ${s(".bdots i")},${s(".qdots i")}{background:rgba(0,0,0,.14)}
  ${s(".bdots i.on")}{background:#0B0B12;box-shadow:none}
  ${s(".hval svg")},${s(".tv svg")}{filter:drop-shadow(0 1px 0 rgba(255,255,255,.5)) drop-shadow(0 4px 8px rgba(0,0,0,.18))}`;
};
function applyInk() {
  const dark = Object.keys(GRADS).filter((k) => inkOf(gradOf(k)) === "dark").map((k) => GSEL[k]);
  let st = document.getElementById("inkcss");
  if (!st) { st = document.createElement("style"); st.id = "inkcss"; document.head.appendChild(st); }
  st.textContent = INK_RULES([".ink-dark", ...dark]);
}
function applyGrads() {
  const r = document.documentElement.style;
  for (const k of Object.keys(GRADS)) {
    const g = gradOf(k);
    r.setProperty(`--gr-${k}`, gradCss(g));
    r.setProperty(`--gl-${k}`, g.c[0] + "99"); // цвет свечения кромки
  }
  applyInk();
}
let gradSaveT = 0;
function saveGrads() {
  const v = JSON.stringify(gradUser);
  try { localStorage.setItem("grads", v); } catch (e) {}
  clearTimeout(gradSaveT); // в облако Telegram — чтобы цвета были и на другом телефоне
  gradSaveT = setTimeout(() => { try { tg.CloudStorage?.setItem("grads", v); } catch (e) {} }, 400);
}
applyGrads();
try {
  tg.CloudStorage?.getItem("grads", (err, v) => {
    if (err || !v) return;
    try { gradUser = JSON.parse(v); localStorage.setItem("grads", v); applyGrads(); } catch (e) {}
  });
} catch (e) {}

// редактор
let gEdit = null;
function openGrad(k) {
  if (!GRADS[k]) return;
  const g = gradOf(k);
  gEdit = { k, s: g.s, a: g.a, c: [...g.c], ink: g.ink || "auto" };
  sheet = "grad"; openSheet(gradHtml());
}
function gradHtml() {
  const g = gEdit, base = GRADS[g.k];
  return `<h3>Градиент · ${esc(base.n)}</h3>
  <div class="gprev mesh ${inkOf(g) === "dark" ? "ink-dark" : ""}" id="g-prev" style="background:${gradCss(g)};--glow:${g.c[0]}99"><span>${esc(base.n)}</span>${matrix("84", 40)}</div>
  <div class="label">Форма света</div>
  <div class="gshapes">${Object.entries(GSTYLES).map(([s, n]) => `<button class="gsh ${s === g.s ? "on" : ""}" onclick="gShape('${s}')"><i class="mesh" style="background:${gradCss({ ...g, s })};--glow:${g.c[0]}99"></i><span>${n}</span></button>`).join("")}</div>
  <div class="label" style="margin-top:12px">Цвета</div>
  <div class="gstops">${["Свет", "Тон", "Глубина"].map((l, i) => `
    <label class="gstop"><input type="color" value="${g.c[i]}" oninput="gSet(${i}, this.value)"><i style="background:${g.c[i]}" id="g-sw${i}"></i><span>${l}</span></label>`).join("")}
  </div>
  ${ANGLED.includes(g.s) ? `<div class="item"><span>Угол <b id="g-ang">${g.a}°</b></span>
    <input class="grange" type="range" min="0" max="360" step="5" value="${g.a}" oninput="gAngle(this.value)"></div>` : ""}
  <div class="label" style="margin-top:12px">Текст</div>
  <div class="seg">${[["auto", `Авто · ${inkOf({ ...g, ink: "auto" }) === "dark" ? "тёмный" : "светлый"}`], ["light", "Светлый"], ["dark", "Тёмный"]].map(([v, t]) => `<button class="${g.ink === v ? "on" : ""}" ${v === "auto" ? "id=\"g-inkauto\"" : ""} onclick="gInk('${v}')">${t}</button>`).join("")}</div>
  <div class="label" style="margin-top:12px">Пресеты</div>
  <div class="gpresets">${PRESETS.map(([n, s, c], i) => `<button class="gp mesh" style="background:${gradCss({ s, a: 135, c })};--glow:${c[0]}99" onclick="gPreset(${i})" aria-label="${n}"></button>`).join("")}</div>
  <div class="grow2">
    <button class="btn ghost" onclick="gReset()">Сбросить</button>
    <button class="btn" onclick="gDone()">Готово</button>
  </div>`;
}
const gRedraw = () => { $("#sheet").innerHTML = `<div class="grab"></div>${gradHtml()}`; };
function gLive() {
  gradUser[gEdit.k] = { s: gEdit.s, a: gEdit.a, c: [...gEdit.c], ink: gEdit.ink };
  applyGrads();
  const p = $("#g-prev"); if (p) { p.style.background = gradCss(gEdit); p.style.setProperty("--glow", gEdit.c[0] + "99"); p.classList.toggle("ink-dark", inkOf(gEdit) === "dark"); }
  const ia = $("#g-inkauto"); if (ia) ia.textContent = `Авто · ${inkOf({ ...gEdit, ink: "auto" }) === "dark" ? "тёмный" : "светлый"}`;
  gEdit.c.forEach((c, i) => { const s = $("#g-sw" + i); if (s) s.style.background = c; });
  saveGrads();
}
function gSet(i, v) { gEdit.c[i] = v; gLive(); }
function gAngle(v) { gEdit.a = +v; $("#g-ang").textContent = v + "°"; gLive(); }
function gInk(v) { select(); gEdit.ink = v; gLive(); gRedraw(); }
function gShape(s) { select(); gEdit.s = s; gLive(); gRedraw(); }
function gPreset(i) { select(); const [, s, c] = PRESETS[i]; gEdit.s = s; gEdit.c = [...c]; gLive(); gRedraw(); }
function gReset() {
  select(); delete gradUser[gEdit.k]; applyGrads(); saveGrads();
  const g = GRADS[gEdit.k]; gEdit = { k: gEdit.k, s: g.s, a: g.a, c: [...g.c], ink: "auto" };
  gRedraw();
}
function gDone() { success(); closeSheet(); if (tab === "settings") render(); }
function gResetAll() { tap(); gradUser = {}; applyGrads(); saveGrads(); toast("🎨 Цвета по умолчанию"); render(); }

// секция в настройках
function gradSection() {
  return `<div class="card fade">
    <div class="label">Оформление блоков</div>
    <div class="ggrid">${Object.keys(GRADS).map((k) => `<button class="gcell" onclick="openGrad('${k}')"><i style="background:var(--gr-${k})"></i><span>${GRADS[k].n}</span></button>`).join("")}</div>
    <div class="sub" style="font-size:12px">Совет: на главном экране долго удерживай любой блок — откроется его градиент.</div>
    <div class="item" style="margin-top:6px"><span>3D-объём и наклон</span><label class="fsw"><input type="checkbox" ${fx3d ? "checked" : ""} onchange="set3d(this.checked)"><i></i></label></div>
    ${Object.keys(gradUser).length ? `<button class="link" style="margin-top:8px" onclick="gResetAll()">↺ Вернуть все цвета</button>` : ""}
  </div>`;
}

// долгое нажатие на блок на главном → редактор
(function longPress() {
  const view = document.getElementById("view");
  if (!view) return;
  let t = 0, sx = 0, sy = 0, fired = false;
  const cancel = () => clearTimeout(t);
  view.addEventListener("pointerdown", (e) => {
    const el = e.target.closest("[data-grad],[data-key]");
    if (!el || tab !== "today" || e.target.closest("input,label.fsw,.hico,.tlink,.stars,button.star")) return;
    const k = el.dataset.grad || el.dataset.key;
    if (!GRADS[k]) return;
    fired = false; sx = e.clientX; sy = e.clientY;
    t = setTimeout(() => { fired = true; tg.HapticFeedback?.impactOccurred("medium"); openGrad(k); }, 550);
  });
  view.addEventListener("pointermove", (e) => { if (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10) cancel(); });
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => view.addEventListener(ev, cancel));
  view.addEventListener("click", (e) => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  view.addEventListener("contextmenu", (e) => { if (e.target.closest("[data-grad],[data-key]")) e.preventDefault(); });
})();

// ---------- 3D: объём, блик и наклон ----------
let fx3d = localStorage.getItem("fx3d") !== "0" && !matchMedia("(prefers-reduced-motion: reduce)").matches;
document.body.classList.toggle("fx3d", fx3d);
const TILT = 9; // макс. градусов
let tiltRaf = 0, tiltX = 0, tiltY = 0, touchEl = null;

function paintTilt() {
  tiltRaf = 0;
  const els = document.querySelectorAll("#view .hcard, #view .tile");
  const vh = innerHeight;
  els.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.bottom < 0 || r.top > vh) return;
    let x = tiltX, y = tiltY;
    if (touchEl === el) { x = el._tx; y = el._ty; } // палец сильнее гироскопа
    el.style.setProperty("--rx", (-y * TILT).toFixed(2) + "deg");
    el.style.setProperty("--ry", (x * TILT).toFixed(2) + "deg");
    el.style.setProperty("--gx", (50 + x * 45).toFixed(1) + "%");
    el.style.setProperty("--gy", (30 + y * 45).toFixed(1) + "%");
    el.style.setProperty("--px", (x * 7).toFixed(1) + "px");
    el.style.setProperty("--py", (y * 7).toFixed(1) + "px");
  });
}
const queueTilt = () => { if (fx3d && !tiltRaf) tiltRaf = requestAnimationFrame(paintTilt); };

// палец: блок наклоняется к точке касания
(function touchTilt() {
  const view = document.getElementById("view");
  if (!view) return;
  view.addEventListener("pointerdown", (e) => {
    const el = e.target.closest(".hcard, .tile"); if (!el || !fx3d) return;
    touchEl = el; el.classList.add("press"); move(e);
  });
  const move = (e) => {
    if (!touchEl) return;
    const r = touchEl.getBoundingClientRect();
    touchEl._tx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    touchEl._ty = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    queueTilt();
  };
  view.addEventListener("pointermove", move);
  const up = () => { if (!touchEl) return; touchEl.classList.remove("press"); touchEl = null; queueTilt(); };
  ["pointerup", "pointercancel", "pointerleave"].forEach((ev) => view.addEventListener(ev, up));
})();

// гироскоп Telegram (Bot API 8.0+), иначе — без него
let gyroOn = false, base = null;
function onGyro() {
  const o = tg.DeviceOrientation; if (!o || o.beta == null) return;
  const b = o.beta, g = o.gamma; // радианы
  if (!base) base = { b, g };
  base.b += (b - base.b) * 0.02; base.g += (g - base.g) * 0.02; // медленно «забываем» исходный наклон
  tiltX += (clamp((g - base.g) / 0.35, -1, 1) - tiltX) * 0.25;
  tiltY += (clamp((b - base.b) / 0.35, -1, 1) - tiltY) * 0.25;
  queueTilt();
}
function startGyro() {
  if (gyroOn || !fx3d) return;
  try {
    if (!tg.DeviceOrientation || !tg.isVersionAtLeast?.("8.0")) return;
    tg.onEvent("deviceOrientationChanged", onGyro);
    tg.DeviceOrientation.start({ refresh_rate: 40 });
    gyroOn = true;
  } catch (e) {}
}
function stopGyro() {
  if (!gyroOn) return;
  try { tg.DeviceOrientation.stop(); tg.offEvent("deviceOrientationChanged", onGyro); } catch (e) {}
  gyroOn = false; base = null; tiltX = tiltY = 0; queueTilt();
}
addEventListener("scroll", queueTilt, { passive: true });
document.addEventListener("scroll", (e) => { if (e.target.id === "car") queueTilt(); }, { capture: true, passive: true });

function set3d(on) {
  fx3d = on; localStorage.setItem("fx3d", on ? "1" : "0");
  document.body.classList.toggle("fx3d", on); tap();
  on ? startGyro() : stopGyro();
}
startGyro();
