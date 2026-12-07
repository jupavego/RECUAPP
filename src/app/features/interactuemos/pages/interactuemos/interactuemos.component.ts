import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ForoResumen, ForosService, Hilo, haceCuanto } from '../../services/foros.service';
import { Actividad, ActividadesService } from '../../services/actividades.service';
import { ActividadBoletaComponent } from '../../components/actividad-boleta.component';
import { EncuentrosService } from '../../services/encuentros.service';

/**
 * Portada de «Interactuemos»: la casa de los módulos para participar. Cada módulo es una puerta con su
 * color y una muestra en vivo de lo que tiene adentro (Foros: lo último que se conversó; Actividades:
 * lo próximo que convocan las secretarías). Los módulos nuevos se suman aquí y al menú desplegable.
 */
@Component({
  selector: 'app-interactuemos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, ActividadBoletaComponent],
  styleUrls: ['../../interactuemos.styles.scss'],
  template: `
<main class="ix">
  <div class="ix__marco ix__marco--ancho">
    <header class="cab">
      <span class="hoja" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>
      </span>
      <div>
        <h1>Interactuemos</h1>
        <p>Aquí Girardota conversa y se encuentra: opina en los foros, entérate de lo que convocan las secretarías y organiza encuentros con tus vecinos en los espacios públicos. Leer es libre; para participar solo necesitas una cuenta.</p>
      </div>
    </header>

    <!-- las puertas de cada módulo -->
    <div class="puertas">
      <a class="puerta" routerLink="/interactuemos/foros" style="--c:#CF4F7A">
        <span class="puerta__cab">
          <span class="hoja" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 11h.01M12 11h.01M15.5 11h.01"/></svg>
          </span>
          <span>
            <span class="puerta__t">Foros</span>
            <span class="puerta__d">Opina, propone y conversa con tus vecinos y con la alcaldía.</span>
          </span>
        </span>
        <span class="puerta__cifras">
          <span><b>{{ foros().length }}</b> foros</span>
          <span><b>{{ conversaciones() }}</b> conversaciones</span>
          <span><b>{{ respuestas() }}</b> respuestas</span>
        </span>
        <span class="puerta__ir">Entrar a los foros →</span>
      </a>

      <a class="puerta" routerLink="/interactuemos/actividades" style="--c:#D35400">
        <span class="puerta__cab">
          <span class="hoja" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M9.5 15l1.8 1.8 3.7-3.6"/></svg>
          </span>
          <span>
            <span class="puerta__t">Actividades</span>
            <span class="puerta__d">Talleres, jornadas y encuentros que abren las secretarías. Marca «Me interesa» y no te los pierdas.</span>
          </span>
        </span>
        <span class="puerta__cifras">
          <span><b>{{ proximas().length }}</b> {{ proximas().length === 1 ? 'próxima' : 'próximas' }}</span>
          <span><b>{{ secretarias() }}</b> {{ secretarias() === 1 ? 'secretaría convoca' : 'secretarías convocan' }}</span>
        </span>
        <span class="puerta__ir">Ver la cartelera →</span>
      </a>

      <a class="puerta" routerLink="/interactuemos/espacios" style="--c:#7B5EA7">
        <span class="puerta__cab">
          <span class="hoja" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M12 22v-7M7 15h10l-5-12zM3 22h18"/></svg>
          </span>
          <span>
            <span class="puerta__t">Interacción territorial</span>
            <span class="puerta__d">Encuentros que organizan los vecinos en canchas, parques y casas de cultura. Marca «Voy» u organiza el tuyo.</span>
          </span>
        </span>
        <span class="puerta__cifras">
          <span><b>{{ encuentros() }}</b> {{ encuentros() === 1 ? 'encuentro próximo' : 'encuentros próximos' }}</span>
        </span>
        <span class="puerta__ir">Ver la agenda →</span>
      </a>

      <a class="puerta puerta--dev" routerLink="/interactuemos/mercado" style="--c:#B7791F">
        <span class="puerta__cab">
          <span class="hoja" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="M3 9l1.5-5h15L21 9a3 3 0 01-6 0 3 3 0 01-6 0 3 3 0 01-6 0z"/><path d="M5 12v8h14v-8M10 20v-4h4v4"/></svg>
          </span>
          <span>
            <span class="puerta__t">Mercado Local <span class="puerta__dev">En desarrollo</span></span>
            <span class="puerta__d">Un lugar para que productores y emprendedores de Girardota muestren lo que hacen y los vecinos les compren cerca.</span>
          </span>
        </span>
        <span class="puerta__ir">Conocer lo que viene →</span>
      </a>
    </div>

    @if (cargando()) {
      <p class="cargando" aria-live="polite">Cargando lo más reciente…</p>
    } @else {
      <div class="vivo">
        <section aria-labelledby="prox-t">
          <h2 class="seccion-t" id="prox-t">Lo próximo <a routerLink="/interactuemos/actividades">Ver todas</a></h2>
          @if (proximas().length) {
            <ul class="lista">
              @for (a of proximas().slice(0, 3); track a.id) { <li><app-actividad-boleta [actividad]="a" [compacta]="true" /></li> }
            </ul>
          } @else {
            <p class="vacio">Aún no hay actividades programadas. Cuando una secretaría publique una, te llegará un aviso.</p>
          }
        </section>

        <section aria-labelledby="rec-t">
          <h2 class="seccion-t" id="rec-t">Se está conversando <a routerLink="/interactuemos/foros">Ver foros</a></h2>
          @if (recientes().length) {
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
          } @else {
            <p class="vacio">Todavía no hay conversaciones. <a routerLink="/interactuemos/foros">Abre la primera</a></p>
          }
        </section>
      </div>
    }
  </div>
</main>
`,
  styles: [`
    .ix__marco--ancho { max-width: 1120px; }
    .puertas { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1.1rem; margin-bottom: 2.5rem; }
    .puerta { position: relative; overflow: hidden; display: grid; gap: 1.1rem; padding: 1.4rem 1.5rem; border-radius: 20px;
      text-decoration: none; color: inherit; background: var(--sup); border: 1px solid var(--borde);
      transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease; }
    /* una hoja grande del color del módulo asoma por la esquina */
    .puerta::after { content: ''; position: absolute; right: -60px; bottom: -60px; width: 180px; height: 180px; border-radius: 8px 50% 50% 50%;
      background: color-mix(in srgb, var(--c) 12%, transparent); transition: transform .3s ease; }
    .puerta:hover, .puerta:focus-visible { transform: translateY(-3px); border-color: var(--c); box-shadow: 0 12px 30px color-mix(in srgb, var(--c) 18%, transparent); }
    .puerta:hover::after { transform: scale(1.15) rotate(8deg); }
    .puerta__cab { display: flex; gap: 1rem; align-items: flex-start; }
    .puerta__t { display: block; font-family: var(--font-heading); font-size: 1.45rem; font-weight: 800; margin-bottom: .25rem; }
    .puerta__d { display: block; color: var(--txt2); line-height: 1.5; }
    .puerta__cifras { display: flex; flex-wrap: wrap; gap: .5rem 1.2rem; font-size: .86rem; color: var(--txt3); position: relative; z-index: 1; }
    .puerta__cifras b { font-size: 1.15rem; color: var(--c); margin-right: .15rem; }
    .puerta__dev { display: inline-block; vertical-align: middle; margin-left: .4rem; padding: 2px 9px; border-radius: 999px; font-family: var(--font-body, inherit);
      font-size: .66rem; font-weight: 800; color: #7A4B00; border: 1px solid #E0A800; background: repeating-linear-gradient(135deg, #FFD65C 0 6px, #FFE9A3 6px 12px); }
    .puerta--dev { border-style: dashed; }
    .puerta__ir { color: var(--c); font-weight: 800; position: relative; z-index: 1; }

    .vivo { display: grid; grid-template-columns: 1fr 1fr; gap: 2rem; }
    @media (max-width: 859.98px) { .vivo { grid-template-columns: 1fr; } }
    .seccion-t a { font-family: var(--font-body, inherit); font-size: .88rem; font-weight: 700; color: var(--c); text-decoration: none; }
    .seccion-t a:hover { text-decoration: underline; }
    .lista { list-style: none; margin: 0; padding: 0; display: grid; gap: .8rem; }
    @media (prefers-reduced-motion: reduce) { .puerta, .puerta::after { transition: none; } .puerta:hover { transform: none; } }
  `],
})
export class InteractuemosComponent {
  private foroSrv = inject(ForosService);
  private actSrv = inject(ActividadesService);
  private encSrv = inject(EncuentrosService);

