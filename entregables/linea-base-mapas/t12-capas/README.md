# T12 · Capas con nombre en el mapa 3D

Medido el 2026-12-13 en este PC (Chromium 1148 sin interfaz, 1600×900, GPU por ANGLE/D3D11), contra una compilación de
desarrollo de esta rama servida aparte. Todo por la cola de TRADINGBOT, un trabajo a la vez.

## Qué cambió

La escena ya no tiene ~6.100 objetos sueltos: tiene **33 grupos `THREE.Group` con nombre**, uno por capa, y cada malla,
línea, punto o sprite lleva un `name` (6.480 de 6.480; ninguno queda suelto en la raíz). Los grupos están en el origen y
sin `renderOrder`, así que el orden de dibujo, las posiciones, el descarte por cámara y las sombras son los de antes.

- `enCapa('capa/nombre de la malla', objeto)` cuelga el objeto del grupo de su capa y le pone nombre (las piezas internas
  sin nombre propio toman el de su malla). `grupoCapa('capa')` da el grupo, para los módulos que reciben un contenedor
  (agrupador de pines, balizas). En `mapa3d.component.ts` solo cambiaron las líneas que añadían a la escena
  (`this.escena.add(x)` → `this.enCapa('…', x)`), más los dos ayudantes y el resumen. No se tocó ningún `avanzar()`.
- `cambiarAnio()` quita edificios y fachadas con `removeFromParent()` (antes `escena.remove`, que ya no los encontraría).
- **`?capas`** en la dirección (`/mapa3d?capas`): 3 s después de construida la escena, la consola muestra una línea de
  totales y una tabla por capa. Desde la consola o un script se puede pedir otra vez en cualquier encuadre con
  `ng.getComponent(document.querySelector('app-mapa3d')).resumenCapas()`.

Columnas del resumen: `mallas`, `triangulos` (todo lo cargado; en las instanciadas, triángulos × instancias),
`trisAhora` y `llamadasAhora` (lo que la cámara actual dibuja: visible, en la capa 0 y dentro del cono de visión, con la
misma prueba del renderizador), `sombra` (de esas llamadas, las que además se dibujan en el mapa de sombras) y
`geometriaMB` (atributos e índices, cada búfer contado una vez aunque lo compartan varias mallas). Las llamadas son una
estimación: no cuentan el pase de sombras ni el de nubes (`cumulos-valle` dibuja en su propia escena, fuera de este
resumen).

### Capas

| Grupo | Qué tiene |
|---|---|
| terreno | teselas del relieve con la ortofoto, faldón, base de la maqueta y la malla de sombra del relieve |
| calzada | la unión de calzada del hilo aparte (principal y local) y los cruces de asfalto |
| aceras | aceras principal y local (o las cunetas ensanchadas si no hay rasante) |
| franjas | las cintas de carril con su textura de rayas (principal y local) |
| vías | senderos, sendas y escaleras, y las vías sin pavimentar con su cuneta |
| ríos · halos de ríos | orilla, agua, tramo soterrado, lagos y confluencias · halos y marcos de la capa «Ríos y quebradas» |
| puentes · estructuras viales · señalización | puentes sobre cauces · concreto de viaductos y pasos a desnivel · cebras, semáforos, postes y placas |
| edificios · fachadas · cercas · jardines | teselas del catastro y tejados de teja · fachadas, cercas y jardines por tesela |
| árboles | teselas cercana y lejana (instanciadas) y bloques lejanos de 3 km |
| equipamientos · industrias · tanques · cantera | los sitios especiales: parque, catedral, Comfama, peaje y demás equipamientos van en una sola malla; fábricas; tanques de agua; foso, lago y sombra de la cantera |
| piscinas · canchas · parcelas | |
| redes · redes de agua | líneas eléctricas, subestaciones e instalaciones de agua · redes subterráneas (modo subterráneo) |
| barrios · flujo vehicular | se construyen al primer toque de su botón |
| pines · auras · balizas · marcaciones | iconos y su agrupador · neón de equipamientos e industrias · señal de agenda · anillos, bordes de zona y halos de red |
| tráfico · gente · pájaros · avión · humo · vehículo | lo que se mueve (avión con su estela y su nube; vehículo = carro o avioneta al conducir) |
| cielo · luces · luces del pueblo | disco solar y niebla · luz hemisférica y sol · ventanas encendidas de noche |

## Tabla por capa

