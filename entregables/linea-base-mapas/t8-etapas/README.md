# T8 · Cuánto tarda cada etapa de la carga del mapa 3D

Medido el 13-dic-2026 en este PC (4 núcleos, GTX 750 Ti, con la captura de TRADINGBOT corriendo), con la compilación
de **producción** (`npm run build`) servida en `127.0.0.1:4281` y Chromium sin interfaz a 1600 × 900. Se hicieron
3 vueltas, cada una con una carga **en frío** (perfil vacío; en la primera, además, el servidor recién arrancado) y otra
**en caliente** (misma pestaña, caché HTTP llena, datos revalidados con 304). Datos crudos: `medidas-local.json`.

## Cómo se mide

- `src/app/features/mapa3d/utils/medir-carga.ts`: una marca `performance.mark('mapa3d:…')` al terminar cada etapa y un
  `performance.measure` por etapa (se ven en DevTools › Rendimiento). Cuesta microsegundos y no toca la escena.
- En `mapa3d.component.ts` solo hay llamadas de una línea junto a cada `avanzar()` (más `inicio`, `datos`, `listo` y
  `primerCuadro`). En `calzada-hilo.ts`, marcas al copiar los datos al hilo y al recibir las mallas.
- **Con `?perf`** (`/mapa3d?perf`): tabla en la consola (grupo «[mapa3d] carga»: etapas, descargas por archivo con su
  tiempo de red, momento en que cada fuente quedó convertida, hilo de calzada), un panel abajo a la izquierda durante
  60 s y el objeto `window.__cargaMapa3d`. **Sin `?perf`** no aparece nada (comprobado: ni panel ni resumen; la marca
  `mapa3d:listo` queda para quien perfile).
- Repetir: `medir_etapas.py` (cabecera del archivo), por la cola de TRADINGBOT, `--min-ram-mb 3500`. Pico 2,4 GB.

## Métricas del plan

| Métrica | Antes (auditoría, recuaapp.com) | Ahora (build de producción local) | Meta |
|---|---|---|---|
| `listo`: hasta que se quita el cargador | 22,3 s | **21,1 s** (mediana de 6; frío 21,0 · caliente 21,2; rango 21,0–23,3) | 10 s |
| `primer`: hasta el primer cuadro dibujado | 22,3 s (supuesto igual a `listo`) | **24,5 s** (frío 24,6 · caliente 22,5; rango 22,4–26,1) | 6 s |

Ojo con dos cosas:

1. **El primer cuadro llega ~2,5 s después de quitar el cargador** (1,3–3,6 s). Entre `listo` y el primer cuadro el
   lienzo aún no se ha dibujado: el primer `render` compila los sombreadores (~40 programas) y pinta el mapa de sombras.
   La auditoría suponía que `primer` = `listo`; en realidad es mayor.
2. Aquí la red es local: las descargas toman 0,4 s. En recuaapp.com la última descarga llegó a los 11,9 s (auditoría),
   así que en producción real `listo` ≈ lo de aquí + lo que tarde la red en traer ~7,3 MB. La construcción (~19,7 s)
   no depende de la red y es lo que domina en este PC.

Desglose de la mediana: **1,4 s** hasta que el componente arranca (JS y Angular; 1,0 s en caliente) · **0,4 s**
descargas · **19,7 s** construir · **2,5 s** primer cuadro.

## Etapas, de mayor a menor (mediana de 6 cargas)

