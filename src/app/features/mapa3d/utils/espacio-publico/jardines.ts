import type { HttpClient } from '@angular/common/http';
import * as THREE from 'three';
import { EntornoEspacio, EspacioPublico, MallasEspacio, cargarJson } from './espacio';

/** scripts/generar_jardines.py: contornos de patios y jardines del casco urbano (j) y puntos de árboles (a) y matas (m) de cada uno. */
export interface DatosJardines {
  k: number;
  j: number[][];
  a: number[][];
  m: number[][];
}

/**
 * Patios y jardines de los predios urbanos: césped o patio a ras del terreno, con matas y flores repartidas. Una malla por
 * tesela del casco urbano (TESELA m), armadas por tandas de ~25 ms. Los árboles de los patios (`a`) los siembra la vegetación.
 */
export class Jardines extends MallasEspacio implements EspacioPublico<DatosJardines> {
  readonly capa = 'jardines';

  cargar(http: HttpClient, municipio: number) {
    return cargarJson<DatosJardines>(http, 'jardines', municipio);
  }

  async construir(d: DatosJardines | null, en: EntornoEspacio): Promise<void> {
    if (!d?.j.length) return;
    const CESPED = ['#6fb050', '#78b857', '#68a84b', '#82c061'].map(c => new THREE.Color(c));
    const PATIO = ['#b9a98a', '#a8a79f', '#c2b59b'].map(c => new THREE.Color(c));
    const VERDES = ['#2f7d32', '#3c8d40', '#4a9a45', '#2a7030'].map(c => new THREE.Color(c));
    const FLORES = ['#e53935', '#ec407a', '#fdd835', '#ab47bc', '#ff7043', '#f5f5f5'].map(c => new THREE.Color(c));
    const ALZA = 1.6;
    type Tesela = { pos: number[]; col: number[]; idx: number[]; ids: number[]; pesos: number[] };
    const teselas = new Map<number, Tesela>();
    const unJardin = (c: (typeof d.j)[number], n: number): void => {
      const ring = en.desdeDeltas(c, d.k, 0);
      if (ring.length < 3) return;
      const xs = ring.map(q => en.aX(q[0])), zs = ring.map(q => en.aZ(q[1]));
      const cLon = ring.reduce((a, q) => a + q[0], 0) / ring.length, cLat = ring.reduce((a, q) => a + q[1], 0) / ring.length;
      if (en.bajoHuellaEquipamiento(en.aX(cLon), en.aZ(cLat))) return;      // el césped no cubre el modelo que reemplaza a esa parte de la manzana
      const id = en.idEn(cLon, cLat), peso = id >= 0 ? en.pesoBorde(cLon, cLat, id) : 0;
      const azar = (((n + 1) * 2654435761) >>> 0) % 1000 / 1000;
      const patio = azar > 0.8;
      const suelo = patio ? PATIO[n % PATIO.length] : CESPED[n % CESPED.length];
      const clave = en.claveTesela(en.aX(cLon), en.aZ(cLat));
      let t = teselas.get(clave);
      if (!t) teselas.set(clave, t = { pos: [], col: [], idx: [], ids: [], pesos: [] });
      const { pos, col, idx, ids, pesos } = t;
      const poner = (x: number, y: number, z: number, k: THREE.Color) => {
        pos.push(x, y, z); col.push(k.r, k.g, k.b); ids.push(id); pesos.push(peso);
        return pos.length / 3 - 1;
      };
      const base = pos.length / 3;
      ring.forEach(([lo, la], i) => poner(xs[i], en.alturaEn(lo, la) + ALZA, zs[i], suelo));
      for (const [a, b, c2] of THREE.ShapeUtils.triangulateShape(ring.map((_, i) => new THREE.Vector2(xs[i], zs[i])), [])) idx.push(base + a, base + b, base + c2);
      if (patio) return;
      // matas: una pirámide baja y abierta por debajo; cerca de un tercio llevan flores
      const m = d.m[n] ?? [];
      for (let i = 0; i < m.length; i += 2) {
        const lo = m[i] / d.k, la = m[i + 1] / d.k, x = en.aX(lo), z = en.aZ(la), y = en.alturaEn(lo, la) + ALZA;
        const h = (((n * 31 + i) * 2654435761) >>> 0) % 1000 / 1000;
        const flor = h > 0.66, r = flor ? 1.1 : 1.5 + h * 1.2, alto = flor ? 1.5 : 2.6 + h * 1.5;
        const cima = flor ? FLORES[Math.floor(h * 100) % FLORES.length] : VERDES[Math.floor(h * 100) % VERDES.length];
        const aro = VERDES[(n + i) % VERDES.length];
        const v0 = poner(x, y + alto, z, cima);
        const giro = h * Math.PI;
        const anillo = [0, 1, 2, 3].map(q => poner(x + Math.cos(giro + q * Math.PI / 2) * r, y, z + Math.sin(giro + q * Math.PI / 2) * r, aro));
        for (let q = 0; q < 4; q++) idx.push(v0, anillo[q], anillo[(q + 1) % 4]);
      }
    };
    // por tandas de ~25 ms: son miles de predios y triangularlos de corrido congelaba la página varios segundos
    let t0 = performance.now();
    for (let n = 0; n < d.j.length; n++) {
      unJardin(d.j[n], n);
      if (performance.now() - t0 > 25) { if (await en.ceder()) return; t0 = performance.now(); }
    }
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1, side: THREE.DoubleSide });
    for (const t of teselas.values()) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(t.pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(t.col, 3));
      geo.setIndex(t.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(t.idx, 1) : new THREE.Uint16BufferAttribute(t.idx, 1));
      en.acolchar(geo);
      const malla = new THREE.Mesh(geo, material);
      malla.receiveShadow = true;
      this.poner(en, 'tesela', malla);
      en.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, t.ids, t.pesos);
    }
  }
}
