import { ChangeDetectionStrategy, Component, afterNextRender, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { filter } from 'rxjs';
import { HomeComponent } from '../home/home.component';
import { BibliotecaComponent } from '../biblioteca/biblioteca.component';
import { DocumentosComponent } from '../../../features/documentos/pages/documentos/documentos.component';
import { CatalogoEdificiosComponent } from '../../../features/mapa3d/pages/catalogo-edificios/catalogo-edificios.component';
import { CargadorComponent } from '../../components/cargador/cargador.component';
import { CREDITOS, MURO_DATOS_ABIERTOS } from '../../fuentes/creditos.generado';

/**
 * Quiénes somos: la presentación de RECUAPP (lo que antes era el inicio) y, debajo, las dos secciones de confianza:
 * el sistema documental, la biblioteca de fuentes y el muro de datos abiertos (créditos de las fuentes con licencia abierta,
 * generados desde public/data/fuentes.json por scripts/generar_creditos.py). El inicio de la app es la portada (features/inicio) y el mapa 3D vive en /mapa3d.
 */
@Component({
  selector: 'app-quienes-somos',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, HomeComponent, BibliotecaComponent, DocumentosComponent, CatalogoEdificiosComponent, CargadorComponent],
  template: `
    <app-home />

    <nav class="saltos" aria-label="Secciones de Quiénes somos">
      <a routerLink="/quienes-somos" fragment="documentos" style="--c:#B0549A">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V4M5 4h12l-2 4 2 4H5"/></svg>Documentos
      </a>
      <a routerLink="/quienes-somos" fragment="biblioteca" style="--c:#D35C37">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h6a2 2 0 012 2v13a2 2 0 00-2-2H4zM20 5h-6a2 2 0 00-2 2v13a2 2 0 012-2h6z"/></svg>Biblioteca
      </a>
      <a routerLink="/quienes-somos" fragment="datos-abiertos" style="--c:#2F8F6B">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 2.6 14.6 0 17M12 3.5c-2.6 2.4-2.6 14.6 0 17"/></svg>Datos abiertos
      </a>
    </nav>

    <section class="sec" id="documentos" aria-labelledby="sec-doc-t" style="--c:#B0549A; --c2:#D98BC4">
      <button type="button" class="sec__cab" [attr.aria-expanded]="docAbierto()" aria-controls="doc-cuerpo" (click)="docAbierto.set(!docAbierto())">
        <span class="sec__insignia" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M5 21V4M5 4h12l-2 4 2 4H5"/></svg>
        </span>
        <span class="sec__tit">
          <span class="sec__ojo">Lo que proponemos, por escrito</span>
          <h2 id="sec-doc-t">Documentos</h2>
        </span>
        <span class="sec__rama" aria-hidden="true"></span>
        <span class="sec__accion">{{ docAbierto() ? 'Cerrar' : 'Abrir' }}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
      </button>
      @if (docAbierto()) { <app-documentos id="doc-cuerpo" class="sec__doc" /> }
    </section>

    <section class="sec" id="biblioteca" aria-labelledby="sec-bib-t" style="--c:#D35C37; --c2:#EFA07F">
      <button type="button" class="sec__cab" [attr.aria-expanded]="bibAbierta()" aria-controls="bib-cuerpo" (click)="bibAbierta.set(!bibAbierta())">
        <span class="sec__insignia" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d="M4 5h6a2 2 0 012 2v13a2 2 0 00-2-2H4zM20 5h-6a2 2 0 00-2 2v13a2 2 0 012-2h6z"/></svg>
        </span>
        <span class="sec__tit">
          <span class="sec__ojo">De dónde sale cada dato</span>
          <h2 id="sec-bib-t">Biblioteca</h2>
        </span>
        <span class="sec__rama" aria-hidden="true"></span>
        <span class="sec__accion">{{ bibAbierta() ? 'Cerrar' : 'Abrir' }}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
      </button>
      @if (bibAbierta()) {
      <div id="bib-cuerpo">
      <app-biblioteca [incrustado]="true" />

      <!-- Catálogo 3D: subsección de la biblioteca, cerrada; el visor 3D solo se crea (y se carga) al abrirla y se libera al cerrarla -->
      <details class="cat3d" id="catalogo" [open]="catAbierto()" (toggle)="catAbierto.set($any($event.target).open)">
        <summary>
          <span class="sec__insignia cat3d__insig" aria-hidden="true">
            <svg viewBox="0 0 24 24"><rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/></svg>
          </span>
          <span class="sec__tit">
            <span class="sec__ojo">Los modelos del mapa 3D, uno a la vez y a escala real</span>
            <h3 class="cat3d__h">Catálogo 3D</h3>
          </span>
          <span class="sec__rama" aria-hidden="true"></span>
          <span class="sec__accion">{{ catAbierto() ? 'Cerrar' : 'Abrir' }}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
        </summary>
        @if (catAbierto()) {
          @defer (on immediate) { <app-catalogo-edificios class="cat3d__visor" /> }
          @loading (minimum 400ms) { <app-cargador class="cat3d__espera" tipo="catalogo" /> }
        }
      </details>
      </div>
      }
    </section>

    <!-- Muro de datos abiertos: crédito a quienes publican los datos con licencia abierta que usa el mapa (no son socios ni clientes).
         Cada baldosa lleva el logo solo si la entidad permite usar su marca («logo» en fuentes.json); si no, su nombre. -->
    <section class="muro" id="datos-abiertos" aria-labelledby="sec-muro-t">
      <div class="muro__marco">
        <div class="muro__cab">
          <span class="muro__ojo">Créditos</span>
          <h2 id="sec-muro-t">Construido con datos abiertos</h2>
          <p class="muro__intro">El mapa de RECUAPP se levanta sobre datos que estas comunidades y entidades publican.
            Las citamos como pide cada licencia; bajo cada nombre va la licencia de sus datos o, si aún no está confirmada, la nota «por confirmar».</p>
          <p class="muro__nota">No son socias ni clientes de RECUAPP y su mención no implica que respalden el proyecto. Los nombres y
            marcas son de sus titulares. La lista completa, con todas las licencias, está en «Fuentes y licencias» de cada mapa.</p>
          @for (a of avisosMarca; track a) { <p class="muro__nota muro__nota--marca">{{ a }}</p> }
        </div>
        <ul class="muro__rejilla">
          @for (m of muro; track m.id) {
            <li class="muro__baldosa">
              <a class="muro__marca" [href]="m.url" target="_blank" rel="noopener" [attr.aria-label]="m.marca + ' (abre su sitio)'">
                @if (m.logo) {
                  <img [src]="m.logo" [alt]="m.logo_con_nombre ? m.marca : ''" [class.muro__logo--icono]="!m.logo_con_nombre" [style.height.px]="m.logo_alto || null" loading="lazy">
                  @if (!m.logo_con_nombre) { <span class="muro__nombre">{{ m.marca }}</span> }
                } @else {
                  <span class="muro__glifo" aria-hidden="true">{{ m.sigla }}</span>
                  <span class="muro__nombre">{{ m.marca }}</span>
                }
              </a>
              <span class="muro__detalle">{{ m.detalle }}</span>
              <span class="muro__lic">
                @for (l of m.licencias; track l.nombre) {
                  @if (l.url) { <a [href]="l.url" target="_blank" rel="noopener">{{ l.corta }}</a> } @else { {{ l.corta }} }
                }
              </span>
            </li>
          }
        </ul>
      </div>
    </section>
  `,
  styles: [`
    :host { display: block; }
    /* accesos a las secciones, al pie de la presentación */
    .saltos { display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; margin: -72px auto 0; padding: 0 16px 24px;
      position: relative; z-index: 2; }
    .saltos a { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; padding: 0 16px; border-radius: 999px;
      font-weight: 700; font-size: .88rem; text-decoration: none; color: var(--c);
      background: color-mix(in srgb, var(--c) 10%, rgba(255,255,255,.75)); border: 1px solid color-mix(in srgb, var(--c) 30%, transparent);
      backdrop-filter: blur(6px); transition: transform .2s cubic-bezier(.3,1.6,.5,1), background .2s; }
    .saltos a:hover { transform: translateY(-2px); background: color-mix(in srgb, var(--c) 18%, #fff); }
    .saltos svg, .sec__insignia svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }

    .sec { padding: 40px 8px 24px; scroll-margin-top: var(--alto-barra, 0px); }
    .sec__cab { width: 100%; background: none; border: 0; font: inherit; color: inherit; text-align: left; cursor: pointer; display: flex; align-items: center; gap: 16px; padding: 0 16px 12px; max-width: 1180px; margin: 0 auto; }
    /* insignia en hoja, como la del organigrama, en el color de cada sección */
    .sec__insignia { flex: none; width: 54px; height: 54px; display: grid; place-items: center; color: #fff;
      border-radius: 6px 50% 50% 50%; background: linear-gradient(140deg, var(--c2), var(--c) 70%);
      box-shadow: 0 8px 20px color-mix(in srgb, var(--c) 35%, transparent), inset 0 -3px 0 rgba(0,0,0,.08);
      transition: transform .35s cubic-bezier(.3,1.6,.5,1); }
    .sec__insignia svg { width: 26px; height: 26px; }
    .sec__tit { display: block; }
    .sec__cab:focus-visible { outline: 2px solid var(--c); outline-offset: 2px; border-radius: 16px; }
    .sec__accion { flex: none; display: inline-flex; align-items: center; gap: 4px; padding: 6px 12px; border-radius: 999px;
      font-size: .82rem; font-weight: 700; color: var(--c); background: color-mix(in srgb, var(--c) 10%, transparent); }
    .sec__accion svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; transition: transform .25s; }
    .sec__cab[aria-expanded="true"] .sec__accion svg { transform: rotate(180deg); }
    .sec__cab:hover .sec__insignia { transform: rotate(-8deg) scale(1.05); }
    .sec__ojo { display: block; font-size: .72rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: var(--c); }
    .sec h2 { margin: 2px 0 0; font-size: clamp(1.3rem, 2.6vw, 1.8rem); line-height: 1.15; color: #243746; }
    .sec__rama { flex: 1; align-self: center; height: 2px; margin-left: 8px; border-radius: 2px; position: relative;
      background: linear-gradient(90deg, var(--c), color-mix(in srgb, var(--c) 35%, transparent) 40%, transparent); }
    .sec__rama::after { content: ''; position: absolute; left: 34%; top: -9px; width: 10px; height: 16px; border-radius: 0 100% 0 100%;
      background: var(--c2); opacity: .7; transform: rotate(-20deg); }
    .sec__doc { display: block; border-radius: 16px; overflow: hidden; margin: 0 8px; box-shadow: 0 6px 24px rgba(30,50,40,.12); }
    /* catálogo 3D: subsección de la biblioteca con el mismo lenguaje del título de sección (insignia en hoja, ojo, título y rama) */
    .cat3d { --c: #7B68C8; --c2: #AB9DE6; max-width: 1180px; margin: 28px auto 0; padding: 0 8px; }
    .cat3d summary { list-style: none; display: flex; align-items: center; gap: 16px; padding: 0 8px 12px; cursor: pointer; }
    .cat3d summary::-webkit-details-marker { display: none; }
    .cat3d summary:focus-visible { outline: 2px solid var(--c); outline-offset: 2px; border-radius: 16px; }
    .cat3d__insig { width: 46px; height: 46px; }
    .cat3d__insig svg { width: 22px; height: 22px; }
    .cat3d summary:hover .cat3d__insig { transform: rotate(-8deg) scale(1.05); }
    .cat3d__h { margin: 2px 0 0; font-size: clamp(1.15rem, 2.2vw, 1.5rem); line-height: 1.15; color: #243746; }
    .cat3d[open] .sec__accion svg { transform: rotate(180deg); }
    .cat3d__visor { display: block; height: min(78dvh, 720px) !important; min-height: 480px; border-radius: 16px; overflow: hidden;
      box-shadow: 0 6px 24px rgba(30,50,40,.12); }
    .cat3d__espera { display: block; height: min(78dvh, 720px); }
    :host-context(body.tema-oscuro) .cat3d__h { color: #eaf3e4; }
    @media (prefers-reduced-motion: reduce) { .sec__insignia, .sec__accion svg { transition: none; } }
    @media (max-width: 640px) { .cat3d { margin: 20px 0 0; padding: 0; } .cat3d .sec__ojo { display: none; } }
    :host-context(body.tema-oscuro) .sec h2 { color: #eaf3e4; }
    :host-context(body.tema-oscuro) .saltos a { background: color-mix(in srgb, var(--c) 18%, rgba(20,30,24,.7)); }
    @media (max-width: 640px) { .sec__rama { display: none; } }
    /* muro de datos abiertos: título a la izquierda y rejilla de baldosas blancas a la derecha */
    .muro { padding: 48px 16px 56px; scroll-margin-top: var(--alto-barra, 0px); }
    .muro__marco { max-width: 1180px; margin: 0 auto; padding: clamp(28px, 5vw, 64px); border-radius: 20px; background: #f3f4f1;
      display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.55fr); gap: clamp(24px, 4vw, 56px); align-items: start; }
    .muro__cab { position: sticky; top: calc(var(--alto-barra, 0px) + 24px); }
    .muro__ojo { display: block; font-size: .72rem; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #2F8F6B; }
    .muro h2 { margin: 6px 0 16px; font-size: clamp(2.2rem, 5vw, 3.6rem); line-height: 1.02; letter-spacing: -.02em; font-weight: 600; color: #12312a; }
    .muro__intro { margin: 0; max-width: 34ch; font-size: 1rem; line-height: 1.55; color: #2c4a40; }
    .muro__nota--marca { margin-top: 8px !important; }
    .muro__nota { margin: 18px 0 0; max-width: 40ch; font-size: .78rem; line-height: 1.5; color: #6b7c74; }
    .muro__rejilla { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
    .muro__baldosa { position: relative; aspect-ratio: 1 / .95; display: grid; grid-template-rows: 1fr auto auto; justify-items: center;
      padding: 16px 14px 14px; background: #fff; text-align: center; transition: box-shadow .25s, transform .25s; }
    .muro__baldosa:hover { box-shadow: 0 10px 28px rgba(18,49,42,.10); transform: translateY(-2px); }
    .muro__marca { align-self: center; max-width: 100%; min-width: 0; display: inline-flex; flex-direction: column; align-items: center; gap: 10px; color: #2d4f45; text-decoration: none; }
    .muro__marca:focus-visible { outline: 2px solid #2F8F6B; outline-offset: 6px; border-radius: 6px; }
    /* alto fijo y ancho según la proporción (algunos SVG no declaran tamaño); nunca se deforman */
    .muro__marca img { display: block; height: 52px; width: auto; max-width: min(160px, 100%); object-fit: contain; }
    .muro__marca img.muro__logo--icono { width: 44px; height: 44px; max-height: none; }
    .muro__glifo { flex: none; min-width: 34px; height: 34px; padding: 0 5px; box-sizing: border-box; display: grid; place-items: center; border-radius: 9px; border: 2px solid currentColor;
      font: 800 .72rem/1 'Nunito', ui-rounded, system-ui, sans-serif; letter-spacing: .02em; }
    .muro__nombre { min-width: 0; font: 800 clamp(.95rem, 1.4vw, 1.1rem)/1.15 'Nunito', ui-rounded, system-ui, sans-serif; letter-spacing: -.01em; text-align: center; }
    .muro__detalle { font-size: .75rem; line-height: 1.35; color: #6b7c74; }
    .muro__lic { margin-top: 4px; font-size: .68rem; letter-spacing: .02em; color: #8a9891; }
    .muro__lic a { color: inherit; text-underline-offset: 2px; }
    .muro__lic a:hover { color: #2F8F6B; }
    @media (max-width: 900px) {
      .muro__marco { grid-template-columns: 1fr; }
      .muro__cab { position: static; }
    }
    @media (max-width: 560px) {
      .muro { padding: 32px 8px 40px; }
      .muro__marco { padding: 24px 14px; border-radius: 16px; }
      .muro__rejilla { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
      .muro__nombre { font-size: .95rem; }
    }
    @media (prefers-reduced-motion: reduce) { .muro__baldosa { transition: none; } .muro__baldosa:hover { transform: none; } }
    :host-context(body.tema-oscuro) .muro__marco { background: rgba(255,255,255,.04); }
    :host-context(body.tema-oscuro) .muro__baldosa { background: rgba(255,255,255,.07); }
    :host-context(body.tema-oscuro) .muro h2, :host-context(body.tema-oscuro) .muro__marca { color: #eaf3e4; }
    :host-context(body.tema-oscuro) .muro__intro { color: #c9d6cf; }
  `],
})
export class QuienesSomosComponent {
  private readonly router = inject(Router);
  /** baldosas del muro (marca, sigla y detalle en fuentes.json → creditos[].muro); la licencia, en su forma corta */
  readonly muro = MURO_DATOS_ABIERTOS.map(m => ({
    ...m, url: CREDITOS[m.id].url,
    licencias: CREDITOS[m.id].licencias.map(l => ({ ...l, corta: l.nombre.split(' (')[0] })),
  }));
  /** avisos que piden los titulares de las marcas cuyos logos se muestran */
  readonly avisosMarca = MURO_DATOS_ABIERTOS.filter(m => m.logo && m.aviso_marca).map(m => m.aviso_marca);
  /** catálogo 3D abierto: arranca cerrado salvo que la url apunte a él (/quienes-somos#catalogo o la ruta vieja) */
  readonly catAbierto = signal(this.pideCatalogo(this.router.url));
  /** documentos y biblioteca arrancan plegados; el menú o un enlace con #documentos / #biblioteca / #catalogo los abre */
  readonly docAbierto = signal(this.fragmento(this.router.url) === 'documentos');
  readonly bibAbierta = signal(['biblioteca', 'catalogo'].includes(this.fragmento(this.router.url)));

  constructor() {
    this.router.events.pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd), takeUntilDestroyed())
      .subscribe(e => {
        const f = this.fragmento(e.urlAfterRedirects);
        if (f === 'documentos') { this.docAbierto.set(true); this.bajarA('documentos'); }
        else if (f === 'biblioteca') { this.bibAbierta.set(true); this.bajarA('biblioteca'); }
        else if (f === 'datos-abiertos') { this.bajarA('datos-abiertos'); }
        else if (f === 'catalogo') { this.bibAbierta.set(true); this.catAbierto.set(true); this.mostrarCatalogo(); }
      });
    // esta vista se carga tarde dentro del recorrido: si la url pedía el catálogo, se baja hasta él cuando ya existe
    if (this.catAbierto()) afterNextRender(() => this.mostrarCatalogo());
  }

  private mostrarCatalogo(): void {
    setTimeout(() => document.getElementById('catalogo')?.scrollIntoView({ block: 'start', behavior: 'instant' }), 60);
  }

  private pideCatalogo(url: string): boolean {
    return this.fragmento(url) === 'catalogo';
  }

  private fragmento(url: string): string {
    return url.split('#')[1] ?? '';
  }

  private bajarA(id: string): void {
    setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 60);
  }
}
