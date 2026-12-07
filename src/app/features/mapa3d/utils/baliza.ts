import * as THREE from 'three';
import { colocar, tamanoIcono } from './aura';

/**
 * Baliza de agenda: la señal de que un espacio público tiene actividad próxima.
 * Un punto rojo con latido, pegado a la parte superior del ícono del espacio como la insignia de una
 * notificación; lleva en el centro el número de actividades programadas. Si el espacio no tiene ícono, el punto flota sobre el sitio.
 * Solo sprites: una textura y un material por cantidad (1…9+) compartidos, ninguna asignación por cuadro y,
 * lo que queda detrás de la cámara, ni se calcula ni se dibuja.
 */

const ROJO = '#e5322d';
const FUERA = 20;               // px: radio de clic alrededor del punto

export interface BalizaDato {
  id: string;
  x: number; z: number;
  /** altura del suelo en el sitio */
  suelo: number;
  /** cima del ícono del espacio, si ya tiene uno en el mapa: el punto se pega a su borde superior */
  cima: number | null;
  total: number;
}

interface Baliza extends BalizaDato {
  sprite: THREE.Sprite;
  /** desfase (0…1) para que no latan todas a la vez */
  fase: number;
}

/** Disco rojo con borde blanco y, en el centro, la cantidad de actividades. */
function texturaBaliza(n: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const x = c.getContext('2d')!;
  const nucleo = x.createRadialGradient(40, 38, 3, 48, 48, 40);
  nucleo.addColorStop(0, '#ff6a5e');
  nucleo.addColorStop(1, ROJO);
  x.beginPath();
  x.arc(48, 48, 40, 0, Math.PI * 2);
  x.fillStyle = nucleo;
  x.fill();
  x.lineWidth = 8;
  x.strokeStyle = '#fff';
  x.stroke();
  x.fillStyle = '#fff';
  x.font = '700 46px system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText(n > 9 ? '9+' : String(n), 48, 51);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function crearBalizas(escena: THREE.Object3D) {
  const grupo = new THREE.Group();
  grupo.visible = false;
  escena.add(grupo);

  const texturas = new Map<number, THREE.CanvasTexture>();
  const materiales = new Map<number, THREE.SpriteMaterial>();
  /** Material compartido por cantidad: todos los puntos con el mismo número usan el mismo. */
  const material = (n: number) => {
    const k = Math.min(n, 10);
    let m = materiales.get(k);
    if (!m) {
      const t = texturaBaliza(k);
      texturas.set(k, t);
      materiales.set(k, m = new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    }
    return m;
  };

  let balizas: Baliza[] = [];
  const derecha = new THREE.Vector3(), arriba = new THREE.Vector3(), frente = new THREE.Vector3(), p = new THREE.Vector3();

  const vaciar = () => {
    for (const b of balizas) grupo.remove(b.sprite);   // los materiales son compartidos: se liberan en dispose()
    balizas = [];
  };

  return {
    /** Reemplaza el conjunto de balizas (los espacios con actividad hoy). */
    poner(datos: BalizaDato[]): void {
      vaciar();
      datos.forEach((d, i) => {
        const sprite = new THREE.Sprite(material(d.total));
        sprite.renderOrder = 13;                    // sobre los íconos (12)
        grupo.add(sprite);
        balizas.push({ ...d, sprite, fase: (i * 0.37) % 1 });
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
      frente.setFromMatrixColumn(camara.matrixWorld, 2).negate();
      for (const b of balizas) {
        // detrás de la cámara no se ve: se salta todo el cálculo (con un margen por la altura del ícono)
        const detras = p.set(b.x - cam.x, b.suelo - cam.y, b.z - cam.z).dot(frente) < -40;
        b.sprite.visible = !detras;
        if (detras) continue;
        const d = Math.max(cam.distanceTo(p.set(b.x, b.suelo, b.z)), 1);
        const tamIcono = tamanoIcono(d);
        // latido: un golpe corto y seco cada ~2,4 s, no un vaivén continuo
        const latido = Math.pow(Math.max(0, Math.sin(t * 2.6 + b.fase * 6.283)), 10);
        const tam = tamIcono * 0.5 * (1 + 0.22 * latido);
        if (b.cima !== null) {                       // pegado al borde superior del ícono, un poco a la derecha
          colocar(b.sprite, b.x, b.cima, b.z, tamIcono, t, cam);
          b.sprite.position.addScaledVector(derecha, tamIcono * 0.34).addScaledVector(arriba, tamIcono * 0.44);
        } else {                                     // sin ícono: flota sobre el sitio
          b.sprite.position.set(b.x, b.suelo + 8 + tamIcono * 0.9 + tamIcono * 0.08 * Math.sin(t * 1.6 + b.fase * 6.283), b.z);
        }
        b.sprite.scale.set(tam, tam, 1);
      }
    },

    /** Id del espacio cuyo punto está bajo el cursor (px relativos al lienzo), o null. */
    bajoCursor(camara: THREE.Camera, px: number, py: number, ancho: number, alto: number): string | null {
      if (!grupo.visible) return null;
      let mejor: string | null = null, dMin = FUERA;
      for (const b of balizas) {
        if (!b.sprite.visible) continue;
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
      materiales.forEach(m => m.dispose());
      materiales.clear();
      texturas.forEach(t => t.dispose());
      texturas.clear();
    },
  };
}

export type Balizas = ReturnType<typeof crearBalizas>;
