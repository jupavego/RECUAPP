# La entrada a Girardota: rampas y viaducto

Intercambio de la autopista en 6.3833, -75.4558. Imágenes con las mismas cámaras, arriba antes y abajo después: [a la altura del conductor](entrada-girardota-1.jpg) · [desde el aire](entrada-girardota-2.jpg).

## Qué fallaba, por importancia

| Antes | Ahora |
|---|---|
| La rampa de entrada iba pegada al suelo y el viaducto pasaba por encima sin tocarla: saltos de hasta 3,1 m en los cruces de vías | La rampa sube y se une al viaducto a su misma altura; ningún salto en los empalmes |
| El viaducto tocaba tierra antes de tiempo y el retorno trepaba ~5 m de más para alcanzarlo | Un solo perfil de 294 m, pendiente máxima 8,6 %, que baja recto al pueblo |
| Baranda y muro continuos que cerraban la boca de la rampa | Muro bajo, andén angosto y baranda ocre, cortados donde se unen las calzadas |
| Sin señalización | Raya amarilla central en el viaducto y blanca discontinua en las rampas, bordes, cebra, detención, flechas, ceda el paso y chevrón |
| Sin postes | Postes grises con base negra y amarilla |

Paso libre, de calzada a calzada, en metros del mapa (1 m real = 1,6): 12,6 sobre la autopista y 10,8 sobre la paralela.

## Medidas supuestas

La planta sale de los datos propios (OSM). **No se midió en terreno:** las cotas (siguen la altura de cámara de los enlaces de vista de calle, cuadradas con el relieve), el ancho de calzada (9 m el viaducto, 8 m las rampas), el andén (1,1 m), el muro (0,3 × 0,85 m), la baranda (1,2 m, cuatro tubos), las pilas cada 24 m, los postes cada 30 m y 9 m de alto, y que la rampa de salida se parece a la de entrada (no hay vista de ella). Los postes de doble brazo no se hicieron: van todos de uno.

## Cómo está hecho

1. `scripts/desniveles/49.json`: las obras (nudos de OSM, cotas, anchos, andenes, rayas, a cuál cede el paso) y las vías a nivel que empalman. Para otro intercambio se agrega ahí; el código no cambia. Una vía con `"se_abre"` (el lazo del retorno) sale a la altura de la autopista mientras la pisa y sube después; si no, dejaba un lomo de 2 m sobre el carril. `"pisa"` hace lo mismo sin tensar la subida (la vía que va de la autopista al viaducto).
2. `scripts/perfilar_desniveles.py`: aplica los perfiles a `rasante-49.json` y escribe `desniveles-49.json`. Va después de `asentar_vias_edificios.py`, que los pisa: hay que repetirlo. Luego, `binarizar_rasante_calzada.mjs` y `precalcular_cauces.mjs`.
3. `scripts/ajustar_teselas_desniveles.mjs`: en las 5 teselas de la zona quita las cintas viejas y mueve los empalmes, sin volver a hornear el municipio. Tras un horneado completo sobra. Las lejanas llevan una segunda pasada con `--lejos`.
4. `utils/desniveles.ts` arma en la app calzada, pintura, muros, barandas, pilas y postes (~23 mil triángulos en tres mallas), y `vias.ts` › `construirDesniveles` los registra como tablero para el tráfico, los peatones y el carro.

## Qué se comprobó

Sobre `91520977`, contra `efc6e69f`. Alturas en metros del mapa.

| Prueba | Antes | Ahora |
|---|---|---|
| Carro: rampa → viaducto → bajada | llega, hasta 28 sobre la calzada | llega, a 0,5 o menos |
| Carro: autopista → lazo → viaducto → bajada | llega, volando hasta 57 | llega; 1,4 solo al aparecer |
| Carro: viaducto → retorno → autopista | llega, volando hasta 54 | llega; hasta 0,9 en el empalme con la autopista |
| Carro: viaducto → rampa de salida | llega, volando hasta 57 | llega, a 0,4 o menos |
| Huecos visibles andén-calzada · andén-terreno · calzada-terreno | 1 % · 7,9 % · 21,2 % | 1,1 % · 7,9 % · 21,2 % |
| Construcciones · equipamientos · árboles sobre la calzada | 1 · 5 · 0 | 1 · 5 · 0 |
| Fachadas tapadas por taludes (de ellas, a la calle) | 3269 (9) | 3270 (9) |

