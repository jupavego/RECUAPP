import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import { SegmentoVisitas } from '../../services/visitas.service';
import { duracion, numero, porcentaje, promedio } from '../../utils/formato';

const PRIMERAS = 10;

/** Un desglose de las visitas (por navegador, por origen…) con lo que hizo cada grupo. */
@Component({
  selector: 'app-tabla-segmento',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h3>{{ titulo() }}</h3>
    <div class="tabla-seg__marco">
      <table>
        <thead><tr>
          <th scope="col">{{ columna() }}</th><th scope="col">Visitas</th><th scope="col">Visitantes</th>
          <th scope="col">Págs. por visita</th><th scope="col">Tiempo por visita</th>
          <th scope="col">Usó el mapa 3D</th><th scope="col">Se fue sin explorar</th>
        </tr></thead>
        <tbody>
          @for (f of visibles(); track f.valor) {
            <tr>
              <th scope="row">{{ f.valor }}<i [style.width.%]="f.pct"></i></th>
              <td><b>{{ f.visitas }}</b></td><td>{{ f.visitantes }}</td><td>{{ f.paginas }}</td>
              <td>{{ f.tiempo }}</td><td>{{ f.mapa }}</td><td>{{ f.rebote }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (filas().length > primeras) {
      <button type="button" class="tabla-seg__mas" (click)="todas.set(!todas())">
        {{ todas() ? 'Ver solo las primeras ' + primeras : 'Ver las ' + filas().length }}
      </button>
    }
  `,
  styleUrl: './tabla-segmento.component.scss',
})
export class TablaSegmentoComponent {
  readonly titulo = input.required<string>();
  readonly columna = input('Grupo');
  readonly datos = input.required<SegmentoVisitas[]>();
  readonly todas = signal(false);
  readonly primeras = PRIMERAS;

  readonly filas = computed(() => {
    const max = Math.max(1, ...this.datos().map(s => s.visitas));
    return this.datos().map(s => ({
      valor: s.valor, pct: s.visitas / max * 100, visitas: numero(s.visitas), visitantes: numero(s.visitantes),
      paginas: promedio(s.paginas, s.visitas), tiempo: duracion(s.segundos),
      mapa: porcentaje(s.mapa, s.visitas), rebote: porcentaje(s.rebote, s.visitas),
    }));
  });
  readonly visibles = computed(() => this.todas() ? this.filas() : this.filas().slice(0, PRIMERAS));
}
