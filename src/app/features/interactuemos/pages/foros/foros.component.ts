import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ForoResumen, ForosService, Hilo, haceCuanto } from '../../services/foros.service';

/**
 * «Interactuemos › Foros»: los foros abiertos de RECUAPP, cada uno con su conversación de
 * arranque, y las conversaciones con actividad más reciente.
 */
@Component({
  selector: 'app-foros',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix">
  <div class="ix__marco">
    <nav class="migas" aria-label="Ruta">
      <a routerLink="/interactuemos">Interactuemos</a><span aria-hidden="true">›</span><span>Foros</span>
    </nav>
    <header class="cab">
      <span class="hoja" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>
      </span>
      <div>
        <h1>Foros</h1>
        <p>Para opinar, proponer y conversar sobre Girardota. Leer es libre; para escribir solo necesitas una cuenta.</p>
      </div>
    </header>

    @if (error()) {
      <p class="aviso-err" role="alert">No pudimos cargar los foros. Revisa tu conexión y recarga la página.</p>
    } @else if (cargando()) {
      <p class="cargando" aria-live="polite">Cargando los foros…</p>
    } @else {
      <section aria-label="Foros">
        <div class="foros">
          @for (f of foros(); track f.id) {
            <a class="foro" [routerLink]="['/interactuemos', f.id]" [style.--c]="f.color">
              <h2>{{ f.nombre }}</h2>
              <p>{{ f.descripcion }}</p>
              @if (tema(f.id); as t) { <p class="foro__tema">«{{ t }}»</p> }
              <div class="foro__cifras">
                <span>{{ f.conversaciones }} {{ f.conversaciones === 1 ? 'conversación' : 'conversaciones' }}</span>
                <span>{{ f.respuestas }} {{ f.respuestas === 1 ? 'respuesta' : 'respuestas' }}</span>
              </div>
              <span class="foro__ir">Entrar y opinar →</span>
            </a>
          }
        </div>
      </section>

      @if (recientes().length) {
        <section aria-labelledby="recientes-t">
          <h2 class="seccion-t" id="recientes-t">Lo más reciente</h2>
          <ul class="hilos">
            @for (h of recientes(); track h.id) {
              <li>
                <a class="hilo-fila" [routerLink]="['/interactuemos', h.foro, h.id]" [style.--c]="color(h.foro)">
                  <span class="hoja hoja--suave hoja--peq" aria-hidden="true">
                    <svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/></svg>
                  </span>
                  <div class="hilo-fila__cuerpo">
                    <p class="hilo-fila__t">{{ h.titulo }}</p>
                    <div class="hilo-fila__meta">
                      <span class="chip">{{ nombreForo(h.foro) }}</span>
                      <span>{{ h.respuestas }} {{ h.respuestas === 1 ? 'respuesta' : 'respuestas' }}</span>
                      <span>{{ hace(h.ultima_actividad) }}</span>
                    </div>
                  </div>
                </a>
              </li>
            }
          </ul>
        </section>
      }
    }
  </div>
</main>
`,
})
export class ForosComponent {
  private srv = inject(ForosService);

  readonly foros = signal<ForoResumen[]>([]);
  readonly recientes = signal<Hilo[]>([]);
  readonly temas = signal<Record<string, string>>({});
  readonly cargando = signal(true);
  readonly error = signal(false);

  readonly hace = haceCuanto;

  constructor() { this.cargar(); }

  private async cargar(): Promise<void> {
    try {
      const [foros, recientes, temas] = await Promise.all([this.srv.foros(), this.srv.recientes(6), this.srv.temas()]);
      this.foros.set(foros);
      this.recientes.set(recientes);
      this.temas.set(temas);
    } catch {
      this.error.set(true);
    } finally {
      this.cargando.set(false);
    }
  }

  tema(id: string): string { return this.temas()[id] ?? ''; }
  color(id: string): string { return this.foros().find(f => f.id === id)?.color ?? '#CF4F7A'; }
  nombreForo(id: string): string { return this.foros().find(f => f.id === id)?.nombre ?? ''; }
}
