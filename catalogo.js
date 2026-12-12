/* ==========================================================================
   NALY BEAUTY — Catálogo público v2 (módulo ES)
   Búsqueda + sugerencias · filtros dinámicos por producto (categoría, marca,
   esencias, tonos, precio…) · filtros en la URL · carrito · pedido en la
   página o por WhatsApp · fotos bajo demanda con caché local.
   Firebase se carga con Firestore Lite (≈4× más liviano que el SDK completo).
   ========================================================================== */

const FB_BASE = "https://www.gstatic.com/firebasejs/10.12.2/";
const firebaseConfig = {
  apiKey: "AIzaSyB1teu8UfHCk4PfQH4NUE2vF8oaP60nAbU",
  authDomain: "naly-beauty.firebaseapp.com",
  projectId: "naly-beauty",
  appId: "1:1050597977569:web:3f0d4d5249b5ac023236a0"
};
// Si en el panel aún no configuras el WhatsApp, se usa este (9 dígitos, sin +51).
const FALLBACK_WA = "";

const PAGE = 24;
const LS = { cart: "nb_pub_cart", cat: "mc_pub", cust: "nb_pub_cust", last: "nb_pub_last", theme: "mc_th" };
const HIDDEN_ATTR = new Set(["Precio antes", "Antes"]);
const FACET_LIMIT = 8;

/* ---------- Utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ESC[c]);
const money = n => "S/ " + (Math.round((+n || 0) * 100) / 100).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const norm = s => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
const lsGet = (k, d = null) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;

function waUrl(phone, text) {
  let p = String(phone || FALLBACK_WA || "").replace(/\D/g, "");
  if (p.length === 9) p = "51" + p;
  return "https://wa.me/" + p + "?text=" + encodeURIComponent(text);
}
function openExternal(url) {
  const a = document.createElement("a");
  a.href = url; a.target = "_blank"; a.rel = "noopener noreferrer";
  document.body.appendChild(a); a.click(); a.remove();
}
const hasWA = () => String((CATALOG.cfg && CATALOG.cfg.whatsapp) || FALLBACK_WA || "").replace(/\D/g, "").length >= 9;
const storeWA = text => waUrl(CATALOG.cfg && CATALOG.cfg.whatsapp, text);

/* ---------- Estado ---------- */
let CATALOG = { cfg: { storeName: "Naly Beauty", whatsapp: "", banner: "" }, secs: [], prods: [] };
let SEC = new Map();
let BYID = new Map();
let GRP = new Map(); // clave de grupo → [variantes]
let PRESETS = [];
let LOADED = false;
let CART = lsGet(LS.cart, []);
if (!Array.isArray(CART)) CART = [];

const FLT = {
  q: "", sec: "", disp: "", onlyOffer: false,
  brands: new Set(), fams: new Set(), paras: new Set(), notes: new Set(),
  attrs: {}, pmin: "", pmax: "", sort: "rel", limit: PAGE
};
const UI = { sel: {}, open: {}, more: new Set(), modalId: "", overlay: "", opener: null, cartDone: false, sending: false };

/* ---------- Preparación de datos (una sola vez por carga) ---------- */
let _SD = new Map();
function secKids(id) { return CATALOG.secs.filter(s => s.pa === id && s.id !== id); }
function secRoots() { const ids = new Set(CATALOG.secs.map(s => s.id)); return CATALOG.secs.filter(s => !s.pa || !ids.has(s.pa)); }
function secDesc(id) {
  if (_SD.has(id)) return _SD.get(id);
  const o = new Set([id]); let ch = true, n = 0;
  while (ch && n++ < 6) { ch = false; CATALOG.secs.forEach(s => { if (s.pa && o.has(s.pa) && !o.has(s.id)) { o.add(s.id); ch = true; } }); }
  _SD.set(id, o); return o;
}
function secRoot(id) { let s = SEC.get(id), n = 0; while (s && s.pa && SEC.has(s.pa) && n++ < 6) s = SEC.get(s.pa); return s ? s.id : id; }
function secPath(id) { const r = []; let s = SEC.get(id), n = 0; while (s && n++ < 6) { r.unshift(s.name); s = SEC.get(s.pa); } return r; }
let HOVER_ROOT = "";
const secTot = id => { let t = 0; secDesc(id).forEach(i => t += (window.SECCNT || {})[i] || 0); return t; };
function renderMega() {
  const sub = $("#cat-subribbon"); if (!sub) return;
  const root = HOVER_ROOT || (FLT.sec ? secRoot(FLT.sec) : "");
  const kids = root ? secKids(root).filter(k => secTot(k.id)) : [];
  sub.className = "cat-subribbon" + (kids.length ? "" : " hide");
  if (!kids.length) { sub.innerHTML = ""; return; }
  const bt = (cls, on, id, html) => `<button type="button" class="${cls}${on ? " on" : ""}" data-act="sec" data-val="${esc(id)}" aria-pressed="${on}">${html}</button>`;
  // Títulos = solo texto (no se hace clic en ellos). Cada apartado va debajo del título (grupo) que se le asignó en el panel.
  const own = id => (window.SECCNT && window.SECCNT[id]) || 0, entries = [];
  kids.forEach(k => {
    const gk = secKids(k.id).filter(x => secTot(x.id));
    if (gk.length) { gk.forEach(g => entries.push({ n: g, l: k.name })); if (own(k.id)) entries.push({ n: k, l: k.name, name: "Otros" }); }
    else entries.push({ n: k, l: k.gr || "" });
  });
  const cols = []; entries.forEach(en => { let c = cols.find(x => x.l === en.l); if (!c) { c = { l: en.l, it: [] }; cols.push(c); } c.it.push(en); });
  cols.sort((a, b) => (a.l ? 1 : 0) - (b.l ? 1 : 0) && 0);
  sub.innerHTML = `<div class="mega-grid" role="group" aria-label="Subcategorías de ${esc(secById(root).name)}">` + cols.map(c =>
    `<div class="mega-col">${c.l ? `<span class="mega-h">${esc(c.l)}</span>` : ""}${c.it.map(en => bt("mega-l", FLT.sec === en.n.id, en.n.id, `${esc(en.name || en.n.name)} <span class="cnt">(${secTot(en.n.id)})</span>`)).join("")}</div>`).join("") + `</div>` + bt("mega-all", FLT.sec === root, root, `Ver todo <span class="mega-all-n">${esc(secById(root).name)} </span>(${secTot(root)})`);
}
function secById(id) { return SEC.get(id) || { id, name: "General", ic: "✨", olf: 0 }; }

function getOfferInfo(p) {
  const price = Number(p.price) || 0;
  let oldPrice = Number(p.oldPrice) || 0;
  if (!oldPrice && p.x) {
    const parsed = parseFloat(String(p.x["Precio antes"] || p.x["Antes"] || "").replace(/[^0-9.]/g, ""));
    if (!isNaN(parsed)) oldPrice = parsed;
  }
  if (oldPrice > price && price > 0) return { isOffer: true, oldPrice, pct: Math.max(1, Math.round((1 - price / oldPrice) * 100)) };
  return { isOffer: false, oldPrice: 0, pct: 0 };
}

function extractNotes(p) {
  const raw = [p.top, p.heart, p.base].filter(Boolean).join(",");
  if (!raw) return [];
  return [...new Set(raw.split(/[,;/]+/).map(s => s.trim()).filter(s => s.length >= 2).map(s => cap(s.toLowerCase())))];
}

function prepare() {
  SEC = new Map((CATALOG.secs || []).map(s => [s.id, s])); _SD = new Map();
  BYID = new Map();
  const prices = [];
  for (const p of CATALOG.prods) {
    p.id = String(p.id);
    p.name = String(p.name || "").replace(/\s+/g, " ").trim();
    p.price = Number(p.price) || 0;
    p.stock = Number(p.stock) || 0;
    p.x = p.x && typeof p.x === "object" ? p.x : {};
    p._o = getOfferInfo(p);
    p._in = p.stock > 0;
    p._notes = extractNotes(p);
    p._attrs = Object.entries(p.x).filter(([k, v]) => !HIDDEN_ATTR.has(k) && String(v ?? "").trim()).map(([k, v]) => [k, String(v).trim()]);
    p._am = Object.fromEntries(p._attrs);
    p._name = norm(p.name);
    p._brand = norm(p.brand);
    p._hay = norm([p.name, p.brand, p.code, p.fam, p.para, p.top, p.heart, p.base, p.notes, secPath(p.sec).join(" "),
      p._o.isOffer ? "oferta descuento rebaja" : "", ...p._attrs.map(([k, v]) => k + " " + v)].join(" "));
    BYID.set(p.id, p);
    if (p.price > 0) prices.push(p.price);
  }
  // Variantes: lo que va después del guion es el tono/talla (ver variantes.js)
  GRP = new Map();
  const VG = window.NB_VAR ? NB_VAR.group(CATALOG.prods) : { map: new Map(), groups: new Map() };
  for (const p of CATALOG.prods) {
    const gi = VG.map.get(p.id);
    if (gi) { p._gk = gi.k; p._g = gi.g; p._v = gi.v; p._hay += " " + norm(gi.g + " " + gi.v); }
  }
  for (const [k, ids] of VG.groups) GRP.set(k, ids.map(id => BYID.get(id)).filter(Boolean));
  PRESETS = buildPresets(prices);
}

