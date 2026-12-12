/* Naly Beauty — módulos extra + navegación dual (Desktop Sidebar + Mobile Bottom Nav)
   Conserva el 100 % de funcionalidades previas y se integra con el sistema de abonos y pedidos. */

const MORE = ["mas", "rec", "gas", "cob", "cli", "prv", "cot", "est", "aj", "ay"];
const A = k => (S[k] = S[k] || []);
const BK = '<button class="s" onclick="go(\'mas\')" style="margin-bottom:6px">← Volver a Más</button>';
const tot = a => a.reduce((t, x) => t + x.qty * x.price, 0);
const debe = () => S.sales.filter(x => !x.paid);
const owe = () => A("deu").filter(d => !d.paid);

/* ===== Pagos por partes de ventas directas =====
   Cada venta (ticket) puede tener abonos en S.pagos = [{id, tk, cl, date, amt, note}].
   Las filas de la venta siguen usando paid=0/1: pasan a 1 solo cuando los abonos cubren el total. */
const r2 = n => Math.round(n * 100) / 100;
const tkKey = x => x.tk || x.id;
const pagosDe = key => A("pagos").filter(p => p.tk == key);
const abonado = key => r2(pagosDe(key).reduce((t, p) => t + p.amt, 0));
function saldoDe(rows) {            // saldo pendiente real de un grupo de filas impagas
  const T = {};
  rows.forEach(x => (T[tkKey(x)] = (T[tkKey(x)] || 0) + x.qty * x.price));
  return r2(Object.keys(T).reduce((s, k) => s + Math.max(0, T[k] - abonado(k)), 0));
}

const VIEWS = {
  ini: vIni,
  inv: vInv,
  ven: vVen,
  ped: () => vPed(),
  rec: () => vRec(),
  mas: vMas,
  gas: () => BK + vGas(),
  cob: vCob,
  cli: vCli,
  prv: vPrv,
  cot: vCot,
  est: vEst,
  aj: vAj,
  ay: vAy
};

/* Menú móvil: 5 accesos táctiles principales con Pedidos visible directamente */
const MOBILE_TABS = [
  ["ini", "🏠", "Inicio"],
  ["ped", "🚚", "Pedidos"],
  ["inv", "📦", "Inventario"],
  ["ven", "💰", "Vender"],
  ["mas", "☰", "Más"]
];

/* Menú lateral de escritorio (agrupado en Operación y Gestión) */
const SIDEBAR_GROUPS = [
  {
    title: "Operación diaria",
    items: [
      ["ini", "🏠", "Inicio"],
      ["ped", "🚚", "Pedidos y abonos"],
      ["inv", "📦", "Inventario"],
      ["ven", "💰", "Vender"],
      ["rec", "✨", "Recomendar"]
    ]
  },
  {
    title: "Gestión y trazabilidad",
    items: [
      ["cob", "🤝", "Cobros y pagos"],
      ["cli", "👩", "Clientas"],
      ["prv", "🏭", "Proveedores"],
      ["cot", "📝", "Cotizaciones"],
      ["gas", "💸", "Gastos"],
      ["est", "📊", "Estadísticas"]
    ]
  },
  {
    title: "Preferencias",
    items: [
      ["aj", "🎨", "Pantalla"],
      ["ay", "❓", "Ayuda"]
    ]
  }
];

function wa(p, t) {
  p = String(p || "").replace(/\D/g, "");
  if (p.length === 9) p = "51" + p;
  return "https://wa.me/" + p + "?text=" + encodeURIComponent(t);
}
function upL(l, id, k, v) {
  A(l).find(x => x.id == id)[k] = v;
  save();
}
const NO = n => esc(n || "Sin nombre");

/* Renderizado dual: Sidebar escritorio + Bottom Nav móvil */
function renderSidebar() {
  const sb = document.getElementById("sidebar");
  if (!sb) return;
  if (!S) {
    sb.innerHTML = "";
    sb.classList.add("is-empty");
    return;
  }
  sb.classList.remove("is-empty");
  const openOrders = (S.orders || []).filter(o => (o.cl ? o.st !== "entregado" : o.st !== "recibido")).length;
  const pendingCob = debe().length;

  sb.innerHTML =
    `<div class="sb-brand">
       <img src="${LOGO}" alt="Naly Beauty">
       <div><div class="brand">NALY</div><div class="sub">BEAUTY</div></div>
     </div>` +
    SIDEBAR_GROUPS.map(g =>
      `<div class="sb-group">${g.title}</div>` +
      g.items.map(([id, ic, label]) => {
        const active = tab === id || (id === "inv" && tab === "sec");
        let badge = "";
        if (id === "ped" && openOrders) badge = `<span class="sb-badge">${openOrders}</span>`;
        if (id === "cob" && pendingCob) badge = `<span class="sb-badge">${pendingCob}</span>`;
        return `<button class="sb-btn ${active ? "on" : ""}" ${active ? 'aria-current="page"' : ""} onclick="go('${id}')">
          <span aria-hidden="true">${ic}</span><span>${label}</span>${badge}
        </button>`;
      }).join("")
    ).join("");
}

