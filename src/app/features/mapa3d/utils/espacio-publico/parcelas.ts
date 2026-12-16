import type { HttpClient } from '@angular/common/http';
import * as THREE from 'three';
import { triangular } from '../calzada';
import { Contornos, EntornoEspacio, EspacioPublico, MallasEspacio, cargarJson, mulberry32 } from './espacio';

/**
 * Lotes de las parcelaciones (catastro, TIPO L sin pisos). No son construcciones: se pintan como parte del paisaje, con el pasto o
 * la tierra de cada lote desvanecido hacia el borde sobre el terreno, la misma luz que él y linderos de seto. Van en dos mallas,
 * partidas en teselas (T13).
 */
export class Parcelas extends MallasEspacio implements EspacioPublico<Contornos> {
  readonly capa = 'parcelas';

  cargar(http: HttpClient, municipio: number) {
    return cargarJson<Contornos>(http, 'parcelas', municipio);
  }

  /** T42 · `porTandas`: con el mapa ya en pantalla (al acercarse) suelta el hilo cada pocos milisegundos. */
  async construir(d: Contornos | null, en: EntornoEspacio, porTandas = false): Promise<void> {
    let desde = performance.now();
    if (!d?.e.length) return;
    const rnd = mulberry32(4242);
    const TONOS = ['#8fb04e', '#a3ba58', '#b7b566', '#bda874', '#94ac52'].map(c => new THREE.Color(c));
    const SETOS = ['#4c8a36', '#5d9a41', '#3f7a33', '#6aa347'].map(c => new THREE.Color(c));
    const mata = new THREE.IcosahedronGeometry(1, 0);
    const forma = mata.getAttribute('position');
    const nueva = () => ({ pos: [] as number[], col: [] as number[], idx: [] as number[], ids: [] as number[], pesos: [] as number[] });
    const suelo = nueva(), seto = nueva();
    const proyeccion = en.proyeccion();
    const alSuelo = (x: number, z: number) => en.alturaSuelo(proyeccion.lon0 + x / proyeccion.mLon, proyeccion.lat0 - z / proyeccion.mLat);
    const sembradas = new Set<string>();                     // los linderos compartidos se siembran una sola vez
    for (const e of d.e) {
      if (porTandas && performance.now() - desde >= 12) {
        if (await en.ceder()) { mata.dispose(); return; }
        desde = performance.now();
      }
      const ring = en.desdeDeltas(e, d.k, 0).map(q => [en.aX(q[0]), en.aZ(q[1]), q[0], q[1]]);
      if (ring.length < 3) continue;
      const cLon = ring.reduce((a, q) => a + q[2], 0) / ring.length, cLat = ring.reduce((a, q) => a + q[3], 0) / ring.length;
      const id = en.idEn(cLon, cLat), peso = id >= 0 ? en.pesoBorde(cLon, cLat, id) : 0;
      const alBorde = (x: number, z: number) => ring.reduce((m, a, n) => {
        const b = ring[(n + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], ll = dx * dx + dz * dz;
        const t = ll > 0 ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / ll)) : 0;
        return Math.min(m, Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t));
      }, Infinity);
      // suelo del lote, partido en trozos de pocos metros para que siga la pendiente y se pueda desvanecer hacia el lindero
      const x: number[] = [], z: number[] = [], base: number[] = [];
      triangular([e], d.k, proyeccion, x, z, base);
      const medios = new Map<string, number>();
      const medio = (a: number, b: number) => {
        const k = a < b ? `${a},${b}` : `${b},${a}`;
        let m = medios.get(k);
        if (m === undefined) { m = x.push((x[a] + x[b]) / 2) - 1; z.push((z[a] + z[b]) / 2); medios.set(k, m); }
        return m;
      };
      let tris = base;
      for (let vuelta = 0; vuelta < 2; vuelta++) {
        const finos: number[] = [];
        for (let t = 0; t < tris.length; t += 3) {
          const [a, b, c] = [tris[t], tris[t + 1], tris[t + 2]], ab = medio(a, b), bc = medio(b, c), ca = medio(c, a);
          finos.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
        }
        tris = finos;
      }
      const tono = TONOS[Math.floor(rnd() * TONOS.length)];
      const ini = suelo.pos.length / 3;
      for (let n = 0; n < x.length; n++) {
        const f = Math.min(1, alBorde(x[n], z[n]) / 5), luz = 0.94 + rnd() * 0.12;
        suelo.pos.push(x[n], alSuelo(x[n], z[n]) + 0.15, z[n]);
        suelo.col.push(tono.r * luz, tono.g * luz, tono.b * luz, 0.28 + 0.6 * f * (2 - f));
        suelo.ids.push(id); suelo.pesos.push(peso);
      }
      for (const n of tris) suelo.idx.push(ini + n);
      // seto del lindero: matas bajas e irregulares, con claros, que no pisan las vías
      for (let n = 0; n < ring.length; n++) {
        const a = ring[n], b = ring[(n + 1) % ring.length], pasos = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.4));
        for (let q = 0; q < pasos; q++) {
          const px = a[0] + (b[0] - a[0]) * q / pasos + (rnd() - 0.5) * 0.7, pz = a[1] + (b[1] - a[1]) * q / pasos + (rnd() - 0.5) * 0.7;
          const celda = `${Math.round(px / 2.2)},${Math.round(pz / 2.2)}`;
          if (sembradas.has(celda) || rnd() < 0.12 || en.distanciaVia(px, pz) < 1.5) continue;
          sembradas.add(celda);
          const r = 0.7 + rnd() * 0.6, y = alSuelo(px, pz) + r * 0.45, giro = rnd() * Math.PI, c = SETOS[Math.floor(rnd() * SETOS.length)];
          const cos = Math.cos(giro), sin = Math.sin(giro), desde = seto.pos.length / 3;
          for (let v = 0; v < forma.count; v++) {
            const fx = forma.getX(v), fy = forma.getY(v), fz = forma.getZ(v);
            seto.pos.push(px + (fx * cos - fz * sin) * r, y + fy * r * 0.8, pz + (fx * sin + fz * cos) * r);
            seto.col.push(c.r, c.g, c.b);
            seto.ids.push(id); seto.pesos.push(peso);
            seto.idx.push(desde + v);
          }
        }
      }
    }
    mata.dispose();
    const montar = (m: ReturnType<typeof nueva>, canales: number, material: THREE.Material) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(m.col, canales));
      geo.setIndex(m.idx);
      geo.computeVertexNormals();
      this.poner(en, 'cultivo', en.teselar(new THREE.Mesh(geo, material)));
      en.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, m.ids, m.pesos);
    };
    montar(suelo, 4, new THREE.MeshLambertMaterial({
      vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }));
    if (porTandas && await en.ceder()) return;
    montar(seto, 3, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  }
}
