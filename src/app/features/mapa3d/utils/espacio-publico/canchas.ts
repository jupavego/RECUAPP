import type { HttpClient } from '@angular/common/http';
import * as THREE from 'three';
import { Contornos, EntornoEspacio, EspacioPublico, MallasEspacio, cargarJson } from './espacio';

/**
 * Canchas y placas deportivas del catastro (NO_CONVENC 077): superficie con sus líneas sobre una terraza nivelada, a lo largo del
 * lado mayor de su contorno; las cubiertas, además, con columnas y techo curvo de lámina. Antes eran bloques macizos de 1 piso.
 * Cada contorno va precedido de su tipo: 0 placa abierta, 1 cubierta, 2 grama. Tres mallas: placa, grama y lo sólido.
 */
export class Canchas extends MallasEspacio implements EspacioPublico<Contornos> {
  readonly capa = 'canchas';

  cargar(http: HttpClient, municipio: number) {
    return cargarJson<Contornos>(http, 'canchas', municipio);
  }

  construir(d: Contornos | null, en: EntornoEspacio): void {
    if (!d?.e.length) return;
    const CONCRETO = new THREE.Color('#cfc9bc'), COLUMNA = new THREE.Color('#9aa1a6'), TECHO = new THREE.Color('#d9dde0');
    const nueva = () => ({ pos: [] as number[], uv: [] as number[], col: [] as number[], idx: [] as number[], ids: [] as number[], pesos: [] as number[] });
    const placa = nueva(), grama = nueva(), solido = nueva();
    let id = -1, peso = 0;
    const vert = (m: ReturnType<typeof nueva>, x: number, y: number, z: number, c?: THREE.Color, u = 0, v = 0) => {
      m.pos.push(x, y, z); m.uv.push(u, v); m.ids.push(id); m.pesos.push(peso);
      if (c) m.col.push(c.r, c.g, c.b);
      return m.pos.length / 3 - 1;
    };
    const quad = (m: ReturnType<typeof nueva>, p: number[][], c: THREE.Color) => {
      const [a, b, cc, dd] = p.map(q => vert(m, q[0], q[1], q[2], c));
      m.idx.push(a, b, cc, a, cc, dd);
    };
    for (const e of d.e) {
      const tipo = e[0], ring = en.desdeDeltas(e, d.k, 1);
      if (ring.length < 3) continue;
      const xs = ring.map(q => en.aX(q[0])), zs = ring.map(q => en.aZ(q[1]));
      const cx = xs.reduce((a, v) => a + v, 0) / xs.length, cz = zs.reduce((a, v) => a + v, 0) / zs.length;
      if (en.bajoEquipamiento(cx, cz)) continue;      // las del INDER o el Aurelio Mejía ya tienen su modelo
      const cLon = ring.reduce((a, q) => a + q[0], 0) / ring.length, cLat = ring.reduce((a, q) => a + q[1], 0) / ring.length;
      id = en.idEn(cLon, cLat); peso = id >= 0 ? en.pesoBorde(cLon, cLat, id) : 0;
      const hs = ring.map(q => en.alturaEn(q[0], q[1]));
      const nivel = Math.max(...hs) + 0.1, fondo = Math.min(...hs) - 1;
      // eje de la cancha: el lado más largo del contorno
      let ang = 0, mejor = 0;
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length, l = Math.hypot(xs[j] - xs[i], zs[j] - zs[i]);
        if (l > mejor) { mejor = l; ang = Math.atan2(zs[j] - zs[i], xs[j] - xs[i]); }
      }
      const ux = Math.cos(ang), uz = Math.sin(ang), vx = -uz, vz = ux;
      const us = xs.map((x, i) => (x - cx) * ux + (zs[i] - cz) * uz), vs = xs.map((x, i) => (x - cx) * vx + (zs[i] - cz) * vz);
      const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
      const mundo = (u: number, v: number): [number, number] => [cx + u * ux + v * vx, cz + u * uz + v * vz];
      // superficie con la textura de la cancha
      const sup = tipo === 2 ? grama : placa, base = sup.pos.length / 3;
      ring.forEach((_, i) => vert(sup, xs[i], nivel, zs[i], undefined, (us[i] - u0) / (u1 - u0 || 1), (vs[i] - v0) / (v1 - v0 || 1)));
      const contorno = ring.map((_, i) => new THREE.Vector2(xs[i], zs[i]));
      for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contorno, [])) sup.idx.push(base + a, base + c, base + b);
      // terraza: muro del contorno desde el terreno más bajo hasta la superficie
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        quad(solido, [[xs[i], fondo, zs[i]], [xs[j], fondo, zs[j]], [xs[j], nivel, zs[j]], [xs[i], nivel, zs[i]]], CONCRETO);
      }
      if (tipo !== 1) continue;
      // cubierta: columnas a lado y lado cada ~6 m y techo en bóveda sobre el ancho, a 7 m
      const alto = 7, flecha = Math.min(3, (v1 - v0) * 0.15), r = 0.2;
      const tramos = Math.max(2, Math.round((u1 - u0) / 6));
      for (let t = 0; t <= tramos; t++) {
        const u = u0 + (u1 - u0) * t / tramos;
        for (const v of [v0, v1]) {
          const esquinas = [[-r, -r], [r, -r], [r, r], [-r, r]].map(([a, b]) => mundo(u + a, v + b));
          for (let k = 0; k < 4; k++) {
            const p = esquinas[k], q = esquinas[(k + 1) % 4];
            quad(solido, [[p[0], nivel, p[1]], [q[0], nivel, q[1]], [q[0], nivel + alto, q[1]], [p[0], nivel + alto, p[1]]], COLUMNA);
          }
        }
      }
      const S = 10;
      for (let s = 0; s < S; s++) {
        const va = v0 - 0.6 + (v1 - v0 + 1.2) * s / S, vb = v0 - 0.6 + (v1 - v0 + 1.2) * (s + 1) / S;
        const ya = nivel + alto + flecha * Math.sin(Math.PI * s / S), yb = nivel + alto + flecha * Math.sin(Math.PI * (s + 1) / S);
        const [ax, az] = mundo(u0 - 0.6, va), [bx, bz] = mundo(u1 + 0.6, va), [cx2, cz2] = mundo(u1 + 0.6, vb), [dx, dz] = mundo(u0 - 0.6, vb);
        quad(solido, [[ax, ya, az], [bx, ya, bz], [cx2, yb, cz2], [dx, yb, dz]], TECHO);
      }
    }
    const montar = (m: ReturnType<typeof nueva>, material: THREE.Material, colores: boolean) => {
      if (!m.idx.length) return;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(m.pos, 3));
      if (colores) geo.setAttribute('color', new THREE.Float32BufferAttribute(m.col, 3));
      else geo.setAttribute('uv', new THREE.Float32BufferAttribute(m.uv, 2));
      geo.setIndex(m.idx);
      geo.computeVertexNormals();
      const malla = new THREE.Mesh(geo, material);
      malla.receiveShadow = true;
      malla.castShadow = colores;
      this.poner(en, 'cancha', malla);
      en.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, m.ids, m.pesos);
    };
    montar(placa, new THREE.MeshStandardMaterial({ map: texturaCancha(false), roughness: 0.85, side: THREE.DoubleSide }), false);
    montar(grama, new THREE.MeshStandardMaterial({ map: texturaCancha(true), roughness: 0.95, side: THREE.DoubleSide }), false);
    montar(solido, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide }), true);
  }
}

