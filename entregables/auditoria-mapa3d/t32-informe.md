# T32 · Una orden que arma todo el municipio — informe

22-dic-2026 · rama `claude/admiring-cartwright-a08e65` (sin unir a main, sin push) · depende de T31.

```
python -I scripts/armar_municipio.py <DANE|id> [--en-seco] [--validar] [--lista] [--desde P] [--hasta P] [--solo P,Q] [--saltar P,Q] [--procesos 1|2]
```

## Lo que NO se cumple (o se cumple a medias)

El «listo cuando» de la ficha dice: *con una orden se genera `public/data` para un municipio nuevo, con su informe de validación*. **No está demostrado ni cumplido de punta a punta:**

1. **Ningún municipio nuevo se armó de verdad** (el encargo lo prohíbe: es T35). Lo que sí hice: la orden sobre Girardota (datos ya presentes) y el modo en seco sobre un borrador de Abejorral (`05002`, solo en memoria de las pruebas y un momento en disco, ya borrado). **Los pasos que bajan datos de la red (`relieve`, `vias_edificios`, `vias_meta`, `cauces`, `infraestructura`, `catastro`, `cercas`, `jardines`, `ortofoto`) nunca se ejecutaron con el orquestador**: están en el plan, con sus validadores probados contra los archivos publicados de Girardota y con archivos estropeados a propósito, pero su ejecución real (descarga, tiempos, memoria) es lo que T35 tiene que probar. Es el mismo hueco que dejó T31.
2. **Un municipio nuevo no sale con una sola orden sin intervención:** el orquestador se detiene, con un mensaje, mientras falten `vias.igac` (archivo de vías del IGAC), `vias.calzada_zona` (centro y radio del casco) y, para catastro distinto del servicio tipo AMVA, la lectura del catastro de la Gobernación/IGAC (no existe, ver T31). Bloquea todo paso que depende de ellos (en Abejorral: `red_vial`, `red_vial_unificada`, `red_vial_estado`, `calzada`, `binarizar`, `precalcular_cauces`). No inventa nada, que era lo pedido; pero significa que «una orden» exige antes esos tres datos puestos a mano. Las exclusiones y uniones de OSM (`vias.osm_ids_excluidos`, `vias.uniones`) vacías solo dan un aviso, porque no se puede saber si hacen falta.
3. **`public/data` de un municipio nuevo queda incompleto para el mapa** aunque la orden termine verde: no entran sitios, equipamientos, industrias, tanques, puntos de interés, barrios, cantera ni peaje (son de Girardota por naturaleza, T31), ni `precalcular_sin_industrias.py` (abre Chromium con la compilación del mapa, aún fija a Girardota por T48) ni el horneado de teselas (`hornear_*`, necesita el volcado del navegador, T41/T46). La lista está en el informe de cada municipio («Lo que no corre este orquestador»). Tampoco se tocó la app (`ID_MUNICIPIO = 49`).
4. **Memoria y tiempos son estimaciones, salvo lo medido en Girardota.** La corrida real de los 15 pasos locales de Girardota duró 7 min (equipo con poca carga) y 14,5 min (con la CPU casi llena) y el proceso orquestador pico 0,4–0,5 GB, pero **el pico de los scripts hijos no se midió** (la cola solo ve al proceso que lanza). Los `--min-ram-mb` por paso (600–3000 MB) son mis estimaciones, apoyadas solo en lo que dicen las cabeceras de los scripts (`asentar`, `tallar` «< 1 GB», `ortofoto_s2` «~0,8 GB»; calzada «sin medir»).
5. **El «máximo 2 procesos» está implementado pero solo probado con pasos de mentira** (`--procesos 2` corre juntos solo pasos que no comparten archivos; la prueba mide que tarda menos). En las corridas reales usé 1 proceso.
6. **Hallazgo que corrige a T31:** la configuración de Girardota decía `calzada_zona = [170, -60, 900]` (el valor por omisión del código), y con ese radio `generar_calzada.py` produce 11/69/390 polígonos de calzada/acera, no los 319/2525/6547 de lo publicado: **lo publicado se generó con un radio que abarca todo el municipio, pasado a mano como segundo argumento y sin quedar escrito en ninguna parte** (T31 comparó versión anterior contra nueva con el mismo radio de 900 y por eso dijo «igual»). Con radio 100000 salen exactamente esos conteos (319/2525/6547), `principal` y `cortes` idénticos y 4 de 2525 `local` y 45 de 6547 `acera` con coordenadas distintas. **Cambié `scripts/municipios/05308.json` a `[170.0, -60.0, 100000.0]`** (y la prueba `municipio_test.py` y el texto de `municipio.py`); esto sí toca a T31. La causa de esas 49 diferencias menores no la investigué.
7. **Los datos de Girardota no son bit a bit lo publicado después de la cadena** (ver abajo): 11 archivos cambian. Es la deriva que T31 ya había visto en `asentar`, `ordenar_viviendas`, `aplicar_pisos_locales` y `red_vial`, que **no investigué**; lo que sí está comprobado es que el orquestador no la agrega ni la quita.
8. **No volví a correr `generar_vias_meta`, `catastro`, `cercas`, `jardines`, `cauces`, `infraestructura`, `relieve`, `vias_edificios` ni `ortofoto` sobre Girardota** (descargarían de la red y OSM cambia: no habría comparación válida).

