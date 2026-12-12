/* Naly Beauty — Borrador automático de la venta en curso.
   Guarda carrito, cliente y «fiado» en este equipo cada vez que cambian, y los recupera
   si se cierra la pestaña, se recarga o se apaga el celular. Se borra solo al cobrar o vaciar. */
(() => {
  const KEY = "mc_draft_v1";
  let ready = false, timer = 0;

  const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } };
  const has = () => Array.isArray(CART) && CART.length > 0;
  const hm = ts => new Date(ts).toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });

  function paint(ts) {
    const chip = document.getElementById("dr-chip");
    if (chip) chip.textContent = has() ? "💾 Guardado automático " + hm(ts || Date.now()) : "";
    const n = has() ? CART.reduce((t, x) => t + x.qty, 0) : 0;
    document.querySelectorAll("[onclick=\"go('ven')\"]").forEach(b => {
      b.classList.toggle("has-draft", n > 0);
      if (n > 0) b.setAttribute("data-n", n); else b.removeAttribute("data-n");
    });
  }

  function write() {
    clearTimeout(timer);
    if (!ready) return;               // nunca pisar el borrador antes de recuperarlo
    const ts = Date.now();
    try {
      if (has()) localStorage.setItem(KEY, JSON.stringify({ cart: CART, cl: CL, db: DB, pg: PG, ts }));
      else localStorage.removeItem(KEY);
    } catch (e) {}
    paint(ts);
  }

  function restore() {
    const d = read();
    if (!d || !Array.isArray(d.cart) || has()) return;
    const ok = d.cart.filter(x => x && ps(x.pid) && ps(x.pid).stock > 0).map(x => ({
      pid: x.pid,
      qty: Math.max(1, Math.min(Math.floor(+x.qty) || 1, ps(x.pid).stock)),
      price: +x.price >= 0 ? +x.price : ps(x.pid).price
    }));
    if (!ok.length) { try { localStorage.removeItem(KEY); } catch (e) {} return; }
    CART = ok; CL = d.cl || ""; DB = d.db ? 1 : 0; PG = d.pg || "";
    setTimeout(() => toast("Recuperamos tu venta en curso (" + ok.length + (ok.length > 1 ? " productos" : " producto") + ") 💾"), 350);
  }

  const _render = render;
  render = function () {
    if (S) {
      if (!ready) { restore(); ready = true; }
      CART = CART.filter(x => ps(x.pid));      // si borraron un producto, sale del carrito
    }
    _render.apply(this, arguments);
    write();
  };

  // Cliente, precio y «fiado» no vuelven a dibujar la pantalla: se guardan al escribir
  ["input", "change"].forEach(ev => document.addEventListener(ev, e => {
    if (e.target.closest && e.target.closest("#ven-cart")) { clearTimeout(timer); timer = setTimeout(write, 300); }
  }));
  addEventListener("pagehide", write);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") write(); });
})();
