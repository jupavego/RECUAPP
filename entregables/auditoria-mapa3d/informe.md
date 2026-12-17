# Auditoría del mapa 3D de RECUAPP (Girardota)

**Fecha:** 2026-12-12 · **Alcance:** código (`src/app/features/mapa3d`), datos (`public/data/mapa3d`), scripts que los generan y medición en vivo (localhost:4200 y recuaapp.com).
**Equipo de medición:** este PC (4 núcleos, GTX 750 Ti, con la captura de TRADINGBOT corriendo). No se probó en un teléfono real.

## Resumen

El mapa está bien pensado en lo que más se nota: carga por tandas, la calzada se calcula en un hilo aparte, se pausa fuera de pantalla y la consulta a Supabase está bien acotada. Los riesgos están en tres frentes:

1. **Licencias:** la foto satelital del terreno es de uso no comercial, y algunas formas se trazaron sobre capturas de Google.
2. **Memoria:** consume mucha al cargar y no la suelta del todo al salir del mapa; en teléfonos de gama media puede cerrar la pestaña.
3. **Geometría:** unas pocas mallas de todo el municipio (aceras, calzada…) se dibujan completas en cada cuadro.

| # | Gravedad | Frente | Hallazgo |
|---|---|---|---|
| 1 | Alta | Datos / legal | La ortofoto (EOX s2cloudless) es CC BY-NC-SA: uso no comercial; hay formas trazadas sobre Google |
| 2 | Alta | Rendimiento | Pico de 1,2 a 3,1 GB de memoria al cargar; reposo ~720 MB; el mismo paquete en móvil |
| 3 | Alta | Código | La memoria crece cada vez que se sale y se vuelve al mapa (719 → 1.410 → 1.737 MB) |
| 4 | Media | Rendimiento | 10,4 M triángulos y ~640 llamadas por cuadro; 6 M vienen de mallas que nunca se descartan |
| 5 | Media | Rendimiento | En producción, listo a los 22 s; ~10 s construyendo después de descargar |
| 6 | Media | Experiencia | Sin aviso si el navegador pierde el WebGL (pantalla congelada) |
| 7 | Media | Rendimiento | Dibuja a 30 cuadros por segundo aunque nadie lo toque (batería) |
| 8 | Media | Arquitectura | Un componente de 12.147 líneas y 6.118 objetos sueltos en la escena, sin nombres |
| 9 | Media | Experiencia | El lienzo no es accesible por teclado ni lector de pantalla |
| 10 | Baja | Código | `PCFSoftShadowMap` ya no existe en three r187: el ajuste no tiene efecto |
| 11 | Baja | Seguridad | La CSP bloquea el script de analítica de Cloudflare (error en consola en producción) |
| 12 | Baja | Datos | Se despliegan 5,8 MB de catastro de respaldo que casi nunca se descargan |
| 13 | Baja | Datos | Varios supuestos no se le dicen al usuario (cebras, carriles del peaje, profundidad de la cantera, pisos) |
| 14 | Baja | Código | Mensajes de depuración (`console.info`) en producción |

---

## 1. Arquitectura

**Cómo funciona.** El mapa vive dentro de la portada larga (`inicio.component.html:86`, `@defer (on viewport)`). `ngAfterViewInit` (`mapa3d.component.ts:2590`) pide 28 fuentes en paralelo con `forkJoin`. Luego construye la escena por etapas y cede el hilo entre una y otra (`ceder()`, línea 2773), en este orden: terreno → rasante → industrias y equipamientos → vías → estado vial → cauces → estructuras, puentes, señales, pájaros, tráfico → industrias y equipamientos 3D → tanques, infraestructura, agua, pines, balizas → edificios por tandas → jardines, cercas, piscinas, canchas, parcelas → árboles → vegetación → calzada (del hilo aparte).

Las capas pesadas que se prenden a pedido se descargan aparte: barrios (línea 8265), tráfico (8370), redes de agua (8445) y el avión (9390, a los 5 s).

**Hallazgo 8 (media): todo vive en un solo archivo.**
- `mapa3d.component.ts` tiene 12.147 líneas: ~280 métodos, ~540 líneas de plantilla y ~540 de estilos en línea, 185 constantes de módulo y 56 tipos. Los 21 módulos de `utils/` suman otras ~6.000 líneas.
- La escena tiene 6.118 hijos directos y casi ninguna malla tiene nombre. Para esta auditoría hubo que atribuir los triángulos por campo del componente o por color, y 83 mallas quedaron como «sin dueño».

