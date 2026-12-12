/* Toky-oh! (was Tokyo Finds; 2026-12-06, third look). Leek Duck's site, page by page: the events list (framed picture, coloured
   type badge, "Ends: Mon, Dec 7, at 8:00 PM", a live days/hours/min countdown, "Happening Now"), the resource pages
   (equal tiles in a grid under section headings, "Updated on", a rule), a Filter dropdown (When, Location, Category), the
   event page (STARTS / ENDS, Add to calendar, Share), the promo-code card. Every card is one size.
   Sections: Happening Now, Today, This Week, Next Week, This Month, Next Month, Later, Date to Be Confirmed; inside
   them, dividers by day, week or month. data.json is rebuilt on the server every 10 minutes; all times are Tokyo's.
   Text from the data goes in with textContent only. */
"use strict";

const TABS = {
  events: {
    title: "Events", live: "Happening Now", up: (n) => n, endW: "Ends", startW: "Starts", keep: 2, area: true,
    filters: ["when", "area", "type", "more", "q"],
  },
  pogo: {
    title: "Pokémon GO", live: "Happening Now", up: (n) => n, endW: "Ends", startW: "Starts", keep: 2, area: false,
    filters: ["when", "type", "more", "q"],
  },
  tickets: {
    title: "Tickets", live: "On Sale Now", up: (n) => "Sale Opens " + n, endW: "Buy by", startW: "Sale opens", keep: 30,
    area: true, closed: "Closed or Sold Out", nav: false,     /* a category of Events now (Dan, 2026-12-07) */
  },
  shopping: {
    title: "Shopping", live: "On Sale Now", up: (n) => "Drops " + n, endW: "Ends", startW: "Drops", keep: 14, area: true,
    upFirst: true, closed: "Recently Dropped", undated: "On Sale", shopCats: true,
    filters: ["when", "type", "more", "q"],
  },
  map: {
    title: "Map", map: true, area: true, filters: ["when", "area", "type", "more", "q"],
  },
  places: {
    title: "Places", byCategory: true, area: true,
    filters: ["area", "type", "q"],
  },
};
const CATEGORY_ORDER = ["Fashion", "Food & Drink", "Character & Toys", "Games & Hobbies", "Other"];
/* On Sale by kind of thing (Dan, 2026-12-07): site_build gives each Shopping card its `cat` */
const PRODUCT_ORDER = ["Toys & Plush", "Food & Drinks", "Clothing & Shoes", "Bags & Accessories", "Beauty & Health",
  "Home & Kitchen", "Stationery & Books", "Cards & Games", "Tech", "Other"];
/* Pokémon GO things to get by a date or in person (a HOME medal, partner research, Japan's local events): their own
   section under the codes (Dan, 2026-12-07) */
const TODO_TYPES = new Set(["go-medal", "go-research", "go-local"]);
/* things on sale Dan took off with × (Dan, 2026-12-07); this browser only: the site never writes anywhere */
const hiddenSet = () => new Set(state.hidden);
const rank = (list, x) => { const i = list.indexOf(x); return i < 0 ? list.length : i; };
/* the Category filter's key: things on sale by their kind, everything else by its type */
const tkey = (it) => (it.type === "product" ? "product:" + (it.cat || "Other") : it.type === "tickets-ev" ? "tickets" : it.type);
const AREAS = [["near", "Around Tokyo"], ["mine", "My areas"], ["all", "Everywhere"]];
const TAGS = { Calendar: "On your calendar", Todoist: "In Todoist", Maps: "In Google Maps", Tickets: "Tickets needed in advance" };
const PAGE = 24;
const H = 3600000, DAY = 86400000, JST = 9 * H;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