## Qué se hizo, punto por punto del «listo cuando»

| Pieza de la ficha | Estado |
|---|---|
| «Orquestador que corre los scripts en orden» | Hecho: `scripts/armar_municipio.py` (24 pasos). Orden y dependencias abajo. |
| «valida cada salida (cobertura, tamaños…)» | Hecho en `scripts/armar_validar.py` (22 validadores): cobertura del territorio, tamaños, coherencia entre archivos hermanos. Probados con datos buenos y estropeados. |
| «que la calzada cuadre con la rasante» | Hecho (`v_calzada`, `v_asentar_final`): mismas filas calzada–rasante, ≥ 95 % de los vértices de la rasante cae sobre la calzada (Girardota 99,5 %), brecha rasante–relieve medida. |
| «escribe el manifiesto de fuentes» | Hecho: `entregables/armado-municipio/<DANE>/manifiesto-fuentes.json` (cada archivo con huella, paso, y la entrada de `public/data/fuentes.json` que lo cubre con sus licencias y créditos); más `comprobar_licencias.mjs` como último paso. Los archivos sin entrada en `fuentes.json` son error. |
| «Pasa por la cola con 2 procesos como máximo» | Hecho: una corrida real **se encola sola** (`submit`, un trabajo, mínimo de RAM = el mayor de los pasos) y dentro corre de uno en uno; `--procesos` tiene tope 2. Sin la cola en el equipo se detiene. |
| «con su informe de validación» | Hecho: `informe-validacion.md/.json` por municipio. |
| «con una orden se genera public/data para un municipio nuevo» | **No demostrado** (puntos 1–3). |

## Orden de los pasos y qué valida cada uno

Orden deducido leyendo qué archivos lee y escribe cada script (no supuesto) y contrastado con las cabeceras de `binarizar_rasante_calzada.mjs` y `precalcular_sin_industrias.py` y con la memoria del proyecto. El orquestador **calcula** la dependencia entre pasos por archivos compartidos (leo lo que otro escribe; escribo lo que otro lee o escribe) y solo corre juntos los independientes. Notas: `generar_senalizacion` lee `catastro-<id>.json` (por eso va después del catastro, no antes de él como decía la memoria); `generar_ortofoto_s2` usa vías y edificios para proteger zonas; `red_vial_estado` lee la red unificada del IGAC (sin IGAC no hay estado vial); `tallar_corredores` modifica `relieve-<id>.json` en el sitio, así que `relieve_niveles` (el `.bin`) va al final.

