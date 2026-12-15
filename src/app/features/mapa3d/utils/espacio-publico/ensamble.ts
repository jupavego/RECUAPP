import * as THREE from 'three';
import type { CategoriaPunto } from '../../../mapa/services/mapa.service';

/** Un edificio listo para ponerse en el mapa: piezas con su color, en metros y con el origen en el suelo, en el centro. */
export interface Modelo {
  /** `mov` (solo la gente): [sentido del vaivén (0 = fija), altura de la articulación (m), amplitud (rad)] */
  piezas: { g: THREE.BufferGeometry; color: string; mov?: [number, number, number]; mapa?: THREE.Texture; calado?: boolean; ladrillo?: boolean }[];
  /** radio que ocupa en planta (m) */
  radio: number;
  /** losa de cimentación [ancho, fondo] que se asienta en la ladera; sin ella el edificio se apoya en su centro */
  losa?: [number, number];
  /** huella real [ancho, fondo] que ocupa en el terreno: las construcciones del catastro que caen dentro de ella se reemplazan por el modelo */
  huella?: [number, number];
  /** se pone sobre la vía (un peaje): se apoya en la calzada, sin losa en la ladera, y no se corre para dejar libres las vías */
  sobreVia?: boolean;
  /** contorno [x, z] del pavimento propio de una plaza sobre la vía: bajo él (y solo bajo él) se corta la cinta de las vías */
  plaza?: [number, number][];
}

export const AZUL = '#1d4ed8', ROSA = '#be185d', CIAN = '#0e7490', VERDE = '#047857', LIMA = '#4d7c0f', ROJO = '#b91c1c', CAFE = '#92400e';
export const VIDRIO = '#6aa6c9', CONCRETO = '#c9ced3', TEJA = '#b5532f';

/** Arma un edificio pieza por pieza: todas las medidas son el ancho (x), el alto (y) y el fondo (z), y `y` es la cara de abajo. */
export class Ensamble {
  readonly piezas: Modelo['piezas'] = [];

  /** `detalle` < 1 arma el mismo modelo con menos lados en cilindros, conos, cúpulas y óvalos (versión para media distancia, T14). */
  constructor(readonly detalle = 1) {}

  /** Lados de una pieza redonda según el detalle (sin cambios con detalle 1). */
  seg(n: number, min = 3): number {
    return this.detalle === 1 ? n : Math.max(min, Math.round(n * this.detalle));
  }