/** Textura de una cancha a lo largo (u) y ancho (v): placa polideportiva de concreto pintado o campo de grama, con líneas blancas. */
function texturaCancha(grama: boolean): THREE.CanvasTexture {
  const W = 512, H = 288, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  if (grama) {
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#5b9744' : '#4f8a3a'; g.fillRect(i * W / 12, 0, W / 12 + 1, H); }
  } else {
    g.fillStyle = '#8f9a8f'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#5f8a72'; g.fillRect(W * 0.06, H * 0.08, W * 0.88, H * 0.84);
  }
  g.strokeStyle = '#f4f4ef'; g.lineWidth = 4;
  const x0 = W * 0.06, y0 = H * 0.08, w = W * 0.88, h = H * 0.84;
  g.strokeRect(x0, y0, w, h);
  g.beginPath(); g.moveTo(W / 2, y0); g.lineTo(W / 2, y0 + h); g.stroke();
  g.beginPath(); g.arc(W / 2, H / 2, h * 0.18, 0, Math.PI * 2); g.stroke();
  const aw = w * (grama ? 0.16 : 0.18), ah = h * (grama ? 0.55 : 0.45);
  g.strokeRect(x0, H / 2 - ah / 2, aw, ah);
  g.strokeRect(x0 + w - aw, H / 2 - ah / 2, aw, ah);
  if (!grama) {                                   // tableros de baloncesto en las cabeceras
    g.beginPath(); g.arc(x0 + aw, H / 2, ah / 2, -Math.PI / 2, Math.PI / 2); g.stroke();
    g.beginPath(); g.arc(x0 + w - aw, H / 2, ah / 2, Math.PI / 2, Math.PI * 1.5); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