| # | Etapa | s | rango | % hasta el primer cuadro |
|---|---|---|---|---|
| 1 | **cauces** (`construirCauces`) | **4,30** | 4,07–4,73 | 19 % |
| 2 | primer cuadro (tras construir: sombreadores y sombras) | 2,46 | 1,26–3,58 | 11 % |
| 3 | edificios: quitar industrias (`sinIndustrias`) | 2,29 | 2,17–2,41 | 10 % |
| 4 | árboles de jardín y de calle | 2,14 | 2,04–3,16 | 9 % |
| 5 | vegetación (`construirVegetacion`) | 1,74 | 1,63–2,02 | 8 % |
| 6 | edificios (tandas) | 1,65 | 1,59–2,03 | 7 % |
| 7 | equipamientos (ubicar) y nivelar plazas | 1,50 | 1,48–1,63 | 7 % |
| 8 | terreno (`construir`) y envío al hilo de calzada | 1,33 | 1,24–1,47 | 6 % |
| 9 | calzada (espera del hilo y mallas) | 1,23 | 1,13–1,50 | 5 % |
| 10 | vías | 1,20 | 1,16–1,36 | 5 % |
| 11 | jardines, cercas, piscinas, canchas | 0,78 | 0,75–0,88 | 3 % |
| 12 | estructuras viales, puentes, señales, tráfico | 0,52 | 0,46–0,60 | 2 % |
| 13 | descargas (red local + convertir JSON) | 0,37 | 0,33–0,42 | 2 % |
| 14 | rasante e industrias (ubicar) | 0,31 | 0,29–0,40 | 1 % |
| 15 | industrias y equipamientos (modelos) | 0,27 | 0,26–0,38 | 1 % |
| 16 | estado vial (vías sin pavimentar) | 0,22 | 0,21–0,33 | 1 % |
| 17 | tanques, infraestructura, pines | 0,12 | 0,08–0,16 | 1 % |
| 18 | preparar (foto, cantera) | 0,01 | — | 0 % |

**Hilo de calzada:** copiar rasante y calzada al hilo cuesta 28 ms en el hilo principal; el hilo responde a los 9–11 s
de entrar al mapa, mucho antes de que se necesiten (~19 s). La etapa «calzada» (1,2 s) es armar las mallas en el hilo
principal, no esperar al hilo.

**Descarga frente a procesamiento:** en local, todas las fuentes quedan descargadas y convertidas a los 0,33–0,42 s
(rasante 4,9 MB y calzada 3,4 MB sin comprimir, ~0,2 s de red cada una). El procesamiento es el 97 % del tiempo.

## Qué atacar primero en F3

1. **Cauces (4,3 s, nueva tarea).** Es la etapa más pesada con un archivo de solo 96 KB, y corre de un solo tirón sin
   `ceder()`: congela la página 4 s. Lo probable es `apartarDeVias` (cada punto del agua contra las vías) y
   `drapearCinta` sobre una línea densificada; dos marcas más dentro de `construirCauces` lo confirman. Arreglo:
   precalcular el cauce ya apartado y densificado en el script que genera `cauces-49.json`, o un índice espacial de
   las vías. Ganancia esperada: 3–4 s.
2. **T10 (dibujar terreno y vías antes de terminar).** Terreno y vías están listos a ~4,7 s de entrar al mapa (~6 s de
   abrir la página); hoy no se ven hasta ~24,5 s. Es lo que más mueve la métrica `primer` (meta 6 s). Incluir aquí
   compilar los sombreadores durante la carga (`renderer.compileAsync`), para quitar los ~2,5 s entre el cargador y el
   primer cuadro.
3. **Quitar industrias del catastro (2,3 s, nueva tarea).** Decide, edificio por edificio, si choca con vías, fábricas,
   tanques o equipamientos; el resultado solo depende de los datos, así que puede salir precalculado en
   `catastro-ordenado-49.json` (o, al menos, con un índice espacial).
4. **Árboles y vegetación (3,9 s juntos).** Candidatos a un hilo propio como la calzada, o a dejarlos para después del
   primer cuadro dentro de T10.
5. **T9 (rasante y calzada en binario): después.** En este PC no acorta la construcción: convertir el JSON cabe en los
   0,4 s de descargas y el hilo ya responde con 8 s de holgura. Su valor está en la red y la memoria (8,3 MB de los 17,4 MB que
   se descargan, sin comprimir): conviene para teléfonos y conexiones lentas (F5), no como primer paso para bajar `listo` aquí.

Con 1 + 3 (≈6 s) y 4 en segundo plano, `listo` bajaría de 21 s a unos 13–15 s; T10 lleva `primer` a ~6 s.