/* Envolvemos render() de app.js para actualizar tanto la barra móvil como la lateral */
render = function () {
  if (!S) {
    renderSidebar();
    $("#app").innerHTML = "<p class=mu>Cargando…</p>";
    return;
  }
  renderSidebar();
  $("#nav").innerHTML = MOBILE_TABS.map(t => {
    const isOn = t[0] === tab || (t[0] === "mas" && MORE.includes(tab)) || (t[0] === "inv" && tab === "sec");
    return `<button class="${isOn ? "on" : ""}" onclick="go('${t[0]}')"><div>${t[1]}</div>${t[2]}</button>`;
  }).join("");

  if (tab === "sec") {
    $("#app").innerHTML = hdr() + vSec();
  } else {
    $("#app").innerHTML = hdr() + (VIEWS[tab] || vIni)();
  }
  post();
};

/* MÁS */
function vMas() {
  const cb = saldoDe(debe());
  const pg = owe().reduce((t, d) => t + d.amt, 0);
  const pedPend = typeof getPendingOrdersBalance === "function" ? getPendingOrdersBalance() : 0;
  const it = [
    ["rec", "✨", "Recomendar perfumes", "Buscar por familia olfativa y notas"],
    ["ped", "🚚", "Pedidos y abonos", `Por clienta y consolidado · Saldo pedidos ${money(pedPend)}`],
    ["cob", "🤝", "Cobros y pagos", `Ventas fiadas ${money(cb)} · Debes ${money(pg)}`],
    ["cli", "👩", "Clientas", "Frecuentes, contactos y cuentas de pedido"],
    ["prv", "🏭", "Proveedores", "Contactos y deudas"],
    ["cot", "📝", "Cotizaciones", "Presupuestos para clientas"],
    ["gas", "💸", "Gastos", "Dinero que gastas y ganancia del mes"],
    ["est", "📊", "Estadísticas", "Qué vendes y cuánto ganas"],
    ["aj", "🎨", "Pantalla", "Día/noche y tamaño de letra"],
    ["ay", "❓", "Ayuda", "Cómo usar cada parte"]
  ];
  return `<h2>Más módulos</h2>` +
    it.map(x =>
      `<div class="card interactive" role="button" tabindex="0" onclick="go('${x[0]}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();go('${x[0]}')}" style="cursor:pointer">
         <div class="row"><span><b>${x[1]} ${x[2]}</b><br><span class="mu">${x[3]}</span></span><span aria-hidden="true">›</span></div>
       </div>`
    ).join("");
}

