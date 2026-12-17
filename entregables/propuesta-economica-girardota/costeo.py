"""Modelo de costeo de la propuesta económica RECUAPP – Girardota.
Tarifas en SMMLV 2026; esfuerzo en horas con estimación de tres puntos (PERT).
Correr: python -I costeo.py"""
import sys
sys.stdout.reconfigure(encoding="utf-8")
SMMLV = 1_750_905          # Decreto 1469 de 2025 / 159 de 2026
H_MES = 160
ROLES = {  # rol: (SMMLV/mes, descripción)
    "AR": (5.0, "Líder técnico, arquitecto y desarrollador (proponente)"),
    "AD": (3.5, "Analista de datos y SIG"),
    "AX": (2.0, "Auxiliar de captura y limpieza de datos"),
}
TH = {r: round(v * SMMLV / H_MES, -2) for r, (v, _) in ROLES.items()}

def pert(o, m, p): return int((o + 4 * m + p) / 6 + 0.5)  # redondeo como en bosquejo.html

# (bloque, id, actividad, [(rol, O, M, P)], costo directo)
ITEMS = [
 ("I", "I.1", "Gestión del proyecto (EDT, actas, comités quincenales, informes)", [("AR",100,130,180)], 0),
 ("I", "I.2", "Validación del plan (244 productos) con las 15 dependencias", [("AD",80,120,180),("AR",20,30,45)], 0),
 ("I", "I.3", "Módulo de reporte: carga de plantillas SisPT, roles, bitácora, alertas", [("AR",120,180,260)], 0),
 ("I", "I.4", "Interactuemos: configuración, moderación y reglas de participación", [("AR",40,60,100)], 0),
 ("I", "I.5", "Seguridad: OWASP ASVS nivel 2, MFA, respaldos probados, MSPI y datos personales", [("AR",60,90,140)], 0),
 ("I", "I.6", "Prueba de penetración por un tercero y nueva prueba", [], 6_000_000),
 ("I", "I.7", "Accesibilidad (Res. 1519/2020, WCAG 2.1 AA) y datos abiertos", [("AR",30,45,70)], 0),
 ("I", "I.8", "Capacitación: 6 talleres y 4 ejercicios de participación", [("AR",45,60,80)], 2_700_000),
 ("I", "I.9", "Manuales de usuario y de administración, y transferencia", [("AR",30,40,60)], 0),
 ("II", "II.1", "Etapa 1: inventario de fuentes, modelo de datos y piloto de 3 vigencias", [("AR",30,40,60),("AD",80,100,140)], 0),
 ("II", "II.3", "Pesos constantes (IPC), análisis territorial e informe", [("AD",45,60,90),("AR",15,20,30)], 0),
 ("II", "II.4", "Mapa 3D: línea de tiempo, capas de inversión y fichas de proyecto", [("AR",80,120,180)], 0),
 ("II", "II.5", "Plantilla estándar, formulario georreferenciado y protocolo de continuidad", [("AR",20,30,45),("AD",15,20,30)], 0),
 ("III", "III.1", "Soporte y mantenimiento después de la entrada en producción (5 meses)", [("AR",60,80,110)], 0),
]
# Etapa 2 del histórico: costo por vigencia según el estado de la fuente (horas AD, AX)
VIG = {"digital (Excel, SisPT, FUT, SECOP II)": (12, 16, 10),
       "PDF con texto": (16, 30, 7),
       "escaneado o físico": (20, 60, 3)}
NUBE_MES, MESES_OP = 250_000, 10
LICENCIA = 12_000_000
POLIZAS = 600_000

tot = {}
print("Tarifas por hora:", {r: f"${v:,.0f}" for r, v in TH.items()})
for b, i, nom, esf, cd in ITEMS:
    h = {r: pert(o, m, p) for r, o, m, p in esf}
    v = sum(TH[r] * x for r, x in h.items()) + cd
    tot[b] = tot.get(b, 0) + v
    print(f"{i:6} {v:>13,.0f}  {h}  {nom}")
v2 = 0
for k, (ad, ax, n) in VIG.items():
    c = ad * TH["AD"] + ax * TH["AX"]; v2 += c * n
    print(f"II.2   {c:>13,.0f} por vigencia × {n} = {c*n:,.0f}  ({k})")
tot["II"] += v2
tot["III"] += NUBE_MES * MESES_OP + LICENCIA
print(f"III.2  nube {NUBE_MES*MESES_OP:,.0f} · III.3 licencia {LICENCIA:,}")
sub = sum(tot.values()) + POLIZAS
print({k: f"{v:,.0f}" for k, v in tot.items()}, "pólizas", POLIZAS)
print(f"TOTAL {sub:,.0f}  (3.500 UVT ≈ 183 M)")
