/* ==========================================================================
   NALY BEAUTY — Pedidos, Consolidado General (Clientas + Tienda), Abonos Parciales
   y Exportación a Excel (.xlsx) y Reporte PDF
   Inspirado en la lógica de consolidación y trazabilidad de NexoExport (Cap. IV y V)
   ========================================================================== */

const OST = ["por pedir", "pedido", "recibido", "entregado"];
const PAY_METHODS = ["Yape", "Plin", "Efectivo", "Transferencia", "Tarjeta", "Otro"];

let PT = "cli";      // Pestaña activa: "cli" (Por clienta) | "gen" (Consolidado general)
let PC = "";         // Clienta seleccionada en vista exclusiva
let PCQ = "";        // Buscador de clientas
let PF = "";         // Filtro de estado logístico en Consolidado
let PFO = "";        // Filtro de origen en Consolidado: "" | "cli" | "tienda"
let PFC = "";        // Filtro por clienta en Consolidado
let PGQ = "";        // Buscador de producto en Consolidado
let PCL = [];        // Índice temporal de nombres de clientas
let PGK = [];         // Índice temporal de claves de grupos consolidados

/* ---------- Aritmética exacta en centavos (evita errores de punto flotante) ---------- */
const toC = v => Math.round((Number(v) || 0) * 100);
const fromC = c => Math.round(c) / 100;
const moneyC = c => money(fromC(c));

const pend = o => (o.cl ? o.st !== "entregado" : o.st !== "recibido");
const okey = o => o.pid || ("n:" + String(o.name || "").trim().toLowerCase());

function orderTotalC(o) {
  return Math.round((Number(o.qty) || 0) * toC(o.price));
}
function orderPaidC(o) {
  return (o.abonos || []).reduce((s, a) => s + toC(a.amt), 0);
}
function orderBalC(o) {
  return orderTotalC(o) - orderPaidC(o);
}

/* Estado de pago accesible: ícono + texto + clase semántica + porcentaje */
function payStatus(totalC, paidC) {
  if (totalC <= 0) {
    return { code: "sin_precio", label: "Sin precio", icon: "○", cls: "st-neutro", bar: "", pct: 0 };
  }
  if (paidC <= 0) {
    return { code: "pendiente", label: "Pendiente", icon: "⏳", cls: "st-pend", bar: "", pct: 0 };
  }
  if (paidC > totalC) {
    return { code: "favor", label: "Saldo a favor", icon: "★", cls: "st-favor", bar: "favor", pct: 100 };
  }
  if (paidC === totalC) {
    return { code: "pagado", label: "Pagado", icon: "✔", cls: "st-ok", bar: "ok", pct: 100 };
  }
  const pct = Math.min(99, Math.max(1, Math.round((paidC / totalC) * 100)));
  return { code: "parcial", label: "Abono parcial", icon: "◐", cls: "st-warn", bar: "warn", pct };
}

/* Estado logístico accesible: ícono + texto + clase semántica */
function logStatusBadge(st) {
  const map = {
    "por pedir": ["📦", "Por pedir", "st-pend"],
    "pedido":    ["🚚", "En camino", "st-warn"],
    "recibido":  ["✓",  "Recibido",  "st-ok"],
    "entregado": ["🤝", "Entregado", "st-ok"]
  };
  const [ic, lbl, cls] = map[st] || ["•", st, "st-neutro"];
  return `<span class="st-badge ${cls}"><span aria-hidden="true">${ic}</span> ${esc(lbl)}</span>`;
}

function getPendingOrdersBalance() {
  const open = (S.orders || []).filter(o => o.cl && o.st !== "entregado");
  return fromC(open.reduce((s, o) => s + Math.max(0, orderBalC(o)), 0));
}

function stepper(o) {
  const L = o.cl ? OST : OST.slice(0, 3);
  const i = L.indexOf(o.st);
  return `<ol class="steps" aria-label="Etapa del pedido">${L.map((n, k) =>
    `<li class="${k <= i ? "on" : ""}" ${k === i ? 'aria-current="step"' : ""}>${n}</li>`
  ).join("")}</ol>`;
}

/* ---------- Acciones sobre pedidos ---------- */
function moveO(o, v) {
  const p = o.pid && ps(o.pid);
  if (!o.cl && p) {
    if (v === "recibido" && o.st !== "recibido") p.stock += o.qty;
    if (o.st === "recibido" && v !== "recibido") p.stock = Math.max(0, p.stock - o.qty);
  }
  o.st = v;
}

function setO(id, v) {
  const o = S.orders.find(x => x.id === id);
  if (!o) return;
  if (o.cl && v === "entregado") return deliverO([id]);
  moveO(o, v);
  save();
  render();
}

function _deliver(ids) {
  const tk = uid2(), d = today();
  const fiado = $("#o_f") && $("#o_f").checked;                       // (modo antiguo)
  const payEl = $("#o_pay");
  let remC = payEl && payEl.value !== "" ? Math.max(0, toC(payEl.value)) : null;   // lo que paga ahora (centavos)
  let totalC = 0;

  ids.forEach(id => {
    const o = S.orders.find(x => x.id === id);
    if (!o || o.st === "entregado") return;
    const oTotC = orderTotalC(o);
    const oBalC = orderBalC(o);

    if (remC !== null) {
      // Paga ahora lo que escribió; si es menos que el saldo, el resto queda como deuda
      const pay = Math.min(remC, Math.max(0, oBalC));
      if (pay > 0) {
        o.abonos = o.abonos || [];
        o.abonos.push({ id: uid2(), amt: fromC(pay), date: d, method: "Efectivo", note: "Pago al entregar" });
        remC -= pay;
      }
    } else if (!fiado && oBalC > 0) {
      o.abonos = o.abonos || [];
      o.abonos.push({ id: uid2(), amt: fromC(oBalC), date: d, method: "Efectivo", note: "Pago final al entregar" });
    }

    o.st = "entregado";
    totalC += oTotC;
    const owedC = orderBalC(o);
    const paidFinal = owedC <= 0;
    S.sales.push({
      id: uid2(), tk, pid: o.pid || "", nm: o.name, qty: o.qty, price: o.price || 0,
      date: d, client: o.cl, paid: paidFinal ? 1 : 0
    });
    // Lo que ya abonó queda registrado en la deuda, para que Cobros y pagos muestre solo el saldo
    if (!paidFinal && orderPaidC(o) > 0) {
      A("pagos").push({ id: uid2(), tk, cl: o.cl, date: d, amt: fromC(orderPaidC(o)), note: "Abonos del pedido: " + o.name });
    }
  });

  msg = "Entregado ✔ " + moneyC(totalC) + (S.sales.some(s => s.tk === tk && !s.paid) ? " · queda saldo en Cobros y pagos" : "");
  save();
  render();
}

function deliverO(ids) {
  UNSNAP = JSON.stringify(S);
  try { _deliver(ids); } finally { UNSNAP = null; }
}