/* COBROS Y PAGOS (integrado con saldos de pedidos con abonos) */
function vCob() {
  const G = {};
  debe().forEach(x => {
    const k = x.client || "Sin nombre";
    (G[k] = G[k] || []).push(x);
  });
  window.KC = Object.keys(G);
  const P = owe();
  const pedSaldo = typeof getPendingOrdersBalance === "function" ? getPendingOrdersBalance() : 0;

  return BK +
    `<h2>Cobros y pagos</h2>
     <div class="g-3">
       <div class="card"><div class="mu">Ventas fiadas</div><div class="big" style="font-size:1.5rem">${money(saldoDe(debe()))}</div></div>
       <div class="card"><div class="mu">Saldo en pedidos</div><div class="big" style="font-size:1.5rem">${money(pedSaldo)}</div></div>
       <div class="card"><div class="mu">Debes a prov.</div><div class="big" style="font-size:1.5rem">${money(P.reduce((t, d) => t + d.amt, 0))}</div></div>
     </div>
     ${pedSaldo > 0 ? `<div class="alert-box"><span>💡 Tienes <b>${money(pedSaldo)}</b> pendientes de abono en pedidos abiertos.</span> <button class="s" style="margin-top:6px" onclick="PT='cli';go('ped')">Ir a abonos de pedidos →</button></div>` : ""}
     <h3>Ventas fiadas por cobrar</h3>
     ${KC.map((k, i) => {
       const L = G[k], c = A("cli").find(c => c.name == k), sd = saldoDe(L);
       const keys = [...new Set(L.map(tkKey))], hist = keys.flatMap(kk => pagosDe(kk)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
       const ya = r2(hist.reduce((t, p) => t + p.amt, 0));
       return `<div class="card">
         <div class="row"><b>${NO(k)}</b><b class="low">Debe ${money(sd)}</b></div>
         ${ya > 0 ? `<div class="mu">Ya pagó ${money(ya)} de ${money(sd + ya)}</div>` : ""}
         ${L.map(x => `<div class="mu">${x.date} · ${esc((ps(x.pid) || {}).name || x.nm || "")} ×${x.qty}</div>`).join("")}
         ${hist.length ? `<details style="margin-top:6px"><summary class="mu">Ver abonos (${hist.length})</summary>${hist.map(p => `<div class="mu">${p.date} · ${money(p.amt)}${p.note ? " · " + esc(p.note) : ""}</div>`).join("")}</details>` : ""}
         <div class="r" style="margin-top:8px">
           <input id="ab_${i}" type="number" inputmode="decimal" min="0" step="0.1" placeholder="Abono S/ (ej. 10)" onkeydown="if(event.key==='Enter')abonarC(${i})">
           <button class="f" onclick="abonarC(${i})">＋ Abonar</button>
         </div>
         <div class="r" style="margin-top:6px">
           <button class="s" onclick="payC(${i})">✔ Pagó todo (${money(sd)})</button>
           ${c && c.phone ? `<a class="b" target="_blank" href="${wa(c.phone, "Hola " + k + ", te recuerdo que tienes un saldo pendiente de " + money(sd) + " con Naly Beauty. ¡Gracias! 🌸")}">💬 Recordar</a>` : ""}
         </div>
       </div>`;
     }).join("") || '<div class="empty-state"><div class="es-ic">🎉</div><b>Sin ventas fiadas pendientes</b><p class="mu">Todas tus ventas directas están cobradas.</p></div>'}
     <h3>Por pagar (a proveedores)</h3>
     <div class="card">
       <select id="d_p"><option value="">Proveedor…</option>${A("prv").map(p => `<option>${esc(p.name)}</option>`).join("")}</select>
       <input id="d_d" placeholder="Detalle (ej. pedido campaña 14)">
       <input id="d_a" type="number" step="0.1" placeholder="Monto S/">
       <button onclick="addD()">Registrar deuda</button>
     </div>
     ${P.map(d =>
       `<div class="card"><div class="row"><span><b>${NO(d.prov)}</b> · ${money(d.amt)}<br><span class="mu">${d.date} ${esc(d.desc || "")}</span></span><button class="s" onclick="payD('${d.id}')">Pagué</button></div></div>`
     ).join("") || '<p class="mu">No debes nada a proveedores 🎉</p>'}`;
}
function payC(i) {
  const k = KC[i], rows = S.sales.filter(x => !x.paid && (x.client || "Sin nombre") == k);
  [...new Set(rows.map(tkKey))].forEach(key => {
    const R = rows.filter(x => tkKey(x) == key), sd = r2(tot(R) - abonado(key));
    if (sd > 0.004) A("pagos").push({ id: uid2(), tk: key, cl: k, date: today(), amt: sd, note: "Pago final" });
    R.forEach(x => (x.paid = 1));
  });
  msg = "Cobrado ✔";
  save();
  render();
}
function abonarC(i) {
  const k = KC[i], inp = document.getElementById("ab_" + i), a = r2(+(inp && inp.value) || 0);
  if (a <= 0) return alert("Escribe cuánto paga (ej. 10)");
  const rows = S.sales.filter(x => !x.paid && (x.client || "Sin nombre") == k), saldo = saldoDe(rows);
  if (a > saldo + 0.004) return alert("El abono (" + money(a) + ") es mayor que lo que debe (" + money(saldo) + ").");
  let rem = a;
  [...new Set(rows.map(tkKey))].forEach(key => {      // primero se paga la venta más antigua
    if (rem <= 0.004) return;
    const R = rows.filter(x => tkKey(x) == key), sd = r2(tot(R) - abonado(key)), p = Math.min(rem, sd);
    if (p <= 0.004) return;
    A("pagos").push({ id: uid2(), tk: key, cl: k, date: today(), amt: p, note: "Abono" });
    rem = r2(rem - p);
    if (r2(sd - p) <= 0.004) R.forEach(x => (x.paid = 1));
  });
  const queda = r2(saldo - a);
  msg = "Abono de " + money(a) + " ✔ " + (queda > 0 ? "Debe " + money(queda) : "¡Deuda saldada!");
  save();
  render();
}
function addD() {
  const a = +$("#d_a").value;
  if (!a) return alert("Pon el monto");
  A("deu").push({ id: uid2(), prov: $("#d_p").value, desc: $("#d_d").value, amt: a, paid: 0, date: today() });
  save();
  render();
}
function payD(id) {
  A("deu").find(d => d.id == id).paid = 1;
  msg = "Pago registrado ✔";
  save();
  render();
}

