"""T32 · Pruebas del orquestador (scripts/armar_municipio.py) y de sus validadores (scripts/armar_validar.py).
Uso:  python -I scripts/armar_municipio_test.py        (~1 min; no descarga nada y no escribe en el repositorio)

Las pruebas de ejecución usan una carpeta temporal y pasos de mentira; las de validación, una copia mutilada de los datos de Girardota."""
import contextlib, io, json, shutil, subprocess, sys, tempfile, time, unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent))
import municipio
import armar_municipio as A
import armar_validar as V

RAIZ = municipio.RAIZ
M = municipio.cargar('05308')


def correr(argv):
    """main() con la salida capturada → (código, texto)."""
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf):
        try:
            rc = A.main(argv)
        except SystemExit as ex:
            rc = ex.code if isinstance(ex.code, int) else 1
            buf.write(str(ex.code) if not isinstance(ex.code, int) else '')
    return rc, buf.getvalue()


class Plan(unittest.TestCase):
    def test_ningun_paso_lee_algo_que_solo_escribe_uno_posterior(self):
        pasos = A.cadena_de_pasos(M)
        for i, x in enumerate(pasos):
            for e in x['entradas']:
                antes = any(e in y['salidas'] for y in pasos[:i])
                despues = [y['p'].id for y in pasos[i + 1:] if e in y['salidas']]
                if despues and not antes and e not in x['salidas']:
                    self.fail(f'{x["p"].id} lee {e}, que solo escribe un paso posterior ({despues})')

    def test_orden_de_la_cadena_de_la_malla_vial(self):
        ids = [x['p'].id for x in A.cadena_de_pasos(M)]
        cadena = ['relieve', 'vias_edificios', 'vias_meta', 'catastro', 'senalizacion', 'asentar', 'tallar', 'asentar_2', 'red_vial_estado',
                  'ordenar_viviendas', 'pisos_imposibles', 'calzada', 'binarizar', 'precalcular_cauces']
        pos = [ids.index(c) for c in cadena]
        self.assertEqual(pos, sorted(pos), 'el orden documentado en binarizar_rasante_calzada.mjs / precalcular_sin_industrias.py')
        self.assertLess(ids.index('ortofoto_niveles'), ids.index('relieve_niveles'))
        self.assertLess(ids.index('tallar'), ids.index('relieve_niveles'))

    def test_bloqueos_por_archivos_compartidos(self):
        b = {x['p'].id: x['bloqueos'] for x in A.cadena_de_pasos(M)}
        self.assertIn('tallar', b['asentar_2'])
        self.assertIn('asentar', b['tallar'])
        self.assertIn('calzada', b['binarizar'])
        self.assertEqual(b['relieve'], [])
        # los extras de red que solo leen el relieve pueden ir a la vez
        self.assertNotIn('cauces', b['infraestructura'])
        self.assertNotIn('infraestructura', b['cauces'])

    def test_cada_paso_apunta_a_un_script_y_a_un_validador_que_existen(self):
        for p in A.PASOS:
            self.assertTrue((RAIZ / p.cmd[0]).exists(), p.cmd[0])
            if p.validador:
                self.assertIn(p.validador, V.VALIDADORES)

    def test_seleccion(self):
        a = A.analizar(['05308', '--desde', 'asentar', '--hasta', 'tallar'])
        self.assertEqual(A.seleccionar(A.cadena_de_pasos(M), a), ['asentar', 'tallar'])
        a = A.analizar(['05308', '--solo', 'relieve,cauces', '--saltar', 'cauces'])
        self.assertEqual(A.seleccionar(A.cadena_de_pasos(M), a), ['relieve'])
        with self.assertRaises(SystemExit):
            A.seleccionar(A.cadena_de_pasos(M), A.analizar(['05308', '--solo', 'noexiste']))