function buildPresets(prices) {
  if (prices.length < 6) return [];
  prices.sort((a, b) => a - b);
  const q = f => prices[Math.min(prices.length - 1, Math.floor(prices.length * f))];
  const step = q(0.5) > 200 ? 50 : q(0.5) > 60 ? 10 : 5;
  const cuts = [...new Set([q(0.25), q(0.5), q(0.75)].map(v => Math.max(step, Math.round(v / step) * step)))].sort((a, b) => a - b);
  if (!cuts.length) return [];
  const out = [["", String(cuts[0]), `Hasta ${money(cuts[0]).replace(".00", "")}`]];
  for (let i = 0; i < cuts.length - 1; i++) out.push([String(cuts[i]), String(cuts[i + 1]), `${money(cuts[i]).replace(".00", "")} – ${money(cuts[i + 1]).replace(".00", "")}`]);
  out.push([String(cuts[cuts.length - 1]), "", `Más de ${money(cuts[cuts.length - 1]).replace(".00", "")}`]);
  return out;
}

/* ---------- Filtrado, búsqueda y orden ---------- */
function tokens(q) { return norm(q).split(/\s+/).filter(Boolean); }
function score(p, toks) {
  let s = 0;
  for (const t of toks) {
    if (p._name.startsWith(t)) s += 6;
    else if (p._name.includes(" " + t)) s += 5;
    else if (p._name.includes(t)) s += 4;
    if (p._brand.includes(t)) s += 3;
  }
  return s;
}

function getFiltered(ignore) {
  const toks = tokens(FLT.q);
  const minP = FLT.pmin !== "" ? Number(FLT.pmin) : null;
  const maxP = FLT.pmax !== "" ? Number(FLT.pmax) : null;
  const attrEntries = Object.entries(FLT.attrs).filter(([, s]) => s.size);

  const list = CATALOG.prods.filter(p => {
    if (ignore !== "sec" && FLT.sec && !secDesc(FLT.sec).has(p.sec)) return false;
    if (toks.length && !toks.every(t => p._hay.includes(t))) return false;
    if (ignore !== "offer" && FLT.onlyOffer && !p._o.isOffer) return false;
    if (ignore !== "disp") {
      if (FLT.disp === "in" && !p._in) return false;
      if (FLT.disp === "ord" && p._in) return false;
    }
    if (ignore !== "price") {
      if (minP !== null && p.price < minP) return false;
      if (maxP !== null && p.price > maxP) return false;
    }
    if (ignore !== "brand" && FLT.brands.size && !FLT.brands.has(p.brand || "")) return false;
    if (ignore !== "fam" && FLT.fams.size && !FLT.fams.has(p.fam)) return false;
    if (ignore !== "para" && FLT.paras.size && !FLT.paras.has(p.para)) return false;
    if (ignore !== "notes" && FLT.notes.size && !p._notes.some(n => FLT.notes.has(n))) return false;
    for (const [k, set] of attrEntries) {
      if (ignore === "attr:" + k) continue;
      if (!set.has(p._am[k] || "")) return false;
    }
    return true;
  });

  if (!ignore) {
    const stockFirst = (a, b) => (b._in ? 1 : 0) - (a._in ? 1 : 0);
    const byName = (a, b) => a.name.localeCompare(b.name, "es");
    switch (FLT.sort) {
      case "discount": list.sort((a, b) => b._o.pct - a._o.pct || stockFirst(a, b) || byName(a, b)); break;
      case "price_asc": list.sort((a, b) => a.price - b.price || byName(a, b)); break;
      case "price_desc": list.sort((a, b) => b.price - a.price || byName(a, b)); break;
      case "name_asc": list.sort(byName); break;
      case "stock": list.sort((a, b) => stockFirst(a, b) || byName(a, b)); break;
      default:
        if (toks.length) list.sort((a, b) => score(b, toks) - score(a, toks) || stockFirst(a, b) || b._o.pct - a._o.pct);
        else list.sort((a, b) => stockFirst(a, b) || b._o.pct - a._o.pct || byName(a, b));
    }
  }
  return collapseVariants(list);
}
function collapseVariants(list) { // varias variantes del mismo producto = una sola tarjeta
  const seen = new Set();
  return list.filter(p => { if (!p._gk) return true; if (seen.has(p._gk)) return false; seen.add(p._gk); return true; });
}
function selOf(p) { // variante elegida en la tarjeta (por defecto, la primera de la lista)
  if (!p._gk) return p;
  const s = BYID.get(UI.sel[p._gk]);
  return s && s._gk === p._gk ? s : p;
}
function groupImg(sel) { return sel.img || ((GRP.get(sel._gk) || []).find(v => v.img) || {}).img || ""; }
function varChips(sel, big) {
  const arr = GRP.get(sel._gk) || [], MAX = big ? 80 : 6;
  let shown = arr.slice(0, MAX);
  if (!shown.includes(sel)) shown = [...shown.slice(0, MAX - 1), sel];
  const more = arr.length - shown.length, diff = new Set(arr.map(v => v.price)).size > 1; // precios distintos entre variantes
  return `<div class="vchips${big ? " big" : ""}" role="group" aria-label="Elegir variante">${shown.map(v => `<button type="button" class="vchip${v === sel ? " on" : ""}${v._in ? "" : " oos"}" data-act="var" data-id="${esc(v.id)}" aria-pressed="${v === sel}" title="${esc(v._v + " · " + money(v.price) + (v._in ? "" : " · a pedido"))}">${swatch(v._v)}<span>${esc(v._v)}</span>${diff ? `<em class="vp">${money(v.price)}</em>` : ""}</button>`).join("")}${more > 0 ? `<button type="button" class="vchip more" data-act="open" data-id="${esc(sel.id)}">+${more} más</button>` : ""}</div>`;
}

function countMap(list, fn) {
  const m = new Map();
  for (const p of list) {
    const v = fn(p);
    for (const x of (Array.isArray(v) ? v : [v])) {
      const k = String(x ?? "").trim();
      if (k) m.set(k, (m.get(k) || 0) + 1);
    }
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
}

/* ---------- URL (filtros compartibles) ---------- */
function buildUrl() {
  const u = new URLSearchParams();
  if (FLT.q) u.set("q", FLT.q);
  if (FLT.sec) u.set("c", FLT.sec);
  if (FLT.onlyOffer) u.set("oferta", "1");
  if (FLT.disp) u.set("disp", FLT.disp);
  if (FLT.pmin !== "") u.set("min", FLT.pmin);
  if (FLT.pmax !== "") u.set("max", FLT.pmax);
  FLT.brands.forEach(v => u.append("marca", v));
  FLT.paras.forEach(v => u.append("para", v));
  FLT.fams.forEach(v => u.append("familia", v));
  FLT.notes.forEach(v => u.append("esencia", v));
  for (const [k, s] of Object.entries(FLT.attrs)) s.forEach(v => u.append("a." + k, v));
  if (FLT.sort !== "rel") u.set("orden", FLT.sort);
  if (UI.modalId) u.set("p", UI.modalId);
  const s = u.toString();
  return location.pathname + (s ? "?" + s : "");
}
function syncUrl() {
  try { history.replaceState(history.state, "", buildUrl()); } catch (e) {}
}
function readUrl() {
  const u = new URLSearchParams(location.search);
  FLT.q = u.get("q") || "";
  FLT.sec = u.get("c") || "";
  FLT.onlyOffer = u.get("oferta") === "1";
  FLT.disp = ["in", "ord"].includes(u.get("disp")) ? u.get("disp") : "";
  FLT.pmin = /^\d+(\.\d+)?$/.test(u.get("min") || "") ? u.get("min") : "";
  FLT.pmax = /^\d+(\.\d+)?$/.test(u.get("max") || "") ? u.get("max") : "";
  u.getAll("marca").forEach(v => FLT.brands.add(v));
  u.getAll("para").forEach(v => FLT.paras.add(v));
  u.getAll("familia").forEach(v => FLT.fams.add(v));
  u.getAll("esencia").forEach(v => FLT.notes.add(v));
  for (const [k, v] of u.entries()) if (k.startsWith("a.")) (FLT.attrs[k.slice(2)] ||= new Set()).add(v);
  const o = u.get("orden");
  FLT.sort = ["discount", "stock", "price_asc", "price_desc", "name_asc"].includes(o) ? o : "rel";
  return u.get("p") || "";
}

/* ---------- Tema ---------- */
const thGet = () => { try { return localStorage.getItem(LS.theme) || "auto"; } catch (e) { return "auto"; } };
function applyTheme() {
  const t = thGet();
  if (t === "light" || t === "dark") document.documentElement.setAttribute("data-theme", t);
  else document.documentElement.removeAttribute("data-theme");
  const b = $("#cat-theme-btn");
  if (b) b.textContent = { auto: "🌓", light: "☀️", dark: "🌙" }[t] || "🌓";
}
function cycTheme() {
  const next = { auto: "light", light: "dark", dark: "auto" }[thGet()] || "auto";
  try { next === "auto" ? localStorage.removeItem(LS.theme) : localStorage.setItem(LS.theme, next); } catch (e) {}
  applyTheme();
}

/* ---------- Toast ---------- */
let toastTimer = 0;
function toast(msg, action) {
  $("#cat-toast")?.remove();
  const d = document.createElement("div");
  d.id = "cat-toast";
  d.className = "toast";
  d.setAttribute("role", "status");
  d.append(msg);
  if (action) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "toast-act"; b.textContent = action.label;
    b.onclick = () => { d.remove(); action.fn(); };
    d.append(b);
  }
  document.body.appendChild(d);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => d.remove(), action ? 4200 : 2600);
}

/* ==========================================================================
   FIREBASE (Firestore Lite) + FOTOS CON CACHÉ
   ========================================================================== */
