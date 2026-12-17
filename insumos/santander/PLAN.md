# Santander: recopilación preliminar para la campaña (iniciada 2026-12-06)

Objetivo: reunir los insumos para formular la propuesta PDF y el correo a cada alcaldía, igual que en Antioquia. No es un proyecto nuevo ni lleva el mapa 3D.

## Insumos que pide la propuesta
| Insumo | Antioquia | Santander |
|---|---|---|
| Plan de desarrollo 2024-2027 (PDF, ≥50 págs., sin OCR) | `insumos/plan/subregion …` | por buscar: alcaldías, Gobernación, Kit Territorial DNP |
| Código DANE | `plan_base/index.json` | `insumos/santander/index.json` (hecho, 87) |
| Alcalde/sa y correo | Excel Gobernación 30-oct-2026 | por buscar |
| CC (Planeación, Serv. Administrativos, Educación) | Google sobre `*-antioquia.gov.co` | igual sobre `*-santander.gov.co` |
| Hoja de fuentes | fila «Gobernación de Antioquia» | cambiar a Santander |

## Fases
0. Inventario: 87 municipios + DANE + agrupación. **Hecha salvo la agrupación.**
1. A) PDF de los planes. B) Directorio de alcaldes con correos. C) CC. D) Contexto del departamento (PDET, programas).
2. Enriquecimiento nacional filtrado a 68: población DANE, educación, deporte, cultura, bibliotecas, justicia, SisPT.
3. No ahora: catastro, relieve, luminarias, PBOT, modelos 3D.

## Estado de la Fase 0
- `divipola_68.json`: DIVIPOLA de datos.gov.co (dataset gdxc-w37w), 87 municipios, todos tipo «Municipio».
- `index.json`: dane, municipio, provincia, provincia_verificada. Solo 42 de 87 traen provincia, tomada de una búsqueda web parcial; **las fuentes no coinciden** (6, 7 u 8 provincias; Tona figura en dos). Falta la lista oficial de la Gobernación de Santander.
- Cambios necesarios en el código para Santander:
  - `entregables/campana/campana.py`: ruta fija al Excel de alcaldes de Antioquia (línea 51), `index.json` de Antioquia, texto «subregión de Antioquia».
  - `entregables/muestra-nordeste/generar_nordeste.py:34`: fila de fuentes «Gobernación de Antioquia».
  - `entregables/muestra-municipios/generar_municipios.py`: líneas 103-109 con «125 municipios de Antioquia».
  - `cuerpo.txt`: revisar la frase «Empezamos con Girardota…» (sigue siendo cierta, pero el correo debe dejar claro que el origen es Antioquia).

## Fase 1B: directorio de alcaldes (2026-12-06)
Santander no publica un Excel de alcaldes como el de la Gobernación de Antioquia. Se armó con dos fuentes:
- **Correos y web**: «Universo de entidades» (datos.gov.co, h7zv-k39x, SIGEP): 87 alcaldías activas con correo y página web → `universo_alcaldias_68.json`.
- **Nombre del alcalde**: Blu Radio, 30-oct-2023 (87 nombres) → `alcaldes_blu2023.txt`. Lectura hecha por un agente: verificar antes de usar en un documento.
- Cruce en `alcaldias_candidato.csv`.

Hallazgos:
- El campo «representante» de SIGEP **no es el alcalde** (Bucaramanga trae un funcionario de la Gobernación; 5 vienen en NULL). Solo sirve para contrastar: coincide con la prensa en 64 de 87 municipios.
- Correos: 71 de dominio oficial, 13 personales (hotmail, yahoo, gmail) y 3 con errores de dominio (Puerto Parra, Sabana de Torres, Santa Helena del Opón). Los 16 hay que confirmarlos en el sitio de la alcaldía; no se deducen por patrón.
- Pendiente: confirmar que cada alcalde sigue en el cargo (renuncias, suspensiones, elecciones atípicas) antes del envío.