| # | paso | script | red | lee → deja | validación (error si…) |
|---|---|---|---|---|---|
| 1 | `relieve` | generar_relieve.py | sí | – → relieve | recuadro = límite oficial + margen; sin celdas vacías; mín/máx declarados = los de la cuadrícula; −100…6000 m; celda 8–80 m |
| 2 | `vias_edificios` | generar_vias_edificios.py | sí | relieve → vias, edificios | vías y edificios > 0; clases 0/1/2; < 1 % fuera del recuadro; **cobertura**: celdas de 550 m del límite oficial con dato ≥ 50 % (aviso < 80 %; Girardota 96 %/95 %) |
| 3 | `vias_meta` | generar_vias_meta.py | sí | vias → vias-meta, senales | mismas filas y mismo orden que `vias` |
| 4 | `cauces` | generar_cauces.py | sí | relieve → cauces | existe (aviso si vacío) |
| 5 | `infraestructura` | generar_infraestructura.py | sí | relieve → infraestructura | opcional: si falla avisa y sigue |
| 6 | `catastro` | generar_catastro_3d.py | sí* | relieve, vias, edificios → catastro, piscinas, canchas, parcelas | listas del mismo largo; cobertura ≥ 50 %; con servicio ArcGIS, algún dato de pisos; sin torres de > 40 pisos |
| 7 | `senalizacion` | generar_senalizacion.py | no | vias, meta, catastro → senales | estructura; aviso si 0 señales |
| 8 | `ortofoto` | generar_ortofoto_s2.py | sí | relieve, vias, edificios → ortofoto jpg | ancho = configuración; proporción = la del recuadro (±3 %); < 2 % negro o blanco puro |
| 9 | `ortofoto_niveles` | generar_ortofoto_niveles.py | no | ortofoto → pirámide | huella de origen = sha256 de la ortofoto; todas las teselas existen |
| 10 | `asentar` | asentar_vias_edificios.py | no | relieve, vias, meta, catastro → rasante, catastro-asentado | `v,w,y,m,l` del mismo largo; 4 valores por vértice; mismas construcciones que el catastro |
| 11 | `tallar` | tallar_corredores.py | no | relieve, rasante → relieve (en sitio) | relieve con «corredores»; existe la copia sin tallar; ninguna celda cambia > 30 m (aviso) |
| 12 | `asentar_2` | asentar_vias_edificios.py | no | igual que 10, sobre el relieve tallado | lo del 10 + **brecha rasante–relieve**: mediana ≤ 2,5 m y p95 ≤ 6 m en vías sin puente (Girardota 1,3 / 2,7) |
| 13 | `red_vial` | red_vial_girardota.py | no | vias, **vias.igac** → red-vial | ≥ 1 tramo. *Bloquea sin `vias.igac`* |
| 14 | `red_vial_unificada` | red_vial_unificada.py | no | → unificada | ≥ 1 tramo |
| 15 | `red_vial_estado` | red_vial_estado.py | no | vias, meta, rasante, unificada → vias-estado | aviso si ningún tramo sin pavimentar |
| 16 | `ordenar_viviendas` | ordenar_viviendas.py | no | catastro-asentado, rasante → catastro-ordenado | conserva ≥ 80 % (aviso < 95 %; Girardota 99,1 %); listas del mismo largo |
| 17 | `cercas` | generar_cercas.py | sí | → cercas | se omite si el catastro no es ArcGIS |
| 18 | `jardines` | generar_jardines.py | sí | → jardines | se omite si el catastro no es ArcGIS |
| 19 | `pisos_imposibles` | corregir_pisos_imposibles.py | no | los 3 catastros, en sitio | ninguno con > 15 pisos |
| 20 | `pisos_locales` | aplicar_pisos_locales.py | no | idem + `insumos/pisos-locales/…` | se omite si no hay archivo (es a mano y opcional) |
| 21 | `calzada` | generar_calzada.py | no | rasante, catastro-ordenado, relieve → calzada | **mismo número de cortes que filas de rasante**; sin polígonos fuera del recuadro; ≥ 95 % de los vértices de la rasante (sin puentes) sobre la calzada; aviso si la zona deja < 90 % del municipio sin calzada unida. *Bloquea sin `vias.calzada_zona`* |
| 22 | `binarizar` | binarizar_rasante_calzada.mjs | no | rasante, calzada → .bin | el propio `--comprobar` (sin pérdida) |
| 23 | `relieve_niveles` | niveles_relieve.mjs | no | relieve, pirámide → relieve.bin | su `--comprobar` |
| 24 | `precalcular_cauces` | precalcular_cauces.mjs | no | cauces, rasante → cauces (clave `p`) | existe la clave `p` |
| – | `fuentes` (final) | comprobar_licencias.mjs | no | todo → manifiesto | cada archivo con entrada en `fuentes.json`; el comprobador de licencias en verde |

Cada paso, además: el script termina con código 0, deja todas sus salidas y ninguna vacía (tiempo límite = 6 × lo estimado); si falla el orquestador se detiene, copia las últimas líneas del log y dice cómo seguir (`--desde <paso>`). Un archivo que un paso idempotente no reescribe (p. ej. la copia sin tallar) es aviso, no error: lo encontré en la primera corrida real, que se detuvo en `tallar` por eso; está corregido y con prueba.

*Con `catastro.tipo = overture` no descarga catastro (solo huellas de Overture/OSM) y los pasos 17–18 se omiten.

**Qué hace cuando falta un dato a mano:** el plan lo marca «bloqueado» con el mensaje exacto (qué clave del archivo de configuración falta y para qué sirve) y también bloquea a los pasos que dependen de él; una corrida real **no empieza** si hay un paso bloqueado dentro de la selección (código de salida 2); en seco lo informa y sale con 2. También bloquea si falta un paquete de Python que el script importa (se detecta leyendo sus `import`). Para correr solo lo que sí se puede, `--hasta`/`--solo`/`--saltar`.

