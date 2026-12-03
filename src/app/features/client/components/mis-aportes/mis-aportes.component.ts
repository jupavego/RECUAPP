import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterModule } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { SessionService } from '../../../../core/services/session.service';
import { SupabaseService } from '../../../../core/services/supabase.service';
import { JuegoService } from '../../../../core/services/juego.service';
import { DatosJsonService } from '../../../../core/services/datos-json.service';
import {
  Aporte, ESTADOS_APORTE, Referencia, TIPOS_APORTE, TipoAporte, mensajeErrorJuego,
} from '../../../../core/models/juego.model';

interface PlanMin { productos: { linea: string; sector: string; programa: string }[]; }

/**
 * Pestaña «Mis aportes»: necesidades, soluciones, propuestas y ganas de participar, clasificadas por
 * línea estratégica, sector y programa del plan, y por zona. Se envían con enviar_aporte (014): el
 * primero suma 10 puntos y cada aporte que una secretaría marque como útil suma más.
 */
@Component({
  selector: 'app-mis-aportes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [DatePipe, RouterModule],
  templateUrl: './mis-aportes.component.html',
  styleUrl: './mis-aportes.component.scss',
})
export class MisAportesComponent implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly juego    = inject(JuegoService);
  private readonly datos    = inject(DatosJsonService);
  private readonly session  = inject(SessionService);

  readonly tipos   = TIPOS_APORTE;
  readonly estados = ESTADOS_APORTE;

  readonly cargando  = signal(true);
  readonly aportes   = signal<Aporte[]>([]);
  readonly lineas    = signal<Referencia[]>([]);
  readonly sectores  = signal<Referencia[]>([]);
  readonly programas = signal<Referencia[]>([]);
  readonly zonas     = signal<Referencia[]>([]);
  private readonly mapa = signal<Map<string, { sectores: Set<string>; programas: Set<string> }>>(new Map());

  readonly autorizado = signal(false);
  readonly acepta     = signal(false);

  readonly tipo     = signal<TipoAporte>('necesidad');
  readonly texto    = signal('');
  readonly linea    = signal('');
  readonly sector   = signal('');
  readonly programa = signal('');
  readonly zona     = signal('');

  readonly enviando = signal(false);
  readonly error    = signal<string | null>(null);
  readonly exito    = signal(false);

  readonly ayudaTipo = computed(() => this.tipos.find(t => t.v === this.tipo())?.ayuda ?? '');

  /** sectores con productos en la línea elegida (todos, si la línea no trae productos) */
  readonly sectoresDeLinea = computed(() => {
    const m = this.mapa().get(this.linea());
    return m?.sectores.size ? this.sectores().filter(s => m.sectores.has(s.codigo)) : this.sectores();
  });

  readonly programasDeSector = computed(() => {
    const m = this.mapa().get(this.linea());
    return this.programas().filter(p => p.padre === this.sector() && (!m?.programas.size || m.programas.has(p.codigo)));
  });

  readonly barrios  = computed(() => this.zonas().filter(z => z.padre === 'barrio'));
  readonly veredas  = computed(() => this.zonas().filter(z => z.padre === 'vereda'));

  readonly largo  = computed(() => this.texto().trim().length);
  readonly valido = computed(() =>
    this.largo() >= 20 && this.largo() <= 1500 && !!this.linea() && !!this.sector()
    && (this.autorizado() || this.acepta()));

  private readonly nombres = computed(() => {
    const m = new Map<string, string>();
    for (const r of [...this.lineas(), ...this.sectores(), ...this.programas(), ...this.zonas()]) m.set(`${r.tipo}:${r.codigo}`, r.nombre);
    return m;
  });

  nombre(tipo: string, codigo: string | null): string {
    return codigo ? this.nombres().get(`${tipo}:${codigo}`) ?? codigo : '';
  }

  tipoTexto(t: TipoAporte): string {
    return this.tipos.find(x => x.v === t)?.t ?? t;
  }

  async ngOnInit(): Promise<void> {
    const vacio: Referencia[] = [];
    const [lineas, sectores, programas, zonas, aut, plan] = await Promise.all([
      this.juego.referencias('linea').catch(() => vacio),
      this.juego.referencias('sector').catch(() => vacio),
      this.juego.referencias('programa').catch(() => vacio),
      this.juego.referencias('zona').catch(() => vacio),
      this.juego.autorizaciones(),
      firstValueFrom(this.datos.obtener<PlanMin>('data/plan/05308.json')).catch(() => null),
    ]);
    const porNombre = (a: Referencia, b: Referencia) => a.nombre.localeCompare(b.nombre, 'es');
    this.lineas.set(lineas);
    this.sectores.set([...sectores].sort(porNombre));
    this.programas.set([...programas].sort(porNombre));
    this.zonas.set([...zonas].sort(porNombre));
    this.autorizado.set(aut.aportes);

    const mapa = new Map<string, { sectores: Set<string>; programas: Set<string> }>();
    for (const p of plan?.productos ?? []) {
      if (!p.linea) continue;
      const e = mapa.get(p.linea) ?? { sectores: new Set<string>(), programas: new Set<string>() };
      if (p.sector) e.sectores.add(p.sector);
      if (p.programa) e.programas.add(p.programa);
      mapa.set(p.linea, e);
    }
    this.mapa.set(mapa);

    await this.cargarAportes();
    this.cargando.set(false);
  }

  private async cargarAportes(): Promise<void> {
    const uid = this.session.user()?.id;
    if (!uid) return;
    const { data } = await this.supabase.from('aportes').select('*').eq('user_id', uid).order('creado', { ascending: false });
    this.aportes.set((data ?? []) as Aporte[]);
  }

  elegirLinea(v: string): void {
    this.linea.set(v);
    if (!this.sectoresDeLinea().some(s => s.codigo === this.sector())) this.sector.set('');
    this.programa.set('');
  }

  elegirSector(v: string): void {
    this.sector.set(v);
    this.programa.set('');
  }

  async enviar(): Promise<void> {
    if (!this.valido() || this.enviando()) return;
    this.enviando.set(true);
    this.error.set(null);
    this.exito.set(false);

    if (!this.autorizado()) {
      if (!await this.juego.autorizar('aportes', true)) {
        this.enviando.set(false);
        this.error.set('No se pudo registrar la autorización. Intenta de nuevo.');
        return;
      }
      this.autorizado.set(true);
    }

    const { error } = await this.supabase.rpc('enviar_aporte', {
      p_tipo: this.tipo(),
      p_texto: this.texto().trim(),
      p_linea: this.linea(),
      p_sector: this.sector(),
      p_programa: this.programa() || null,
      p_zona: this.zona() || null,
      p_dane: '05308',
    });

    this.enviando.set(false);
    if (error) {
      console.error('[aportes]', error.message);
      this.error.set(mensajeErrorJuego(error.message));
      return;
    }

    this.texto.set('');
    this.programa.set('');
    this.exito.set(true);
    await Promise.all([this.juego.sincronizar(), this.cargarAportes()]);
  }
}
