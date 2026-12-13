import type { PedidoCalzada } from './calzada.worker';
import { CalzadaUnion, Mallas, Proyeccion, mallas, plantas } from './calzada';
import type { DatosRasante, Rasante } from './rasante';
import { marcaCarga } from './medir-carga';

/**
 * La calzada calculada en paralelo. Uso: crear apenas lleguen los datos, `alturas()` cuando la rasante ya no vaya a cambiar,
 * `mallas()` al dibujar y `cerrar()` al salir.
 */
export class CalzadaEnHilo {
  private hilo: Worker | null = null;
  private respuesta: Promise<Mallas | null> = Promise.resolve(null);

  constructor(readonly union: CalzadaUnion, rasante: DatosRasante, private readonly proyeccion: Proyeccion, exageracion: number) {
    if (typeof Worker === 'undefined') return;
    try {
      const hilo = new Worker(new URL('./calzada.worker', import.meta.url), { type: 'module' });
      this.respuesta = new Promise(resolver => {
        hilo.onmessage = ({ data }: MessageEvent<Mallas>) => { marcaCarga('calzada hilo: respuesta'); resolver(data); this.cerrar(); };
        hilo.onerror = () => { resolver(null); this.cerrar(); };
      });
      this.hilo = hilo;
      marcaCarga('calzada hilo: envío');
      this.enviar({ tipo: 'planta', rasante, union, proyeccion, exageracion });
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
    const porTandas = async <T>(g: Generator<void, T>): Promise<T | null> => {
      let t0 = performance.now(), r = g.next();
      for (; !r.done; r = g.next()) {
        if (performance.now() - t0 > 25) { if (await ceder()) return null; t0 = performance.now(); }
      }
      return r.value;
    };
    const planta = await porTandas(plantas(this.union, this.proyeccion));
    return planta && porTandas(mallas(planta, ras));
  }

  cerrar(): void {
    this.hilo?.terminate();
    this.hilo = null;
  }

  private enviar(pedido: PedidoCalzada): void { this.hilo?.postMessage(pedido); }
}
