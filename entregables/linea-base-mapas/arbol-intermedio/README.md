# Árbol intermedio para la media distancia (prueba, 2026-12-29)

Entre unos 0,9 y 3,3 km, samán, yarumo, ceiba y guayacán pasan de 184–424 a 35–80 triángulos (`scripts/arbol_intermedio.mjs`).
Solo cambia `arboles.glb` (+7 KB); las teselas siguen igual. `?arbolmedio=0` muestra los de antes.

| Vista (escritorio) | Triángulos | GPU, mediana de 8 rondas |
|---|---:|---:|
| Cantera | 3,26 → 1,82 M | 27,4 → 25,6 ms |
| Calle del parque | 5,51 → 3,65 M | 40,4 → 40,9 ms |
| Parque y catedral | 2,48 → 2,19 M | 33,0 → 34,1 ms |

- **Fluidez:** en este equipo (GTX 750 Ti, 1600×900) solo mejora la cantera, un 7 %. En las otras dos vistas no hay mejora. Con un tercio
  menos de triángulos y el mismo tiempo, los triángulos no son lo que frena aquí; falta averiguar qué es.
- **Imagen:** píxeles de árboles distintos, 0–8 %; diferencia apreciable (más de 24 de 255), 0–1,8 % en escritorio y hasta 2,7 % en teléfono emulado. El control dio 0.
- **Sin probar:** un teléfono real, donde los triángulos podrían pesar más, y el salto al acercarse, cuando entra el modelo completo.
- Los `gl_p50_ms` de `comparacion*.json` no miden la GPU (`gl.finish()` no espera en Chrome); para eso está `medir_gpu.py`. Los triángulos
  de `gpu.json` son algo mayores: ahí no se activó el modo foto, como sí hace `comparar.py`.

Repetir: `../arboles-compartidos/comparar.py` con `--carpeta`, `--vistas` y `--consulta=&arbolmedio=0`; `medir_gpu.py --dist <carpeta>`.
