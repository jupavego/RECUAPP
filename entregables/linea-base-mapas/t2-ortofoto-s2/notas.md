# T2: ortofoto propia de Sentinel-2 2025-2026 en el mapa 3D (2026-12-13)

Las mismas 8 vistas 3D de la línea base (`../2026-12-12/`), con la ortofoto nueva; láminas `antes-despues-<vista>.png`.
Capturadas por la cola de TRADINGBOT (prioridad IDLE), una vista a la vez, contra una compilación de desarrollo servida
en estático. Imagen: `public/data/mapa3d/ortofoto-49.jpg`; escenas, fechas y parámetros en
`entregables/ortofoto-s2/ortofoto-49-manifiesto.json`.

## Cifras

| | Antes (EOX 2020) | Después (Sentinel-2 2025-2026) |
|---|---|---|
| Archivo | 1,61 MB (1 612 273 B) | 1,58 MB (1 577 475 B), JPG calidad 76, no progresivo |
| Tamaño y recuadro | 3072 × 3872 px, 4,17 m/px | igual (mismo recuadro de `relieve-49.json`) |
| Escena construida | 24,3 a 25,7 s | 24,2 a 24,9 s |
| Última descarga | 11,7 a 13,5 s | 11,5 a 12,0 s |
| Pico de Chromium | 2373 a 2681 MB | 2313 a 2443 MB |
| Licencia | CC BY-NC-SA 4.0 (no comercial) | datos Copernicus: libre, también comercial |

Los tiempos de la línea base se tomaron con los servicios de TRADINGBOT detenidos y contra `ng serve`; estos, con los
servicios corriendo y contra la compilación estática. Sirven para decir «no empeora», no para medir una mejora.
Un JPG progresivo del mismo tamaño subía el pico de Chromium unos 180 MB: por eso el script guarda JPG normal.

## Qué cambió en el script y en el mapa

- **Techos claros:** `generar_ortofoto_s2.py` atenúa el 3,4 % de los píxeles. Fuera de la cabecera, los puntos claros
  rodeados de vegetación bajan hacia el brillo de su entorno (casas y bodegas de las laderas). Dentro de los barrios, solo
  en ladera (8° o más), y solo los techos blancos, que bajan a gris claro: así se trata el racimo de techos al norte del
  estadio, que en 3D se pintaba sobre la loma del fondo de 3d-08. El tejido urbano en plano y las tejas no se tocan.
- **Guayacanes:** las especies de los árboles urbanos se sorteaban con el mismo generador que el bosque, y el bosque
  depende de la foto. Ahora los urbanos arrancan de una semilla fija (`SEMILLA_URBANOS`), la que daba la ortofoto de
  EOX: los guayacanes amarillos del parque y de las calles quedan en el mismo sitio que antes. El tinte verde de las
  demás especies sigue saliendo de la foto.

## Para mirar

- **3d-08 calle del parque:** la loma del fondo a la derecha conserva una zona gris clara (son techos reales sin
  edificio modelado encima). Ya no es blanca, pero se nota más que en la de EOX.
- **3d-04 peaje El Trapiche:** a la izquierda del peaje aparecen parches de tierra clara y anaranjada que en 2020 eran
  potrero. No son techos: es tierra removida reciente (obras), y el suavizado no la toca a propósito. Hay que decidir si
  se deja así (es lo que hay hoy) o se trata aparte.
- **3d-05 cantera:** más contraste y tonos de tierra en la zona industrial; la calibración de la cantera contra EOX
  sigue pendiente en T3.