/* CLIENTAS (con acceso directo a su apartado exclusivo de pedidos y abonos) */
function cstat(c) {
  const L = S.sales.filter(x => x.client == c.name);
  const ordOpen = (S.orders || []).filter(o => o.cl === c.name && o.st !== "entregado");
  return {
    n: new Set(L.map(x => x.tk || x.id)).size,
    t: tot(L),
    d: saldoDe(L.filter(x => !x.paid)),
    u: L.reduce((m, x) => (x.date > m ? x.date : m), ""),
    ordCount: ordOpen.length
  };
}
function openClientOrders(name) {
  PT = "cli";
  PC = name;
  go("ped");
}
function vCli() {
  const C = A("cli").map(c => ({ c, s: cstat(c) })).sort((a, b) => b.s.t - a.s.t);
  return BK +
    `<h2>Clientas</h2>
     <div class="card">
       <b>Nueva clienta</b>
       <input id="c_n" placeholder="Nombre completo">
       <input id="c_p" type="tel" placeholder="Celular (9 dígitos)">
       <input id="c_o" placeholder="Notas (qué aromas o marcas le gustan…)">
       <button onclick="addCl()">Guardar clienta</button>
     </div>
     ${C.map(({ c, s }) =>
       `<div class="card">
          <div class="row">
            <span><b>${esc(c.name)}</b> ${s.n >= 3 ? '<span class="tag">⭐ Frecuente</span>' : ""} ${s.ordCount ? `<span class="st-badge st-pend">🚚 ${s.ordCount} pedido(s)</span>` : ""}</span>
            <button class="d" onclick="delL('cli','${c.id}')">✕</button>
          </div>
          <div class="mu">${s.n} compras · ${money(s.t)}${s.u ? " · última " + s.u : ""}${s.d ? ` · <b class="low">fiado ${money(s.d)}</b>` : ""}</div>
          <div class="r" style="margin-top:6px">
            <input value="${esc(c.phone || "")}" placeholder="Celular" onchange="upL('cli','${c.id}','phone',this.value)">
            <input value="${esc(c.note || "")}" placeholder="Notas" onchange="upL('cli','${c.id}','note',this.value)">
          </div>
          <div class="r" style="margin-top:6px">
            <button class="s" onclick="openClientOrders('${esc(c.name).replace(/'/g, "\\'")}')">📋 Ver pedidos y abonos</button>
            ${c.phone ? `<a class="b" target="_blank" href="${wa(c.phone, "Hola " + c.name + " 🌸")}">💬 WhatsApp</a>` : ""}
          </div>
        </div>`
     ).join("") || '<div class="empty-state"><div class="es-ic">👩</div><b>Aún no tienes clientas guardadas</b><p class="mu">Registra a tus clientas arriba para llevar su historial de compras, pedidos y abonos.</p></div>'}`;
}
function addCl() {
  const n = $("#c_n").value.trim();
  if (!n) return;
  A("cli").push({ id: uid2(), name: n, phone: $("#c_p").value, note: $("#c_o").value });
  msg = "Clienta guardada ✔";
  save();
  render();
}
function delL(l, id) {
  if (confirm("¿Borrar? Sus ventas, pedidos y deudas se mantienen.")) {
    S[l] = S[l].filter(x => x.id != id);
    save();
    render();
  }
}