const $ = (s) => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem("tf3." + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("tf3." + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};
const state = {
  items: [], built: "", tab: "events", q: "", view: "all",
  types: store.get("types", {}), saved: store.get("saved", false), cal: store.get("cal", false),
  area: store.get("area", "near"), when: {}, hoods: store.get("hoods", []), hidden: store.get("hidden", []), showHidden: false,
  shown: {}, ticking: [], openId: "",
};

/* ── time, in Tokyo ─────────────────────────────────────────────────────── */
function ms(iso, endOfDay) {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(iso || "");
  if (!m) return NaN;
  const t = m[4] !== undefined;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], t ? +m[4] : endOfDay ? 23 : 0, t ? +m[5] : endOfDay ? 59 : 0, !t && endOfDay ? 59 : 0) - JST;
}
const timed = (iso) => /T\d\d:\d\d/.test(iso || "");
const tk = (t) => new Date(t + JST);                       /* read with getUTC* = Tokyo fields */
const dayIdx = (t) => Math.floor((t + JST) / DAY);
const fromIdx = (i) => i * DAY - JST;
function clock(d) { let h = d.getUTCHours(); const m = d.getUTCMinutes(), ap = h < 12 ? "AM" : "PM"; h = h % 12 || 12; return h + ":" + String(m).padStart(2, "0") + " " + ap; }
function fmt(t, withTime) {
  const d = tk(t), y = tk(Date.now()).getUTCFullYear();
  const s = WD[d.getUTCDay()] + ", " + MON[d.getUTCMonth()] + " " + d.getUTCDate() + (d.getUTCFullYear() !== y ? ", " + d.getUTCFullYear() : "");
  return withTime ? s + ", at " + clock(d) : s;
}
function fmtLong(t, withTime) {
  const d = tk(t);
  return WDAY[d.getUTCDay()] + ", " + MONTH[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + d.getUTCFullYear() + (withTime ? ", " + clock(d) : "");
}
function dayLabel(i, today) {
  const d = tk(fromIdx(i));
  const s = WDAY[d.getUTCDay()] + ", " + MON[d.getUTCMonth()] + " " + d.getUTCDate();
  return i === today ? "Today · " + s : i === today + 1 ? "Tomorrow · " + s : s;
}

/* the window that matters now: the running one ending first, else the next, else the last that ended */
/* the tab whose words and timing a card follows: a ticket card is in Events but counts by its sale */
const cfg = (it) => (it.type === "tickets" ? TABS.tickets : TABS[it.tab] || TABS.events);
function when(it, now) {
  if (it.type === "tickets" && it.sale) {
    const s = ms(it.sale.opens, false);
    const lastOcc = (it.occ || []).slice(-1)[0];
    const byIso = it.sale.by || it.first || ((it.occ || [])[0] || {}).start || "";
    const e = byIso ? ms(byIso, true) : lastOcc ? ms(lastOcc.end, true) : s + 30 * DAY;
    const gone = it.sale.state === "sold_out" || it.sale.state === "over";
    return { s, e: gone ? Math.min(e, now - 1) : e, st: timed(it.sale.opens), et: timed(byIso), gone };
  }
  const os = (it.occ || []).map((o) => ({ s: ms(o.start, false), e: ms(o.end || o.start, true), st: timed(o.start), et: timed(o.end) }))
    .filter((o) => !isNaN(o.s));
  if (!os.length) return null;
  const run = os.filter((o) => o.s <= now && now <= o.e).sort((a, b) => a.e - b.e)[0];
  if (run) return run;
  const next = os.filter((o) => o.s > now).sort((a, b) => a.s - b.s)[0];
  return next || os.sort((a, b) => b.e - a.e)[0];
}
function status(it, w, now) {
  if (!w) return it.unsure ? "tbd" : "undated";        /* a save with no date yet: Date to Be Confirmed */
  if (it.unsure) return "tbd";
  if (w.e < now || w.gone) return "ended";
  return w.s <= now ? "live" : "upcoming";
}
function calendar(now) {
  const today = dayIdx(now);
  const wd = (tk(now).getUTCDay() + 6) % 7;                  /* Monday 0 */
  const weekEnd = today + 6 - wd, nextWeekEnd = weekEnd + 7;
  const d = tk(now);
  const monthEnd = dayIdx(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1) - JST) - 1;
  const nextMonthEnd = dayIdx(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 1) - JST) - 1;
  return { today, weekEnd, nextWeekEnd, monthEnd, nextMonthEnd };
}
/* "Ends ..." buckets inside Happening Now (Leek Duck's) */
function endBucket(i, c) {
  if (i <= c.today) return [0, "today"];
  if (i === c.today + 1) return [1, "tomorrow"];
  if (i <= c.weekEnd) return [2, "this week"];
  if (i <= c.nextWeekEnd) return [3, "next week"];
  if (i <= c.monthEnd) return [4, "later this month"];
  if (i <= c.nextMonthEnd) return [5, "next month"];
  return [6, "later"];
}
/* the upcoming sections, by first day */
function startSection(i, c) {
  if (i <= c.today) return "today";
  if (i <= c.weekEnd) return "week";
  if (i <= c.nextWeekEnd) return "nextweek";
  if (i <= c.monthEnd) return "month";
  if (i <= c.nextMonthEnd) return "nextmonth";
  return "later";
}
const UP_NAMES = { today: "Today", week: "This Week", nextweek: "Next Week", month: "This Month", nextmonth: "Next Month", later: "Later" };
function countdown(target, now) {
  let left = Math.max(0, target - now);
  const d = Math.floor(left / DAY); left -= d * DAY;
  const h = Math.floor(left / H); left -= h * H;
  const m = Math.floor(left / 60000);
  return [[d, d === 1 ? "day" : "days"], [h, h === 1 ? "hour" : "hours"], [m, "min"]];
}

/* ── DOM helpers ────────────────────────────────────────────────────────── */
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}
function safeHref(a, url) {
  if (typeof url === "string" && /^https:\/\//.test(url)) { a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer"; }
  return a;
}
const ICON = {
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 15h18M8 4v16M16 4v16"/>',
  ticket: '<path d="M3 8a2 2 0 0 0 0 4a2 2 0 0 1 0 4v2h18v-2a2 2 0 0 1 0-4a2 2 0 0 1 0-4V6H3z"/><path d="M14 6v12"/>',
  bag: '<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
  store: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6M3 10h18M9 20v-6h6v6"/>',
  pin: '<path d="M12 21s-7-6.1-7-11.5A7 7 0 0 1 19 9.5C19 14.9 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  ball: '<circle cx="12" cy="12" r="9"/><path d="M3 12h6M15 12h6"/><circle cx="12" cy="12" r="3"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M3 9h18v3H3zM12 9v11M12 9c-2-4-6-4-6-1s6 1 6 1zm0 0c2-4 6-4 6-1s-6 1-6 1z"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M12 13v5M9.5 15.5h5"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="m8.2 10.8 7.6-3.6M8.2 13.2l7.6 3.6"/>',
};
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = ICON[name] || ICON.film;                    /* our own constant markup, never data */
  return s;
}
function iconOf(it) {
  if (it.type === "tickets") return "ticket";
  if (it.type === "shop") return "store";
  if (it.type === "place") return "pin";
  if (it.type === "drop" || it.type === "product") return "bag";
  if (it.type === "go-code") return "gift";
  if (it.type === "go-medal" || it.type === "go-research") return "star";
  if ((it.type || "").startsWith("go-")) return "ball";
  return "film";
}
const tcolor = (it) => "var(--t-" + it.type + ", var(--t-event))";
function picture(it, cls) {
  if (it.gphoto) {                 /* the place's own photo on Google Maps (Dan, 2026-12-07); its picture as fallback */
    const img = el("img", cls); img.loading = "lazy"; img.decoding = "async"; img.alt = ""; img.referrerPolicy = "no-referrer";
    img.src = it.gphoto;
    img.addEventListener("error", () => { if (it.cover) img.src = it.cover; else img.replaceWith(picture(Object.assign({}, it, { gphoto: "" }), cls)); }, { once: true });
    return img;
  }
  if (it.cover) { const img = el("img", cls); img.loading = "lazy"; img.decoding = "async"; img.alt = ""; img.src = it.cover; return img; }
  const ph = el("span", "ph" + (cls ? " " + cls : "")); ph.append(icon(iconOf(it))); return ph;
}
function activate(node, it) {
  node.tabIndex = 0; node.setAttribute("role", "button");
  node.addEventListener("click", () => openDetail(it));
  node.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); openDetail(it); } });
}

