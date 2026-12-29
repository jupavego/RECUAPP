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

1. `scripts/desniveles/49.json`: las obras (nudos de OSM, cotas, anchos, andenes, rayas, a cuál cede el paso) y las vías a nivel que empalman. Para otro intercambio se agrega ahí; el código no cambia.
2. `scripts/perfilar_desniveles.py`: aplica los perfiles a `rasante-49.json` y escribe `desniveles-49.json`. Va después de `asentar_vias_edificios.py`, que los pisa: hay que repetirlo. Luego, `binarizar_rasante_calzada.mjs` y `precalcular_cauces.mjs`.
3. `scripts/ajustar_teselas_desniveles.mjs`: en las 5 teselas de la zona quita las cintas viejas y mueve los empalmes, sin volver a hornear el municipio. Tras un horneado completo sobra.
4. `utils/desniveles.ts` arma en la app calzada, pintura, muros, barandas, pilas y postes (~23 mil triángulos en tres mallas), y `vias.ts` › `construirDesniveles` los registra como tablero para el tráfico, los peatones y el carro.