## Qué queda

- El desnivel del retorno con la autopista ya se corrigió: ver la última sección, con lo que queda ahí.
- Las teselas lejanas (más de ~2,6 km) ya se corrigieron: ver «La entrada vista de lejos».

## Franja de andén al pie del viaducto

![Antes y después de quitar la franja](entrada-girardota-3.jpg)

El andén de la calle vecina cruzaba la calzada de la rampa; se quitó a pedido del usuario el 2026-12-29 (46 m² en los datos).

- `ajustar_teselas_desniveles.mjs` recorta el andén por el borde de la calzada de la rampa, en los tres niveles de detalle.
- `generar_calzada.py` hace lo mismo en el origen, para que la franja no vuelva con un horneado completo. En `calzada-49.json` se aplicó solo ese recorte: regenerarlo entero cambia además unos 8 000 m² de andenes y calzadas en otros puntos.
- Huecos visibles e invasiones: iguales. Talud: +22 m².
- Rehechos los precálculos que dependen de la calzada (`precalcular_sin_industrias.py`, `precalcular_anios.py`): sin ellos la carga tardaba unos 2,3 s más, también en `91520977`.

## Borde escalonado entre los dos asfaltos

![Antes y después del borde](entrada-girardota-4.jpg)

Corregido a pedido del usuario el 2026-12-29. La calzada del viaducto se hundía, punto por punto, bajo la calle vecina, y eso dibujaba los escalones.

- `utils/desniveles.ts`: junto a una calle local la obra va encima y su orilla baja hasta tocarla; el cambio de tono sigue ahora el borde recto. Siguen siendo dos tonos: son una vía principal y una local. Con las vías principales no cambia nada.
- `ajustar_teselas_desniveles.mjs`: quita también las astillas de andén sin superficie; una se veía como un hilo sobre el asfalto. Cambia una tesela.
- Recorridos del carro: mismas cifras que antes. Consola sin avisos. No se repitieron los medidores de huecos, invasiones y taludes.

## Desnivel del retorno con la autopista

![Antes a la izquierda, después a la derecha](entrada-girardota-5.jpg)

Corregido el 2026-12-29. Misma cámara, sobre `dda179ab`.

**Causa.** La autopista tenía un pico de un solo punto en (-1274, -888): 2,5 m del mapa por encima de sus vecinos. Lo crea `asentar_vias_edificios.py` cuando da una cota única al cruce, y el retorno quedaba clavado a esa punta. Se sumaban tres fallas menores:

- Los bordes del retorno que caen sobre la autopista no se movían con él en las teselas: quedaban cerca de 1 m más altos.
- La vía de la autopista al viaducto iba cerca de 1 m por encima de la autopista mientras la pisa.
- Los andenes de esas vías están horneados con los de las calles locales y tampoco se movían.

**Qué cambió.** Solo alturas; la planta, los anchos y las obras (viaducto y rampas) siguen iguales.

- `perfilar_desniveles.py`: quita el pico del nudo; el retorno y la vía al viaducto siguen el plano de la autopista mientras la pisan, y el retorno sube luego parejo.
- `ajustar_teselas_desniveles.mjs`: cada vértice va con la vía que pasa a su altura, y los andenes se mueven con su vía. Cambian las 5 teselas de la zona.

| Separación máxima entre el carro y el asfalto, en metros del mapa | Antes | Ahora |
|---|---|---|
| Viaducto → retorno → autopista, en el empalme | 0,92 | 0,43 |
| El mismo recorrido, en la bajada del retorno (-1313, -916) | 0,57 | 0,56 |
| Recto por la autopista, en el empalme | 2,1 | menos de 0,3 |
| El mismo recorrido, fuera del empalme (-1051, -962) | 0,52 | 0,52 |
| Autopista en sentido contrario | 2,34 | 0,1 |
| Retorno y seguir de largo por la autopista | 20,7 | 1,67 |
| Autopista → lazo → viaducto → bajada | 1,37 | 0,29 |
| Rampa → viaducto → bajada | 0,51 | 0,26 |
| Viaducto → rampa de salida · paralela | 0,42 · 0,05 | 0,42 · 0,05 |
| Puntos del tráfico a más de 0,4 del asfalto, de 1068 | 31 | 22 |