/* PROVEEDORES */
function vPrv() {
  return BK +
    `<h2>Proveedores</h2>
     <div class="card">
       <input id="p_n" placeholder="Proveedor (Yanbal, Avon, asesora…)">
       <input id="p_p" type="tel" placeholder="Celular">
       <input id="p_o" placeholder="Notas">
       <button onclick="addPr()">Guardar proveedor</button>
     </div>
     ${A("prv").map(p => {
       const d = owe().filter(x => x.prov == p.name).reduce((t, x) => t + x.amt, 0);
       return `<div class="card">
         <div class="row"><b>${esc(p.name)}</b><button class="d" onclick="delL('prv','${p.id}')">✕</button></div>
         ${d ? `<div class="low">Le debes ${money(d)}</div>` : ""}
         <input value="${esc(p.phone || "")}" placeholder="Celular" onchange="upL('prv','${p.id}','phone',this.value)">
         <input value="${esc(p.note || "")}" placeholder="Notas" onchange="upL('prv','${p.id}','note',this.value)">
         ${p.phone ? `<a class="b" target="_blank" href="${wa(p.phone, "Hola, soy de Naly Beauty 🌸")}">💬 WhatsApp</a>` : ""}
       </div>`;
     }).join("") || '<p class="mu">Aún no tienes proveedores.</p>'}`;
}
function addPr() {
  const n = $("#p_n").value.trim();
  if (!n) return;
  A("prv").push({ id: uid2(), name: n, phone: $("#p_p").value, note: $("#p_o").value });
  save();
  render();
}

/* COTIZACIONES */
let QD = { client: "", items: [], note: "" };
function qtxt(q) {
  return "Cotización Naly Beauty 🌸\n" +
    (q.client ? "Para: " + q.client + "\n" : "") +
    q.items.map(x => `• ${x.name} ×${x.qty}: ${money(x.qty * x.price)}`).join("\n") +
    "\nTotal: " + money(tot(q.items)) + (q.note ? "\n" + q.note : "");
}
function qfill(n) {
  const p = S.prods.find(p => p.name == n);
  if (p) $("#q_p").value = p.price;
}
function addQ() {
  const n = $("#q_n").value.trim(), p = S.prods.find(p => p.name == n);
  if (!n) return;
  QD.items.push({ name: n, qty: +$("#q_q").value || 1, price: +$("#q_p").value || (p ? p.price : 0), pid: p ? p.id : "" });
  render();
}
function saveQ() {
  if (!QD.items.length) return alert("Agrega al menos una línea");
  A("cot").push({ id: uid2(), date: today(), client: QD.client, items: QD.items, note: QD.note, st: "pendiente" });
  QD = { client: "", items: [], note: "" };
  msg = "Cotización guardada ✔";
  save();
  render();
}
function q2v(id) {
  const q = A("cot").find(x => x.id == id);
  q.items.forEach(x => {
    const p = ps(x.pid);
    if (!p || p.stock <= 0) return;
    const c = CART.find(c => c.pid == p.id);
    if (c) c.qty = Math.min(p.stock, c.qty + x.qty);
    else CART.push({ pid: p.id, qty: Math.min(p.stock, x.qty), price: x.price });
  });
  CL = q.client || "";
  go("ven");
}
function vCot() {
  return BK +
    `<h2>Cotizaciones</h2>
     <div class="card">
       <input list="cl" placeholder="Clienta" value="${esc(QD.client)}" oninput="QD.client=this.value">
       <datalist id="cl">${A("cli").map(c => `<option value="${esc(c.name)}">`).join("")}</datalist>
       <div class="r">
         <input id="q_n" list="pl" placeholder="Producto o servicio" onchange="qfill(this.value)">
         <input id="q_q" type="number" value="1" style="max-width:74px">
         <input id="q_p" type="number" step="0.1" placeholder="S/" style="max-width:96px">
       </div>
       <datalist id="pl">${S.prods.slice(0, 500).map(p => `<option value="${esc(p.name)}">`).join("")}</datalist>
       <button class="s" onclick="addQ()">＋ Agregar línea</button>
       ${QD.items.map((x, i) => `<div class="row"><span>${esc(x.name)} ×${x.qty} · ${money(x.qty * x.price)}</span><button class="d" onclick="QD.items.splice(${i},1);render()">✕</button></div>`).join("")}
       <div class="row" style="margin-top:8px"><b>Total</b><span class="big">${money(tot(QD.items))}</span></div>
       <input placeholder="Nota (validez, entrega…)" value="${esc(QD.note)}" oninput="QD.note=this.value">
       <button onclick="saveQ()">Guardar cotización</button>
     </div>
     ${A("cot").slice().reverse().map(q =>
       `<div class="card">
          <div class="row"><b>${NO(q.client)}</b><b>${money(tot(q.items))}</b></div>
          <div class="mu">${q.date} · ${q.items.map(x => esc(x.name) + " ×" + x.qty).join(", ")}</div>
          <select onchange="upL('cot','${q.id}','st',this.value)">${["pendiente", "aceptada", "rechazada"].map(s => `<option ${s == q.st ? "selected" : ""}>${s}</option>`).join("")}</select>
          <div class="r"><a class="b" target="_blank" href="${wa((A("cli").find(c => c.name == q.client) || {}).phone, qtxt(q))}">💬 Enviar</a><button class="s" onclick="q2v('${q.id}')">🛍 A venta</button><button class="d" onclick="delL('cot','${q.id}')">✕</button></div>
        </div>`
     ).join("")}`;
}

