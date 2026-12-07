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
    if (sheet === "day" && editDay) { if (action === "delete_sleep") dq = 0; renderDay(); }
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

// ---------- сегодня ----------
function viewToday() {
  const me = data.me, d = todayOf(me), g = G(), p = data.partner;
  let strip = "";
  if (!me.solo) {
    strip = `<div class="strip fade">${personCard(me, COL[0])}${
      partnerOk() ? personCard(p, COL[1])
      : p?.solo ? `<div class="person wait">🔒<br>${esc(p.name)}<br>в соло-режиме</div>`
      : `<div class="person wait">💌<br>Ждём вторую<br>половинку</div>`}</div>`;
  }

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
  const pct = Math.min(100, Math.round((d.sleep_min / g.sleep) * 100));
  const f = foodOf(d), gn = goodN(f);
  const naps = napsFor(me, d.day), napSum = naps.reduce((a, n) => a + n.dur, 0);
  const split = napSum ? `<div class="split"><span>🌙 ночью ${hm(d.sleep_min - napSum)}</span><span>💤 днём ${hm(napSum)}</span></div>` : "";

  return strip + streakChips(me) + `
  <div class="hero fade ${night ? "" : "day"}">
    <div class="label">Сон <button class="link" onclick="openSleep()">✎ изменить</button></div>
    <div class="num">${hm(d.sleep_min)}</div>
    ${split}
    <div class="goal"><i style="width:${pct}%"></i></div>
    <div class="gl">цель ${hm(g.sleep)}${d.sleep_min ? ` · ${pct}%${pct >= 100 ? " ✓" : ""}` : ""}</div>
    ${sleepSub}
    ${me.open ? "" : `<button class="napbtn" onclick="openNap()">＋ дневной сон</button>`}
    <div style="height:${me.open ? 56 : 14}px"></div>${sleepBtn}
  </div>
  <div class="card fade">
    <div class="label">Еда <span class="goalpill ${gn >= g.food ? "ok" : ""}">${gn}/${g.food} хорошо${gn >= g.food ? " ✓" : ""}</span></div>
    ${mealRate(f)}
  </div>`;
}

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
  <div class="card fade"><div class="label">Месяц <span style="text-transform:none;letter-spacing:0;font-weight:500">нажми на день, чтобы изменить</span></div>${month(data.me)}</div>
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
    goals: { sleep: +$("#s-gsleep").value, food: gFood, report: $("#s-report").checked },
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
