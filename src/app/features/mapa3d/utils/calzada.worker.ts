/// <reference lib="webworker" />
/**
 * Hilo de la calzada. Dos mensajes: «planta» (triangula, apenas llegan los datos) y «alturas» (cuando el mapa ya niveló las plazas,
 * que bajan la rasante), tras el cual responde con las mallas.
 * T9: rasante y calzada llegan como los .bin comprimidos (ArrayBuffer transferido, sin copia) y se abren aquí; o, si el mapa
 * los leyó del JSON, ya como objetos.
 */
import { CalzadaUnion, Mallas, Plantas, Proyeccion, mallas, plantas } from './calzada';
import { DatosRasante, Rasante } from './rasante';
import { leerCalzada, leerRasanteBin } from './vias-binario';

export type PedidoCalzada =
  | { tipo: 'planta'; rasante: ArrayBuffer | DatosRasante; union: ArrayBuffer | CalzadaUnion; proyeccion: Proyeccion; exageracion: number }
  /** por tramo: [ya, yb, yaa, yab] tal como quedaron en el hilo principal */
  | { tipo: 'alturas'; y: number[][][] };

const hasta = <T>(g: Generator<void, T>): T => { let r = g.next(); while (!r.done) r = g.next(); return r.value; };

let ras: Rasante | null = null;
let planta: Plantas | null = null;
// abrir los binarios es asíncrono: «alturas» espera a que la planta esté
let lista: Promise<void> = Promise.resolve();

addEventListener('message', ({ data }: MessageEvent<PedidoCalzada>) => {
  if (data.tipo === 'planta') {
    lista = (async () => {
      const p = data.proyeccion;
      const [datos, union] = await Promise.all([
        data.rasante instanceof ArrayBuffer ? leerRasanteBin(data.rasante) : data.rasante,
        data.union instanceof ArrayBuffer ? leerCalzada(data.union) : data.union,
      ]);
      ras = new Rasante(datos, lon => (lon - p.lon0) * p.mLon, lat => -(lat - p.lat0) * p.mLat, data.exageracion);
      planta = hasta(plantas(union, p));
    })();
    lista.catch(() => undefined);   // el error se responde con «alturas»
    return;
  }
  lista.then(() => {
    data.y.forEach(([ya, yb, yaa, yab], i) => Object.assign(ras!.tramos[i], { ya, yb, yaa, yab }));
    const res: Mallas = hasta(mallas(planta!, ras!));
    postMessage(res, Object.values(res).flatMap(m => [m.pos.buffer, m.idx.buffer]) as ArrayBuffer[]);
  }).catch(e => postMessage({ error: e instanceof Error ? e.message : String(e) }));   // el mapa la calcula en el principal
});
