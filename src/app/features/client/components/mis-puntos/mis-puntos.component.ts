import { ChangeDetectionStrategy, Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { EstadoLogro, JuegoService } from '../../../../core/services/juego.service';
import { MovimientoPuntos } from '../../../../core/models/juego.model';
import { InsigniaComponent } from '../../../../shared/components/insignia/insignia.component';

/** Pestaña «Mis puntos»: nivel, avance al siguiente, logros más cercanos y últimos movimientos. */
@Component({
  selector: 'app-mis-puntos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [DatePipe, InsigniaComponent],
  templateUrl: './mis-puntos.component.html',
  styleUrl: './mis-puntos.component.scss',
})
export class MisPuntosComponent implements OnInit {
  readonly juego = inject(JuegoService);
  /** pide al perfil abrir otra pestaña */
  readonly ir = output<string>();

  readonly movimientos = signal<MovimientoPuntos[] | null>(null);
  readonly estados     = signal<EstadoLogro[]>([]);

  readonly avance = computed(() => {
    const p = this.juego.puntaje();
    if (!p) return null;
    const desde = p.nivel?.desde_puntos ?? 0;
    const hasta = p.siguiente?.desde_puntos ?? null;
    return {
      pct: hasta === null ? 100 : Math.round(100 * (p.puntos - desde) / Math.max(1, hasta - desde)),
      faltan: hasta === null ? 0 : hasta - p.puntos,
    };
  });

  /** los logros por ganar que dan puntos más rápido: los más avanzados primero */
  readonly proximos = computed(() =>
    this.estados()
      .filter(e => !e.completo && e.logro.regla.tipo !== 'manual')
      .sort((a, b) => b.pct - a.pct || (b.siguiente?.puntos ?? 0) - (a.siguiente?.puntos ?? 0))
      .slice(0, 4));

  readonly ganados = computed(() => this.estados().filter(e => e.ganado).length);

  async ngOnInit(): Promise<void> {
    await this.juego.sincronizar();
    const [movs, estados] = await Promise.all([
      this.juego.movimientos(12),
      this.juego.estadoLogros().catch(() => [] as EstadoLogro[]),
    ]);
    this.movimientos.set(movs);
    this.estados.set(estados);
  }

  /** a qué pestaña lleva cada logro por ganar */
  destino(e: EstadoLogro): string | null {
    switch (e.logro.categoria) {
      case 'perfil':        return 'perfil';
      case 'participacion': return 'aportes';
      default:              return null;
    }
  }

  ayuda(e: EstadoLogro): string {
    if (e.logro.codigo === 'SECRETARIAS') return 'Abre las fichas en Responsables';
    if (e.logro.codigo === 'RACHA') return 'Vuelve mañana';
    return e.logro.descripcion;
  }
}