  readonly foros = signal<ForoResumen[]>([]);
  readonly recientes = signal<Hilo[]>([]);
  readonly proximas = signal<Actividad[]>([]);
  readonly encuentros = signal(0);
  readonly cargando = signal(true);

  readonly conversaciones = computed(() => this.foros().reduce((s, f) => s + f.conversaciones, 0));
  readonly respuestas = computed(() => this.foros().reduce((s, f) => s + f.respuestas, 0));
  readonly secretarias = computed(() => new Set(this.proximas().filter(a => a.dependencia !== 'ciudadania').map(a => a.dependencia)).size);

  readonly hace = haceCuanto;

  constructor() { this.cargar(); }

  private async cargar(): Promise<void> {
    // cada módulo carga por su lado: si uno falla, el otro se muestra igual
    await Promise.all([
      this.foroSrv.foros().then(f => this.foros.set(f)).catch(() => {}),
      this.foroSrv.recientes(5).then(r => this.recientes.set(r)).catch(() => {}),
      this.encSrv.agenda().then(e => this.encuentros.set(e.filter(x => x.estado === 'publicada').length)).catch(() => {}),
      this.actSrv.proximas({ limite: 30 }).then(a => this.proximas.set(a.filter(x => x.estado === 'publicada'))).catch(() => {}),
    ]);
    this.cargando.set(false);
  }

  color(id: string): string { return this.foros().find(f => f.id === id)?.color ?? '#CF4F7A'; }
  nombreForo(id: string): string { return this.foros().find(f => f.id === id)?.nombre ?? ''; }
}
