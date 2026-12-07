import * as THREE from 'three';
import { colocar, tamanoIcono } from './aura';

/**
 * Baliza de agenda: la señal de que un espacio público tiene actividad próxima.
 *  · sobre el sitio, un punto rojo con latido, como la insignia de notificación de un ícono; con 2 o más
 *    actividades lleva el número;
 *  · un hilo fino lo ata al sitio y, en el suelo, dos ondas rojas que se abren y se desvanecen (un sonar), para que se vea de lejos y de lado.
 * Una sola geometría de anillo y una textura por cantidad (1…9+) para todos los espacios; ni una asignación por cuadro.
 */

const ROJO = '#e5322d';
const FUERA = 20;               // px: radio de clic alrededor del punto
const ONDAS = 2;

export interface BalizaDato {
  id: string;
  x: number; z: number;
  /** altura del suelo en el sitio */
  suelo: number;
  /** cima del ícono del espacio, si ya tiene uno en el mapa: el punto se prende de su esquina */
  cima: number | null;
  total: number;
}

interface Baliza extends BalizaDato {
  sprite: THREE.Sprite;
  ondas: THREE.Mesh[];
  /** hilo que une el punto con su sitio en el suelo */
  tallo: THREE.Line;
  /** desfase (0…1) para que no latan todas a la vez */
  fase: number;
}

