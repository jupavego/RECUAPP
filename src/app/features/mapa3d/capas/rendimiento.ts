// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';
import { AjusteCuadros } from '../utils/ajuste-cuadros';

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoRendimiento = Pick<Mapa3dComponent,
  'bloquesArboles' | 'camara' | 'construido' | 'controles' | 'destroyRef' | 'destruido' | 'escena' | 'flota' | 
  'flotaSimple' | 'gruposCapa' | 'mallasCercas' | 'mallasEdificios' | 'mallasFachadas' | 'mallasGente' | 'modoFoto' | 'perf' | 'perfil' | 
  'ratioMax' | 'renderer' | 'ritmoPleno' | 'teselasArboles' | 'teselasCintas' | 'ultimoMovimiento'>;

/**
 * T19 · Rendimiento: resolución adaptable, panel ?perf y resumen por capa (T12, ?capas).
 */
export class CapaRendimiento {
  constructor(private readonly c: EntornoRendimiento) {}

  /**
   * Resumen por capa para `?capas` (y para los scripts de medición): mallas, triángulos, llamadas de dibujo y memoria de
   * geometría de cada grupo, ordenado por triángulos. «ahora» es lo que la cámara actual dibuja (visible, en su capa y
   * dentro del cono de visión, como lo decide el renderizador); el total es todo lo que la capa tiene cargado.
   */
  resumenCapas(imprimir = true): { capa: string; mallas: number; triangulos: number; trisAhora: number; llamadas: number; llamadasAhora: number; sombra: number; geometriaMB: number }[] {
    const cam = this.c.camara;
    cam.updateMatrixWorld();
    this.c.escena.updateMatrixWorld();
    const cono = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    this.c.teselasCintas.actualizar(cam);
    const vistos = new Set<ArrayBufferLike>();
    const bytes = (g: THREE.BufferGeometry, extra: (THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined)[]) => {
      let b = 0;
      for (const a of [...Object.values(g.attributes), g.index, ...extra]) {
        if (!a) continue;
        const arr = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data.array : (a as THREE.BufferAttribute).array;
        if (vistos.has(arr.buffer)) continue;
        vistos.add(arr.buffer);
        b += arr.byteLength;
      }
      return b;
    };
    const filas: ReturnType<Mapa3dComponent['resumenCapas']> = [];
    const raices: [string, THREE.Object3D][] = [...this.c.escena.children].map(o => [o.name && this.c.gruposCapa.get(o.name) === o ? o.name : `(sin capa) ${o.type}`, o]);
    for (const [capa, raiz] of raices) {
      const f = { capa, mallas: 0, triangulos: 0, trisAhora: 0, llamadas: 0, llamadasAhora: 0, sombra: 0, geometriaMB: 0 };
      let b = 0;
      const recorrer = (o: THREE.Object3D, visible: boolean) => {
        visible &&= o.visible;
        const m = o as THREE.Mesh & THREE.InstancedMesh & THREE.Sprite;
        if (m.isMesh || (o as THREE.Line).isLine || (o as THREE.Points).isPoints || m.isSprite) {
          const g = m.geometry as THREE.BufferGeometry;
          const n = m.isInstancedMesh ? m.count : 1;
          const tris = m.isMesh || m.isSprite ? ((g.index ? g.index.count : g.getAttribute('position')?.count ?? 0) / 3) * n : 0;
          const llamadas = Array.isArray(m.material) ? Math.max(1, g.groups.length) : 1;
          f.mallas++;
          f.triangulos += tris;
          f.llamadas += llamadas;
          b += bytes(g, m.isInstancedMesh ? [m.instanceMatrix, m.instanceColor] : []);
          const enCono = !o.frustumCulled || (m.isSprite ? cono.intersectsSprite(m) : cono.intersectsObject(o));
          if (visible && o.layers.test(cam.layers) && enCono && (!m.isInstancedMesh || m.count > 0)) {
            f.trisAhora += this.c.teselasCintas.triangulosAhora(o) ?? tris;
            f.llamadasAhora += llamadas;
            if (o.castShadow) f.sombra += llamadas;
          }
        }
        for (const c of o.children) recorrer(c, visible);
      };
      recorrer(raiz, true);
      f.geometriaMB = Math.round(b / 2 ** 20 * 10) / 10;
      if (f.mallas) filas.push(f);
    }
    filas.sort((a, z) => z.triangulos - a.triangulos);
    if (imprimir) {
      console.info(`[capas] ${filas.length} capas · ${filas.reduce((s, x) => s + x.mallas, 0)} mallas · ${(filas.reduce((s, x) => s + x.triangulos, 0) / 1e6).toFixed(2)} M triángulos cargados · `
        + `ahora ${(filas.reduce((s, x) => s + x.trisAhora, 0) / 1e6).toFixed(2)} M y ${filas.reduce((s, x) => s + x.llamadasAhora, 0)} llamadas estimadas (sin contar sombras ni nubes)`);
      console.table(filas.map(x => ({ ...x, triangulos: Math.round(x.triangulos), trisAhora: Math.round(x.trisAhora) })));
    }
    return filas;
  }
  /** Con `?capas` en la dirección, imprime el resumen por capa cuando la escena termina de construirse. */
  resumenCapasAlTerminar(): void {
    let espera = 0;
    const reloj = setInterval(() => {
      if (this.c.destruido) { clearInterval(reloj); return; }
      if (!this.c.construido) return;
      if (++espera < 3) return;          // unos segundos más: llegan las capas que se piden aparte (barrios, flujo, redes)
      clearInterval(reloj);
      this.resumenCapas();
    }, 1000);
    this.c.destroyRef.onDestroy(() => clearInterval(reloj));
  }
  private degradado = false;
  private promedioMs = 16;
  private camaraAnterior = new THREE.Vector3();
  private objetivoAnterior = new THREE.Vector3();
  /** T47 · ajuste en marcha (utils/ajuste-cuadros.ts). `?ajuste=0` lo apaga para medir o comparar. */
  private readonly ajuste = new AjusteCuadros();
  private readonly ajustable = typeof location === 'undefined' || new URLSearchParams(location.search).get('ajuste') !== '0';
  /** `?ajuste=1`: el ajuste actúa aunque `?perf` o `?ritmo=pleno` estén puestos (para medirlo; sin esto las mediciones no lo ejercitan). */
  private readonly ajusteForzado = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ajuste') === '1';
  /** momento del cuadro anterior si la cámara ya se movía (0: estaba quieta) */
  private cuadroAnterior = 0;
  private moviendo = false;