const FB = { ready: null, catalog: null, photo: null, addOrder: null };
function initFirebase() {
  FB.ready = (async () => {
    try {
      const [{ initializeApp }, { getFirestore, doc, getDoc, collection, addDoc }] = await Promise.all([
        import(FB_BASE + "firebase-app.js"),
        import(FB_BASE + "firebase-firestore-lite.js")
      ]);
      const db = getFirestore(initializeApp(firebaseConfig));
      FB.catalog = async () => { const s = await getDoc(doc(db, "catalogo", "publico")); return s.exists() ? s.data() : null; };
      FB.photo = async id => { const s = await getDoc(doc(db, "fotos", id)); return s.exists() ? s.data().d : null; };
      FB.addOrder = payload => addDoc(collection(db, "pedidos_web"), payload);
      return true;
    } catch (e) {
      console.warn("Firebase no disponible:", e);
      return false;
    }
  })();
}

const PH = new Map();
const PQ = new Map();
const photoQueue = [];
let photoActive = 0;
let idbP = null;
function idb() {
  return idbP ||= new Promise(res => {
    try {
      const r = indexedDB.open("nb-cat", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("fotos");
      r.onsuccess = () => res(r.result);
      r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
}
async function idbGet(id) {
  const db = await idb();
  if (!db) return null;
  return new Promise(res => {
    try { const q = db.transaction("fotos").objectStore("fotos").get(id); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }
    catch (e) { res(null); }
  });
}
async function idbPut(id, v) {
  const db = await idb();
  if (!db) return;
  try { db.transaction("fotos", "readwrite").objectStore("fotos").put(v, id); } catch (e) {}
}

function applyPhoto(id, src) {
  $$(`img[data-img="${CSS.escape(id)}"]`).forEach(el => {
    el.src = src;
    el.classList.remove("hide");
    el.nextElementSibling?.classList.add("hide");
  });
}
function loadPhoto(id) {
  if (!id) return Promise.resolve(null);
  if (PH.has(id)) return Promise.resolve(PH.get(id));
  if (PQ.has(id)) return PQ.get(id);
  const p = new Promise(resolve => { photoQueue.push({ id, resolve }); pumpPhotos(); });
  PQ.set(id, p);
  return p;
}
function pumpPhotos() {
  while (photoActive < 4 && photoQueue.length) {
    const { id, resolve } = photoQueue.shift();
    photoActive++;
    (async () => {
      let v = await idbGet(id);
      if (!v && (await FB.ready) && FB.photo) {
        try { v = await FB.photo(id); } catch (e) { v = null; }
        if (v) idbPut(id, v);
      }
      if (v) { PH.set(id, v); applyPhoto(id, v); }
      PQ.delete(id);
      resolve(v || null);
    })().finally(() => { photoActive--; pumpPhotos(); });
  }
}
const io = "IntersectionObserver" in window
  ? new IntersectionObserver(es => es.forEach(e => {
      if (e.isIntersecting) { io.unobserve(e.target); loadPhoto(e.target.dataset.lazy); }
    }), { rootMargin: "500px" })
  : null;
function watchPhotos(root = document) {
  $$("[data-lazy]", root).forEach(el => {
    if (PH.has(el.dataset.lazy)) return;
    io ? io.observe(el) : loadPhoto(el.dataset.lazy);
  });
}
function imgTag(id, alt, ph) {
  const src = id ? PH.get(id) || "" : "";
  return id
    ? `<img data-img="${esc(id)}" ${src ? `src="${src}"` : ""} alt="${esc(alt)}" width="320" height="320" decoding="async" class="${src ? "" : "hide"}"><span class="pcard-ph ${src ? "hide" : ""}" aria-hidden="true">${esc(ph)}</span>`
    : `<span class="pcard-ph" aria-hidden="true">${esc(ph)}</span>`;
}

/* ==========================================================================
   RENDER: categorías, facetas, chips, grilla
   ========================================================================== */
const COLORS = {
  rojo: "#c62828", rosa: "#f06292", rosado: "#f48fb1", fucsia: "#d81b60", coral: "#ff7043", naranja: "#fb8c00", durazno: "#ffb38a", melocoton: "#ffb38a",
  nude: "#d9b8a0", beige: "#e3cfb4", marron: "#6d4c41", cafe: "#6d4c41", chocolate: "#4e342e", vino: "#7b1e3a", burdeos: "#7b1e3a", guinda: "#7b1e3a", borgona: "#7b1e3a",
  morado: "#7e57c2", lila: "#b39ddb", violeta: "#8e24aa", azul: "#1e66c9", celeste: "#64b5f6", turquesa: "#26a69a", verde: "#2e7d32", oliva: "#808000",
  amarillo: "#fdd835", dorado: "#d4af37", oro: "#d4af37", plateado: "#b0b7bd", plata: "#b0b7bd", negro: "#212121", blanco: "#f5f5f5", gris: "#9e9e9e", transparente: "#e8eef2", cobre: "#b87333", bronce: "#a8743a"
};
function swatch(v) {
  const c = COLORS[norm(v).split(/[\s/,-]+/)[0]];
  return c ? `<i class="sw" style="background:${c}" aria-hidden="true"></i>` : "";
}

function renderRibbon() {
  const el = $("#cat-ribbon");
  if (!el) return;
  const counts = {};
  let offers = 0;
  CATALOG.prods.forEach(p => { counts[p.sec] = (counts[p.sec] || 0) + 1; if (p._o.isOffer) offers++; });
  const b = (on, act, val, html, cls = "") => `<button type="button" class="cat-ribbon-btn ${cls} ${on ? "on" : ""}" data-act="${act}" data-val="${esc(val)}" aria-pressed="${on}">${html}</button>`;
  const out = [b(!FLT.sec && !FLT.onlyOffer, "ribbon-all", "", `✨ Todos <span class="cnt">(${CATALOG.prods.length})</span>`)];
  if (offers) out.push(b(FLT.onlyOffer, "offer-toggle", "", `🔥 Ofertas <span class="cnt">(${offers})</span>`, "offer-pill"));
  const tc = id => { let t = 0; secDesc(id).forEach(i => t += counts[i] || 0); return t; };
  const curRoot = FLT.sec ? secRoot(FLT.sec) : "";
  secRoots().forEach(s => { const n = tc(s.id); if (n) out.push(b(curRoot === s.id, "sec", s.id, `${esc(s.ic || "📁")} ${esc(s.name)} <span class="cnt">(${n})</span>`)); });
  window.SECCNT = counts; renderMega();
  el.innerHTML = out.join("");
}

function facetGroup(key, title, body, defOpen = true) {
  const open = key in UI.open ? UI.open[key] : defOpen;
  return `<details class="facet-group" data-g="${esc(key)}" ${open ? "open" : ""}><summary>${title}</summary>${body}</details>`;
}
function facetOpts(type, entries, selected, extra = "", attrKey = "") {
  const gk = type + (attrKey ? ":" + attrKey : "");
  const showAll = UI.more.has(gk);
  const shown = showAll ? entries : entries.filter(([v], i) => i < FACET_LIMIT || selected.has(v));
  const opts = shown.map(([v, c]) => `
    <label class="facet-opt"><input type="checkbox" data-act="facet" data-type="${type}" data-key="${esc(attrKey)}" data-val="${esc(v)}" data-fk="${esc(gk + "=" + v)}" ${selected.has(v) ? "checked" : ""}>
      ${extra === "sw" ? swatch(v) : ""}<span class="fl">${esc(v)}</span><span class="fcnt">${c}</span></label>`).join("");
  const more = entries.length > FACET_LIMIT
    ? `<button type="button" class="facet-more" data-act="more" data-gk="${esc(gk)}">${showAll ? "Ver menos" : `Ver ${entries.length - shown.length} más`}</button>` : "";
  return `<div class="facet-list">${opts}</div>${more}`;
}

function renderFacets() {
  const wrap = $("#cat-facets");
  if (!wrap) return;
  const side = $("#cat-sidebar");
  const scroll = side ? side.scrollTop : 0;
  const wrapScroll = wrap.scrollTop;
  const focusKey = document.activeElement && wrap.contains(document.activeElement) ? document.activeElement.dataset.fk || document.activeElement.id : "";

  const bSec = getFiltered("sec"), bDisp = getFiltered("disp"), bOffer = getFiltered("offer");
  const offerCount = bOffer.filter(p => p._o.isOffer).length;
  let h = "";

  if (offerCount || FLT.onlyOffer) {
    h += facetGroup("offer", "🔥 Ofertas", `<div class="facet-list"><label class="facet-opt"><input type="checkbox" data-act="offer-check" data-fk="offer" ${FLT.onlyOffer ? "checked" : ""}><span class="fl"><b>Solo productos en oferta</b></span><span class="fcnt">${offerCount}</span></label></div>`);
  }

  const secCounts = new Map(countMap(bSec, p => p.sec));
  h += facetGroup("sec", "Categoría", `<div class="facet-list">
    <label class="facet-opt"><input type="radio" name="f_sec" data-act="sec-radio" data-val="" data-fk="sec=" ${!FLT.sec ? "checked" : ""}><span class="fl">Todas</span><span class="fcnt">${bSec.length}</span></label>
    ${(() => { const tcs = id => { let t = 0; secDesc(id).forEach(i => t += secCounts.get(i) || 0); return t; };
      const walk = (s, dep) => [[s, dep], ...secKids(s.id).flatMap(k => walk(k, dep + 1))];
      return secRoots().flatMap(r => walk(r, 0)).filter(([s]) => tcs(s.id) || FLT.sec === s.id).map(([s, dep]) => `<label class="facet-opt" style="padding-left:${dep * 18}px"><input type="radio" name="f_sec" data-act="sec-radio" data-val="${esc(s.id)}" data-fk="sec=${esc(s.id)}" ${FLT.sec === s.id ? "checked" : ""}><span class="fl">${dep ? "↳ " : ""}${esc(s.ic || "")} ${esc(s.name)}</span><span class="fcnt">${tcs(s.id)}</span></label>`).join(""); })()}</div>`);

  const inC = bDisp.filter(p => p._in).length, ordC = bDisp.length - inC;
  const dr = (v, lbl, c) => `<label class="facet-opt"><input type="radio" name="f_disp" data-act="disp" data-val="${v}" data-fk="disp=${v}" ${FLT.disp === v ? "checked" : ""}><span class="fl">${lbl}</span><span class="fcnt">${c}</span></label>`;
  h += facetGroup("disp", "Disponibilidad", `<div class="facet-list">${dr("", "Todos", bDisp.length)}${dr("in", "En stock inmediato", inC)}${dr("ord", "A pedido", ordC)}</div>`);

  h += facetGroup("price", "Precio (S/)", `
    <div class="facet-price-row">
      <input type="number" inputmode="numeric" min="0" id="f-pmin" placeholder="Mín" value="${esc(FLT.pmin)}" aria-label="Precio mínimo" data-act="price-input" data-fk="f-pmin">
      <input type="number" inputmode="numeric" min="0" id="f-pmax" placeholder="Máx" value="${esc(FLT.pmax)}" aria-label="Precio máximo" data-act="price-input" data-fk="f-pmax">
    </div>
    <div class="facet-presets">${PRESETS.map(([a, b, l]) => `<button type="button" class="facet-preset ${String(FLT.pmin) === a && String(FLT.pmax) === b ? "on" : ""}" data-act="price" data-min="${a}" data-max="${b}">${l}</button>`).join("")}</div>`);

  const brands = countMap(getFiltered("brand"), p => p.brand);
  if (brands.length) h += facetGroup("brand", "Marca", facetOpts("brand", brands, FLT.brands));

  const scope = FLT.sec ? CATALOG.prods.filter(p => p.sec === FLT.sec) : CATALOG.prods;
  if (scope.some(p => secById(p.sec).olf || p.fam || p.top || p.heart || p.base)) {
    const paras = countMap(getFiltered("para"), p => p.para);
    if (paras.length) h += facetGroup("para", "Para", facetOpts("para", paras, FLT.paras));
    const fams = countMap(getFiltered("fam"), p => p.fam);
    if (fams.length) h += facetGroup("fam", "Familia olfativa", facetOpts("fam", fams, FLT.fams));
    const notes = countMap(getFiltered("notes"), p => p._notes);
    if (notes.length) h += facetGroup("notes", "Esencias / Notas", facetOpts("notes", notes, FLT.notes), false);
  }

  const keys = new Set();
  scope.forEach(p => p._attrs.forEach(([k]) => keys.add(k)));
  [...keys].sort((a, b) => a.localeCompare(b, "es")).forEach((k, i) => {
    const vals = countMap(getFiltered("attr:" + k), p => p._am[k] || "");
    if (!vals.length) return;
    h += facetGroup("attr:" + k, esc(k), facetOpts("attr", vals, FLT.attrs[k] || new Set(), /tono|color|matiz|shade/i.test(k) ? "sw" : "", k), i < 3);
  });

  wrap.innerHTML = h;
  if (side) side.scrollTop = scroll;
  wrap.scrollTop = wrapScroll;
  if (focusKey) {
    const el = $$("[data-fk],[id]", wrap).find(e => (e.dataset.fk || e.id) === focusKey);
    if (el && el !== document.activeElement) el.focus({ preventScroll: true });
  }
}

function renderChips() {
  const el = $("#cat-active-chips"), badge = $("#cat-filter-count");
  if (!el) return;
  const c = [];
  const add = (lbl, act, extra = "") => c.push(`<button type="button" class="cat-fchip" data-act="${act}" ${extra} aria-label="Quitar filtro ${esc(lbl)}">${esc(lbl)} ✕</button>`);
  if (FLT.onlyOffer) add("🔥 Solo ofertas", "offer-off");
  if (FLT.sec) add(`Categoría: ${secById(FLT.sec).name}`, "sec", 'data-val=""');
  if (FLT.disp) add(FLT.disp === "in" ? "En stock inmediato" : "A pedido", "disp", 'data-val=""');
  if (FLT.pmin !== "" || FLT.pmax !== "") add(FLT.pmin !== "" && FLT.pmax !== "" ? `S/ ${FLT.pmin} – ${FLT.pmax}` : FLT.pmin !== "" ? `Desde S/ ${FLT.pmin}` : `Hasta S/ ${FLT.pmax}`, "price-clear");
  const set = (s, type, label, key = "") => s.forEach(v => add(`${label}: ${v}`, "facet-off", `data-type="${type}" data-key="${esc(key)}" data-val="${esc(v)}"`));
  set(FLT.brands, "brand", "Marca"); set(FLT.paras, "para", "Para"); set(FLT.fams, "fam", "Familia"); set(FLT.notes, "notes", "Esencia");
  Object.entries(FLT.attrs).forEach(([k, s]) => set(s, "attr", k, k));
  const n = c.length + (FLT.q ? 1 : 0);
  if (badge) { badge.textContent = n; badge.classList.toggle("hide", !n); }
  el.classList.toggle("hide", !c.length);
  el.innerHTML = c.length ? c.join("") + `<button type="button" class="cat-fchip-clear" data-act="clear">Limpiar todo</button>` : "";
}

function actHtml(p, big) {
  const it = CART.find(x => x.id === p.id);
  if (it) return `<div class="pcard-qty ${big ? "big" : ""}" role="group" aria-label="Cantidad de ${esc(p.name)} en el carrito">
    <button type="button" class="s" data-act="dec" data-id="${esc(p.id)}" aria-label="Quitar uno">−</button><b aria-live="polite">${it.qty}</b>
    <button type="button" class="s" data-act="inc" data-id="${esc(p.id)}" aria-label="Agregar uno más">+</button></div>`;
  return `<button type="button" class="pcard-add" data-act="add" data-id="${esc(p.id)}">＋ Agregar al carrito</button>`;
}

function cardHtml(p0) {
  const p = selOf(p0), gk = p._gk, s = secById(p.sec), o = p._o;
  const nVar = gk ? (GRP.get(gk) || []).length : 0;
  const tags = [p.fam, p.para, ...p._attrs.filter(([k]) => norm(k) !== "categoria").map(([k, v]) => `${k}: ${v}`)].filter(Boolean).slice(0, 2);
  const stockLbl = p._in ? (p.stock <= 3 ? `¡Últimas ${p.stock}!` : "En stock") : "A pedido";
  const href = esc(location.pathname + "?p=" + encodeURIComponent(p.id));
  const title = gk ? p._g : p.name, img = gk ? groupImg(p) : p.img;
  return `
  <article class="pcard${gk ? " has-var" : ""}" data-card="${esc(gk || p.id)}">
    <a class="pcard-img" href="${href}" data-act="open" data-id="${esc(p.id)}" ${img ? `data-lazy="${esc(img)}"` : ""} aria-label="Ver detalles de ${esc(p.name)}">
      ${imgTag(img, title, s.ic || "🌸")}
      <span class="pcard-badge ${p._in ? "in" : "ord"}">${stockLbl}</span>
      ${o.isOffer ? `<span class="pcard-offer-badge">-${o.pct}%</span>` : ""}
      ${gk ? `<span class="pcard-var-badge">${nVar} variantes</span>` : ""}
    </a>
    <div class="pcard-body">
      <div class="pcard-brand">${esc(p.brand || s.name)}</div>
      <a class="pcard-title" href="${href}" data-act="open" data-id="${esc(p.id)}">${esc(title)}</a>
      ${gk ? varChips(p) : ""}
      ${tags.length && !gk ? `<div class="pcard-meta">${tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
      <div class="pcard-foot">
        <div class="pcard-price-row"><div class="pcard-price">${money(p.price)}</div>${o.isOffer ? `<span class="pcard-old-price">${money(o.oldPrice)}</span>` : ""}</div>
        <div class="pcard-act" data-slot="${esc(p.id)}">${actHtml(p)}</div>
      </div>
    </div>
  </article>`;
}

function renderGrid() {
  const grid = $("#cat-grid"), cnt = $("#cat-result-count"), more = $("#cat-load-more-wrap");
  if (!grid) return;
  if (!LOADED && !CATALOG.prods.length) {
    grid.setAttribute("aria-busy", "true");
    grid.innerHTML = Array.from({ length: 8 }, () => `<div class="pcard sk" aria-hidden="true"><div class="pcard-img"></div><div class="pcard-body"><i></i><i></i><i class="w50"></i></div></div>`).join("");
    more?.classList.add("hide");
    return;
  }
  grid.removeAttribute("aria-busy");
  const list = getFiltered();
  if (cnt) cnt.innerHTML = `<b>${list.length}</b> producto${list.length === 1 ? "" : "s"}${FLT.q ? ` para “${esc(FLT.q)}”` : ""}`;

  if (!list.length) {
    const none = !CATALOG.prods.length;
    const q = FLT.q.trim();
    grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1">
      <div class="es-ic">${none ? "🌸" : "🔍"}</div>
      <b>${none ? "Estamos preparando el catálogo" : "No encontramos productos con esos filtros"}</b>
      <p class="mu">${none ? "Vuelve en unos minutos o escríbenos por WhatsApp." : "Prueba quitando algún filtro o con otra palabra. También podemos conseguirlo a pedido."}</p>
      <div class="r" style="justify-content:center">
        ${none ? "" : `<button type="button" class="s" data-act="clear">Ver todo el catálogo</button>`}
        <button type="button" class="cat-wa-btn-inline" data-act="wa-ask" data-q="${esc(q)}">💬 ${q ? "Preguntar por “" + esc(q.slice(0, 24)) + "”" : "Escribirnos por WhatsApp"}</button>
      </div></div>`;
    more?.classList.add("hide");
    return;
  }
  grid.innerHTML = list.slice(0, FLT.limit).map(cardHtml).join("");
  more?.classList.toggle("hide", list.length <= FLT.limit);
  watchPhotos(grid);
  const ap = $("#cat-apply-mobile");
  if (ap) ap.textContent = `Ver ${list.length} resultado${list.length === 1 ? "" : "s"}`;
}

function renderAll() {
  renderRibbon(); renderFacets(); renderChips(); renderGrid(); updateCartBadge(); updateWaFloat(); updateTitle(); syncUrl();
}
function renderResults() { // al cambiar solo la búsqueda / orden
  renderRibbon(); renderFacets(); renderChips(); renderGrid(); updateTitle(); syncUrl();
}
function updateTitle() {
  const base = (CATALOG.cfg && CATALOG.cfg.storeName) || "Naly Beauty";
  const part = FLT.sec ? secById(FLT.sec).name : FLT.onlyOffer ? "Ofertas" : "";
  document.title = (part ? part + " · " : FLT.q ? `“${FLT.q}” · ` : "") + base + " — Catálogo Online";
}
function updateWaFloat() {
  const b = $("#cat-wa-float");
  if (b) b.href = storeWA("Hola Naly Beauty 🌸, estoy viendo tu catálogo online y tengo una consulta:");
}

/* ---------- Mutaciones de filtros ---------- */
function resetPage() { FLT.limit = PAGE; }
function setSec(id) {
  FLT.sec = id; FLT.fams.clear(); FLT.paras.clear(); FLT.notes.clear(); FLT.attrs = {}; FLT.brands.clear(); resetPage();
  renderAll(); if (id || UI.overlay !== "filters") scrollToResults();
}
function toggleFacet(type, val, key, force) {
  const set = type === "brand" ? FLT.brands : type === "fam" ? FLT.fams : type === "para" ? FLT.paras : type === "notes" ? FLT.notes
    : (FLT.attrs[key] ||= new Set());
  const on = force ?? !set.has(val);
  on ? set.add(val) : set.delete(val);
  if (type === "attr" && !set.size) delete FLT.attrs[key];
  resetPage(); renderAll();
}
function setPrice(a, b) {
  if (String(FLT.pmin) === String(a) && String(FLT.pmax) === String(b)) { FLT.pmin = ""; FLT.pmax = ""; }
  else { FLT.pmin = a; FLT.pmax = b; }
  resetPage(); renderAll();
}
function clearAll() {
  Object.assign(FLT, { q: "", sec: "", disp: "", onlyOffer: false, pmin: "", pmax: "", attrs: {} });
  ["brands", "fams", "paras", "notes"].forEach(k => FLT[k].clear());
  resetPage();
  const qi = $("#cat-q"); if (qi) qi.value = "";
  $("#cat-q-clear")?.classList.add("hide");
  hideSuggest(); renderAll();
}
function scrollToResults() {
  if (matchMedia("(min-width:960px)").matches) { const t = $(".cat-toolbar"); if (t && t.getBoundingClientRect().top < 0) t.scrollIntoView({ block: "start", behavior: "smooth" }); }
}

/* ==========================================================================
   BÚSQUEDA CON SUGERENCIAS
   ========================================================================== */
let sgItems = [], sgIdx = -1;
function renderSuggest() {
  const box = $("#cat-suggest"), qi = $("#cat-q");
  if (!box || !qi) return;
  const toks = tokens(qi.value);
  if (qi.value.trim().length < 2 || !CATALOG.prods.length) return hideSuggest();
  const q = toks.join(" ");
  const prods = CATALOG.prods.filter(p => toks.every(t => p._hay.includes(t))).sort((a, b) => score(b, toks) - score(a, toks)).slice(0, 5);
  const brands = [...new Set(CATALOG.prods.map(p => p.brand).filter(b => b && norm(b).includes(q)))].slice(0, 3);
  const secs = CATALOG.secs.filter(s => norm(s.name).includes(q)).slice(0, 2);
  const notes = [...new Set(CATALOG.prods.flatMap(p => p._notes).filter(n => norm(n).includes(q)))].slice(0, 3);
  sgItems = [
    ...secs.map(s => ({ t: "sec", v: s.id, l: `${s.ic || ""} ${s.name}`, h: "Categoría" })),
    ...brands.map(b => ({ t: "brand", v: b, l: b, h: "Marca" })),
    ...notes.map(n => ({ t: "notes", v: n, l: n, h: "Esencia" })),
    ...prods.map(p => ({ t: "prod", v: p.id, l: p.name, h: money(p.price), img: p.img, ic: secById(p.sec).ic }))
  ];
  sgIdx = -1;
  if (!sgItems.length) return hideSuggest();
  box.innerHTML = sgItems.map((s, i) => `<button type="button" role="option" id="sg-${i}" class="sg-item" data-act="sg" data-i="${i}">
    ${s.t === "prod" ? `<span class="sg-th">${s.img && PH.get(s.img) ? `<img src="${PH.get(s.img)}" alt="">` : esc(s.ic || "🌸")}</span>` : `<span class="sg-th sg-ic">${s.t === "sec" ? "📁" : s.t === "brand" ? "🏷️" : "🌿"}</span>`}
    <span class="sg-l">${esc(s.l)}</span><span class="sg-h">${esc(s.h)}</span></button>`).join("");
  box.classList.remove("hide");
  qi.setAttribute("aria-expanded", "true");
}
function hideSuggest() {
  $("#cat-suggest")?.classList.add("hide");
  const qi = $("#cat-q"); qi?.setAttribute("aria-expanded", "false"); qi?.removeAttribute("aria-activedescendant");
  sgItems = []; sgIdx = -1;
}
function pickSuggest(i) {
  const s = sgItems[i]; if (!s) return;
  hideSuggest();
  if (s.t === "prod") return openProduct(s.v);
  const qi = $("#cat-q"); if (qi) qi.value = ""; FLT.q = ""; $("#cat-q-clear")?.classList.add("hide");
  if (s.t === "sec") setSec(s.v);
  else toggleFacet(s.t, s.v, "", true);
}
function moveSuggest(d) {
  if (!sgItems.length) return;
  sgIdx = (sgIdx + d + sgItems.length) % sgItems.length;
  $$(".sg-item").forEach((e, i) => e.classList.toggle("on", i === sgIdx));
  $("#cat-q").setAttribute("aria-activedescendant", "sg-" + sgIdx);
}

/* ==========================================================================
   OVERLAYS (producto, carrito, filtros) con botón "Atrás" del celular
   ========================================================================== */
function overlayEls(kind) {
  return {
    modal: [$("#cat-product-modal")],
    cart: [$("#cat-cart-drawer"), $("#cat-cart-backdrop")],
    filters: [$("#cat-sidebar"), $("#cat-sidebar-backdrop")]
  }[kind] || [];
}
function showOverlay(kind) {
  if (UI.overlay && UI.overlay !== kind) hideOverlayDom();
  if (UI.overlay !== kind) {
    UI.opener = document.activeElement;
    try {
      if (history.state && history.state.ov) history.replaceState({ ov: kind }, "", buildUrl());
      else history.pushState({ ov: kind }, "", buildUrl());
    } catch (e) {}
  }
  UI.overlay = kind;
  if (kind === "cart") $("#cat-toast")?.remove();
  const [a, b] = overlayEls(kind);
  if (kind === "filters") { a.classList.add("open"); b.classList.remove("hide"); }
  else { a.classList.remove("hide"); b?.classList.remove("hide"); }
  document.body.classList.add("noscroll");
  $("#cat-wa-float")?.classList.add("hide");
  setTimeout(() => (a.querySelector("[data-autofocus]") || a.querySelector("button, input, a[href]"))?.focus({ preventScroll: true }), 30);
}
function hideOverlayDom() {
  const kind = UI.overlay; if (!kind) return;
  const [a, b] = overlayEls(kind);
  if (kind === "filters") { a.classList.remove("open"); b.classList.add("hide"); }
  else { a.classList.add("hide"); b?.classList.add("hide"); }
  if (kind === "modal") { a.innerHTML = ""; UI.modalId = ""; }
  UI.overlay = "";
  document.body.classList.remove("noscroll");
  $("#cat-wa-float")?.classList.remove("hide");
  try { UI.opener?.focus?.({ preventScroll: true }); } catch (e) {}
  syncUrl();
}
function closeOverlay() {
  if (!UI.overlay) return;
  if (history.state && history.state.ov) history.back();
  else hideOverlayDom();
}
addEventListener("popstate", () => { if (UI.overlay) hideOverlayDom(); });

function trapFocus(e) {
  if (e.key !== "Tab" || !UI.overlay) return;
  const root = UI.overlay === "modal" ? $("#cat-product-modal") : UI.overlay === "cart" ? $("#cat-cart-drawer") : $("#cat-sidebar");
  const f = $$("button:not([disabled]), a[href], input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex='-1'])", root).filter(x => x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f[f.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  else if (!root.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
}

/* ---------- Modal de producto ---------- */
function openProduct(id) {
  const p = BYID.get(String(id)), m = $("#cat-product-modal");
  if (!p || !m) return;
  UI.modalId = p.id;
  if (p._gk) UI.sel[p._gk] = p.id;
  const s = secById(p.sec), o = p._o, gk = p._gk, pimg = gk ? groupImg(p) : p.img;
  const hasOlf = p.fam || p.top || p.heart || p.base || p.para;
  const ask = storeWA(`Hola Naly Beauty 🌸, quiero consultar por: ${p.name} (${money(p.price)})`);
  const rel = collapseVariants(CATALOG.prods.filter(x => x.id !== p.id && x.sec === p.sec && (!gk || x._gk !== gk)))
    .sort((a, b) => ((b.fam && b.fam === p.fam) - (a.fam && a.fam === p.fam)) || ((b.brand && b.brand === p.brand) - (a.brand && a.brand === p.brand)) || (b._in - a._in))
    .slice(0, 4);
  m.innerHTML = `
    <div class="modal-card pm-card" role="document">
      <div class="row" style="margin-bottom:10px">
        <span class="tag">${esc(s.ic || "")} ${esc(s.name)}</span>
        <button class="d f" type="button" data-act="close" data-autofocus aria-label="Cerrar">✕</button>
      </div>
      <div class="pm-grid">
        <div class="pm-photo ${pimg ? "" : "noimg"}" ${pimg ? `data-lazy="${esc(pimg)}"` : ""} style="position:relative">
          ${imgTag(pimg, p.name, s.ic || "🌸")}
          ${o.isOffer ? `<span class="pcard-offer-badge">-${o.pct}%</span>` : ""}
        </div>
        <div>
          <div class="pcard-brand">${esc(p.brand || "Naly Beauty")}${p.code ? " · Cód. " + esc(p.code) : ""}</div>
          <h2 id="cat-pm-title" class="pm-title">${esc(gk ? p._g : p.name)}</h2>
          ${gk ? `<div class="pm-var-h">Variante: <b>${esc(p._v)}</b> <span class="mu">(${(GRP.get(gk) || []).length} disponibles)</span></div>${varChips(p, true)}` : ""}
          <div class="pm-price">
            <span class="pcard-price" style="font-size:1.55rem">${money(p.price)}</span>
            ${o.isOffer ? `<span class="pcard-old-price" style="font-size:1rem">${money(o.oldPrice)}</span><span class="st-badge st-bad">Ahorras ${money(o.oldPrice - p.price)}</span>` : ""}
            <span class="st-badge ${p._in ? "st-ok" : "st-warn"}">${p._in ? `✓ En stock (${p.stock})` : "⏳ A pedido"}</span>
          </div>
          ${hasOlf ? `<div class="pm-olf"><b>🌸 Perfil olfativo</b>
            ${p.fam ? `<div><b>Familia:</b> ${esc(p.fam)}</div>` : ""}${p.para ? `<div><b>Para:</b> ${esc(p.para)}</div>` : ""}
            ${p.top ? `<div><b>Salida:</b> ${esc(p.top)}</div>` : ""}${p.heart ? `<div><b>Corazón:</b> ${esc(p.heart)}</div>` : ""}${p.base ? `<div><b>Fondo:</b> ${esc(p.base)}</div>` : ""}</div>` : ""}
          ${p._attrs.length ? `<div class="pm-attrs">${p._attrs.map(([k, v]) => `<span class="tag">${swatch(v)}<b>${esc(k)}:</b> ${esc(v)}</span>`).join("")}</div>` : ""}
          ${p.notes ? `<p class="mu" style="margin:8px 0">${esc(p.notes)}</p>` : ""}
          ${!p._in ? `<p class="mu" style="font-size:.82rem;margin:6px 0">Este producto lo conseguimos a pedido; te confirmamos el tiempo de entrega.</p>` : ""}
          <div class="pm-act" data-slot="${esc(p.id)}">${actHtml(p, true)}</div>
          <div class="r" style="margin-top:8px">
            <a class="b" target="_blank" rel="noopener" href="${ask}" data-act="wa-link">💬 Consultar</a>
            <button type="button" class="s" data-act="share" data-id="${esc(p.id)}">🔗 Compartir</button>
            <button type="button" class="s" data-act="open-cart">🛍️ Ver carrito</button>
          </div>
        </div>
      </div>
      ${rel.length ? `<h3 class="pm-rel-h">También te puede gustar</h3><div class="pm-rel">${rel.map(r => `
        <a class="pm-rel-i" href="${esc(location.pathname + "?p=" + encodeURIComponent(r.id))}" data-act="open" data-id="${esc(r.id)}" ${r.img ? `data-lazy="${esc(r.img)}"` : ""}>
          <span class="pm-rel-img">${imgTag(r.img, r.name, secById(r.sec).ic || "🌸")}</span><span class="pm-rel-n">${esc(r.name)}</span><b>${money(r.price)}</b></a>`).join("")}</div>` : ""}
    </div>`;
  showOverlay("modal");
  syncUrl();
  m.scrollTop = 0; $(".pm-card", m).scrollTop = 0;
  watchPhotos(m);
}
async function shareProduct(id) {
  const p = BYID.get(id); if (!p) return;
  const url = location.origin + location.pathname + "?p=" + encodeURIComponent(id);
  try {
    if (navigator.share) return await navigator.share({ title: p.name, text: `${p.name} — ${money(p.price)}`, url });
    await navigator.clipboard.writeText(url); toast("Enlace copiado ✔");
  } catch (e) { if (e && e.name !== "AbortError") prompt("Copia el enlace del producto:", url); }
}

/* ==========================================================================
   CARRITO
   ========================================================================== */
const cartCount = () => CART.reduce((s, x) => s + x.qty, 0);
const cartTotal = () => Math.round(CART.reduce((s, x) => s + x.qty * x.price, 0) * 100) / 100;
function saveCart() {
  lsSet(LS.cart, CART);
  updateCartBadge();
}
function updateCartBadge() {
  const b = $("#cat-cart-badge"); if (b) b.textContent = cartCount();
  const t = $("#cat-cart-total"); if (t) t.textContent = cartCount() ? money(cartTotal()) : "";
}
function reconcileCart() {
  if (!CART.length || !CATALOG.prods.length) return;
  const before = CART.length;
  CART = CART.filter(it => BYID.has(String(it.id))).map(it => {
    const p = BYID.get(String(it.id));
    return { id: p.id, name: p.name, brand: p.brand || "", price: p.price, img: p.img || "", attrs: p._attrs.map(([k, v]) => `${k}: ${v}`).join(", "), stock: p.stock, qty: Math.min(99, Math.max(1, +it.qty || 1)) };
  });
  saveCart();
  if (CART.length < before) toast("Quitamos del carrito productos que ya no están disponibles");
}
function refreshSlots(id) {
  const p = BYID.get(id); if (!p) return;
  $$(`[data-slot="${CSS.escape(id)}"]`).forEach(el => { el.innerHTML = actHtml(p, el.classList.contains("pm-act")); });
}
function addToCart(id, qty = 1) {
  const p = BYID.get(id); if (!p) return;
  const ex = CART.find(x => x.id === id);
  if (ex) ex.qty = Math.min(99, ex.qty + qty);
  else CART.push({ id: p.id, name: p.name, brand: p.brand || "", price: p.price, img: p.img || "", attrs: p._attrs.map(([k, v]) => `${k}: ${v}`).join(", "), stock: p.stock, qty });
  saveCart(); refreshSlots(id);
  $("#cat-cart-btn")?.classList.add("bump"); setTimeout(() => $("#cat-cart-btn")?.classList.remove("bump"), 400);
  toast(`Agregado: ${p.name} ✔`, { label: "Ver carrito", fn: openCart });
}
function changeQty(id, d) {
  const i = CART.findIndex(x => x.id === id); if (i < 0) return;
  CART[i].qty += d;
  if (CART[i].qty <= 0) CART.splice(i, 1);
  CART.length && CART[i] && (CART[i].qty = Math.min(99, CART[i].qty));
  saveCart(); refreshSlots(id);
  if (UI.overlay === "cart") renderCartItems();
}

function buildCartShell() {
  const d = $("#cat-cart-drawer"); if (!d) return;
  UI.cartDone = false;
  const c = lsGet(LS.cust, {}) || {};
  d.innerHTML = `
    <div class="cat-drawer-head"><b id="cart-title">🛍️ Tu carrito</b><button class="d f" type="button" data-act="close" aria-label="Cerrar carrito" data-autofocus>✕</button></div>
    <div class="cat-drawer-body" id="cart-body">
      <div id="cart-items"></div>
      <form id="cart-form" class="card card-soft" autocomplete="on" novalidate>
        <b style="display:block;margin-bottom:6px">📋 Tus datos para el pedido</b>
        <label class="sr" for="ck_name">Nombre</label><input id="ck_name" name="name" placeholder="Tu nombre completo *" autocomplete="name" value="${esc(c.name || "")}" required>
        <label class="sr" for="ck_phone">Celular</label><input id="ck_phone" name="tel" type="tel" inputmode="tel" placeholder="Tu celular / WhatsApp *" autocomplete="tel" value="${esc(c.phone || "")}" required>
        <label class="sr" for="ck_deliv">Entrega</label><select id="ck_deliv" name="deliv"><option value="Coordinar / Recojo">Entrega: Coordinar / Recojo</option><option value="Delivery">Entrega: Delivery</option></select>
        <input id="ck_addr" class="hide" name="addr" placeholder="Dirección o referencia para delivery" autocomplete="street-address" value="${esc(c.addr || "")}">
        <input id="ck_note" name="note" placeholder="Nota opcional (tono, regalo, método de pago…)" maxlength="300">
        <input id="ck_web" name="website" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
      </form>
    </div>
    <div class="cat-drawer-foot" id="cart-foot"></div>`;
  renderCartItems();
}
function renderCartItems() {
  const items = $("#cart-items"), form = $("#cart-form"), foot = $("#cart-foot"), title = $("#cart-title");
  if (!items) return;
  const n = cartCount();
  title.textContent = n ? `🛍️ Tu carrito (${n})` : "🛍️ Tu carrito";
  form.classList.toggle("hide", !n); foot.classList.toggle("hide", !n);
  if (!n) {
    items.innerHTML = `<div class="empty-state"><div class="es-ic">🛍️</div><b>Tu carrito está vacío</b><p class="mu">Explora el catálogo y agrega tus productos favoritos para armar tu pedido.</p><button class="s" type="button" data-act="close">Explorar productos</button></div>`;
    return;
  }
  items.innerHTML = CART.map(x => {
    const over = x.stock > 0 && x.qty > x.stock, ord = !(x.stock > 0);
    return `<div class="cart-item">
      <div class="cart-thumb" ${x.img ? `data-lazy="${esc(x.img)}"` : ""}>${imgTag(x.img, x.name, "🌸")}</div>
      <div style="flex:1;min-width:0">
        <b>${esc(x.name)}</b>
        ${x.attrs ? `<div class="mu" style="font-size:.78rem">${esc(x.attrs)}</div>` : ""}
        <div class="mu">${money(x.price)} c/u · <b>${money(x.price * x.qty)}</b></div>
        ${over ? `<div class="cart-note">Hay ${x.stock} en stock; el resto sería a pedido.</div>` : ord ? `<div class="cart-note">A pedido: te confirmamos el tiempo de entrega.</div>` : ""}
        <div class="cart-qty">
          <button class="s" type="button" data-act="dec" data-id="${esc(x.id)}" aria-label="Quitar uno de ${esc(x.name)}">−</button><b>${x.qty}</b>
          <button class="s" type="button" data-act="inc" data-id="${esc(x.id)}" aria-label="Agregar uno más de ${esc(x.name)}">+</button>
          <button class="d" type="button" style="margin-left:auto" data-act="rm" data-id="${esc(x.id)}" aria-label="Eliminar ${esc(x.name)}">🗑</button>
        </div>
      </div></div>`;
  }).join("");
  foot.innerHTML = `
    <div class="row" style="margin-bottom:10px"><span>Total estimado</span><span class="big" style="font-size:1.55rem">${money(cartTotal())}</span></div>
    <button id="ck_submit_web" class="cat-full-btn" type="button" data-act="submit">✨ Enviar pedido en la página</button>
    <button class="cat-wa-btn" type="button" data-act="wa-order">💬 Pedir por WhatsApp</button>
    <p class="mu cart-fine">Precios referenciales. Confirmamos disponibilidad, entrega y pago contigo antes de cerrar el pedido.</p>`;
  watchPhotos(items);
}
function openCart() {
  if (!$("#cart-items") || UI.cartDone) buildCartShell();
  else renderCartItems();
  showOverlay("cart");
}

const readForm = () => ({
  name: ($("#ck_name")?.value || "").trim().slice(0, 80),
  phone: ($("#ck_phone")?.value || "").trim().slice(0, 30),
  delivery: $("#ck_deliv")?.value || "Coordinar / Recojo",
  address: ($("#ck_addr")?.value || "").trim().slice(0, 200),
  note: ($("#ck_note")?.value || "").trim().slice(0, 300),
  hp: ($("#ck_web")?.value || "").trim()
});
function saveCustomer(f) { lsSet(LS.cust, { name: f.name, phone: f.phone, addr: f.address }); }

function buildWaOrderMessage(f, code) {
  const head = [`Hola Naly Beauty 🌸, quiero hacer este pedido${code ? ` (Código ${code})` : ""}:`, ""];
  const tail = ["", `*Total estimado:* ${money(cartTotal())}`];
  if (f.name) tail.push(`*Nombre:* ${f.name}`);
  if (f.phone) tail.push(`*Celular:* ${f.phone}`);
  tail.push(`*Entrega:* ${f.delivery}${f.delivery === "Delivery" && f.address ? " (" + f.address + ")" : ""}`);
  if (f.note) tail.push(`*Nota:* ${f.note}`);
  const line = (x, withAttrs) => `• ${x.name}${withAttrs && x.attrs ? ` (${x.attrs})` : ""} ×${x.qty} — ${money(x.qty * x.price)}`;
  let msg = [...head, ...CART.map(x => line(x, true)), ...tail].join("\n");
  if (msg.length > 1700) msg = [...head, ...CART.map(x => line(x, false)), ...tail].join("\n");
  return msg;
}
function validateForm(f, needPhone = true) {
  if (!f.name) { toast("Escribe tu nombre para registrar el pedido"); $("#ck_name")?.focus(); return false; }
  const digits = f.phone.replace(/\D/g, "");
  if (needPhone && (digits.length < 9 || digits.length > 13)) { toast("Revisa tu celular: debe tener 9 dígitos"); $("#ck_phone")?.focus(); return false; }
  if (f.delivery === "Delivery" && !f.address) { toast("Escribe la dirección o referencia para el delivery"); $("#ck_addr")?.focus(); return false; }
  return true;
}
function orderViaWhatsApp() {
  if (!CART.length) return;
  const f = readForm();
  if (!hasWA()) return toast("El negocio aún no configuró su WhatsApp. Usa «Enviar pedido en la página».");
  if (f.name || f.phone) saveCustomer(f);
  const url = waUrl(CATALOG.cfg.whatsapp, buildWaOrderMessage(f, ""));
  openExternal(url);
}

async function submitWebOrder() {
  if (!CART.length || UI.sending) return;
  const f = readForm();
  if (!validateForm(f)) return;
  const last = lsGet(LS.last, 0);
  if (Date.now() - last < 15000) return toast("Tu pedido anterior se acaba de enviar. Espera unos segundos.");
  const btn = $("#ck_submit_web");
  const total = cartTotal();
  const code = "NB-" + (Date.now().toString(36).slice(-3) + Math.random().toString(36).slice(2, 5)).toUpperCase();
  saveCustomer(f);
  UI.sending = true;
  if (btn) { btn.disabled = true; btn.textContent = "Enviando pedido…"; }

  const payload = {
    code, source: "web", createdAt: new Date().toISOString(), date: new Date().toISOString().slice(0, 10), status: "nuevo",
    clientName: f.name, clientPhone: f.phone, delivery: f.delivery, address: f.delivery === "Delivery" ? f.address : "", note: f.note, total,
    items: CART.slice(0, 60).map(x => ({ pid: x.id, name: String(x.name).slice(0, 120), qty: x.qty, price: x.price, attrs: String(x.attrs || "").slice(0, 200) }))
  };
  const waLink = hasWA() ? waUrl(CATALOG.cfg.whatsapp, buildWaOrderMessage(f, code)) : "";
  try {
    if (f.hp) throw new Error("bot");
    if (!(await Promise.race([FB.ready, new Promise(r => setTimeout(() => r(false), 6000))])) || !FB.addOrder) throw new Error("offline");
    await Promise.race([FB.addOrder(payload), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 15000))]);
    lsSet(LS.last, Date.now());
    CART = []; saveCart(); $$("[data-slot]").forEach(el => refreshSlots(el.dataset.slot));
    renderOrderSuccess(code, f.name, total, waLink);
  } catch (e) {
    console.warn("Pedido web no enviado:", e);
    UI.sending = false;
    if (btn) { btn.disabled = false; btn.textContent = "✨ Enviar pedido en la página"; }
    toast(f.hp ? "No se pudo enviar." : hasWA() ? "No se pudo enviar en línea. Envíalo por WhatsApp 👇" : "No se pudo enviar. Revisa tu conexión e inténtalo otra vez.");
    return;
  }
  UI.sending = false;
}
function renderOrderSuccess(code, name, total, waLink) {
  const d = $("#cat-cart-drawer"); if (!d) return;
  UI.cartDone = true;
  d.innerHTML = `
    <div class="cat-drawer-head"><b>¡Pedido recibido!</b><button class="d f" type="button" data-act="close" aria-label="Cerrar" data-autofocus>✕</button></div>
    <div class="cat-drawer-body" style="text-align:center;padding-top:28px">
      <div style="font-size:3rem" aria-hidden="true">🎉</div>
      <h2 style="margin:8px 0">¡Gracias, ${esc(name)}!</h2>
      <p class="mu">Tu pedido fue registrado con el código:</p>
      <div class="card card-soft" style="display:inline-block;padding:10px 24px"><b style="font-size:1.3rem;letter-spacing:.08em;color:var(--ac)">#${esc(code)}</b></div>
      <p class="mu" style="margin-top:12px">Total estimado: <b>${money(total)}</b><br>Nos pondremos en contacto contigo para confirmar disponibilidad y entrega.</p>
      <div style="margin-top:18px;display:flex;flex-direction:column;gap:8px">
        ${waLink ? `<a class="b cat-wa-btn" target="_blank" rel="noopener" href="${waLink}">💬 Avisar también por WhatsApp</a>` : ""}
        <button class="s cat-full-btn" type="button" data-act="close">Seguir viendo el catálogo</button>
      </div>
    </div>`;
}

/* ==========================================================================
   EVENTOS (delegación: sin onclick inline)
   ========================================================================== */
const A = {
  open: (el, e) => { e.preventDefault(); openProduct(el.dataset.id); },
  var: el => {
    const v = BYID.get(el.dataset.id); if (!v || !v._gk) return;
    UI.sel[v._gk] = v.id;
    if (el.closest(".pm-card")) return openProduct(v.id); // dentro del detalle
    const art = el.closest("article.pcard"); if (!art) return;
    const t = document.createElement("template"); t.innerHTML = cardHtml(v).trim();
    const n = t.content.firstElementChild; art.replaceWith(n); watchPhotos(n);
  },
  add: el => addToCart(el.dataset.id),
  inc: el => changeQty(el.dataset.id, 1),
  dec: el => changeQty(el.dataset.id, -1),
  rm: el => { const it = CART.find(x => x.id === el.dataset.id); if (it) changeQty(it.id, -it.qty); },
  close: () => closeOverlay(),
  "open-cart": () => { if (UI.overlay) { hideOverlayDom(); history.state?.ov && history.replaceState(null, "", buildUrl()); } openCart(); },
  share: el => shareProduct(el.dataset.id),
  sec: el => setSec(el.dataset.val),
  "ribbon-all": () => { FLT.onlyOffer = false; setSec(""); },
  "offer-toggle": () => { FLT.onlyOffer = !FLT.onlyOffer; resetPage(); renderAll(); },
  "offer-off": () => { FLT.onlyOffer = false; resetPage(); renderAll(); },
  disp: el => { FLT.disp = el.dataset.val; resetPage(); renderAll(); },
  price: el => setPrice(el.dataset.min, el.dataset.max),
  "price-clear": () => { FLT.pmin = ""; FLT.pmax = ""; resetPage(); renderAll(); },
  "facet-off": el => toggleFacet(el.dataset.type, el.dataset.val, el.dataset.key, false),
  more: el => { const k = el.dataset.gk; UI.more.has(k) ? UI.more.delete(k) : UI.more.add(k); renderFacets(); },
  clear: () => clearAll(),
  sg: el => pickSuggest(+el.dataset.i),
  submit: () => submitWebOrder(),
  "wa-order": () => orderViaWhatsApp(),
  "wa-ask": el => {
    if (!hasWA()) return toast("El negocio aún no configuró su WhatsApp.");
    const q = el.dataset.q;
    openExternal(storeWA(q ? `Hola Naly Beauty 🌸, ¿tienen o pueden conseguirme: ${q}?` : "Hola Naly Beauty 🌸, tengo una consulta:"));
  },
  "wa-link": (el, e) => { if (!hasWA()) { e.preventDefault(); toast("El negocio aún no configuró su WhatsApp."); } }
};
const C = {
  facet: el => toggleFacet(el.dataset.type, el.dataset.val, el.dataset.key, el.checked),
  "sec-radio": el => setSec(el.dataset.val),
  "offer-check": el => { FLT.onlyOffer = el.checked; resetPage(); renderAll(); },
  disp: el => { FLT.disp = el.dataset.val; resetPage(); renderAll(); },
  "price-input": () => {
    FLT.pmin = ($("#f-pmin")?.value || "").trim(); FLT.pmax = ($("#f-pmax")?.value || "").trim();
    if (FLT.pmin !== "" && FLT.pmax !== "" && +FLT.pmin > +FLT.pmax) [FLT.pmin, FLT.pmax] = [FLT.pmax, FLT.pmin];
    resetPage(); renderAll();
  }
};

function bindEvents() {
  document.addEventListener("click", e => {
    if (e.target.id === "cat-product-modal") return closeOverlay();
    if (!e.target.closest("#cat-q, #cat-suggest")) hideSuggest();
    const el = e.target.closest("[data-act]");
    if (!el) return;
    if (el.tagName === "A" && (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1)) return; // abrir en pestaña nueva
    const fn = A[el.dataset.act];
    if (fn && el.type !== "checkbox" && el.type !== "radio" && el.tagName !== "INPUT") fn(el, e);
  });
  document.addEventListener("change", e => {
    const el = e.target.closest("[data-act]");
    if (el && C[el.dataset.act]) C[el.dataset.act](el);
    if (e.target.id === "ck_deliv") $("#ck_addr")?.classList.toggle("hide", e.target.value !== "Delivery");
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { if (!$("#cat-suggest")?.classList.contains("hide")) hideSuggest(); else closeOverlay(); }
    trapFocus(e);
  });
  $("#cat-cart-backdrop")?.addEventListener("click", closeOverlay);
  $("#cat-sidebar-backdrop")?.addEventListener("click", closeOverlay);
  $("#cat-facets")?.addEventListener("toggle", e => { const g = e.target.dataset && e.target.dataset.g; if (g) UI.open[g] = e.target.open; }, true);
  const _rb = $("#cat-ribbon"), _nav = _rb && _rb.parentElement;
  _rb?.addEventListener("mouseover", e => { if (!matchMedia("(hover: hover)").matches) return; const el = e.target.closest('[data-act="sec"]'); if (el && el.dataset.val && secKids(el.dataset.val).length) { HOVER_ROOT = el.dataset.val; renderMega(); } });
  _nav?.addEventListener("mouseleave", () => { if (HOVER_ROOT) { HOVER_ROOT = ""; renderMega(); } });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && HOVER_ROOT) { HOVER_ROOT = ""; renderMega(); } });
  $("#cat-theme-btn")?.addEventListener("click", cycTheme);
  $("#cat-cart-btn")?.addEventListener("click", openCart);
  $("#cat-open-filters")?.addEventListener("click", () => showOverlay("filters"));
  $("#cat-close-filters")?.addEventListener("click", closeOverlay);
  $("#cat-apply-mobile")?.addEventListener("click", closeOverlay);
  $("#cat-load-more")?.addEventListener("click", () => { FLT.limit += PAGE; renderGrid(); });
  $("#cat-sort")?.addEventListener("change", e => { FLT.sort = e.target.value; renderGrid(); syncUrl(); });

  // Carga infinita
  const sentinel = $("#cat-load-more-wrap");
  if (sentinel && "IntersectionObserver" in window) {
    new IntersectionObserver(es => { if (es[0].isIntersecting && !sentinel.classList.contains("hide")) { FLT.limit += PAGE; renderGrid(); } }, { rootMargin: "600px" }).observe(sentinel);
  }

  // Búsqueda
  const qi = $("#cat-q"), qc = $("#cat-q-clear");
  let t = 0;
  qi?.addEventListener("input", () => {
    qc?.classList.toggle("hide", !qi.value);
    renderSuggest();
    clearTimeout(t);
    t = setTimeout(() => { FLT.q = qi.value.trim(); resetPage(); renderResults(); }, 180);
  });
  qi?.addEventListener("focus", renderSuggest);
  qi?.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); moveSuggest(1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); moveSuggest(-1); }
    else if (e.key === "Enter") { e.preventDefault(); if (sgIdx >= 0) pickSuggest(sgIdx); else { clearTimeout(t); FLT.q = qi.value.trim(); resetPage(); hideSuggest(); renderResults(); qi.blur(); } }
  });
  qc?.addEventListener("click", () => { qi.value = ""; qc.classList.add("hide"); FLT.q = ""; hideSuggest(); resetPage(); renderResults(); qi.focus(); });
  $("#cat-search-form")?.addEventListener("submit", e => e.preventDefault());
}

