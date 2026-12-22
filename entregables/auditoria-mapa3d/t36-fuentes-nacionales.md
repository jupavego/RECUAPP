# T36 — Fuentes nacionales sin licencia confirmada (22-dic-2026)

Alcance: solo las fuentes nacionales del manifiesto `public/data/fuentes.json` que tienen `licencia: "desconocido"`. El catastro del AMVA, el PBOT y los planes de la alcaldía quedan cubiertos por la cláusula C5 del contrato (decisión 13-dic). Las fuentes de EPM, Corantioquia y la Gobernación se tratan más abajo.

El manifiesto **no se modificó**. Los hallazgos son propuestas.

## 1. Directorios de puntos de interés (datos.gov.co) — confirmado en parte

La licencia se leyó del propio portal (API `datos.gov.co/api/views/<id>.json`, campo `licenseId`), no de una página de términos.

| Directorio | Conjunto | Licencia que publica el portal |
|---|---|---|
| MinEducación, sedes educativas | `tgsp-kujm` (Gobernación de Antioquia) y `cfw5-qzt5` (MEN) | CC BY-SA 4.0 |
| MinCulturas, espacios | `te39-v28f` | CC BY-SA 4.0 |
| Mindeporte, escenarios | `4iyy-8sme` | CC BY-SA 4.0 |
| MinSalud, REPS | `c36g-9fc2` | CC BY-SA 4.0 |

CC BY-SA 4.0 **permite uso comercial**, con dos condiciones:
- Citar la entidad (ya está en el campo `f` de cada punto).
- Compartir igual. La capa de puntos derivada (`teselas/*` y los JSON de sitios) quedaría bajo CC BY-SA 4.0, y no se puede cerrar con una licencia más restrictiva. Hay que decidir si se acepta o si esa capa se publica ya con esa licencia.

**Sin confirmar:** RNBP (`DirectorioRNBP.xlsx`), directorio de la Policía de Antioquia, personerías de la Defensoría y puntos de salud con vereda. No los encontré en datos.gov.co, y los Excel de `insumos/` no traen licencia. Hay que buscar su portal de origen.

Propuesta: dividir la entrada «directorios» en una entrada por entidad. Las cuatro confirmadas pasan a `CC-BY-SA-4.0` con `uso_comercial: true`. Las demás se quedan en `desconocido`.

## 2. DANE (PPED, CNPV 2018, MGN, veredas 2020) — probable, sin texto oficial leído

- La página de términos del DANE no respondió desde esta máquina (igual que el 12-dic).
- Los resultados de búsqueda de los términos del portal dicen que se autoriza usar, aprovechar, transformar y analizar la información citando la fuente con una cita textual del DANE. No encontré ninguna restricción de uso comercial para el usuario. La restricción de comercialización que aparece va dirigida a la entidad y a sus servidores.
- No hay licencia Creative Commons. Es una licencia propia del DANE, que se reserva modificarla sin aviso.
- Conclusión: uso libre con cita textual. Para cerrarlo hay que leer los términos en un navegador y copiar la cita exacta, para comprobar que `atribucion` del manifiesto coincide.

Fuentes: [términos del DANE](https://www.dane.gov.co/index.php/terminos-y-condiciones) y [términos de uso (política de uso)](https://www.dane.gov.co/index.php/servicios-al-ciudadano/tramites/ayudas-de-navegabilidad/politica-de-uso).

## 3. No nacionales: requieren pedir autorización

| Fuente | Entidad | Estado |
|---|---|---|
| Redes de acueducto y alcantarillado | EPM | El servicio no publica términos. Pedir autorización escrita. |
| Inventario de emisiones 2021 | Corantioquia | No hay licencia publicada. Pedir autorización. |
| POB_ANT (población 2006-2035) | Gobernación de Antioquia | Solo se usa para comparar con el DANE. Se puede retirar. |
| Mapa Veredal Digital | DAP Gobernación (vía Encuentrala) | Llega de segunda mano. Pedir a la Gobernación o reemplazar con las veredas del DANE (2020). |

## Qué falta para cerrar T36 (criterio «ninguna capa con licencia desconocida»)

1. Leer los términos del DANE en un navegador y fijar la cita.
2. Decidir si se acepta CC BY-SA 4.0 en la capa de puntos de interés.
3. Buscar la licencia de RNBP, Policía, personerías y puntos de salud.
4. Pedir autorización a EPM, Corantioquia y a la Gobernación (o retirar o reemplazar esas capas).
5. El catastro, el PBOT y los planes se cierran al firmar el contrato.