`capas.json` (de [`medir_capas.py`](medir_capas.py)). General = vista 3d-01, cercana = vista 3d-08 (catedral a nivel de
calle) de `scripts/linea_base/camaras.json`, de día, en modo foto. Ordenada por triángulos cargados. No aparecen las
capas que al abrir el mapa están vacías o sin construir (barrios, flujo vehicular, redes de agua, balizas, marcaciones).

| Capa | Mallas | Triángulos cargados (M) | Memoria de geometría (MB) | General: triángulos (M) · llamadas | Cercana: triángulos (M) · llamadas |
|---|---:|---:|---:|---:|---:|
| árboles | 3.642 | 35,15 | 13,6 | 1,59 · 168 | 5,12 · 322 |
| ríos | 65 | 2,00 | 52,4 | 2,00 · 45 | 2,00 · 15 |
| aceras | 2 | 1,86 | 45,8 | 1,86 · 2 | 1,86 · 2 |
| calzada | 4 | 1,60 | 37,2 | 1,60 · 4 | 1,60 · 4 |
| edificios | 215 | 1,26 | 65,5 | 1,06 · 144 | 0,69 · 58 |
| tráfico | 8 | 1,18 | 1,1 | 0,00 · 0 | 1,18 · 8 |
| terreno | 91 | 0,83 | 23,7 | 0,50 · 63 | 0,20 · 29 |
| fachadas | 1.196 | 0,66 | 64,0 | 0,00 · 0 | 0,05 · 9 |
| parcelas | 2 | 0,33 | 15,7 | 0,33 · 2 | 0,33 · 2 |
| franjas | 2 | 0,33 | 9,9 | 0,33 · 2 | 0,33 · 2 |
| cercas | 430 | 0,28 | 11,5 | 0,00 · 0 | 0,01 · 10 |
| cantera | 3 | 0,25 | 4,1 | 0,12 · 2 | 0,12 · 1 |
| jardines | 49 | 0,21 | 6,9 | 0,21 · 42 | 0,08 · 12 |
| auras | 4 | 0,19 | 0,1 | 0,00 · 0 | 0,00 · 0 |
| vías | 9 | 0,16 | 3,9 | 0,16 · 9 | 0,16 · 9 |
| redes | 295 | 0,10 | 1,5 | 0,00 · 0 | 0,00 · 0 |
| equipamientos | 1 | 0,07 | 7,8 | 0,07 · 1 | 0,07 · 1 |
| avión | 30 | 0,03 | 0,7 | 0,03 · 26 | 0,00 · 1 |
| estructuras viales | 1 | 0,02 | 2,2 | 0,02 · 1 | 0,02 · 1 |
| puentes | 3 | 0,02 | 0,8 | 0,02 · 3 | 0,02 · 3 |
| industrias | 1 | 0,01 | 1,5 | 0,01 · 1 | 0,01 · 1 |
| piscinas | 2 | 0,01 | 0,7 | 0,01 · 2 | 0,01 · 2 |
| tanques | 1 | 0,01 | 1,2 | 0,01 · 1 | 0,00 · 0 |
| pájaros | 88 | 0,00 | 0,0 | 0,00 · 88 | 0,00 · 0 |
| señalización | 11 | 0,00 | 0,1 | 0,00 · 11 | 0,00 · 4 |
| canchas | 3 | 0,00 | 0,1 | 0,00 · 3 | 0,00 · 3 |
| borde municipal | 2 | 0,00 | 0,0 | 0,00 · 0 | 0,00 · 0 |
| pines | 209 | 0,00 | 0,0 | 0,00 · 0 | 0,00 · 0 |
| cielo | 97 | 0,00 | 0,0 | 0,00 · 78 | 0,00 · 36 |
| halos de ríos | 9 | 0,00 | 5,7 | 0,00 · 0 | 0,00 · 0 |
| humo | 1 | 0,00 | 0,0 | 0,00 · 1 | 0,00 · 1 |
| gente | 4 | 0,00 | 0,5 | 0,00 · 0 | 0,11 · 4 |
| **Total** | **6.480** | **46,55** | **378** | **9,94 · 699** | **13,98 · 540** |

La vista general cuadra con la auditoría (10,4 M triángulos y ~640 llamadas, medidas con `renderer.info`, que incluye
sombras). Los pines, la gente y el tráfico de la vista general salen en 0 porque en modo foto los pines se ocultan y de
lejos la gente y los vehículos no se dibujan.