function delO(id) {
  UNSNAP = JSON.stringify(S);
  try {
    const o = S.orders.find(x => x.id === id);
    if (o && !o.cl && o.st === "recibido") moveO(o, "por pedir");
    S.orders = S.orders.filter(x => x.id !== id);
    msg = "Pedido quitado";
    save();
    render();
  } finally {
    UNSNAP = null;
  }
}

function ofill(n) {
  const p = S.prods.find(p => p.name.toLowerCase() === n.trim().toLowerCase());
  const e = $("#o_p");
  if (p && e) e.value = PT === "cli" ? p.price : (p.cost || p.price || "");
}

function addO(forceTienda) {
  const isCli = !forceTienda && PT === "cli";
  const n = ($("#o_n") ? $("#o_n").value : "").trim();
  if (!n) return toast("Escribe el nombre del producto");
  if (isCli && !PC) return toast("Elige o crea una clienta primero");

  const p = S.prods.find(x => x.name.toLowerCase() === n.toLowerCase());
  const qty = Math.max(1, parseInt($("#o_q").value, 10) || 1);
  const rawPrice = $("#o_p") ? parseFloat($("#o_p").value) : NaN;
  const price = !isNaN(rawPrice) && rawPrice >= 0
    ? fromC(toC(rawPrice))
    : (isCli ? (p ? p.price : 0) : (p ? (p.cost || p.price || 0) : 0));
  const note = $("#o_nt") ? $("#o_nt").value.trim() : "";
  const initAbono = isCli && $("#o_ab") ? parseFloat($("#o_ab").value) || 0 : 0;

  const newOrd = {
    id: uid2(),
    pid: p ? p.id : "",
    name: n,
    qty,
    cl: isCli ? PC : "",
    price,
    st: "por pedir",
    date: today(),
    note,
    abonos: []
  };

  if (isCli && initAbono > 0) {
    newOrd.abonos.push({
      id: uid2(),
      amt: fromC(toC(initAbono)),
      date: today(),
      method: ($("#o_ab_m") && $("#o_ab_m").value) || "Yape",
      note: "Adelanto inicial"
    });
  }

  S.orders.push(newOrd);
  msg = isCli ? `Agregado a ${PC} ✔` : "Agregado para Tienda General ✔";
  save();
  render();
}

function addClO() {
  const n = ($("#o_c") ? $("#o_c").value : "").trim();
  if (!n) return toast("Escribe el nombre de la clienta");
  if (!A("cli").some(c => c.name.toLowerCase() === n.toLowerCase())) {
    A("cli").push({ id: uid2(), name: n, phone: "", note: "" });
  }
  PC = n;
  msg = `Clienta "${n}" lista ✔`;
  save();
  render();
}

/* ---------- Acciones consolidadas ---------- */
function setG(i, from, to) {
  const L = S.orders.filter(o => okey(o) === PGK[i] && o.st === from);
  L.forEach(o => moveO(o, to));
  msg = `Actualizado a "${to}" ✔`;
  save();
  render();
}

function allPed() {
  const targets = S.orders.filter(o => o.st === "por pedir");
  if (!targets.length) return toast("No hay productos en estado «Por pedir»");
  targets.forEach(o => moveO(o, "pedido"));
  msg = `${targets.length} línea(s) marcadas como pedidas ✔`;
  save();
  render();
}

function getFilteredOpenOrders() {
  const q = PGQ.trim().toLowerCase();
  return (S.orders || []).filter(o => {
    if (!pend(o)) return false;
    if (PF && o.st !== PF) return false;
    if (PFO === "cli" && !o.cl) return false;
    if (PFO === "tienda" && o.cl) return false;
    if (PFC && o.cl !== PFC) return false;
    if (q && !(o.name + " " + (o.cl || "tienda") + " " + (o.note || "")).toLowerCase().includes(q)) return false;
    return true;
  });
}

function groups(list) {
  const G = {};
  list.forEach(o => {
    const k = okey(o);
    (G[k] = G[k] || []).push(o);
  });
  return Object.entries(G).map(([k, L]) => ({
    k,
    L,
    name: L[0].name,
    qty: L.reduce((t, o) => t + o.qty, 0),
    cliQty: L.filter(o => o.cl).reduce((t, o) => t + o.qty, 0),
    tndQty: L.filter(o => !o.cl).reduce((t, o) => t + o.qty, 0),
    totalC: L.reduce((t, o) => t + orderTotalC(o), 0)
  }));
}

function listTxt() {
  const porPedir = groups((S.orders || []).filter(o => o.st === "por pedir"));
  if (!porPedir.length) return "Pedido Naly Beauty 🌸\n(Sin productos en estado «Por pedir»)";
  return "Pedido Consolidado Naly Beauty 🌸\n" +
    porPedir.map(g => `• ${g.name} ×${g.qty}${g.cliQty && g.tndQty ? ` (${g.cliQty} clientas + ${g.tndQty} tienda)` : g.tndQty ? " (Tienda)" : ""}`).join("\n");
}

function copyList() {
  const t = listTxt();
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject())
    .then(() => toast("Lista consolidada copiada ✔"))
    .catch(() => prompt("Copia la lista:", t));
}

function waProv() {
  const p = A("prv").find(x => x.name === ($("#o_s") ? $("#o_s").value : ""));
  if (!p || !p.phone) return toast("Elige un proveedor con celular");
  window.open(wa(p.phone, listTxt()), "_blank");
}

function ownTags(L) {
  const m = {};
  L.forEach(o => {
    const k = o.cl || "__TIENDA__";
    m[k] = (m[k] || 0) + o.qty;
  });
  return Object.entries(m).map(([k, v]) =>
    k === "__TIENDA__"
      ? `<span class="tag tienda">🏬 Tienda ×${v}</span>`
      : `<span class="tag">👩 ${esc(k)} ×${v}</span>`
  ).join("");
}

/* ==========================================================================
   EXPORTACIÓN A EXCEL (.xlsx) Y REPORTE PDF (Consolidado y Por Clienta)
   ========================================================================== */

function safeFileSlug(s) {
  return String(s || "reporte")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "reporte";
}

