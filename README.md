# Naly Beauty

Catálogo público + panel de gestión. Sitio estático (sin build) alojado en **GitHub Pages**;
la base de datos y el login siguen en **Firebase** (proyecto `naly-beauty`).

| Qué | Dirección |
|---|---|
| Catálogo para clientas | `/catalogo/` · `/tienda/` · `/catalogo.html` |
| Panel de la dueña | `/admin/` (o la raíz `/`) |

## Publicar / actualizar
1. Sube los cambios a la rama `main` (`git add . && git commit -m "cambios" && git push`).
2. En 1–2 minutos GitHub Pages actualiza el sitio. No hay nada que compilar.

## Configuración de Firebase (una sola vez)
- **Authentication → Settings → Authorized domains:** agrega `TU-USUARIO.github.io`
  (sin esto no se puede iniciar sesión en el panel).
- **Firestore → Rules:** pega el contenido de `firestore.rules` y publica.
- **Recomendado:** Google Cloud Console → APIs y servicios → Credenciales → tu API key →
  Restricciones de sitios web: `https://TU-USUARIO.github.io/*`.

## WhatsApp
Panel → Ajustes → Catálogo público → número (9 dígitos) → *Guardar y sincronizar*.

## Variantes (tonos, tallas)
- Si el nombre es `Producto - Tono` (lo que va **después del guion** es la variante), el panel y el catálogo
  las juntan solas en un único producto. Ejemplo: `Studio Look Glowy Stain Mate - Blossom`, `… - Burgundy`…
- **En el catálogo:** una tarjeta por producto con botones para elegir el tono (los agotados salen con borde
  punteado = «a pedido»). Cada tono se agrega al carrito por separado y el pedido sale con el tono elegido.
- **En el panel (Inventario):** una fila desplegable por producto con el stock total y, dentro, cada tono con su
  − / + de stock, código y precio. «➕ Nueva variante» crea otro tono ya con el nombre y precio del producto.
- **El Excel no cambia:** cada variante sigue siendo una fila (mismo código, stock, costo y precio), así que
  importar y exportar sigue cuadrando fila por fila. Arriba del inventario verás
  «876 filas del Excel = 788 productos (115 filas son variantes agrupadas)».
- Solo se agrupa cuando hay 2 o más con el mismo nombre base en el mismo apartado. Un guion pegado
  (`M-Ancha`, `200-C`) no separa nada. Marcas/líneas como «Color Trend» no se agrupan por sí solas.
- Para forzar un caso raro: Editar producto → «🎨 Variantes» → «Producto base» y «Variante»
  (también se pueden poner como columnas `Producto base` y `Variante` en el Excel).
- Al importar, los nombres con espacios de más («Mate    - Blossom») se reconocen igual que los ya guardados.
