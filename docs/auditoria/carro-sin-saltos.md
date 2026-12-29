# El carro que volaba y se detenía en Girardota

Corregido el 2026-12-29 en el código de conducción. No cambian teselas, alturas, anchos de vía ni puentes.

## Causa y cambio

| Fallo | Dónde | Causa | Cambio |
|---|---|---|---|
| Sale volando | Puente de (-2108, -369) a (-2119, -358): a 27 km/h subía 6,2 m | La velocidad de subida salía de un solo cuadro: un escalón de 0,12 parecía una pared | Se usa la pendiente mediana de los últimos 5 m, y una suspensión de 0,3 m absorbe los escalones |
| Se detiene al llegar | (0,6, -62,5), junto a la catedral | Chocaba con el círculo que envuelve la catedral, que tapaba la calle. Pasaba con 43 de 124 equipamientos | Choca con la planta real del edificio. El peaje ya no estorba |
| Rebota en calles angostas | (-285, -424), (-85, -169), (101, -75) y otras | Yendo por el eje, la holgura de 3 m pegaba en las fachadas | En la calzada, la holgura es de 1,2 m |
| Se traba en una esquina | (-273, -409) | Un roce rebotaba igual que un golpe de frente | De frente (más de 45°) rebota; de refilón resbala y pierde velocidad |
| Sale volando al chocar | Laderas: hasta 79 m de altura | El empujón del muro contaba como velocidad de subida | Solo cuenta lo que rueda el carro |

Código: `utils/conduccion.ts`, `utils/choque.ts`, `capas/conduccion.ts` y `edificios-publicos.ts`. Pruebas: `npm run test:conduccion` (12).

## Ruta completa, del comienzo al casco

4,2 km con las 40 658 casas cargadas. Antes → ahora.

| Modo | Tiempo (s) | Segundos en el aire | Altura máxima (m) | Veces trabado | Golpes |
|---|---|---|---|---|---|
| 50 km/h, 60 cuadros | 409 → 302 | 21,7 → 4,7 | 32,6 → 3,0 | 7 → 0 | 13 → 1 |
| 50 km/h, 30 cuadros | 361 → 300 | 16,7 → 3,7 | 10,7 → 2,3 | 7 → 0 | 10 → 1 |
| Normal, 60 | 268 → 152 | 30,6 → 8,9 | 76,4 → 4,9 | 7 → 0 | 15 → 1 |
| Normal, 30 | 228 → 152 | 24,3 → 8,4 | 7,8 → 4,3 | 7 → 0 | 14 → 1 |
| Turbo, 60 | 248 → 146 | 31,9 → 9,0 | 76,3 → 4,8 | 8 → 0 | 14 → 1 |
| Turbo, 30 | 211 → 147 | 29,9 → 8,2 | 75,9 → 4,2 | 7 → 0 | 13 → 1 |

- El probador recoloca el carro cuando se traba, así que parte de los «trabado» de antes vienen de esa recolocación.
- El golpe que queda es el roce de (-273, -409): el carro sigue de largo.
- El carro nunca queda bajo el suelo; antes llegaba a 0,69 por debajo.

## Intercambio

Separación máxima entre el carro y el asfalto.

| Recorrido | Antes | Ahora |
|---|---|---|
| Retorno y seguir de largo por la autopista | 1,67 | 0,44 |
| Viaducto → retorno → autopista | 0,56 | 0,44 |
| Rampa → viaducto → bajada | 0,26 | 0,26 |
| Autopista → lazo → viaducto → bajada | 0,29 | 0,29 |
| Viaducto → rampa de salida | 0,42 | 0,42 |
| Autopista · sentido contrario | 0,52 · 0,10 | 0,52 · 0,10 |
| Paralela | 0,05 | 0,06 |

## Choques

- 59 equipamientos por sus 4 lados: de 236 intentos, 233 rebotan y 3 resuelven sin rebote. En (6, 655) uno pasa por encima: el techo está a 0,7 m del punto de partida. También pasaba antes.
- 302 casas: rebotan 283 (antes 301); las demás se rozan o se pasan por encima. En 18 el carro pisa el interior durante 1 o 2 cuadros (antes en 15).

## Qué queda

Los saltos que quedan son relieve de los datos, no de la física. No se tocaron.

- **Picos en la calzada**, que sube 2 a 3,5 m en unos 5 m y vuelve a bajar: (-460, -573), (-345, -483), (-316, -460), (-303, -446), (-276, -412), (37, -18), (-3, -67) y (-2354, -757).
- **Bajadas bruscas:** (-1691, -850) y (-1872, -850).
- **Rampa del puente del río,** (-691, -439): pendiente de 0,37; salta a unos 160 km/h.
- **Casa que pisa la calle:** su esquina está en (-272, -409).
- **Equipamientos sin giro conocido:** desde la calzada no chocan; fuera de ella chocan con un círculo que cabe dentro del edificio.
- **Sin comprobar:** manejo a mano y teléfono real. El paso por el peaje se probó solo en un tramo muy corto.