async function expPedXlsx(clientFilter) {
  if (!(await needXLSX())) return alert("No cargó el módulo de Excel (XLSX). Revisa tu conexión.");
  const wb = XLSX.utils.book_new();
  const isSingleClient = Boolean(clientFilter);
  const ordersBase = isSingleClient
    ? (S.orders || []).filter(o => o.cl === clientFilter)
    : (S.orders || []).filter(pend);

  if (!ordersBase.length) {
    return toast(isSingleClient ? `${clientFilter} no tiene pedidos para exportar` : "No hay pedidos pendientes para exportar");
  }

  // Hoja 1: Consolidado General (solo cuando es reporte general)
  if (!isSingleClient) {
    const grp = groups(ordersBase);
    const rowsCons = grp.map(g => ({
      "Producto": g.name,
      "Total Unidades": g.qty,
      "Unidades Clientas": g.cliQty,
      "Unidades Tienda": g.tndQty,
      "Estados": [...new Set(g.L.map(o => o.st))].join(", "),
      "Valor Consolidado (S/)": fromC(g.totalC)
    }));
    const wsCons = XLSX.utils.json_to_sheet(rowsCons);
    wsCons["!cols"] = [{ wch: 30 }, { wch: 15 }, { wch: 18 }, { wch: 16 }, { wch: 24 }, { wch: 22 }];
    XLSX.utils.book_append_sheet(wb, wsCons, "Consolidado General");
  }

  // Hoja 2: Detalle de Pedidos (por clienta o todos)
  const rowsDet = ordersBase.map(o => {
    const tC = orderTotalC(o), pC = orderPaidC(o), bC = orderBalC(o);
    const stP = o.cl ? payStatus(tC, pC).label : "Stock tienda";
    return {
      "Fecha": o.date || "",
      "Origen / Clienta": o.cl || "Tienda General",
      "Producto": o.name,
      "Cant.": o.qty,
      "Precio Unit. (S/)": Number(o.price || 0),
      "Total (S/)": fromC(tC),
      "Abonado (S/)": o.cl ? fromC(pC) : 0,
      "Saldo Pendiente (S/)": o.cl ? fromC(bC) : 0,
      "Estado Pago": stP,
      "Estado Logístico": o.st,
      "Nota": o.note || ""
    };
  });
  const wsDet = XLSX.utils.json_to_sheet(rowsDet);
  wsDet["!cols"] = [
    { wch: 12 }, { wch: 22 }, { wch: 28 }, { wch: 8 },
    { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 18 },
    { wch: 16 }, { wch: 16 }, { wch: 24 }
  ];
  XLSX.utils.book_append_sheet(wb, wsDet, isSingleClient ? "Pedidos" : "Detalle Pedidos");

  // Hoja 3: Historial de Abonos
  const rowsAb = [];
  ordersBase.forEach(o => {
    (o.abonos || []).forEach(a => {
      rowsAb.push({
        "Fecha": a.date || "",
        "Clienta": o.cl || "Tienda",
        "Producto": o.name,
        "Monto Abonado (S/)": Number(a.amt || 0),
        "Método": a.method || "",
        "Nota": a.note || ""
      });
    });
  });
  if (rowsAb.length) {
    const wsAb = XLSX.utils.json_to_sheet(rowsAb);
    wsAb["!cols"] = [{ wch: 12 }, { wch: 22 }, { wch: 28 }, { wch: 18 }, { wch: 15 }, { wch: 28 }];
    XLSX.utils.book_append_sheet(wb, wsAb, "Historial Abonos");
  }

  const fname = isSingleClient
    ? `estado-cuenta-${safeFileSlug(clientFilter)}-${today()}.xlsx`
    : `reporte-pedidos-abonos-${today()}.xlsx`;

  dl(fname, XLSX.write(wb, { bookType: "xlsx", type: "array" }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  toast("Excel descargado ✔");
}

function expPedPdf(clientFilter) {
  const isSingleClient = Boolean(clientFilter);
  const ordersBase = isSingleClient
    ? (S.orders || []).filter(o => o.cl === clientFilter && o.st !== "entregado")
    : (S.orders || []).filter(pend);

  if (!ordersBase.length) {
    return toast(isSingleClient ? `${clientFilter} no tiene pedidos abiertos para PDF` : "No hay pedidos pendientes para PDF");
  }

  const totC = ordersBase.reduce((s, o) => s + orderTotalC(o), 0);
  const paidC = ordersBase.filter(o => o.cl).reduce((s, o) => s + orderPaidC(o), 0);
  const balC = ordersBase.filter(o => o.cl).reduce((s, o) => s + orderBalC(o), 0);
  const grp = groups(ordersBase);

  const abonosRows = [];
  ordersBase.forEach(o => {
    (o.abonos || []).forEach(a => {
      abonosRows.push({ date: a.date || "", cl: o.cl || "Tienda", prod: o.name, amt: a.amt, method: a.method || "", note: a.note || "" });
    });
  });
  abonosRows.sort((a, b) => String(b.date).localeCompare(String(a.date)));

  const title = isSingleClient
    ? `Estado de Cuenta — ${clientFilter}`
    : "Reporte Consolidado de Pedidos y Abonos";

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <title>${esc(title)} — Naly Beauty</title>
  <style>
    @page { size: A4; margin: 14mm; }
    * { box-sizing: border-box; }
    body { font-family: "Inter", system-ui, -apple-system, sans-serif; color: #2B1A24; margin: 0; padding: 18px; font-size: 12px; line-height: 1.45; }
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #8E2F52; padding-bottom: 10px; margin-bottom: 14px; }
    .brand { font-family: Georgia, serif; font-size: 22px; font-weight: 700; letter-spacing: 0.25em; color: #8E2F52; }
    .sub { font-size: 11px; color: #6B5560; }
    h1 { font-size: 17px; margin: 0 0 4px; color: #2B1A24; }
    h2 { font-size: 13px; text-transform: uppercase; letter-spacing: 0.06em; color: #8E2F52; margin: 18px 0 8px; border-bottom: 1px solid #E8D6D1; padding-bottom: 4px; }
    .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; margin: 12px 0; }
    .kpi { border: 1px solid #E8D6D1; border-radius: 8px; padding: 10px; background: #FBF6F2; }
    .kpi .lbl { font-size: 10px; color: #6B5560; text-transform: uppercase; }
    .kpi .val { font-size: 18px; font-weight: 700; color: #8E2F52; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; margin-top: 6px; font-variant-numeric: tabular-nums; }
    th, td { border: 1px solid #E8D6D1; padding: 6px 8px; text-align: left; vertical-align: top; }
    th { background: #35192B; color: #fff; font-size: 11px; font-weight: 600; }
    tr:nth-child(even) td { background: #FDFAF8; }
    .num { text-align: right; white-space: nowrap; }
    .pill { display: inline-block; padding: 2px 7px; border-radius: 999px; font-size: 10px; font-weight: 600; background: #F6E3E9; color: #8E2F52; }
    .foot { margin-top: 20px; font-size: 10px; color: #6B5560; text-align: center; border-top: 1px solid #E8D6D1; padding-top: 8px; }
    .noprint { margin-bottom: 12px; text-align: right; }
    .noprint button { background: #8E2F52; color: #fff; border: 0; padding: 8px 14px; border-radius: 8px; font-weight: 600; cursor: pointer; }
    @media print { .noprint { display: none; } body { padding: 0; } }
  </style>
</head>
<body>
  <div class="noprint">
    <button onclick="window.print()">🖨 Guardar como PDF / Imprimir</button>
  </div>
  <div class="hdr">
    <div>
      <div class="brand">NALY BEAUTY</div>
      <div class="sub">Gestión de Catálogo, Pedidos y Abonos</div>
    </div>
    <div style="text-align:right">
      <h1>${esc(title)}</h1>
      <div class="sub">Emitido: ${today()}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="lbl">Valor total pedidos</div><div class="val">${moneyC(totC)}</div></div>
    <div class="kpi"><div class="lbl">Total abonado (clientas)</div><div class="val" style="color:#2F6B50">${moneyC(paidC)}</div></div>
    <div class="kpi"><div class="lbl">${balC < 0 ? "Saldo a favor" : "Saldo pendiente"}</div><div class="val" style="color:${balC > 0 ? "#A8262B" : "#2F6B50"}">${moneyC(Math.abs(balC))}</div></div>
  </div>

  ${!isSingleClient ? `
    <h2>1. Resumen Consolidado por Producto (Clientas + Tienda)</h2>
    <table>
      <thead><tr><th>Producto</th><th class="num">Total</th><th class="num">Clientas</th><th class="num">Tienda</th><th>Estados</th><th class="num">Valor (S/)</th></tr></thead>
      <tbody>
        ${grp.map(g => `<tr>
          <td><b>${esc(g.name)}</b></td>
          <td class="num"><b>${g.qty}</b></td>
          <td class="num">${g.cliQty}</td>
          <td class="num">${g.tndQty}</td>
          <td>${esc([...new Set(g.L.map(o => o.st))].join(", "))}</td>
          <td class="num">${moneyC(g.totalC)}</td>
        </tr>`).join("")}
      </tbody>
    </table>` : ""}

  <h2>${isSingleClient ? "1. Detalle de Pedidos Abiertos" : "2. Detalle por Clienta y Tienda"}</h2>
  <table>
    <thead><tr><th>Fecha</th><th>Origen / Clienta</th><th>Producto</th><th class="num">Cant.</th><th class="num">Total</th><th class="num">Abonado</th><th class="num">Saldo</th><th>Estado</th></tr></thead>
    <tbody>
      ${ordersBase.map(o => {
        const tC = orderTotalC(o), pC = orderPaidC(o), bC = orderBalC(o);
        const stP = o.cl ? payStatus(tC, pC).label : "Tienda";
        return `<tr>
          <td>${esc(o.date || "")}</td>
          <td>${esc(o.cl || "Tienda General")}</td>
          <td>${esc(o.name)}${o.note ? `<br><span class="sub">${esc(o.note)}</span>` : ""}</td>
          <td class="num">${o.qty}</td>
          <td class="num">${moneyC(tC)}</td>
          <td class="num">${o.cl ? moneyC(pC) : "—"}</td>
          <td class="num">${o.cl ? moneyC(bC) : "—"}</td>
          <td><span class="pill">${esc(o.st)} · ${esc(stP)}</span></td>
        </tr>`;
      }).join("")}
    </tbody>
  </table>

  <h2>${isSingleClient ? "2. Historial de Abonos Registrados" : "3. Historial de Abonos Registrados"}</h2>
  ${abonosRows.length ? `
    <table>
      <thead><tr><th>Fecha</th><th>Clienta</th><th>Producto</th><th>Método</th><th>Nota</th><th class="num">Monto</th></tr></thead>
      <tbody>
        ${abonosRows.map(a => `<tr>
          <td>${esc(a.date)}</td>
          <td>${esc(a.cl)}</td>
          <td>${esc(a.prod)}</td>
          <td>${esc(a.method)}</td>
          <td>${esc(a.note)}</td>
          <td class="num"><b>${money(a.amt)}</b></td>
        </tr>`).join("")}
      </tbody>
    </table>` : `<p class="sub">No hay abonos registrados todavía.</p>`}

  <div class="foot">Naly Beauty · Reporte generado automáticamente el ${today()}</div>
  <script>setTimeout(function(){ window.print(); }, 350);</script>
</body>
</html>`;

  const w = window.open("", "_blank");
  if (!w) return alert("Tu navegador bloqueó la ventana del reporte PDF. Permite ventanas emergentes para este sitio e inténtalo de nuevo.");
  w.document.open();
  w.document.write(html);
  w.document.close();
}

/* ==========================================================================
   SISTEMA DE ABONOS POR PARTES (Modal accesible + validación + historial)
   ========================================================================== */

let _modalContext = null;

function closeNBModal() {
  const m = document.getElementById("nb-modal");
  if (!m) return;
  m.classList.add("hide");
  m.innerHTML = "";
  _modalContext = null;
}

function openAbonoModal(orderId, clientName) {
  const m = document.getElementById("nb-modal");
  if (!m) return;

  const isSingle = Boolean(orderId);
  let title = "", totalC = 0, paidC = 0, balC = 0, subtitle = "";

  if (isSingle) {
    const o = S.orders.find(x => x.id === orderId);
    if (!o) return;
    totalC = orderTotalC(o);
    paidC = orderPaidC(o);
    balC = orderBalC(o);
    title = `Registrar abono`;
    subtitle = `${o.name} ×${o.qty} · Clienta: ${o.cl}`;
  } else {
    const open = (S.orders || []).filter(o => o.cl === clientName && o.st !== "entregado");
    totalC = open.reduce((s, o) => s + orderTotalC(o), 0);
    paidC = open.reduce((s, o) => s + orderPaidC(o), 0);
    balC = totalC - paidC;
    title = `Abono a cuenta de ${clientName}`;
    subtitle = `Se aplicará automáticamente a sus ${open.length} pedido(s) abierto(s) en orden.`;
  }

  _modalContext = { isSingle, orderId, clientName, totalC, paidC, balC };
  const st = payStatus(totalC, paidC);
  const sugExact = balC > 0 ? fromC(balC).toFixed(2) : "";
  const sugHalf = balC > 0 ? fromC(Math.round(balC / 2)).toFixed(2) : "";
  const sugQuarter = balC > 0 ? fromC(Math.round(balC / 4)).toFixed(2) : "";

  m.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()">
      <div class="row">
        <h2 id="nb-modal-title" style="margin:0;font-size:1.45rem">${esc(title)}</h2>
        <button class="d f" onclick="closeNBModal()" aria-label="Cerrar ventana">✕</button>
      </div>
      <p class="mu" style="margin:4px 0 10px">${esc(subtitle)}</p>

      <div class="card card-soft" style="margin:8px 0">
        <div class="row"><span>Total</span><b>${moneyC(totalC)}</b></div>
        <div class="row"><span>Abonado hasta ahora</span><b style="color:var(--ok)">${moneyC(paidC)}</b></div>
        <div class="row">
          <span>${balC < 0 ? "Saldo a favor" : "Saldo pendiente"}</span>
          <b class="${balC > 0 ? "low" : ""}" style="${balC < 0 ? "color:var(--favor)" : ""}">${moneyC(Math.abs(balC))}</b>
        </div>
        <div class="prog-wrap">
          <div class="prog-head">
            <span class="st-badge ${st.cls}">${st.icon} ${st.label}</span>
            <b>${st.pct}%</b>
          </div>
          <div class="prog-track"><div class="prog-fill ${st.bar}" style="width:${st.pct}%"></div></div>
        </div>
      </div>

      ${balC > 0 ? `
        <div class="r" style="margin:6px 0">
          <button type="button" class="s" onclick="fillAbonoAmt('${sugQuarter}')">25% (${money(sugQuarter)})</button>
          <button type="button" class="s" onclick="fillAbonoAmt('${sugHalf}')">50% (${money(sugHalf)})</button>
          <button type="button" class="s" onclick="fillAbonoAmt('${sugExact}')">Exacto (${money(sugExact)})</button>
        </div>` : ""}

      <label class="mu" for="ab_amt">Monto del abono (S/)</label>
      <input id="ab_amt" type="number" step="0.1" min="0.01" value="${sugExact}" placeholder="Ej. 20.00" oninput="validateAbonoInput()">

      <div id="ab_warn" class="hide"></div>

      <div class="r">
        <div>
          <label class="mu" for="ab_date">Fecha</label>
          <input id="ab_date" type="date" value="${today()}">
        </div>
        <div>
          <label class="mu" for="ab_method">Método de pago</label>
          <select id="ab_method">${PAY_METHODS.map(pm => `<option>${pm}</option>`).join("")}</select>
        </div>
      </div>

      <label class="mu" for="ab_note">Nota / concepto</label>
      <input id="ab_note" placeholder="Ej. Adelanto inicial, 2do abono, pago final…" value="${paidC === 0 ? "Adelanto inicial" : (balC > 0 ? "Abono parcial" : "Saldo a favor")}">

      <div class="r" style="margin-top:12px">
        <button id="ab_save_btn" onclick="saveAbono()">✔ Guardar abono</button>
        <button class="s" onclick="closeNBModal()">Cancelar</button>
      </div>
    </div>`;

  m.onclick = () => closeNBModal();
  m.classList.remove("hide");
  validateAbonoInput();
  const inp = document.getElementById("ab_amt");
  if (inp) inp.focus();
}

function fillAbonoAmt(v) {
  const inp = document.getElementById("ab_amt");
  if (!inp) return;
  inp.value = v;
  validateAbonoInput();
}

function validateAbonoInput() {
  if (!_modalContext) return;
  const amtC = toC(document.getElementById("ab_amt")?.value);
  const warn = document.getElementById("ab_warn");
  const btn = document.getElementById("ab_save_btn");
  if (!warn || !btn) return;

  if (amtC <= 0) {
    warn.className = "alert-box bad";
    warn.innerHTML = "⚠️ Ingresa un monto mayor a S/ 0.00.";
    btn.disabled = true;
    return;
  }

  const remainingAfterC = _modalContext.balC - amtC;
  if (remainingAfterC < 0) {
    const excessC = Math.abs(remainingAfterC);
    warn.className = "alert-box warn";
    warn.innerHTML = `
      <b>⚠️ Este abono supera el saldo pendiente.</b><br>
      Quedará un <b>saldo a favor de ${moneyC(excessC)}</b> para la clienta.<br>
      <label style="display:inline-flex;align-items:center;margin-top:6px;cursor:pointer">
        <input type="checkbox" id="ab_allow_over" onchange="document.getElementById('ab_save_btn').disabled=!this.checked">
        Confirmar registro con saldo a favor
      </label>`;
    btn.disabled = true;
  } else if (remainingAfterC === 0) {
    warn.className = "alert-box ok";
    warn.innerHTML = "✔ Con este abono el saldo queda <b>pagado al 100 %</b>.";
    btn.disabled = false;
  } else {
    warn.className = "alert-box";
    warn.innerHTML = `ℹ Quedará un saldo pendiente de <b>${moneyC(remainingAfterC)}</b>.`;
    btn.disabled = false;
  }
}

function saveAbono() {
  if (!_modalContext) return;
  const amtC = toC($("#ab_amt").value);
  if (amtC <= 0) return toast("Monto inválido");

  const date = $("#ab_date").value || today();
  const method = $("#ab_method").value || "Yape";
  const note = $("#ab_note").value.trim() || "Abono";

  UNSNAP = JSON.stringify(S);
  try {
    if (_modalContext.isSingle) {
      const o = S.orders.find(x => x.id === _modalContext.orderId);
      if (!o) return;
      o.abonos = o.abonos || [];
      o.abonos.push({ id: uid2(), amt: fromC(amtC), date, method, note });
    } else {
      const open = S.orders.filter(o => o.cl === _modalContext.clientName && o.st !== "entregado");
      let leftC = amtC;
      open.forEach((o, idx) => {
        if (leftC <= 0) return;
        const bC = Math.max(0, orderBalC(o));
        let applyC = 0;
        if (bC > 0) {
          applyC = Math.min(leftC, bC);
        } else if (idx === open.length - 1) {
          applyC = leftC;
        }
        if (applyC > 0) {
          o.abonos = o.abonos || [];
          o.abonos.push({ id: uid2(), amt: fromC(applyC), date, method, note });
          leftC -= applyC;
        }
      });
      if (leftC > 0 && open.length) {
        const last = open[open.length - 1];
        last.abonos = last.abonos || [];
        last.abonos.push({ id: uid2(), amt: fromC(leftC), date, method, note: note + " (saldo a favor)" });
      }
    }
    msg = `Abono de ${moneyC(amtC)} registrado ✔`;
    closeNBModal();
    save();
    render();
  } finally {
    UNSNAP = null;
  }
}

function delAbono(orderId, abonoId) {
  const o = S.orders.find(x => x.id === orderId);
  if (!o || !o.abonos) return;
  UNSNAP = JSON.stringify(S);
  try {
    o.abonos = o.abonos.filter(a => a.id !== abonoId);
    msg = "Abono eliminado";
    save();
    render();
  } finally {
    UNSNAP = null;
  }
}

function openClientHistoryModal(clientName) {
  const m = document.getElementById("nb-modal");
  if (!m) return;
  const rows = [];
  (S.orders || []).filter(o => o.cl === clientName).forEach(o => {
    (o.abonos || []).forEach(a => {
      rows.push({ orderId: o.id, prod: o.name, st: o.st, ...a });
    });
  });
  rows.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
  const sumC = rows.reduce((s, r) => s + toC(r.amt), 0);

  m.innerHTML = `
    <div class="modal-card" onclick="event.stopPropagation()">
      <div class="row">
        <h2 id="nb-modal-title" style="margin:0;font-size:1.4rem">Historial de abonos</h2>
        <button class="d f" onclick="closeNBModal()" aria-label="Cerrar">✕</button>
      </div>
      <p class="mu" style="margin:4px 0 10px">👩 ${esc(clientName)} · Total abonado histórico: <b>${moneyC(sumC)}</b></p>
      ${rows.length ? rows.map(r => `
        <div class="abono-row">
          <div>
            <b>${money(r.amt)}</b> · <span class="tag">${esc(r.method || "Pago")}</span>
            <div class="mu">${r.date || ""} · ${esc(r.prod)} · ${esc(r.note || "Abono")}</div>
          </div>
          <button class="d f" onclick="delAbono('${r.orderId}','${r.id}');openClientHistoryModal('${esc(clientName).replace(/'/g, "\\'")}')" aria-label="Eliminar abono">✕</button>
        </div>
      `).join("") : '<div class="empty-state"><div class="es-ic">🧾</div><b>Sin abonos registrados</b><p class="mu">Aún no se han registrado adelantos o pagos parciales para esta clienta.</p></div>'}
      <div class="r" style="margin-top:12px">
        <button class="s" onclick="closeNBModal()">Cerrar</button>
      </div>
    </div>`;
  m.onclick = () => closeNBModal();
  m.classList.remove("hide");
}

/* ==========================================================================
   VISTAS PRINCIPALES DE PEDIDOS
   ========================================================================== */

function oForm(isCli) {
  return `
    <div class="card">
      <b>${isCli ? `＋ Nuevo producto para ${esc(PC)}` : "＋ Agregar producto para Tienda General (stock)"}</b>
      <p class="mu" style="margin:2px 0 8px">${isCli ? "Se sumará a su cuenta y automáticamente al Consolidado General." : "Stock de reposición para la tienda (no asignado a una clienta). Al llegar se suma al inventario."}</p>
      <div class="r">
        <input id="o_n" list="dl" placeholder="${isCli ? "Producto para " + esc(PC) : "Producto para la tienda"}" onchange="ofill(this.value)">
        <input id="o_q" type="number" value="1" min="1" style="max-width:84px" aria-label="Cantidad">
        <input id="o_p" type="number" step="0.1" placeholder="${isCli ? "S/ precio u." : "S/ costo ref."}" style="max-width:118px">
      </div>
      <div class="r">
        <input id="o_nt" placeholder="Nota opcional (tono, talla, campaña…)">
        ${isCli ? `<input id="o_ab" type="number" step="0.1" placeholder="Adelanto S/ (opc.)" style="max-width:155px">
                   <select id="o_ab_m" style="max-width:130px" aria-label="Método adelanto">${PAY_METHODS.map(pm => `<option>${pm}</option>`).join("")}</select>` : ""}
      </div>
      <datalist id="dl">${S.prods.map(p => `<option value="${esc(p.name)}">`).join("")}</datalist>
      <button style="margin-top:6px" onclick="addO(${isCli ? 0 : 1})">＋ Agregar${isCli ? " a " + esc(PC) : " a Tienda General"}</button>
    </div>`;
}

function vPed() {
  A("orders");
  const open = S.orders.filter(pend);
  const sumQty = fn => open.filter(fn).reduce((t, o) => t + o.qty, 0);
  const saldoTotalC = open.filter(o => o.cl).reduce((t, o) => t + Math.max(0, orderBalC(o)), 0);

  const K = (t, x, sub = "") =>
    `<div class="card"><div class="mu">${t}</div><div class="big" style="font-size:1.45rem">${x}</div>${sub ? `<div class="mu" style="font-size:0.75rem">${sub}</div>` : ""}</div>`;
  const seg = (v, l) =>
    `<button class="${PT === v ? "" : "s"}" aria-pressed="${PT === v}" onclick="PT='${v}';render()">${l}</button>`;

  return `
    <h2>Pedidos y abonos</h2>
    <div class="g-4">
      ${K("Por pedir", sumQty(o => o.st === "por pedir"), "unidades")}
      ${K("En camino", sumQty(o => o.st === "pedido"), "unidades")}
      ${K("Listos p/ entregar", sumQty(o => o.cl && o.st === "recibido"), "clientas")}
      ${K("Saldo por cobrar", moneyC(saldoTotalC), "en pedidos")}
    </div>
    <div class="r" role="group" aria-label="Vista de pedidos" style="margin:10px 0">
      ${seg("cli", "👩 Apartado por clienta")}
      ${seg("gen", "🏬 Consolidado general (Clientas + Tienda)")}
    </div>
    ${PT === "cli" ? vPedCli() : vPedGen()}`;
}

/* ---------- 1. APARTADO EXCLUSIVO POR CLIENTA ---------- */
function vPedCli() {
  const allNames = [...new Set([...A("cli").map(c => c.name), ...S.orders.filter(o => o.cl).map(o => o.cl)])].sort((a, b) => a.localeCompare(b));
  const q = PCQ.trim().toLowerCase();
  const names = q ? allNames.filter(n => n.toLowerCase().includes(q)) : allNames;
  PCL = names;

  const clientSidebarHtml = `
    <div class="card">
      <b>Clientas (${allNames.length})</b>
      <input id="pc_q" placeholder="🔍 Filtrar clienta…" value="${esc(PCQ)}" oninput="FQ='pc_q';PCQ=this.value;clearTimeout(window.T);window.T=setTimeout(render,250)">
      <div style="max-height:360px;overflow-y:auto;margin:6px 0">
        ${names.map((c, i) => {
          const openC = S.orders.filter(o => o.cl === c && o.st !== "entregado");
          const balC = openC.reduce((s, o) => s + Math.max(0, orderBalC(o)), 0);
          return `<button class="client-list-item ${PC === c ? "on" : ""}" onclick="PC=PCL[${i}];render()">
            <span><b>${esc(c)}</b><br><span class="mu" style="font-size:0.75rem">${openC.length} abierto(s)${balC > 0 ? " · debe " + moneyC(balC) : openC.length ? " · pagado" : ""}</span></span>
            ${openC.length ? `<span class="tag">${openC.length}</span>` : ""}
          </button>`;
        }).join("") || '<p class="mu">Sin coincidencias.</p>'}
      </div>
      <div class="r" style="margin-top:8px">
        <input id="o_c" placeholder="Nueva clienta…" aria-label="Nueva clienta">
        <button class="s f" onclick="addClO()">＋ Crear</button>
      </div>
    </div>`;

  let detailHtml = `
    <div class="empty-state">
      <div class="es-ic">👩</div>
      <b>Selecciona una clienta</b>
      <p class="mu">Aquí verás exclusivamente sus pedidos, cuánto ha abonado por partes, su saldo pendiente y el historial completo de pagos.</p>
    </div>`;

  if (PC) {
    const L = S.orders.filter(o => o.cl === PC);
    const open = L.filter(o => o.st !== "entregado");
    const ready = open.filter(o => o.st === "recibido");
    const hist = L.filter(o => o.st === "entregado");
    const cl = A("cli").find(c => c.name === PC);

    const totC = open.reduce((s, o) => s + orderTotalC(o), 0);
    const paidC = open.reduce((s, o) => s + orderPaidC(o), 0);
    const balC = totC - paidC;
    const pst = payStatus(totC, paidC);
    const pcEscJs = esc(PC).replace(/'/g, "\\'");

    const waMsg = `Hola ${PC} 🌸 resumen de tu pedido en Naly Beauty:\n` +
      open.map(o => `• ${o.name} ×${o.qty} — ${moneyC(orderTotalC(o))} (${o.st})`).join("\n") +
      `\nTotal: ${moneyC(totC)}\nAbonado: ${moneyC(paidC)}\n${balC < 0 ? "Saldo a favor: " + moneyC(Math.abs(balC)) : "Saldo pendiente: " + moneyC(balC)}`;

    const summaryCard = `
      <div class="card card-soft">
        <div class="row" style="flex-wrap:wrap">
          <div>
            <h3 style="margin:0">Cuenta exclusiva de clienta</h3>
            <div style="font-size:1.3rem;font-weight:700">${esc(PC)}</div>
          </div>
          <span class="st-badge ${pst.cls}">${pst.icon} ${pst.label}</span>
        </div>

        <div class="g-3" style="margin-top:10px">
          <div class="card"><div class="mu">Total pedidos</div><div class="big" style="font-size:1.35rem">${moneyC(totC)}</div></div>
          <div class="card"><div class="mu">Abonado</div><div class="big" style="font-size:1.35rem;color:var(--ok)">${moneyC(paidC)}</div></div>
          <div class="card"><div class="mu">${balC < 0 ? "Saldo a favor" : "Saldo pendiente"}</div><div class="big" style="font-size:1.35rem;color:${balC > 0 ? "var(--bad)" : (balC < 0 ? "var(--favor)" : "var(--ok)")}">${moneyC(Math.abs(balC))}</div></div>
        </div>

        <div class="prog-wrap">
          <div class="prog-head">
            <span class="mu">Avance de pago</span>
            <b>${pst.pct}%</b>
          </div>
          <div class="prog-track"><div class="prog-fill ${pst.bar}" style="width:${pst.pct}%"></div></div>
        </div>

        <div class="r" style="margin-top:10px">
          ${open.length ? `<button onclick="openAbonoModal(null,'${pcEscJs}')">💳 Registrar abono</button>` : ""}
          <button class="s" onclick="openClientHistoryModal('${pcEscJs}')">🧾 Historial</button>
          ${open.length ? `<button class="s f" onclick="expPedXlsx('${pcEscJs}')">⬇ Excel</button><button class="s f" onclick="expPedPdf('${pcEscJs}')">🖨 PDF</button>` : ""}
          ${cl && cl.phone && open.length ? `<a class="b" target="_blank" href="${wa(cl.phone, waMsg)}">💬 WhatsApp</a>` : ""}
        </div>

        ${ready.length ? `
          <div class="alert-box ok" style="margin-top:10px">
            <b>✓ ${ready.length} pedido(s) listo(s) para entregar</b>
            <div class="mu" style="margin-top:6px">Saldo por cobrar de estos pedidos: <b>${moneyC(ready.reduce((t, o) => t + Math.max(0, orderBalC(o)), 0))}</b></div>
            <label class="mu" for="o_pay">¿Cuánto paga ahora? Si paga menos, el resto queda como deuda y se sigue abonando en Cobros y pagos.</label>
            <input id="o_pay" type="number" inputmode="decimal" min="0" step="0.1" placeholder="S/" value="${fromC(ready.reduce((t, o) => t + Math.max(0, orderBalC(o)), 0))}">
            <button style="margin-top:6px" onclick="deliverO([${ready.map(o => "'" + o.id + "'").join(",")}])">🤝 Entregar listos (${moneyC(ready.reduce((t, o) => t + orderTotalC(o), 0))})</button>
          </div>` : ""}
      </div>`;

    const ordersHtml = open.length
      ? open.map(o => {
          const oTotC = orderTotalC(o);
          const oPaidC = orderPaidC(o);
          const oBalC = orderBalC(o);
          const os = payStatus(oTotC, oPaidC);
          const abonos = o.abonos || [];

          return `
            <div class="card">
              <div class="row" style="align-items:flex-start">
                <div>
                  <b>${esc(o.name)}</b> <span class="tag">×${o.qty}</span>
                  ${o.note ? `<div class="mu">📝 ${esc(o.note)}</div>` : ""}
                  <div class="mu">${money(o.price)} c/u · Total <b>${moneyC(oTotC)}</b> · ${o.date || ""}</div>
                </div>
                <button class="d f" onclick="delO('${o.id}')" aria-label="Quitar pedido">✕</button>
              </div>

              <div class="r" style="margin-top:6px;gap:6px">
                ${logStatusBadge(o.st)}
                <span class="st-badge ${os.cls}">${os.icon} ${os.label} (${os.pct}%)</span>
              </div>

              ${stepper(o)}

              <div class="prog-wrap">
                <div class="prog-head">
                  <span class="mu">Abonado: <b>${moneyC(oPaidC)}</b></span>
                  <span class="${oBalC > 0 ? "low" : "mu"}">${oBalC < 0 ? "A favor: " + moneyC(Math.abs(oBalC)) : "Resta: " + moneyC(oBalC)}</span>
                </div>
                <div class="prog-track"><div class="prog-fill ${os.bar}" style="width:${os.pct}%"></div></div>
              </div>

              <div class="r" style="margin-top:8px">
                <select onchange="setO('${o.id}',this.value)" aria-label="Etapa logística">
                  ${OST.map(x => `<option value="${x}" ${x === o.st ? "selected" : ""}>Etapa: ${x}</option>`).join("")}
                </select>
                <button class="s f" onclick="openAbonoModal('${o.id}','${pcEscJs}')">＋ Abono</button>
              </div>

              ${abonos.length ? `
                <details style="margin-top:6px">
                  <summary class="mu"><b>Historial de abonos (${abonos.length})</b></summary>
                  ${abonos.map(a => `
                    <div class="abono-row">
                      <span><b>${money(a.amt)}</b> · ${esc(a.method || "Pago")} <span class="mu">(${a.date || ""} · ${esc(a.note || "")})</span></span>
                      <button class="d f" onclick="delAbono('${o.id}','${a.id}')" aria-label="Eliminar abono">✕</button>
                    </div>
                  `).join("")}
                </details>` : ""}
            </div>`;
        }).join("")
      : `<div class="empty-state"><div class="es-ic">🛍️</div><b>${esc(PC)} no tiene pedidos abiertos</b><p class="mu">Usa el formulario de arriba para registrar su primer pedido o adelanto.</p></div>`;

    const histHtml = hist.length
      ? `<details class="card"><summary><b>Pedidos entregados (${hist.length})</b></summary>
          ${hist.map(o => `<div class="abono-row"><span>${esc(o.name)} ×${o.qty} <span class="mu">(${o.date || ""})</span></span><b>${moneyC(orderTotalC(o))}</b></div>`).join("")}
         </details>`
      : "";

    detailHtml = summaryCard + oForm(true) + ordersHtml + histHtml;
  }

  return `<div class="split-panel"><div>${clientSidebarHtml}</div><div>${detailHtml}</div></div>`;
}

/* ---------- 2. APARTADO CONSOLIDADO GENERAL (PEDIDOS + TIENDA) ---------- */
function vPedGen() {
  const allOpen = S.orders.filter(pend);
  const cliOpen = allOpen.filter(o => o.cl);
  const tndOpen = allOpen.filter(o => !o.cl);

  const cliUnits = cliOpen.reduce((s, o) => s + o.qty, 0);
  const tndUnits = tndOpen.reduce((s, o) => s + o.qty, 0);
  const totUnits = cliUnits + tndUnits;
  const cliPct = totUnits ? Math.round((cliUnits / totUnits) * 100) : 0;
  const tndPct = totUnits ? 100 - cliPct : 0;

  const cliValC = cliOpen.reduce((s, o) => s + orderTotalC(o), 0);
  const tndValC = tndOpen.reduce((s, o) => s + orderTotalC(o), 0);

  const filtered = getFilteredOpenOrders();
  const G = groups(filtered);
  PGK = G.map(g => g.k);

  const clientNames = [...new Set(cliOpen.map(o => o.cl))].sort((a, b) => a.localeCompare(b));

  const F = [["", "Todos los estados"], ["por pedir", "📦 Por pedir"], ["pedido", "🚚 En camino"], ["recibido", "✓ Recibido"]];
  const FO = [["", "Todo el consolidado"], ["cli", "👩 Solo clientas"], ["tienda", "🏬 Solo tienda general"]];

  return `
    <div class="card card-soft">
      <div class="row" style="flex-wrap:wrap">
        <div>
          <b>📋 Consolidado General (Clientas + Tienda)</b>
          <div class="mu">Reúne automáticamente todos los pedidos de clientas más el stock que pides para la tienda.</div>
        </div>
        <span class="tag">${totUnits} u. totales</span>
      </div>

      <div class="g" style="margin-top:10px">
        <div class="card">
          <div class="mu">👩 Pedidos de clientas</div>
          <div class="big" style="font-size:1.35rem">${cliUnits} u.</div>
          <div class="mu">${moneyC(cliValC)} · ${cliPct}% del pedido</div>
        </div>
        <div class="card">
          <div class="mu">🏬 Tienda general (stock)</div>
          <div class="big" style="font-size:1.35rem;color:var(--tx)">${tndUnits} u.</div>
          <div class="mu">${moneyC(tndValC)} · ${tndPct}% del pedido</div>
        </div>
      </div>

      <div class="prog-wrap">
        <div class="prog-head">
          <span>👩 Clientas ${cliPct}%</span>
          <span>🏬 Tienda ${tndPct}%</span>
        </div>
        <div class="prog-track" role="img" aria-label="Proporción ${cliPct}% clientas y ${tndPct}% tienda">
          <div class="prog-fill" style="width:${cliPct}%"></div>
          <div class="prog-fill tienda" style="width:${tndPct}%"></div>
        </div>
      </div>

      <div class="r" style="margin-top:10px">
        <button class="s" onclick="copyList()">📋 Copiar lista «Por pedir»</button>
        <button class="s" onclick="allPed()">🚚 Marcar todo como pedido</button>
        <button class="s f" onclick="expPedXlsx()">⬇ Excel</button>
        <button class="s f" onclick="expPedPdf()">🖨 PDF</button>
      </div>
      <div class="r" style="margin-top:6px">
        <select id="o_s" aria-label="Proveedor para enviar lista">
          <option value="">Enviar a proveedor…</option>
          ${A("prv").map(p => `<option>${esc(p.name)}</option>`).join("")}
        </select>
        <button class="s f" onclick="waProv()">💬 Enviar WhatsApp</button>
      </div>
    </div>

    ${oForm(false)}

    <div class="card">
      <div class="chips" role="group" aria-label="Filtrar por origen">
        ${FO.map(([v, l]) => `<button class="chip ${PFO === v ? "on" : ""}" onclick="PFO='${v}';render()">${l}</button>`).join("")}
      </div>
      <div class="chips" role="group" aria-label="Filtrar por estado">
        ${F.map(([v, l]) => `<button class="chip ${PF === v ? "on" : ""}" onclick="PF='${v}';render()">${l}</button>`).join("")}
      </div>
      <div class="r">
        <input id="pg_q" placeholder="🔍 Buscar producto, clienta o nota…" value="${esc(PGQ)}" oninput="FQ='pg_q';PGQ=this.value;clearTimeout(window.T);window.T=setTimeout(render,250)">
        <select onchange="PFC=this.value;render()" aria-label="Filtrar por clienta">
          <option value="">Todas las clientas</option>
          ${clientNames.map(c => `<option value="${esc(c)}" ${PFC === c ? "selected" : ""}>👩 ${esc(c)}</option>`).join("")}
        </select>
      </div>
    </div>

    ${G.map((g, i) => {
      const sts = [...new Set(g.L.map(o => o.st))];
      const p = g.L[0].pid && ps(g.L[0].pid);
      return `
        <div class="card">
          <div class="row">
            <div>
              <b>${esc(g.name)}</b>
              ${p ? `<span class="mu"> · stock actual: ${p.stock}</span>` : ""}
              <div class="mu">Valor consolidado: <b>${moneyC(g.totalC)}</b></div>
            </div>
            <span class="big" style="font-size:1.55rem">×${g.qty}</span>
          </div>

          <div style="margin:6px 0">${ownTags(g.L)}</div>
          <div class="r" style="gap:6px;margin-bottom:8px">${sts.map(logStatusBadge).join("")}</div>

          <div class="r">
            ${sts.includes("por pedir") ? `<button class="s" onclick="setG(${i},'por pedir','pedido')">🚚 Marcar como pedido</button>` : ""}
            ${sts.includes("pedido") ? `<button class="s" onclick="setG(${i},'pedido','recibido')">✓ Ya llegó</button>` : ""}
          </div>

          <details style="margin-top:6px">
            <summary class="mu">Ver desglose trazable (${g.L.length} línea/s)</summary>
            ${g.L.map(o => {
              const os = o.cl ? payStatus(orderTotalC(o), orderPaidC(o)) : null;
              return `
                <div class="abono-row">
                  <div>
                    ${o.cl
                      ? `<button class="s" style="min-height:32px;padding:2px 8px;font-size:0.8rem" onclick="openClientOrders('${esc(o.cl).replace(/'/g, "\\'")}')">👩 ${esc(o.cl)}</button>`
                      : `<span class="tag tienda">🏬 Tienda general</span>`}
                    <b>×${o.qty}</b> · ${logStatusBadge(o.st)}
                    ${os ? `<span class="st-badge ${os.cls}">${os.icon} ${os.label}</span>` : ""}
                  </div>
                  <button class="d f" onclick="delO('${o.id}')" aria-label="Quitar línea">✕</button>
                </div>`;
            }).join("")}
          </details>
        </div>`;
    }).join("") || `
      <div class="empty-state">
        <div class="es-ic">🎉</div>
        <b>Sin pedidos pendientes con estos filtros</b>
        <p class="mu">No hay líneas que coincidan con tu búsqueda actual o ya completaste todo tu abastecimiento.</p>
        ${(PF || PFO || PFC || PGQ) ? `<button class="s" onclick="PF='';PFO='';PFC='';PGQ='';render()">Limpiar filtros</button>` : ""}
      </div>`}
    <p class="mu">Al marcar «Ya llegó», las unidades de <b>Tienda General</b> se suman automáticamente al stock de tu inventario; las de cada <b>clienta</b> pasan a «Recibido» para entregarlas desde su apartado.</p>`;
}

init();