**Recomendación.**
- Separar por capa (terreno, vías y calzada, edificios, vegetación, agua, tráfico, señalización, fichas e interfaz), cada una con la misma interfaz `construir() / visible() / liberar()` y un `THREE.Group` con nombre.
- Así cada capa libera lo suyo (ver hallazgo 3) y se puede medir su costo.
- Se puede hacer por partes, una capa por commit, sin cambiar lo que se ve.

## 2. Datos y veracidad

**Inventario.**
- 37 archivos, 32 MB en disco.
- La carga inicial baja 7,3 MB comprimidos (Brotli) más 0,73 MB de JS.
- Los más pesados (sin comprimir): `rasante` 5,0 MB, `calzada` 3,5 MB, `catastro-ordenado` 3,4 MB, `jardines` 1,8 MB y la ortofoto 1,6 MB.
- `angular.json` ya excluye del despliegue los que no se usan (`edificios-*` y `red-vial-*`, 6,4 MB). Bien.

**Hallazgo 1 (alta): licencias de imagen.**
- La ortofoto sale de *Sentinel-2 cloudless 2020* de EOX, con licencia **CC BY-NC-SA 4.0**. El propio script lo advierte (`scripts/generar_ortofoto.py:4-6`): «sirve para prototipo; para producción hay que reemplazarla».
- RECUAPP ya se ofrece a alcaldías con propuesta económica, así que eso es uso comercial.
- El crédito en pantalla (`mapa3d.component.ts:1427`) dice «Sentinel-2 © EOX», sin la licencia ni el enlace que exige CC BY.
- Algunas formas se trazaron sobre capturas de Google Maps: cantera (`generar_cantera.py:11`), tanques (`generar_tanques.py:5`) y pines de turismo y transporte (`generar_puntos.py:147-157`). Los términos de Google prohíben derivar datos de sus imágenes.
- **Recomendación:**
  - Reemplazar la ortofoto por ortoimágenes del IGAC (datos abiertos), por la de la Alcaldía o del AMVA, o por Sentinel-2 procesado directamente de Copernicus (libre, sin el NC de EOX).
  - Volver a trazar la cantera y los tanques sobre esa imagen, y ubicar los pines con la ortofoto libre o en terreno.
  - Mientras tanto, completar el crédito: «Sentinel-2 cloudless 2020 © EOX IT Services, CC BY-NC-SA 4.0».

**Hallazgo 12 (baja): respaldos que se despliegan sin usarse.**
- `catastro-49.json` (2,8 MB) y `catastro-asentado-49.json` (3,0 MB) solo se piden si falla `catastro-ordenado` (líneas 2632-2634). Nunca se usan si el ordenado existe, pero se suben en cada despliegue.
- No es grave: no cuestan descarga al usuario.

**Hallazgo 13 (baja): supuestos sin rotular.**
- El tráfico dice «estimado» y las ubicaciones del PBOT dicen «aproximada». Bien.
- No se le dice al usuario que son supuestos: las cebras, los carriles del peaje El Trapiche, la profundidad de la cantera, los pisos tomados de «conocimiento local» (`aplicar_pisos_locales.py:14`) ni la ausencia de semáforos del Viaducto.
- **Recomendación:** una línea «Qué es medido y qué es supuesto» junto a los créditos. Ante una alcaldía, decirlo antes protege la credibilidad del resto.

**Antigüedad de los datos:** vías 28-oct, jardines y redes de agua 3-nov, tráfico 7-nov, relieve, rasante y calzada 3-dic, catastro 7-dic. Están al día entre sí: la calzada se valida contra la rasante (`calzada.cortes.length === rasante.v.length`, línea 2671).

## 3. Rendimiento (medido)

| Medida | Valor |
|---|---|
| Listo en producción (recuaapp.com, este PC) | 22,3 s desde que se abre la página |
| Última descarga de datos | 11,9 s; el resto (~10 s) es construcción en el hilo principal |
| Descarga | 7,3 MB de datos + 0,73 MB de JS (2,4 MB sin comprimir) + hilo de calzada 262 KB |
| Memoria JS en reposo | ~720 MB (1.028 MB en producción poco después de cargar) |
| Pico de memoria al cargar | 1,2 GB en escritorio; 3,1 GB medido en la emulación de móvil |
| Buffers de geometría | 384 MB únicos en 15.281 buffers; 6.051 geometrías, 563 materiales |
| Por cuadro (vista inicial) | 10,4 M triángulos, ~640 llamadas de dibujo, 40 programas de sombreado |
| Tiempo de un cuadro (745×768, GTX 750 Ti) | 24 ms de mediana (~40 cuadros por segundo como tope); las sombras no influyen porque no se recalculan |
| Fuera de pantalla | 0 cuadros en 4 s: la pausa funciona |