Al encender cada capa de la barra (prueba en `capas.json` › `barra`), en la vista general: halos de «Ríos y
quebradas» 0,86 M triángulos (9 llamadas); flujo vehicular 0,25 M (6); redes de agua del subterráneo 0,13 M (9); redes
de servicios 0,09 M (258); barrios 0,02 M (55).

## Qué atacar primero en F4

1. **T13 · Teselar aceras, calzada, franjas y ríos.** Aceras, calzada y franjas son 8 mallas que cubren el municipio
   entero (12,8 × 16,1 km), y en los ríos las cintas de orilla y agua también son de todo el municipio. Juntas suman
   5,8 M triángulos y 145 MB de geometría que se dibujan **completos en cualquier encuadre**. En la vista cercana son
   el 41 % de lo dibujado aunque casi todo quede detrás de la cámara. El cono de visión no las puede recortar porque cada
   cinta es una sola pieza. Partidas en teselas como el terreno, la vista cercana dibujaría una fracción, y quedan listas
   para el detalle por distancia. Por orden: aceras (1,86 M), calzada (1,60 M), ríos (2,00 M, sobre todo la orilla:
   1,14 M según la auditoría) y franjas (0,33 M). Las parcelas (0,33 M, 2 mallas) tienen el mismo problema.
2. **T14 · Detalle según distancia en árboles y tráfico.** De cerca los árboles suben a 5,1 M triángulos y 322
   llamadas (el 37 % de la vista cercana), y el tráfico a 1,18 M. Conviene acortar la distancia de la versión completa
   del árbol y dar al tráfico una versión simple.
3. **Llamadas de dibujo baratas de quitar.** Los 88 pájaros son 88 llamadas por 3.300 triángulos, y la niebla son 78
   sprites. Instanciados serían una o dos llamadas cada uno. Los edificios (144 llamadas en la general) y los jardines
   (42) se pueden unir en teselas más grandes de lejos.
4. **Memoria.** Edificios (65 MB) y fachadas (64 MB) son la mayor geometría después de las cintas. Los ríos pesan
   52 MB por solo 2 M triángulos, por sus atributos extra. Los halos de ríos guardan 5,7 MB aunque estén apagados.

## Comprobaciones

- **Aspecto:** [`capturas-antes/`](capturas-antes) (compilación de `main` en 409604ef, que tiene el mismo código del mapa)
  y [`capturas-despues/`](capturas-despues), vistas 3d-01, 3d-04 y 3d-08 con `capturar.py`. Píxeles que difieren en más
  de 16 niveles: 0,98 % en 3d-01, 0,69 % en 3d-04 y 0,11 % en 3d-08. Son las nubes, el agua animada del río, la gente y
  el avión, como en F2 (1,17 % y 0,08 %). El mapa se ve igual.
- **Barra de capas:** redes, barrios, tráfico, sistema hídrico, una categoría de pines y subterráneo encienden su capa y,
  al volver a tocarlos, la dejan en 0 (`capas.json` › `barra`). Siguen alternando el mismo grupo de antes
  (`grupoRedes`, `grupoBarrios`, `grupoFlujo`, `grupoSub`), que ahora vive dentro del grupo de su capa. Las demás
  diferencias de la prueba son el avión y los pájaros, que se mueven.
- **Liberar y fuga** (`f2-memoria/medir_memoria.py`, 3 vueltas, [`memoria.json`](memoria.json)): fuga por vuelta
  **+13,2 · +0,3 · −0,3 MB** de memoria JS (F2: +13,4 · −0,2 · −0,2). Fuera del mapa quedan los mismos 17 geometrías,
  12 materiales, 15 texturas, 3 mallas y 0 escenas que en F2. `liberar()` recorre los grupos y suelta todo. Reposo
  155,5 MB, pico de Chromium 3.281 MB.
- **Build:** `npm run build` (con el comprobador de licencias) pasa.

## Repetir

1. `ng build --configuration development --output-path dist/<nombre>` por la cola (`--min-ram-mb 2500`). Servir
   `dist/<nombre>/browser` con un servidor estático que devuelva `index.html` en las rutas de Angular, en un puerto que no
   sea el 4200.
2. Por la cola, `--min-ram-mb 3500`, con el venv de `scripts/linea_base`:
   `python -I entregables/linea-base-mapas/t12-capas/medir_capas.py --url http://localhost:<puerto> --salida <archivo>.json`