class EnSeco(unittest.TestCase):
    def test_girardota_en_seco_valida_todo_y_no_escribe(self):
        existia = (RAIZ / 'entregables/armado-municipio').exists()
        rc, txt = correr(['05308', '--en-seco'])
        self.assertEqual(rc, 0, txt[:2000])
        self.assertIn('Resultado: sin errores', txt)
        self.assertEqual((RAIZ / 'entregables/armado-municipio').exists(), existia, 'el modo en seco no escribe')

    def test_municipio_nuevo_en_seco_se_detiene_con_lo_que_falta_a_mano(self):
        with tempfile.TemporaryDirectory() as t:
            cfg = municipio.borrador('05002')
            (Path(t) / '05002.json').write_text(json.dumps(cfg), encoding='utf-8')
            with mock.patch.object(municipio, 'CARPETA', Path(t)):
                rc, txt = correr(['05002', '--en-seco'])
        self.assertEqual(rc, 2, txt[:1500])
        self.assertIn('NO se puede armar todavía', txt)
        self.assertIn('a mano: vias.igac', txt)
        self.assertIn('a mano: vias.calzada_zona', txt)
        self.assertIn('omitido: el municipio no tiene catastro por servicio ArcGIS', txt)
        for i in ('red_vial', 'calzada', 'binarizar'):
            self.assertRegex(txt, rf'\| `{i}` \| bloqueado')

    def test_una_corrida_real_con_pasos_bloqueados_no_corre_nada(self):
        with tempfile.TemporaryDirectory() as t:
            (Path(t) / '05002.json').write_text(json.dumps(municipio.borrador('05002')), encoding='utf-8')
            with mock.patch.object(municipio, 'CARPETA', Path(t)), mock.patch.object(A, 'ejecutar') as ej, mock.patch.object(A, 'por_la_cola') as cola:
                rc, txt = correr(['05002'])
        self.assertEqual(rc, 2)
        ej.assert_not_called(); cola.assert_not_called()
        self.assertIn('no pueden correr', txt)

    def test_la_corrida_real_se_encola_y_sin_cola_se_detiene(self):
        with mock.patch.object(A, 'COLA_PYTHON', Path('C:/no/existe/python.exe')):
            with self.assertRaises(SystemExit) as c:
                A.por_la_cola(M, A.cadena_de_pasos(M), ['relieve'], ['05308'])
        self.assertIn('cola de trabajos', str(c.exception.code))
        llamadas = []
        with mock.patch.object(A.subprocess, 'run', side_effect=lambda cmd, **k: llamadas.append(cmd) or mock.Mock(returncode=7)):
            with self.assertRaises(SystemExit) as c:
                A.por_la_cola(M, A.cadena_de_pasos(M), ['calzada'], ['05308', '--solo', 'calzada'])
        self.assertEqual(c.exception.code, 7)
        cmd = llamadas[0]
        self.assertIn('submit', cmd); self.assertIn('--en-cola', cmd)
        self.assertEqual(cmd[cmd.index('--min-ram-mb') + 1], '3000')


