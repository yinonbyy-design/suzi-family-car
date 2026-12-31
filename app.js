"use strict";
/* שריון סוזי וצ׳רי — גרסה עצמאית ל-GitHub Pages + Supabase */
const CFG = window.SUZI_CONFIG || {};
const PARTICIPANTS = ["אבא", "אמא", "רננה", "אלישיב", "איתי", "ינון"];
const UNCHARGED = new Set(["אבא", "אמא"]);
const PRICE_PER_KM = 0.5;
const HOME = { label: "הרימון 6, נריה", lat: 31.9556897, lon: 35.1249119 };
const hasDb = Boolean(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
/* ---------- לוגיקת רכבים, חפיפות וחיובים (טהורה, נבדקת ב-Node) ---------- */
const CARS = {
  chery: { id: "chery", name: "צ׳רי", icon: "🚙" },
  suzi: { id: "suzi", name: "סוזי", icon: "🚗" },
};
function carOf(r) { return r && r.car === "chery" ? "chery" : "suzi"; }
function carName(car) { return CARS[car] ? CARS[car].name : "סוזי"; }
function timesOverlap(aStart, aEnd, bStart, bEnd) {
  return new Date(aStart) < new Date(bEnd) && new Date(aEnd) > new Date(bStart);
}
function findConflictIn(list, starts, ends, excludeId, car) {
  return list.find((r) =>
    String(r.id) !== String(excludeId)
    && carOf(r) === car
    && timesOverlap(starts, ends, r.starts_at, r.ends_at)) || null;
}
function overlappingOtherCar(r, list) {
  return list.filter((x) => String(x.id) !== String(r.id)
    && carOf(x) !== carOf(r)
    && timesOverlap(r.starts_at, r.ends_at, x.starts_at, x.ends_at));
}
function pairFor(r, list) {
  const others = overlappingOtherCar(r, list);
  if (!others.length) return null;
  const other = others[0];
  return carOf(r) === "suzi" ? { suzi: r, chery: other } : { suzi: other, chery: r };
}
function fuelCostOf(r) {
  return carOf(r) === "suzi" && r.km != null ? (+r.km) * PRICE_PER_KM : 0;
}
function nominalCost(car, participant, km, toll) {
  if (UNCHARGED.has(participant)) return 0;
  return (car === "suzi" ? km * PRICE_PER_KM : 0) + (toll || 0);
}
const round2 = (n) => Math.round(n * 100) / 100;
// חיובים שנובעים משריון אחד: דלק סוזי (מתחלק שווה בשווה אם צ׳רי נוסע במקביל) + אגרה לנהג.
function reservationCharges(r, list) {
  const entries = [];
  const push = (participant, amount, kind) => {
    if (amount > 0 && !UNCHARGED.has(participant)) {
      entries.push({ participant, amount: round2(amount), kind, sourceId: r.id, paid: Boolean(r.paid) });
    }
  };
  if (carOf(r) === "suzi") {
    const fuel = fuelCostOf(r);
    const cheryOverlaps = overlappingOtherCar(r, list);
    if (!cheryOverlaps.length) {
      push(r.participant, fuel, "fuel");
    } else {
      push(r.participant, fuel / 2, "fuel-share");
      const share = (fuel / 2) / cheryOverlaps.length;
      for (const c of cheryOverlaps) push(c.participant, share, "fuel-share");
    }
  }
  push(r.participant, +r.toll || 0, "toll");
  return entries;
}
function allCharges(list) {
  return list.flatMap((r) => reservationCharges(r, list));
}
function cardCharge(r, list) {
  const entries = allCharges(list).filter((e) => e.participant === r.participant
    && (String(e.sourceId) === String(r.id)
      || (carOf(r) === "chery" && list.some((x) => String(x.id) === String(e.sourceId)
        && carOf(x) === "suzi" && timesOverlap(r.starts_at, r.ends_at, x.starts_at, x.ends_at)))));
  const amount = round2(entries.reduce((s, e) => s + e.amount, 0));
  return { amount, paid: amount > 0 && entries.every((e) => e.paid) };
}
function loveBannerText(r, list) {
  const pair = pairFor(r, list);
  if (!pair) return "";
  const { suzi, chery } = pair;
  const fuel = fuelCostOf(suzi);
  const half = fuel / 2;
  const suziKm = +suzi.km || 0, cheryKm = +chery.km || 0;
  let who;
  if (cheryKm > suziKm) {
    who = `${chery.participant} לוקח/ת את הצ׳רי כי הוא/היא נוסע/ת יותר (${cheryKm.toFixed(1)} ק״מ מול ${suziKm.toFixed(1)} ק״מ), ו${suzi.participant} לוקח/ת את סוזי`;
  } else if (suziKm > cheryKm) {
    who = `${suzi.participant} לוקח/ת את הצ׳רי כי הוא/היא נוסע/ת יותר (${suziKm.toFixed(1)} ק״מ מול ${cheryKm.toFixed(1)} ק״מ), ו${chery.participant} לוקח/ת את סוזי`;
  } else {
    who = `הקילומטרים שווים (${suziKm.toFixed(1)} ק״מ), אז כל אחד נשאר ברכב ששריין: ${chery.participant} בצ׳רי ו${suzi.participant} בסוזי`;
  }
  let split;
  const suziFree = UNCHARGED.has(suzi.participant), cheryFree = UNCHARGED.has(chery.participant);
  if (suziFree && cheryFree) {
    split = "אבא ואמא לא מחויבים, אז אף אחד לא משלם על הדלק";
  } else if (suziFree) {
    split = `${suzi.participant} לא מחויב/ת, ו${chery.participant} משלם/ת רק את החצי שלו/ה: ${fmtMoney(half)}`;
  } else if (cheryFree) {
    split = `${chery.participant} לא מחויב/ת, ו${suzi.participant} משלם/ת רק את החצי שלו/ה: ${fmtMoney(half)}`;
  } else {
    split = `הדלק של סוזי (${fmtMoney(fuel)}) מתחלק שווה בשווה ביניכם: ${fmtMoney(half)} לכל אחד`;
  }
  return `נוסעים ביחד? ${who}. בצ׳רי הדלק בחינם, ו${split}.`;
}

/* SWAP-LOGIC-START */
// טקסט ההחלטה: מה יקרה אם מחליפים רכבים בין שני השריונים החופפים.
function swapDecisionText(r, list) {
  const pair = pairFor(r, list);
  if (!pair) return "";
  const { suzi, chery } = pair;
  const suziKm = +suzi.km || 0, cheryKm = +chery.km || 0;
  // אחרי ההחלפה: בעל שריון סוזי עובר לצ׳רי, בעל שריון צ׳רי עובר לסוזי,
  // והדלק מחושב לפי הקילומטרים של מי שייסע בסוזי אחרי ההחלפה.
  const fuelAfter = cheryKm * PRICE_PER_KM;
  const halfAfter = fuelAfter / 2;
  let split;
  if (UNCHARGED.has(suzi.participant) && UNCHARGED.has(chery.participant)) {
    split = "אבא ואמא לא מחויבים, אז אף אחד לא משלם על הדלק";
  } else if (UNCHARGED.has(chery.participant)) {
    split = `${chery.participant} לא מחויב/ת, ו${suzi.participant} משלם/ת רק את החצי שלו/ה: ${fmtMoney(halfAfter)}`;
  } else if (UNCHARGED.has(suzi.participant)) {
    split = `${suzi.participant} לא מחויב/ת, ו${chery.participant} משלם/ת רק את החצי שלו/ה: ${fmtMoney(halfAfter)}`;
  } else {
    split = `הדלק של סוזי (${fmtMoney(fuelAfter)}) יתחלק שווה בשווה ביניכם: ${fmtMoney(halfAfter)} לכל אחד`;
  }
  return `מה החלטתם? אם תחליפו רכבים: ${suzi.participant} ייקח/תיקח את הצ׳רי (${suziKm.toFixed(1)} ק״מ) ו${chery.participant} ייקח/תיקח את סוזי (${cheryKm.toFixed(1)} ק״מ), ו${split}. אם לא תחליפו, הכול נשאר כמו ששריינתם.`;
}
function isSwapRpcMissing(e) {
  return e && (e.status === 404 || /PGRST202|swap_cars|schema cache/i.test(e.body || e.message || ""));
}
const SWAP_MISSING_MSG = "החלפת הרכבים עדיין לא הותקנה במסד הנתונים: צריך להריץ את מיגרציית ה-SQL של החלפת הרכבים (swap_cars) ב-Supabase, ואז לנסות שוב. ההחלפה לא בוצעה.";
// זרימת ההחלפה, עם deps מוזרקים כדי שאפשר יהיה לבדוק ב-Node עם mock.
// deps: { requirePin(participant, opts), doSwap(pair), reload(), notify(msg) }
async function swapCarsFlow(pair, deps) {
  if (!pair) return false;
  const { suzi, chery } = pair;
  const owners = suzi.participant === chery.participant
    ? [suzi.participant] : [suzi.participant, chery.participant];
  for (let i = 0; i < owners.length; i++) {
    const owner = owners[i];
    const ok = await deps.requirePin(owner, {
      title: `החלפת רכבים — הקוד של ${owner}`,
      text: `כדי להחליף רכבים בין ${suzi.participant} ל${chery.participant} צריך את הסיסמאות של שניהם. הקישו את הקוד האישי של ${owner}${owners.length > 1 ? ` (${i + 1} מתוך ${owners.length})` : ""}.`,
      wrongMessage: `קוד שגוי. להחלפת רכבים צריך את הקוד האישי של ${owner}. ההחלפה לא בוצעה.`,
    });
    if (!ok) return false;
  }
  try {
    await deps.doSwap(pair);
  } catch (e) {
    if (isSwapRpcMissing(e)) deps.notify(SWAP_MISSING_MSG);
    else if (e && (e.status === 409 || /exclusion|overlap|conflict/i.test(e.body || e.message || ""))) {
      deps.notify("אי אפשר להחליף רכבים עכשיו כי ההחלפה מתנגשת עם שריון אחר של אותו רכב באותן שעות. דברו עם אבא כדי לתאם. ההחלפה לא בוצעה.");
    } else {
      deps.notify("החלפת הרכבים נכשלה. בדקו חיבור ונסו שוב. ההחלפה לא בוצעה.");
    }
    return false;
  }
  await deps.reload();
  deps.notify(`הרכבים הוחלפו: ${suzi.participant} נוסע/ת בצ׳רי ו${chery.participant} נוסע/ת בסוזי. הדלק של סוזי מתחלק שווה בשווה ביניכם, והחשבונות עודכנו.`);
  return true;
}
/* SWAP-LOGIC-END */

/* FEATURES-LOGIC-START */
/* ---------- החזרת רכב, מקומות שמורים (טהור) ---------- */
const FUEL_LEVELS = {
  full: "מלא", three_quarters: "שלושה רבעים", half: "חצי",
  quarter: "רבע", almost_empty: "כמעט ריק",
};
function returnInfoText(r) {
  if (!r || !r.returned_at) return "";
  const parts = [`הוחזר על ידי ${r.participant}`];
  if (r.fuel_level && FUEL_LEVELS[r.fuel_level]) parts.push(`דלק: ${FUEL_LEVELS[r.fuel_level]}`);
  if (r.is_clean === true) parts.push("נקי ✓");
  else if (r.is_clean === false) parts.push("לא נקי");
  if (r.key_location) parts.push(`מפתח: ${r.key_location}`);
  if (r.return_note) parts.push(r.return_note);
  return parts.join(" · ");
}
// כפתור החזרה: שריון שהתחיל ועומד להסתיים (עד 3 שעות לסיום) או שכבר הסתיים,
// או שכבר דווחה החזרה ואפשר לעדכן אותה.
function canReportReturn(r, now) {
  if (!r) return false;
  if (r.returned_at) return true;
  const t = (now instanceof Date ? now : new Date(now || Date.now())).getTime();
  return new Date(r.starts_at).getTime() <= t
    && new Date(r.ends_at).getTime() <= t + 3 * 3600 * 1000;
}
function lastReturnFor(car, list) {
  const returned = list.filter((r) => carOf(r) === car && r.returned_at);
  if (!returned.length) return null;
  return returned.sort((a, b) => new Date(b.returned_at) - new Date(a.returned_at))[0];
}
function buildReturnPatch(values, now) {
  if (!values || !FUEL_LEVELS[values.fuelLevel]) {
    return { ok: false, message: "בחרו כמה דלק נשאר ברכב." };
  }
  if (values.isClean !== true && values.isClean !== false) {
    return { ok: false, message: "סמנו אם הרכב נקי או לא." };
  }
  return {
    ok: true,
    patch: {
      returned_at: (now instanceof Date ? now : new Date(now || Date.now())).toISOString(),
      fuel_level: values.fuelLevel,
      is_clean: values.isClean,
      key_location: (values.keyLocation || "").trim() || null,
      return_note: (values.returnNote || "").trim() || null,
    },
  };
}
function savedPlaceChoice(place) {
  if (!place) return null;
  return {
    label: place.label, name: place.name || place.label,
    place: "", kind: "מקום שמור",
    lat: +place.lat, lon: +place.lon,
  };
}
/* FEATURES-LOGIC-END */



let reservations = [];
let savedPlaces = [];
let selectedParticipant = null;
let selectedCar = "chery"; // ברירת מחדל לשריון חדש: צ׳רי
let mode = "manual";
let viaHighway6 = false;
let chosenPlace = null;   // {label, lat, lon, kind}
let lastEstimate = null;  // {km, toll, oneWayKm, returnKm, roads, minutes, warning}
let editingId = null;     // id של שריון בעריכה, או null לשריון חדש
let editingOriginal = null; // עותק השריון המקורי בזמן עריכה

/* ---------- שכבת נתונים ---------- */
const LS_KEY = "suzi-reservations-local";
function lsLoad() { try { return JSON.parse(localStorage.getItem(LS_KEY) || "[]"); } catch { return []; } }
function lsSave() { localStorage.setItem(LS_KEY, JSON.stringify(reservations)); }

async function sbFetch(path, options = {}) {
  // Timeout so a blocked/slow connection (e.g. Samsung Internet tracking
  // protection) never leaves the app stuck on "טוען…"
  const controller = ("AbortController" in window) ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
  let res;
  try {
    res = await fetch(`${CFG.SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    signal: controller ? controller.signal : undefined,
    headers: {
      apikey: CFG.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${CFG.SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
      ...(options.headers || {}),
    },
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(`Supabase ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status; err.body = text;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

const LS_CACHE_KEY = "suzi-cache-v1";
function cacheSave() {
  try { localStorage.setItem(LS_CACHE_KEY, JSON.stringify({ reservations, savedPlaces })); } catch { /* לא קריטי */ }
}
function cacheLoad() {
  try {
    const c = JSON.parse(localStorage.getItem(LS_CACHE_KEY) || "null");
    if (c && Array.isArray(c.reservations)) reservations = c.reservations;
    if (c && Array.isArray(c.savedPlaces)) savedPlaces = c.savedPlaces;
  } catch { /* לא קריטי */ }
}
async function loadReservations() {
  if (hasDb) {
    reservations = await sbFetch("reservations?select=*&order=starts_at.asc");
  } else {
    reservations = lsLoad();
  }
  reservations.sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
  cacheSave();
}

async function insertReservation(rec) {
  if (hasDb) {
    const rows = await sbFetch("reservations", { method: "POST", body: JSON.stringify(rec) });
    return rows[0];
  }
  rec.id = "local-" + Date.now();
  reservations.push(rec); lsSave();
  return rec;
}

async function updateReservation(id, patch) {
  if (hasDb) await sbFetch(`reservations?id=eq.${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
  const r = reservations.find((x) => x.id === id);
  if (r) Object.assign(r, patch);
  if (!hasDb) lsSave();
}

async function deleteReservation(id) {
  if (hasDb) await sbFetch(`reservations?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  reservations = reservations.filter((x) => x.id !== id);
  if (!hasDb) lsSave();
}

/* ---------- מקומות שמורים: שכבת נתונים ---------- */
const LS_PLACES_KEY = "suzi-saved-places-local";
function lsPlacesLoad() { try { return JSON.parse(localStorage.getItem(LS_PLACES_KEY) || "[]"); } catch { return []; } }
function lsPlacesSave() { localStorage.setItem(LS_PLACES_KEY, JSON.stringify(savedPlaces)); }
function isSavedPlacesMissing(e) {
  return e && (e.status === 404 || /saved_places|relation|does not exist|PGRST/i.test(e.body || e.message || ""));
}
const SAVED_PLACES_MISSING_MSG = "טבלת המקומות השמורים עדיין לא הותקנה במסד הנתונים: צריך להריץ את מיגרציית ה-SQL של המקומות השמורים (saved_places) ב-Supabase.";
async function loadSavedPlaces() {
  if (hasDb) {
    savedPlaces = await sbFetch("saved_places?select=*&order=created_at.asc");
  } else {
    savedPlaces = lsPlacesLoad();
  }
  cacheSave();
  return savedPlaces;
}
async function insertSavedPlace(place) {
  if (hasDb) {
    const rows = await sbFetch("saved_places", { method: "POST", body: JSON.stringify(place) });
    savedPlaces.push(rows[0]);
    return rows[0];
  }
  const rec = { ...place, id: "local-place-" + Date.now(), created_at: new Date().toISOString() };
  savedPlaces.push(rec); lsPlacesSave();
  return rec;
}
async function deleteSavedPlace(id) {
  if (hasDb) await sbFetch(`saved_places?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
  savedPlaces = savedPlaces.filter((x) => String(x.id) !== String(id));
  if (!hasDb) lsPlacesSave();
}

/* ---------- עזרי תצוגה ---------- */
const $ = (id) => document.getElementById(id);
const fmtDate = (d) => new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long" }).format(d);
const fmtTime = (d) => new Intl.DateTimeFormat("he-IL", { hour: "2-digit", minute: "2-digit" }).format(d);
const fmtMoney = (n) => "₪" + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, "");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));


/* ---------- קוד אישי לכל בן משפחה ---------- */
// שריון חדש חופשי לכולם; עריכה ומחיקת שריון דורשות את הקוד האישי של בעל השריון.
// הקוד נבדק ב-Supabase דרך RPC (has_pin/set_pin/verify_pin) ונשמר שם כ-hash בלבד.
// כאן זוכרים רק מי כבר אומת בביקור הנוכחי (זיכרון בלבד, לא localStorage, ולא את הקוד עצמו).
const verifiedParticipants = new Set();

/* PIN-LOGIC-START */
const PIN_RE = /^[0-9]{4,10}$/;
function isValidPin(pin) { return typeof pin === "string" && PIN_RE.test(pin); }
function isPinRpcMissing(e) {
  return e && (e.status === 404 || /PGRST202|has_pin|set_pin|verify_pin|change_pin|participant_pins|schema cache/i.test(e.body || e.message || ""));
}
const PIN_MISSING_MSG = "מערכת הקוד האישי עדיין לא הותקנה במסד הנתונים: צריך להריץ את מיגרציית ה-SQL של הקודים האישיים ב-Supabase, ואז לנסות שוב. הפעולה לא בוצעה.";
// זרימת הקוד, עם api מוזרק כדי שאפשר יהיה לבדוק ב-Node עם mock.
// api: { has(p), set(p,pin), verify(p,pin), ask({title,text,confirm,error}) -> pin|null, notify(msg) }
// opts: { title, text, wrongMessage }
async function requirePinFlow(participant, opts, api, verified) {
  if (verified.has(participant)) return true;
  let has;
  try {
    has = await api.has(participant);
  } catch (e) {
    api.notify(isPinRpcMissing(e) ? PIN_MISSING_MSG
      : "לא הצלחנו לבדוק את הקוד האישי. בדקו חיבור ונסו שוב. הפעולה לא בוצעה.");
    return false;
  }
  if (!has) {
    // פעם ראשונה: בוחרים קוד, עם אימות חוזר במודאל.
    const pin = await api.ask({
      title: `בחירת קוד אישי ל${participant}`,
      text: `זו הפעם הראשונה של ${participant}. בחרו קוד אישי של 4–10 ספרות וזכרו אותו: רק איתו יהיה אפשר לערוך ולמחוק שריונים של ${participant}. שריון חדש אפשר לעשות לכולם בלי קוד.`,
      confirm: true, error: "",
    });
    if (pin == null) return false;
    if (!isValidPin(pin)) { api.notify("הקוד חייב להיות 4–10 ספרות. הפעולה לא בוצעה."); return false; }
    let created;
    try {
      created = await api.set(participant, pin);
    } catch (e) {
      api.notify(isPinRpcMissing(e) ? PIN_MISSING_MSG
        : "שמירת הקוד נכשלה. בדקו חיבור ונסו שוב. הפעולה לא בוצעה.");
      return false;
    }
    if (created) { verified.add(participant); return true; }
    // מישהו בחר קוד בינתיים: עוברים לבדיקת קוד רגילה.
    has = true;
  }
  // יש קוד: מבקשים אותו, עד 3 ניסיונות.
  let error = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const pin = await api.ask({
      title: opts.title,
      text: opts.text,
      confirm: false, error,
    });
    if (pin == null) return false;
    let ok = false;
    if (isValidPin(pin)) {
      try {
        ok = await api.verify(participant, pin);
      } catch (e) {
        api.notify(isPinRpcMissing(e) ? PIN_MISSING_MSG
          : "בדיקת הקוד נכשלה. בדקו חיבור ונסו שוב. הפעולה לא בוצעה.");
        return false;
      }
    }
    if (ok) { verified.add(participant); return true; }
    error = opts.wrongMessage;
  }
  api.notify(opts.wrongMessage);
  return false;
}
// כמו requirePinFlow, אבל אם למשתתף עדיין אין קוד — לא חוסמים ולא מכריחים לבחור.
// משמש כשמעבירים שריון בעריכה למשתתף אחר: דורשים את קודו רק אם כבר הגדיר.
async function requirePinIfSetFlow(participant, opts, api, verified) {
  if (verified.has(participant)) return true;
  let has;
  try {
    has = await api.has(participant);
  } catch (e) {
    api.notify(isPinRpcMissing(e) ? PIN_MISSING_MSG
      : "לא הצלחנו לבדוק את הקוד האישי. בדקו חיבור ונסו שוב. הפעולה לא בוצעה.");
    return false;
  }
  if (!has) return true;
  return requirePinFlow(participant, opts, api, verified);
}
// עריכת קוד מההגדרות. api: { has(p), set(p,pin), change(p,oldPin,newPin) }
// מחזיר { ok, created, message }. בהצלחה מנקה אימות סשן של המשתתף.
async function changePinFlow(participant, currentPin, newPin, confirmPin, api, verified) {
  if (!participant) return { ok: false, message: "בחרו קודם של מי הקוד." };
  if (!isValidPin(newPin)) return { ok: false, message: "הקוד החדש חייב להיות 4–10 ספרות. הקוד לא שונה." };
  if (newPin !== confirmPin) return { ok: false, message: "הקודים החדשים לא זהים. הקישו את אותו קוד פעמיים. הקוד לא שונה." };
  let has;
  try {
    has = await api.has(participant);
  } catch (e) {
    return { ok: false, message: isPinRpcMissing(e) ? PIN_MISSING_MSG
      : "לא הצלחנו לבדוק את הקוד האישי. בדקו חיבור ונסו שוב. הקוד לא שונה." };
  }
  if (!has) {
    // עדיין אין קוד: מגדירים קוד ראשון מההגדרות.
    let created;
    try {
      created = await api.set(participant, newPin);
    } catch (e) {
      return { ok: false, message: isPinRpcMissing(e) ? PIN_MISSING_MSG
        : "שמירת הקוד נכשלה. בדקו חיבור ונסו שוב. הקוד לא נשמר." };
    }
    if (!created) {
      return { ok: false, message: `ל${participant} כבר הוגדר קוד אישי בינתיים. הזינו את הקוד הנוכחי כדי לשנות אותו.` };
    }
    verified.delete(participant);
    return { ok: true, created: true, message: `הקוד האישי של ${participant} הוגדר בהצלחה ✅` };
  }
  if (!isValidPin(currentPin)) {
    return { ok: false, message: `הזינו את הקוד הנוכחי של ${participant} כדי לשנות אותו. הקוד לא שונה.` };
  }
  let changed;
  try {
    changed = await api.change(participant, currentPin, newPin);
  } catch (e) {
    return { ok: false, message: isPinRpcMissing(e) ? PIN_MISSING_MSG
      : "שינוי הקוד נכשל. בדקו חיבור ונסו שוב. הקוד לא שונה." };
  }
  if (!changed) {
    return { ok: false, message: `הקוד הנוכחי של ${participant} שגוי. הקוד לא שונה.` };
  }
  verified.delete(participant);
  return { ok: true, created: false, message: `הקוד האישי של ${participant} שונה בהצלחה ✅` };
}
/* PIN-LOGIC-END */

async function pinRpc(name, args) {
  return sbFetch(`rpc/${name}`, { method: "POST", body: JSON.stringify(args) });
}
const pinApi = {
  has: (participant) => pinRpc("has_pin", { p_participant: participant }),
  set: (participant, pin) => pinRpc("set_pin", { p_participant: participant, p_pin: pin }),
  verify: (participant, pin) => pinRpc("verify_pin", { p_participant: participant, p_pin: pin }),
  change: (participant, oldPin, newPin) => pinRpc("change_pin", { p_participant: participant, p_old_pin: oldPin, p_new_pin: newPin }),
  ask: askPinModal,
  notify: (msg) => alert(msg),
};
// מחזיר true אם מותר להמשיך. במצב מקומי בלי מסד אין קודים (מצב בדיקה בלבד).
async function requirePin(participant, opts) {
  if (!hasDb) return true;
  return requirePinFlow(participant, opts, pinApi, verifiedParticipants);
}
async function requirePinIfSet(participant, opts) {
  if (!hasDb) return true;
  return requirePinIfSetFlow(participant, opts, pinApi, verifiedParticipants);
}

// החלפת רכבים בפועל בין שני שריונים חופפים (צ׳רי <-> סוזי).
async function swapCars(r) {
  const pair = pairFor(r, reservations);
  if (!pair) return;
  const { suzi, chery } = pair;
  if (!confirm(`להחליף רכבים?\n${suzi.participant} ייקח/תיקח את הצ׳רי ו${chery.participant} ייקח/תיקח את סוזי.\nיידרשו הסיסמאות האישיות של שניהם.`)) return;
  await swapCarsFlow(pair, {
    requirePin,
    doSwap: async (pr) => {
      if (hasDb) {
        // RPC אחד בתוך טרנזקציה, עם אילוץ חפיפה דחוי, כדי שההחלפה לא תתנגש בעצמה.
        await sbFetch("rpc/swap_cars", {
          method: "POST",
          body: JSON.stringify({ p_id1: pr.suzi.id, p_id2: pr.chery.id }),
        });
      } else {
        // מצב מקומי בלי מסד (בדיקה בלבד): מחליפים בזיכרון.
        for (const [rec, car] of [[pr.suzi, "chery"], [pr.chery, "suzi"]]) {
          const local = reservations.find((x) => String(x.id) === String(rec.id));
          if (local) {
            local.car = car;
            local.cost = Math.round(nominalCost(car, local.participant, +local.km || 0, +local.toll || 0) * 100) / 100;
          }
        }
        lsSave();
      }
    },
    reload: async () => { await loadReservations(); render(); },
    notify: (msg) => alert(msg),
  });
}

/* מודאל הקוד */
let pinModalResolve = null;
function closePinModal(value) {
  $("pinModal").classList.add("hidden");
  $("pinInput").value = "";
  $("pinConfirmInput").value = "";
  const resolve = pinModalResolve;
  pinModalResolve = null;
  if (resolve) resolve(value);
}
function askPinModal(opts) {
  return new Promise((resolve) => {
    pinModalResolve = resolve;
    $("pinTitle").textContent = opts.title;
    $("pinText").textContent = opts.text;
    $("pinConfirmBlock").classList.toggle("hidden", !opts.confirm);
    const err = $("pinError");
    err.textContent = opts.error || "";
    err.classList.toggle("hidden", !opts.error);
    $("pinInput").value = "";
    $("pinConfirmInput").value = "";
    $("pinModal").classList.remove("hidden");
    setTimeout(() => $("pinInput").focus(), 50);
  });
}
function pinModalError(msg) {
  const err = $("pinError");
  err.textContent = msg;
  err.classList.remove("hidden");
}
$("pinOkBtn").addEventListener("click", () => {
  const pin = $("pinInput").value.trim();
  if (!isValidPin(pin)) return pinModalError("הקוד חייב להיות 4–10 ספרות.");
  if (!$("pinConfirmBlock").classList.contains("hidden")
      && $("pinConfirmInput").value.trim() !== pin) {
    return pinModalError("הקודים לא זהים. הקישו את אותו קוד פעמיים.");
  }
  closePinModal(pin);
});
$("pinCancelBtn").addEventListener("click", () => closePinModal(null));
$("pinModal").addEventListener("click", (e) => { if (e.target === $("pinModal")) closePinModal(null); });
document.addEventListener("keydown", (e) => {
  if ($("pinModal").classList.contains("hidden")) return;
  if (e.key === "Escape") closePinModal(null);
  if (e.key === "Enter") $("pinOkBtn").click();
});

/* ---------- תצוגה: בהיר / כהה / לפי המכשיר ---------- */
/* THEME-LOGIC-START */
const THEME_KEY = "suzi-theme";
function normalizeThemeChoice(choice) {
  return ["system", "light", "dark"].includes(choice) ? choice : "system";
}
function resolveTheme(choice, systemDark) {
  const c = normalizeThemeChoice(choice);
  if (c === "dark") return "dark";
  if (c === "light") return "light";
  return systemDark ? "dark" : "light";
}
/* THEME-LOGIC-END */
function systemPrefersDark() {
  return Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
}
function applyTheme(choice, save) {
  const c = normalizeThemeChoice(choice);
  const resolved = resolveTheme(c, systemPrefersDark());
  document.documentElement.dataset.theme = resolved;
  document.documentElement.dataset.themeChoice = c;
  if (save) { try { localStorage.setItem(THEME_KEY, c); } catch { /* לא קריטי */ } }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", resolved === "dark" ? "#0d3d5c" : "#0b5fa5");
  document.querySelectorAll("#themeSegment .seg").forEach((s) =>
    s.classList.toggle("active", s.dataset.themeChoice === c));
  return resolved;
}
function initTheme() {
  let saved = "system";
  try { saved = localStorage.getItem(THEME_KEY) || "system"; } catch { /* ignore */ }
  applyTheme(saved, false);
  if (window.matchMedia) {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      if (normalizeThemeChoice(document.documentElement.dataset.themeChoice) === "system") {
        applyTheme("system", false);
      }
    };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
  document.querySelectorAll("#themeSegment .seg").forEach((s) =>
    s.addEventListener("click", () => applyTheme(s.dataset.themeChoice, true)));
}

/* ---------- הגדרות: עריכת קוד אישי ---------- */
let pinEditParticipant = null;
let pinEditHasPin = null; // true/false/null=עדיין לא ידוע
function pinEditShowMsg(msg, ok) {
  const el = $("pinEditMsg");
  el.textContent = msg || "";
  el.className = msg ? (ok ? "success" : "error") : "hidden";
}
async function refreshPinEditMode() {
  const form = $("pinEditForm");
  if (!pinEditParticipant) { form.classList.add("hidden"); return; }
  form.classList.remove("hidden");
  pinEditShowMsg("", false);
  if (!hasDb) {
    pinEditHasPin = null;
    $("pinCurrentBlock").classList.remove("hidden");
    $("pinEditHint").textContent = "האפליקציה במצב מקומי בלי מסד נתונים, אז אי אפשר לערוך קודים כרגע.";
    $("pinEditBtn").disabled = true;
    return;
  }
  $("pinEditBtn").disabled = false;
  $("pinEditHint").textContent = "בודק אם כבר יש קוד…";
  try {
    pinEditHasPin = Boolean(await pinApi.has(pinEditParticipant));
  } catch (e) {
    pinEditHasPin = null;
    $("pinEditHint").textContent = "";
    pinEditShowMsg(isPinRpcMissing(e) ? PIN_MISSING_MSG
      : "לא הצלחנו לבדוק אם יש קוד. בדקו חיבור ונסו שוב.", false);
    return;
  }
  $("pinCurrentBlock").classList.toggle("hidden", !pinEditHasPin);
  $("pinNewLabel").textContent = pinEditHasPin ? "קוד חדש (4–10 ספרות)" : "בחירת קוד אישי (4–10 ספרות)";
  $("pinEditBtn").textContent = pinEditHasPin ? "שינוי קוד" : "הגדרת קוד";
  $("pinEditHint").textContent = pinEditHasPin
    ? `ל${pinEditParticipant} כבר יש קוד אישי. כדי לשנות אותו, הזינו את הקוד הנוכחי ואז קוד חדש.`
    : `ל${pinEditParticipant} עדיין אין קוד אישי. אפשר להגדיר אותו כאן.`;
}
function initSettings() {
  initTheme();
  const chips = $("pinEditChips");
  chips.innerHTML = PARTICIPANTS.map((name) =>
    `<button type="button" class="chip" data-pin-participant="${esc(name)}">${esc(name)}</button>`).join("");
  chips.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => {
    pinEditParticipant = c.dataset.pinParticipant;
    chips.querySelectorAll(".chip").forEach((x) => x.classList.toggle("active", x === c));
    $("pinCurrentInput").value = "";
    $("pinNewInput").value = "";
    $("pinNewConfirmInput").value = "";
    refreshPinEditMode();
  }));
  $("pinEditBtn").addEventListener("click", async () => {
    if (!pinEditParticipant) return pinEditShowMsg("בחרו קודם של מי הקוד.", false);
    if (!hasDb) return pinEditShowMsg("האפליקציה במצב מקומי בלי מסד נתונים, אז אי אפשר לערוך קודים כרגע.", false);
    const btn = $("pinEditBtn");
    btn.disabled = true;
    try {
      const result = await changePinFlow(
        pinEditParticipant,
        $("pinCurrentInput").value.trim(),
        $("pinNewInput").value.trim(),
        $("pinNewConfirmInput").value.trim(),
        pinApi, verifiedParticipants);
      pinEditShowMsg(result.message, result.ok);
      if (result.ok) {
        $("pinCurrentInput").value = "";
        $("pinNewInput").value = "";
        $("pinNewConfirmInput").value = "";
        await refreshPinEditMode();
        pinEditShowMsg(result.message, true);
      }
    } finally {
      btn.disabled = false;
    }
  });
}


/* ---------- החזרת רכב: מודאל ---------- */
let returnTargetId = null;
let returnFuel = null;
let returnClean = null;
function setReturnUI() {
  document.querySelectorAll("#fuelSegment .chip").forEach((c) =>
    c.classList.toggle("active", c.dataset.fuel === returnFuel));
  document.querySelectorAll("#cleanSegment .seg").forEach((s) =>
    s.classList.toggle("active", returnClean !== null && (s.dataset.clean === "1") === returnClean));
}
function openReturnModal(r) {
  returnTargetId = r.id;
  returnFuel = r.fuel_level || null;
  returnClean = typeof r.is_clean === "boolean" ? r.is_clean : null;
  $("returnTitle").textContent = r.returned_at ? "עדכון החזרת הרכב" : "החזרתי את הרכב";
  $("returnText").textContent = `${CARS[carOf(r)].icon} ${carName(carOf(r))} · ${r.participant} · ${fmtDate(new Date(r.starts_at))} ${fmtTime(new Date(r.starts_at))}–${fmtTime(new Date(r.ends_at))}. ספרו לנהג הבא מה המצב.`;
  $("keyLocationInput").value = r.key_location || "";
  $("returnNoteInput").value = r.return_note || "";
  const err = $("returnError");
  err.textContent = ""; err.classList.add("hidden");
  setReturnUI();
  $("returnModal").classList.remove("hidden");
}
function closeReturnModal() {
  $("returnModal").classList.add("hidden");
  returnTargetId = null;
}
async function saveReturn() {
  const r = reservations.find((x) => String(x.id) === String(returnTargetId));
  if (!r) return closeReturnModal();
  const built = buildReturnPatch({
    fuelLevel: returnFuel, isClean: returnClean,
    keyLocation: $("keyLocationInput").value, returnNote: $("returnNoteInput").value,
  }, new Date());
  const err = $("returnError");
  if (!built.ok) {
    err.textContent = built.message; err.classList.remove("hidden"); return;
  }
  const btn = $("returnSaveBtn");
  btn.disabled = true;
  try {
    await updateReservation(r.id, built.patch);
    closeReturnModal();
    render();
    alert(`תודה ${r.participant}! ההחזרה של ${carName(carOf(r))} נשמרה ✅\n${returnInfoText({ ...r, ...built.patch })}`);
  } catch (e) {
    err.textContent = /returned_at|fuel_level|is_clean|key_location|return_note|column|42703|PGRST204/i.test(e.body || "")
      ? "מסד הנתונים עדיין לא עודכן להחזרת רכב: צריך להריץ את מיגרציית ה-SQL של החזרת הרכב ב-Supabase. ההחזרה לא נשמרה."
      : "שמירת ההחזרה נכשלה. בדקו חיבור ונסו שוב. ההחזרה לא נשמרה.";
    err.classList.remove("hidden");
  } finally {
    btn.disabled = false;
  }
}
function initReturnModal() {
  document.querySelectorAll("#fuelSegment .chip").forEach((c) =>
    c.addEventListener("click", () => { returnFuel = c.dataset.fuel; setReturnUI(); }));
  document.querySelectorAll("#cleanSegment .seg").forEach((s) =>
    s.addEventListener("click", () => { returnClean = s.dataset.clean === "1"; setReturnUI(); }));
  $("returnSaveBtn").addEventListener("click", saveReturn);
  $("returnCancelBtn").addEventListener("click", closeReturnModal);
  $("returnModal").addEventListener("click", (e) => { if (e.target === $("returnModal")) closeReturnModal(); });
}

/* ---------- מקומות שמורים: ממשק ---------- */
let settingsChosenPlace = null;
function savedPlaceMsg(msg, ok) {
  const el = $("savedPlaceMsg");
  el.textContent = msg || "";
  el.className = msg ? (ok ? "success" : "error") : "hidden";
}
function renderSavedPlaces() {
  const chips = $("savedPlaceChips");
  if (chips) {
    chips.innerHTML = savedPlaces.map((place) =>
      `<button type="button" class="chip saved-chip" data-saved-place="${esc(place.id)}">📍 ${esc(place.name)}</button>`).join("");
    chips.querySelectorAll("[data-saved-place]").forEach((btn) =>
      btn.addEventListener("click", () => chooseSavedPlace(btn.dataset.savedPlace)));
  }
  const list = $("savedPlacesList");
  if (list) {
    list.innerHTML = savedPlaces.length
      ? savedPlaces.map((place) => `<div class="res-card saved-place-card">
          <div class="account-head"><span class="res-who">📍 ${esc(place.name)}</span>
          <button type="button" class="chip-btn danger" data-delete-place="${esc(place.id)}">מחיקה</button></div>
          <div class="res-meta">${esc(place.label)}</div>
        </div>`).join("")
      : `<div class="empty">עדיין אין מקומות שמורים.</div>`;
    list.querySelectorAll("[data-delete-place]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const place = savedPlaces.find((x) => String(x.id) === btn.dataset.deletePlace);
        if (!place || !confirm(`למחוק את המקום השמור "${place.name}"?`)) return;
        try {
          await deleteSavedPlace(place.id);
          renderSavedPlaces();
          savedPlaceMsg(`המקום "${place.name}" נמחק.`, true);
        } catch (e) {
          savedPlaceMsg(isSavedPlacesMissing(e) ? SAVED_PLACES_MISSING_MSG
            : "מחיקת המקום נכשלה. בדקו חיבור ונסו שוב.", false);
        }
      }));
  }
}
function chooseSavedPlace(id) {
  const place = savedPlaces.find((x) => String(x.id) === String(id));
  if (!place) return;
  mode = "destination";
  setModeUI();
  chosenPlace = savedPlaceChoice(place);
  $("destInput").value = chosenPlace.label;
  $("destClear").classList.remove("hidden");
  $("suggestions").classList.add("hidden");
  $("searchMsg").textContent = "";
  estimateRoute();
}
function initSavedPlaces() {
  let timer = null, seq = 0;
  $("savedPlaceSearch").addEventListener("input", (e) => {
    settingsChosenPlace = null;
    $("savedPlaceChosen").textContent = "";
    const q = e.target.value.trim();
    const box = $("savedPlaceSuggestions");
    clearTimeout(timer);
    if (q.length < 2) { box.classList.add("hidden"); return; }
    const mySeq = ++seq;
    timer = setTimeout(async () => {
      const results = await searchPlaces(q);
      if (mySeq !== seq) return;
      if (!results.length) {
        box.innerHTML = `<div class="suggestion">לא נמצא יעד כזה. נסו שם מלא.</div>`;
        box.classList.remove("hidden");
        return;
      }
      box.innerHTML = results.map((r, i) =>
        `<button type="button" class="suggestion" data-i="${i}"><span class="sug-kind">${esc(r.kind)}</span>${esc(r.name)}${r.place && r.place !== r.name ? ` <span class="sug-place">· ${esc(r.place)}</span>` : ""}</button>`).join("");
      box.classList.remove("hidden");
      box.querySelectorAll(".suggestion[data-i]").forEach((btn) =>
        btn.addEventListener("click", () => {
          settingsChosenPlace = results[+btn.dataset.i];
          $("savedPlaceSearch").value = settingsChosenPlace.label;
          $("savedPlaceChosen").textContent = `נבחר: ${settingsChosenPlace.label}`;
          if (!$("savedPlaceName").value.trim()) $("savedPlaceName").value = settingsChosenPlace.name || "";
          box.classList.add("hidden");
        }));
    }, 200);
  });
  $("savedPlaceAddBtn").addEventListener("click", async () => {
    const name = $("savedPlaceName").value.trim();
    if (!name) return savedPlaceMsg("תנו למקום שם קצר, למשל בית ספר או סבתא.", false);
    if (!settingsChosenPlace) return savedPlaceMsg("חפשו את היעד ובחרו אותו מההצעות.", false);
    const btn = $("savedPlaceAddBtn");
    btn.disabled = true;
    try {
      await insertSavedPlace({
        name, label: settingsChosenPlace.label,
        lat: settingsChosenPlace.lat, lon: settingsChosenPlace.lon,
      });
      $("savedPlaceName").value = "";
      $("savedPlaceSearch").value = "";
      $("savedPlaceChosen").textContent = "";
      settingsChosenPlace = null;
      renderSavedPlaces();
      savedPlaceMsg(`המקום "${name}" נשמר ✅ בשריון לפי יעד הוא יופיע מעל החיפוש.`, true);
    } catch (e) {
      savedPlaceMsg(isSavedPlacesMissing(e) ? SAVED_PLACES_MISSING_MSG
        : "שמירת המקום נכשלה. בדקו חיבור ונסו שוב.", false);
    } finally {
      btn.disabled = false;
    }
  });
  renderSavedPlaces();
}

function showScreen(name) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.toggle("active", s.id === "screen-" + name));
  document.querySelectorAll(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.screen === name));
  window.scrollTo({ top: 0 });
}
document.querySelectorAll(".nav-btn").forEach((b) => b.addEventListener("click", () => showScreen(b.dataset.screen)));
$("quickBook").addEventListener("click", () => { resetBookingForm(); showScreen("book"); });

function resCard(r, withActions) {
  const start = new Date(r.starts_at), end = new Date(r.ends_at);
  const sameDay = start.toDateString() === end.toDateString();
  const when = `${fmtDate(start)} · ${fmtTime(start)}–${sameDay ? fmtTime(end) : fmtDate(end) + " " + fmtTime(end)}`;
  const meta = [];
  if (r.km != null) meta.push(`${(+r.km).toFixed(1)} ק״מ${r.round_trip ? " (הלוך־חזור)" : ""}`);
  if (r.via_highway6) meta.push(`דרך כביש 6 · אגרה משוערת ${fmtMoney(+r.toll || 0)}`);
  if (carOf(r) === "chery") meta.push("הדלק בחינם");
  const charge = cardCharge(r, reservations);
  if (!UNCHARGED.has(r.participant) && charge.amount > 0) meta.push(`חיוב ${fmtMoney(charge.amount)}${charge.paid ? " · שולם ✓" : ""}`);
  const love = loveBannerText(r, reservations);
  const decision = love ? swapDecisionText(r, reservations) : "";
  return `<div class="res-card">
    <div class="res-head"><span class="res-who"><span class="car-badge ${carOf(r)}">${CARS[carOf(r)].icon} ${carName(carOf(r))}</span>${esc(r.participant)}</span><span class="res-when">${esc(when)}</span></div>
    ${r.destination ? `<div class="res-dest">📍 ${esc(r.destination)} <a class="waze-link" target="_blank" rel="noopener" href="https://waze.com/ul?q=${encodeURIComponent(r.destination)}&navigate=yes">🧭 וויז</a></div>` : ""}
    ${meta.length ? `<div class="res-meta">${esc(meta.join(" · "))}</div>` : ""}
    ${r.note ? `<div class="res-meta">📝 ${esc(r.note)}</div>` : ""}
    ${r.returned_at ? `<div class="return-info">🔑 ${esc(returnInfoText(r))}</div>` : ""}
    ${love ? `<div class="love-banner"><div>${esc(love)}</div><div class="swap-decision">${esc(decision)}</div><button class="swap-btn" data-act="swap" data-id="${esc(r.id)}">להחליף רכבים</button></div>` : ""}
    ${withActions ? `<div class="res-actions">
      ${reservationCharges(r, reservations).some((e) => e.participant === r.participant) ? `<button class="chip-btn ${r.paid ? "paid" : ""}" data-act="paid" data-id="${esc(r.id)}">${r.paid ? "שולם ✓" : "סימון כשולם"}</button>` : ""}
      ${canReportReturn(r, new Date()) ? `<button class="chip-btn return-btn" data-act="return" data-id="${esc(r.id)}">${r.returned_at ? "עדכון החזרה" : "החזרתי את הרכב"}</button>` : ""}
      <button class="chip-btn" data-act="edit" data-id="${esc(r.id)}">עריכה</button>
      <button class="chip-btn danger" data-act="delete" data-id="${esc(r.id)}">ביטול שריון</button>
    </div>` : ""}
  </div>`;
}

let calMonth = null;
let calSelected = null;
function renderCalendar() {
  const grid = $("calGrid");
  if (!grid) return;
  const now = new Date();
  if (!calMonth) calMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  if (!calSelected) calSelected = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  $("calTitle").textContent = calMonth.toLocaleDateString("he-IL", { month: "long", year: "numeric" });
  const minMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const maxMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  $("calPrev").disabled = calMonth <= minMonth;
  $("calNext").disabled = calMonth >= maxMonth;
  const first = new Date(calMonth.getFullYear(), calMonth.getMonth(), 1);
  const daysInMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 0).getDate();
  const todayKey = now.toDateString();
  let cells = "";
  for (let i = 0; i < first.getDay(); i++) cells += `<div class="cal-day empty"></div>`;
  for (let d = 1; d <= daysInMonth; d++) {
    const day = new Date(calMonth.getFullYear(), calMonth.getMonth(), d);
    const dayRes = reservations.filter((r) => {
      const s = new Date(r.starts_at), e = new Date(r.ends_at);
      return s < new Date(day.getTime() + 86400000) && e > day;
    });
    const tags = dayRes.map((r) => `<span class="cal-tag ${carOf(r)}">${esc(r.participant)} · ${carName(carOf(r))}</span>`).join("");
    cells += `<button type="button" class="cal-day${day < new Date(now.getFullYear(), now.getMonth(), now.getDate()) ? " past" : ""}${day.toDateString() === todayKey ? " today" : ""}${day.toDateString() === calSelected.toDateString() ? " selected" : ""}" data-calday="${d}"><span class="cal-num">${d}</span>${tags}</button>`;
  }
  grid.innerHTML = cells;
  grid.querySelectorAll("[data-calday]").forEach((b) => b.addEventListener("click", () => {
    calSelected = new Date(calMonth.getFullYear(), calMonth.getMonth(), +b.dataset.calday);
    renderCalendar();
  }));
  $("calDayTitle").textContent = calSelected.toLocaleDateString("he-IL", { weekday: "long", day: "numeric", month: "long" });
  const selRes = reservations.filter((r) => {
    const s = new Date(r.starts_at), e = new Date(r.ends_at);
    return s < new Date(calSelected.getTime() + 86400000) && e > calSelected;
  });
  $("calDayList").innerHTML = selRes.length ? selRes.map((r) => resCard(r, false)).join("") : `<div class="muted">אין שריונים ביום הזה.</div>`;
}
$("calPrev").addEventListener("click", () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); renderCalendar(); });
$("calNext").addEventListener("click", () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); renderCalendar(); });

function render() {
  renderCalendar();
  const now = new Date();
  const upcoming = reservations.filter((r) => new Date(r.ends_at) > now);
  for (const car of ["chery", "suzi"]) {
    const current = reservations.find((r) => carOf(r) === car && new Date(r.starts_at) <= now && now < new Date(r.ends_at));
    const statusEl = $(car + "Status");
    if (current) {
      statusEl.textContent = `${carName(car)} אצל ${current.participant}`;
      statusEl.className = "car-status taken";
      $(car + "Next").textContent = `עד ${fmtTime(new Date(current.ends_at))}${current.destination ? " · " + current.destination : ""}`;
    } else {
      statusEl.textContent = `${carName(car)} פנוי${car === "suzi" ? "ה" : ""} ✅`;
      statusEl.className = "car-status free";
      const next = upcoming.find((r) => carOf(r) === car);
      $(car + "Next").textContent = next
        ? `השריון הבא: ${next.participant}, ${fmtDate(new Date(next.starts_at))} בשעה ${fmtTime(new Date(next.starts_at))}`
        : "אין שריונים קרובים";
    }
  }
  for (const car of ["chery", "suzi"]) {
    const last = lastReturnFor(car, reservations);
    const el = $(car + "Return");
    if (el) el.textContent = last ? `החזרה אחרונה: ${returnInfoText(last)}` : "";
  }
  $("upcomingList").innerHTML = upcoming.length
    ? upcoming.slice(0, 5).map((r) => resCard(r, true)).join("")
    : `<div class="empty">אין שריונים קרובים. אפשר לשריין בלחיצה על הכפתור למעלה.</div>`;
  const all = [...reservations].sort((a, b) => new Date(b.starts_at) - new Date(a.starts_at));
  $("allList").innerHTML = all.length ? all.map((r) => resCard(r, true)).join("") : `<div class="empty">עדיין אין שריונים.</div>`;
  renderAccounts();
  document.querySelectorAll("[data-act]").forEach((btn) => btn.addEventListener("click", async () => {
    const r = reservations.find((x) => String(x.id) === btn.dataset.id);
    if (!r) return;
    try {
      if (btn.dataset.act === "return") {
        const ok = await requirePin(r.participant, {
          title: `החזרת הרכב של ${r.participant}`,
          text: `כדי לדווח על החזרת ${carName(carOf(r))} של ${r.participant}, הקישו את הקוד האישי של ${r.participant}.`,
          wrongMessage: `קוד שגוי. זה השריון של ${r.participant}, ורק הוא/היא יכול/ה לדווח על ההחזרה. ההחזרה לא נשמרה.`,
        });
        if (!ok) return;
        openReturnModal(r);
        return;
      } else if (btn.dataset.act === "edit") {
        const ok = await requirePin(r.participant, {
          title: `עריכת השריון של ${r.participant}`,
          text: `כדי לערוך את השריון של ${r.participant}, הקישו את הקוד האישי של ${r.participant}.`,
          wrongMessage: `קוד שגוי. זה השריון של ${r.participant}, ורק הוא/היא יכול/ה לערוך אותו. העריכה לא נפתחה.`,
        });
        if (!ok) return;
        startEdit(r);
        return;
      } else if (btn.dataset.act === "swap") {
        await swapCars(r);
        return;
      } else if (btn.dataset.act === "delete") {
        const ok = await requirePin(r.participant, {
          title: `ביטול השריון של ${r.participant}`,
          text: `כדי לבטל את השריון של ${r.participant}, הקישו את הקוד האישי של ${r.participant}.`,
          wrongMessage: `קוד שגוי. זה השריון של ${r.participant}, ורק הוא/היא יכול/ה למחוק אותו. השריון לא נמחק.`,
        });
        if (!ok) return;
        if (!confirm(`לבטל את השריון של ${r.participant}?`)) return;
        await deleteReservation(r.id);
        if (String(editingId) === String(r.id)) resetBookingForm();
      } else {
        await updateReservation(r.id, { paid: !r.paid });
      }
      render();
    } catch (e) { alert("הפעולה נכשלה. בדקו חיבור ונסו שוב.\n" + e.message); }
  }));
}

function renderAccounts() {
  const monthName = new Date().toLocaleDateString("he-IL", { month: "long", year: "numeric" });
  const summaryLines = PARTICIPANTS.filter((p) => !UNCHARGED.has(p)).map((p) => {
    const total = round2(allCharges(reservations).filter((e) => e.participant === p && !e.paid)
      .reduce((s, e) => s + e.amount, 0));
    return `${p}: ${total > 0 ? fmtMoney(total) : "אין חוב"}`;
  });
  const summaryText = `סיכום חשבונות סוזי וצ׳רי — ${monthName}\n` + summaryLines.join("\n");
  const summaryCard = `<div class="res-card"><div class="account-head"><span class="res-who">סיכום חודשי לוואטסאפ</span></div>
    <div class="res-meta">${summaryLines.join(" · ")}</div>
    <div class="res-actions">
      <a class="chip-btn" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(summaryText)}">שליחה בוואטסאפ</a>
      <button class="chip-btn" id="copySummaryBtn" type="button">העתקת הסיכום</button>
    </div></div>`;
  const html = summaryCard + PARTICIPANTS.map((p) => {
    const mine = reservations.filter((r) => r.participant === p);
    if (UNCHARGED.has(p)) {
      return `<div class="res-card"><div class="account-head"><span class="res-who">${p}</span><span class="muted">לא מחויב/ת</span></div>
        <div class="res-meta">${mine.length} נסיעות רשומות</div></div>`;
    }
    const myCharges = allCharges(reservations).filter((e) => e.participant === p);
    const unpaidCharges = myCharges.filter((e) => !e.paid);
    const unpaid = mine.filter((r) => !r.paid);
    const total = round2(unpaidCharges.reduce((s, e) => s + e.amount, 0));
    return `<div class="res-card"><div class="account-head"><span class="res-who">${p}</span>
      <span class="account-total">${total > 0 ? "חייב/ת " + fmtMoney(total) : "אין חוב ✓"}</span></div>
      <div class="res-meta">${unpaidCharges.length} חיובים שלא שולמו · ${mine.length} נסיעות בסך הכול</div>
      ${unpaidCharges.length ? `<div class="res-actions"><button class="chip-btn" data-payall="${p}">סימון הכול כשולם</button></div>` : ""}
    </div>`;
  }).join("");
  $("accountsList").innerHTML = html;
  const copyBtn = $("copySummaryBtn");
  if (copyBtn) copyBtn.addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(summaryText); copyBtn.textContent = "הועתק ✓"; }
    catch { alert(summaryText); }
  });
  document.querySelectorAll("[data-payall]").forEach((btn) => btn.addEventListener("click", async () => {
    try {
      const sourceIds = [...new Set(allCharges(reservations)
        .filter((e) => e.participant === btn.dataset.payall && !e.paid)
        .map((e) => String(e.sourceId)))];
      for (const r of reservations.filter((x) => sourceIds.includes(String(x.id)) && !x.paid)) {
        await updateReservation(r.id, { paid: true });
      }
      render();
    } catch (e) { alert("הפעולה נכשלה.\n" + e.message); }
  }));
}

/* ---------- חיפוש יעדים כמו בוויז ---------- */
const KNOWN_PLACES = [
  { match: ["אחוזת יונתן"], label: "אחוזת יונתן, דרך יונתן, יד בנימין", name: "אחוזת יונתן", place: "יד בנימין", kind: "מקום", lat: 31.794802, lon: 34.818676 },
];
const KIND_LABELS = {
  city: "עיר", town: "עיירה", village: "יישוב", hamlet: "יישוב", suburb: "שכונה",
  neighbourhood: "שכונה", quarter: "שכונה", motorway_junction: "צומת", junction: "צומת",
  residential: "רחוב", primary: "רחוב", secondary: "רחוב", tertiary: "רחוב", unclassified: "רחוב",
  house: "כתובת", building: "מקום", amenity: "מקום", shop: "מקום", tourism: "מקום",
  leisure: "מקום", railway: "תחנה", bus_stop: "צומת", stream: "נחל", locality: "מקום",
  administrative: "אזור", county: "אזור", state: "אזור", island: "מקום", peak: "מקום",
};
const searchCache = new Map();

function queryVariants(q) {
  const out = [q];
  const inIdx = q.lastIndexOf(" ב");
  if (inIdx > 1) out.push(q.slice(0, inIdx) + ", " + q.slice(inIdx + 2));
  if (q.startsWith("צומת נחל ")) out.push("צומת " + q.slice("צומת נחל ".length));
  if (q.includes(" נחל ")) out.push(q.replace(" נחל ", " "));
  if (/^ה[\u0590-\u05FF]/.test(q)) out.push(q.slice(1));
  return [...new Set(out)];
}

async function nominatimSearch(q) {
  const url = "https://nominatim.openstreetmap.org/search?" + new URLSearchParams({
    q, format: "jsonv2", limit: "8", "accept-language": "he", addressdetails: "1", countrycodes: "il,ps",
  });
  let res = null;
  for (let attempt = 0; attempt < 2 && !res; attempt++) {
    try { res = await fetch(url); } catch { await new Promise((r) => setTimeout(r, 800)); }
  }
  if (!res || !res.ok) throw new Error("search failed");
  const rows = await res.json();
  return rows.map((r) => {
    const a = r.address || {};
    const name = (a.road && a.house_number) ? `${a.road} ${a.house_number}` : (r.name || a.road || (r.display_name || "").split(",")[0]);
    const place = a.city || a.town || a.village || a.municipality || a.county || a.state || "";
    return {
      label: r.display_name, name, place,
      kind: KIND_LABELS[r.type] || KIND_LABELS[r.class] || "מקום",
      type: r.type, lat: +r.lat, lon: +r.lon,
    };
  });
}

async function photonSearch(q) {
  const url = "https://photon.komoot.io/api/?" + new URLSearchParams({ q, limit: "8", lat: String(HOME.lat), lon: String(HOME.lon) });
  const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
  if (!res.ok) throw new Error("photon failed");
  const data = await res.json();
  return (data.features || [])
    .filter((f) => ["IL", "PS"].includes(f.properties.countrycode))
    .map((f) => {
      const p = f.properties;
      const place = p.city || p.county || p.state || "";
      return {
        label: [p.name, p.street && p.housenumber ? `${p.street} ${p.housenumber}` : p.street, place].filter(Boolean).join(", "),
        name: (p.street && p.housenumber) ? `${p.street} ${p.housenumber}` : (p.name || p.street || q), place,
        kind: KIND_LABELS[p.osm_value] || KIND_LABELS[p.type] || "מקום",
        type: p.osm_value, lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0],
      };
    });
}

function rankResults(results, q) {
  const seen = new Set(); const deduped = [];
  for (const r of results) {
    const keys = [r.name + "|" + r.lat.toFixed(3) + "|" + r.lon.toFixed(3),
                  (r.name || "").trim() + "|" + (r.place || "").trim() + "|" + r.kind];
    if (keys.some((k) => seen.has(k))) continue;
    keys.forEach((k) => seen.add(k)); deduped.push(r);
  }
  const qTokens = q.split(/[\s,]+/).filter((t) => t.length > 1);
  const score = (r) => {
    let s = 0;
    if (r.name === q) s += 50;
    else if (r.name && q.startsWith(r.name)) s += 20;
    const nameTokens = (r.name || "").split(/[\s,]+/);
    s += qTokens.filter((t) => nameTokens.includes(t)).length * 12;
    if (["יישוב", "עיר", "עיירה", "צומת"].includes(r.kind)) s += 15;
    if (r.kind === "נחל") s -= 30;
    return s;
  };
  return deduped.sort((a, b) => score(b) - score(a)).slice(0, 8);
}

async function searchPlaces(q) {
  if (searchCache.has(q)) return searchCache.get(q);
  let results = [];
  for (const kp of KNOWN_PLACES) {
    if (kp.match.some((m) => q.includes(m))) results.push({ ...kp, type: "place" });
  }
  try { results.push(...await photonSearch(q)); } catch { /* ממשיכים למקור השני */ }
  if (results.length < 4) {
    const settled = await Promise.allSettled(queryVariants(q).map((variant) => nominatimSearch(variant)));
    for (const s of settled) if (s.status === "fulfilled") results.push(...s.value);
  }
  const ranked = rankResults(results, q);
  searchCache.set(q, ranked);
  return ranked;
}

let searchTimer = null, searchSeq = 0;
$("destInput").addEventListener("input", (e) => {
  chosenPlace = null; lastEstimate = null; renderEstimate(); updateCostPreview();
  const q = e.target.value.trim();
  const box = $("suggestions"), msg = $("searchMsg");
  clearTimeout(searchTimer);
  if (q.length < 2) { box.classList.add("hidden"); msg.textContent = ""; return; }
  msg.textContent = "מחפש…";
  const seq = ++searchSeq;
  searchTimer = setTimeout(async () => {
    const results = await searchPlaces(q);
    if (seq !== searchSeq) return;
    if (!results.length) {
      box.classList.add("hidden");
      msg.textContent = "לא נמצא יעד כזה. נסו לכתוב את השם המלא, או להוסיף את שם היישוב/העיר.";
      return;
    }
    msg.textContent = "";
    box.innerHTML = results.map((r, i) =>
      `<button type="button" class="suggestion" data-i="${i}"><span class="sug-kind">${esc(r.kind)}</span>${esc(r.name)}${r.place && r.place !== r.name ? ` <span class="sug-place">· ${esc(r.place)}</span>` : ""}</button>`
    ).join("");
    box.classList.remove("hidden");
    box.querySelectorAll(".suggestion").forEach((btn) => btn.addEventListener("click", () => {
      chosenPlace = results[+btn.dataset.i];
      $("destInput").value = chosenPlace.label;
      $("destClear").classList.remove("hidden");
      box.classList.add("hidden");
      estimateRoute();
    }));
  }, 200);
});
document.addEventListener("click", (e) => {
  if (!e.target.closest(".search-wrap")) $("suggestions").classList.add("hidden");
});

/* כפתור ✕ למחיקת יעד בלחיצה אחת */
function setupClearBtn(inputId, btnId, onClear) {
  const input = $(inputId), btn = $(btnId);
  if (!input || !btn) return;
  const toggle = () => btn.classList.toggle("hidden", !input.value);
  input.addEventListener("input", toggle);
  btn.addEventListener("click", () => {
    input.value = "";
    toggle();
    onClear();
    input.focus();
  });
  toggle();
}
setupClearBtn("destInput", "destClear", () => {
  chosenPlace = null; lastEstimate = null;
  $("suggestions").classList.add("hidden");
  $("searchMsg").textContent = "";
  renderEstimate(); updateCostPreview();
});
setupClearBtn("savedPlaceSearch", "savedPlaceClear", () => {
  settingsChosenPlace = null;
  $("savedPlaceSuggestions").classList.add("hidden");
  $("savedPlaceChosen").textContent = "";
});

/* ---------- חישוב מסלול: רק דרכים שיהודים נוסעים בהן ---------- */
// שמות יישובים/כפרים פלסטיניים שמסלול לא יעבור בהם
const CLOSED_NAMES = ["ein kinia","ein qiniya","bil","kharbatha","bait siera","bait owr","kafr","kufr","ramallah","betounia","beitunia","nablus","jenin","tulkarm","qalqilya","jericho","ariha","jifna","birzeit","al-bireh","aboud","nilin","budrus","shuqba","lubban","sinjil","mughayyir","azun","huwara","beita","qabalan","aqraba","tammun","tubas","ya'bad","qabatiya","salfit","biddya","marda","yasuf","sawiya","qaryut","jalud","qasra","duma","majdal","atara","kobar","beitillu","janiya","saffa","beit ur","beit sira","almazra","telfit","qusra","hawwara","ביתוניא","רמאללה","שכם","טולכרם","קלקיליה","יריחו"];
// מקטעי כביש עוקף מותר שקרויים במפה על שם הכפר שלידם (449, 446 וכו')
const BYPASS_OK = ["dair qeddis","deir qaddis","yabrod","dair jreer","deir jreer","الطيبة","taybeh","turmos","turmus"];
const SHILAT = { lat: 31.9124226, lon: 35.0167958 };   // צומת שילת 446/443
const RIMONIM = { lat: 31.9261072, lon: 35.3180562 };  // צומת רימונים 449/458
const LATRUN = { lat: 31.8680, lon: 34.9920 };        // כביש 3 דרומית למודיעין, לכיוון דרום־מערב
// מחלפי כביש 6 עיקריים (מדרום לצפון) לזיהוי כניסה/יציאה
const HWY6_INTERCHANGES = [
  ["שורק",31.788,34.832],["נשרים",31.900,34.880],["דניאל",31.936,34.928],["בן שמן",31.977,34.934],
  ["קסם",32.099,34.953],["חורשים",32.153,34.962],["אייל",32.223,34.979],["ניצני עוז",32.339,35.000],
  ["באקה",32.425,35.036],["עירון",32.488,35.087],["עין תות",32.625,35.086],["יקנעם",32.652,35.109],
  ["תל קשיש",32.696,35.121],["שער העמקים",32.744,35.108],["סומך",32.793,35.148],
];
const TOLL_RATE_LOW = 0.50, TOLL_RATE_MID = 0.55, TOLL_RATE_HIGH = 0.68; // ₪ לק״מ על כביש 6, הערכה

function decodePolyline6(str) {
  const pts = []; let lat = 0, lon = 0, i = 0;
  while (i < str.length) {
    for (let which = 0; which < 2; which++) {
      let shift = 0, result = 0, b;
      do { b = str.charCodeAt(i++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d; else lon += d;
    }
    pts.push([lat / 1e6, lon / 1e6]);
  }
  return pts;
}

function isClosedSegment(names, pt, from, to) {
  const joined = names.join(" ").toLowerCase();
  // עוקף ביתוניא וכביש 437 הם לא דרכים שהמשפחה נוסעת בהן, גם אם במפה הם נקראים עוקף
  if (/ביתוניא|beitunia|betounia|beituniya/.test(joined)) return true;
  if (names.some((n) => n.trim() === "437")) return true;
  if (joined.includes("עוקף")) return false;
  const nums = names.map((n) => n.trim()).filter((n) => /^\d{1,4}$/.test(n));
  if (nums.some((n) => n.length <= 3)) return false; // כביש ראשי ממוספר = דרך מותרת
  // ליד הבית או היעד לא חוסמים: כביש היציאה מהיישוב עלול להיות קרוי בערבית במפה, וחסימתו יוצרת עיקוף ארוך
  const near = (p) => p && Math.abs(pt[0] - p.lat) < 0.035 && Math.abs(pt[1] - p.lon) < 0.035;
  if (near(from) || near(to)) return false;
  if (BYPASS_OK.some((k) => joined.includes(k))) return false;
  const tokens = joined.split(/[^a-z\u0590-\u05FF]+/).filter(Boolean);
  if (CLOSED_NAMES.some((k) => tokens.some((t) => t === k || (k.length >= 4 && t.startsWith(k))))) return true;
  const [lat, lon] = pt;
  const inWestBank = lat > 31.35 && lat < 32.55 && lon > 34.95 && lon < 35.58
    && !(lat > 31.72 && lat < 31.86 && lon > 35.15 && lon < 35.28); // ירושלים מותרת
  if (inWestBank && /[\u0600-\u06FF]/.test(joined)) return true;
  return false;
}

async function valhallaRoute(from, to, waypoints, useHwy6, shortest) {
  const excludes = [];
  for (let iter = 0; iter < 8; iter++) {
    const body = {
      locations: [
        { lat: from.lat, lon: from.lon },
        ...waypoints.map((w) => ({ lat: w.lat, lon: w.lon, type: "through" })),
        { lat: to.lat, lon: to.lon },
      ],
      costing: "auto", units: "kilometers", language: "he-IL", alternates: shortest ? 0 : 2,
      costing_options: { auto: {
        use_tolls: useHwy6 ? 1.0 : 0.0,
        use_highways: useHwy6 ? 1.0 : 0.35,
        toll_booth_penalty: useHwy6 ? 0 : 3600,
        ...(shortest ? { shortest: true } : {}),
      } },
    };
    if (excludes.length) body.exclude_polygons = excludes;
    let data = null;
    for (let attempt = 0; attempt < 3 && !data; attempt++) {
      try {
        const res = await fetch("https://valhalla1.openstreetmap.de/route", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
        });
        data = await res.json();
      } catch { await new Promise((r) => setTimeout(r, 1200)); }
    }
    if (!data || !data.trip) return null;
    const trips = [data.trip, ...((data.alternates || []).map((a) => a.trip).filter(Boolean))];
    let bad = null; const cleanTrips = [];
    for (const trip of trips) {
      let tripBad = null; const roads = []; let hwy6Km = 0; let hwy6First = null, hwy6Last = null;
      for (const leg of trip.legs) {
        const shape = decodePolyline6(leg.shape);
        for (const m of leg.maneuvers) {
          const names = m.street_names || [];
          for (const s of names) if (roads[roads.length - 1] !== s) roads.push(s);
          const idx = Math.min(shape.length - 1, Math.floor(((m.begin_shape_index || 0) + (m.end_shape_index || 0)) / 2));
          const pt = shape[idx];
          if (names.some((n) => n.trim() === "6")) {
            // כביש 6 דרומית למחלף שורק הוא חינם, אז הוא מותר גם בלי לבחור כביש 6 ולא נספר לאגרה
            const tolled6 = pt[0] > 31.79;
            if (tolled6) {
              hwy6Km += m.length || 0;
              if (!hwy6First) hwy6First = pt;
              hwy6Last = pt;
              if (!useHwy6 && !tripBad) tripBad = pt; // לא בחרו כביש 6 = לא נוסעים בחלק שבתשלום
            }
          }
          if (!tripBad && isClosedSegment(names, pt, from, to)) tripBad = pt;
        }
      }
      if (!tripBad) {
        cleanTrips.push({
          km: trip.summary.length,
          minutes: Math.round(trip.summary.time / 60),
          roads: roads.filter((r) => !/[\u0600-\u06FF]/.test(r)),
          hwy6Km, hwy6First, hwy6Last,
        });
      } else if (!bad) bad = tripBad;
    }
    if (cleanTrips.length) {
      cleanTrips.sort((a, b) => a.km - b.km);
      return cleanTrips[0];
    }
    const [lat, lon] = bad, h = 0.0011;
    excludes.push([[lon-h,lat-h],[lon+h,lat-h],[lon+h,lat+h],[lon-h,lat+h],[lon-h,lat-h]]);
  }
  return null; // לא נמצא מסלול נקי
}

async function bestRoute(from, to, useHwy6) {
  // גם מסלול מהיר וגם המסלול הקצר ביותר המותר: החיוב לפי קילומטר, אז בוחרים את הקצר הנקי
  const cacheKey = [from.lat, from.lon, to.lat, to.lon].map((n) => n.toFixed(4)).join(",") + (useHwy6 ? "|6" : "");
  try {
    const cache = JSON.parse(localStorage.getItem("suzi-route-cache-v1") || "{}");
    if (cache[cacheKey]) return cache[cacheKey];
  } catch {}
  const variants = [
    { w: [], s: true }, { w: [SHILAT], s: true }, { w: [SHILAT], s: false },
  ];
  if (to.lon > 35.25 || to.lat > 32.1) variants.push({ w: [RIMONIM], s: true });
  const results = await Promise.all(variants.map((v) => valhallaRoute(from, to, v.w, useHwy6, v.s).catch(() => null)));
  const clean = results.filter(Boolean);
  if (!clean.length) return null;
  clean.sort((a, b) => a.km - b.km);
  try {
    const cache = JSON.parse(localStorage.getItem("suzi-route-cache-v1") || "{}");
    cache[cacheKey] = clean[0];
    localStorage.setItem("suzi-route-cache-v1", JSON.stringify(cache));
  } catch {}
  return clean[0];
}

function nearestInterchange(pt) {
  if (!pt) return null;
  let best = null, bestD = 1e9;
  for (const [name, lat, lon] of HWY6_INTERCHANGES) {
    const d = (lat - pt[0]) ** 2 + (lon - pt[1]) ** 2;
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
}

async function estimateRoute() {
  if (!chosenPlace || chosenPlace.lat == null || chosenPlace.lon == null) {
    if (chosenPlace) {
      const panel = $("estimatePanel");
      panel.classList.remove("hidden");
      panel.innerHTML = "כדי לחשב את המסלול מחדש, בחרו את היעד מההצעות בחיפוש.";
    }
    return;
  }
  const panel = $("estimatePanel");
  panel.classList.remove("hidden");
  panel.innerHTML = "מחשב מסלול בדרכים מותרות…";
  lastEstimate = null; updateCostPreview();
  const roundTrip = $("roundTrip").checked;
  const [out, back] = await Promise.all([
    bestRoute(HOME, chosenPlace, viaHighway6),
    roundTrip ? bestRoute(chosenPlace, HOME, viaHighway6) : Promise.resolve(null),
  ]);
  if (!out || (roundTrip && !back)) {
    panel.innerHTML = "⚠️ לא נמצא מסלול נקי בדרכים שיהודים נוסעים בהן ליעד הזה. אפשר להזין קילומטרים ידנית.";
    return;
  }
  const r1 = (x) => Math.round(x * 10) / 10;
  const km = r1(out.km) + (back ? r1(back.km) : 0);
  const hwy6Km = out.hwy6Km + (back ? back.hwy6Km : 0);
  const toll = viaHighway6 ? hwy6Km * TOLL_RATE_MID : 0;
  lastEstimate = {
    km, toll, oneWayKm: out.km, returnKm: back ? back.km : null,
    minutes: out.minutes, roads: out.roads, hwy6Km,
    entry: nearestInterchange(out.hwy6First), exit: nearestInterchange(out.hwy6Last),
    tollLow: hwy6Km * TOLL_RATE_LOW, tollHigh: hwy6Km * TOLL_RATE_HIGH,
  };
  if (viaHighway6 && hwy6Km < 1) {
    lastEstimate.warning = "המסלול המהיר ליעד הזה לא עובר בכביש 6, אז אין אגרה.";
  }
  renderEstimate();
  updateCostPreview();
}

function renderEstimate() {
  const panel = $("estimatePanel");
  if (!lastEstimate) { if (!chosenPlace) panel.classList.add("hidden"); return; }
  const e = lastEstimate;
  const mainRoads = [...new Set(e.roads.filter((r) => /^\d{1,3}$/.test(r.trim()) || r.includes("ציר") || r.includes("עוקף")))];
  panel.innerHTML = `
    <div class="big-km">${e.km.toFixed(1)} ק״מ${e.returnKm != null ? " הלוך־חזור" : ""}</div>
    <table>
      <tr><td>מ־</td><td>${esc(HOME.label)}</td></tr>
      <tr><td>אל</td><td>${esc(chosenPlace.label)}</td></tr>
      <tr><td>הלוך</td><td>${e.oneWayKm.toFixed(1)} ק״מ · כ־${e.minutes} דקות</td></tr>
      ${e.returnKm != null ? `<tr><td>חזור</td><td>${e.returnKm.toFixed(1)} ק״מ</td></tr>` : ""}
      ${mainRoads.length ? `<tr><td>כבישים עיקריים</td><td>${esc(mainRoads.join(" ← "))}</td></tr>` : ""}
      ${viaHighway6 && e.hwy6Km >= 1 ? `<tr><td>כביש 6</td><td>כניסה במחלף ${esc(e.entry || "")} · יציאה במחלף ${esc(e.exit || "")}</td></tr>
      <tr><td>אגרה משוערת</td><td>${fmtMoney(e.toll)} (טווח ${fmtMoney(e.tollLow)}–${fmtMoney(e.tollHigh)} לפי אמצעי תשלום)</td></tr>` : ""}
    </table>
    <a class="btn waze-btn" target="_blank" rel="noopener" href="https://waze.com/ul?from=ll.${HOME.lat},${HOME.lon}&to=ll.${chosenPlace.lat},${chosenPlace.lon}&navigate=yes">🧭 פתח בוויז לבדיקה</a>
    <div class="muted small">המסלול מחושב רק בדרכים שיהודים נוסעים בהן, בלי כניסה ליישובים פלסטיניים. וויז עלול להציע קיצור דרך כפרים ערביים — שם המרחק שלו יהיה קצר יותר בכוונה.</div>
    ${e.warning ? `<div>⚠️ ${esc(e.warning)}</div>` : ""}`;
}

/* ---------- טופס שריון ---------- */
function currentKmAndToll() {
  if (mode === "manual") {
    const km = parseFloat($("manualKm").value);
    return { km: Number.isFinite(km) && km > 0 ? km : null, toll: 0 };
  }
  if (lastEstimate) return { km: lastEstimate.km, toll: lastEstimate.toll };
  if (editingOriginal && editingOriginal.destination
      && $("destInput").value.trim() === editingOriginal.destination
      && viaHighway6 === Boolean(editingOriginal.via_highway6)
      && $("roundTrip").checked === Boolean(editingOriginal.round_trip)
      && editingOriginal.km != null) {
    return { km: +editingOriginal.km, toll: +editingOriginal.toll || 0 };
  }
  return { km: null, toll: 0 };
}

function updateCostPreview() {
  const { km, toll } = currentKmAndToll();
  const el = $("costPreview");
  if (km == null) { el.textContent = ""; return; }
  if (selectedParticipant && UNCHARGED.has(selectedParticipant)) {
    el.textContent = `${km.toFixed(1)} ק״מ · ${selectedParticipant} לא מחויב/ת`;
    return;
  }
  if (selectedCar === "chery") {
    el.textContent = toll > 0
      ? `חיוב: ${fmtMoney(toll)} (בצ׳רי הדלק בחינם, רק אגרת כביש 6 משוערת)`
      : `${km.toFixed(1)} ק״מ · בצ׳רי הדלק בחינם אין חיוב`;
    return;
  }
  const cost = km * PRICE_PER_KM + toll;
  el.textContent = `חיוב: ${fmtMoney(cost)} (${km.toFixed(1)} ק״מ × חצי שקל${toll > 0 ? ` + אגרה משוערת ${fmtMoney(toll)}` : ""})`;
}

function initForm() {
  const chips = $("participantChips");
  chips.innerHTML = PARTICIPANTS.map((p) => `<button type="button" class="chip" data-p="${p}">${p}</button>`).join("");
  chips.querySelectorAll(".chip").forEach((c) => c.addEventListener("click", () => {
    selectedParticipant = c.dataset.p;
    chips.querySelectorAll(".chip").forEach((x) => x.classList.toggle("active", x === c));
    updateCostPreview();
  }));

  $("carSegment").querySelectorAll(".seg").forEach((s) => s.addEventListener("click", () => {
    selectedCar = s.dataset.car;
    setCarUI();
    updateCostPreview();
  }));

  const today = new Date();
  const maxDate = new Date(today); maxDate.setMonth(maxDate.getMonth() + 1);
  const iso = (d) => localDateValue(d);
  const dateInput = $("dateInput");
  dateInput.min = iso(today); dateInput.max = iso(maxDate); dateInput.value = iso(today);
  const pad = (n) => String(n).padStart(2, "0");
  $("startInput").value = `${pad(today.getHours())}:00`;
  $("endInput").value = `${pad(Math.min(23, today.getHours() + 2))}:00`;

  $("modeSegment").querySelectorAll(".seg").forEach((s) => s.addEventListener("click", () => {
    mode = s.dataset.mode;
    $("modeSegment").querySelectorAll(".seg").forEach((x) => x.classList.toggle("active", x === s));
    $("destinationBlock").classList.toggle("hidden", mode !== "destination");
    $("manualBlock").classList.toggle("hidden", mode !== "manual");
    updateCostPreview();
  }));

  $("hwySegment").querySelectorAll(".seg").forEach((s) => s.addEventListener("click", () => {
    viaHighway6 = s.dataset.hwy === "1";
    $("hwySegment").querySelectorAll(".seg").forEach((x) => x.classList.toggle("active", x === s));
    if (chosenPlace) estimateRoute();
  }));

  $("roundTrip").addEventListener("change", () => { if (chosenPlace) estimateRoute(); });
  $("manualKm").addEventListener("input", updateCostPreview);
  $("saveBtn").addEventListener("click", saveBooking);
  $("cancelEditBtn").addEventListener("click", () => { resetBookingForm(); });
}

function showBookError(msg) {
  const el = $("bookError");
  el.textContent = msg;
  el.classList.toggle("hidden", !msg);
}


/* ---------- עריכת שריון ---------- */
function findConflict(starts, ends, excludeId, car) {
  return findConflictIn(reservations, starts, ends, excludeId, car || selectedCar);
}
function setCarUI() {
  $("carSegment").querySelectorAll(".seg").forEach((x) => x.classList.toggle("active", x.dataset.car === selectedCar));
}

function conflictMessage(conflict, isEdit) {
  const when = `${fmtDate(new Date(conflict.starts_at))} בשעות ${fmtTime(new Date(conflict.starts_at))}–${fmtTime(new Date(conflict.ends_at))}`;
  const name = carName(carOf(conflict));
  return isEdit
    ? `אי אפשר לערוך: ${name} כבר תפוס/ה על ידי ${conflict.participant} ב${when}. דברו עם אבא כדי לתאם. העריכה לא נשמרה.`
    : `${name} כבר תפוס/ה על ידי ${conflict.participant} ב${when}. דברו עם אבא כדי לתאם. השריון לא נשמר.`;
}

function setModeUI() {
  $("modeSegment").querySelectorAll(".seg").forEach((x) => x.classList.toggle("active", x.dataset.mode === mode));
  $("destinationBlock").classList.toggle("hidden", mode !== "destination");
  $("manualBlock").classList.toggle("hidden", mode !== "manual");
}

function setHwyUI() {
  $("hwySegment").querySelectorAll(".seg").forEach((x) => x.classList.toggle("active", (x.dataset.hwy === "1") === viaHighway6));
}

function localDateValue(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function localTimeValue(d) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function startEdit(r) {
  editingId = r.id;
  editingOriginal = { ...r };
  selectedCar = carOf(r);
  setCarUI();
  selectedParticipant = r.participant;
  $("participantChips").querySelectorAll(".chip").forEach((x) =>
    x.classList.toggle("active", x.dataset.p === r.participant));
  const starts = new Date(r.starts_at), ends = new Date(r.ends_at);
  $("dateInput").value = localDateValue(starts);
  $("startInput").value = localTimeValue(starts);
  $("endInput").value = localTimeValue(ends);
  viaHighway6 = Boolean(r.via_highway6);
  setHwyUI();
  $("roundTrip").checked = Boolean(r.round_trip);
  chosenPlace = null;
  lastEstimate = null;
  $("suggestions").classList.add("hidden");
  $("searchMsg").textContent = "";
  if (r.destination) {
    mode = "destination";
    $("destInput").value = r.destination;
    $("manualKm").value = "";
    const panel = $("estimatePanel");
    panel.classList.remove("hidden");
    panel.innerHTML = r.km != null
      ? `קילומטרים קיימים: <b>${(+r.km).toFixed(1)} ק״מ</b>${r.via_highway6 ? ` · דרך כביש 6, אגרה משוערת ${fmtMoney(+r.toll || 0)}` : ""}. אם לא תשנו יעד/כביש 6/הלוך־חזור, החישוב יישאר כמות שהוא. לחישוב מחדש בחרו יעד מההצעות.`
      : "בחרו את היעד מההצעות כדי לחשב קילומטרים.";
  } else {
    mode = "manual";
    $("destInput").value = "";
    $("manualKm").value = r.km != null ? r.km : "";
    $("estimatePanel").classList.add("hidden");
  }
  setModeUI();
  $("noteInput").value = r.note || "";
  $("bookTitle").textContent = "עריכת שריון";
  $("saveBtn").textContent = "שמירת עריכה";
  $("cancelEditBtn").classList.remove("hidden");
  showBookError("");
  updateCostPreview();
  showScreen("book");
}

function resetBookingForm() {
  editingId = null;
  editingOriginal = null;
  selectedCar = "chery";
  setCarUI();
  selectedParticipant = null;
  $("participantChips").querySelectorAll(".chip").forEach((x) => x.classList.remove("active"));
  const today = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  $("dateInput").value = localDateValue(today);
  $("startInput").value = `${pad(today.getHours())}:00`;
  $("endInput").value = `${pad(Math.min(23, today.getHours() + 2))}:00`;
  mode = "manual";
  viaHighway6 = false;
  chosenPlace = null;
  lastEstimate = null;
  $("destInput").value = "";
  $("manualKm").value = "";
  $("noteInput").value = "";
  $("roundTrip").checked = true;
  $("suggestions").classList.add("hidden");
  $("searchMsg").textContent = "";
  $("estimatePanel").classList.add("hidden");
  setModeUI();
  setHwyUI();
  $("bookTitle").textContent = "שריון חדש";
  $("saveBtn").textContent = "שמירת שריון";
  $("cancelEditBtn").classList.add("hidden");
  showBookError("");
  updateCostPreview();
}

async function saveBooking() {
  showBookError("");
  if (!selectedParticipant) return showBookError("בחרו מי לוקח את הרכב.");
  const date = $("dateInput").value, startT = $("startInput").value, endT = $("endInput").value;
  if (!date || !startT || !endT) return showBookError("מלאו תאריך ושעות.");
  const starts = new Date(`${date}T${startT}`);
  let ends = new Date(`${date}T${endT}`);
  if (ends <= starts) ends = new Date(ends.getTime() + 24 * 3600 * 1000); // חזרה אחרי חצות
  const maxDate = new Date(); maxDate.setMonth(maxDate.getMonth() + 1); maxDate.setHours(23, 59, 59);
  if (starts > maxDate) return showBookError("אפשר לשריין עד חודש קדימה.");
  const { km, toll } = currentKmAndToll();
  if (km == null) return showBookError(mode === "manual" ? "הזינו כמה קילומטרים." : "בחרו יעד מההצעות וחכו לחישוב המסלול.");

  const isEdit = editingId != null;
  const conflict = findConflict(starts, ends, editingId);
  if (conflict) {
    return showBookError(conflictMessage(conflict, isEdit));
  }

  // שריון חדש בלי קוד: כל אחד יכול לשריין לכולם.
  // עריכה דורשת את קוד בעל השריון; אם שונה המשתתף, גם את קוד המשתתף החדש אם כבר הגדיר.
  if (isEdit && editingOriginal) {
    const ownerOk = await requirePin(editingOriginal.participant, {
      title: `עריכת השריון של ${editingOriginal.participant}`,
      text: `כדי לשמור את העריכה של השריון של ${editingOriginal.participant}, הקישו את הקוד האישי של ${editingOriginal.participant}.`,
      wrongMessage: `קוד שגוי. זה השריון של ${editingOriginal.participant}, ורק הוא/היא יכול/ה לערוך אותו. העריכה לא נשמרה.`,
    });
    if (!ownerOk) return;
    if (selectedParticipant !== editingOriginal.participant) {
      const newOk = await requirePinIfSet(selectedParticipant, {
        title: `העברת השריון ל${selectedParticipant}`,
        text: `כדי להעביר את השריון ל${selectedParticipant}, הקישו את הקוד האישי של ${selectedParticipant}.`,
        wrongMessage: `קוד שגוי של ${selectedParticipant}. אי אפשר להעביר אליו/ה שריון בלי הקוד האישי שלו/ה. העריכה לא נשמרה.`,
      });
      if (!newOk) return;
    }
  }
  const cost = nominalCost(selectedCar, selectedParticipant, km, toll);
  const rec = {
    car: selectedCar,
    participant: selectedParticipant,
    starts_at: starts.toISOString(),
    ends_at: ends.toISOString(),
    destination: mode === "destination" && chosenPlace ? chosenPlace.label : null,
    km: Math.round(km * 10) / 10,
    toll: Math.round(toll * 100) / 100,
    cost: Math.round(cost * 100) / 100,
    via_highway6: mode === "destination" && viaHighway6,
    round_trip: mode === "destination" ? $("roundTrip").checked : false,
    note: $("noteInput").value.trim() || null,
    paid: isEdit && editingOriginal ? Boolean(editingOriginal.paid) : false,
  };
  const btn = $("saveBtn");
  btn.disabled = true; btn.textContent = "שומר…";
  try {
    if (isEdit) {
      await updateReservation(editingId, rec);
    } else {
      const saved = await insertReservation(rec);
      if (!reservations.some((r) => r.id === saved.id)) reservations.push(saved);
    }
    reservations.sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
    resetBookingForm();
    render();
    showScreen("home");
    alert(`${isEdit ? "העריכה נשמרה" : "השריון נשמר"} ✅
${carName(rec.car)} · ${rec.participant} · ${fmtDate(starts)} ${fmtTime(starts)}–${fmtTime(ends)}`);
  } catch (e) {
    if (e.status === 409 || /exclusion|overlap|conflict/i.test(e.body || "")) {
      let msg = isEdit
        ? `אי אפשר לערוך: ${carName(selectedCar)} כבר תפוס/ה בשעות האלה על ידי מישהו אחר. דברו עם אבא כדי לתאם. העריכה לא נשמרה.`
        : `${carName(selectedCar)} כבר תפוס/ה בשעות האלה על ידי מישהו אחר. דברו עם אבא כדי לתאם. השריון לא נשמר.`;
      try {
        await loadReservations();
        const c = findConflict(starts, ends, editingId);
        if (c) msg = conflictMessage(c, isEdit);
        render();
      } catch { /* ignore */ }
      showBookError(msg);
    } else if (/\bcar\b|column|42703|PGRST204/i.test(e.body || "")) {
      showBookError("מסד הנתונים עדיין לא עודכן לרכב השני: צריך להריץ את מיגרציית ה-SQL (הוספת עמודת car) ב-Supabase לפני השמירה.");
    } else if (e.status === 404 || /relation|does not exist|PGRST/i.test(e.body || "")) {
      showBookError("מסד הנתונים עדיין לא מוכן: צריך להריץ את supabase-schema.sql ב-Supabase (ראו README).");
    } else {
      showBookError("השמירה נכשלה. בדקו חיבור ונסו שוב.\n" + e.message);
    }
  } finally {
    btn.disabled = false;
    btn.textContent = editingId != null ? "שמירת עריכה" : "שמירת שריון";
  }
}

/* ---------- אתחול ---------- */
async function init() {
  initSettings();
  initForm();
  initReturnModal();
  initSavedPlaces();
  const banner = $("dbBanner");
  if (!hasDb) {
    banner.classList.remove("hidden");
    banner.textContent = "⚠️ מסד הנתונים לא מחובר: האפליקציה במצב מקומי לבדיקה בלבד, והשריונים נשמרים רק בטלפון הזה. כדי שכל המשפחה תראה אותם שריונים, מלאו SUPABASE_URL ו-SUPABASE_ANON_KEY בקובץ config.js (ראו README).";
  }
  cacheLoad();
  render();
  renderSavedPlaces();
  const placesPromise = loadSavedPlaces().catch((e) => {
    if (!savedPlaces.length) savedPlaces = [];
    if (isSavedPlacesMissing(e)) savedPlaceMsg(SAVED_PLACES_MISSING_MSG, false);
  });
  try {
    try { await loadReservations(); }
    catch (e1) { await new Promise((r) => setTimeout(r, 1000)); await loadReservations(); }
  } catch (e) {
    banner.classList.remove("hidden");
    banner.innerHTML = "⚠️ לא הצלחנו לטעון שריונים מהמסד. בדקו חיבור לאינטרנט ונסו שוב. אם זה קורה בדפדפן של סמסונג, כבו את חסימת המעקב (הגדרות הדפדפן ← פרטיות) או פתחו ב-Chrome. <button type=\"button\" id=\"retryLoad\" class=\"btn\">נסו שוב</button>";
    const rb = $("retryLoad");
    if (rb) rb.addEventListener("click", () => location.reload());
    if (!reservations.length) reservations = [];
  }
  await placesPromise;
  renderSavedPlaces();
  if (hasDb && reservations.length && !("car" in reservations[0])) {
    banner.classList.remove("hidden");
    banner.textContent = "⚠️ מסד הנתונים עדיין לא עודכן לרכב השני (צ׳רי): צריך להריץ את מיגרציית ה-SQL ב-Supabase. עד אז שריונים קיימים מוצגים כסוזי ושמירת שריון חדש עלולה להיכשל.";
  }
  render();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => { /* לא קריטי */ });
  }
}
init();

