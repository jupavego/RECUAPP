import { Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs/operators';
import { SupabaseService } from './supabase.service';
import { ConsentimientoService } from './consentimiento.service';
import { ContadorVisitasService } from './contador-visitas.service';

// Estadísticas de uso agregadas y anónimas (supabase/migrations/029_eventos_uso.sql; política de privacidad, 4.1).
// Reglas:
//  · No se envía nada hasta que la persona acepta el aviso de privacidad.
//  · Solo viaja el id anónimo del navegador (el del contador de visitantes): sin cuenta, sin IP, sin nombre.
//  · No miden los navegadores excluidos (donde entró un admin o abiertos con ?no-contar), los robots ni localhost.
//  · Las rutas de sesión y administración (/auth, /admin) no se registran, y de la dirección se quita lo que
//    sigue a «?» y «#».
export type TipoEvento = 'pagina' | 'tiempo' | 'mapa3d_aislar' | 'mapa3d_icono' | 'mapa3d_capa' | 'mapa3d_zona';

const UA_ROBOT = /bot|crawl|spider|slurp|scan|preview|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|skype|embedly|quora|pinterest|vkshare|w3c_validator|python|curl|wget|java\/|go-http|node-fetch|axios|phantom|selenium|puppeteer|playwright|gtmetrix|pingdom|uptime|monitor/i;

@Injectable({ providedIn: 'root' })
export class AnaliticaService {
  private readonly supabase = inject(SupabaseService);
  private readonly router = inject(Router);
  private readonly consentimiento = inject(ConsentimientoService);
  private readonly visitas = inject(ContadorVisitasService);
  private iniciado = false;
  private activo = false;
  private ultimaRuta = '';
  /** quién trajo a esta visita; vive en memoria (no se guarda nada en el navegador antes de aceptar) */
  private origen = 'directo';

  /** Se llama una vez al arrancar la app; queda esperando a que se acepte el aviso. */
  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;
    if (!puedeMedir()) return;
    this.fijarOrigen();
    this.consentimiento.alAceptar(async () => {
      this.activo = true;
      marcarPrimeraVisita();
      this.iniciarReloj();
      await this.leerZona();            // la primera página vista ya sale con su zona
      this.pagina(this.router.url);
      this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
        .subscribe(e => this.pagina(e.urlAfterRedirects));
    });
  }

  /** Registra una acción (etapa 2: mapa 3D). No hace nada si no hay consentimiento o el navegador no mide. */
  evento(tipo: TipoEvento, detalle: Record<string, string | number | boolean> = {}): void {
    this.enviar(tipo, rutaLimpia(this.router.url), detalle);
  }

  private enviar(tipo: TipoEvento, ruta: string, detalle: Record<string, string | number | boolean> = {}): void {
    if (!this.activo || this.visitas.excluido || !ruta) return;
    const id = this.visitas.idVisitante;
    if (!id) return;                    // el contador crea el id con el primer gesto de persona; sin él, no se mide
    this.supabase.rpc('registrar_evento', {
      p_visitante: id, p_tipo: tipo, p_ruta: ruta, p_detalle: detalle,
      p_cliente: cliente(), p_origen: this.origen, p_zona: this.zona,
    }).then(({ error }) => { if (error) console.warn('No se pudo registrar el uso:', error.message); });
  }

  /** Zona aproximada que entrega el Worker de Cloudflare (sin IP); queda en memoria, no en el navegador. */
  private zona: { pais?: string; region?: string; ciudad?: string } = {};
  private async leerZona(): Promise<void> {
    try {
      const r = await fetch('/_zona', { cache: 'no-store' });
      if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return;   // fuera de recuaapp.com no hay Worker
      const z = await r.json();
      this.zona = { pais: z?.pais ?? undefined, region: z?.region ?? undefined, ciudad: z?.ciudad ?? undefined };
    } catch { /* sin zona */ }
  }

  /** Tiempo con la pestaña a la vista en la página actual; se envía al cambiar de página y al ocultarse. */
  private visibleDesde: number | null = null;
  private acumuladoMs = 0;
  private iniciarReloj(): void {
    this.visibleDesde = document.visibilityState === 'visible' ? Date.now() : null;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') this.cerrarTiempo(this.ultimaRuta);
      else this.visibleDesde = Date.now();
    });
  }
  private cerrarTiempo(ruta: string): void {
    if (this.visibleDesde !== null) this.acumuladoMs += Date.now() - this.visibleDesde;
    const segundos = Math.round(this.acumuladoMs / 1000);
    this.acumuladoMs = 0;
    this.visibleDesde = document.visibilityState === 'visible' ? Date.now() : null;
    if (ruta && segundos >= 1) this.enviar('tiempo', ruta, { segundos });
  }

  /** Lectura para el tablero de administración (la base solo la entrega a un admin). */
  async resumen(dias = 30): Promise<ResumenUso | null> {
    const { data, error } = await this.supabase.rpc('resumen_uso', { p_dias: dias });
    if (error) { console.error('Error al leer el uso:', error.message); return null; }
    return data as ResumenUso;
  }

  private pagina(url: string): void {
    const ruta = rutaLimpia(url);
    if (!ruta || ruta === this.ultimaRuta) return;
    this.cerrarTiempo(this.ultimaRuta);
    this.ultimaRuta = ruta;
    this.evento('pagina');
  }

  /** Quién nos trajo: la campaña (?utm_source) o el sitio de origen; se lee en la primera carga. */
  private fijarOrigen(): void {
    try {
      const utm = new URLSearchParams(location.search).get('utm_source');
      if (utm) { this.origen = utm.slice(0, 60).toLowerCase(); return; }
      if (!document.referrer) return;
      const host = new URL(document.referrer).hostname.replace(/^www\./, '');
      if (host && host !== location.hostname.replace(/^www\./, '')) this.origen = host;
    } catch { /* queda como directo */ }
  }
}