class Validadores(unittest.TestCase):
    """Cada validador debe pasar con los datos publicados de Girardota y fallar con una copia estropeada."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = Path(tempfile.mkdtemp())
        (cls.tmp / 'mapa3d').mkdir()
        for n in ('relieve', 'vias', 'vias-meta', 'rasante', 'calzada', 'catastro', 'catastro-asentado', 'catastro-ordenado', 'edificios', 'cauces', 'senales'):
            shutil.copy(V.DATOS / f'{n}-49.json', cls.tmp / 'mapa3d')

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def con_datos(self, **cambios):
        """Contexto: V.DATOS apunta a la copia; cambios = {nombre: función que modifica el JSON}."""
        d = Path(tempfile.mkdtemp(dir=self.tmp))
        for f in (self.tmp / 'mapa3d').glob('*.json'):
            shutil.copy(f, d / f.name)
        for n, fn in cambios.items():
            p = d / f'{n}-49.json'
            j = json.loads(p.read_text(encoding='utf-8')); fn(j)
            p.write_text(json.dumps(j), encoding='utf-8')
        return mock.patch.object(V, 'DATOS', d)

    def test_publicados_pasan(self):
        with self.con_datos():
            for nombre in ('relieve', 'vias_edificios', 'vias_meta', 'catastro', 'asentar_final', 'calzada', 'ordenar_viviendas', 'cauces'):
                m, e, a = V.VALIDADORES[nombre](M)
                self.assertEqual(e, [], f'{nombre}: {e}')

    def test_relieve_de_otro_recuadro(self):
        def mover(r): r['bbox'] = [x + 0.5 for x in r['bbox']]
        with self.con_datos(relieve=mover):
            self.assertTrue(any('no es el del límite oficial' in x for x in V.v_relieve(M)[1]))

    def test_relieve_con_celdas_sin_dato(self):
        import base64, numpy as np
        def romper(r):
            dm = np.frombuffer(base64.b64decode(r['dm']), dtype='<i2').copy(); dm[:50] = -32768
            r['dm'] = base64.b64encode(dm.tobytes()).decode()
        with self.con_datos(relieve=romper):
            self.assertTrue(any('sin dato' in x for x in V.v_relieve(M)[1]))

    def test_vias_de_otra_zona_o_incompletas(self):
        def corrimiento(v): v['v'] = [[f[0], f[1] + 3_000_000] + f[2:] for f in v['v']]
        with self.con_datos(vias=corrimiento):
            e = V.v_vias_edificios(M)[1]
            self.assertTrue(any('fuera del recuadro' in x for x in e), e)
        with self.con_datos(vias=lambda v: v.update(v=v['v'][:40])):
            e = V.v_vias_edificios(M)[1]
            self.assertTrue(any('del territorio' in x for x in e), e)

    def test_meta_desordenada(self):
        with self.con_datos(**{'vias-meta': lambda m: m.update(v=m['v'][:-1])}):
            self.assertTrue(any('mismas y en el mismo orden' in x for x in V.v_vias_meta(M)[1]))

    def test_rasante_lejos_del_relieve(self):
        def subir(r):
            for fila in r['y']:
                fila[0] += 20000                     # 200 m más alto en el primer punto de cada vía
        with self.con_datos(rasante=subir):
            e = V.v_asentar_final(M)[1]
            self.assertTrue(any('se separa del relieve' in x for x in e), e)

    def test_calzada_que_no_cuadra_con_la_rasante(self):
        with self.con_datos(calzada=lambda c: c.update(cortes=c['cortes'][:-5])):
            e = V.v_calzada(M)[1]
            self.assertTrue(any('deben ser las mismas' in x for x in e), e)
        with self.con_datos(calzada=lambda c: c.update(principal=c['principal'][:3], local=c['local'][:3])):
            e = V.v_calzada(M)[1]
            self.assertTrue(any('no cuadra con la rasante' in x for x in e), e)

    def test_catastro_con_listas_desiguales(self):
        with self.con_datos(catastro=lambda c: c.update(p=c['p'][:-1])):
            self.assertTrue(any('«p»' in x for x in V.v_catastro(M)[1]))

    def test_ordenar_que_pierde_casas(self):
        def recortar(c):
            n = len(c['e']) // 2
            for k in ('e', 'p', 'u', 'r', 's', 'n', 'a', 'f'):
                if k in c: c[k] = c[k][:n]
        with self.con_datos(**{'catastro-ordenado': recortar}):
            self.assertTrue(any('descartó' in x for x in V.v_ordenar_viviendas(M)[1]))

    def test_polilinea_del_limite(self):
        pol = V.poligono_limite(M)
        self.assertAlmostEqual(pol.bounds[0], M.recuadro[0], 3)
        self.assertAlmostEqual(pol.bounds[3], M.recuadro[3], 3)

    def test_fuentes_cubre_los_archivos_del_municipio(self):
        archivos = [s for x in A.cadena_de_pasos(M) if not x['omitido'] for s in x['salidas'] if s.startswith('public/')]
        self.assertEqual(V.sin_entrada_en_fuentes([a[len('public/'):] for a in archivos]), [])
        self.assertEqual(V.sin_entrada_en_fuentes(['data/mapa3d/algo-nuevo-49.json']), ['data/mapa3d/algo-nuevo-49.json'])


class Ejecucion(unittest.TestCase):
    """El motor con pasos de mentira en una carpeta temporal: orden, tope de procesos, parada ante un fallo, informe."""

    def montar(self, t, pasos):
        raiz = Path(t)
        (raiz / 'scripts').mkdir()
        for i in ('a', 'b', 'c', 'd'):
            (raiz / 'scripts' / f'paso_{i}.py').write_text(
                "import sys, time, pathlib\n"
                "time.sleep(float(sys.argv[2]))\n"
                "if sys.argv[3:4] == ['fallar']: sys.exit(3)\n"
                f"pathlib.Path('salida_{i}.txt').write_text('{i}')\n", encoding='utf-8')
        return raiz

    def paso(self, i, entradas, salidas, **k):
        return A.Paso(i, f'paso {i}', [f'scripts/paso_{i}.py', '{dane}', '0.5'] + k.pop('extra', []), entradas, salidas, **k)

    def correr(self, pasos, procesos=1, extra_fallo=None):
        with tempfile.TemporaryDirectory() as t:
            raiz = self.montar(t, pasos)
            args = A.analizar(['05308', '--procesos', str(procesos)])
            with mock.patch.object(A, 'RAIZ', raiz), mock.patch.object(V, 'RAIZ', raiz), mock.patch.object(A, 'PASOS', pasos):
                lista = A.cadena_de_pasos(M)
                A.evaluar(M, lista, [p.id for p in pasos])
                buf = io.StringIO()
                t0 = time.time()
                with contextlib.redirect_stdout(buf):
                    res, fallo = A.ejecutar(M, lista, [p.id for p in pasos], args, raiz / 'armado')
                return res, fallo, time.time() - t0, [l for l in buf.getvalue().splitlines() if l.startswith('▶')], raiz

    def test_orden_y_parada_ante_un_fallo(self):
        pasos = [self.paso('a', [], ['salida_a.txt']), self.paso('b', ['salida_a.txt'], ['salida_b.txt'], extra=['fallar']),
                 self.paso('c', ['salida_b.txt'], ['salida_c.txt'])]
        res, fallo, _, lanzados, _ = self.correr(pasos)
        self.assertEqual(fallo, 'b')
        self.assertEqual(lanzados, ['▶ a: paso a', '▶ b: paso b'])
        self.assertNotIn('c', res)
        self.assertTrue(any('código 3' in x for x in res['b']['errores']))

    def test_un_paso_que_no_deja_su_salida_es_un_error(self):
        pasos = [self.paso('a', [], ['salida_a.txt', 'salida_que_no_existe.txt'])]
        res, fallo, *_ = self.correr(pasos)
        self.assertEqual(fallo, 'a')
        self.assertTrue(any('no dejó salida_que_no_existe.txt' in x for x in res['a']['errores']))

    def test_dos_procesos_solo_para_pasos_independientes(self):
        pasos = [self.paso('a', [], ['salida_a.txt']), self.paso('b', [], ['salida_b.txt']),
                 self.paso('c', ['salida_a.txt', 'salida_b.txt'], ['salida_c.txt']), self.paso('d', [], ['salida_d.txt'])]
        _, fallo, seg_dos, *_ = self.correr(pasos, procesos=2)
        _, _, seg_uno, *_ = self.correr(pasos, procesos=1)
        self.assertIsNone(fallo)
        self.assertLess(seg_dos, seg_uno - 0.4, f'con 2 procesos debía tardar menos ({seg_dos:.1f} s contra {seg_uno:.1f} s)')

    def test_opcional_fallido_avisa_y_sigue(self):
        pasos = [self.paso('a', [], ['salida_a.txt'], extra=['fallar'], opcional=True), self.paso('b', [], ['salida_b.txt'])]
        res, fallo, *_ = self.correr(pasos)
        self.assertIsNone(fallo)
        self.assertEqual(res['a']['errores'], []); self.assertIn('paso opcional', res['a']['avisos'][0])
        self.assertIn('b', res)

    def test_paso_idempotente_que_no_reescribe_su_salida_avisa_pero_no_falla(self):
        # hallazgo de la primera corrida real sobre Girardota: tallar_corredores no reescribe su copia sin tallar si ya existe
        with tempfile.TemporaryDirectory() as t:
            raiz = Path(t); (raiz / 'salida.txt').write_text('x')
            import os; os.utime(raiz / 'salida.txt', (1, 1))
            p = A.Paso('i', 'idempotente', ['x.py'], [], ['salida.txt'])
            with mock.patch.object(A, 'RAIZ', raiz):
                m, e, a = A.validar_paso(M, {'p': p, 'salidas': ['salida.txt']}, t0=time.time())
            self.assertEqual(e, []); self.assertTrue(any('no se reescribió' in x for x in a))
            with mock.patch.object(A, 'RAIZ', raiz):
                m, e, a = A.validar_paso(M, {'p': p, 'salidas': ['no_esta.txt']}, t0=time.time())
            self.assertTrue(any('no dejó no_esta.txt' in x for x in e))

    def test_tope_de_dos_procesos(self):
        pasos = [self.paso(i, [], [f'salida_{i}.txt']) for i in 'abcd']
        with mock.patch.object(A, 'MAX_PROCESOS', 2):
            args = A.analizar(['05308', '--procesos', '2'])
        self.assertLessEqual(min(args.procesos, A.MAX_PROCESOS), 2)
        with self.assertRaises(SystemExit):
            A.analizar(['05308', '--procesos', '3'])


if __name__ == '__main__':
    unittest.main(verbosity=1)
