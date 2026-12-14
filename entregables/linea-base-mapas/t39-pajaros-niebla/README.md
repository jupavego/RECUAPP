# T39 · Pájaros y niebla en una sola llamada de dibujo

Medido el 14-dic-2026 en este PC (Chromium 1148 sin interfaz, 1600 × 900, GPU por ANGLE/D3D11), todo por la cola de
TRADINGBOT. «Antes» = `main` en 354c7601 (con T10, T11, T37 y T38); «después» = esta rama.

## Resultado

| | Antes | Después |
|---|---:|---:|
| Pájaros: mallas · llamadas (vista general) | 88 · 88 | **1 · 1** |
| Pájaros: triángulos | 3.311 | 3.311 |
| Niebla: sprites/mallas · llamadas (vista general) | 96 · 78 | **1 · 1** |
| Llamadas estimadas, vista general (3d-01) | 700 | **535** (−165) |
| Llamadas estimadas, bandada de cerca | 612 | **510** |
| Llamadas estimadas, cañada con niebla | 803 | **631** |
| `listo` (`?perf`, build de producción, 6 cargas, mediana) | 19,8 s (17,7–21,5) | **17,8 s** (16,5–19,9) |
| primer cuadro | 5,6 s (4,0–8,3) | 4,4 s (3,7–5,8) |

Las llamadas salen de `resumenCapas()` (`?capas`). La niebla vive en la capa `cielo` junto con el disco solar, por eso
`cielo` queda en 2 mallas (antes 97). `listo` no empeora: la diferencia está dentro del ruido de este PC con la captura de
TRADINGBOT corriendo (`perf-antes.json`, `perf-despues.json`, `t8-etapas/medir_etapas.py --vueltas 3`).

## Qué cambió (solo `construirPajaros`, `animarPajaros`, `construirNiebla`, `animarNiebla` y sus usos)

- **Pájaros.** Las 8 piezas de cada pájaro (cuerpo, cabeza, pico, cola, brazo y mano de cada ala) se unen en una sola
  geometría, dibujada con una `InstancedMesh` de 11 instancias. Cada vértice lleva su color y su brillo propio (los de
  los tres materiales de antes: blanco, plumas y pico amarillo) y a qué parte pertenece. El aleteo se hace en el shader
  del `MeshLambertMaterial` (`onBeforeCompile`): el ala gira en el hombro y su tramo exterior en el codo, con los mismos
  pivotes y los dos ángulos que antes iban a los grupos anidados; ahora viajan por instancia (`iAla`). La posición y la
  escala de entrada y salida van en la matriz de cada instancia. El brillo propio se sigue apagando de noche
  (`registrarSinLuz` atenúa el `emissive` del material, que multiplica al de cada vértice). La esfera de descarte se
  recalcula cada cuadro con un margen para las alas giradas.
- **Niebla.** Las bandas son instancias de un cuadrado que mira a la cámara, como el humo de las chimeneas, con el mismo
  dibujo que el `SpriteMaterial`: color `#f1f6fc` × textura de bocanada (una de 4 por banda) × opacidad, niebla de la
  escena, tono y espacio de color; el color se atenúa de noche con `uSinLuz`, como antes el color de cada sprite. Cada
  cuadro se ordenan de la más lejana a la más cercana (el renderizador ordenaba los sprites igual), y para ordenarse con
  los demás transparentes de `renderOrder` 9 la malla cuenta desde el centro de sus bandas. La deriva, el escurrirse
  cuesta abajo, la respiración, el apagarse de cerca y el ciclo de nacer y fundirse son el mismo código.
- Usos: el modo aislamiento (`aplicarAislamiento`) apaga la malla de niebla en vez de cada sprite; `descartarFuera` deja
  fuera de la máscara la malla de pájaros y la de niebla; `liberar()` suelta sus geometrías y materiales.
- No se tocó el bucle de dibujo, el orden de las etapas ni otras capas. Los halos verdes del modo foto no cambian.

## Aspecto igual

`medir_t39.py` abre el mapa (compilación de desarrollo), congela la animación (`performance.now()` fijo y pájaros,
niebla, nubes, avión, tráfico, gente y humo con dt = 0), pone la bandada a mitad de su pasada y cada banda de niebla en un
punto fijo, y captura de día y de noche tres vistas: la general 3d-01 en modo foto, la bandada de cerca y una cañada con
niebla. `comparar.py` deja `comparacion-<vista>.png` (antes | después | en rojo lo que cambia más de 8 niveles).

| Vista | > 8 niveles | > 16 niveles |
|---|---:|---:|
| día · general | 0,67 % | 0,23 % |
| día · bandada | 0,77 % | 0,60 % |
| día · cañada | 0,10 % | 0,03 % |
| noche · general | 0,03 % | 0,00 % |
| noche · bandada | 0,09 % | 0,04 % |
| noche · cañada | 0,01 % | 0,00 % |

Lo que cambia es el agua animada de los ríos y una nube del cielo volumétrico (`cumulos-valle`, que no se congela).
Sobre los pájaros y las bandas de niebla no hay ningún píxel en rojo, de día ni de noche. Se guardan las tomas crudas de
la bandada de día (`antes/dia-pajaros.png`, `despues/dia-pajaros.png`); las demás se regeneran con el script. Sin errores
de consola en ninguna de las dos compilaciones.

`npm run build` (con el comprobador de licencias y el generador de versiones de datos) pasa; no cambió nada en
`public/data/`.

## Repetir

1. `ng build --configuration development --output-path dist/<nombre>` del estado a medir, por la cola
   (`--min-ram-mb 2500`).
2. Por la cola, `--min-ram-mb 3500`, con el venv de `scripts/linea_base`:
   `python -I entregables/linea-base-mapas/t39-pajaros-niebla/medir_t39.py --dist dist/<nombre>/browser --salida <carpeta>`
   (sirve la compilación en el puerto 4291 y lo cierra al terminar). Las llamadas por vista quedan en `<carpeta>/medidas.json`.
3. `python comparar.py` compara `antes/` con `despues/`.
