# T10 · Dibujar el terreno antes de terminar la carga del mapa 3D

Medido el 14-dic-2026 en este PC (build de producción, Chromium sin interfaz 1600 × 900, `medir_etapas.py` de T8, por la
cola de TRADINGBOT, con trabajos de T37 intercalados). «Antes» = main en f20c19d0.

## Qué cambia

- El bucle dibuja desde que está el **terreno** (~3 s de entrar al mapa); vías, cauces, edificios, árboles y demás
  aparecen encima a medida que se construyen. El primer cuadro entra con un fundido de 0,5 s.
- `presentarCapas()` al final de cada etapa: `renderer.compileAsync` compila en paralelo los sombreadores de lo nuevo;
  mientras compila, el bucle no dibuja (tope de 3 s).
- Durante la construcción: 2 cuadros/s en reposo (intervalo = costo del cuadro × 20, entre 0,5 y 1,5 s), 30/s si alguien
  mueve la cámara; sin hover ni clics (faltan capas), sin resolución dinámica y sin repintar la sombra en cada etapa
  (al terminar se repinta 4 s como antes).
- Cargador: el de pantalla completa queda hasta el primer cuadro; luego un indicador discreto bajo la barra de capas
  («Levantando los edificios… 89 %»), que no captura el ratón. Se puede desplazar la cámara mientras carga.
- `medir-carga.ts`: «primer cuadro» se mide desde que se entra al mapa.

## Cifras (s desde abrir la página)

| | `primer` | `listo` |
|---|---|---|
| Antes (12 cargas, 2 tandas) | mediana 24,6 (22,4–28,7) | mediana 22,2 (20,5–25,2) |
| Después (6 cargas, versión final) | **mediana 4,3** (3,4–5,2; caliente 3,4–3,6, frío 4,9–5,2) | mediana 24,1 (21,9–27,3) |

Datos: `medidas-antes.json`, `medidas-antes-2.json`, `medidas-despues.json`.
`listo` sube ~1,9 s (frente a la tanda de «antes» medida justo después, 21,5 → 24,1: ~2,5 s). La mitad es el primer cuadro (compilar
y pintar la sombra), que antes se pagaba *después* de `listo`; el resto es dibujar a 2 cuadros/s. Una versión intermedia que
casi no dibujaba durante la carga daba 23,4 s: el costo de construir en este rango de carga del equipo es ruidoso (±1,5 s).
**Pendiente:** bajar más ese sobrecosto (p. ej. 1 cuadro/s en reposo, o no dibujar durante cauces/edificios).

## Verificado

- Aspecto final (`capturar.py`, 3d-01, 3d-04, 3d-08; `capturas-antes/` y `capturas-despues/`): píxeles que difieren > 16
  niveles 2,75 %, 1,22 % y 0,12 %: nubes, agua y la bandada de pájaros (animados). Mismo aspecto.
- Memoria al salir (`memoria-despues.json`, `medir_memoria.py` de F2): heap fuera del mapa 27,6–27,9 MB, escena,
  renderizador y contexto WebGL en 0, igual que F2.
- Salir a mitad de carga a los 3, 5, 8, 12 y 18 s (`salir-a-mitad.json`): 0 errores. Carga completa: 0 errores.
- Cómo se ve la carga: `carga-despues/` (una captura por segundo, y `arrastre-*.jpg` tras arrastrar el mapa a mitad).
- Build de producción (`npm run build`, con el comprobador de licencias) pasa.

Repetir: `capturar_carga.py` (cabecera) y `../t8-etapas/medir_etapas.py`, por la cola, `--min-ram-mb 3500`.
