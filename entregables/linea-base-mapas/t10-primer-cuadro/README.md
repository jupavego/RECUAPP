# T10 · Dibujar el terreno antes de terminar la carga del mapa 3D

Medido el 14-dic-2026 en este PC (build de producción, Chromium sin interfaz 1600 × 900, `../t8-etapas/medir_etapas.py`,
3 vueltas frío + caliente = 6 cargas por versión, por la cola de TRADINGBOT). Cada comparación se midió en la misma
franja (una versión justo después de la otra), porque la carga del equipo mueve las cifras ±1,5 s.

## Qué cambia

- **El mapa se ve desde que está el terreno** (~3 s de entrar al mapa). Encima van llegando las capas; se dibuja un cuadro al
  terminar los hitos que más se ven (terreno, vías, cauces, edificios) y a 30 cuadros/s solo mientras alguien mueve la cámara.
  El primer cuadro entra con un fundido de 0,5 s.
- **Sombreadores**: `renderer.compileAsync` (paralelo) en cada hito y al terminar; mientras compila, el bucle no dibuja
  (tope de 3 s).
- **Durante la construcción**: sin hover ni clics (faltan capas), sin resolución dinámica, sin repintar la sombra en cada
  etapa (al terminar se repinta 4 s, como antes).
- **Cargador**: el de pantalla completa queda hasta el primer cuadro; luego un indicador discreto bajo la barra de capas
  («Levantando los edificios… 89 %»), que no captura el ratón (abajo al centro lo tapaba el aviso de privacidad).
  Se puede desplazar la cámara mientras carga; un arrastre que cae durante una etapa que bloquea la página (p. ej. quitar
  industrias) no hace efecto, el siguiente sí (comprobado: ~2 km de desplazamiento).
- **Medición** (`medir-carga.ts`): «primer cuadro» se mide desde que se entra al mapa; nueva marca **`completo`** = primer
  cuadro dibujado con la escena entera. Antes de T10 coincidía con «primer cuadro»; ahora el primer cuadro llega mucho antes.

## Cifras finales (rama unida con main 9f218839: T37, T11, T38), s desde abrir la página, medianas de 6 cargas

| | `primer` | `listo` | `completo` (todo dibujado) |
|---|---|---|---|
| main 9f218839 | 17,4 (15,1–19,1) | **15,2** (13,9–16,0) | 17,4 (= primer) |
| T10 + main | **4,2** (3,2–5,3) | 16,9 (14,9–18,3) | **17,3** (15,1–19,0) |

Datos: `medidas-main.json`, `medidas-unido.json`.

**`listo` sube 1,7 s, pero el mapa completo llega igual (17,3 frente a 17,4 s).** Antes, al quitar el cargador la GPU todavía
tenía que compilar ~40 programas, subir mallas y texturas y pintar la sombra: eso tardaba 1,3–3,6 s *después* de `listo`.
Ahora ese trabajo se hace mientras se construye (en los hitos), así que cae antes de `listo`. Se probó a reducirlo:
- 2 cuadros/s periódicos: +2,5 s sobre `listo`; repintar la sombra en cada etapa costaba ~0,4 s → quitado.
- solo un cuadro por hito: +2,1 s; compilar solo en los hitos y al final (y no en las 13 etapas): +2,2 s frente a su base
  y `completo` +0,3 s (misma franja, antes de unir main; `medidas-antes-5.json`, `medidas-despues.json`).
Bajar más `listo` solo sería aplazar el trabajo de la GPU para después de quitar el cargador (lo que hacía la versión
anterior), sin que el mapa completo llegue antes.

## Verificado

- **Aspecto final** (`capturar.py`, 3d-01, 3d-04, 3d-08; `capturas-antes/` = f20c19d0 y `capturas-despues/` = T10 antes de
  unir main): píxeles que difieren > 16 niveles 1,7 %, 2,5 % y 0,15 %, en nubes, agua y la bandada de pájaros (animados).
- **Memoria al salir** (`memoria-despues.json`, `medir_memoria.py` de F2): heap fuera del mapa 27,5–27,9 MB; escena,
  renderizador y contexto WebGL en 0, igual que F2.
- **Salir a mitad de carga** (`salir-a-mitad.json`, rama unida): a los 3, 5, 8 y 12 s, 0 errores. Carga completa: 0 errores.
- **Cómo se ve la carga**: `carga-despues/` (rama unida; una captura por segundo y `arrastre-*.jpg`).
- **Build de producción** (`npm run build`, con el comprobador de licencias): pasa.

Repetir: `capturar_carga.py` (cabecera) y `../t8-etapas/medir_etapas.py`, por la cola, `--min-ram-mb 3500`.
