# T20, T21 y T22 (F7) · Accesibilidad, sombras y consola del mapa 3D

Rama `claude/t20-22-accesibilidad-6b503e`. Archivos: `src/app/features/mapa3d/pages/mapa3d/mapa3d.component.ts`
(plantilla y estilos van dentro del mismo `.ts`) y `src/app/features/mapa3d/pages/catalogo-edificios/catalogo-edificios.component.ts`.

## T20 · Accesibilidad (Res. 1519 de 2020, WCAG 2.1 AA)

**Lienzo con nombre y foco.** El contenedor del lienzo WebGL lleva `role="application"`,
`aria-label="Mapa 3D de Girardota"`, `tabindex="0"` y `aria-describedby` con un texto solo para lectores de pantalla que
explica los controles (flechas o W A S D desplazan, Shift va más rápido, «Lista de lugares» para abrir fichas sin ratón,
Escape cierra la ficha). Con el foco del teclado se ve un contorno ámbar (`#E0B33A`, el mismo de la salida de conducción).
Se eligió `application` porque, con el foco, el lienzo toma las flechas para mover la cámara.

**Botón «Lista de lugares».** Botón redondo arriba a la izquierda, gemelo del de ayuda (en móvil, junto al de ayuda, porque
la leyenda ocupa la izquierda). Con `aria-expanded` y `aria-controls`. Al abrirse despliega un panel plegable
(`<nav aria-labelledby>`), que no tapa el mapa mientras está cerrado, con:

- un buscador con etiqueta visible («Buscar una vereda o un lugar»), sin distinguir tildes ni mayúsculas, y un aviso
  `role="status"` con el número de resultados para el lector de pantalla;
- grupos plegables (`<details>`): **Veredas y zonas** (las 26 piezas del municipio, abierto por defecto) y, en orden
  alfabético, las categorías de equipamientos, servicios públicos e industrias, con el mismo glifo y color de la leyenda.
  Son exactamente los pines que hoy abren ficha en el 3D (equipamientos, servicios e industrias).

Cada renglón es un `<button>`: abre **la misma ficha** que el clic en el 3D (la vereda con `elegir`, el lugar con
`irAPin`, que enciende su capa si estaba apagada), **lleva la cámara al sitio** y pasa el foco a la ficha (`tabindex="-1"`
en las fichas, con contorno visible). Con una ficha abierta, la lista se acorta para no taparla; en móvil se oculta mientras
la ficha está abierta.

**Escape y retorno del foco.** Escape (en `document`) cierra, en este orden: el tutorial, la ficha de lugar (si estaba
dentro de una vereda vuelve a la de la vereda), la de industria/río/red, la de la vereda, la lista y la tarjeta de capa.
Al cerrarse una ficha (con Escape o con ×) el foco vuelve a donde estaba al abrirla —el renglón de la lista, el botón o el
lienzo—, salvo que el usuario ya lo haya puesto en otro sitio. La conducción y la elección de salida conservan su propio
Escape. Las flechas no desplazan el mapa mientras el foco está en la lista.

**Foco visible** en botones de la leyenda, zoom, modos, ayuda, lista y fichas (`:focus-visible`, contorno ámbar de 3 px).

Prueba hecha solo con teclado sobre el build de producción (servidor estático propio en el puerto 4272):

| Paso | Resultado |
|---|---|
| Árbol de accesibilidad | `application "Mapa 3D de Girardota"`; botón `Lista de lugares` con `aria-expanded` |
| Tab desde «Cómo se usa el mapa» | foco en «Lista de lugares», contorno ámbar |
| Enter | se abre la lista y el foco cae en el buscador |
| escribir `san andres` | 13 resultados (la vereda y sus lugares), anunciados en `role="status"` |
| Tab, Tab, Enter sobre «El Barro» | ficha de la vereda abierta y enfocada; la cámara vuela a El Barro |
| Escape | ficha cerrada; foco de vuelta en «El Barro» |
| buscar `colegio san andres`, Tab, Tab, **Espacio** | ficha del colegio abierta y enfocada, cámara sobre el colegio |

Capturas: `lista-foco-teclado.jpg` (lista abierta, foco en un renglón tras volver de la ficha) y `lista-ficha-lugar.jpg`
(ficha del colegio abierta desde la lista, con el foco).

## T21 · Sombras: `PCFSoftShadowMap` → `PCFShadowMap`

three r187 quitó `PCFSoftShadowMap`: al primer dibujo de sombras avisaba
(`THREE.WebGLShadowMap: PCFSoftShadowMap has been removed. Using PCFShadowMap instead.`) y cambiaba el tipo a
`PCFShadowMap`. Ahora se pide `PCFShadowMap` directamente en el mapa 3D y en el catálogo de edificios.

Comparación con dos builds de producción idénticos salvo esa línea, misma vista (colegio San Andrés, `?punto=…`):
`sombras-antes-pcfsoft.jpg` y `sombras-despues-pcf.jpg`. **Las sombras se ven iguales** (las dos usan el mismo filtro PCF;
la imagen «antes» quedó 9 px más baja por una barra de desplazamiento, por eso no se compara píxel a píxel). El aviso sale
en la consola del «antes» y no en la del «después».

Queda igual `src/app/features/plan/pages/pueblo/pueblo.component.ts:559`, que también usa `PCFSoftShadowMap` (fuera del
alcance de esta tarea).

## T22 · `console.info` en producción

Los cuatro `console.info` incondicionales del armado del mapa ahora solo salen con `isDevMode()`:
camperos de ruta, huella de equipamientos corrida para no tapar vías, equipamientos despejados de la calzada y fábricas
que no caben corriéndolas. Se dejan como estaban las salidas de medición: `[capas]` (con `?capas`), el resumen de carga
(con `?perf`, `utils/medir-carga.ts`) y el del precálculo de industrias (solo con `?precalcular=sin-industrias`, lo lee
`scripts/precalcular_sin_industrias.py`).

Consola del build de producción al cargar el mapa: sin `console.info` y sin el aviso de sombras. Solo queda el aviso de
Supabase sobre la opción `lock`, que ya estaba y no es de esta tarea.

## Build

`npm run build -- --output-path dist/t20-prod` por la cola de TRADINGBOT (`--min-ram-mb 2500`): pasa. Los avisos de
presupuesto de estilos (mapa 3D 45 kB, plan, responsables, inicio) ya estaban.

## Repetir

1. Por la cola: `npm run build -- --output-path dist/<nombre>` (la carpeta de la rama necesita `node_modules`: un enlace
   a la del repo principal).
2. Servir `dist/<nombre>/browser` con un servidor estático que devuelva `index.html` en las rutas de Angular, abrir
   `/girardota/mapa3d` y repetir la tabla de arriba solo con teclado.