/* ==========================================================================
   CARGA DE DATOS
   ========================================================================== */
function setCatalog(c, first) {
  CATALOG = { cfg: c.cfg || CATALOG.cfg, secs: c.secs || [], prods: c.prods || [], updatedAt: c.updatedAt };
  prepare();
  if (FLT.sec && !SEC.has(FLT.sec)) FLT.sec = "";
  const b = $("#cat-banner"); if (b && CATALOG.cfg.banner) b.textContent = CATALOG.cfg.banner;
  reconcileCart();
  renderAll();
  if (UI.overlay === "cart") renderCartItems();
  if (first && UI._deep) { const id = UI._deep; UI._deep = ""; if (BYID.has(id)) openProduct(id); }
}

async function loadCatalog() {
  const cached = lsGet(LS.cat);
  let shown = false;
  if (cached && cached.prods && cached.prods.length) { setCatalog(cached, true); shown = true; LOADED = true; }
  else renderGrid();

  const ok = await FB.ready;
  let fetched = false;
  if (ok && FB.catalog) {
    try {
      const d = await FB.catalog();
      if (d && d.j) {
        const fresh = JSON.parse(d.j);
        fetched = true;
        if (!shown || fresh.updatedAt !== cached?.updatedAt) { LOADED = true; setCatalog(fresh, !shown); lsSet(LS.cat, fresh); }
      }
    } catch (e) { console.warn("No se pudo leer catalogo/publico:", e); }
  }
  LOADED = true;
  if (!CATALOG.prods.length) {
    // Respaldo: datos locales del panel (solo si abres el catálogo en el mismo navegador de la dueña)
    const admin = lsGet("mc");
    if (admin && admin.prods) {
      const secs = (admin.secs || []).filter(s => !s.arch), ids = new Set(secs.map(s => s.id));
      setCatalog({ cfg: admin.cfg, secs, prods: admin.prods.filter(p => ids.has(p.sec) && Number(p.price) > 0) }, true);
    } else { renderAll(); if (!fetched && !shown) toast("No pudimos cargar el catálogo. Revisa tu conexión."); }
  }
}