/* ESTADÍSTICAS */
let EP = 30;
function hb(R, f) {
  const mx = Math.max(...R.map(r => r[1]), 1);
  return R.map(r =>
    `<div style="margin:7px 0"><div class="row"><span>${esc(r[0])}</span><b>${f(r[1])}</b></div><div style="background:var(--ac2);border-radius:6px;height:8px"><div style="background:linear-gradient(90deg,var(--ac),#E58BA9);width:${(r[1] / mx) * 100}%;height:8px;border-radius:6px"></div></div></div>`
  ).join("") || '<span class="mu">Sin datos aún</span>';
}
function vEst() {
  const since = new Date(Date.now() - EP * 864e5).toISOString().slice(0, 10);
  const L = S.sales.filter(x => x.date >= since);
  const v = tot(L);
  const c = L.reduce((t, x) => t + x.qty * ((ps(x.pid) || {}).cost || 0), 0);
  const g = A("gastos").filter(x => x.date >= since && x.cat != "Mercadería").reduce((t, x) => t + x.amt, 0);
  const T = new Set(L.map(x => x.tk || x.id)).size;
  const agg = f => {
    const m = {};
    L.forEach(x => { const k = f(x); if (k) m[k] = (m[k] || 0) + x.qty * x.price; });
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  };
  const un = {};
  L.forEach(x => { const n = (ps(x.pid) || {}).name; if (n) un[n] = (un[n] || 0) + x.qty; });
  const sz = EP <= 30 ? 1 : EP <= 90 ? 7 : 30;
  const n = Math.ceil(EP / sz);
  const B = Array(n).fill(0);
  const now = Date.now();
  L.forEach(x => {
    const a = Math.floor((now - new Date(x.date + "T12:00").getTime()) / 864e5);
    if (a >= 0 && a < EP) B[n - 1 - Math.floor(a / sz)] += x.qty * x.price;
  });
  const mx = Math.max(...B, 1);
  const m = a => money(a);
  const K = (t, x) => `<div class="card"><div class="mu">${t}</div><div class="big" style="font-size:24px">${x}</div></div>`;

  return BK +
    `<h2>Estadísticas</h2>
     <div class="r">${[7, 30, 90, 365].map(d => `<button class="${d == EP ? "" : "s"} f" onclick="EP=${d};render()">${d == 365 ? "1 año" : d + " días"}</button>`).join("")}</div>
     <div class="g-4" style="margin-top:8px">${K("Ventas", m(v))}${K("Ganancia estimada", m(v - c - g))}${K("N.º de ventas", T)}${K("Ticket promedio", m(T ? v / T : 0))}</div>
     <div class="card"><h3>📈 Ventas en el tiempo</h3><div style="display:flex;gap:2px;align-items:flex-end;height:110px">${B.map(x => `<div style="flex:1;background:linear-gradient(var(--ac),#E58BA9);height:${(x / mx) * 100}px;min-height:2px;border-radius:4px 4px 0 0"></div>`).join("")}</div></div>
     <div class="card"><h3>🏆 Más vendidos (unidades)</h3>${hb(Object.entries(un).sort((a, b) => b[1] - a[1]).slice(0, 8), n => n + " u.")}</div>
     <div class="card"><h3>🗂 Por apartado</h3>${hb(agg(x => sec((ps(x.pid) || {}).sec).name).slice(0, 8), m)}</div>
     <div class="card"><h3>🌸 Perfumes por familia olfativa</h3>${hb(agg(x => (ps(x.pid) || {}).fam).slice(0, 8), m)}</div>
     <div class="card"><h3>👩 Mejores clientas</h3>${hb(agg(x => x.client).slice(0, 6), m)}</div>
     <p class="mu">Ganancia estimada = ventas − costo de lo vendido − gastos (sin mercadería).</p>`;
}

