import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { SessionService } from './session.service';
import {
  FinalidadConsentimiento, Logro, LogroUsuario, MovimientoPuntos, NivelLogro, Puntaje, Referencia,
  TipoReferencia, VERSION_AUTORIZACION, nivelDePuntos,
} from '../models/juego.model';
import { SECCIONES_JUEGO, pasoLaMitad } from '../juego-secciones';

/** Aviso flotante de «logro desbloqueado» (o puntos manuales). */
export interface AvisoJuego {
  id: number;
  titulo: string;
  detalle: string | null;
  puntos: number;
  icono: string | null;
  categoria: string | null;
}

/** Un logro del catálogo con el avance del usuario. */
export interface EstadoLogro {
  logro: Logro;
  /** niveles alcanzados (0 = ninguno) y total de niveles */
  nivel: number;
  total: number;
  ganado: boolean;
  completo: boolean;
  progreso: number;
  /** umbral del siguiente nivel (o del último, si ya está completo) */
  meta: number;
  pct: number;
  siguiente: { nombre: string | null; puntos: number; umbral: number } | null;
  puntosGanados: number;
  puntosPosibles: number;
}

const DANE_PILOTO = '05308';
const DURACION_AVISO_MS = 6500;

/** Fecha de Colombia (AAAA-MM-DD): la racha y los topes se cuentan por día de Colombia. */
const hoyColombia = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

/**
 * Puntos, logros y niveles del usuario con sesión (supabase/migrations/013–017).
 *
 * El servidor decide todo: aquí solo se reportan los eventos que conoce el navegador
 * (visita_dia, vio_secretaria, vio_seccion), se leen los puntos y se avisa de lo nuevo. Los logros que disparan
 * triggers (perfil, avatar, aportes) se descubren con `sincronizar()`: compara el libro mayor con el
 * último movimiento ya visto y muestra un aviso por cada movimiento nuevo.
 */
@Injectable({ providedIn: 'root' })
export class JuegoService {
  private readonly supabase = inject(SupabaseService);
  private readonly session  = inject(SessionService);

  readonly puntaje = signal<Puntaje | null>(null);
  /** nivel numérico (1, 2, 3…) que dan los puntos; ver nivelDePuntos */
  readonly nivel   = computed(() => {
    const p = this.puntaje();
    return p ? nivelDePuntos(p.puntos) : null;
  });
  readonly avisos  = signal<AvisoJuego[]>([]);

  private usuario: string | null = null;
  /** id del último movimiento del libro mayor ya visto; null = aún no se ha tomado la referencia */
  private ultimoMovimiento: number | null = null;
  private catalogoCache: Promise<Logro[]> | null = null;
  private readonly referenciasCache = new Map<string, Promise<Referencia[]>>();
  private tiposEventoCache: Promise<Map<string, TipoReferencia | null>> | null = null;
  private sincronizando: Promise<void> | null = null;

  constructor() {
    effect(() => {
      const uid = this.session.initialized() ? this.session.user()?.id ?? null : undefined;
      if (uid === undefined) return;
      untracked(() => void this.alCambiarUsuario(uid));
    });
    this.vigilarSecciones();
  }

  /**
   * Secciones y secretarías («vio_seccion:biblioteca», «vio_secretaria:sal») que ya le contaron al
   * usuario actual. Sus puntos se ganan una sola vez, así que se guardan en este navegador y no se
   * vuelven a reportar. Solo se marcan cuando la base aceptó el evento.
   */
  private contadas = new Set<string>();
  private claveContadas(uid: string): string { return `juego-contadas-${uid}`; }

  /** ¿Esta sección o secretaría ya le contó al usuario? (true también mientras se reporta) */
  yaContada(tipo: 'vio_secretaria' | 'vio_seccion', objeto: string): boolean {
    return this.contadas.has(`${tipo}:${objeto}`);
  }

