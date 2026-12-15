/**
 * Tiempos de cada etapa de la carga del mapa 3D (T8). Deja marcas `performance.mark/measure` con el prefijo «mapa3d:»
 * (se ven en la pestaña Rendimiento de DevTools) y, solo con `?perf` en la dirección, imprime un resumen en la consola,
 * lo muestra en un panel discreto y lo deja en `window.__cargaMapa3d` para medirlo sin interfaz.
 *
 * Cada llamada cuesta microsegundos y no toca la escena: sin `?perf` no se ve nada.
 *
 * Uso: `inicio()` al entrar; `datos()` cuando llegan todas las descargas; `hasta('etapa')` al terminar cada etapa
 * (la etapa va desde la marca anterior); `listo()` cuando se quita el cargador; `primerCuadro()` tras el primer dibujo.
 */
const P = 'mapa3d:';

interface Etapa { nombre: string; ms: number; desde: number; heapMB?: number }
interface Recurso { archivo: string; inicio: number; fin: number; ms: number; kb: number }
export interface ResumenCarga {
  /** ms desde que se abrió la página (timeOrigin) */
  inicio: number; datos: number; listo: number; primerCuadro: number;
  /** primer cuadro dibujado con la escena completa (T10: el primer cuadro llega antes, a medio construir) */
  completo?: number;
  etapas: Etapa[];
  descargas: Recurso[];
  /** fuente → ms desde inicio() en que la app la tuvo lista (descargada y convertida) */
  fuentes: Record<string, number>;
  /** ms desde inicio(): copia de los datos al hilo (envío→enviado, en el hilo principal) y respuesta con las mallas */
  hiloCalzada: { envio: number; enviado: number; respuesta: number } | null;
}

const ACTIVO = typeof location !== 'undefined' && new URLSearchParams(location.search).has('perf');
/** T40 · `?perf&gcetapas` (solo en mediciones, con Chromium lanzado con --js-flags=--expose-gc): recolecta al cerrar
 * cada etapa para anotar la memoria que de verdad retiene. Altera los tiempos: va en una corrida aparte. */
const GC_ETAPAS = ACTIVO && new URLSearchParams(location.search).has('gcetapas');
function heapMB(): number | undefined {
  if (!ACTIVO) return undefined;
  if (GC_ETAPAS) (window as unknown as { gc?: () => void }).gc?.();
  const m = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  return m ? Math.round(m.usedJSHeapSize / 2 ** 20 * 10) / 10 : undefined;
}

export interface SumaCarga { ms: number; veces: number; primera: number; ultima: number; /** [inicio, fin, inicio, fin…] de cada lote */ tramos: number[] }
/**
 * T40 · Trabajo que corre fuera de las etapas (fachadas y cercas por lotes entre cuadros): solo con `?perf` suma su tiempo
 * de hilo principal por nombre en `window.__sumasMapa3d`. `t0` es el performance.now() del comienzo del lote.
 */
export function sumarCarga(nombre: string, t0: number): void {
  if (!ACTIVO) return;
  const w = window as unknown as { __sumasMapa3d?: Record<string, SumaCarga> };
  const sumas = w.__sumasMapa3d ??= {};
  const ahora = performance.now();
  const s = sumas[nombre] ??= { ms: 0, veces: 0, primera: t0, ultima: ahora, tramos: [] };
  s.ms += ahora - t0; s.veces++; s.ultima = ahora; s.tramos.push(t0, ahora);
}

export class MedirCarga {
  readonly activo = ACTIVO;
  private nombres: string[] = [];
  private anterior = '';
  private t: Record<string, number> = {};
  private etapas: Etapa[] = [];
  private fuentes: Record<string, number> = {};
  private informado = false;

  private marcar(n: string): number {
    const nombre = P + n;
    this.nombres.push(nombre);
    return this.t[n] = performance.mark(nombre).startTime;
  }

  inicio(): void {
    for (const n of this.nombres) { performance.clearMarks(n); performance.clearMeasures(n); }
    this.nombres = []; this.etapas = []; this.fuentes = {}; this.t = {}; this.informado = false;
    this.marcar('inicio');
    this.anterior = 'inicio';
  }

  /** Una fuente de datos llegó (descargada y convertida a objetos). */
  fuente(nombre: string): void { this.fuentes[nombre] = performance.now() - (this.t['inicio'] ?? 0); }

  /** Llegaron todas las descargas: cierra la etapa «descargas». */
  datos(): void { this.marcar('datos'); this.medir('descargas', 'inicio', 'datos'); this.anterior = 'datos'; }

  /** Termina la etapa `nombre`, que empezó en la marca anterior. */
  hasta(nombre: string): void {
    const fin = 'fin ' + nombre;
    this.marcar(fin);
    this.medir(nombre, this.anterior, fin);
    this.anterior = fin;
  }

  listo(): void {
    if (this.t['listo'] !== undefined || this.t['inicio'] === undefined) return;
    this.marcar('listo');
    if (this.t['primer cuadro'] !== undefined) this.informar();
  }

  primerCuadro(): void {
    if (this.t['primer cuadro'] !== undefined || this.t['inicio'] === undefined) return;
    this.marcar('primer cuadro');
    // desde T10 el primer cuadro llega a mitad de la construcción (en cuanto está el terreno): se mide desde que se entra
    // al mapa y no desde la etapa anterior, y no se suma a las etapas (el resumen lo excluye por empezar con «primer»)
    this.medir('primer cuadro (desde entrar al mapa)', 'inicio', 'primer cuadro');
    if (this.t['listo'] !== undefined) this.informar();
  }

