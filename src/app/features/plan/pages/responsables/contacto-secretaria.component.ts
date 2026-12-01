import { ChangeDetectionStrategy, Component, ElementRef, HostBinding, computed, inject, input, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TemaService } from '../../../../core/services/tema.service';
import { MOTIVOS, MensajesService, MotivoMensaje, Relacionado } from '../../../../core/services/mensajes.service';

/** una opción del plan que se puede relacionar con el mensaje */
export interface OpcionPlan { id: string; nombre: string; }

type TipoRel = Relacionado['tipo'];

const CORREO = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * «¿Tienes algo que decirnos?»: tarjeta de cristal de la ficha del responsable que, al pasar el ratón, suelta ondas
 * como curvas de nivel desde una burbuja de chat; al hacer clic abre un panel lateral con el formulario. El mensaje
 * puede relacionarse, si se quiere, con líneas, programas y proyectos de la dependencia.
 */
@Component({
  selector: 'app-contacto-secretaria',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterLink],
  templateUrl: './contacto-secretaria.component.html',
  styleUrl: './contacto-secretaria.component.scss',
})
export class ContactoSecretariaComponent {
  private readonly tema = inject(TemaService);
  private readonly mensajes = inject(MensajesService);
  @HostBinding('class.tema-oscuro') get oscuro(): boolean { return this.tema.oscuro(); }

  readonly depId = input.required<string>();
  readonly depNombre = input.required<string>();
  readonly lineas = input<OpcionPlan[]>([]);
  readonly programas = input<OpcionPlan[]>([]);
  readonly proyectos = input<OpcionPlan[]>([]);
  readonly anioProyectos = input<number | null>(null);

  private readonly dialogo = viewChild<ElementRef<HTMLDialogElement>>('dialogo');

  readonly motivos = MOTIVOS;
  readonly motivo = signal<MotivoMensaje>('pregunta');
  readonly nombre = signal('');
  readonly correo = signal('');
  readonly telefono = signal('');
  readonly texto = signal('');
  readonly acepta = signal(false);
  /** trampa para bots: campo invisible que una persona deja vacío */
  readonly trampa = signal('');

  /** campos que la persona ya tocó (los errores se muestran al salir del campo o al enviar) */
  readonly tocados = signal<Set<string>>(new Set());
  readonly enviando = signal(false);
  readonly errorEnvio = signal<string | null>(null);
  readonly enviado = signal(false);

  // ── relación con el plan ──
  readonly pestanaRel = signal<TipoRel>('linea');
  readonly busqueda = signal('');
  readonly elegidos = signal<Relacionado[]>([]);

  readonly gruposRel = computed(() => [
    { k: 'linea' as const, n: 'Líneas', lista: this.lineas() },
    { k: 'programa' as const, n: 'Programas', lista: this.programas() },
    { k: 'proyecto' as const, n: this.anioProyectos() ? `Proyectos ${this.anioProyectos()}` : 'Proyectos', lista: this.proyectos() },
  ].filter(g => g.lista.length));

  readonly opcionesVisibles = computed(() => {
    const g = this.gruposRel().find(x => x.k === this.pestanaRel()) ?? this.gruposRel()[0];
    if (!g) return [];
    const q = normalizar(this.busqueda());
    return q ? g.lista.filter(o => normalizar(o.nombre).includes(q)) : g.lista;
  });

  readonly totalActivo = computed(() => (this.gruposRel().find(x => x.k === this.tipoActivo())?.lista.length ?? 0));

  readonly tipoActivo = computed(() => (this.gruposRel().find(x => x.k === this.pestanaRel()) ?? this.gruposRel()[0])?.k ?? 'linea');

  readonly errores = computed(() => ({
    nombre: this.nombre().trim().length < 2 ? 'Escribe tu nombre.' : null,
    correo: !CORREO.test(this.correo().trim()) ? 'Escribe un correo válido, como nombre@correo.com.' : null,
    texto: this.texto().trim().length < 10 ? 'Cuéntanos un poco más: al menos 10 caracteres.' : null,
    acepta: !this.acepta() ? 'Necesitamos tu autorización para guardar el mensaje y responderte.' : null,
  }));

  readonly corto = computed(() => {
    const n = this.depNombre();
    const m = n.match(/^(Secretar[ií]a|Subsecretar[ií]a|Oficina|Direcci[oó]n|Departamento|Unidad|Gerencia|Despacho)\b/i);
    return m ? m[1].toLowerCase() : 'dependencia';
  });

  abrir(): void {
    this.dialogo()?.nativeElement.showModal();
  }

  cerrar(): void {
    this.dialogo()?.nativeElement.close();
  }

  /** clic en el fondo oscuro (fuera del panel) cierra */
  alClicDialogo(e: MouseEvent): void {
    if (e.target === this.dialogo()?.nativeElement) this.cerrar();
  }

  alCerrar(): void {
    if (this.enviado()) this.reiniciar();
  }

  tocar(campo: string): void {
    this.tocados.update(s => new Set(s).add(campo));
  }

  error(campo: 'nombre' | 'correo' | 'texto' | 'acepta'): string | null {
    return this.tocados().has(campo) ? this.errores()[campo] : null;
  }

  valor(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  // ── relación ──
  elegido(tipo: TipoRel, id: string): boolean {
    return this.elegidos().some(r => r.tipo === tipo && r.id === id);
  }

  alternar(tipo: TipoRel, o: OpcionPlan): void {
    this.elegidos.update(l => this.elegido(tipo, o.id) ? l.filter(r => !(r.tipo === tipo && r.id === o.id)) : [...l, { tipo, id: o.id, nombre: o.nombre }].slice(0, 30));
  }

  quitar(r: Relacionado): void {
    this.elegidos.update(l => l.filter(x => !(x.tipo === r.tipo && x.id === r.id)));
  }

  cuantosDe(tipo: TipoRel): number {
    return this.elegidos().filter(r => r.tipo === tipo).length;
  }

  elegirPestana(k: TipoRel): void {
    this.pestanaRel.set(k);
    this.busqueda.set('');
  }

  async enviar(e: Event): Promise<void> {
    e.preventDefault();
    this.tocados.set(new Set(['nombre', 'correo', 'texto', 'acepta']));
    const err = this.errores();
    const primero = (['nombre', 'correo', 'texto', 'acepta'] as const).find(k => err[k]);
    if (primero) {
      (this.dialogo()?.nativeElement.querySelector(`[data-campo="${primero}"]`) as HTMLElement | null)?.focus();
      return;
    }
    if (this.trampa()) { this.enviado.set(true); return; }

    this.enviando.set(true);
    this.errorEnvio.set(null);
    const fallo = await this.mensajes.enviar({
      dependencia: this.depId(),
      dependenciaNombre: this.depNombre(),
      motivo: this.motivo(),
      nombre: this.nombre(),
      correo: this.correo(),
      telefono: this.telefono(),
      mensaje: this.texto(),
      relacionados: this.elegidos(),
    });
    this.enviando.set(false);
    if (fallo) this.errorEnvio.set(fallo);
    else this.enviado.set(true);
  }

  escribirOtro(): void {
    this.reiniciar();
  }

  private reiniciar(): void {
    this.motivo.set('pregunta');
    this.texto.set('');
    this.elegidos.set([]);
    this.busqueda.set('');
    this.tocados.set(new Set());
    this.errorEnvio.set(null);
    this.enviado.set(false);
    // nombre, correo, teléfono y autorización se conservan: es la misma persona
  }
}

function normalizar(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
