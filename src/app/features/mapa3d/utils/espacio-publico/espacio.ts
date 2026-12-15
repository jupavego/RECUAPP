import type { HttpClient } from '@angular/common/http';
import { Observable, catchError, of } from 'rxjs';
import * as THREE from 'three';

/**
 * T19a · Espacio público del mapa 3D, un módulo por tipo (piscinas, canchas, parcelas, jardines y los edificios de los
 * equipamientos), todos con la misma interfaz: `cargar` (sus datos), `construir` (sus mallas), `mostrar` y `liberar`.
 * Cada tipo arma una malla por material (no una por sitio), como antes, para no subir las llamadas de dibujo.
 *
 * Los módulos no conocen el componente: lo que necesitan de él (relieve, proyección, veredas, capas) llega en `EntornoEspacio`.
 */

/** Contorno compacto del catastro (scripts/generar_catastro_3d.py): enteros = grados × k, primera pareja absoluta y el resto diferencias. */
export interface Contornos { k: number; e: number[][] }

/** Lo que el componente presta a los módulos de espacio público. */
export interface EntornoEspacio {
  /** origen y metros por grado de la proyección de la escena */
  proyeccion(): { lon0: number; lat0: number; mLon: number; mLat: number };
  aX(lon: number): number;
  aZ(lat: number): number;
  /** altura del relieve (con la exageración del mapa) en lon/lat */
  alturaEn(lon: number, lat: number): number;
  /** altura del suelo a la vista (relieve y lo que lo cubre) en lon/lat */
  alturaSuelo(lon: number, lat: number): number;
  alturaXZ(x: number, z: number): number;
  /** altura de la calzada en (x, z) */
  calzadaXZ(x: number, z: number): number;
  /** distancia (m) a la vía más cercana según la rasante, o 9 si no hay rasante */
  distanciaVia(x: number, z: number): number;
  /** vereda en lon/lat (o -1) y cuánto sube el punto cuando su vereda se levanta */
  idEn(lon: number, lat: number): number;
  pesoBorde(lon: number, lat: number, id: number): number;
  desdeDeltas(a: number[], k: number, desde: number): [number, number][];
  /** ¿(x, z) cae donde un equipamiento pone su propio modelo (su radio)? */
  bajoEquipamiento(x: number, z: number): boolean;
  /** ¿(x, z) cae dentro de la huella girada de un equipamiento que reemplaza al catastro? */
  bajoHuellaEquipamiento(x: number, z: number): boolean;
  claveTesela(x: number, z: number): number;
  /** agranda la esfera de recorte para que la malla no se descarte al levantar una vereda */
  acolchar(geo: THREE.BufferGeometry): void;
  /** cede el hilo; true si el mapa se cerró entretanto */
  ceder(): Promise<boolean>;
  /** cuelga el objeto de su capa (T12) */
  enCapa<T extends THREE.Object3D>(ruta: string, o: T): T;
  /** parte la malla en teselas (T13) */
  teselar<T extends THREE.Mesh>(m: T): T;
  /** anota los vértices para que suban con su vereda */
  registrarCapa(atributo: THREE.BufferAttribute, ids: ArrayLike<number>, pesos: ArrayLike<number>): void;
}

/**
 * La interfaz común de cada tipo de espacio público. `D` es lo que construye; `A`, lo que descarga (lo mismo, salvo en los
 * equipamientos: bajan los ajustes del catastro y el componente les entrega los sitios ya ubicados).
 */
export interface EspacioPublico<D, A = D> {
  /** capa (T12) en la que cuelga sus mallas */
  readonly capa: string;
  /** sus datos (null si faltan: el mapa sigue sin ese tipo) */
  cargar(http: HttpClient, municipio: number): Observable<A | null>;
  construir(datos: D | null, en: EntornoEspacio): void | Promise<void>;
  mostrar(visible: boolean): void;
  /** suelta geometrías, materiales y texturas y saca las mallas de la escena */
  liberar(): void;
}

/** Descarga `data/mapa3d/<archivo>-<municipio>.json`, o null si falta. */
export function cargarJson<D>(http: HttpClient, archivo: string, municipio: number): Observable<D | null> {
  return http.get<D>(`data/mapa3d/${archivo}-${municipio}.json`).pipe(catchError(() => of(null)));
}

/** Base de los tipos: lleva la cuenta de sus mallas para mostrarlas, ocultarlas y soltarlas. */
export abstract class MallasEspacio {
  protected readonly mallas: THREE.Object3D[] = [];
  abstract readonly capa: string;

  /** Cuelga la malla de `capa/nombre` y la anota. */
  protected poner<T extends THREE.Object3D>(en: EntornoEspacio, nombre: string, o: T): T {
    this.mallas.push(o);
    return en.enCapa(`${this.capa}/${nombre}`, o);
  }

  mostrar(visible: boolean): void {
    for (const m of this.mallas) m.visible = visible;
  }

  liberar(): void {
    const materiales = new Set<THREE.Material>();
    for (const o of this.mallas) {
      o.traverse(x => {
        const m = x as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const mat of Array.isArray(m.material) ? m.material : [m.material]) materiales.add(mat);
      });
      o.removeFromParent();
    }
    for (const mat of materiales) {
      (mat as THREE.MeshStandardMaterial).map?.dispose();
      mat.dispose();
    }
    this.mallas.length = 0;
  }
}

/** Generador de números al azar con semilla (el de siempre del mapa 3D): mismo orden, mismos giros y tonos. */
export function mulberry32(semilla: number): () => number {
  let a = semilla;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
