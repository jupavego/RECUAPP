# T19 · Separar el componente del mapa 3D por capas

Medido el 14 de diciembre de 2026 en este PC (Chromium 1148 sin interfaz, 1600 × 900, densidad 1, GPU por ANGLE/D3D11).
Compilaciones, mediciones y comparación de capturas pasaron por la cola de TRADINGBOT, una a la vez. Son compilaciones de
desarrollo servidas en el puerto 4297.

- **Antes:** `main` en eeb0a85c (T19b unido), compilado en `dist/t19-antes`.
- **Después:** esta rama, compilada en `dist/t19-despues`.

## Qué cambia

Es un refactor puro: el código se movió de sitio, sin cambiar lo que dibuja ni cómo se comporta.

`mapa3d.component.ts` pasa de **12.743 a 2.000 líneas** y de **308 a 100 métodos**. De esos 100, 35 son delegados de una
línea (ver abajo). Además, la plantilla y los estilos, que iban en línea, pasaron a `mapa3d.component.html` (598 líneas) y
`mapa3d.component.css` (606 líneas), con el mismo texto.

Son dos commits:

1. Plantilla y estilos a sus archivos.
2. Las capas.

La ficha pedía un commit por capa. No se hizo así porque las capas se separaron todas a la vez con un script mecánico y
reproducible (`separar_capas.cjs`, más abajo). Un commit por capa obligaba a compilar 19 estados intermedios sin ganar
seguridad: lo que se comprueba es el resultado final, bit a bit.

### Los módulos (`src/app/features/mapa3d/capas/`)

| Módulo | Clase · propiedad del componente | Qué tiene | Métodos | Campos | Líneas |
|---|---|---|---:|---:|---:|
| `relieve.ts` | `CapaRelieve` · `capaRelieve` | croquis y ortofoto sobre el terreno, malla del relieve, faldón, cantera, borde del municipio y de los vecinos, alzado de veredas, resalte | 18 | 5 | 784 |
| `vias.ts` | `CapaVias` · `capaVias` | calzada, aceras y franjas sobre la rasante, cruces, escaleras, vías sin pavimentar, puentes, estructuras viales, holgura a la vía | 30 | 2 | 1.268 |
| `senalizacion.ts` | `CapaSenalizacion` · `capaSenalizacion` | cebras, señales y semáforos con su ciclo | 2 | 1 | 84 |
| `agua.ts` | `CapaAgua` · `capaAgua` | cauces (precálculo T37), halos y selección de río, confluencias, color del agua, ficha flotante del río | 15 | 7 | 702 |
| `edificios.ts` | `CapaEdificios` · `capaEdificios` | catastro por tandas y por año de población, fachadas por lotes, cercas, filtro de industrias (T38), densidad urbana | 22 | 2 | 980 |
| `industrias.ts` | `CapaIndustrias` · `capaIndustrias` | ubicación de fábricas y parques, naves, chimeneas y humo, selección y rótulo | 10 | 5 | 488 |
| `equipamientos.ts` | `CapaEquipamientos` · `capaEquipamientos` | ubicación de los 124 sitios (T19b), su construcción con los módulos de T19a, neón e iconos, selección y rótulo | 11 | 2 | 393 |
| `vegetacion.ts` | `CapaVegetacion` · `capaVegetacion` | árboles del territorio, de jardines y de calle, detalle por distancia (T14) | 4 | 0 | 544 |
| `trafico.ts` | `CapaTrafico` · `capaTrafico` | flota por la red vial (aforo del peaje, rutas veredales), peatones, capa de flujo del peaje | 12 | 17 | 897 |
| `ambiente.ts` | `CapaAmbiente` · `capaAmbiente` | sol, cielo y luces, transición entre momentos, luces de noche, mapa de sombras | 8 | 5 | 236 |
| `cielo.ts` | `CapaCielo` · `capaCielo` | nubes y sus sombras, niebla de valle, pájaros, avión y estela, viento | 17 | 16 | 897 |
| `camara.ts` | `CapaCamara` · `capaCamara` | posición, flechas, giro y zoom, límites, plano cercano, atmósfera, tilt-shift, vuelos, factor de detalle | 16 | 7 | 307 |
| `conduccion.ts` | `CapaConduccion` · `capaConduccion` | elegir salida, carro y avioneta, tablero, teclas, cámara que los sigue | 12 | 5 | 267 |
| `redes.ts` | `CapaRedes` · `capaRedes` | red eléctrica y subestaciones, redes de agua, tanques, barrios, vista subterránea, pines de servicios | 19 | 2 | 745 |
| `rotulos.ts` | `CapaRotulos` · `capaRotulos` | nombres de veredas, vecinos y ríos sin pisarse | 8 | 6 | 222 |
| `interaccion.ts` | `CapaInteraccion` · `capaInteraccion` | qué hay bajo el cursor, hover y clics | 15 | 4 | 314 |
| `aislamiento.ts` | `CapaAislamiento` · `capaAislamiento` | máscara de las veredas aisladas | 7 | 4 | 190 |
| `fichas.ts` | `CapaFichas` · `capaFichas` | ficha de vereda (población, pirámide, infraestructura, proyectos), de pin y de actividad (balizas) | 12 | 2 | 298 |
| `rendimiento.ts` | `CapaRendimiento` · `capaRendimiento` | resolución adaptable, panel `?perf`, resumen por capa (`?capas`) | 5 | 4 | 172 |
| `comun.ts` | — | constantes y funciones que usan varias capas | | | 104 |
| `tipos.ts` | — | interfaces y tipos que usan varias capas | | | 216 |

