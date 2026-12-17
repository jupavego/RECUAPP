# Propuesta económica RECUAPP – Girardota: bases de costeo

Documento de trabajo (2026-12-12). Las cifras salen de [costeo.py](costeo.py): se cambian los supuestos allí y se vuelve a correr.

## 1. Marcos de referencia adoptados

| Aspecto | Marco | Cómo se usa en la propuesta |
|---|---|---|
| Organización de la propuesta | **Marco de Referencia de Arquitectura Empresarial (MRAE) de MinTIC** y Política de Gobierno Digital (Decreto 767 de 2022) | La propuesta técnica se ordena por sus dominios: información, sistemas de información, infraestructura, seguridad, y uso y apropiación |
| Alcance y estimación | **EDT/WBS (PMBOK)** y **estimación de tres puntos (PERT)** | Cada actividad tiene horas optimistas, probables y pesimistas por perfil, y se usa E = (O + 4M + P) / 6 |
| Tarifas | Tablas de honorarios en **SMMLV**, como las que publican las entidades públicas | Líder técnico: 5 SMMLV · analista de datos y SIG: 3,5 · auxiliar: 2. Se reemplazan por la tabla de Girardota si la hay |
| Seguridad de la información | **MSPI de MinTIC** (alineado con ISO/IEC 27001:2022) y **OWASP ASVS 4.0, nivel 2** | Inventario de activos, análisis de riesgos, controles verificables y prueba de penetración externa |
| Datos personales | **Ley 1581 de 2012** y Decreto 1377 de 2013 | La Alcaldía es responsable del tratamiento y el proponente es encargado: contrato de transmisión, política de tratamiento y autorización de los usuarios de Interactuemos |
| Transparencia y accesibilidad | Ley 1712 de 2014 y **Resolución MinTIC 1519 de 2020** (WCAG 2.1 AA) | Datos abiertos en datos.gov.co y accesibilidad verificada |
| Planeación territorial | **SisPT, KPT y Catálogo de Productos MGA del DNP** | Esquema base de la información (ver §3) |
| Información geográfica | Origen Único Nacional (CTM12, EPSG:9377; Resolución IGAC 370 de 2021) y lineamientos de la ICDE | Coordenadas oficiales y metadatos de cada capa |
| Nivel de servicio | ANS al estilo ITIL | Disponibilidad ≥ 99 % al mes y tiempos de respuesta según severidad |

## 2. Seguridad (componente I.5 + I.6)

- **Acceso:** MFA obligatorio para administradores y enlaces de reporte. Roles de mínimo privilegio (lector, enlace de dependencia, administrador de Planeación) y seguridad por filas (RLS) en PostgreSQL.
- **Trazabilidad:** bitácora inmutable de quién cambió qué dato, cuándo y con qué soporte.
- **Datos:** cifrado en tránsito (TLS y HSTS) y en reposo. Respaldo diario con retención de 30 días y una **prueba de restauración** documentada cada trimestre.
- **Aplicación:** controles de OWASP ASVS nivel 2, CSP, revisión de dependencias y **prueba de penetración por un tercero**, con nueva prueba tras las correcciones.
- **Gobierno:** documentos del MSPI a la medida del sistema: política, análisis de riesgos, plan de tratamiento, plan de continuidad y procedimiento de incidentes.
- **Salida:** los datos son de la Alcaldía, se exportan en CSV o GeoJSON con diccionario de datos, y se entregan en 30 días si termina el contrato. La plataforma y sus mejoras siguen siendo del proponente (licencia de uso no exclusiva; hay que excluir expresamente la presunción de cesión del art. 20 de la Ley 23 de 1982).

## 3. Actualización sin traumatismos: el SisPT como esquema base

Las dependencias ya diligencian las plantillas del SisPT (plan indicativo, plan de acción y seguimiento) con los códigos del Catálogo MGA. Decisión: **RECUAPP acepta ese mismo Excel tal cual** y solo agrega lo que el SisPT no tiene:

1. Una columna o un selector de **localización**: punto en el mapa, vía, barrio, vereda o «todo el municipio», con su nivel de precisión.
2. El **soporte** de cada dato (documento, contrato SECOP, foto).

La carga valida los códigos, muestra qué cambió frente al corte anterior y pide confirmación. Así no se aprende un formato nuevo: se georreferencia el que ya existe. La plantilla histórica de inversión (componente II) usa el mismo esquema para que el pasado y el presente queden en una sola serie.

**Supuesto clave:** todo el componente II depende de cómo entregue Planeación la información. Por eso la Etapa 1 es a precio fijo y la Etapa 2 se cotiza por vigencia según el estado de cada fuente.

## 4. Estimación (resultado de costeo.py)

Tarifas por hora (SMMLV 2026 = $1.750.905; 160 h al mes): líder técnico $54.700 · analista de datos y SIG $38.300 · auxiliar $21.900.