  /** escalón de calidad vigente (0: la del perfil). En modo fotografía y en grabaciones no se baja nada. */
  get escalon(): number {
    return this.ajustable && (this.ajusteForzado || !this.c.ritmoPleno) && !this.c.modoFoto() ? this.ajuste.escalon : 0;
  }

  private ultimaSombra = 0;
  /**
   * Con las sombras pendientes de repintar: ¿se dejan para después? Sí mientras la cámara se mueve en el escalón 3 o más,
   * pero a lo sumo 2 s (al conducir no para nunca y las sombras quedarían atrás).
   */
  pausarSombras(): boolean {
    const ahora = performance.now();
    if (this.moviendo && this.escalon >= 3 && ahora - this.ultimaSombra < 2000) return true;
    this.ultimaSombra = ahora;
    return false;
  }

  /**
   * Resolución dinámica: si la máquina no da abasto mientras la cámara se mueve, baja la densidad de píxeles
   * hasta que se detiene; en reposo siempre vuelve a la máxima, así la imagen quieta no pierde nitidez.
   * T47: además mide cada cuadro en movimiento y, si no llega a 30 por segundo, sube un escalón de ajuste.
   */
  ajustarResolucion(ahora: number, dt: number): void {
    this.promedioMs += (dt * 1000 - this.promedioMs) * 0.1;
    const moviendo = this.c.camara.position.distanceToSquared(this.camaraAnterior) > 1e-3
      || this.c.controles.target.distanceToSquared(this.objetivoAnterior) > 1e-3;
    this.camaraAnterior.copy(this.c.camara.position);
    this.objetivoAnterior.copy(this.c.controles.target);
    this.moviendo = moviendo;
    const activo = this.ajustable && (this.ajusteForzado || !this.c.ritmoPleno) && !this.c.modoFoto();
    if (moviendo && activo && this.cuadroAnterior) this.ajuste.muestra(ahora - this.cuadroAnterior);
    this.cuadroAnterior = moviendo ? ahora : 0;
    if (moviendo) {
      this.c.ultimoMovimiento = ahora;
      const escalon = this.escalon;
      const ratio = Math.min(this.c.ratioMax, escalon >= 4 ? 0.75 : escalon >= 1 ? 1 : this.promedioMs > 20 ? 1.25 : this.c.ratioMax);
      if (ratio < this.c.renderer.getPixelRatio()) {
        this.degradado = true;
        this.c.renderer.setPixelRatio(ratio);
      }
    } else if (this.degradado && ahora - this.c.ultimoMovimiento > 250) {
      this.degradado = false;
      this.c.renderer.setPixelRatio(this.c.ratioMax);
    }
  }