function puedeMedir(): boolean {
  const h = location.hostname;
  if (h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost')) return false;
  try { if (navigator.webdriver || UA_ROBOT.test(navigator.userAgent || '')) return false; } catch { /* idem */ }
  return true;
}

function rutaLimpia(url: string): string {
  const ruta = url.split(/[?#]/)[0] || '/';
  return /^\/(auth|admin)(\/|$)/.test(ruta) ? '' : ruta;
}

function dispositivo(): 'movil' | 'tableta' | 'escritorio' {
  const ancho = Math.min(screen.width, screen.height) || innerWidth;
  const tactil = matchMedia('(pointer: coarse)').matches;
  if (!tactil) return 'escritorio';
  return ancho >= 600 ? 'tableta' : 'movil';
}

/** Datos técnicos del navegador, en grupos gruesos: nada que identifique a una persona. */
function cliente(): Record<string, string | boolean | undefined> {
  const ua = navigator.userAgent || '';
  const navegador = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /SamsungBrowser/.test(ua) ? 'Samsung Internet'
    : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Otro';
  const sistema = /Android/.test(ua) ? 'Android' : /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows'
    : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : 'Otro';
  const w = innerWidth;
  const pantalla = w < 480 ? '<480' : w < 768 ? '480-767' : w < 1200 ? '768-1199' : w < 1920 ? '1200-1919' : '1920+';
  const nav = navigator as Navigator & { connection?: { effectiveType?: string; saveData?: boolean }; deviceMemory?: number; standalone?: boolean };
  const mem = nav.deviceMemory;
  const nuc = nav.hardwareConcurrency;
  return {
    dispositivo: dispositivo(), navegador, sistema, pantalla,
    idioma: (navigator.language || 'es').slice(0, 2).toLowerCase(),
    recurrente: esRecurrente(),
    // grupos gruesos, nunca el valor exacto
    conexion: nav.connection?.effectiveType,
    ahorro: nav.connection?.saveData === true,
    memoria: mem === undefined ? undefined : mem <= 2 ? '≤2 GB' : mem <= 4 ? '4 GB' : '8+ GB',
    nucleos: !nuc ? undefined : nuc <= 2 ? '1-2' : nuc <= 4 ? '3-4' : nuc <= 8 ? '5-8' : '9+',
    tema: matchMedia('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro',
    instalada: matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
  };
}

const CLAVE_PRIMERA = 'recuapp_primera_medicion';
function hoyBogota(): string { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }); }
function marcarPrimeraVisita(): void {
  try { if (!localStorage.getItem(CLAVE_PRIMERA)) localStorage.setItem(CLAVE_PRIMERA, hoyBogota()); } catch { /* idem */ }
}
/** true si este navegador ya había sido medido en un día anterior a hoy */
function esRecurrente(): boolean {
  try { const p = localStorage.getItem(CLAVE_PRIMERA); return !!p && p < hoyBogota(); } catch { return false; }
}

export interface Conteo { nombre: string; visitantes?: number; vistas?: number; veces?: number }
export interface ResumenUso {
  dias: number; paginasVistas: number; visitantes: number; recurrentes: number; accionesMapa: number;
  // 031: se muestran solo si la migración está aplicada
  visitantesMapa?: number; instalada?: number; ahorroDatos?: number;
  segundosPorPagina?: number | null; paginasPorVisita?: number | null; rebotePct?: number | null;
  porEntrada?: Conteo[]; tiempoPorPagina?: { nombre: string; segundos: number }[];
  porPais?: Conteo[]; porRegion?: Conteo[]; porCiudad?: Conteo[]; porConexion?: Conteo[]; porMemoria?: Conteo[];
  porNucleos?: Conteo[]; porTema?: Conteo[]; porFidelidad?: Conteo[]; porDiaSemana?: Conteo[];
  porPagina: Conteo[]; porDispositivo: Conteo[]; porNavegador: Conteo[]; porSistema: Conteo[]; porIdioma: Conteo[];
  porPantalla: Conteo[]; porOrigen: Conteo[]; porHora: { hora: number; vistas: number }[]; porDia: { dia: string; vistas: number }[];
  mapaAcciones: Conteo[]; mapaZonas: Conteo[]; mapaIconos: Conteo[]; mapaCapas: Conteo[];
}