  /** Reporta una sección o secretaría recorrida, una sola vez por usuario. */
  async contar(tipo: 'vio_secretaria' | 'vio_seccion', objeto: string): Promise<void> {
    const uid = this.usuario;
    const k = `${tipo}:${objeto}`;
    if (!uid || this.contadas.has(k)) return;
    this.contadas.add(k);
    if (!(await this.registrar(tipo, objeto))) { this.contadas.delete(k); return; }
    if (this.usuario !== uid) return;
    try { localStorage.setItem(this.claveContadas(uid), JSON.stringify([...this.contadas])); } catch { /* sin almacenamiento */ }
  }

  /**
   * «Recorre RECUAPP»: al desplazarse (en cualquier página o panel), cada sección de SECCIONES_JUEGO
   * cuya mitad ya quedó por encima del borde inferior de la pantalla se reporta como vio_seccion.
   */
  private vigilarSecciones(): void {
    if (typeof document === 'undefined') return;
    let marco = 0;
    const medir = () => {
      marco = 0;
      if (!this.usuario) return;
      for (const s of SECCIONES_JUEGO) {
        if (this.yaContada('vio_seccion', s.codigo)) continue;
        const el = document.querySelector(s.selector);
        if (el && pasoLaMitad(el, s.umbral)) void this.contar('vio_seccion', s.codigo);
      }
    };
    const alMover = () => { if (!marco) marco = requestAnimationFrame(medir); };
    document.addEventListener('scroll', alMover, { capture: true, passive: true });
  }

  private async alCambiarUsuario(uid: string | null): Promise<void> {
    if (uid === this.usuario) return;
    this.usuario = uid;
    this.ultimoMovimiento = null;
    this.puntaje.set(null);
    this.avisos.set([]);
    this.contadas = new Set();
    if (!uid) return;
    try { this.contadas = new Set(JSON.parse(localStorage.getItem(this.claveContadas(uid)) ?? '[]')); } catch { /* sin almacenamiento */ }

    await this.sincronizar(false);   // referencia: lo ganado antes de esta visita no se anuncia
    await this.registrarVisitaDelDia(uid);
  }

  /** Un evento visita_dia por usuario y día (el servidor lo deduplica igual; esto ahorra la llamada). */
  private async registrarVisitaDelDia(uid: string): Promise<void> {
    const clave = `juego-visita-${uid}`;
    const hoy = hoyColombia();
    try { if (localStorage.getItem(clave) === hoy) return; } catch { /* sin almacenamiento */ }
    await this.registrar('visita_dia');
    try { localStorage.setItem(clave, hoy); } catch { /* sin almacenamiento */ }
  }

  /**
   * Reporta un evento del navegador; true si la base lo aceptó.
   * Silencioso ante errores: el juego nunca debe romper la vista.
   */
  async registrar(tipo: 'visita_dia' | 'vio_secretaria' | 'vio_seccion', objeto = ''): Promise<boolean> {
    if (!this.session.isLoggedIn()) return false;
    const { data, error } = await this.supabase.rpc('registrar_evento', { p_tipo: tipo, p_objeto: objeto });
    if (error) { console.debug('[juego] registrar_evento', tipo, error.message); return false; }
    if (Array.isArray(data) && data.length) await this.sincronizar();
    return true;
  }

  /**
   * Relee el puntaje y anuncia los movimientos nuevos del libro mayor.
   * Llamarla después de cualquier acción que pueda dar puntos por trigger.
   */
  sincronizar(anunciar = true): Promise<void> {
    // si ya hay una en curso, encadenar otra al terminar (pudo llegar un movimiento nuevo entre tanto)
    const previa = this.sincronizando ?? Promise.resolve();
    const esta = previa.then(() => this.hacerSincronizacion(anunciar));
    this.sincronizando = esta.finally(() => { if (this.sincronizando === esta) this.sincronizando = null; });
    return esta;
  }

