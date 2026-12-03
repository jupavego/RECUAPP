import { ChangeDetectionStrategy, Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { RouterModule } from '@angular/router';
import { SessionService } from '../../../../core/services/session.service';
import { SupabaseService } from '../../../../core/services/supabase.service';
import { EstadoLogro, JuegoService } from '../../../../core/services/juego.service';
import {
  EDUCACION, ESTRATOS, FinalidadConsentimiento, POBLACIONES, PerfilAmpliado, PerfilSensible, Referencia,
  mensajeErrorJuego,
} from '../../../../core/models/juego.model';
import { InsigniaComponent } from '../../../../shared/components/insignia/insignia.component';

type Bloque = 'descripcion' | 'contacto' | 'sobre_ti' | 'intereses' | 'poblacion';

/** logro que paga cada bloque (015) */
const LOGRO_BLOQUE: Record<Bloque, string> = {
  descripcion: 'PERFIL_DESCRIPCION',
  contacto:    'PERFIL_CONTACTO',
  sobre_ti:    'PERFIL_SOBRE_TI',
  intereses:   'PERFIL_INTERESES',
  poblacion:   'PERFIL_POBLACION',
};

const ETIQUETAS_SUGERIDAS = [
  'deporte', 'cultura', 'medio ambiente', 'emprendimiento', 'educación', 'juventud', 'campo',
  'tecnología', 'salud', 'turismo', 'arte', 'música', 'comunidad', 'voluntariado',
];

const PROFESIONES = [
  'Estudiante', 'Docente', 'Comerciante', 'Agricultor', 'Ama de casa', 'Independiente', 'Empleado',
  'Pensionado', 'Ingeniero', 'Enfermero', 'Abogado', 'Contador', 'Conductor', 'Artesano', 'Desempleado',
];

/**
 * Pestaña «Completa tu perfil»: bloques cortos, cada uno con sus puntos a la vista.
 * Descripción y teléfono viven en profiles; estrato, educación, profesión y temas en perfil_ampliado
 * (requiere autorización «perfil»); población en perfil_sensible (requiere autorización «datos_sensibles»
 * y solo la ve su dueño). Los puntos los otorgan triggers de la base al completar cada bloque.
 */
@Component({
  selector: 'app-completa-perfil',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, InsigniaComponent],
  templateUrl: './completa-perfil.component.html',
  styleUrl: './completa-perfil.component.scss',
})
export class CompletaPerfilComponent implements OnInit {
  private readonly supabase = inject(SupabaseService);
  private readonly juego    = inject(JuegoService);
  readonly session = inject(SessionService);
  /** pide al perfil abrir otra pestaña (la foto está en «Cuenta») */
  readonly ir = output<string>();

  readonly estratos   = ESTRATOS;
  readonly educacion  = EDUCACION;
  readonly poblaciones = POBLACIONES;
  readonly sugeridas  = ETIQUETAS_SUGERIDAS;
  readonly profesiones = PROFESIONES;

  readonly cargando  = signal(true);
  readonly estados   = signal<Map<string, EstadoLogro>>(new Map());
  readonly aut       = signal<Record<FinalidadConsentimiento, boolean>>({ perfil: false, datos_sensibles: false, aportes: false });
  readonly sectores  = signal<Referencia[]>([]);
  readonly guardando = signal<Bloque | null>(null);
  readonly mensaje   = signal<{ bloque: Bloque; ok: boolean; texto: string } | null>(null);

  // descripción
  readonly descripcion = signal(this.session.profile()?.descripcion ?? '');
  readonly etiquetas   = signal<string[]>(this.session.profile()?.etiquetas ?? []);
  readonly nuevaEtiqueta = signal('');
  // contacto
  readonly telefono = signal(this.session.profile()?.phone ?? '');
  // sobre ti
  readonly estrato   = signal<string | null>(null);
  readonly nivelEdu  = signal<string | null>(null);
  readonly profesion = signal('');
  // intereses
  readonly temas = signal<string[]>([]);
  // población
  readonly poblacion = signal<string[]>([]);

  readonly descripcionValida = computed(() => this.descripcion().trim().length >= 40 && this.etiquetas().length >= 1);
  readonly telefonoValido = computed(() => /^\d{7,15}$/.test(this.telefono().replace(/\D/g, '')));
  readonly sobreTiValido = computed(() => !!this.estrato() && !!this.nivelEdu() && this.profesion().trim().length >= 2);

  readonly avatarGanado = computed(() => !!this.estados().get('PERFIL_AVATAR')?.ganado);
  readonly completo = computed(() => !!this.estados().get('PERFIL_COMPLETO')?.ganado);
  /** bloques completos de 6 (los cinco de aquí más la foto) */
  readonly completos = computed(() =>
    (Object.keys(LOGRO_BLOQUE) as Bloque[]).filter(b => this.ganado(b)).length + (this.avatarGanado() ? 1 : 0));

