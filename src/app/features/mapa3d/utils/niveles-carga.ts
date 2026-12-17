// T43 · Lo que el mapa pide al abrir del relieve y la ortofoto por niveles: el relieve en binario (relieve-binario.ts) y
// la ortofoto a media resolución con el índice de sus teselas. Si algo falta o no se puede leer, se pide lo de antes
// (relieve-<id>.json y ortofoto-<id>.jpg) y se avisa en la consola.
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, from, of, switchMap } from 'rxjs';
import { puedeLeerBinario } from './vias-binario';
import { RelieveBinario, decodificarRelieve } from './relieve-binario';

/** Un archivo de la pirámide: se pide con ?v=<huella> y así el navegador lo guarda para siempre (T11). */
export interface ArchivoOrtofoto { archivo: string; huella: string }

export interface TeselaOrtofoto extends ArchivoOrtofoto {
  /** x, y, ancho y alto de la parte de la foto completa que pone esta tesela (píxeles) */
  zona: [number, number, number, number];
  /** dónde empieza esa parte dentro del archivo, que trae un margen alrededor */
  recorte: [number, number];
}

/** public/data/mapa3d/ortofoto/<id>/indice.json (scripts/generar_ortofoto_niveles.py) */
export interface IndiceOrtofoto {
  ancho: number;
  alto: number;
  base: ArchivoOrtofoto & { ancho: number; alto: number };
  teselas: TeselaOrtofoto[];
}

export const rutaOrtofoto = (id: number | string, a: ArchivoOrtofoto) => `data/mapa3d/ortofoto/${id}/${a.archivo}?v=${a.huella}`;

async function descomprimir(archivo: ArrayBuffer): Promise<RelieveBinario> {
  const flujo = new Blob([archivo]).stream().pipeThrough(new DecompressionStream('gzip'));
  return decodificarRelieve(new Uint8Array(await new Response(flujo).arrayBuffer()));
}

export function cargarRelieve<T>(http: HttpClient, id: number | string): Observable<T | RelieveBinario> {
  const json = () => http.get<T>(`data/mapa3d/relieve-${id}.json`);
  if (!puedeLeerBinario()) return json();
  return http.get(`data/mapa3d/relieve-${id}.bin`, { responseType: 'arraybuffer' }).pipe(
    switchMap(archivo => from(descomprimir(archivo))),
    catchError(e => {
      console.warn(`[mapa3d] relieve-${id}.bin: ${e?.message ?? e}; se usa relieve-${id}.json (más pesado)`);
      return json();
    }));
}

export function cargarIndiceOrtofoto(http: HttpClient, id: number | string): Observable<IndiceOrtofoto | null> {
  return http.get<IndiceOrtofoto>(`data/mapa3d/ortofoto/${id}/indice.json`).pipe(catchError(() => of(null)));
}
