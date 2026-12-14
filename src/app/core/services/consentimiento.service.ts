import { Injectable, signal } from '@angular/core';

const CLAVE = 'privacy_consent_v1';

/**
 * Estado del aviso de privacidad de la primera visita. Lo muestra el ConsentBannerComponent; otros avisos que
 * salen solos (el tutorial del mapa 3D) esperan a que se acepte para no aparecer uno encima del otro.
 */
@Injectable({ providedIn: 'root' })
export class ConsentimientoService {
  /** true mientras el aviso está a la vista (aún no se ha aceptado en este navegador) */
  readonly pendiente = signal(!this.leer());
  private esperas: (() => void)[] = [];

  aceptar(): void {
    try { localStorage.setItem(CLAVE, 'accepted'); } catch { /* sin almacenamiento: vale para esta visita */ }
    this.pendiente.set(false);
    const esperas = this.esperas;
    this.esperas = [];
    for (const f of esperas) f();
  }

  /** Corre `f` cuando el aviso ya no esté a la vista (enseguida si ya se aceptó). Devuelve con qué cancelar la espera. */
  alAceptar(f: () => void): () => void {
    if (!this.pendiente()) { f(); return () => {}; }
    this.esperas.push(f);
    return () => { this.esperas = this.esperas.filter(g => g !== f); };
  }

  private leer(): boolean {
    try { return !!localStorage.getItem(CLAVE); } catch { return false; }
  }
}