  private async hacerSincronizacion(anunciar: boolean): Promise<void> {
    const uid = this.usuario;
    if (!uid) return;

    if (this.ultimoMovimiento === null || !anunciar) {
      const { data } = await this.supabase.from('puntos_movimientos')
        .select('id').eq('user_id', uid).order('id', { ascending: false }).limit(1);
      this.ultimoMovimiento = (data?.[0]?.id as number | undefined) ?? 0;
    } else {
      const { data } = await this.supabase.from('puntos_movimientos')
        .select('id, puntos, motivo, logro, nivel, creado')
        .eq('user_id', uid).gt('id', this.ultimoMovimiento)
        .order('id', { ascending: true }).limit(20);
      const nuevos = (data ?? []) as MovimientoPuntos[];
      if (nuevos.length) {
        this.ultimoMovimiento = nuevos[nuevos.length - 1].id;
        await this.anunciar(nuevos);
      }
    }

    const { data: p } = await this.supabase.rpc('mi_puntaje');
    if (this.usuario === uid && p) this.puntaje.set(p as Puntaje);
  }

  private async anunciar(movs: MovimientoPuntos[]): Promise<void> {
    const catalogo = await this.catalogo().catch(() => [] as Logro[]);
    const porCodigo = new Map(catalogo.map(l => [l.codigo, l]));
    const avisos = movs.map<AvisoJuego>(m => {
      const l = m.logro ? porCodigo.get(m.logro) : undefined;
      // pago por objeto (p. ej. una secretaría): sin nivel; el objeto va en el motivo, tras « · »
      const nivel = l && !m.nivel ? m.motivo.split(' · ').slice(1).join(' · ') || null
        : l && m.nivel && l.niveles.length > 1 ? l.niveles[m.nivel - 1]?.nombre ?? null : null;
      return {
        id: m.id,
        titulo: l?.nombre ?? m.motivo,
        detalle: nivel ?? (l ? null : 'Puntos otorgados por la administración'),
        puntos: m.puntos,
        icono: l?.icono ?? 'estrella',
        categoria: l?.categoria ?? null,
      };
    });
    this.avisos.update(a => [...a, ...avisos].slice(-4));
    for (const a of avisos) setTimeout(() => this.cerrarAviso(a.id), DURACION_AVISO_MS);
  }

  cerrarAviso(id: number): void {
    this.avisos.update(a => a.filter(x => x.id !== id));
  }

  // ── Lecturas ────────────────────────────────────────────────