/* ===== Usabilidad, Accesibilidad y Estado de Conexión ===== */
let ST = navigator.onLine ? "☁️ Conectado" : "⚠️ Sin conexión", UN = null, UNSNAP = null;
function stt(t) {
  ST = t;
  const e = document.getElementById("st");
  if (e) e.textContent = t;
}
addEventListener("offline", () => stt("⚠️ Sin conexión: guardado local"));
addEventListener("online", () => stt("☁️ Conectado"));

const thGet = () => { try { return localStorage.getItem("mc_th") || "auto"; } catch (e) { return "auto"; } };
function applyTheme() {
  const r = document.documentElement, t = thGet();
  t == "auto" ? r.removeAttribute("data-theme") : r.setAttribute("data-theme", t);
  try { r.style.setProperty("--fs", localStorage.getItem("mc_fs") || 1); } catch (e) {}
}
function setTh(t) {
  try { t == "auto" ? localStorage.removeItem("mc_th") : localStorage.setItem("mc_th", t); } catch (e) {}
  applyTheme();
  render();
}
function cycTh() { setTh({ auto: "light", light: "dark", dark: "auto" }[thGet()]); }
function setFs(v) { try { localStorage.setItem("mc_fs", v); } catch (e) {} applyTheme(); render(); }

const THI = { auto: ["🌓", "Automático"], light: ["☀️", "Día"], dark: ["🌙", "Noche"] };
function hdr() {
  const t = THI[thGet()];
  return `<div class="top">
    <img class="lg" src="${LOGO}" alt="">
    <div><div class="brand">NALY</div><div class="sub">BEAUTY</div></div>
    <div style="margin-left:auto;display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end">
      <span class="conn-chip" id="st" role="status">${esc(ST)}</span>
      <button class="s" onclick="cycTh()" aria-label="Tema de pantalla: ${t[1]}. Tocar para cambiar">${t[0]}</button>
    </div>
  </div>`;
}

function toast(m) {
  let u = 0;
  if (UNSNAP && JSON.stringify(S) != UNSNAP) {
    UN = UNSNAP;
    u = 1;
    m += ' <a href="#" role="button" onclick="undo();return false">↩ Deshacer</a>';
  }
  const d = document.createElement("div");
  d.className = "toast";
  d.setAttribute("role", "status");
  d.innerHTML = m;
  document.body.appendChild(d);
  setTimeout(() => d.remove(), (u ? 7000 : 2800) + m.length * 25);
}

function undo() {
  if (!UN) return;
  S = JSON.parse(UN);
  UN = null;
  document.querySelectorAll(".toast").forEach(t => t.remove());
  save();
  render();
  toast("Cambio deshecho ✔");
}

["cobrar", "delMany", "mergeP", "agrupar", "setPa", "setGr", "delP", "delL", "delG", "payC", "abonarC", "payD", "pay"].forEach(n => {
  const o = window[n];
  if (!o) return;
  window[n] = function (...a) {
    UNSNAP = JSON.stringify(S);
    try { return o.apply(this, a); } finally { UNSNAP = null; }
  };
});

function a11y() {
  document.querySelectorAll("input,select,textarea").forEach(e => {
    if (e.type == "hidden" || e.getAttribute("aria-label") || (e.labels && e.labels.length)) return;
    e.setAttribute("aria-label", e.placeholder || (e.options && e.options[0] ? e.options[0].text : "") || "Campo");
  });
  document.querySelectorAll("input[type=number]").forEach(e => {
    if (e.min === "") e.min = 0;
    e.inputMode = "decimal";
  });
  const L = { "✕": "Eliminar", "＋": "Agregar", "+": "Sumar uno", "−": "Restar uno" };
  document.querySelectorAll("button").forEach(b => {
    const t = b.textContent.trim();
    if (L[t] && !b.getAttribute("aria-label")) b.setAttribute("aria-label", L[t]);
  });
  document.querySelectorAll("nav button").forEach(b =>
    b.classList.contains("on") ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")
  );
}

addEventListener("keydown", e => {
  if (e.key === "Escape" && typeof closeNBModal === "function") closeNBModal();
  if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "")) {
    const i = document.getElementById("iq") || document.getElementById("v_q") || document.getElementById("rn") || document.getElementById("pg_q") || document.getElementById("pc_q");
    if (i) { e.preventDefault(); i.focus(); }
  }
});

