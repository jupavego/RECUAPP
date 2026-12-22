"""T31 · Pruebas de scripts/municipio.py: la configuración de Girardota debe dar los mismos valores que antes estaban escritos en los
scripts (los literales de abajo son los de la versión anterior a T31). Uso:  python -I scripts/municipio_test.py"""
import json, sys, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import municipio

RAIZ = municipio.RAIZ


class Girardota(unittest.TestCase):
    M = municipio.cargar('05308')

    def test_claves_equivalentes(self):
        for k in ('05308', '49', 49):
            self.assertEqual(municipio.cargar(k).dane, '05308')
        self.assertEqual(municipio.desde_argv([]).id, 49)
        self.assertEqual(municipio.desde_argv(['--refrescar']).id, 49)
        self.assertEqual(municipio.desde_argv(['05308', '--refrescar']).id, 49)
        self.assertEqual(municipio.desde_argv(['--x', '49', '900']).id, 49)

    def test_relieve_igual_al_literal_anterior(self):
        # generar_relieve.py: oeste, sur, este, norte = m['b']; oeste -= 0.012; sur -= 0.012; este += 0.012; norte += 0.012
        o, s, e, n = json.loads((RAIZ / 'public/data/mapa/municipios.json').read_text(encoding='utf-8'))['municipios'][49]['b']
        self.assertEqual(self.M.recuadro_con_margen, [o - 0.012, s - 0.012, e + 0.012, n + 0.012])
        self.assertEqual((self.M.relieve['zoom'], self.M.relieve['paso_m'], self.M.relieve['margen_grados']), (13, 25, 0.012))
        rel = json.loads((RAIZ / 'public/data/mapa3d/relieve-49.json').read_text(encoding='utf-8'))
        self.assertEqual(rel['bbox'], self.M.recuadro_con_margen)      # el relieve publicado sale de ese recuadro

    def test_ortofoto(self):
        self.assertEqual(self.M.ortofoto, {'fuente': 'sentinel-2', 'epsg': 32618, 'ancho': 3072, 'desde': '2025-01-01', 'hasta': '2026-12-10'})

    def test_vias(self):
        self.assertEqual(set(self.M.vias['osm_ids_excluidos']), {1082917732, 1082917733, 1175551339, 1175551340})
        self.assertEqual([(tuple(a), tuple(b)) for a, b in self.M.vias['uniones']], [((-7548036, 640433), (-7548035, 640439))])
        # T32: 900 era el radio por omisión del código, pero lo publicado (319/2525/6547 polígonos) se generó con un radio que abarca todo el municipio
        self.assertEqual(self.M.vias['calzada_zona'], [170.0, -60.0, 100000.0])
        self.assertEqual(self.M.vias['igac'], 'insumos/geografia/igac_vias_girardota.geojson')

    def test_catastro(self):
        c = self.M.catastro_arcgis()
        self.assertEqual(c['servicio'], 'https://portalidem.metropol.gov.co/server/rest/services/Girardota_Catastro/MapServer')
        self.assertEqual(c['capas'], {'urbanas': 4, 'rurales': 5})
        self.assertEqual(','.join(c['campos'][k] for k in ('predio', 'uso', 'pisos', 'tipo', 'no_convencional', 'sotanos')),
                         'PK_PREDIOS,USO,NO_PISOS,TIPO,NO_CONVENC,NO_SOTANOS')
        self.assertEqual((c['codigos']['piscina'], c['codigos']['cancha'], c['codigos']['lote'], c['codigos']['usos']), ('020', '077', 'L', {'C': 1, 'I': 2}))
        self.assertEqual([tuple(x) for x in c['canchas_cubiertas']], [(6.378671, -75.443635), (6.375174, -75.444422), (6.376022, -75.447863)])
        self.assertEqual([tuple(x) for x in c['zonas_urbanizacion']], [(-75.4513, -75.4486, 6.3705, 6.3727)])

    def test_comprobar_sin_problemas(self):
        self.assertEqual(municipio.comprobar(self.M), [])


class MunicipioNuevoEnSeco(unittest.TestCase):
    """Un borrador (sin catastro) es una configuración válida; no se escribe ni se descarga nada."""

    def test_borrador_sin_catastro(self):
        b = municipio.borrador('05002')   # Abejorral: solo lee municipios.json e insumos/plan_base/index.json
        m = municipio.Municipio(b)
        self.assertEqual(municipio.comprobar(m), [])
        self.assertIsNone(m.catastro_arcgis())
        o, s, e, n = m.recuadro_con_margen
        self.assertTrue(o < e and s < n)

    def test_desconocido(self):
        with self.assertRaises(SystemExit):
            municipio.cargar('99999')


if __name__ == '__main__':
    unittest.main()