/* ── the event card (one size) ──────────────────────────────────────────── */
function subline(it, w, st) {
  const T = cfg(it);
  if (st === "tbd") return "Date to be confirmed";
  if (it.type === "tickets") {
    if (w.gone) return it.sale.state === "sold_out" ? "Sold out" : "Sale over";
    if (st === "upcoming") return T.startW + ": " + fmt(w.s, w.st) + (it.sale.stated ? "" : " (date not given)");
    if (st === "ended") return "Ended: " + fmt(w.e, w.et);
    return it.sale.by || it.first ? T.endW + ": " + fmt(w.e, w.et) : "On sale now";
  }
  if (st === "ended") return it.tab === "shopping" ? "Dropped: " + fmt(w.s, w.st) + " · may still be on sale" : "Ended: " + fmt(w.e, w.et);
  if (st === "live") return it.open_end ? "Since: " + fmt(w.s, w.st) : T.endW + ": " + fmt(w.e, w.et);
  return T.startW + ": " + fmt(w.s, w.st);
}
function fillCountdown(box, it, w, st, now) {
  box.replaceChildren();
  const T = cfg(it);
  const timer = el("span", "countdown-timer");
  const word = (t) => { timer.classList.add("word"); timer.textContent = t; box.append(timer); };
  if (st === "undated") return word(it.tab === "places" ? (it.closed ? "Closed" : "Map") : "On sale");
  if (st === "tbd") { box.append(el("span", "countdown-text-type", T.startW + ":")); return word("TBD"); }
  if (st === "ended") {
    timer.classList.add("finished");
    timer.textContent = w.gone ? (it.sale.state === "sold_out" ? "Sold out" : "Closed") : it.tab === "shopping" ? "Dropped" : "Ended";
    box.append(timer); return;
  }
  if (st === "live" && it.open_end) return word("Now");
  box.append(el("span", "countdown-text-type", (st === "live" ? T.endW : T.startW) + ":"));
  for (const [n, u] of countdown(st === "live" ? w.e : w.s, now)) {
    const part = el("span"); part.append(el("span", "cd-num", String(n)), el("span", "cd-txt", " " + u)); timer.append(part);
  }
  box.append(timer);
}
function card(it, now) {
  const w = when(it, now), st = status(it, w, now);
  const item = el("div", "event-item" + (st === "ended" ? " ended" : ""));
  item.style.setProperty("--t", tcolor(it));
  const imgw = el("span", "event-img-wrapper"); imgw.append(picture(it));
  const tc = el("div", "event-text-container");
  const tx = el("div", "event-text");
  tx.append(el("span", "event-tag-badge", it.label || "Event"));
  tx.append(el("h2", "", it.code || it.title));
  tx.append(el("p", "", subline(it, w, st)));
  const bits = [];
  const p = (it.places || [])[0];
  if (p) bits.push((p.name_en || p.name) + ((it.places || []).length > 1 ? "  +" + (it.places.length - 1) + " more" : ""));
  else if (it.area === "online") bits.push("Online");
  if (it.going) bits.push(it.going + " going");
  if (it.code) bits.push(it.title);
  const pl = el("p", "place");
  if (it.saved && it.tab !== "places" && it.tab !== "pogo") pl.append(el("span", "saved-mark", "♥ "));
  pl.append(document.createTextNode(bits.join(" · ") || " "));
  tx.append(pl);
  const cd = el("div", "event-countdown-container");
  fillCountdown(cd, it, w, st, now);
  tc.append(tx, cd);
  item.append(imgw, tc);
  activate(item, it);
  state.ticking.push({ it, cd, st });
  return item;
}

/* ── a thing on sale: its picture, name and price, and × to take it off the list (Dan, 2026-12-07) ── */
function saleTile(it) {
  const t = el("div", "tile sale");
  t.style.setProperty("--t", tcolor(it));
  const top = el("div", "tile-img"); top.append(picture(it));
  const off = state.hidden.includes(it.id);
  const x = el("button", "tile-x", off ? "↺" : "×");
  x.title = off ? "Put back" : "Remove from the list"; x.setAttribute("aria-label", x.title);
  x.addEventListener("click", (ev) => {
    ev.stopPropagation();
    state.hidden = off ? state.hidden.filter((h) => h !== it.id) : state.hidden.concat(it.id);
    store.set("hidden", state.hidden); render();
  });
  top.append(x);
  const body = el("div", "tile-body");
  const item = (it.items || [])[0];
  body.append(el("h3", "", it.title), el("span", "tile-price", item && item.price ? item.price : ""));
  t.append(top, body);
  activate(t, it);
  return t;
}

/* ── a save: its picture, its card's name, what became of it; a tap opens its card (Dan, 2026-12-07) ── */
/* ── the tile (equal tiles in a grid: places, shops, things on sale) ───── */
function tile(it) {
  const t = el("div", "tile");
  t.style.setProperty("--t", tcolor(it));
  const top = el("div", "tile-img"); top.append(picture(it), el("span", "event-tag-badge", it.label));
  const body = el("div", "tile-body");
  body.append(el("h3", "", it.title));
  const p = (it.places || [])[0];
  const item = (it.items || [])[0];
  body.append(el("p", "", it.note || it.about || (p ? (p.name_en || p.name) : "") || ""));
  const foot = el("div", "tile-foot");
  if (it.tab === "places") foot.append(el("span", "", p ? (p.name_en || p.name) : ""), el("span", "", it.closed ? "Closed" : "Map"));
  else foot.append(el("span", "", item ? item.name : (p ? (p.name_en || p.name) : "On sale")), el("span", "", item && item.price ? item.price : "On sale"));
  body.append(foot);
  t.append(top, body);
  activate(t, it);
  return t;
}

/* ── the promo-code card ────────────────────────────────────────────────── */
async function copyText(text, btn) {
  try { await navigator.clipboard.writeText(text); btn.title = "Copied"; } catch (e) { btn.title = "Copy failed"; }
}
function promo(it, now) {
  const c = el("div", "promo");
  const head = el("div", "promo-head");
  head.append(el("h3", "", it.title));
  const line = el("div", "promo-line");
  const box = el("div", "promo-code");
  box.append(el("code", "", it.code));
  const cp = el("button", "icon-btn"); cp.title = "Copy code"; cp.setAttribute("aria-label", "Copy code"); cp.append(icon("copy"));
  cp.addEventListener("click", (ev) => { ev.stopPropagation(); copyText(it.code, cp); });
  line.append(box, cp);         /* the copy button right of the code box; no gift button (Dan, 2026-12-07) */
  head.append(line);
  c.append(head);              /* only the title and the copy box (Dan, 2026-12-07) */
  activate(c, it);
  return c;
}