| Id | Actividad | Valor |
|---|---|---:|
| **I** | **Plataforma** | **$49.130.000** |
| I.1 | Gestión del proyecto | 7.275.100 |
| I.2 | Validación de los 244 productos con las 15 dependencias | 6.406.600 |
| I.3 | Módulo de reporte con carga de plantillas SisPT, roles, bitácora y alertas | 10.010.100 |
| I.4 | Configuración de Interactuemos | 3.446.100 |
| I.5 | Seguridad: ASVS nivel 2, MFA, respaldos, MSPI y datos personales | 5.087.100 |
| I.6 | Prueba de penetración externa y nueva prueba | 6.000.000 |
| I.7 | Accesibilidad y datos abiertos | 2.570.900 |
| I.8 | 6 talleres y 4 ejercicios de participación | 6.036.700 |
| I.9 | Manuales y transferencia | 2.297.400 |
| **II** | **Inversión pública histórica georreferenciada (20 vigencias)** | **$42.260.600** |
| II.1 | Etapa 1: inventario, modelo de datos y piloto (precio fijo) | 6.242.300 |
| II.2 | Etapa 2: 10 vigencias digitales × $810.000 · 7 en PDF con texto × $1.269.800 · 3 escaneadas × $2.080.000 | 23.228.600 |
| II.3 | Pesos constantes, análisis territorial e informe | 3.561.600 |
| II.4 | Mapa 3D: línea de tiempo, capas y fichas | 6.728.100 |
| II.5 | Plantilla estándar y protocolo de continuidad | 2.500.000 |
| **III** | **Operación hasta el 31-dic-2027** | **$18.985.400** |
| III.1 | Soporte y mantenimiento (5 meses después de la entrada en producción) | 4.485.400 |
| III.2 | Nube, dominio y mapas: 10 meses × $250.000 | 2.500.000 |
| III.3 | Licencia de uso anual de RECUAPP | 12.000.000 |
| — | Pólizas, si se exigen | 600.000 |
| | **Total** | **$110.976.000** |

**Licencia:** su costo de reposición se estima en unas 1.550 horas de desarrollo (≈ 46.500 líneas de código a 30 líneas por hora) × $54.700 ≈ **$85 M**. La licencia anual cobra el 14 % de eso, dentro del 15 % al 25 % que suele cobrar un software como servicio.

### Escenarios para el alcalde

| Escenario | Incluye | Valor |
|---|---|---:|
| A. Plataforma | I + III + pólizas | ≈ $68,7 M |
| B. Plataforma + diagnóstico histórico | A + II.1 | ≈ $75,0 M |
| C. Completo (20 vigencias) | A + II | ≈ $111,0 M |
| Cada vigencia adicional (hasta 30 años) | según el estado de la fuente | $0,8 a 2,1 M |

Todos quedan por debajo de 3.500 UVT (≈ $183 M), así que se puede seguir como persona natural no responsable de IVA (hay que confirmarlo con un contador).

## 5. Supuestos por confirmar

- La tabla de honorarios de Girardota: no se encontró publicada. Se usaron los rangos habituales en SMMLV.
- La cantidad y el formato real de las vigencias históricas: se resuelve en la Etapa 1.
- El valor de la prueba de penetración: hay que pedir 2 cotizaciones.
- Las estampillas, el ICA y la retención de Girardota: son descuentos sobre el pago y no se suman al precio.
- El inicio del contrato: se supuso marzo de 2027 (10 meses hasta el cierre del mandato).

## 6. Capacidad presupuestal (planes de acción 2026 publicados en girardota.gov.co)

Las cifras son lo apropiado para 2026 con recursos propios. Puede que una parte ya esté comprometida.

| Dependencia | Proyecto (BPIN) | 2026 | Encaje con RECUAPP |
|---|---|---:|---|
| Subsecretaría de Tecnología e Innovación | Desarrollo de productos digitales (202500000023078): software para optimizar procesos públicos + **observatorios de seguimiento** | $162,2 M | Directo: plataforma e histórico |
| Subsecretaría de Tecnología e Innovación | Estrategias de CTeI / PETI (202500000024014) | $130,0 M | Parcial |
| Subsecretaría de Tecnología e Innovación | Fortalecimiento TIC (2024053080097) | $85,0 M | Parcial |
| Subsecretaría de Tecnología e Innovación | Software y hardware (2024053080086) | $370,8 M | Licencias y nube |
| Secretaría de Planeación | Sistema de información | $50,0 M | Directo |
| Secretaría de Planeación | Observatorio territorial | $40,0 M | Directo: histórico de inversión |
| Subsecretaría de Participación | Transparencia y rendición de cuentas (2024053080126) | $20,0 M | Interactuemos |
| Subsecretaría de Participación | Ejercicios de participación (2024053080116) | $49,5 M | Interactuemos |

- La bolsa TIC suma unos $748 M. Lo que encaja de forma directa suma unos $322 M.
- **Ojo:** en el plan indicativo, la meta de «Desarrollos digitales» (2 en el cuatrienio) ya queda cumplida con 2025 y 2026, y no tiene recursos para 2027. Hay que preguntar en qué rubro del presupuesto 2027 quedaría el contrato. También se puede repartir el costo: Tecnología paga la plataforma, Planeación el histórico y el observatorio, y Participación Interactuemos.

## 7. Vigencia 2027

Fuente: plan indicativo del SisPT, programación de 2024. Es solo indicativo. En 2026 el plan de acción asignó $162,2 M a desarrollos digitales cuando el indicativo decía $14,7 M.

- Inversión total programada para 2027: unos **$76.200 M**. El escenario C equivale al 0,15 %.
- 2302003, Desarrollos digitales: **$0** en 2027 (la meta 2 ya se cumple con 2025 y 2026).
- 2302101, Servicios tecnológicos (la meta sube de 23 a 30): $112,3 M (es el monto del programa de Planeación y se repite en varios productos).
- 1202015, Sistemas de información actualizados (2.3.1.6): $33,2 M.
- 2302041, Ejercicios de participación: $18,4 M. 2302007, Documentos metodológicos: $21,0 M.
- Las vías reales para 2027: (1) que el proyecto con BPIN 202500000023078 siga en el presupuesto 2027; (2) la adición de recursos del balance de 2026 en el primer trimestre; (3) repartir el costo entre Tecnología, Planeación y Participación.
- Lo que hay que pedir: el acuerdo de presupuesto 2027 (no está publicado en línea) y el plan de acción 2027 (se publica a más tardar el 31 de enero, Decreto 612 de 2018).
