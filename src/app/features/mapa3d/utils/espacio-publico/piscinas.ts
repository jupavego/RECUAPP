import type { HttpClient } from '@angular/common/http';
import * as THREE from 'three';
import { Contornos, EntornoEspacio, EspacioPublico, MallasEspacio, cargarJson } from './espacio';

/** Una piscina no se levanta más de esto sobre el punto más bajo de su contorno: antes iba al nivel del más alto y dejaba muros de 3 m de mediana. */
const TOPE_PISCINA = 1.2;

/**
 * Piscinas del catastro (NO_CONVENC 020, scripts/generar_catastro_3d.py): lámina de agua nivelada un poco por encima del punto
 * más alto de su contorno y un borde de concreto que baja hasta el terreno más bajo (en ladera, la piscina va sobre una terraza).
 * Antes el catastro las traía como casas de 1 piso. Dos mallas: agua y muro.
 */
export class Piscinas extends MallasEspacio implements EspacioPublico<Contornos> {
  readonly capa = 'piscinas';

  cargar(http: HttpClient, municipio: number) {
    return cargarJson<Contornos>(http, 'piscinas', municipio);
  }

  construir(d: Contornos | null, en: EntornoEspacio): void {
    if (!d?.e.length) return;
    const BORDE = new THREE.Color('#e4e0d6');
    const agua = { pos: [] as number[], idx: [] as number[], ids: [] as number[], pesos: [] as number[] };
    const muro = { pos: [] as number[], col: [] as number[], idx: [] as number[], ids: [] as number[], pesos: [] as number[] };
    for (const e of d.e) {
      const ring = en.desdeDeltas(e, d.k, 0);
      if (ring.length < 3) continue;
      const xs = ring.map(q => en.aX(q[0])), zs = ring.map(q => en.aZ(q[1]));
      if (en.bajoEquipamiento(xs.reduce((a, v) => a + v, 0) / xs.length, zs.reduce((a, v) => a + v, 0) / zs.length)) continue;   // la piscina del INDER, por ejemplo
      const hs = ring.map(q => en.alturaEn(q[0], q[1]));
      const ordenadas = [...hs].sort((u, v) => u - v);
      const nivel = Math.min(ordenadas[Math.floor(ordenadas.length / 2)] + 0.25, ordenadas[0] + TOPE_PISCINA), fondo = ordenadas[0] - 1, tope = nivel + 0.15;
      const cLon = ring.reduce((a, q) => a + q[0], 0) / ring.length, cLat = ring.reduce((a, q) => a + q[1], 0) / ring.length;
      const id = en.idEn(cLon, cLat), peso = id >= 0 ? en.pesoBorde(cLon, cLat, id) : 0;
      // lámina de agua
      const base = agua.pos.length / 3;
      ring.forEach((_, i) => { agua.pos.push(xs[i], nivel, zs[i]); agua.ids.push(id); agua.pesos.push(peso); });
      const contorno = ring.map((_, i) => new THREE.Vector2(xs[i], zs[i]));
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contorno, [])) agua.idx.push(base + a, base + c, base + b);
      // borde: muro del contorno desde el terreno hasta un poco por encima del agua
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length, v = muro.pos.length / 3;
        for (const [x, y, z] of [[xs[i], fondo, zs[i]], [xs[j], fondo, zs[j]], [xs[j], tope, zs[j]], [xs[i], tope, zs[i]]]) {
          muro.pos.push(x, y, z); muro.col.push(BORDE.r, BORDE.g, BORDE.b); muro.ids.push(id); muro.pesos.push(peso);
        }
        muro.idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
      }
    }
    const geoAgua = new THREE.BufferGeometry();
    geoAgua.setAttribute('position', new THREE.Float32BufferAttribute(agua.pos, 3));
    geoAgua.setIndex(agua.idx);
    geoAgua.computeVertexNormals();
    const mallaAgua = new THREE.Mesh(geoAgua, new THREE.MeshStandardMaterial({ color: '#3fb4dc', emissive: '#0e4f6b', emissiveIntensity: 0.25, roughness: 0.12, metalness: 0.1, side: THREE.DoubleSide }));
    mallaAgua.receiveShadow = true;
    const geoMuro = new THREE.BufferGeometry();
    geoMuro.setAttribute('position', new THREE.Float32BufferAttribute(muro.pos, 3));
    geoMuro.setAttribute('color', new THREE.Float32BufferAttribute(muro.col, 3));
    geoMuro.setIndex(muro.idx);
    geoMuro.computeVertexNormals();
    const mallaMuro = new THREE.Mesh(geoMuro, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
    mallaMuro.castShadow = mallaMuro.receiveShadow = true;
    this.poner(en, 'agua', mallaAgua); this.poner(en, 'muro', mallaMuro);
    en.registrarCapa(geoAgua.getAttribute('position') as THREE.BufferAttribute, agua.ids, agua.pesos);
    en.registrarCapa(geoMuro.getAttribute('position') as THREE.BufferAttribute, muro.ids, muro.pesos);
  }
}
