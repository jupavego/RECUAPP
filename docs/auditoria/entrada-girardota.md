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

1. `scripts/desniveles/49.json`: las obras (nudos de OSM, cotas, anchos, andenes, rayas, a cuál cede el paso) y las vías a nivel que empalman. Para otro intercambio se agrega ahí; el código no cambia. Una vía con `"se_abre"` (el lazo del retorno) sale a la altura de la autopista mientras la pisa y sube después; si no, dejaba un lomo de 2 m sobre el carril.
2. `scripts/perfilar_desniveles.py`: aplica los perfiles a `rasante-49.json` y escribe `desniveles-49.json`. Va después de `asentar_vias_edificios.py`, que los pisa: hay que repetirlo. Luego, `binarizar_rasante_calzada.mjs` y `precalcular_cauces.mjs`.
3. `scripts/ajustar_teselas_desniveles.mjs`: en las 5 teselas de la zona quita las cintas viejas y mueve los empalmes, sin volver a hornear el municipio. Tras un horneado completo sobra.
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

- Por la autopista, junto al empalme del retorno (-1279, -887), el carro se separa hasta 2,1 del asfalto (antes 1,9).
- En las teselas lejanas (más de ~2,6 km) siguen las cintas viejas, hasta el próximo horneado completo.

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