function loginView(m = "") {
  const sb = document.getElementById("sidebar");
  if (sb) { sb.innerHTML = ""; sb.classList.add("is-empty"); }
  $("#nav").innerHTML = "";
  $("#app").innerHTML =
    `<div class="card" style="margin-top:8vh;max-width:420px;margin-inline:auto;text-align:center">
       <img src="${LOGO}" alt="Naly Beauty" style="width:120px;height:120px;border-radius:50%;object-fit:cover">
       <h2>Naly Beauty</h2>
       <input id="lg_e" type="email" autocomplete="username" placeholder="Correo">
       <input id="lg_p" type="password" autocomplete="current-password" placeholder="Contraseña" onkeydown="if(event.key=='Enter')doLogin()">
       <button style="width:100%;margin-top:6px" onclick="doLogin()">Entrar</button>
       ${m ? `<p class="low" role="alert">${m}</p>` : ""}
       <button class="s" style="margin-top:6px" onclick="resetPw()">¿Olvidaste tu contraseña?</button>
     </div>`;
  a11y();
}
async function doLogin() {
  try { await fau.signInWithEmailAndPassword($("#lg_e").value.trim(), $("#lg_p").value); }
  catch (e) { loginView("Correo o contraseña incorrectos. Revísalos e inténtalo otra vez."); }
}
function resetPw() {
  const e = $("#lg_e").value.trim();
  if (!e) return alert("Escribe tu correo arriba y vuelve a tocar este botón.");
  fau.sendPasswordResetEmail(e)
    .then(() => alert("Te enviamos un correo para crear una nueva contraseña. Revisa también la carpeta de spam."))
    .catch(() => alert("No pudimos enviar el correo. Revisa que esté bien escrito."));
}

function vAj() {
  const t = thGet(), f = +(localStorage.getItem("mc_fs") || 1);
  const seg = (I, c, fn) => `<div class="r" role="group">${I.map(([v, l]) => `<button class="${String(v) == String(c) ? "" : "s"}" aria-pressed="${String(v) == String(c)}" onclick="${fn}('${v}')">${l}</button>`).join("")}</div>`;
  return BK +
    `<h2>Pantalla</h2>
     <div class="card"><h3>Tema</h3>${seg([["auto", "🌓 Automático"], ["light", "☀️ Día (blanco)"], ["dark", "🌙 Noche"]], t, "setTh")}<p class="mu">Con sol en la calle, usa Día: se lee mejor.</p></div>
     <div class="card"><h3>Tamaño de letra</h3>${seg([[1, "Normal"], [1.15, "Grande"], [1.3, "Muy grande"]], f, "setFs")}</div>`;
}

function vAy() {
  const Q = [
    ["¿Cómo registro abonos por partes?", "En Pedidos → Por clienta elige una clienta y toca «＋ Registrar abono» en un pedido específico o en su cuenta general. El sistema actualiza automáticamente el monto abonado, el saldo pendiente, la barra de avance y el historial."],
    ["¿Cómo agrego stock para la tienda al pedido general?", "En Pedidos → Consolidado general usa el formulario «Agregar producto para Tienda General». Se sumará al consolidado junto con los pedidos de clientas, mostrando claramente cuánto es de clientas y cuánto de tienda."],
    ["¿Cómo exporto el reporte de pedidos y abonos?", "En Pedidos encontrarás los botones «⬇ Excel» y «🖨 PDF» tanto en el Consolidado General (con 3 hojas: Consolidado, Detalle por Clienta e Historial de Abonos) como en la cuenta exclusiva de cada clienta."],
    ["¿Cómo registro un producto rápido?", "En Inventario escribe en la caja ⚡ algo como «Ccori, 75 soles, 5 unidades» y toca Revisar."],
    ["¿Cómo vendo varios productos a la vez?", "En Vender busca el producto y toca ＋ por cada uno. Arriba aparece el carrito; al final toca Cobrar."],
    ["Me equivoqué, ¿cómo lo corrijo?", "Tras borrar, cobrar o anular un abono, toca «↩ Deshacer» en el aviso que aparece abajo."],
    ["¿Y si no hay internet?", "Sigue funcionando y guarda en tu equipo; al volver la conexión se sincroniza automáticamente."]
  ];
  return BK + `<h2>Ayuda</h2>` + Q.map(q => `<details class="card"><summary><b>${q[0]}</b></summary><p>${q[1]}</p></details>`).join("");
}
