// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { COLORES_FOCO, Cruce, Semaforo, Senal, cebras, estadoSemaforo, semaforos, senales as armarSenales, texturaCebra } from '../utils/senalizacion';
import type { Senales } from './tipos';
import type { CapaVias } from './vias';
import type { CapaAmbiente } from './ambiente';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoSenalizacion = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'capaAmbiente' | 'capaVias' | 'enCapa' | 'mallasSenalizacion' | 'rasante'>;

/**
 * T19 · Señalización: cebras, señales y semáforos sobre la calzada, y el ciclo de luces de los semáforos.
 */
export class CapaSenalizacion {
  constructor(private readonly c: EntornoSenalizacion) {}

  /** semáforos: su desfase de ciclo y los materiales de sus tres focos [verde, ámbar, rojo] */
  private semaforosVivos: { fase: number; mats: THREE.MeshBasicMaterial[] }[] = [];

  /**
   * Señalización: cebras (cruces peatonales de OSM y los supuestos de generar_senalizacion.py), semáforos con su ciclo y señales de
   * pare y ceda el paso. Todo apoyado en la rasante, así que solo donde hay calzada dibujada.
   */
  construirSenalizacion(d: Senales | null): void {
    const ras = this.c.rasante;
    if (!ras || !d) return;
    const aModelo = (s: number[]) => ({ x: this.c.aX(s[1] / d.k), z: this.c.aZ(s[2] / d.k) });
    const rumbo = (s: number[]) => { const a = s[3] * Math.PI / 180; return { tx: Math.cos(a), tz: -Math.sin(a) }; };

    // cebras
    const cruces: Cruce[] = d.s.filter(s => s[0] === 0).map(s => ({ ...aModelo(s), ...rumbo(s) }));
    const { geo } = cebras(ras, cruces);
    if (geo) {
      const tex = texturaCebra();
      const mat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 });
      this.c.enCapa('señalización/cebras', this.c.capaVias.agregarMallaVial(geo, mat, false)).renderOrder = 3;
      this.c.capaAmbiente.registrarSinLuz(mat);
    }

    // semáforos
    const lista: Semaforo[] = d.s.filter(s => s[0] === 1).map((s, i) => ({ ...aModelo(s), ...rumbo(s), fase: i * 11 }));
    const sem = semaforos(ras, lista);
    if (sem.estructura) this.c.enCapa('señalización/semáforos', this.c.capaVias.agregarMallaVial(sem.estructura, new THREE.MeshStandardMaterial({ color: '#3d4045', roughness: 0.7, side: THREE.DoubleSide })));
    const porSemaforo = new Map<number, THREE.MeshBasicMaterial[]>();
    for (const f of sem.focos) {
      let mats = porSemaforo.get(f.semaforo);
      if (!mats) { mats = COLORES_FOCO.encendido.map(c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); porSemaforo.set(f.semaforo, mats); }
      const m = new THREE.Mesh(f.geo, mats[f.color]);
      this.c.enCapa('señalización/foco de semáforo', m);
      this.c.capaVias.registrarLibre(f.geo);
      this.c.mallasSenalizacion.push(m);
    }
    this.semaforosVivos = [...porSemaforo].map(([i, mats]) => ({ fase: lista[i].fase, mats }));

    // pare y ceda el paso: la placa mira al conductor que llega al nodo por el extremo de su calle
    const marcas: Senal[] = [];
    for (const s of d.s.filter(q => q[0] === 2 || q[0] === 3)) {
      const p = aModelo(s), c = ras.consultar(p.x, p.z);
      if (!c || c.d > 6) continue;
      const largo = ras.tramos[c.tramo].x.length;
      // el conductor viene del interior de la vía hacia el nodo: si el nodo cae en la primera mitad del tramo avanza contra su trazado
      const sentido = c.i < largo / 2 ? -1 : 1;
      const tx = c.tx * sentido, tz = c.tz * sentido;
      marcas.push({ x: p.x - tx * 3.5, z: p.z - tz * 3.5, tx, tz, tipo: s[0] === 3 ? 'pare' : 'ceda' });
    }
    const sen = armarSenales(ras, marcas);
    if (sen.postes) this.c.enCapa('señalización/postes', this.c.capaVias.agregarMallaVial(sen.postes, new THREE.MeshStandardMaterial({ color: '#8c9096', roughness: 0.6, side: THREE.DoubleSide }), false));
    for (const placa of sen.placas) {
      this.c.enCapa(`señalización/placas ${placa.tipo}`, this.c.capaVias.agregarMallaVial(placa.geo, new THREE.MeshBasicMaterial({ map: sen.texturas[placa.tipo], alphaTest: 0.5, side: THREE.DoubleSide }), false));
    }
  }

  /** Ciclo de los semáforos: el mismo verde / ámbar / rojo de utils/senalizacion.ts, con el desfase de cada uno. */
  animarSemaforos(): void {
    if (!this.semaforosVivos.length) return;
    const t = performance.now() / 1000;
    for (const s of this.semaforosVivos) {
      const e = estadoSemaforo(t, s.fase);
      s.mats.forEach((m, k) => m.color.set(k === e ? COLORES_FOCO.encendido[k] : COLORES_FOCO.apagado));
    }
  }
}