  /** Catálogo de logros visibles (activos y no secretos, más los secretos ya ganados). */
  catalogo(): Promise<Logro[]> {
    if (!this.catalogoCache) {
      const p: Promise<Logro[]> = Promise.resolve(
        this.supabase.from('logros').select('*').order('orden'),
      ).then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as Logro[];
      });
      p.catch(() => { if (this.catalogoCache === p) this.catalogoCache = null; });
      this.catalogoCache = p;
    }
    return this.catalogoCache;
  }

  /** El admin cambió el catálogo: olvidar la copia. */
  olvidarCatalogo(): void { this.catalogoCache = null; }

  async misLogros(): Promise<LogroUsuario[]> {
    const uid = this.session.user()?.id;
    if (!uid) return [];
    const { data } = await this.supabase.from('logros_usuario')
      .select('logro, progreso, nivel, completado, actualizado').eq('user_id', uid);
    return (data ?? []) as LogroUsuario[];
  }

  async movimientos(limite = 20): Promise<MovimientoPuntos[]> {
    const uid = this.session.user()?.id;
    if (!uid) return [];
    const { data } = await this.supabase.from('puntos_movimientos')
      .select('id, puntos, motivo, logro, nivel, creado')
      .eq('user_id', uid).order('id', { ascending: false }).limit(limite);
    return (data ?? []) as MovimientoPuntos[];
  }

  /** Catálogo y progreso del usuario juntos: lo que pintan las insignias y «Próximos logros». */
  async estadoLogros(): Promise<EstadoLogro[]> {
    const [catalogo, mios] = await Promise.all([this.catalogo(), this.misLogros()]);
    const porLogro = new Map(mios.map(m => [m.logro, m]));
    return Promise.all(catalogo.filter(l => l.activo).map(async logro => {
      const lu = porLogro.get(logro.codigo);
      const umbrales = await Promise.all(logro.niveles.map(n => this.umbral(logro, n)));
      const nivel = lu?.nivel ?? 0;
      const total = logro.niveles.length;
      const sig = nivel < total ? logro.niveles[nivel] : null;
      const progreso = lu?.progreso ?? 0;
      const meta = sig ? umbrales[nivel] : umbrales[total - 1];
      // puntos por objeto distinto (021): lo recorrido ya los ganó; el total sale del umbral «todas»
      const pObj = logro.regla.tipo === 'distintos' ? logro.regla.puntos_objeto ?? 0 : 0;
      const objetos = pObj ? Math.max(...umbrales, progreso) : 0;
      return {
        logro,
        nivel,
        total,
        ganado: nivel > 0,
        completo: nivel >= total,
        progreso,
        meta,
        pct: meta > 0 ? Math.min(100, Math.round(100 * Math.min(progreso, meta) / meta)) : 0,
        siguiente: sig ? { nombre: sig.nombre ?? null, puntos: sig.puntos, umbral: umbrales[nivel] } : null,
        puntosGanados: logro.niveles.slice(0, nivel).reduce((s, n) => s + n.puntos, 0) + pObj * progreso,
        puntosPosibles: logro.niveles.reduce((s, n) => s + n.puntos, 0) + pObj * objetos,
      };
    }));
  }

  /** Umbral numérico de un nivel: resuelve «todas» igual que _umbral_nivel en la base. */
  async umbral(logro: Logro, nivel: NivelLogro): Promise<number> {
    if (nivel.n !== 'todas') return nivel.n;
    if (logro.regla.tipo === 'compuesto') return logro.regla.logros?.length ?? 0;
    this.tiposEventoCache ??= Promise.resolve(this.supabase.from('tipos_evento').select('tipo, objeto_tipo'))
      .then(({ data }) => new Map((data ?? []).map(t => [t.tipo as string, t.objeto_tipo as TipoReferencia | null])));
    const tipo = (await this.tiposEventoCache).get(logro.regla.evento ?? '') ?? undefined;
    return tipo ? (await this.referencias(tipo).catch(() => [])).length : 0;
  }

  /** Autorizaciones vigentes del usuario (la última fila de cada finalidad manda). */
  async autorizaciones(): Promise<Record<FinalidadConsentimiento, boolean>> {
    const r: Record<FinalidadConsentimiento, boolean> = { perfil: false, datos_sensibles: false, aportes: false };
    const uid = this.session.user()?.id;
    if (!uid) return r;
    const { data } = await this.supabase.from('consentimientos')
      .select('finalidad, aceptado').eq('user_id', uid)
      .order('creado', { ascending: false }).order('id', { ascending: false });
    const vistos = new Set<string>();
    for (const c of (data ?? []) as { finalidad: FinalidadConsentimiento; aceptado: boolean }[]) {
      if (vistos.has(c.finalidad)) continue;
      vistos.add(c.finalidad);
      r[c.finalidad] = c.aceptado;
    }
    return r;
  }

  /** Da o retira una autorización. Retirarla borra en la base los datos de esa finalidad (014). */
  async autorizar(finalidad: FinalidadConsentimiento, aceptado: boolean): Promise<boolean> {
    const uid = this.session.user()?.id;
    if (!uid) return false;
    const { error } = await this.supabase.from('consentimientos').insert({
      user_id: uid, finalidad, version: VERSION_AUTORIZACION, aceptado,
    });
    if (error) console.error('[juego] autorizar', error.message);
    return !error;
  }

  /** Objetos válidos del plan y del territorio (016), por tipo. */
  referencias(tipo: TipoReferencia, dane = DANE_PILOTO): Promise<Referencia[]> {
    const clave = `${tipo}:${dane}`;
    let p = this.referenciasCache.get(clave);
    if (!p) {
      p = Promise.resolve(
        this.supabase.from('referencias').select('*').eq('tipo', tipo).eq('dane', dane).order('codigo'),
      ).then(({ data, error }) => {
        if (error) throw error;
        return (data ?? []) as Referencia[];
      });
      p.catch(() => this.referenciasCache.delete(clave));
      this.referenciasCache.set(clave, p);
    }
    return p;
  }
}
