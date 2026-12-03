"""Genera supabase/migrations/016_referencias_05308.sql: los objetos válidos del plan y del territorio
de Girardota para la gamificación (tabla public.referencias de la 013).

  dependencia  ← public/data/plan/05308.json  (dependencias: id, nombre)
  linea        ← 05308.json  (lineas: id LE-n)
  sector       ← 05308.json  (sectores: cod)
  programa     ← 05308.json  (programas: cod; padre = sector)
  zona         ← barrios con nombre de public/data/mapa3d/barrios-49.geojson (b-<codigo>)
                 + veredas nombradas en public/data/plan/05308-zonas.json (v-<slug>)

La lista de veredas sale de los informes de seguimiento y puede estar incompleta; la zona de un aporte
es opcional. Volver a correr el script tras cambiar esos archivos y pegar el SQL de nuevo: hace upsert.

Uso:  python -I scripts/generar_referencias_juego.py
"""
import json
import re
import unicodedata
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
DANE = "05308"
SALIDA = RAIZ / "supabase" / "migrations" / "016_referencias_05308.sql"


def slug(texto: str) -> str:
    t = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def q(valor) -> str:
    if valor is None:
        return "NULL"
    return "'" + str(valor).replace("'", "''") + "'"


def main() -> None:
    plan = json.loads((RAIZ / "public/data/plan/05308.json").read_text(encoding="utf-8"))
    barrios = json.loads((RAIZ / "public/data/mapa3d/barrios-49.geojson").read_text(encoding="utf-8"))
    zonas = json.loads((RAIZ / "public/data/plan/05308-zonas.json").read_text(encoding="utf-8"))["zonas"]

    filas: list[tuple[str, str, str, str | None]] = []  # (tipo, codigo, nombre, padre)
    filas += [("dependencia", d["id"], d["nombre"], None) for d in plan["dependencias"]]
    filas += [("linea", l["id"], l["nombre"], None) for l in plan["lineas"]]
    filas += [("sector", s["cod"], s["nombre"], None) for s in plan["sectores"]]
    filas += [("programa", p["cod"], p["nombre"], p.get("sector")) for p in plan["programas"]]
    filas += [
        ("zona", f"b-{f['properties']['codigo']}", f["properties"]["nombre"], "barrio")
        for f in barrios["features"]
        if f["properties"].get("nombre")
    ]
    filas += [("zona", f"v-{slug(nombre)}", nombre, "vereda") for nombre in sorted(zonas)]

    vistos: set[tuple[str, str]] = set()
    for tipo, codigo, _, _ in filas:
        if (tipo, codigo) in vistos:
            raise SystemExit(f"código repetido: {tipo} {codigo}")
        vistos.add((tipo, codigo))

    conteo = {t: sum(1 for f in filas if f[0] == t) for t in ("dependencia", "linea", "sector", "programa", "zona")}
    valores = ",\n".join(
        f"  ({q(tipo)}, {q(DANE)}, {q(codigo)}, {q(nombre.strip())}, {q(padre)})"
        for tipo, codigo, nombre, padre in filas
    )
    resumen = ", ".join(f"{n} {t}" for t, n in conteo.items())

    sql = f"""-- ============================================================
-- 016_referencias_05308.sql
-- Gamificación, fase 1 · paso 5 de 5. Requiere la 013.
-- GENERADO por scripts/generar_referencias_juego.py: no editar a mano.
-- Objetos válidos de Girardota ({DANE}): {resumen}.
-- ============================================================

INSERT INTO public.referencias (tipo, dane, codigo, nombre, padre) VALUES
{valores}
ON CONFLICT (tipo, dane, codigo) DO UPDATE SET
  nombre = EXCLUDED.nombre,
  padre  = EXCLUDED.padre;
"""
    SALIDA.write_text(sql, encoding="utf-8", newline="\n")
    print(f"{SALIDA.relative_to(RAIZ)}: {resumen}")


if __name__ == "__main__":
    main()