## Cómo comprobé que Girardota no cambió

1. **En seco** (`--en-seco`, sin escribir nada: lo verifica una prueba): valida los 22 pasos con los archivos publicados → todo en verde, 0 errores, 0 avisos. Cifras de referencia de Girardota: ver `entregables/armado-municipio/05308/informe-validacion.md`.
2. **Ejecución real** de los 15 pasos locales (los que no bajan nada: `senalizacion`, `ortofoto_niveles`, `asentar`, `tallar`, `asentar_2`, `red_vial`, `red_vial_unificada`, `red_vial_estado`, `ordenar_viviendas`, `pisos_imposibles`, `pisos_locales`, `calzada`, `binarizar`, `relieve_niveles`, `precalcular_cauces`), por la cola, de uno en uno, con huellas sha256 de **241 archivos** (`public/data/mapa3d` sin teselas 3D, `insumos/asentamiento`, `insumos/geografia`, `insumos/catastro`, `fuentes.json`, `public/img`):
   - orquestador contra **la misma cadena corrida a mano** (script por script, mismos comandos, desde el mismo estado restaurado con git): **0 de 241 archivos distintos**, mismos archivos creados.
   - contra lo publicado (HEAD): cambian 11 archivos, **los mismos con el orquestador y a mano**: `rasante-49.json/.bin`, `calzada-49.json/.bin`, `catastro-49/asentado/ordenado.json`, `cauces-49.json` (clave `p`, que depende de la rasante), `insumos/asentamiento/conflictos-49.geojson`, `insumos/asentamiento/ordenar-49.json`, `insumos/geografia/red-vial-49-google.html`. Es la deriva ya conocida de T31 (arranca en `asentar`) más los 49 polígonos de la calzada (punto 6). **No la investigué.** Los validadores dan verde sobre los datos regenerados (brecha 1,3/2,7 m, cobertura 99,5 %).
   - Revertí todo con `git checkout -- public insumos`: el commit no incluye datos regenerados.
3. **Pruebas** `python -I scripts/armar_municipio_test.py`: 26 pruebas en verde (plan y orden, bloqueos, en seco sin escribir, municipio nuevo bloqueado con sus mensajes, encolado, validadores sobre datos buenos y mutilados, motor con pasos de mentira: orden, parada ante fallo, tope de procesos, opcional, idempotente). `municipio_test.py` (T31): 8 en verde.
4. `npm run build` completo (prebuild incluido, `cmd /c npm run build` por la cola): **en verde** (65 s, pico 0,9 GB). Avisa que el bundle inicial pasa el tope de 700 kB por 3,19 kB: el mismo aviso de T31, no toqué la app. Este worktree no tiene `node_modules`; enlacé el del repositorio principal con una unión de carpeta mientras duró el build y la quité. El prebuild reescribió `public/_headers` solo en saltos de línea; lo revertí.

## Qué no verifiqué

- **Ningún municipio nuevo real**, ni ningún paso de red con el orquestador (puntos 1 y 8).
- Que el modo `catastro.tipo = overture` corra de punta a punta (T31 solo lo probó en seco con datos de Girardota).
- La memoria real de los pasos hijos (puntos 4) y el modo `--procesos 2` con trabajo real.
- Que `python -I` funcione en el intérprete de la cola: el orquestador se lanza con el Python que lo invoca (`Python312`, el que trae shapely), no con el de la cola.
- La causa de la deriva de los 11 archivos ni de los 49 polígonos de la calzada.
- Revisión visual en localhost:4200: no hay cambio de app ni de datos publicados.
- Que `precalcular_sin_industrias.py` y el horneado de teselas sigan siendo coherentes tras estos cambios: no se corrieron.

## Archivos

Nuevos: `scripts/armar_municipio.py`, `scripts/armar_validar.py`, `scripts/armar_municipio_test.py`, `entregables/armado-municipio/05308/{informe-validacion.md,.json,manifiesto-fuentes.json}` (generados con `--validar` sobre los datos publicados; los `logs/` de una corrida real no se versionan). Modificados: `scripts/municipios/05308.json`, `scripts/municipio.py` (texto), `scripts/municipio_test.py` (punto 6).

## Rama y commits

Rama `claude/admiring-cartwright-a08e65`, desde `main` (2862f8bc). Commits: ver `git log`.