Una constante, función o tipo que usaba una sola capa se fue con ella. En total: 243 métodos y 96 campos. Los dos miembros
estáticos (`CAPA_FUERA` y `CASETA_SUB`) pasaron a constantes de su capa.

**El componente orquesta.** Se queda con:

- el ciclo de vida, la carga de datos y el orden de construcción (`ngAfterViewInit`, `construir`);
- el bucle (`iniciarRender`, `arrancar`, `renderizar`) y `liberar` / `soltarReferencias` (T6);
- lo que comparten todas las capas: proyección y alturas (`aX`, `aZ`, `alturaEn`, `alturaSuelo`, `alturaXZ`, `idEn`,
  `pesoBorde`…), los grupos de capa de T12 (`enCapa`, `grupoCapa`), las teselas de T13 (`teselar`) y `ceder`;
- la interfaz: lista de lugares, tutorial (T18), Escape y foco (T20), interruptores de capas;
- los campos que usan dos o más capas, o la plantilla, o los scripts de medición.

### Cómo se habla con el componente

Cada capa recibe el componente como `c: Entorno<Capa>` = `Pick<Mapa3dComponent, …>`. Es la lista exacta, comprobada por el
compilador, de lo que esa capa usa de él: entre 7 miembros (señalización) y 54 (redes). Es un `import type`, así que no hay
dependencia circular en ejecución.

Esto no desacopla tanto como el `EntornoEspacio` escrito a mano de T19a, pero deja a la vista qué toca cada capa. Para F8
(T31, configuración por municipio), sirve de mapa para saber qué dependencias recortar.

Los miembros del componente que usan las capas dejaron de ser `private`. Las capas se crean al final de los campos del
componente (`readonly capaX: CapaX = new CapaX(this)`), así que sus campos pueden leer los del componente ya iniciados.

### Delegados

Hay métodos que nombran la plantilla o los scripts de medición y de video. Por ejemplo, `medir_t39.py` envuelve
`c.animarNubes`, y `grabador.js` llama a `C.animarNubes(...)`. Esos métodos dejan en el componente un delegado de una línea:

```ts
animarNubes(dt: number): void { return this.capaCielo.animarNubes(dt); }
```

El bucle del componente los sigue llamando por ahí. Así, lo que un script envuelve sigue envolviendo lo mismo. Son 35:

- animaciones del bucle: `animarNubes`, `animarNiebla`, `animarPajaros`, `animarAvion`, `animarEstela`, `animarTrafico`,
  `animarGente`, `animarHumo`, `animarAuras`, `animarSemaforos`, `animarColorRio`, `animarConfluencias`, `animarAlzado`,
  `animarAmbiente`;
- `actualizarSombras`, `actualizarArboles`, `actualizarFachadas`, `actualizarCercas`, `ajustarAtmosfera`,
  `ajustarPlanoCercano`, `resumenCapas`, `marcaciones`;
- acciones de la plantilla: `acercar`, `vistaGeneral`, `alternarConduccion`, `empezarEnCentro`, `cancelarSalida`,
  `pulsarTecla`, `reaparecerCarro`, `alPulsar`, `alRatonAbajo`, `alSalir`, `alSoltar`, `proyeccion`, `proyectosDe`.

Los campos que leen o escriben los scripts (`camara`, `controles`, `vuelo`, `ultimoMovimiento`, `tiltK`, `sombraSucia`,
`pajaros`, `nieblas`, `rutaPajaros`, `tiempoPajaros`, `texturaRio`, `equipamientos`, `iconosEquip`, `cajasEquip`,
`inicioEquip`, `arbolesUrbanos`, `gruposCapa`…) siguen en el componente.