async function init() {
  applyTheme();
  UI._deep = readUrl();
  const qi = $("#cat-q"); if (qi && FLT.q) { qi.value = FLT.q; $("#cat-q-clear")?.classList.remove("hide"); }
  const so = $("#cat-sort"); if (so) so.value = FLT.sort;
  bindEvents();
  initFirebase();
  await loadCatalog();
}

init();


/* ---------- Móvil: cabecera compacta que esconde la cinta al bajar y la muestra al subir ---------- */
(() => {
  const hdr = document.querySelector(".cat-header"), wrap = document.querySelector(".cat-ribbon-wrap");
  if (!hdr || !wrap) return;
  const mq = matchMedia("(max-width: 759px)");
  const q = document.getElementById("cat-q");
  const setPh = () => { if (q) q.placeholder = mq.matches ? "Buscar productos…" : "Buscar perfumes, marcas, esencias, tonos…"; };
  const setH = () => hdr.style.setProperty("--rib-h", wrap.offsetHeight + "px");
  setPh(); setH(); mq.addEventListener("change", setPh);
  if ("ResizeObserver" in window) new ResizeObserver(setH).observe(wrap); else addEventListener("resize", setH);
  let last = scrollY, busy = false;
  addEventListener("scroll", () => {
    if (busy) return; busy = true;
    requestAnimationFrame(() => {
      const y = scrollY, d = y - last;
      if (Math.abs(d) > 8) {
        document.body.classList.toggle("nav-hidden", mq.matches && d > 0 && y > 160 && document.activeElement !== q);
        last = y;
      }
      if (y < 60) document.body.classList.remove("nav-hidden");
      busy = false;
    });
  }, { passive: true });
})();
