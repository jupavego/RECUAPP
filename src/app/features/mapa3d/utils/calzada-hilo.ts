import type { PedidoCalzada } from './calzada.worker';
import { Mallas, Proyeccion, mallas, plantas } from './calzada';
import type { Rasante } from './rasante';
import { marcaCarga } from './medir-carga';
import type { CalzadaCargada, RasanteCargada } from './vias-carga';

/**
 * La calzada calculada en paralelo. Uso: crear apenas lleguen los datos, `alturas()` cuando la rasante ya no vaya a cambiar,
 * `mallas()` al dibujar y `cerrar()` al salir.
 * T9: con los .bin, el hilo recibe el de la calzada por transferencia (sin copia: aquí deja de servir) y una copia del de la
 * rasante (comprimido, ~0,6 MB; el principal también lo usa), y los abre él. Con los JSON, los objetos como antes.
 */
export class CalzadaEnHilo {
  private hilo: Worker | null = null;
  private respuesta: Promise<Mallas | null> = Promise.resolve(null);

  constructor(private readonly calzada: CalzadaCargada, rasante: RasanteCargada, private readonly proyeccion: Proyeccion, exageracion: number) {
    if (typeof Worker === 'undefined') return;
    try {
      const hilo = new Worker(new URL('./calzada.worker', import.meta.url), { type: 'module' });
      this.respuesta = new Promise(resolver => {
        hilo.onmessage = ({ data }: MessageEvent<Mallas | { error: string }>) => {
          marcaCarga('calzada hilo: respuesta');
          if ('error' in data) console.warn(`[mapa3d] hilo de la calzada: ${data.error}; se calcula en el principal`);
          resolver('error' in data ? null : data as Mallas); this.cerrar();
        };
        hilo.onerror = () => { resolver(null); this.cerrar(); };
      });
      this.hilo = hilo;
      marcaCarga('calzada hilo: envío');
      const ras = rasante.archivo ? rasante.archivo.slice(0) : rasante.datos;
      if (calzada.archivo) {
        const union = calzada.archivo;
        calzada.archivo = null;   // transferido
        hilo.postMessage({ tipo: 'planta', rasante: ras, union, proyeccion, exageracion } satisfies PedidoCalzada,
          [union, ...(ras instanceof ArrayBuffer ? [ras] : [])]);
      } else {
        const union = this.calzada.union();
        // del JSON: la unión ya está en memoria (la promesa resuelve en el acto)
        union.then(u => u && hilo.postMessage({ tipo: 'planta', rasante: ras, union: u, proyeccion, exageracion } satisfies PedidoCalzada,
          ras instanceof ArrayBuffer ? [ras] : []));
      }
      marcaCarga('calzada hilo: enviado');
    } catch { /* sin hilos: se calcula en el principal */ }
  }

  alturas(ras: Rasante): void {
    this.enviar({ tipo: 'alturas', y: ras.tramos.map(t => [t.ya, t.yb, t.yaa, t.yab]) });
  }

  /** Las mallas del hilo o, si falló, calculadas aquí por tandas. `ceder` devuelve true si ya no hay que seguir. */
  async mallas(ras: Rasante, ceder: () => Promise<boolean>): Promise<Mallas | null> {
    const del = await this.respuesta;
    if (del) return del;
    const union = await this.calzada.union();
    if (!union) return null;
    const porTandas = async <T>(g: Generator<void, T>): Promise<T | null> => {
      let t0 = performance.now(), r = g.next();
      for (; !r.done; r = g.next()) {
        if (performance.now() - t0 > 25) { if (await ceder()) return null; t0 = performance.now(); }
      }
      return r.value;
    };
    const planta = await porTandas(plantas(union, this.proyeccion));
    return planta && porTandas(mallas(planta, ras));
  }

  cerrar(): void {
    this.hilo?.terminate();
    this.hilo = null;
  }

  private enviar(pedido: PedidoCalzada): void { this.hilo?.postMessage(pedido); }
}