/** Disco rojo con halo y borde blanco; con `n` > 1 el número va dentro. */
function texturaBaliza(n: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const halo = x.createRadialGradient(64, 64, 20, 64, 64, 64);
  halo.addColorStop(0, 'rgba(255,59,48,.55)');
  halo.addColorStop(1, 'rgba(255,59,48,0)');
  x.fillStyle = halo;
  x.fillRect(0, 0, 128, 128);
  const nucleo = x.createRadialGradient(54, 50, 4, 64, 64, 36);
  nucleo.addColorStop(0, '#ff6a5e');
  nucleo.addColorStop(1, ROJO);
  x.beginPath();
  x.arc(64, 64, 34, 0, Math.PI * 2);
  x.fillStyle = nucleo;
  x.fill();
  x.lineWidth = 6;
  x.strokeStyle = '#fff';
  x.stroke();
  if (n > 1) {
    x.fillStyle = '#fff';
    x.font = '700 40px system-ui, sans-serif';
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillText(n > 9 ? '9+' : String(n), 64, 67);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function crearBalizas(escena: THREE.Object3D) {
  const grupo = new THREE.Group();
  grupo.visible = false;
  escena.add(grupo);

  const geoOnda = new THREE.RingGeometry(0.62, 1, 48).rotateX(-Math.PI / 2);
  const texturas = new Map<number, THREE.CanvasTexture>();
  const textura = (n: number) => {
    const k = Math.min(n, 10);
    let t = texturas.get(k);
    if (!t) texturas.set(k, t = texturaBaliza(k));
    return t;
  };

  let balizas: Baliza[] = [];
  const derecha = new THREE.Vector3(), arriba = new THREE.Vector3(), p = new THREE.Vector3();

  const vaciar = () => {
    for (const b of balizas) {
      grupo.remove(b.sprite, b.tallo, ...b.ondas);
      b.tallo.geometry.dispose();
      (b.tallo.material as THREE.Material).dispose();
      b.sprite.material.dispose();
      b.ondas.forEach(o => (o.material as THREE.Material).dispose());
    }
    balizas = [];
  };

  return {
    /** Reemplaza el conjunto de balizas (los espacios con actividad hoy). */
    poner(datos: BalizaDato[]): void {
      vaciar();
      datos.forEach((d, i) => {
        const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: textura(d.total), transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
        sprite.renderOrder = 13;                    // sobre los íconos (12)
        const ondas = Array.from({ length: ONDAS }, () => {
          const m = new THREE.Mesh(geoOnda, new THREE.MeshBasicMaterial({ color: ROJO, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
          m.renderOrder = 11;
          return m;
        });
        const geoTallo = new THREE.BufferGeometry();
        geoTallo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage));
        const tallo = new THREE.Line(geoTallo, new THREE.LineBasicMaterial({ color: ROJO, transparent: true, opacity: 0.7, depthTest: false, depthWrite: false, toneMapped: false }));
        tallo.renderOrder = 11;
        tallo.frustumCulled = false;
        grupo.add(sprite, tallo, ...ondas);
        balizas.push({ ...d, sprite, ondas, tallo, fase: (i * 0.37) % 1 });
      });
    },

    get cantidad(): number { return balizas.length; },

    /** Una vez por cuadro. `visible` = false (modo fotografía) apaga todo sin recorrer nada. */
    animar(t: number, camara: THREE.Camera, visible: boolean): void {
      grupo.visible = visible && balizas.length > 0;
      if (!grupo.visible) return;
      const cam = camara.position;
      derecha.setFromMatrixColumn(camara.matrixWorld, 0);
      arriba.setFromMatrixColumn(camara.matrixWorld, 1);
      for (const b of balizas) {
        const d = Math.max(cam.distanceTo(p.set(b.x, b.suelo, b.z)), 1);
        const tamIcono = tamanoIcono(d);
        // latido: un golpe corto y seco cada ~2,4 s, no un vaivén continuo
        const latido = Math.pow(Math.max(0, Math.sin(t * 2.6 + b.fase * 6.283)), 10);
        const tam = tamIcono * 0.8 * (1 + 0.28 * latido);
        if (b.cima !== null) {                       // esquina superior derecha del ícono
          colocar(b.sprite, b.x, b.cima, b.z, tamIcono, t, cam);
          b.sprite.position.addScaledVector(derecha, tamIcono * 0.62).addScaledVector(arriba, tamIcono * 0.55);
        } else {                                     // sin ícono: flota sobre el sitio
          b.sprite.position.set(b.x, b.suelo + 8 + tamIcono * 0.9 + tamIcono * 0.08 * Math.sin(t * 1.6 + b.fase * 6.283), b.z);
        }
        b.sprite.scale.set(tam, tam, 1);
        const pos = b.tallo.geometry.getAttribute('position') as THREE.BufferAttribute;
        pos.setXYZ(0, b.x, b.suelo + 0.8, b.z);
        pos.setXYZ(1, b.sprite.position.x, b.sprite.position.y - tam * 0.4, b.sprite.position.z);
        pos.needsUpdate = true;
        // sonar en el suelo: el radio crece con la distancia para que se lea a cualquier zoom
        const radio = Math.min(480, Math.max(24, d * 0.1));
        b.ondas.forEach((o, k) => {
          const f = (t * 0.42 + b.fase + k / ONDAS) % 1;
          o.position.set(b.x, b.suelo + 0.8, b.z);
          o.scale.setScalar(radio * (0.15 + 0.85 * f));
          (o.material as THREE.MeshBasicMaterial).opacity = 0.85 * Math.pow(1 - f, 1.3);
        });
      }
    },

    /** Id del espacio cuyo punto está bajo el cursor (px relativos al lienzo), o null. */
    bajoCursor(camara: THREE.Camera, px: number, py: number, ancho: number, alto: number): string | null {
      if (!grupo.visible) return null;
      let mejor: string | null = null, dMin = FUERA;
      for (const b of balizas) {
        p.copy(b.sprite.position).project(camara);
        if (p.z > 1) continue;                        // detrás de la cámara
        const d = Math.hypot((p.x * 0.5 + 0.5) * ancho - px, (-p.y * 0.5 + 0.5) * alto - py);
        if (d < dMin) { dMin = d; mejor = b.id; }
      }
      return mejor;
    },

    dispose(): void {
      vaciar();
      escena.remove(grupo);
      geoOnda.dispose();
      texturas.forEach(t => t.dispose());
      texturas.clear();
    },
  };
}

export type Balizas = ReturnType<typeof crearBalizas>;
