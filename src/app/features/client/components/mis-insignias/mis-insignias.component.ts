import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { EstadoLogro, JuegoService } from '../../../../core/services/juego.service';
import { InsigniaComponent } from '../../../../shared/components/insignia/insignia.component';

const CATEGORIAS: { c: string; t: string }[] = [
  { c: 'perfil',        t: 'Tu perfil' },
  { c: 'constancia',    t: 'Constancia' },
  { c: 'exploracion',   t: 'Explora tu municipio' },
  { c: 'participacion', t: 'Participa' },
];

/** Pestaña «Insignias»: todos los logros, ganados y por ganar, agrupados por categoría. */
@Component({
  selector: 'app-mis-insignias',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [InsigniaComponent],
  template: `
    @if (cargando()) {
      <p class="j-vacio">Cargando insignias…</p>
    } @else if (error()) {
      <p class="j-vacio">No se pudieron cargar las insignias. Recarga la página para intentar de nuevo.</p>
    } @else {
      <p class="mi__resumen"><b>{{ ganadas() }}</b> de {{ estados().length }} insignias ganadas</p>
      @for (g of grupos(); track g.c) {
        <section class="mi__grupo">
          <h3 class="j-titulo">{{ g.t }}</h3>
          <ul class="mi__rejilla">
            @for (e of g.items; track e.logro.codigo) {
              <li class="mi__item" [class.is-ganada]="e.ganado">
                <app-insignia [icono]="e.logro.icono" [categoria]="e.logro.categoria" [ganada]="e.ganado" [tamano]="56" />
                <b>{{ e.logro.nombre }}</b>
                <span class="mi__desc">{{ e.logro.descripcion }}</span>
                @if (e.total > 1) {
                  <span class="mi__niveles" [attr.aria-label]="e.nivel + ' de ' + e.total + ' niveles'">
                    @for (n of e.logro.niveles; track $index) {
                      <i [class.on]="$index < e.nivel" [title]="(n.nombre ?? 'Nivel ' + ($index + 1)) + ' · +' + n.puntos"></i>
                    }
                  </span>
                }
                @if (!e.completo && e.meta > 1) {
                  <div class="j-barra"><i [style.width.%]="e.pct"></i></div>
                  <small>{{ e.progreso > e.meta ? e.meta : e.progreso }} de {{ e.meta }}@if (e.siguiente?.nombre) { · {{ e.siguiente!.nombre }} }</small>
                }
                @if (e.completo) {
                  <span class="j-pts j-pts--ganado">✓ {{ e.puntosGanados }} pts</span>
                } @else {
                  <span class="j-pts">+{{ e.siguiente?.puntos }}</span>
                }
              </li>
            }
          </ul>
        </section>
      }
    }
  `,
  styleUrl: './mis-insignias.component.scss',
})
export class MisInsigniasComponent implements OnInit {
  private readonly juego = inject(JuegoService);

  readonly estados  = signal<EstadoLogro[]>([]);
  readonly cargando = signal(true);
  readonly error    = signal(false);

  readonly ganadas = computed(() => this.estados().filter(e => e.ganado).length);
  readonly grupos = computed(() => {
    const todos = this.estados();
    const conocidas = new Set(CATEGORIAS.map(c => c.c));
    const grupos = CATEGORIAS.map(c => ({ ...c, items: todos.filter(e => e.logro.categoria === c.c) }));
    const otros = todos.filter(e => !conocidas.has(e.logro.categoria));
    if (otros.length) grupos.push({ c: 'otros', t: 'Otros', items: otros });
    return grupos.filter(g => g.items.length);
  });

  async ngOnInit(): Promise<void> {
    try {
      this.estados.set(await this.juego.estadoLogros());
    } catch {
      this.error.set(true);
    }
    this.cargando.set(false);
  }
}