**Hallazgo 2 (alta): memoria en móvil.**
- No hay nivel de calidad por dispositivo: el teléfono descarga y construye lo mismo que el escritorio. Solo cambian la densidad de píxeles (máximo 2) y el suavizado (línea 2901).
- Con un pico de 1 a 3 GB, en Safari de iPhone y en Android de gama media la pestaña puede cerrarse sola.
- **Recomendación:** un perfil «ligero» cuando `navigator.deviceMemory ≤ 4` o el puntero es táctil:
  - sin árboles individuales ni cercas;
  - edificios sin fachadas detalladas;
  - calzada simplificada;
  - densidad de píxeles 1,5.
- Y mover a binario (`Float32Array` / `Int16Array` en `.bin`) la rasante y la calzada: pesan menos y no se convierten de texto a números en el hilo principal.

**Hallazgo 4 (media): mallas que nunca se descartan.**
- 83 mallas sueltas aportan 5,9 M de los 10,4 M de triángulos. Las mayores abarcan el municipio entero (12,8 × 16,1 km): 1,85 M (gris `b4b5b2`, aceras), 1,30 M (`55585d`, calzada), 1,14 M (`d3e2a6`), 0,86 M y 0,28 M (con textura) y 0,28 M (`3e4146`).
- Como cubren todo, nunca quedan fuera de cámara: se dibujan completas aunque se mire una sola vereda.
- **Recomendación:** partirlas en las mismas teselas que ya usa el terreno (`teselas`), para que se descarten y para darles un nivel de detalle por distancia.

**Hallazgo 5 (media): tiempo hasta ver el mapa.**
- 22 s en producción.
- El tutorial y los mensajes de carga («Estamos instalando el peaje El Trapiche») hacen llevadera la espera, pero en un teléfono será más.
- **Recomendaciones:**
  - Mostrar terreno y vías primero, y dibujar ya, antes de los edificios y la vegetación. Hoy el bucle no pinta hasta `construido = true` (línea 9989).
  - Los JSON se sirven con `Cache-Control: max-age=0, must-revalidate`, así que cada visita revalida 29 archivos. Con un sufijo de versión en el nombre podrían ser `immutable` y no costarían nada al volver.

**Hallazgo 7 (media): dibuja aunque nadie lo toque.**
- Con el mapa a la vista y sin interacción, sigue a 30 cuadros por segundo por las nubes, los autos y la gente (comentario en la línea 9995). En portátiles y teléfonos eso gasta batería y calienta.
- **Recomendación:** tras unos 20 s sin tocarlo, bajar a 10 cuadros por segundo o congelar.

**Lo que ya está bien:**
- la resolución baja sola al mover la cámara (`ajustarResolucion`, línea 9876);
- las sombras se recalculan solo cuando hace falta (`autoUpdate = false`);
- la calzada se calcula en un hilo aparte;
- la construcción va por tandas;
- el mapa se pausa fuera de pantalla.

## 4. Calidad de código y liberación de recursos

**Hallazgo 3 (alta): la memoria crece al salir y volver.**
- Medido en desarrollo: 719 MB → salir a /interactuemos y volver → 1.410 MB → otra vuelta → 1.737 MB.
- Fuera del mapa la memoria no bajó (1.412 MB, 8 s después de salir).
- La escena anterior sí se recolecta (lo comprobé con una referencia débil), así que lo que se retiene es otra cosa. Hay que confirmarlo con una instantánea de memoria en DevTools.
- Además, `liberar()` (líneas 10867-10915) suelta una lista fija de recursos y deja fuera `teselas`, `teselasArboles`, `bloquesArboles`, `calzadas`, `mallasEdificios`, `bordesHover`, `grupoBarrios`, `rios`, `puentesCauce`, la textura de los ríos y la de la ortofoto. Esas son las mallas más grandes.
- **Recomendación:**
  - Liberar de forma genérica: `escena.traverse` y `dispose()` de cada geometría, material y textura, más `renderer.forceContextLoss()`. Así ninguna capa nueva se queda fuera de la lista.
  - Tomar dos instantáneas de memoria (antes y después de una vuelta) para encontrar quién retiene los ~350 MB.

**Hallazgo 10 (baja):** `THREE.PCFSoftShadowMap` se eliminó en three r187; el aviso sale en consola y se usa `PCFShadowMap` (`mapa3d.component.ts:2908`, `catalogo-edificios.component.ts:118`). Hay que cambiarlo a `PCFShadowMap` o `VSMShadowMap` para que el código diga lo que pasa.