/* ── the detail (Leek Duck's event page) ────────────────────────────────── */
function section(title, ...kids) { const d = el("section", "d-section"); d.append(el("h2", "", title), ...kids); return d; }
function row(left, right) { const r = el("div", "d-row"); r.append(left instanceof Node ? left : el("span", "", left), el("span", "", right || "")); return r; }
function icsText(it, w) {
  const z = (t) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const day = (t) => { const d = tk(t); return "" + d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0"); };
  const esc = (s) => String(s || "").replace(/[\\;,]/g, (m) => "\\" + m).replace(/\n/g, "\\n");
  const p = (it.places || [])[0];
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Toky-oh//EN", "BEGIN:VEVENT", "UID:" + it.id + "@tokyofinds", "DTSTAMP:" + z(Date.now())];
  if (w.st || w.et) lines.push("DTSTART:" + z(w.s), "DTEND:" + z(Math.max(w.e, w.s + H)));
  else lines.push("DTSTART;VALUE=DATE:" + day(w.s), "DTEND;VALUE=DATE:" + day(w.e + 1000));
  lines.push("SUMMARY:" + esc(it.code ? "Redeem " + it.code : it.title));
  if (p) lines.push("LOCATION:" + esc(p.name_en || p.name));
  const url = (it.links && (it.links.web || it.links.reel)) || "";
  if (url) lines.push("URL:" + url);
  if (it.note) lines.push("DESCRIPTION:" + esc(it.note));
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.join("\r\n");
}
function shareUrl(it) { return location.origin + location.pathname + "#" + it.tab + "/" + it.id; }
function openDetail(it) {
  if (location.hash !== "#" + it.tab + "/" + it.id) history.replaceState(null, "", "#" + it.tab + "/" + it.id);
  detail(it);
}
function detail(it) {
  const now = Date.now(), w = when(it, now), st = status(it, w, now);
  state.openId = it.id;
  const box = $("#detail");
  box.replaceChildren();
  const hero = el("div", "d-hero"); hero.style.setProperty("--t", tcolor(it)); hero.append(picture(it)); box.append(hero);
  if (it.gphoto) box.append(el("p", "d-photo-by", "Photo" + (it.gphoto_by ? ": " + it.gphoto_by : "") + " · Google Maps"));
  const b = el("div", "d-body"); b.style.setProperty("--t", tcolor(it));
  const h = el("h1", "", it.code ? it.code : it.title); h.id = "d-title"; b.append(h);
  b.append(el("span", "type-pill", it.label || "Event"));
  for (const s of [it.code ? it.title : "", it.full && it.full !== it.title ? it.full : "", it.brand]) if (s) b.append(el("p", "d-sub", s));
  if (w && st !== "undated") {
    const wb = el("div", "d-when"), times = el("div", "times");
    const add = (k, v, withTime) => { const r = el("div", "row"); r.append(el("span", "k", k)); const val = el("span", "v", v); if (withTime) val.append(el("small", "", "Tokyo time")); r.append(val); times.append(r); };
    if (it.type === "tickets") {
      add("Sale opens", fmtLong(w.s, w.st) + (it.sale.stated ? "" : " (the page gives no date)"), w.st);
      if (it.sale.by || it.first) add("Buy by", fmtLong(w.e, w.et), w.et);
    } else if (it.unsure) {
      add("Date", "To be confirmed (only the reel hinted at " + fmt(w.s, false) + ")");
    } else {
      add("Starts", fmtLong(w.s, w.st), w.st);
      if (!it.open_end) add(it.type === "go-code" ? "Expires" : "Ends", fmtLong(w.e, w.et), w.et);
    }
    const acts = el("div", "d-actions");
    if (!it.unsure && st !== "ended") {
      const cal = el("button", "btn primary"); cal.append(icon("cal"), document.createTextNode("Add to calendar"));
      cal.addEventListener("click", () => {
        const url = URL.createObjectURL(new Blob([icsText(it, w)], { type: "text/calendar" }));
        const a = el("a"); a.href = url; a.download = ((it.code || it.title).replace(/[^\w\- ]+/g, "").slice(0, 40).trim() || "event") + ".ics";
        document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
      });
      acts.append(cal);
    }
    const sh = el("button", "btn"); sh.append(icon("share"), document.createTextNode("Share"));
    sh.addEventListener("click", async () => {
      const url = shareUrl(it);
      try { if (navigator.share) { await navigator.share({ title: it.title, url }); return; } } catch (e) { return; }
      try { await navigator.clipboard.writeText(url); sh.lastChild.textContent = "Link copied"; } catch (e) { sh.lastChild.textContent = "Copy failed"; }
    });
    acts.append(sh);
    wb.append(times, acts);
    const cd = el("div", "d-count event-countdown-container"); fillCountdown(cd, it, w, st, now);
    b.append(wb, cd);
  }
  const tags = el("div", "d-tags");
  (it.tags || []).forEach((t) => tags.append(el("span", "", TAGS[t] || t)));
  if (it.tab !== "pogo" && it.tab !== "places") tags.append(el("span", "", it.saved ? "♥ From your saves" : "Found automatically"));
  if (tags.childElementCount) b.append(tags);
  if (it.code) {
    const c = el("div", "promo-code"); c.append(el("code", "", it.code));
    const cp = el("button", "btn", "Copy"); cp.addEventListener("click", () => copyText(it.code, cp).then(() => { cp.textContent = "Copied"; }));
    c.append(cp);
    b.append(section("Promo Code", c));
  }
  const about = [];
  if (it.note) about.push(el("p", "", it.note));
  if ((it.bullets || []).length) { const ul = el("ul"); it.bullets.forEach((x) => ul.append(el("li", "", x))); about.push(ul); }
  if (it.about) about.push(el("p", "", it.about));
  if (about.length) b.append(section("About", ...about));
  if ((it.parts || []).length > 1) { const ul = el("ul"); it.parts.forEach((x) => ul.append(el("li", "", x))); b.append(section("Includes", ul)); }
  const span = (o) => fmt(ms(o.start), timed(o.start)) + (o.end && o.end.slice(0, 10) !== o.start.slice(0, 10) ? " – " + fmt(ms(o.end, true), timed(o.end)) : (timed(o.end) ? " – " + clock(tk(ms(o.end))) : ""));
  if ((it.occ || []).length > 1 && it.type !== "tickets") {
    const rows = el("div"); it.occ.forEach((o) => rows.append(row(span(o), o.label))); b.append(section("Dates", rows));
  }
  if (it.type === "tickets" && (it.occ || []).length) {
    const rows = el("div"); it.occ.forEach((o) => rows.append(row(span(o), o.label))); b.append(section("Event Days", rows));
  }
  if ((it.places || []).length) {
    const rows = el("div");
    for (const p of it.places) {
      const left = el("span"); left.append(safeHref(el("a", "", p.name_en || p.name), p.map));
      if (p.name_en && p.name && p.name !== p.name_en) left.append(el("small", "", p.name));
      if (p.address) left.append(el("small", "", p.address));
      rows.append(row(left, p.map ? "Map" : ""));
    }
    b.append(section(it.places.length > 1 ? "Places" : "Place", rows));
  }
  if ((it.items || []).length) { const rows = el("div"); it.items.forEach((i) => rows.append(row(i.name, i.price))); b.append(section("Items", rows)); }
  b.append(el("hr", "d-rule"));
  const links = el("div", "d-links");
  const L = it.links || {};
  if (it.code && L.web) links.append(safeHref(el("a", "btn primary", "Redeem"), L.web));
  else if (L.reel) links.append(safeHref(el("a", "btn primary", "Open reel"), L.reel));
  if (L.web && !it.code) links.append(safeHref(el("a", "btn" + (L.reel ? "" : " primary"), it.type === "tickets" ? "Ticket page" : "Open page"), L.web));
  const p0 = (it.places || [])[0];
  if (p0 && p0.map) links.append(safeHref(el("a", "btn", "Map"), p0.map));
  if (it.event) { const ev = state.items.find((x) => x.id === it.event); if (ev) { const go = el("button", "btn", "The event"); go.addEventListener("click", () => openDetail(ev)); links.append(go); } }
  if (links.childElementCount) b.append(links);
  box.append(b);
  $("#sheet").hidden = false;
  document.body.style.overflow = "hidden";
  $("#sheet .panel").scrollTop = 0;
  $("#sheet .close").focus();
}
function closeDetail() {
  $("#sheet").hidden = true; document.body.style.overflow = ""; state.openId = "";
  if (location.hash.includes("/")) history.replaceState(null, "", "#" + state.tab);
}

/* ── filters ────────────────────────────────────────────────────────────── */
function matches(it, q) {
  if (!q) return true;
  const hay = [it.title, it.full, it.brand, ...(it.parts || []), it.note, it.about, it.code, it.label,
    ...(it.places || []).flatMap((p) => [p.name, p.name_en, p.address]), ...(it.items || []).map((i) => i.name)].join(" ").toLowerCase();
  return q.split(/\s+/).every((w) => hay.includes(w));
}
function areaOk(it) {
  if (!TABS[it.tab].area || state.area === "all") return true;
  if (state.area === "mine") return it.area === "mine" || it.area === "online";
  return it.area !== "far";
}
/* the precise areas (Harajuku, Shibuya ...; Dan, 2026-12-07), any of those picked */
function hoodOk(it) { return !state.hoods.length || !(TABS[state.tab].filters || []).includes("area") || state.hoods.includes(it.hood); }
function visible(it, now) {
  const w = when(it, now);
  return !(status(it, w, now) === "ended" && now - w.e > (cfg(it).keep || 2) * DAY);
}
function inTab(tab, now) {
  if (TABS[tab] && TABS[tab].map) return state.items.filter((it) => it.ll && it.tab !== "pogo" && visible(it, now));
  return state.items.filter((it) => it.tab === tab && visible(it, now));
}

/* ── sections ───────────────────────────────────────────────────────────── */
/* a section: {id, title, n, parts: [{key, title, rows, kind: cards | tiles | promo}]} */
function sectionsFor(rows, now) {
  const tab = state.tab, T = TABS[tab], c = calendar(now), out = [];
  if (T.byCategory) {
    const cats = [...new Set(rows.map((it) => it.label))].sort((a, b) => CATEGORY_ORDER.indexOf(a) - CATEGORY_ORDER.indexOf(b));
    for (const cat of cats) {
      const g = rows.filter((it) => it.label === cat).sort((x, y) => (y.area === "mine") - (x.area === "mine") || x.title.localeCompare(y.title));
      out.push({ id: "s-" + cat.replace(/\W+/g, "-").toLowerCase(), title: cat, n: g.length, parts: [{ key: cat, rows: g, kind: "tiles" }] });
    }
    return out;
  }
  const live = [], up = [], tbd = [], ended = [], undated = [], codes = [], todo = [];
  for (const it of rows) {
    if (it.code) { codes.push(it); continue; }
    if (tab === "pogo" && TODO_TYPES.has(it.type) && status(it, when(it, now), now) !== "ended") { todo.push(it); continue; }
    const w = when(it, now), st = status(it, w, now);
    ({ live, upcoming: up, tbd, ended, undated })[st].push({ it, w });
  }
  const showLive = state.view !== "upcoming", showUp = state.view !== "live";
  const liveSecs = [], upSecs = [];
  if (showLive && codes.length) liveSecs.push({ id: "s-codes", title: "Promo Codes", n: codes.length, parts: [{ key: "codes", rows: codes, kind: "promo" }] });
  if (todo.length) liveSecs.push({ id: "s-todo", title: "Limited & In Person", n: todo.length, parts: [{ key: "todo", kind: "cards",
    rows: todo.sort((a, b) => when(a, now).e - when(b, now).e) }] });
  if (showLive && (live.length || (ended.length && !T.closed))) {
    const parts = [];
    if (ended.length && !T.closed) parts.push({ key: "ended", title: "Recently ended", rows: ended.sort((a, b) => b.w.e - a.w.e).map((x) => x.it), kind: "cards" });
    const buckets = {};
    for (const x of live) {
      const [i, name] = x.it.open_end ? [9, "ongoing"] : endBucket(dayIdx(x.w.e), c);
      (buckets[i] = buckets[i] || { name, rows: [] }).rows.push(x);
    }
    Object.keys(buckets).sort((a, b) => a - b).forEach((i) => {
      const g = buckets[i];
      parts.push({ key: "now" + i, title: g.name === "ongoing" ? "Ongoing" : T.endW + " " + g.name, kind: "cards",
        rows: g.rows.sort((a, b) => (a.w.e - b.w.e) || (b.it.saved - a.it.saved)).map((x) => x.it) });
    });
    liveSecs.push({ id: "s-now", title: T.live, n: live.length + (T.closed ? 0 : ended.length), parts });
  }
  let shopSec = null;
  if (showLive && undated.length && T.undated && T.shopCats) {
    const by = {};
    for (const x of undated) (by[x.it.cat || "Other"] = by[x.it.cat || "Other"] || []).push(x.it);
    const parts = Object.keys(by).sort((a, b) => rank(PRODUCT_ORDER, a) - rank(PRODUCT_ORDER, b)).map((cat) => ({
      key: "cat-" + cat, title: cat, kind: "tiles3",
      rows: by[cat].sort((a, b) => (b.saved - a.saved) || (b.added - a.added)) }));
    shopSec = { id: "s-available", title: T.undated, n: undated.length, parts };
  } else if (showLive && undated.length && T.undated) {
    liveSecs.push({ id: "s-available", title: T.undated, n: undated.length, parts: [{ key: "available", rows: undated.map((x) => x.it).sort((a, b) => (b.saved - a.saved) || (b.added - a.added)), kind: "tiles" }] });
  }
  if (showUp) {
    const secs = {};
    for (const x of up) { const k = startSection(dayIdx(x.w.s), c); (secs[k] = secs[k] || []).push(x); }
    for (const k of ["today", "week", "nextweek", "month", "nextmonth", "later"]) {
      const g = secs[k];
      if (!g) continue;
      g.sort((a, b) => (a.w.s - b.w.s) || (b.it.saved - a.it.saved));
      const parts = [], seen = {};
      for (const x of g) {
        const i = dayIdx(x.w.s);
        let key, title;
        if (k === "today" || k === "week" || k === "nextweek") { key = "d" + i; title = dayLabel(i, c.today); }
        else if (k === "month" || k === "nextmonth") {
          const wk = i - ((tk(fromIdx(i)).getUTCDay() + 6) % 7);
          const from = Math.max(wk, k === "nextmonth" ? c.monthEnd + 1 : c.today);   /* a week split by the month: its own part */
          key = "w" + wk; title = "Week of " + fmt(fromIdx(from), false);
        } else { const d = tk(x.w.s); key = "m" + d.getUTCFullYear() + "-" + d.getUTCMonth(); title = MONTH[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
        if (!seen[key]) { seen[key] = { key: k + key, title, rows: [], kind: "cards" }; parts.push(seen[key]); }
        seen[key].rows.push(x.it);
      }
      upSecs.push({ id: "s-" + k, title: T.up(UP_NAMES[k]), n: g.length, parts });
    }
    if (tbd.length) upSecs.push({ id: "s-tbd", title: "Date to Be Confirmed", n: tbd.length, parts: [{ key: "tbd", rows: tbd.map((x) => x.it).sort((a, b) => b.saved - a.saved), kind: "cards" }] });
  }
  out.push(...(T.upFirst ? upSecs.concat(liveSecs) : liveSecs.concat(upSecs)));
  if (T.closed && showLive && ended.length) {
    out.push({ id: "s-closed", title: T.closed, n: ended.length, parts: [{ key: "closed", rows: ended.sort((a, b) => b.w.e - a.w.e).map((x) => x.it), kind: "cards" }] });
  }
  if (shopSec) out.push(shopSec);
  return out;
}

function renderPart(list, part, now) {
  if (part.title) { const h = el("h5", "event-section-divider", part.title); h.append(el("span", "", String(part.rows.length))); list.append(h); }
  const tiles = part.kind.startsWith("tiles");
  const grid = el("div", part.kind === "tiles3" ? "tile-grid three" : tiles ? "tile-grid" : part.kind === "promo" ? "promo-grid" : "card-grid");
  const key = state.tab + ":" + part.key;
  const n = state.shown[key] || (tiles ? PAGE * 2 : PAGE);
  part.rows.slice(0, n).forEach((it) => grid.append(part.kind === "tiles3" ? saleTile(it) : tiles ? tile(it) : part.kind === "promo" ? promo(it, now) : card(it, now)));
  if (part.rows.length > n) {
    const more = el("button", "more", "Show " + Math.min(PAGE * 2, part.rows.length - n) + " more of " + (part.rows.length - n));
    more.addEventListener("click", () => { state.shown[key] = n + PAGE * 2; render(); });
    grid.append(more);
  }
  list.append(grid);
}

function render() {
  const now = Date.now(), tab = state.tab, T = TABS[tab];
  state.ticking = [];
  document.title = T.title + " · Toky-oh!";
  $("#page-title").textContent = T.title;
  document.querySelectorAll(".site-nav a").forEach((a) => {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    let c = a.querySelector("span"); if (!c) { c = el("span"); a.append(c); }
    c.textContent = inTab(a.dataset.tab, now).filter((it) => areaOk(it) && status(it, when(it, now), now) !== "ended").length;
  });
  const q = state.q.trim().toLowerCase();
  const base = inTab(tab, now).filter((it) => matches(it, q) && (!state.saved || it.saved) && (!state.cal || onCal(it)) && areaOk(it) && hoodOk(it) &&
    (state.showHidden ? state.hidden.includes(it.id) : !state.hidden.includes(it.id)));
  const picked = new Set(state.types[tab] || []);
  const rows = base.filter((it) => !picked.size || picked.has(tkey(it)));
  filters(inTab(tab, now), base, rows);
  $("#mapbox").hidden = !T.map;
  $("#list").hidden = !!T.map;
  if (T.map) { const pw = new Set(state.when[tab] || []); whenOptions(mapWhen(rows, now), pw); drawMap(rows.filter((it) => !pw.size || pw.has(mapBucket(it, now))), now); return; }
  const all = sectionsFor(rows, now);
  const pickedWhen = new Set(state.when[tab] || []);
  const secs = all.filter((s) => T.byCategory || !pickedWhen.size || pickedWhen.has(s.id));
  whenOptions(all, pickedWhen);
  const list = $("#list");
  list.replaceChildren();
  if (!secs.length) {
    const e = el("div", "empty");
    e.append(el("strong", "", q ? "Nothing matches" : "Nothing here"), el("span", "", q ? "Try other words or another filter." : "Try another filter, or All."));
    list.append(e);
    return;
  }
  for (const s of secs) {
    const h = el("h2", "events-list-header", s.title); h.id = s.id; h.append(el("small", "", String(s.n)));
    list.append(h);
    s.parts.forEach((p) => renderPart(list, p, now));
  }
}

/* ── the Map tab (Dan, 2026-12-07): every card with a place, a dot in its category's colour ── */
function mapBucket(it, now) {
  const w = when(it, now), st = status(it, w, now);
  if (st === "undated") return "m-always";
  if (st === "live") return "m-now";
  if (st === "upcoming" && w.s - now < 7 * DAY) return "m-week";
  if (st === "upcoming" && w.s - now < 31 * DAY) return "m-month";
  return st === "upcoming" || st === "tbd" ? "m-later" : "m-now";
}
const MAP_WHEN = [["m-now", "Happening Now"], ["m-week", "Starts This Week"], ["m-month", "Starts This Month"], ["m-later", "Later"], ["m-always", "Places & Things on Sale"]];
function mapWhen(rows, now) {
  const n = {}; rows.forEach((it) => { const b = mapBucket(it, now); n[b] = (n[b] || 0) + 1; });
  return MAP_WHEN.filter(([id]) => n[id]).map(([id, title]) => ({ id, title, n: n[id] }));
}
let MAP = null, DOTS = null, LEAFLET = null;
function loadLeaflet() {
  if (LEAFLET) return LEAFLET;
  LEAFLET = new Promise((ok, bad) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "vendor/leaflet.css"; document.head.append(css);
    const js = document.createElement("script"); js.src = "vendor/leaflet.js"; js.onload = ok; js.onerror = bad; document.head.append(js);
  });
  return LEAFLET;
}
function colourOf(it) {
  const css = getComputedStyle(document.documentElement);
  return (css.getPropertyValue("--t-" + it.type) || css.getPropertyValue("--t-event")).trim() || "#3b82f6";
}
async function drawMap(rows, now) {
  await loadLeaflet();
  if (state.tab !== "map") return;
  const box = $("#mapbox");
  if (!MAP) {
    MAP = L.map(box, { zoomControl: true, attributionControl: true }).setView([35.6812, 139.7671], 12);
    /* OpenStreetMap's own tiles (CARTO's now want a key); they get the site's origin only, as OSM asks */
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, referrerPolicy: "origin", attribution: "© OpenStreetMap contributors",
    }).addTo(MAP);
    DOTS = L.layerGroup().addTo(MAP);
  }
  setTimeout(() => MAP.invalidateSize(), 0);
  DOTS.clearLayers();
  for (const it of rows) {
    const c = colourOf(it);
    const dot = L.circleMarker(it.ll, { radius: 7, color: "#fff", weight: 1.5, fillColor: c, fillOpacity: 0.95 });
    const pop = el("div", "map-pop");
    pop.append(el("span", "map-pop-type", it.label || ""), el("strong", "", it.title));
    const w = when(it, now), st = status(it, w, now);
    if (st !== "undated") pop.append(el("small", "", subline(it, w, st)));
    const p = (it.places || [])[0]; if (p) pop.append(el("small", "", p.name_en || p.name));
    const open = el("button", "btn primary", "Open"); open.type = "button";
    open.addEventListener("click", () => detail(it));
    pop.append(open);
    pop.querySelector(".map-pop-type").style.setProperty("--c", c);
    dot.bindPopup(pop, { maxWidth: 240 });
    DOTS.addLayer(dot);
  }
  /* no chip legend over the map (Dan, 2026-12-08: "the map filter needs to be a dropdown menu like all the other
     pages"): Filter > Category lists every kind with its dot colour */
  $("#map-count").textContent = rows.length + " on the map";
}