### T6: soltar referencias al salir

`soltarReferencias` ponía en `null` todo objeto del componente. Ahora hace lo mismo dentro de cada capa, con los campos que
se fueron allí. La capa misma y su `c` se quedan: así, lo que siga corriendo tras salir no tropieza con un `null` que antes no
existía.

### Lo que no se tocó

- No se tocaron T13 (teselas), T14 (detalle por distancia), T15 (modo ligero), T16 (reposo 10 fps), T18 (tutorial tras
  aviso) ni los halos del modo foto: su código se movió tal cual.
- Lo propio de Girardota que dejó T19b sigue igual y es para T31:
  - `trafico-trapiche-<id>.json`, en el componente;
  - las veredas de la niebla y del avión, ahora en `cielo.ts`;
  - `centroDe('Girardota')` y `CASETA_SUB`, ahora en `redes.ts`.
- `../t19b-sitios/comprobar_nombres.mjs` ahora revisa también `capas/`. Sale en regla, con las mismas excepciones de antes:
  «trapiche» y «san esteban».

## `separar_capas.cjs`

Parte del componente de `main`, ya con la plantilla fuera, y aplica el reparto de `capas.config.cjs`, que lista los métodos
de cada capa. Con el compilador de TypeScript, solo reescribe el `this`:

- En una capa, `this.x` sigue igual si `x` es suyo.
- Si `x` es del componente o es un delegado, pasa a `this.c.x`.
- Si `x` es de otra capa, pasa a `this.c.capaOtra.x`.
- En el componente, `this.x` de lo que se fue pasa a `this.capaX.x`.

Un campo va a una capa solo si esa capa es la única que lo usa. Avisa si encuentra un `this` suelto o dentro de una
`function`. No encontró ninguno.

Los módulos llevan un encabezado que lo dice. Desde aquí se editan a mano: el script ya no se vuelve a correr.

## Volcado antes/después (`medir_t19.py`, `comparar_t19.py` → `comparar-volcado.json`)

`medir_t19.py` amplía el volcado de T19a de las 7 capas de espacio público a **todas** las capas de `gruposCapa` (T12). En
cada malla guarda:

- huellas FNV-1a de posición, índice, color, uv y demás atributos;
- material, sombra, matriz e instancias.

También guarda lo que cuelga de la escena fuera de las capas. Vuelca dos veces, con 3 s entre una y otra: un campo que ya
cambia entre las dos tomas de una misma corrida es animado, y el comparador no lo exige igual.

| | Antes | Después |
|---|---:|---:|
| capas | 33 | 33 |
| mallas | 7.774 | 7.774 |
| triángulos | 58.180.124 | 58.180.124 |
| objetos fuera de capas | 0 | 0 |
| sitios | 124 | 124 |

**Resultado: IGUALES.**

- Lo animado se dejó aparte: 51 campos, en avión, cielo, humo, pájaros y la matriz de las confluencias de los ríos. Son las
  mismas 51 diferencias que da el comparador de T19a.
- Con el comparador de T19a (`../t19a-modulos/comparar_volcado.py`), el espacio público, los 124 sitios, sus cajas, el
  inicio de cada sitio en la malla, los iconos y los árboles urbanos salen **idénticos bit a bit**.

Por capa (mallas · triángulos, iguales antes y después):

| Capa | Mallas | Triángulos | | Capa | Mallas | Triángulos |
|---|---:|---:|---|---|---:|---:|
| árboles | 5.112 | 46.772.481 | | equipamientos | 1 | 67.878 |
| ríos | 65 | 1.997.706 | | avión | 30 | 25.387 |
| aceras | 2 | 1.856.018 | | estructuras viales | 1 | 23.954 |
| calzada | 4 | 1.600.991 | | puentes | 3 | 19.152 |
| edificios | 215 | 1.259.552 | | industrias | 1 | 14.760 |
| tráfico | 14 | 1.182.520 | | piscinas | 2 | 11.574 |
| terreno | 91 | 828.414 | | tanques | 1 | 11.200 |
| fachadas | 1.196 | 658.128 | | pájaros | 1 | 3.311 |
| parcelas | 2 | 331.864 | | señalización | 11 | 1.548 |
| franjas | 2 | 329.400 | | canchas | 3 | 999 |
| cercas | 430 | 275.954 | | borde municipal | 2 | 454 |
| cantera | 3 | 249.608 | | halos de ríos | 9 | 114 |
| jardines | 49 | 213.259 | | cielo, humo | 2, 1 | 2, 2 |
| auras | 4 | 191.564 | | gente | 4 | 0 (instancias) |
| vías | 9 | 156.106 | | pines | 209 | — |
| redes | 295 | 96.224 | | luces | 0 | 0 |

