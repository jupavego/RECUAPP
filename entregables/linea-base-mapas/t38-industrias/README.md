# T38 · Industrias del catastro precalculadas

Medido el 14-dic-2026 en este PC (como T8 y T37: build de **producción**, Chromium sin interfaz a 1600 × 900, `?perf`,
3 vueltas frío + caliente, con la captura de TRADINGBOT corriendo). Datos crudos: `medidas-local.json`.

| Métrica | T8 (antes) | T37 (main) | T38 (después) |
|---|---|---|---|
| Etapa «edificios: quitar industrias» (`sinIndustrias`) | **2,29 s** (2,17–2,41) | 2,31 s (cálculo completo, 1 carga) | **0,11 s** (0,07–0,24; mediana de 6) |
| `listo` | 21,1 s | 17,6 s (16,5–18,8) | **14,8 s** (13,8–15,4) |
| primer cuadro | 24,5 s | 20,4 s (17,8–22,3) | **17,0 s** (15,0–18,7) |

Una de las 6 cargas dio 0,24 s (caliente de la vuelta 1, recolector de basura); las otras cinco, 0,07–0,11 s. Lo que
queda en la etapa es `medirDensidad` (las celdas de tejido urbano, que usan otras etapas), la firma de las entradas y
filtrar las 8 listas del catastro.

## Qué hacía la etapa

`sinIndustrias` recorre las 45 249 construcciones de `catastro-ordenado-49.json` y quita las que:

- caen sobre la calzada (las del catastro: su centro; las del complemento en tejido urbano: su contorno a menos de
  `MARGEN_VIA` de la vía), con la distancia a la rasante de vías (`holguraVias`, `cruzaVia`);
- quedan bajo una fábrica (dentro del contorno de su bodega real o del radio de la nave), una subestación, un tanque o
  un equipamiento con modelo propio (`bajoEquipamiento`).

Fábricas, equipamientos, tanques y subestaciones se ubican al cargar (`ubicarIndustrias`, `despejarFabricas`,
`ubicarEquipamientos`, `construirInfraestructura`), pero solo dependen de los datos: el resultado es el mismo en cada carga.
Se quitan **1209**.

## Qué cambió

- `scripts/precalcular_sin_industrias.py` abre el mapa compilado con `?precalcular=sin-industrias` (Chromium sin interfaz,
  /data/ servido desde `public/data`), que hace el cálculo completo con el **mismo código del componente** y deja en
  `window.__sinIndustrias` las construcciones quitadas y la firma de todo lo que usó. El script lo guarda como clave `q` de
  `catastro-ordenado-49.json` (+3 KB; el resto del archivo queda byte a byte igual).
- `src/app/features/mapa3d/utils/sin-industrias.ts`: la firma (por partes: catastro, calzada, fábricas, equipamientos,
  tanques, subestaciones, proyección y constantes; números al milímetro), la comprobación y la máscara.
- En `mapa3d.component.ts` solo cambió `sinIndustrias` (y su ayudante `firmaSinIndustrias`): si la firma casa, filtra con
  la máscara; si no, avisa en la consola qué parte cambió y hace el cálculo completo de antes (se ve igual, ~2,3 s más).
  No se tocó el flujo de etapas, `avanzar()` ni el bucle de dibujo.
- **Orden** (cabecera del script): es el último paso de la cadena del catastro y la malla vial
  (… → ordenar_viviendas → generar_cercas → corregir_pisos_imposibles → aplicar_pisos_locales → generar_calzada →
  precalcular_cauces.mjs → **precalcular_sin_industrias.py**). Volver a correrlo también si cambian industrias,
  equipamientos, tanques, infraestructura o los modelos de `utils/equipamientos.ts`; si cambia la regla de qué se quita,
  subir `VERSION_SIN_INDUSTRIAS`.
- `public/data/fuentes.json` (nota de la clave `q`) y `creditos.generado.ts` al día.

## Aspecto igual

- Huella exacta (código temporal, ya quitado; build de producción): carga con precálculo contra carga con
  `?precalcular=sin-industrias` (cálculo completo). El catastro filtrado (`edificiosBase`, 44 040 construcciones, JSON
  completo) y la geometría de **32 de las 34 capas** (todos los atributos e índices, bit a bit en float32) son
  **idénticos**, incluidas `edificios` (215 mallas, 22,4 M valores), industrias, equipamientos, tanques, jardines y
  árboles. Solo difieren `avión` y `humo`, que también cambian entre dos cargas con precálculo (son animados).
- Capturas 3d-01, 3d-05 (zona industrial y cantera) y 3d-08 en `../t38-industrias-despues/`, comparadas con
  `../t37-cauces-despues/` (estado de main). `comparacion-*.png` = antes | después | en rojo los píxeles que cambian más de
  8 niveles (0,1–5 %): solo humo, nubes y el agua animada. Naves, bodegas y casas coinciden.
