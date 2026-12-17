import { Injectable, effect, inject, signal } from '@angular/core';
import { SessionService } from './session.service';
import { SupabaseService } from './supabase.service';

const CLAVE = 'privacy_consent_v1';

/**
 * Estado del aviso de privacidad de la primera visita. Lo muestra el ConsentBannerComponent; otros avisos que
 * salen solos (el tutorial del mapa 3D) esperan a que se acepte para no aparecer uno encima del otro.
 *
 * La aceptación vive en el navegador. Si la persona tiene cuenta, además queda la fecha en su perfil
 * (030_privacidad_aceptada.sql): al entrar desde otro navegador el aviso no vuelve a salir, y si ya había
 * aceptado aquí antes de iniciar sesión, se anota en su perfil. No se guarda IP ni nada más.
 */
@Injectable({ providedIn: 'root' })
export class ConsentimientoService {
  private readonly session = inject(SessionService);
  private readonly supabase = inject(SupabaseService);

  /** true mientras el aviso está a la vista (aún no se ha aceptado en este navegador) */
  readonly pendiente = signal(!this.leer());
  private esperas: (() => void)[] = [];
  private anotado = false;

  constructor() {
    effect(() => {
      const perfil = this.session.profile();
      if (!perfil) return;
      if (perfil.privacidad_aceptada_en) {
        // ya aceptó con su cuenta, aquí o en otro dispositivo: no se le pregunta de nuevo
        if (this.pendiente()) this.aceptarEnNavegador();
      } else if (!this.pendiente()) {
        this.anotarEnPerfil();             // aceptó en este navegador antes de iniciar sesión
      }
    });
  }

  aceptar(): void {
    this.aceptarEnNavegador();
    this.anotarEnPerfil();
  }

  /** Corre `f` cuando el aviso ya no esté a la vista (enseguida si ya se aceptó). Devuelve con qué cancelar la espera. */
  alAceptar(f: () => void): () => void {
    if (!this.pendiente()) { f(); return () => {}; }
    this.esperas.push(f);
    return () => { this.esperas = this.esperas.filter(g => g !== f); };
  }

  private aceptarEnNavegador(): void {
    try { localStorage.setItem(CLAVE, 'accepted'); } catch { /* sin almacenamiento: vale para esta visita */ }
    this.pendiente.set(false);
    const esperas = this.esperas;
    this.esperas = [];
    for (const f of esperas) f();
  }

  /** Guarda la fecha en el perfil de quien tiene sesión (una vez por carga; la base conserva la primera). */
  private anotarEnPerfil(): void {
    if (this.anotado || !this.session.profile()) return;
    this.anotado = true;
    this.supabase.rpc('aceptar_privacidad').then(({ error }) => {
      if (error) { this.anotado = false; console.warn('No se pudo guardar la aceptación en el perfil:', error.message); }
    });
  }

  private leer(): boolean {
    try { return !!localStorage.getItem(CLAVE); } catch { return false; }
  }
}