  async ngOnInit(): Promise<void> {
    const uid = this.session.user()?.id;
    const [estados, aut, sectores, amp, sen] = await Promise.all([
      this.juego.estadoLogros().catch(() => [] as EstadoLogro[]),
      this.juego.autorizaciones(),
      this.juego.referencias('sector').catch(() => [] as Referencia[]),
      uid ? this.supabase.from('perfil_ampliado').select('*').eq('user_id', uid).maybeSingle() : null,
      uid ? this.supabase.from('perfil_sensible').select('*').eq('user_id', uid).maybeSingle() : null,
    ]);
    this.aut.set(aut);
    this.sectores.set([...sectores].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')));

    const a = amp?.data as PerfilAmpliado | null;
    if (a) {
      this.estrato.set(a.estrato);
      this.nivelEdu.set(a.educacion);
      this.profesion.set(a.profesion ?? '');
      this.temas.set(a.temas ?? []);
    }
    const s = sen?.data as PerfilSensible | null;
    if (s) this.poblacion.set(s.poblacion ?? []);

    this.estados.set(new Map(estados.map(e => [e.logro.codigo, e])));
    this.cargando.set(false);
  }

  private async refrescarEstados(): Promise<void> {
    const estados = await this.juego.estadoLogros().catch(() => [] as EstadoLogro[]);
    this.estados.set(new Map(estados.map(e => [e.logro.codigo, e])));
  }

  ganado(b: Bloque): boolean {
    return !!this.estados().get(LOGRO_BLOQUE[b])?.ganado;
  }

  puntos(b: Bloque): number {
    return this.estados().get(LOGRO_BLOQUE[b])?.puntosPosibles ?? 0;
  }

  // ── etiquetas y fichas ──────────────────────────────────────
  agregarEtiqueta(texto = this.nuevaEtiqueta()): void {
    const t = texto.trim().toLowerCase().replace(/^#/, '').slice(0, 30);
    if (!t || this.etiquetas().includes(t) || this.etiquetas().length >= 10) { this.nuevaEtiqueta.set(''); return; }
    this.etiquetas.update(e => [...e, t]);
    this.nuevaEtiqueta.set('');
  }

  quitarEtiqueta(t: string): void {
    this.etiquetas.update(e => e.filter(x => x !== t));
  }

  alEscribirEtiqueta(ev: KeyboardEvent): void {
    if (ev.key === 'Enter' || ev.key === ',') {
      ev.preventDefault();
      this.agregarEtiqueta();
    }
  }

  alternarTema(cod: string): void {
    this.temas.update(t => t.includes(cod) ? t.filter(x => x !== cod) : [...t, cod]);
  }

  /** «Ninguna» y «Prefiero no responder» van solas (igual que el CHECK de la 014). */
  alternarPoblacion(v: string): void {
    const exclusivas = ['ninguna', 'prefiero_no_decir'];
    this.poblacion.update(p => {
      if (exclusivas.includes(v)) return p.includes(v) ? [] : [v];
      const sin = p.filter(x => !exclusivas.includes(x));
      return sin.includes(v) ? sin.filter(x => x !== v) : [...sin, v];
    });
  }

  // ── autorizaciones ──────────────────────────────────────────
  async autorizar(f: FinalidadConsentimiento, valor: boolean): Promise<void> {
    if (!valor) {
      const aviso = f === 'datos_sensibles'
        ? '¿Retirar la autorización? Se borrará tu respuesta de población.'
        : '¿Retirar la autorización? Se borrarán tu estrato, educación, profesión y temas de interés.';
      if (!confirm(aviso)) return;
    }
    if (!await this.juego.autorizar(f, valor)) return;
    this.aut.update(a => ({ ...a, [f]: valor }));
    if (!valor && f === 'datos_sensibles') this.poblacion.set([]);
    if (!valor && f === 'perfil') {
      this.estrato.set(null); this.nivelEdu.set(null); this.profesion.set(''); this.temas.set([]);
    }
  }

  // ── guardar ─────────────────────────────────────────────────
  async guardar(b: Bloque): Promise<void> {
    const uid = this.session.user()?.id;
    if (!uid) return;
    this.guardando.set(b);
    this.mensaje.set(null);

    let error: { message: string } | null = null;
    switch (b) {
      case 'descripcion': {
        const cambios = { descripcion: this.descripcion().trim() || null, etiquetas: this.etiquetas() };
        ({ error } = await this.supabase.from('profiles').update(cambios).eq('id', uid));
        if (!error) this.session.updateProfileLocally(cambios);
        break;
      }
      case 'contacto': {
        const cambios = { phone: this.telefono().trim() || null };
        ({ error } = await this.supabase.from('profiles').update(cambios).eq('id', uid));
        if (!error) this.session.updateProfileLocally(cambios);
        break;
      }
      case 'sobre_ti':
        ({ error } = await this.supabase.from('perfil_ampliado').upsert({
          user_id: uid, estrato: this.estrato(), educacion: this.nivelEdu(), profesion: this.profesion().trim() || null,
        }));
        break;
      case 'intereses':
        ({ error } = await this.supabase.from('perfil_ampliado').upsert({ user_id: uid, temas: this.temas() }));
        break;
      case 'poblacion':
        ({ error } = await this.supabase.from('perfil_sensible').upsert({ user_id: uid, poblacion: this.poblacion() }));
        break;
    }

    if (error) {
      console.error('[perfil]', b, error.message);
      this.mensaje.set({ bloque: b, ok: false, texto: mensajeErrorJuego(error.message) });
    } else {
      this.mensaje.set({ bloque: b, ok: true, texto: 'Guardado' });
      await this.juego.sincronizar();
      await this.refrescarEstados();
    }
    this.guardando.set(null);
  }
}
