import type { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of } from 'rxjs';
import { anclaDeParte } from '../equipamientos';
import type { Ancla, ClaveModelo } from './ensamble';

/**
 * T19b · Lo propio de cada municipio en el espacio público, en public/data/mapa3d/sitios-<municipio>.json: los lugares que se
 * asientan a mano (centro, giro, huella y modelo especial), los puntos que se suman a otro sitio y los que comparten un edificio.
 * El código solo lee estas reglas: ningún nombre de lugar está escrito en él. Sin archivo, no hay sitios fijos y todo se ubica
 * como cualquier otro punto.
 */

/** Un sitio tal como viene en el archivo: `yaw` es un ángulo (rad) o el nombre de uno de `giros`. */
interface SitioArchivo {
  nombre: string; lat: number; lng: number; yaw: number | string; dim?: [number, number];
  modelo?: ClaveModelo; gente?: number; rutasVeredales?: boolean; nota?: string;
}
interface SitiosArchivo {
  giros?: Record<string, number>;
  centroHistorico?: string;
  sitios?: SitioArchivo[];
  fusiones?: { punto: string; sitio: string }[];
  partes?: { punto: string; sitio: string; parte: string }[];
}

/** Lugar que se asienta donde está en la realidad, con su giro (rad) y su huella [largo, ancho] (m) si la tiene. */
export interface SitioFijo {
  nombre: string; lat: number; lng: number; yaw: number; dim?: [number, number];
  modelo?: ClaveModelo; gente?: number; rutasVeredales?: boolean;
}

/** Lugar que es parte de un edificio compartido: `sitio` lleva el modelo y el ancla dice dónde va su icono y qué piso ocupa. */
export type ParteSitio = Ancla & { sitio: string };

/** Las reglas del municipio, listas para consultar por nombre de punto. */
export interface SitiosMunicipio {
  /** en el orden del archivo */
  readonly fijos: Map<string, SitioFijo>;
  /** punto → sitio que lo contiene */
  readonly fusiones: Map<string, string>;
  readonly partes: Map<string, ParteSitio>;
  /** centro del casco histórico (casonas coloniales alrededor), o null */
  readonly centroHistorico: { lat: number; lng: number } | null;
}

export const SIN_SITIOS: SitiosMunicipio = { fijos: new Map(), fusiones: new Map(), partes: new Map(), centroHistorico: null };

/** Resuelve giros con nombre y anclas de las partes; avisa (en desarrollo) de lo que no encaja en vez de romper la carga. */
export function leerSitios(d: SitiosArchivo | null): SitiosMunicipio {
  if (!d) return SIN_SITIOS;
  const avisar = (m: string) => console.warn(`[mapa3d] sitios: ${m}`);
  const fijos = new Map<string, SitioFijo>();
  for (const s of d.sitios ?? []) {
    const yaw = typeof s.yaw === 'number' ? s.yaw : d.giros?.[s.yaw];
    if (yaw == null) { avisar(`${s.nombre}: giro «${s.yaw}» sin definir`); continue; }
    const f: SitioFijo = { nombre: s.nombre, lat: s.lat, lng: s.lng, yaw };
    if (s.dim) f.dim = s.dim;
    if (s.modelo) f.modelo = s.modelo;
    if (s.gente) f.gente = s.gente;
    if (s.rutasVeredales) f.rutasVeredales = true;
    fijos.set(s.nombre, f);
  }
  const fusiones = new Map((d.fusiones ?? []).map(f => [f.punto, f.sitio] as const));
  const partes = new Map<string, ParteSitio>();
  for (const p of d.partes ?? []) {
    const ancla = anclaDeParte(fijos.get(p.sitio)?.modelo, p.parte);
    if (!ancla) { avisar(`${p.punto}: el modelo de «${p.sitio}» no tiene la parte «${p.parte}»`); continue; }
    partes.set(p.punto, { sitio: p.sitio, ...ancla });
  }
  const c = d.centroHistorico ? fijos.get(d.centroHistorico) : undefined;
  return { fijos, fusiones, partes, centroHistorico: c ? { lat: c.lat, lng: c.lng } : null };
}

/** Descarga sitios-<municipio>.json; si no existe, el municipio no tiene sitios fijos. */
export function cargarSitios(http: HttpClient, municipio: number): Observable<SitiosMunicipio> {
  return http.get<SitiosArchivo>(`data/mapa3d/sitios-${municipio}.json`).pipe(map(leerSitios), catchError(() => of(SIN_SITIOS)));
}
