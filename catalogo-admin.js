/* ==========================================================================
   NALY BEAUTY — Puente Admin ↔ Catálogo Público (Sin modificar app.js ni pedidos.js)
   1. Sincroniza automáticamente el catálogo público (sin costos ni datos privados)
   2. Recibe los pedidos enviados desde catalogo.html (colección Firestore: pedidos_web)
   3. Agrega configuración del catálogo público en Pantalla / Ajustes
   ========================================================================== */

(function () {
  let WEB_ORDERS = [];
  let SHOW_WEB_TAB = false;
  let _webUnsub = null;

  /* ---------- 1. Generación y sincronización del catálogo público ---------- */
  function buildPublicCatalog() {
    if (!S) return null;
    const activeSecs = (S.secs || []).filter(s => !s.arch).map(s => ({
      id: s.id,
      name: s.name,
      ic: s.ic || "✨",
      olf: s.olf ? 1 : 0,
      fields: s.fields || [],
      pa: s.pa || "",
      gr: s.gr || ""
    }));
    const activeIds = new Set(activeSecs.map(s => s.id));
    const pubProds = (S.prods || [])
      .filter(p => activeIds.has(p.sec) && Number(p.price) > 0)
      .map(p => ({
        id: p.id,
        sec: p.sec,
        name: p.name,
        brand: p.brand || "",
        code: p.code || "",
        price: Number(p.price) || 0,
        oldPrice: Number(p.oldPrice) || 0,
        stock: Number(p.stock) || 0,
        fam: p.fam || "",
        top: p.top || "",
        heart: p.heart || "",
        base: p.base || "",
        para: p.para || "",
        notes: p.notes || "",
        img: p.img || "",
        grp: p.grp || "",
        vn: p.vn || "",
        x: p.x || {}
      }));

    const cfg = S.cfg || {};
    return {
      updatedAt: new Date().toISOString(),
      cfg: {
        storeName: cfg.storeName || "Naly Beauty",
        whatsapp: cfg.whatsapp || "",
        banner: cfg.banner || "✨ Catálogo Oficial Naly Beauty · Arma tu carrito y pídelo aquí o por WhatsApp"
      },
      secs: activeSecs,
      prods: pubProds
    };
  }

  async function syncPublicCatalog(manual) {
    const pub = buildPublicCatalog();
    if (!pub) return;
    try { localStorage.setItem("mc_pub", JSON.stringify(pub)); } catch (e) {}
    if (typeof fdb !== "undefined" && fdb) {
      try {
        await fdb.doc("catalogo/publico").set({ j: JSON.stringify(pub) });
        if (manual && typeof toast === "function") toast("Catálogo público sincronizado ✔");
      } catch (e) {
        console.warn("No se pudo sincronizar catalogo/publico (revisa las reglas de Firestore):", e);
        if (manual && typeof toast === "function") toast("⚠️ Revisa las reglas de Firestore para catalogo/publico");
      }
    } else if (manual && typeof toast === "function") {
      toast("Catálogo público guardado localmente ✔");
    }
  }
  window.syncPublicCatalog = syncPublicCatalog;

  // Envolver save() original para mantener catalogo/publico siempre al día
  if (typeof window.save === "function") {
    const _origSave = window.save;
    window.save = async function (...args) {
      const res = await _origSave.apply(this, args);
      syncPublicCatalog(false);
      return res;
    };
  }

  /* ---------- 2. Escucha en tiempo real de pedidos web (pedidos_web) ---------- */
  function startWebOrdersListener() {
    if (_webUnsub || typeof fdb === "undefined" || !fdb) return;
    try {
      _webUnsub = fdb.collection("pedidos_web").onSnapshot(snap => {
        const list = [];
        snap.forEach(doc => list.push({ _docId: doc.id, ...doc.data() }));
        list.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
        WEB_ORDERS = list;
        if (typeof render === "function" && S && edit === null && !/INPUT|TEXTAREA|SELECT/.test((document.activeElement || {}).tagName || "")) {
          render();
        }
      }, err => {
        console.warn("Escucha de pedidos_web pausada:", err.message || err);
      });
    } catch (e) {}
  }

  if (typeof fau !== "undefined" && fau) {
    fau.onAuthStateChanged(u => {
      if (u) startWebOrdersListener();
      else if (_webUnsub) { _webUnsub(); _webUnsub = null; WEB_ORDERS = []; }
    });
  }

  /* ---------- 3. Acciones sobre Pedidos Web recibidos ---------- */
  window.acceptWebOrder = async function (docId) {
    const wo = WEB_ORDERS.find(x => x._docId === docId);
    if (!wo || !S) return;

    const clName = (wo.clientName || "Clienta Web").trim();
    const clPhone = (wo.clientPhone || "").trim();

    // Crear o actualizar clienta
    S.cli = S.cli || [];
    let cl = S.cli.find(c => c.name.toLowerCase() === clName.toLowerCase());
    if (!cl) {
      S.cli.push({ id: uid2(), name: clName, phone: clPhone, note: "Registrada desde catálogo web" });
    } else if (clPhone && !cl.phone) {
      cl.phone = clPhone;
    }

    // Pasar cada ítem a S.orders
    S.orders = S.orders || [];
    const extraNote = [
      "Web #" + (wo.code || ""),
      wo.delivery || "",
      wo.address || "",
      wo.note || ""
    ].filter(Boolean).join(" · ");

    (wo.items || []).forEach(it => {
      S.orders.push({
        id: uid2(),
        pid: it.pid || "",
        name: it.name,
        qty: Math.max(1, Number(it.qty) || 1),
        cl: clName,
        price: Number(it.price) || 0,
        st: "por pedir",
        date: wo.date || today(),
        note: [it.attrs, extraNote].filter(Boolean).join(" — "),
        abonos: []
      });
    });

    if (typeof fdb !== "undefined" && fdb) {
      try { await fdb.doc("pedidos_web/" + docId).update({ status: "aceptado" }); } catch (e) {}
    }

    msg = `Pedido #${wo.code || ""} pasado a ${clName} ✔`;
    save();
    if (typeof openClientOrders === "function") {
      SHOW_WEB_TAB = false;
      openClientOrders(clName);
    } else {
      render();
    }
  };

  window.archiveWebOrder = async function (docId) {
    if (!confirm("¿Archivar este pedido web sin pasarlo a Pedidos?")) return;
    if (typeof fdb !== "undefined" && fdb) {
      try {
        await fdb.doc("pedidos_web/" + docId).update({ status: "archivado" });
        if (typeof toast === "function") toast("Pedido web archivado");
      } catch (e) {
        if (typeof toast === "function") toast("No se pudo archivar");
      }
    }
  };

  window.toggleWebOrdersTab = function (on) {
    SHOW_WEB_TAB = Boolean(on);
    render();
  };

  function renderWebOrdersPanel() {
    const nuevos = WEB_ORDERS.filter(o => o.status === "nuevo");
    const hist = WEB_ORDERS.filter(o => o.status !== "nuevo").slice(0, 15);

    return `
      <div class="card card-soft">
        <div class="row" style="flex-wrap:wrap">
          <div>
            <b>🌐 Pedidos recibidos desde el Catálogo Público</b>
            <div class="mu">Cuando alguien arma su carrito en <code>catalogo.html</code> y pulsa «Enviar pedido», aparece aquí.</div>
          </div>
          <a class="b" target="_blank" href="catalogo.html">↗ Abrir catálogo</a>
        </div>
      </div>

      ${nuevos.length ? nuevos.map(wo => `
        <div class="card">
          <div class="row" style="align-items:flex-start;flex-wrap:wrap">
            <div>
              <span class="st-badge st-pend">🌐 Nuevo · #${esc(wo.code || "WEB")}</span>
              <div style="font-size:1.15rem;font-weight:700;margin-top:4px">👩 ${esc(wo.clientName || "Sin nombre")}</div>
              <div class="mu">${esc(wo.date || "")} · ${esc(wo.delivery || "")}${wo.address ? " (" + esc(wo.address) + ")" : ""}</div>
              ${wo.note ? `<div class="mu">📝 ${esc(wo.note)}</div>` : ""}
            </div>
            <div class="big" style="font-size:1.45rem">${money(wo.total || 0)}</div>
          </div>

          <div style="margin:10px 0;padding:8px 10px;background:var(--surface-soft);border-radius:10px">
            ${(wo.items || []).map(it => `
              <div class="row" style="padding:3px 0">
                <span><b>${esc(it.name)}</b> ${it.attrs ? `<span class="mu">(${esc(it.attrs)})</span>` : ""} ×${it.qty}</span>
                <b>${money((Number(it.qty) || 1) * (Number(it.price) || 0))}</b>
              </div>`).join("")}
          </div>

          <div class="r">
            <button onclick="acceptWebOrder('${esc(wo._docId)}')">✔ Aceptar y pasar a Pedidos</button>
            ${wo.clientPhone ? `<a class="b" target="_blank" href="${wa(wo.clientPhone, `Hola ${wo.clientName} 🌸, recibimos tu pedido #${wo.code} en Naly Beauty por ${money(wo.total)}. ¡Te confirmamos en un momento!`)}">💬 WhatsApp</a>` : ""}
            <button class="d f" onclick="archiveWebOrder('${esc(wo._docId)}')" aria-label="Archivar">✕</button>
          </div>
        </div>
      `).join("") : `
        <div class="empty-state">
          <div class="es-ic">🌐</div>
          <b>No hay pedidos web pendientes</b>
          <p class="mu">Comparte el enlace de tu catálogo público para empezar a recibir pedidos directos aquí.</p>
          <button class="s" onclick="copyCatalogLink()">📋 Copiar enlace del catálogo</button>
        </div>`}

      ${hist.length ? `
        <details class="card">
          <summary><b>Historial de pedidos web (${hist.length})</b></summary>
          ${hist.map(wo => `
            <div class="abono-row">
              <span><b>#${esc(wo.code || "")}</b> · ${esc(wo.clientName || "")} <span class="mu">(${esc(wo.date || "")} · ${esc(wo.status || "")})</span></span>
              <b>${money(wo.total || 0)}</b>
            </div>`).join("")}
        </details>` : ""}`;
  }

  // Envolver vPed() para añadir el acceso a Pedidos Web sin romper pedidos.js
  if (typeof window.vPed === "function") {
    const _origVPed = window.vPed;
    window.vPed = function () {
      const nuevosCount = WEB_ORDERS.filter(o => o.status === "nuevo").length;
      const webBanner = `
        <div class="r" style="margin:6px 0 10px">
          <button class="${SHOW_WEB_TAB ? "" : "s"}" onclick="toggleWebOrdersTab(${!SHOW_WEB_TAB})">
            🌐 Pedidos Web ${nuevosCount ? `<span class="sb-badge" style="margin-left:6px;background:var(--ac);color:var(--on)">${nuevosCount}</span>` : ""}
          </button>
          <a class="b f" target="_blank" href="catalogo.html">🛍️ Ver catálogo público</a>
        </div>`;

      if (SHOW_WEB_TAB) {
        return `<h2>Pedidos y abonos</h2>` +
          `<div class="r" style="margin-bottom:10px">
             <button class="s" onclick="toggleWebOrdersTab(false)">← Volver a Pedidos y Consolidado</button>
           </div>` +
          renderWebOrdersPanel();
      }
      return webBanner + _origVPed();
    };
  }

  /* ---------- 4. Configuración del Catálogo Público en Pantalla / Ajustes ---------- */
  window.saveCatalogCfg = function () {
    if (!S) return;
    S.cfg = S.cfg || {};
    S.cfg.whatsapp = ($("#cfg_wa")?.value || "").trim();
    S.cfg.banner = ($("#cfg_bn")?.value || "").trim();
    save();
    syncPublicCatalog(true);
  };

  window.copyCatalogLink = function () {
    const url = new URL("catalogo.html", location.href).href;
    (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject())
      .then(() => typeof toast === "function" && toast("Enlace del catálogo copiado ✔"))
      .catch(() => prompt("Copia el enlace de tu catálogo público:", url));
  };

  if (typeof window.vAj === "function") {
    const _origVAj = window.vAj;
    window.vAj = function () {
      const cfg = (S && S.cfg) || {};
      const catCard = `
        <div class="card">
          <h3>🌐 Catálogo público (Tienda Online)</h3>
          <p class="mu" style="margin-top:0">Cualquier persona puede abrir tu catálogo sin iniciar sesión, filtrar productos y enviarte pedidos.</p>
          <label class="mu" for="cfg_wa">WhatsApp de recepción de pedidos (9 dígitos)</label>
          <input id="cfg_wa" type="tel" placeholder="Ej. 987654321" value="${esc(cfg.whatsapp || "")}">
          <label class="mu" for="cfg_bn">Mensaje superior del catálogo (banner)</label>
          <input id="cfg_bn" placeholder="✨ Envíos y recojo · Pide aquí o por WhatsApp" value="${esc(cfg.banner || "")}">
          <div class="r" style="margin-top:8px">
            <button onclick="saveCatalogCfg()">💾 Guardar y sincronizar</button>
            <button class="s" onclick="copyCatalogLink()">📋 Copiar enlace</button>
            <a class="b" target="_blank" href="catalogo.html">↗ Abrir catálogo</a>
          </div>
        </div>`;
      return _origVAj() + catCard;
    };
    // VIEWS guarda una referencia directa a vAj: hay que actualizarla para que la tarjeta se vea
    if (typeof VIEWS !== "undefined") VIEWS.aj = window.vAj;
  }

  /* ---------- 5. Campo opcional "Precio antes / oferta" en Editor de Producto ---------- */
  if (typeof window.vEdit === "function") {
    const _origVEdit = window.vEdit;
    window.vEdit = function () {
      let html = _origVEdit();
      const p = (edit && edit.id) ? edit : (typeof edit === "string" ? ps(edit) : {});
      const oldVal = (p && p.oldPrice) ? p.oldPrice : "";
      const offerField = `<div style="margin:6px 0">
        <label class="mu" for="e_oldPrice">🔥 Precio antes / tachado S/ (opcional, para mostrar como Oferta en catálogo)</label>
        <input type="number" step="0.1" id="e_oldPrice" value="${esc(oldVal)}" placeholder="Ej. si vendes a 75 y antes costaba 95, pon 95">
      </div>`;
      // Insertar justo después de la fila de Precio venta / Costo
      const marker = '<div id=olf';
      if (html.includes(marker)) {
        html = html.replace(marker, offerField + marker);
      }
      return html;
    };
  }

  if (typeof window.saveP === "function") {
    const _origSaveP = window.saveP;
    window.saveP = function () {
      const oldEl = document.getElementById("e_oldPrice");
      const oldVal = oldEl ? (parseFloat(oldEl.value) || 0) : 0;
      const targetId = (edit && edit.id !== undefined) ? edit.id : (typeof edit === "string" && ps(edit) ? edit : null);
      const prevLen = (S && S.prods) ? S.prods.length : 0;

      _origSaveP();

      if (!S || !S.prods) return;
      let prod = targetId ? ps(targetId) : (S.prods.length > prevLen ? S.prods[S.prods.length - 1] : null);
      if (prod) {
        prod.oldPrice = oldVal > 0 ? oldVal : 0;
        save();
      }
    };
  }
})();
