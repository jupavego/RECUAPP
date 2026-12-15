import { Injectable, Injector, effect, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { SessionService } from './session.service';

// Contador de visitantes (supabase/migrations/007_visitas.sql y 009_numero_visitante.sql).
// Cada navegador lleva un id aleatorio, sin datos personales, suma una visita por día de Colombia y
// recibe un número fijo de visitante en orden de llegada (lo muestra la cápsula de bienvenida del inicio).
// No cuentan: los navegadores donde entró un admin (quedan marcados para siempre), los abiertos una
// vez con ?no-contar en la dirección, localhost (las pruebas de desarrollo), los robots y navegadores
// automatizados, y los navegadores nuevos que no hacen ningún gesto de persona (mover el ratón, tocar,
// desplazarse o teclear): así no suman los rastreadores ni los antivirus que abren los enlaces del correo.
const CLAVE_ID      = 'recuapp_visitante';
const CLAVE_EXCLUIR = 'recuapp_no_contar';
const CLAVE_NUMERO  = 'recuapp_numero';

export interface ResumenVisitas {
  hoy: number;
  semana: number;
  mes: number;
  total: number;
  porDia: { dia: string; visitantes: number }[];
}

@Injectable({ providedIn: 'root' })
export class ContadorVisitasService {
  private supabase = inject(SupabaseService);
  private session  = inject(SessionService);
  private injector = inject(Injector);
  private iniciado = false;
  private pedido = false;

  /** Número de visitante de este navegador; quien no cuenta ve el último entregado. Arranca con el último
   *  que recibió este navegador (así la bienvenida no espera a la base); null si nunca ha recibido uno. */
  readonly numero = signal<number | null>(numeroGuardado());

  private fijar(n: number): void {
    if (!Number.isFinite(n) || n <= 0) return;
    this.numero.set(n);
    guardar(CLAVE_NUMERO, String(n));
  }

  iniciar(): void {
    if (this.iniciado) return;
    this.iniciado = true;

    if (new URLSearchParams(location.search).has('no-contar')) this.excluirEsteNavegador();

    // Espera a saber si hay sesión: un admin marca el navegador; los demás cuentan.
    effect(() => {
      if (!this.session.initialized()) return;
      if (this.session.isAdmin()) this.excluirEsteNavegador();
      this.registrar();
    }, { injector: this.injector });
  }

  /** id anónimo de este navegador (null si aún no tiene); lo usan los mensajes para frenar envíos en ráfaga */
  get idVisitante(): string | null {
    return leer(CLAVE_ID);
  }

  get excluido(): boolean {
    return leer(CLAVE_EXCLUIR) === '1';
  }

  // Marca este navegador como tuyo y borra lo que ya hubiera sumado (si quien llama es admin).
  excluirEsteNavegador(): void {
    const yaExcluido = this.excluido;
    guardar(CLAVE_EXCLUIR, '1');
    const id = leer(CLAVE_ID);
    if (id && !yaExcluido && this.session.isAdmin()) {
      this.supabase.rpc('olvidar_visitante', { p_visitante: id }).then(({ error }) => {
        if (error) console.warn('No se pudo quitar este navegador del contador:', error.message);
      });
    }
  }

  volverAContar(): void {
    borrar(CLAVE_EXCLUIR);
  }

  async resumen(): Promise<ResumenVisitas | null> {
    const { data, error } = await this.supabase.rpc('resumen_visitas');
    if (error) { console.error('Error al leer las visitas:', error.message); return null; }
    return data as ResumenVisitas;
  }

  // Una llamada por carga: la base ya ignora la segunda visita del mismo día y devuelve el número.
  private registrar(): void {
    if (this.pedido) return;
    this.pedido = true;

    if (this.excluido || esLocal()) {
      this.supabase.rpc('contar_visitantes').then(({ data, error }) => {
        if (!error && data != null) this.fijar(Number(data));
      });
      return;
    }

    // Robots declarados o navegadores automatizados: ven el número, no suman.
    if (esRobot()) {
      this.supabase.rpc('contar_visitantes').then(({ data, error }) => {
        if (!error && data != null) this.fijar(Number(data));
      });
      return;
    }

    // Quien ya tiene id pasó antes la prueba de persona: suma su visita del día enseguida.
    if (leer(CLAVE_ID)) { this.enviarVisita(); return; }

    // Navegador nuevo: los rastreadores y los antivirus de correo cargan la página sin tocarla.
    // Mientras no haya un gesto de persona se muestra el número que le tocaría; al primer gesto se registra.
    this.supabase.rpc('contar_visitantes').then(({ data, error }) => {
      if (!error && data != null && leer(CLAVE_ID) == null) this.fijar(Number(data) + 1);
    });
    // sin 'scroll': también lo dispara el desplazamiento que hace la propia página al cargar
    const gestos = ['pointerdown', 'pointermove', 'touchstart', 'wheel', 'keydown'] as const;
    const alPrimerGesto = (e: Event) => {
      if (!e.isTrusted) return;
      gestos.forEach(g => removeEventListener(g, alPrimerGesto, true));
      this.enviarVisita();
    };
    gestos.forEach(g => addEventListener(g, alPrimerGesto, { capture: true, passive: true }));
  }

  private enviarVisita(): void {
    let id = leer(CLAVE_ID);
    if (!id) { id = crypto.randomUUID(); guardar(CLAVE_ID, id); }

    this.supabase.rpc('registrar_visita', { p_visitante: id }).then(({ data, error }) => {
      if (!error && data != null) this.fijar(Number(data));
    });
  }
}

const UA_ROBOT = /bot|crawl|spider|slurp|scan|preview|headless|lighthouse|pagespeed|facebookexternalhit|whatsapp|telegram|skype|embedly|quora|pinterest|vkshare|w3c_validator|python|curl|wget|java\/|go-http|node-fetch|axios|phantom|selenium|puppeteer|playwright|chrome-lighthouse|gtmetrix|pingdom|uptime|monitor/i;

function esRobot(): boolean {
  try {
    if (navigator.webdriver) return true;
    return UA_ROBOT.test(navigator.userAgent || '');
  } catch { return false; }
}

function esLocal(): boolean {
  const h = location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost');
}

function leer(clave: string): string | null {
  try { return localStorage.getItem(clave); } catch { return null; }
}
function guardar(clave: string, valor: string): void {
  try { localStorage.setItem(clave, valor); } catch { /* navegación privada sin almacenamiento */ }
}
function borrar(clave: string): void {
  try { localStorage.removeItem(clave); } catch { /* idem */ }
}
function numeroGuardado(): number | null {
  const n = Number(leer(CLAVE_NUMERO));
  return Number.isFinite(n) && n > 0 ? n : null;
}