  private poner(g: THREE.BufferGeometry, color: string, x: number, y: number, z: number, ry = 0): this {
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    this.piezas.push({ g, color });
    return this;
  }
  caja(w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0): this {
    return this.poner(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), color, x, y, z, ry);
  }
  cil(rArriba: number, rAbajo: number, h: number, color: string, x: number, y: number, z: number, seg = 14): this {
    return this.poner(new THREE.CylinderGeometry(rArriba, rAbajo, h, this.seg(seg)).translate(0, h / 2, 0), color, x, y, z);
  }
  cono(r: number, h: number, color: string, x: number, y: number, z: number, seg = 14): this {
    return this.poner(new THREE.ConeGeometry(r, h, this.seg(seg)).translate(0, h / 2, 0), color, x, y, z);
  }
  /** Techo a dos aguas: `w` es el ancho de la base, `d` el largo de la cumbrera (a lo largo de z; `ry` lo gira). */
  dosAguas(w: number, h: number, d: number, color: string, x: number, y: number, z: number, ry = 0): this {
    const perfil = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
    return this.poner(new THREE.ExtrudeGeometry(perfil, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2), color, x, y, z, ry);
  }
  /** Techo a cuatro aguas sobre una base de w × d. */
  cuatroAguas(w: number, h: number, d: number, color: string, x: number, y: number, z: number): this {
    return this.poner(new THREE.ConeGeometry(1, h, 4).rotateY(Math.PI / 4).scale(w / Math.SQRT2, 1, d / Math.SQRT2).translate(0, h / 2, 0), color, x, y, z);
  }
  /** Montículo de tierra: media esfera achatada. */
  monticulo(r: number, h: number, color: string, x: number, y: number, z: number): this {
    return this.poner(new THREE.SphereGeometry(r, this.seg(16), this.seg(6, 2), 0, Math.PI * 2, 0, Math.PI / 2).scale(1, h / r, 1), color, x, y, z);
  }
  /** Anillo plano (pista, estanque): óvalo de semiejes a × b, con hueco si `hueco` > 0 (fracción del tamaño). */
  oval(a: number, b: number, grosor: number, color: string, x: number, y: number, z: number, hueco = 0): this {
    const forma = new THREE.Shape();
    forma.absellipse(0, 0, a, b, 0, Math.PI * 2, false, 0);
    if (hueco > 0) {
      const h = new THREE.Path();
      h.absellipse(0, 0, a * hueco, b * hueco, 0, Math.PI * 2, true, 0);
      forma.holes.push(h);
    }
    return this.poner(new THREE.ExtrudeGeometry(forma, { depth: grosor, bevelEnabled: false, curveSegments: this.seg(28) }).rotateX(-Math.PI / 2), color, x, y, z);
  }
  /** Franja de ventanas a lo largo de una fachada que da a +z (o -z con `atras`). */
  ventanas(ancho: number, alto: number, color: string, x: number, y: number, zFachada: number, atras = false): this {
    return this.caja(ancho, alto, 0.3, color, x, y, zFachada + (atras ? -0.1 : 0.1));
  }
  mastil(h: number, x: number, z: number, bandera: string): this {
    return this.cil(0.15, 0.2, h, '#e5e7eb', x, 0, z, 6).caja(3, 1.8, 0.1, bandera, x + 1.6, h - 1.9, z);
  }
  /** Árbol redondo, para dar escala. */
  arbol(x: number, z: number, h = 7): this {
    return this.cil(0.3, 0.4, h * 0.45, '#6b4423', x, 0, z, 6).cono(h * 0.28, h * 0.62, '#2f7d3a', x, h * 0.4, z, 8);
  }
}

/**
 * T19a · Lo que cada tipo de equipamiento (deporte, educación, salud, cultura, turismo, justicia, patrimonio) ofrece a
 * `modelarEquipamiento`: su categoría y cómo arma el edificio. `tipo` es el tipo de lugar tal como viene del punto y `texto`,
 * «tipo nombre» en minúsculas. `rnd` es el azar del punto (mulberry32(9100 + i)): solo lo gastan los modelos que lo usaban.
 */
export interface ModeladorCategoria {
  readonly categoria: CategoriaPunto;
  modelar(e: Ensamble, tipo: string, texto: string, rnd: () => number): Modelo;
  /** T19b · Modelos hechos a la medida de un lugar concreto: solo los lleva el punto al que el archivo de sitios del municipio se los pide. */
  readonly especiales?: Partial<Record<ClaveModelo, ModeloEspecial>>;
}

/**
 * T19b · Modelos de lugares singulares (un peaje, la iglesia mayor, el parque principal, la plaza de mercado...). Ningún nombre de
 * lugar los activa: los pide `modelo` en public/data/mapa3d/sitios-<municipio>.json, y sus medidas salen de la huella del sitio.
 */
export type ClaveModelo = 'peaje' | 'catedral' | 'parque-principal' | 'plaza-mercado' | 'centro-comercial' | 'parqueadero-publico'
  | 'central-veredal' | 'colegio-urbano' | 'sede-integral';

/** Lo que el archivo de sitios pide para un punto: qué modelo y, si el modelo las admite, a qué medidas [ancho, fondo] (m). */
export interface PedidoModelo { modelo: ClaveModelo; medidas?: [number, number] }

/** Arma un modelo especial; sin `medidas` usa las suyas de siempre (las del catálogo). */
export type ModeloEspecial = (e: Ensamble, medidas: [number, number] | undefined, rnd: () => number) => Modelo;

/** Dónde va el icono de un lugar que es parte de un edificio compartido, en los ejes del modelo, y entre qué alturas queda su piso. */
export interface Ancla { x: number; z: number; alto: number; nivel?: [number, number] }