**Hallazgo 14 (baja):** 5 `console.info` de depuración llegan a producción («equipamientos despejados de la calzada: 30», «camperos de ruta…»). Conviene envolverlos en `isDevMode()`.

**Bien:**
- no hay `any` ni `@ts-ignore`;
- los escuchadores de `window` se quitan en `onDestroy`;
- los observadores se desconectan;
- el hilo de calzada se cierra al terminar y al salir.

Los avisos `NG0956` de la consola vienen de la portada (`inicio.component.html:23,43`, un truco intencional para reiniciar animaciones), no del mapa.

## 5. Seguridad y costos

- **Supabase:** el mapa hace una sola llamada, `agenda_por_espacio` (`agenda-espacios.service.ts:51`), guardada 5 min. La función (`026_agenda_por_espacio.sql`) devuelve solo actividades `publicada`, limita a 10 por espacio, fija `search_path` y da `GRANT` explícito a anon y authenticated. Bien hecha.
- **Inyección:** no hay `innerHTML`, `eval` ni `bypassSecurityTrust` en el mapa. Los textos de la base se muestran con interpolación de Angular o se dibujan en un canvas. Sin riesgo.
- **Claves:** el mapa 3D no usa Google Maps ni ninguna clave. El mapa 2D está pausado hasta que el usuario lo pide, así que no gasta cargas.
- **Hallazgo 11 (baja):** en producción, la CSP (`vercel.json` y `public/_headers`) bloquea `static.cloudflareinsights.com/beacon.min.js`. La analítica de Cloudflare no está midiendo nada y deja un error en consola. Hay que apagarla en Cloudflare o añadir el dominio a `script-src` y `cloudflareinsights.com` a `connect-src`.
- **Costos de ancho de banda:** ~8 MB por primera visita. Con los 100 GB del plan gratuito de Vercel caben unas 12.000 primeras visitas al mes. Las visitas repetidas solo revalidan (respuestas 304), lo cual es barato.

## 6. Experiencia de uso

- **Móvil (375×812):** se ve bien. La leyenda es una fila que se desliza y los controles empiezan plegados. Los 26 botones miden 36×36 px: cumplen el mínimo AA (24 px), pero quedan por debajo de los 44 px recomendados para el dedo.
- **Primera visita en móvil:** el tutorial y el aviso de privacidad aparecen a la vez, uno encima del otro. Convendría esperar a que se acepte el aviso antes de abrir el tutorial.
- **Hallazgo 6 (media):** no se maneja `webglcontextlost`. Si el teléfono se queda sin memoria (hallazgo 2), el mapa se congela en negro sin explicación. Hay que escuchar el evento y mostrar «El mapa se cerró por falta de memoria · Volver a cargar» (y en el perfil ligero, si ya se activó).
- **Hallazgo 9 (media): accesibilidad.**
  - El lienzo no tiene `role` ni `aria-label` y no es enfocable. Las teclas WASD escuchan en `window`.
  - Lo que cuenta el mapa (fichas de veredas, lugares, ríos) solo se abre con clic sobre el 3D.
  - Los botones de capas sí tienen nombre y `aria-pressed` (25 de 26). Se respeta `prefers-reduced-motion`.
  - **Recomendación:** `role="application"` y `aria-label` en el lienzo, más una lista de veredas y lugares navegable con teclado que abra las mismas fichas.

## Orden sugerido

1. **Licencias:** reemplazar la ortofoto y volver a trazar lo derivado de Google (hallazgo 1). Es lo único que puede costar un problema fuera de la técnica.
2. **Memoria:** liberación genérica, instantánea de memoria y aviso de contexto perdido (hallazgos 3 y 6).
3. **Perfil ligero para móvil** y rasante y calzada en binario (hallazgo 2).
4. **Partir en teselas** las mallas de todo el municipio (hallazgo 4); dibujar antes de terminar de construir (hallazgo 5).
5. **Extraer capas** del componente, una por commit (hallazgo 8).
6. **Lo menor:** sombras, `console.info`, CSP de Cloudflare, nota de supuestos, accesibilidad.

## Límites de esta auditoría

- Las cifras de memoria y de cuadros salen de este PC, con la captura de TRADINGBOT corriendo y en modo desarrollo, salvo las marcadas como producción.
- No se pudieron medir los cuadros por segundo reales porque el panel del navegador estaba oculto. Se midió el tiempo de dibujar un cuadro de forma directa.
- No se tomó la instantánea de memoria (requiere DevTools), y no se probó en un teléfono real.
- No se corrió ningún script de regeneración de datos ni se cambió nada del mapa.