  /** Primer cuadro con la escena ya construida (desde T10 el primero llega antes). Solo marca: no es una etapa. */
  completo(): void {
    if (this.t['completo'] !== undefined || this.t['inicio'] === undefined) return;
    this.marcar('completo');
    const r = (window as unknown as { __cargaMapa3d?: ResumenCarga }).__cargaMapa3d;
    if (r) r.completo = this.t['completo'];
  }

  private medir(nombre: string, a: string, b: string): void {
    const ms = this.t[b] - this.t[a];
    this.etapas.push({ nombre, ms, desde: this.t[a], heapMB: heapMB() });
    const m = P + nombre;
    this.nombres.push(m);
    try { performance.measure(m, P + a, P + b); } catch { /* marcas borradas por otra visita */ }
  }

  private resumen(): ResumenCarga {
    const t0 = this.t['inicio'];
    const descargas = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
      .filter(r => r.startTime >= t0 - 1 && r.startTime <= (this.t['datos'] ?? Infinity) && /\/data\/|supabase|\.jpg|\.json/.test(r.name))
      .map(r => ({ archivo: r.name.replace(/^https?:\/\/[^/]+\//, '').replace(/\?.*$/, '').slice(0, 70),
        inicio: r.startTime - t0, fin: r.responseEnd - t0, ms: r.responseEnd - r.startTime, kb: (r.transferSize || r.encodedBodySize) / 1024 }))
      .sort((a, b) => b.ms - a.ms);
    const envio = performance.getEntriesByName(P + 'calzada hilo: envío').at(-1)?.startTime;
    const enviado = performance.getEntriesByName(P + 'calzada hilo: enviado').at(-1)?.startTime ?? NaN;
    const resp = performance.getEntriesByName(P + 'calzada hilo: respuesta').at(-1)?.startTime;
    return {
      inicio: t0, datos: this.t['datos'], listo: this.t['listo'], primerCuadro: this.t['primer cuadro'], completo: this.t['completo'],
      etapas: this.etapas, descargas, fuentes: this.fuentes,
      hiloCalzada: envio !== undefined && resp !== undefined ? { envio: envio - t0, enviado: enviado - t0, respuesta: resp - t0 } : null,
    };
  }

  private informar(): void {
    if (this.informado || !this.activo) return;
    this.informado = true;
    const r = this.resumen();
    const s = (ms: number) => +(ms / 1000).toFixed(2);
    const construir = r.etapas.filter(e => e.nombre !== 'descargas' && !e.nombre.startsWith('primer'));
    const totalConstruir = construir.reduce((a, e) => a + e.ms, 0);
    const ultimaRed = Math.max(0, ...r.descargas.map(d => d.fin));
    (window as unknown as { __cargaMapa3d: ResumenCarga }).__cargaMapa3d = r;
    console.groupCollapsed(`[mapa3d] carga: listo a ${s(r.listo)} s de abrir la página (${s(r.listo - r.inicio)} s desde entrar al mapa)`);
    console.table(r.etapas.map(e => ({ etapa: e.nombre, s: s(e.ms), '% del total': +(100 * e.ms / (r.listo - r.inicio)).toFixed(1) })));
    console.log(`descargas ${s(r.datos - r.inicio)} s (última respuesta de red a ${s(ultimaRed)} s; ` +
      `${s(r.datos - r.inicio - ultimaRed)} s de convertir y esperar); construir ${s(totalConstruir)} s; ` +
      `primer cuadro a ${s(r.primerCuadro)} s; listo a ${s(r.listo)} s (desde abrir la página)`);
    if (r.hiloCalzada) console.log(`hilo de calzada: copiar los datos al hilo ${s(r.hiloCalzada.enviado - r.hiloCalzada.envio)} s (hilo principal); ` +
      `respondió ${s(r.hiloCalzada.respuesta - r.hiloCalzada.envio)} s después, a ${s(r.hiloCalzada.respuesta)} s de entrar al mapa`);
    console.table(r.descargas.map(d => ({ archivo: d.archivo, 'empieza s': s(d.inicio), 'termina s': s(d.fin), 'red s': s(d.ms), KB: Math.round(d.kb) })));
    console.table(Object.entries(r.fuentes).sort((a, b) => a[1] - b[1]).map(([k, v]) => ({ fuente: k, 'lista s': s(v) })));
    console.groupEnd();
    // panel: abajo a la izquierda, sin capturar el ratón (el de cuadros por segundo va arriba)
    const el = document.createElement('pre');
    el.style.cssText = 'position:fixed;bottom:8px;left:8px;z-index:9999;margin:0;padding:6px 8px;font:11px/1.35 monospace;color:#9f9;background:rgba(0,0,0,.7);pointer-events:none;border-radius:4px;max-height:60vh;overflow:hidden';
    const fila = (n: string, ms: number) => `${n.padEnd(34).slice(0, 34)} ${(ms / 1000).toFixed(2).padStart(6)} s`;
    el.textContent = ['carga del mapa 3D (?perf)',
      fila('listo (desde abrir la página)', r.listo), fila('primer cuadro', r.primerCuadro), fila('entrar al mapa', r.inicio),
      '─'.repeat(43), ...[...r.etapas].sort((a, b) => b.ms - a.ms).map(e => fila(e.nombre, e.ms))].join('\n');
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 60000);
  }
}

/** Para los hilos (calzada): una marca suelta con el mismo prefijo. */
export function marcaCarga(nombre: string): void { try { performance.mark(P + nombre); } catch { /* sin API */ } }