## Fase 1A: planes de desarrollo (2026-12-06)
- **PDF**: no hay vía automática. La búsqueda web no halló el PDF de Barichara, Zapatoca ni Cabrera (sí Bucaramanga, Floridablanca y Piedecuesta en amb.gov.co, y el acuerdo de Simacota en vLex). Los sitios `*-santander.gov.co` no cargan desde Python (4 de 5 dieron timeout), igual que los de Antioquia. portalterritorial/kpt del DNP no responden.
- **SisPT**: los 87 planes indicativos descargados y legibles en `sispt_plan_indicativo/` (API `https://sispt.dnp.gov.co/api/pu/PDT/Excel/Entidad/{dane}`, con pausa de 3 s). Resumen en `sispt_resumen.csv`: productos por municipio, mínimo 53 (California), mediana 184, máximo 432 (corregido el 2026-12-07: la hoja tiene dos filas de encabezado).
- **Decisión pendiente (usuario)**: el gancho del correo «su plan tiene N páginas» no es posible sin el PDF; alternativa: «N indicadores de producto» desde SisPT.

### Búsqueda de PDF con Google en Chrome (2026-12-07)
- Los PDF de las alcaldías viven en `https://<municipio>santander.micolombiadigital.gov.co/sites/<municipio>santander/content/files/…` y **sí se descargan desde Python** (a diferencia de los `*-santander.gov.co`). Las páginas del portal son JS (2,9 KB sin Chrome); navegar a la página de un plan en Chrome puede iniciar una descarga: no hacerlo.
- Consulta: `site:micolombiadigital.gov.co "plan de desarrollo" <muni> santander filetype:pdf`.
- Rendimiento en las primeras 9 consultas: 3 hallados (Barbosa 154 págs., Cabrera 229, Cepitá 241) en `plan/`; Albania solo trae el plan 2020-2023; Aguada, Aratoca, Barichara, Bucaramanga sin resultado (Bucaramanga está en bucaramanga.gov.co: Acuerdo 007 de 2024).
- **Búsqueda detenida (2026-12-07)**: Google mostró su verificación anti-robots (`google.com/sorry`) en el lote Barrancabermeja…Charalá (8 municipios). Sus resultados «sin PDF» **no son válidos**: repetirlos. No se intentó saltar la verificación. El portal micolombiadigital carga hCaptcha y no tiene sitemap; no se forzó. Quedan 78 municipios sin revisar (todos salvo Aguada, Albania, Aratoca, Barbosa, Barichara, Bucaramanga, Cabrera, Cepitá y Zapatoca).

## Gancho con SisPT (decidido por el usuario, 2026-12-07)
- `entregables/santander/santander.py` (`datos`, `html`, `correos`, `pdf`) y `cuerpo.txt`: reutilizan la plantilla de Antioquia sin tocarla. Salida en `entregables/muestra-santander/`.
- 87 municipios; 71 con correo de dominio oficial (HTML y correo generados). Los 16 restantes quedan excluidos hasta confirmar el correo.
- De los 71, 51 tienen el nombre del alcalde contrastado con SIGEP; los otros 20 solo tienen la fuente de prensa.
- El saludo es «Señor(a) Alcalde(sa)»: no hay fuente oficial del tratamiento.
- Antes de enviar: nombres y cargos vigentes, correos de CC (ninguno aún), los 16 correos pendientes.

- **PDF impresos (2026-12-07)**: los 71 en `entregables/muestra-santander/municipios/`.
- **Borradores en Gmail (2026-12-07)**: 70 en recuaapp@gmail.com, cada uno una sola vez, con su PDF y la tarjeta de firma; sin CC y sin enviar. San Vicente de Chucurí queda fuera (dominio mal escrito en SIGEP). Control en `envios.md` (no volver a correr `santander.py gmail`: lo reescribe).
