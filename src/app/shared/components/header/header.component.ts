import { ChangeDetectionStrategy, Component, computed, effect, inject, signal } from '@angular/core';
import { NavigationEnd, Router, RouterModule } from '@angular/router';
import { NgTemplateOutlet } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs/operators';
import { TemaService } from '../../../core/services/tema.service';
import { SessionService } from '../../../core/services/session.service';
import { UserWidgetComponent } from '../user-widget/user-widget.component';
import { CampanaComponent } from '../campana/campana.component';
import { SITE } from '../../../data/site.data';

type Glifo = 'home' | 'plan' | 'users' | 'pin' | 'cube' | 'key' | 'shield' | 'login' | 'nosotros' | 'charla' | 'foro' | 'agenda' | 'espacio' | 'mercado';

interface ItemNav {
  t: string;
  r: string;
  /** color del módulo: paleta de jardín (helecho, caléndula, musgo, eucalipto, cielo, lavanda, terracota, orquídea) */
  c: string;
  g: Glifo;
  activo: (url: string) => boolean;
  /** subsecciones: se despliegan debajo cuando el módulo o alguna de ellas está abierta */
  hijos?: ItemNav[];
  /** módulo aún en construcción: se marca con una insignia «En desarrollo» */
  enDesarrollo?: boolean;
}

interface GrupoNav { nombre: string; items: ItemNav[]; }

