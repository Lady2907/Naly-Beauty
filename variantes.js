/* ==========================================================================
   NALY BEAUTY — Variantes de producto (módulo compartido: panel + catálogo)

   Regla: en el nombre, lo que va DESPUÉS del último guion es la variante
   (tono, talla, aroma…) y lo anterior es el producto.
     "Studio Look Glowy Stain Mate    - Blossom"  → producto "Studio Look Glowy Stain Mate", variante "Blossom"
     "Bolsa de regalo - M-Ancha"                   → producto "Bolsa de regalo", variante "M-Ancha"
   Solo se agrupan cuando hay 2 o más con el mismo producto en el mismo apartado.
   Un guion sin espacios ("M-Ancha", "200-C") no separa nada.

   Control manual (opcional, en Editar producto): "Producto base" y "Variante"
   (campos p.grp / p.vn). Si los llenas, mandan sobre el nombre.

   NO cambia ningún dato guardado: cada variante sigue siendo una fila del
   inventario (mismo código, stock, precio y venta), así el Excel cuadra 1 a 1.
   ========================================================================== */
(function (root) {
  const ws = s => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  const nz = s => ws(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  // Guion con espacio a un lado como mínimo (así "M-Ancha" o "200-C" no se parten)
  const SEP = /\s+-\s+|\s+-(?=\S)|(?<=\S)-\s+/g;

  // Marcas/líneas que van antes del guion pero NO son "un producto con tonos":
  // "Color Trend - Rímel Panther Power" y "Color Trend - Rímel Super Looong" son dos productos distintos.
  const NO_BASE = new Set(["color trend", "cyplay", "tododia", "avon care", "avon", "yanbal", "esika", "cyzone",
    "natura", "lbel", "l bel", "unique", "xuping", "una", "ya", "studio look"]);

  function split(name) {
    const s = String(name == null ? "" : name);
    let last = null;
    for (const m of s.matchAll(SEP)) last = m;
    if (!last) return null;
    const base = ws(s.slice(0, last.index)), v = ws(s.slice(last.index + last[0].length));
    if (!base || !v || !/[a-z0-9]/i.test(base)) return null;
    return { base, v };
  }

  /**
   * Agrupa una lista de productos [{id, sec, name, grp?, vn?}].
   * Devuelve { map: Map(id → {k, g, v}), groups: Map(k → [id, …] ordenados por variante) }
   * Solo incluye grupos con 2 o más variantes.
   */
  function group(prods) {
    const cand = new Map(); // k → [{id, g, v}]
    for (const p of prods || []) {
      if (!p || p.id == null) continue;
      let g = "", v = "";
      if (ws(p.grp)) {
        g = ws(p.grp);
        const sp = split(p.name);
        v = ws(p.vn) || (sp && nz(sp.base) === nz(g) ? sp.v : "") || ws(p.name);
      } else {
        const sp = split(p.name);
        if (!sp || NO_BASE.has(nz(sp.base))) continue;
        g = sp.base; v = ws(p.vn) || sp.v;
      }
      const k = String(p.sec || "") + "|" + nz(g);
      if (!cand.has(k)) cand.set(k, []);
      cand.get(k).push({ id: String(p.id), g, v });
    }
    const map = new Map(), groups = new Map();
    for (const [k, arr] of cand) {
      if (arr.length < 2) continue;
      arr.sort((a, b) => a.v.localeCompare(b.v, "es", { numeric: true, sensitivity: "base" }));
      const g = arr[0].g;
      groups.set(k, arr.map(x => x.id));
      arr.forEach(x => map.set(x.id, { k, g, v: x.v }));
    }
    return { map, groups };
  }

  root.NB_VAR = { ws, nz, split, group };
})(typeof window !== "undefined" ? window : globalThis);
