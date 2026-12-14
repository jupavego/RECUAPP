/**
 * T9 · Descarga de la rasante y la calzada del mapa 3D: los .bin (utils/vias-binario.ts) por HttpClient (así llevan su
 * huella ?v=, T11) y, si faltan, no son del formato o el navegador no tiene DecompressionStream, los JSON de antes con un
 * aviso en la consola. Lo que sale es lo mismo en los dos caminos (mismos enteros).
 */
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, firstValueFrom, from, map, of, switchMap } from 'rxjs';
import type { CalzadaUnion } from './calzada';
import type { DatosRasante } from './rasante';
import { bloquesDe, decodificarCortes, decodificarRasante, descomprimir, leerCalzada, puedeLeerBinario } from './vias-binario';
import { marcaCarga } from './medir-carga';

export interface RasanteCargada {
  datos: DatosRasante;
  /** el .bin tal como llegó (comprimido, ~0,6 MB): el hilo de la calzada recibe una copia y lo abre él; null si vino del JSON */
  archivo: ArrayBuffer | null;
}

export interface CalzadaCargada {
  /** por fila de la rasante (lo único de la calzada que usa el hilo principal) */
  cortes: CalzadaUnion['cortes'];
  /** el .bin comprimido: se transfiere al hilo de la calzada (sin copia) y deja de servir aquí; null si vino del JSON */
  archivo: ArrayBuffer | null;
  /** la unión completa: la del JSON o, si hace falta calcularla en el hilo principal, la del .bin (vuelve a pedirlo: caché) */
  union: () => Promise<CalzadaUnion | null>;
}

const motivo = (e: unknown) => e instanceof Error ? e.message : `HTTP ${(e as { status?: number })?.status ?? '?'}`;

export function cargarRasante(http: HttpClient, id: number | string): Observable<RasanteCargada | null> {
  const json = () => http.get<DatosRasante>(`data/mapa3d/rasante-${id}.json`).pipe(
    map(datos => ({ datos, archivo: null })), catchError(() => of(null)));
  if (!puedeLeerBinario()) return json();
  return http.get(`data/mapa3d/rasante-${id}.bin`, { responseType: 'arraybuffer' }).pipe(
    switchMap(archivo => from(leerRasante(archivo)).pipe(map(datos => ({ datos, archivo })))),
    catchError(e => {
      console.warn(`[mapa3d] rasante-${id}.bin: ${motivo(e)}; se usa rasante-${id}.json (más pesado)`);
      return json();
    }));
}

export function cargarCalzada(http: HttpClient, id: number | string): Observable<CalzadaCargada | null> {
  const json = () => http.get<CalzadaUnion>(`data/mapa3d/calzada-${id}.json`).pipe(
    map(union => ({ cortes: union.cortes, archivo: null, union: () => Promise.resolve(union) })), catchError(() => of(null)));
  if (!puedeLeerBinario()) return json();
  const pedir = () => http.get(`data/mapa3d/calzada-${id}.bin`, { responseType: 'arraybuffer' });
  return pedir().pipe(
    switchMap(archivo => from(leerCortes(archivo)).pipe(map(cortes => ({
      cortes, archivo,
      union: async () => {
        try { return await leerCalzada(await firstValueFrom(pedir()), cortes); } catch { return null; }
      },
    })))),
    catchError(e => {
      console.warn(`[mapa3d] calzada-${id}.bin: ${motivo(e)}; se usa calzada-${id}.json (más pesado)`);
      return json();
    }));
}

async function leerRasante(archivo: ArrayBuffer): Promise<DatosRasante> {
  marcaCarga('rasante: abrir binario');
  const d = decodificarRasante(await descomprimir(bloquesDe(archivo, 'R')[0]));
  marcaCarga('rasante: binario abierto');
  return d;
}

async function leerCortes(archivo: ArrayBuffer): Promise<CalzadaUnion['cortes']> {
  return decodificarCortes(await descomprimir(bloquesDe(archivo, 'C')[0]));
}