  crearPanelPerf(padre: HTMLElement): void {
    const el = document.createElement('pre');
    el.style.cssText = 'position:fixed;top:8px;left:8px;z-index:9999;margin:0;padding:6px 8px;font:11px/1.35 monospace;color:#9f9;background:rgba(0,0,0,.7);pointer-events:none;border-radius:4px';
    padre.appendChild(el);
    this.c.perf = { el, acumulado: 0, cuadros: 0, sombras: 0, msActualizar: 0, msRender: 0 };
  }

  mostrarPerf(dt: number): void {
    const p = this.c.perf!;
    p.acumulado += dt;
    p.cuadros++;
    if (p.acumulado < 0.5) return;
    const i = this.c.renderer.info;
    // objetos visibles por tipo: de dónde salen las llamadas de dibujo
    const tipos: Record<string, number> = {};
    this.c.escena.traverseVisible(o => {
      const k = (o as THREE.Sprite).isSprite ? 'sprites' : (o as THREE.InstancedMesh).isInstancedMesh ? 'instanciadas'
        : (o as THREE.Mesh).isMesh ? 'mallas' : (o as THREE.Line).isLine ? 'líneas' : '';
      if (k) tipos[k] = (tipos[k] ?? 0) + 1;
    });
    // triángulos dibujados por capa (solo lo visible): dónde se va el trabajo de la GPU
    const capas = new Map<THREE.Object3D, string>();
    const marcar = (nombre: string, objs: Iterable<THREE.Object3D | null | undefined>) => { for (const o of objs) if (o) capas.set(o, nombre); };
    marcar('edificios', this.c.mallasEdificios);
    marcar('fachadas', this.c.mallasFachadas.map(f => f.malla));
    marcar('cercas', this.c.mallasCercas.map(f => f.malla));
    marcar('árboles', [...this.c.teselasArboles.flatMap(t => [t.cerca, t.medio, t.lejos]), ...this.c.bloquesArboles.map(b => b.lejos)]);
    marcar('gente', this.c.mallasGente);
    marcar('tráfico', [...this.c.flota.flat(), ...this.c.flotaSimple]);
    const porCapa: Record<string, number> = {};
    const sinCapa: { tris: number; txt: string }[] = [];
    this.c.escena.traverseVisible(o => {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !m.geometry) return;
      const g = m.geometry;
      const base = (g.index ? g.index.count : g.getAttribute('position')?.count ?? 0) / 3;
      const tris = base * ((o as THREE.InstancedMesh).isInstancedMesh ? (o as THREE.InstancedMesh).count : 1);
      const nombre = capas.get(o) ?? 'otras';
      porCapa[nombre] = (porCapa[nombre] ?? 0) + tris;
      if (nombre === 'otras' && tris > 20000) sinCapa.push({ tris, txt: `${(o as THREE.InstancedMesh).isInstancedMesh ? 'inst' : 'malla'} ${((m.material as THREE.MeshStandardMaterial).color?.getHexString() ?? '-')} x${(o as THREE.InstancedMesh).count ?? 1}` });
    });
    sinCapa.sort((u, v) => v.tris - u.tris);
    p.el.textContent = [
      'triángulos por capa: ' + Object.entries(porCapa).sort((u, v) => v[1] - u[1]).map(([k, v]) => `${k} ${(v / 1000).toFixed(0)}k`).join(' · '),
      sinCapa.length ? 'mayores sin clasificar: ' + sinCapa.slice(0, 4).map(x => `${(x.tris / 1000).toFixed(0)}k ${x.txt}`).join(' | ') : '',
      Object.entries(tipos).map(([k, v]) => `${k} ${v}`).join(' · '),
      `${(p.cuadros / p.acumulado).toFixed(0)} fps · ${(p.acumulado / p.cuadros * 1000).toFixed(1)} ms/cuadro`,
      `CPU actualizar ${(p.msActualizar / p.cuadros).toFixed(2)} ms · render ${(p.msRender / p.cuadros).toFixed(2)} ms`,
      `llamadas ${i.render.calls} · triángulos ${(i.render.triangles / 1000).toFixed(0)} k`,
      `geometrías ${i.memory.geometries} · texturas ${i.memory.textures}`,
      `perfil ${this.c.perfil.nombre} · escalón ${this.escalon} · ratio ${this.c.renderer.getPixelRatio()}${this.degradado ? ' (bajado)' : ''} · mapas de sombra ${(p.sombras / p.acumulado).toFixed(1)}/s`,
    ].filter(Boolean).join('\n');
    p.acumulado = p.cuadros = p.sombras = p.msActualizar = p.msRender = 0;
  }
}