/* the Filter dropdown: location, category, saved only, keywords */
function option(type, name, label, checked, onChange, color, count) {
  const l = el("label", "fp-option");
  const i = el("input"); i.type = type; i.name = name; i.checked = checked;
  i.addEventListener("change", () => onChange(i.checked));
  l.append(i);
  if (color) { const dot = el("i"); dot.style.setProperty("--c", color); l.append(dot); }
  l.append(el("span", "", label));
  if (count !== undefined) l.append(el("b", "", String(count)));
  return l;
}
/* on one of Dan's Google calendars (the Events calendar or the pogo calendar) */
const onCal = (it) => (it.tags || []).includes("Calendar");
function filters(all, base, rows) {
  const tab = state.tab, T = TABS[tab], now = Date.now();
  const has = (f) => (T.filters || []).includes(f);      /* only the filters that fit this tab (Dan, 2026-12-07) */
  const picked = new Set(state.types[tab] || []);
  const area = $("#fp-area"), type = $("#fp-type"), more = $("#fp-more");
  $("#fp-q").hidden = !has("q");
  /* Location, one section: the scope as a row of pills, then the areas as chips with what is on there right now */
  area.hidden = !has("area");
  const ao = area.querySelector(".fp-options"); ao.replaceChildren();
  if (has("area")) {
    const scope = el("div", "fp-pills");
    for (const [a, label] of AREAS) {
      const b = el("button", "chip", label); b.type = "button"; b.setAttribute("aria-pressed", String(state.area === a));
      b.addEventListener("click", () => { state.area = a; store.set("area", a); render(); });
      scope.append(b);
    }
    ao.append(scope);
    const hn = new Map();
    all.filter((it) => areaOk(it) && it.hood && (!state.saved || it.saved) && (!state.cal || onCal(it))).forEach((it) => {
      const on = T.byCategory || status(it, when(it, now), now) === "live";
      hn.set(it.hood, (hn.get(it.hood) || 0) + (on ? 1 : 0));
    });
    state.hoods.forEach((h) => { if (!hn.has(h)) hn.set(h, 0); });
    if (hn.size > 1) {
      const box = el("div", "fp-pills fp-hoods");
      [...hn.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).forEach(([h, n]) => {
        const b = el("button", "chip", h); b.type = "button"; b.setAttribute("aria-pressed", String(state.hoods.includes(h)));
        if (n) b.append(el("b", "", String(n)));
        b.title = n ? n + " on now" : "Nothing on right now";
        b.addEventListener("click", () => {
          state.hoods = state.hoods.includes(h) ? state.hoods.filter((x) => x !== h) : state.hoods.concat(h);
          store.set("hoods", state.hoods); render();
        });
        box.append(b);
      });
      ao.append(box);
    }
  }
  const types = new Map();
  all.filter((it) => areaOk(it) && (!state.saved || it.saved) && (!state.cal || onCal(it))).forEach((it) => { const t = types.get(tkey(it)) || { label: it.label, n: 0, it }; t.n++; types.set(tkey(it), t); });
  const to = type.querySelector(".fp-options"); to.replaceChildren();
  type.hidden = !has("type") || types.size < 2;
  [...types.entries()].sort((a, b) => b[1].n - a[1].n).forEach(([k, t]) => {
    to.append(option("checkbox", "fp-type", t.label, picked.has(k), (on) => {
      on ? picked.add(k) : picked.delete(k);
      state.types[tab] = [...picked]; store.set("types", state.types); render();
    }, tcolor(t.it), t.n));
  });
  const mo = more.querySelector(".fp-options"); mo.replaceChildren();
  const calN = all.filter(onCal).length;
  const hidN = all.filter((it) => state.hidden.includes(it.id)).length;
  if (calN) mo.append(option("checkbox", "fp-cal", "📅 Only on my calendar", state.cal, (on) => { state.cal = on; store.set("cal", on); render(); }, "", calN));
  if (hidN || state.showHidden) mo.append(option("checkbox", "fp-hidden", "Show only what I removed", state.showHidden, (on) => { state.showHidden = on; render(); }, "", hidN));
  if (tab !== "pogo" && all.some((it) => !it.saved)) mo.append(option("checkbox", "fp-saved", "♥ Only my saves", state.saved, (on) => { state.saved = on; store.set("saved", on); render(); }));
  more.hidden = !has("more") || !mo.children.length;
  if ($("#q").value !== state.q) $("#q").value = state.q;
  /* the button says how many filters are on */
  const on = (has("area") && state.area !== "near" ? 1 : 0) + (picked.size ? 1 : 0) + (state.saved && !more.hidden ? 1 : 0) +
    (state.cal && calN ? 1 : 0) + (has("area") && state.hoods.length ? 1 : 0) + (state.showHidden ? 1 : 0) +
    (state.q.trim() ? 1 : 0) + ((state.when[tab] || []).length ? 1 : 0);
  const badge = $("#filter-count"); badge.hidden = !on; badge.textContent = String(on);
}
/* "When": the page's own sections (Happening Now, This Week, This Month ...), each with its count */
function whenOptions(all, picked) {
  const box = $("#fp-when"), T = TABS[state.tab];
  box.hidden = !(T.filters || []).includes("when") || all.length < 2;
  const o = box.querySelector(".fp-options"); o.replaceChildren();
  for (const s of all) {
    o.append(option("checkbox", "fp-when", s.title, picked.has(s.id), (on) => {
      on ? picked.add(s.id) : picked.delete(s.id);
      state.when[state.tab] = [...picked]; render();
    }, "", s.n));
  }
}
function openFilters(open) {
  $("#filter-panel").hidden = !open;
  $("#filter-btn").setAttribute("aria-expanded", String(open));
}