`medir_invasiones.mjs` da lo mismo. `medir_huecos.mjs` también, salvo una décima en las esquinas de andén con calzada (77,4 % → 77,5 %). Consola sin avisos.

**Qué queda.**

- La bajada del retorno pasa del límite de 0,5 por 0,06. Es empinada (33 a 35 %), porque el nudo alto y la planta no se movieron, y el carro da saltos cortos.
- Al salir del retorno y seguir de largo, el carro saltaba 1,67. Corregido después en la conducción: ahora 0,44 ([carro-sin-saltos.md](carro-sin-saltos.md)).
- El talud rojizo junto al andén se ve más ancho en el empalme: el andén bajó a su sitio y dejó de taparlo.
- El mismo tipo de pico está en otros cruces del municipio: 654 de más de 0,8 y 359 de más de 1,5. Corregirlos pide un horneado completo.
- Las alturas nuevas de estas tres vías son supuestas, como las demás: no se midió en terreno.

## La entrada vista de lejos

![Antes a la izquierda, después a la derecha](entrada-girardota-6.jpg)

Corregido el 2026-12-29. Arriba, la vista a 3 km; en el centro y abajo, el dibujo de los niveles 0 y 1 forzado de cerca para que se note.

**Causa.** El viaducto y las rampas nuevos los dibuja la app a cualquier distancia. Lo viejo estaba en la tesela `n1-1-1` y en la raíz, que es su unión con las otras 19:

- El retorno y la autopista seguían con las alturas de antes: hasta 6 m del mapa de más.
- Faltaba el enlace de la autopista con el viaducto, que quedaba suelto. Esa vía solo se dibuja con las rayas, y el nivel 1 no las lleva.

**Qué cambió.** `ajustar_teselas_desniveles.mjs --lejos` mueve 31 vértices a la rasante actual y añade 20 triángulos: el enlace (756 y 2467) y un tramo de la paralela (711) que faltaba igual. La raíz se rehace desde el nivel 1.

| | Antes | Ahora |
|---|---|---|
| `n1-1-1` | 161 244 bytes | 161 368 bytes |
| Raíz | 1 437 252 bytes | 1 437 384 bytes |
| Mallas de la raíz · de `n1-1-1` | 25 · 22 | 25 · 22 |

Con la misma cámara a 2,5, 3, 4 y 6 km, las llamadas de dibujo de las teselas son las mismas antes y después: 273, 215, 256 y 193. La raíz sola, 25. Consola sin avisos.

Los triángulos distintos caen todos en la entrada (x de -1481 a -886, z de -1000 a -837). Techos, árboles, ríos y las demás vías son idénticos, dato por dato. Los niveles 2 a 4 no se tocaron.

**Para repetirlo** (menos de un minuto), con las teselas de los niveles 0 y 1 en su versión de git anterior a `8cae26bb`:

```
git show c45f91c9^:public/data/mapa3d/rasante-49.json > antes.json
node scripts/ajustar_teselas_desniveles.mjs --antes antes.json --lejos
node scripts/hornear_hlod.mjs
node scripts/compartir_arboles.mjs
node scripts/generar_versiones_datos.mjs
```

La rasante de «antes» es la original del horneado, no la de los niveles 2 a 4, que ya se ajustaron más de una vez. Tras un horneado completo **no** se debe correr: las alturas ya saldrían bien y las movería dos veces. Pero el enlace volvería a faltar de lejos, salvo que `hornear_teselas.mjs` ponga en el nivel 1 las vías que solo se dibujan con las rayas.

**Qué queda.** Otras vías principales del municipio que solo se dibujan con las rayas tampoco se ven de lejos. No se contaron ni se tocaron.
