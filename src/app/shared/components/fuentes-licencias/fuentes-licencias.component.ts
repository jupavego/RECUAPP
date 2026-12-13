import { ChangeDetectionStrategy, Component, ElementRef, ViewChild, computed, input, signal } from '@angular/core';
import { CREDITOS, CREDITOS_POR_VISTA, SUPUESTOS, VistaCreditos } from '../../fuentes/creditos.generado';

/**
 * Créditos de un mapa: una línea corta («Datos: …») con los créditos que deben verse siempre y dos enlaces que abren
 * la lista completa («Fuentes y licencias», con atribución, licencia y enlace de cada fuente) y la nota «Qué es medido y
 * qué es supuesto». Todo sale de src/app/shared/fuentes/creditos.generado.ts (scripts/generar_creditos.py ← fuentes.json).
 * El componente que lo usa decide dónde va y de qué color es la línea (hereda color y tipografía).
 */
@Component({
  selector: 'app-fuentes-licencias',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="fl-linea">
      @if (linea()) {
        <span class="fl-completa">Datos: {{ linea() }}</span>
        <span class="fl-corta">Datos: {{ lineaCorta() }}</span><span aria-hidden="true"> · </span>
      }
      <button type="button" class="fl-abrir" (click)="abrir('fuentes')">Fuentes y licencias</button>
      <span aria-hidden="true"> · </span>
      <button type="button" class="fl-abrir" (click)="abrir('supuestos')">Qué es supuesto</button>
    </p>

    <dialog #dialogo class="fl-dialogo" aria-labelledby="fl-titulo" (click)="clicFuera($event)" (close)="abierto.set(false)">
      @if (abierto()) {
      <div class="fl-caja">
        <header class="fl-cab">
          <h2 id="fl-titulo">{{ pestana() === 'fuentes' ? 'Fuentes y licencias' : 'Qué es medido y qué es supuesto' }}</h2>
          <button type="button" class="fl-cerrar" (click)="cerrar()" aria-label="Cerrar">×</button>
        </header>
        <div class="fl-pestanas" role="tablist" aria-label="Contenido">
          <button type="button" role="tab" [attr.aria-selected]="pestana() === 'fuentes'" (click)="pestana.set('fuentes')">Fuentes y licencias</button>
          <button type="button" role="tab" [attr.aria-selected]="pestana() === 'supuestos'" (click)="pestana.set('supuestos')">Qué es medido y qué es supuesto</button>
        </div>

        @if (pestana() === 'fuentes') {
          <p class="fl-intro">Este mapa se construye con datos abiertos y datos públicos. Cada fuente se cita como lo pide su licencia.</p>
          <ul class="fl-lista">
            @for (c of lista(); track c.id) {
              <li>
                <h3>@if (c.url) { <a [href]="c.url" target="_blank" rel="noopener">{{ c.titulo }}</a> } @else { {{ c.titulo }} }</h3>
                <p class="fl-titular">{{ c.titular }}</p>
                <p class="fl-texto">{{ c.texto }}</p>
                <p class="fl-lic">Licencia:
                  @for (l of c.licencias; track l.nombre; let ultimo = $last) {
                    @if (l.url) { <a [href]="l.url" target="_blank" rel="noopener">{{ l.nombre }}</a> } @else { {{ l.nombre }} }@if (!ultimo) { · }
                  }
                </p>
                <p class="fl-capas">Se usa en: {{ c.capas.join(' · ') }}</p>
              </li>
            }
          </ul>
        } @else {
          <p class="fl-intro">El mapa mezcla datos medidos con supuestos razonables donde no hay dato. Así se distinguen:</p>
          <ul class="fl-supuestos">
            @for (s of supuestos(); track s.tema) {
              <li>
                <h3>{{ s.tema }}</h3>
                <p><b class="fl-medido">Medido</b> {{ s.medido }}</p>
                <p><b class="fl-supuesto">Supuesto</b> {{ s.supuesto }}</p>
              </li>
            }
          </ul>
        }
      </div>
      }
    </dialog>
  `,
  styles: [`
    :host { display: block; }
    .fl-linea { margin: 0; }
    .fl-corta { display: none; }
    /* en el teléfono la línea se queda en un renglón; la lista completa sigue a un toque */
    @media (max-width: 640px) { .fl-completa { display: none; } .fl-corta { display: inline; } }
    .fl-abrir { pointer-events: auto; padding: 0; border: 0; background: none; font: inherit; color: inherit; cursor: pointer;
      text-decoration: underline; text-underline-offset: 2px; }
    .fl-abrir:hover { text-decoration-thickness: 2px; }
    .fl-abrir:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; border-radius: 3px; }

    .fl-dialogo { pointer-events: auto; width: min(720px, calc(100vw - 24px)); max-height: min(86vh, 900px); padding: 0; border: 0;
      border-radius: 16px; color: #243746; background: #fff; box-shadow: 0 20px 60px rgba(10,25,40,.35);
      font: 400 14px/1.45 system-ui, -apple-system, 'Segoe UI', sans-serif; text-shadow: none; text-align: left; }
    .fl-dialogo::backdrop { background: rgba(15,25,35,.45); }
    .fl-caja { padding: 18px 22px 22px; }
    .fl-cab { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .fl-cab h2 { margin: 0; font-size: 1.2rem; line-height: 1.2; color: #243746; }
    .fl-cerrar { flex: none; width: 34px; height: 34px; padding: 0; border: 0; border-radius: 50%; cursor: pointer;
      background: rgba(38,66,90,.08); color: #26425a; font-size: 1.4rem; line-height: 1; }
    .fl-cerrar:hover { background: rgba(38,66,90,.16); }
    .fl-pestanas { display: flex; gap: 6px; flex-wrap: wrap; margin: 12px 0 4px; }
    .fl-pestanas button { padding: 6px 12px; border-radius: 999px; border: 1px solid #cfd9e2; background: #fff; color: #26425a;
      font-family: inherit; font-size: 13px; font-weight: 600; line-height: 1.2; cursor: pointer; }
    .fl-pestanas button[aria-selected="true"] { background: #26425a; border-color: #26425a; color: #fff; }
    .fl-intro { margin: 10px 0 6px; color: #4b5d6b; }
    .fl-lista, .fl-supuestos { list-style: none; margin: 0; padding: 0; }
    .fl-lista li, .fl-supuestos li { padding: 10px 0; border-top: 1px solid #e6ecf1; }
    .fl-lista h3, .fl-supuestos h3 { margin: 0 0 2px; font-size: .95rem; line-height: 1.3; color: #1d3446; }
    .fl-lista a { color: #0f6e8c; }
    .fl-lista p, .fl-supuestos p { margin: 2px 0 0; }
    .fl-titular { color: #4b5d6b; font-size: .85rem; }
    .fl-texto { font-style: italic; }
    .fl-lic { font-size: .85rem; }
    .fl-capas { font-size: .78rem; color: #6b7c89; }
    .fl-supuestos b { display: inline-block; min-width: 68px; margin-right: 6px; padding: 1px 8px; border-radius: 999px; font-size: .72rem;
      text-align: center; letter-spacing: .04em; text-transform: uppercase; }
    .fl-medido { background: #dff3e6; color: #17603a; }
    .fl-supuesto { background: #fdecd3; color: #8a4b08; }
    @media (max-width: 640px) { .fl-caja { padding: 14px 14px 18px; } }
  `],
})
export class FuentesLicenciasComponent {
  /** qué mapa es: decide qué fuentes y qué supuestos se muestran */
  readonly vista = input.required<VistaCreditos>();

  @ViewChild('dialogo', { static: true }) private dialogo!: ElementRef<HTMLDialogElement>;
  readonly abierto = signal(false);
  readonly pestana = signal<'fuentes' | 'supuestos'>('fuentes');

  readonly lista = computed(() => CREDITOS_POR_VISTA[this.vista()].map(v => ({ id: v.id, capas: v.capas, ...CREDITOS[v.id] })));
  readonly linea = computed(() => this.lista().map(c => c.corto).filter(Boolean).join(' · '));
  readonly lineaCorta = computed(() => {
    const cortos = this.lista().map(c => c.corto).filter(Boolean);
    return cortos.length > 1 ? `${cortos[0]} y otras fuentes` : cortos[0] ?? '';
  });
  readonly supuestos = computed(() => SUPUESTOS[this.vista()]);

  abrir(p: 'fuentes' | 'supuestos'): void {
    this.pestana.set(p);
    this.abierto.set(true);
    this.dialogo.nativeElement.showModal();
  }

  cerrar(): void {
    this.dialogo.nativeElement.close();
  }

  /** un clic en el fondo (fuera de la caja) cierra */
  clicFuera(ev: MouseEvent): void {
    if (ev.target === this.dialogo.nativeElement) this.cerrar();
  }
}