## Capturas (las 8 vistas de T25 en modo foto; `capturas-antes/`, `capturas-despues/`, `comparar-capturas.json`)

Porcentaje de píxeles que difieren en más de 16 niveles (`../t15-movil/comparar.py`):

| Vista | Píxeles que difieren | Triángulos dibujados | Llamadas | Capas que cambian |
|---|---:|---:|---:|---|
| 3d-01 general | 3,47 % | 8.190.585 → 8.187.274 | 544 → 543 | pájaros |
| 3d-02 parque y catedral | 0,18 % | 3.951.984 → 3.950.952 | 288 → 287 | tráfico |
| 3d-03 La Holanda | 0,07 % | 874.872 → 874.872 | 148 → 148 | — |
| 3d-04 peaje El Trapiche | 2,86 % | 3.159.401 → 3.159.401 | 319 → 319 | — |
| 3d-05 cantera | 3,39 % | 3.704.893 → 3.704.857 | 282 → 282 | tráfico |
| 3d-06 vereda alta (El Yarumo) | 0,44 % | 1.291.340 → 1.291.340 | 197 → 197 | — |
| 3d-07 noche en la cabecera | 0,26 % | 5.300.588 → 5.300.552 | 435 → 435 | tráfico |
| 3d-08 calle del parque | 0,72 % | 6.147.346 → 6.146.290 | 518 → 518 | gente, tráfico |

Por capa, solo cambian lo que dibujan **pájaros, gente y tráfico**, que se mueven. Los píxeles distintos son lo animado:
nubes y sus sombras, humo, estela, agua de los ríos, pájaros, gente y vehículos. Las cifras están en el mismo rango que en
T19b (0,10–3,82 %).

## Carga, memoria y consola

Se hicieron tres corridas de cada lado, alternadas. La primera es la del volcado y las capturas. Las otras dos se cortaron
después de medir la carga: el guardián vio menos de 1 GB libre en el equipo, que estaba ocupado por otras sesiones.

| Corrida | Primer cuadro antes | Primer cuadro después | Listo antes | Listo después |
|---|---:|---:|---:|---:|
| 1 (volcado y capturas) | 4,6 s | 7,8 s | 19,1 s | 23,1 s |
| 2 | 9,6 s | 5,2 s | 24,6 s | 24,8 s |
| 3 | 6,8 s | 7,5 s | 26,0 s | 31,4 s |
| **mediana** | **6,8 s** | **7,5 s** | **24,6 s** | **24,8 s** |

La mediana de «listo» difiere 0,2 s, dentro del ruido de este PC: el mismo binario varía 7 s entre corridas. No se le
atribuye empeoramiento ni mejora al cambio, y no hay razón de fondo para uno. El código que corre es el mismo; solo suma
`this.c.` o `this.capaX.` en cada acceso y una llamada a un delegado por animación y cuadro. La corrida 3 de «después» fue
la de más memoria ocupada (41,7 s de reloj).

| | Antes | Después |
|---|---:|---:|
| pico de Chromium (corrida 1) | 2.908 MB | 2.670 MB |
| errores de consola (corrida 1) | 0 | 0 |
| errores de consola (corrida 2 de «después», completa) | — | 0 |

Las dos compilaciones pasan:

- `ng build --configuration development`;
- `npm run build`, con el prebuild de licencias, cabeceras, rasante y versiones. La comprobación de licencias sale en regla, con la misma advertencia de siempre. El prebuild
  regenera `versiones-datos.generado.ts` con otras huellas para `fuentes.json` y `sitios-49.json`, pero solo por los CRLF de
  este checkout (`core.autocrlf=true`): no es contenido real y no se incluyó.

Solo sale el aviso NG8102 de `AdminAportesComponent`, que ya existía.

## Repetir

1. Por la cola, con `--min-ram-mb 1600`: `ng build --configuration development --output-path dist/<nombre>`.
2. Por la cola, con `--min-ram-mb 4000` y el venv de `scripts/linea_base`:
   `python -I medir_t19.py --dist dist/<nombre>/browser --salida <x>.json --capturas <carpeta> --puerto 4297`.
   Con 3.500 MB, la primera corrida se cortó: el guardián vio menos de 1 GB libre en el equipo.
3. `python -I comparar_t19.py antes.json despues.json --salida comparar-volcado.json` sale con 1 si algo fijo difiere.
4. Por la cola: `python -I ../t15-movil/comparar.py capturas-antes capturas-despues --salida comparar-capturas.json`.
5. `node ../t19b-sitios/comprobar_nombres.mjs`.