/* live countdowns every 20 s; a card that changed state redraws the list */
function tick() {
  if (!$("#sheet").hidden || document.hidden) return;
  const now = Date.now();
  for (const t of state.ticking) {
    const w = when(t.it, now), st = status(t.it, w, now);
    if (st !== t.st) { render(); return; }
    fillCountdown(t.cd, t.it, w, st, now);
  }
  stamp();
}
function stamp() {
  if (!state.built) return;
  const t = Date.parse(state.built);
  const d = tk(t);
  $("#updated").textContent = isNaN(t) ? "" : "Last updated " + MON[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + clock(d);
}
function route() {
  let [tab, id] = location.hash.slice(1).split("/");
  if (tab === "tickets") { tab = "events"; state.types.events = ["tickets"]; }
  const next = TABS[tab] && TABS[tab].nav !== false ? tab : "events";
  if (next !== state.tab) { state.tab = next; window.scrollTo(0, 0); }
  render();
  if (id) { const it = state.items.find((x) => x.id === id); if (it) detail(it); }
  else if (!$("#sheet").hidden) { $("#sheet").hidden = true; document.body.style.overflow = ""; }
}
async function load(first) {
  try {
    const r = await fetch("data.json", { cache: "no-cache" });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    const changed = d.built !== state.built;
    state.items = Array.isArray(d.items) ? d.items : [];
    state.built = d.built || "";
    stamp();
    if (first) route(); else if (changed && $("#sheet").hidden) render();
  } catch (e) {
    if (!state.items.length) $("#updated").textContent = "Could not load the list. Pull to refresh.";
  }
}

$("#filter-btn").addEventListener("click", (ev) => { ev.stopPropagation(); openFilters($("#filter-panel").hidden); });
$("#filter-panel").addEventListener("click", (ev) => ev.stopPropagation());
document.addEventListener("click", () => openFilters(false));
$("#fp-done").addEventListener("click", () => openFilters(false));
$("#fp-reset").addEventListener("click", () => {
  state.types[state.tab] = []; state.saved = false; state.cal = false; state.area = "near"; state.q = ""; state.when[state.tab] = [];
  state.hoods = []; state.showHidden = false;
  store.set("types", state.types); store.set("saved", false); store.set("cal", false); store.set("area", "near"); store.set("hoods", []); render();
});
let typing;
$("#q").addEventListener("input", (ev) => { clearTimeout(typing); typing = setTimeout(() => { state.q = ev.target.value; render(); }, 120); });
$("#sheet").addEventListener("click", (ev) => { if (ev.target.closest("[data-close]")) closeDetail(); });
document.addEventListener("keydown", (ev) => { if (ev.key !== "Escape") return; if (!$("#sheet").hidden) closeDetail(); else openFilters(false); });
window.addEventListener("hashchange", route);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { load(false); tick(); } });
window.addEventListener("scroll", () => { $("#top").hidden = window.scrollY < 900; }, { passive: true });
$("#top").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
setInterval(tick, 20000);
setInterval(() => load(false), 5 * 60000);
state.tab = TABS[location.hash.slice(1).split("/")[0]] ? location.hash.slice(1).split("/")[0] : "events";
load(true);