const ruta = (u: string) => u.split(/[?#]/)[0];

const CLAVE_PLEGADO = 'nav-plegado';
const leerPlegado = () => { try { return localStorage.getItem(CLAVE_PLEGADO) === '1'; } catch { return false; } };

/**
 * Panel lateral de navegación (variante D «Maestro-detalle»): la lista de módulos a la izquierda
 * y la vista abierta a la derecha. «Inicio» abre la portada y «Mapa 3D», justo debajo, el modelo del municipio. Bajo 768px se vuelve barra superior.
 */
@Component({
  selector: 'app-header',
  changeDetection: ChangeDetectionStrategy.OnPush,
  standalone: true,
  imports: [RouterModule, NgTemplateOutlet, UserWidgetComponent, CampanaComponent],
  templateUrl: './header.component.html',
  styleUrl: './header.component.scss',
  host: { '[class.is-plegado]': 'plegado()', '(document:keydown.escape)': 'cerrarMenu()' },
})
export class HeaderComponent {
  readonly session = inject(SessionService);
  readonly site    = SITE;
  readonly tema    = inject(TemaService);
  private readonly router = inject(Router);

  readonly url = toSignal(
    this.router.events.pipe(filter(e => e instanceof NavigationEnd), map(e => ruta((e as NavigationEnd).urlAfterRedirects))),
    { initialValue: ruta(this.router.url) },
  );

  // el inicio es la portada; el mapa 3D va justo debajo, con su sección propia
  readonly inicio: ItemNav = { t: 'Inicio', r: '/', c: '#4FA22E', g: 'home', activo: u => u === '/' };
  // el mapa territorial (2D) es una subsección del Mapa 3D: se despliega al entrar al 3D
  readonly mapa3d: ItemNav = { t: 'Mapa 3D', r: '/mapa3d', c: '#2E86C1', g: 'cube', activo: u => u === '/mapa3d', hijos: [
    { t: 'Mapa territorial', r: '/mapa', c: '#16A085', g: 'pin', activo: u => u === '/mapa' },
  ] };

  readonly ingresar: ItemNav = { t: 'Ingresar', r: '/auth/login', c: '#6B7F6E', g: 'login', activo: () => false };

  readonly grupos: GrupoNav[] = [
    { nombre: 'Plan', items: [
      // Responsables es una subsección del plan (su última tarjeta): se despliega al entrar al plan
      { t: 'El plan en claro', r: '/plan', c: '#4FA22E', g: 'plan', activo: u => /^\/plan(\/\d+)?$/.test(u), hijos: [
        { t: 'Responsables', r: '/responsables', c: '#D99A14', g: 'users', activo: u => u.startsWith('/responsables') },
      ] },
    ] },
    // Interactuemos es la portada de los módulos para participar; al entrar se despliegan Foros y Actividades
    { nombre: 'Comunidad', items: [
      { t: 'Interactuemos', r: '/interactuemos', c: '#CF4F7A', g: 'charla', activo: u => u === '/interactuemos', hijos: [
        { t: 'Foros', r: '/interactuemos/foros', c: '#CF4F7A', g: 'foro',
          activo: u => u.startsWith('/interactuemos/') && !u.startsWith('/interactuemos/actividades') && !u.startsWith('/interactuemos/espacios') && !u.startsWith('/interactuemos/mercado') },
        { t: 'Actividades', r: '/interactuemos/actividades', c: '#D35400', g: 'agenda', activo: u => u.startsWith('/interactuemos/actividades') },
        { t: 'Interacción territorial', r: '/interactuemos/espacios', c: '#7B5EA7', g: 'espacio', activo: u => u.startsWith('/interactuemos/espacios') },
        { t: 'Mercado Local', r: '/interactuemos/mercado', c: '#B7791F', g: 'mercado', enDesarrollo: true, activo: u => u.startsWith('/interactuemos/mercado') },
      ] },
    ] },
    // la presentacion de RECUAPP, con los documentos y la biblioteca
    { nombre: 'Nosotros', items: [
      { t: 'Quiénes somos', r: '/quienes-somos', c: '#2F7D45', g: 'nosotros', activo: u => u.startsWith('/quienes-somos') },
    ] },
  ];

  /** solo con sesión: el espacio propio y, para administradores, el panel */
  readonly cuenta = computed<ItemNav[]>(() => {
    if (!this.session.isLoggedIn()) return [];
    const it: ItemNav[] = [{ t: 'Mi espacio', r: '/app', c: '#5C6B5F', g: 'key', activo: u => u.startsWith('/app') }];
    if (this.session.isAdmin()) it.push({ t: 'Administración', r: '/admin/dashboard', c: '#5C6B5F', g: 'shield', activo: u => u.startsWith('/admin') });
    return it;
  });

  /** el módulo muestra sus subsecciones si está abierto él o una de ellas */
  desplegado(m: ItemNav, u: string): boolean { return !!m.hijos?.length && (m.activo(u) || m.hijos.some(h => h.activo(u))); }

  /** panel plegado a riel de íconos: la vista gana el ancho (se recuerda en el navegador) */
  readonly plegado = signal(leerPlegado());

  alternarPlegado(): void {
    this.plegado.update(v => !v);
    try { localStorage.setItem(CLAVE_PLEGADO, this.plegado() ? '1' : '0'); } catch { /* sin almacenamiento */ }
  }

  /** móvil: panel de módulos desplegado bajo la barra superior */
  readonly menuAbierto = signal(false);
  alternarMenu(): void { this.menuAbierto.update(v => !v); }
  cerrarMenu(): void { this.menuAbierto.set(false); }

  /** el módulo abierto, para mostrarlo en la barra superior de móvil */
  readonly actual = computed<ItemNav | null>(() => {
    const u = this.url();
    const todos = [this.inicio, ...[this.mapa3d, ...this.grupos.flatMap(g => g.items)].flatMap(m => [...(m.hijos ?? []), m]), ...this.cuenta()];
    return todos.find(m => m.activo(u)) ?? null;
  });

  constructor() {
    // el ancho de la columna lo lee la rejilla de app.component (.shell)
    effect(() => document.documentElement.style.setProperty('--ancho-lado', this.plegado() ? '72px' : '264px'));

    // al navegar se cierra el panel de móvil
    effect(() => { this.url(); this.menuAbierto.set(false); });
  }
}
