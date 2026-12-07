/// <reference lib="webworker" />
/**
 * Hilo de la calzada. Dos mensajes: «planta» (triangula, apenas llegan los datos) y «alturas» (cuando el mapa ya niveló las plazas,
 * que bajan la rasante), tras el cual responde con las mallas.
 */
import { CalzadaUnion, Mallas, Plantas, Proyeccion, mallas, plantas } from './calzada';
import { DatosRasante, Rasante } from './rasante';

export type PedidoCalzada =
  | { tipo: 'planta'; rasante: DatosRasante; union: CalzadaUnion; proyeccion: Proyeccion; exageracion: number }
  /** por tramo: [ya, yb, yaa, yab] tal como quedaron en el hilo principal */
  | { tipo: 'alturas'; y: number[][][] };

const hasta = <T>(g: Generator<void, T>): T => { let r = g.next(); while (!r.done) r = g.next(); return r.value; };

let ras: Rasante | null = null;
let planta: Plantas | null = null;

addEventListener('message', ({ data }: MessageEvent<PedidoCalzada>) => {
  if (data.tipo === 'planta') {
    const p = data.proyeccion;
    ras = new Rasante(data.rasante, lon => (lon - p.lon0) * p.mLon, lat => -(lat - p.lat0) * p.mLat, data.exageracion);
    planta = hasta(plantas(data.union, p));
    return;
  }
  data.y.forEach(([ya, yb, yaa, yab], i) => Object.assign(ras!.tramos[i], { ya, yb, yaa, yab }));
  const res: Mallas = hasta(mallas(planta!, ras!));
  postMessage(res, Object.values(res).flatMap(m => [m.pos.buffer, m.idx.buffer]) as ArrayBuffer[]);
});
