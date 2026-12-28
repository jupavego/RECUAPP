import { inject } from '@angular/core';
import { Router, Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { authGuard, publicOnlyGuard, registroCompletoGuard, roleGuard } from './core';
import { recorridoMatcher } from './core/recorrido';

/**
 * /responsables/:dep y /responsables/:dep/:seccion (productos, plan, actividades, equipo) en un solo
 * registro: así Angular reutiliza la ficha al cambiar de pestaña, sin volver a crearla.
 */
function fichaResponsable(seg: UrlSegment[]): UrlMatchResult | null {
  if (seg[0]?.path !== 'responsables' || (seg.length !== 2 && seg.length !== 3)) return null;
  const posParams: Record<string, UrlSegment> = { dep: seg[1] };
  if (seg[2]) posParams['seccion'] = seg[2];
  return { consumed: seg, posParams };
}

export const routes: Routes = [

  // ── Público ──────────────────────────────────────────────────────────────
  // El recorrido: una sola página con las secciones del menú en su orden (inicio, mapa 3D, plan, responsables,
  // mapa territorial y quiénes somos). Cada sección conserva su ruta; todas abren esta página en
  // su sección y, al desplazarse, la ruta cambia a la de la sección visible (core/recorrido.ts).
  {
    matcher: recorridoMatcher,
    loadComponent: () =>
      import('./features/inicio/pages/inicio/inicio.component').then(m => m.InicioComponent),
  },

  // ── Plan de desarrollo por entidad (público; piloto) ─────────────────────
  { path: 'responsables/pueblo', redirectTo: 'responsables', pathMatch: 'full' },
  {
    matcher: fichaResponsable,
    loadComponent: () =>
      import('./features/plan/pages/responsables/responsables.component').then(m => m.ResponsablesComponent),
  },
  // el organigrama ahora se abre en una ventana desde Responsables, en el plan; los enlaces viejos la abren
  {
    path: 'plan/:dane/organigrama',
    redirectTo: () => inject(Router).createUrlTree(['/plan'], { fragment: 'organigrama' }),
  },
  {
    path: 'plan/:dane',
    loadComponent: () =>
      import('./features/plan/pages/plan/plan.component').then(m => m.PlanComponent),
  },

  // ── Interactuemos: la portada de los módulos para participar (público para leer; escribir pide sesión) ──
  // Las rutas fijas (foros, actividades) van antes de /interactuemos/:foro para que no se lean como un foro.
  {
    path: 'interactuemos',
    loadComponent: () =>
      import('./features/interactuemos/pages/interactuemos/interactuemos.component').then(m => m.InteractuemosComponent),
  },
  {
    path: 'interactuemos/foros',
    loadComponent: () =>
      import('./features/interactuemos/pages/foros/foros.component').then(m => m.ForosComponent),
  },
  // actividades que publica cada secretaría (se crean desde su ficha en /responsables/:dep)
  {
    path: 'interactuemos/actividades',
    loadComponent: () =>
      import('./features/interactuemos/pages/actividades/actividades.component').then(m => m.ActividadesComponent),
  },
  // la ciudadanía propone; la secretaría valida desde su ficha (va antes de :id)
  {
    path: 'interactuemos/actividades/proponer',
    loadComponent: () =>
      import('./features/interactuemos/pages/proponer/proponer.component').then(m => m.ProponerComponent),
  },
  {
    path: 'interactuemos/actividades/:id',
    loadComponent: () =>
      import('./features/interactuemos/pages/actividad/actividad.component').then(m => m.ActividadComponent),
  },
  // encuentros que organiza la ciudadanía en los espacios públicos (024–025); el detalle usa /interactuemos/actividades/:id
  {
    path: 'interactuemos/espacios',
    loadComponent: () =>
      import('./features/interactuemos/pages/espacios/espacios.component').then(m => m.EspaciosComponent),
  },
  {
    path: 'interactuemos/espacios/nuevo',
    canActivate: [authGuard, registroCompletoGuard],
    loadComponent: () =>
      import('./features/interactuemos/pages/espacios/nuevo-encuentro.component').then(m => m.NuevoEncuentroComponent),
  },
  {
    path: 'interactuemos/espacios/mios',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/interactuemos/pages/espacios/mis-encuentros.component').then(m => m.MisEncuentrosComponent),
  },
  // Mercado Local: módulo en desarrollo (solo la página de anuncio, sin datos todavía)
  {
    path: 'interactuemos/mercado',
    loadComponent: () =>
      import('./features/interactuemos/pages/mercado/mercado.component').then(m => m.MercadoComponent),
  },
  {
    path: 'interactuemos/:foro',
    loadComponent: () =>
      import('./features/interactuemos/pages/foro/foro.component').then(m => m.ForoComponent),
  },
  {
    path: 'interactuemos/:foro/:hilo',
    loadComponent: () =>
      import('./features/interactuemos/pages/hilo/hilo.component').then(m => m.HiloComponent),
  },

  // ── Rutas viejas: documentos y biblioteca viven en Quiénes somos ──
  {
    path: 'documentos',
    redirectTo: () => inject(Router).createUrlTree(['/quienes-somos'], { fragment: 'documentos' }),
  },
  {
    path: 'biblioteca',
    redirectTo: () => inject(Router).createUrlTree(['/quienes-somos'], { fragment: 'biblioteca' }),
  },
  // el catálogo 3D es una subsección plegada de la biblioteca; la ruta vieja la abre
  {
    path: 'mapa3d/catalogo',
    redirectTo: () => inject(Router).createUrlTree(['/quienes-somos'], { fragment: 'catalogo' }),
  },

  // ── Área de usuario (cualquier rol logueado) ─────────────────────────────
  // Aquí viven las pantallas de tu app. 'items' es el CRUD de ejemplo.
  {
    path: 'app',
    canActivate: [authGuard, registroCompletoGuard],
    children: [
      {
        path: '',
        loadComponent: () =>
          import('./features/items/pages/items-list/items-list.component')
            .then(m => m.ItemsListComponent),
      },
    ],
  },

  // ── Perfil personal ──────────────────────────────────────────────────────
  {
    path: 'profile',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/client/pages/profile-edit/profile-edit.component')
        .then(m => m.ProfileEditComponent),
  },

  // ── Auth — layout propio, sin header global ──────────────────────────────
  {
    path: 'auth',
    loadComponent: () =>
      import('./layouts/auth-layout/auth-layout.component')
        .then(m => m.AuthLayoutComponent),
    children: [
      // Sin guard — Supabase establece sesión temporal con el token
      {
        path: 'reset-password',
        loadComponent: () =>
          import('./features/auth/pages/reset-password/reset-password.component')
            .then(m => m.ResetPasswordComponent),
      },
      // Callback de confirmación de email — también sin publicOnlyGuard
      {
        path: 'confirm',
        loadComponent: () =>
          import('./shared/pages/confirm/auth-confirm.component')
            .then(m => m.AuthConfirmComponent),
      },
      // «Completa tu registro»: el paso de gamificación después de crear la cuenta
      {
        path: 'completar',
        canActivate: [authGuard],
        loadComponent: () =>
          import('./features/auth/pages/completar/completar.component')
            .then(m => m.CompletarComponent),
      },
      // Rutas solo para no logueados
      {
        path: '',
        canActivate: [publicOnlyGuard],
        children: [
          {
            path: 'login',
            loadComponent: () =>
              import('./features/auth/pages/login/login.component')
                .then(m => m.LoginComponent),
          },
          {
            path: 'register',
            loadComponent: () =>
              import('./features/auth/pages/register/register.component')
                .then(m => m.RegisterComponent),
          },
          {
            path: 'recover',
            loadComponent: () =>
              import('./features/auth/pages/recover/recover.component')
                .then(m => m.RecoverComponent),
          },
        ],
      },
    ],
  },

  // ── Panel admin ──────────────────────────────────────────────────────────
  {
    path: 'admin',
    canActivate: [authGuard, roleGuard],
    data: { roles: ['admin'] },
    children: [
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/admin/pages/admin-dashboard/admin-dashboard.component')
            .then(m => m.AdminDashboardComponent),
      },
      {
        path: 'users',
        loadComponent: () =>
          import('./features/admin/pages/users-list/users-list.component')
            .then(m => m.UsersListComponent),
      },
      // todo lo que se capta de quien visita el sitio, con el mapa de Colombia por municipio
      {
        path: 'visitas',
        loadComponent: () =>
          import('./features/admin/pages/admin-visitas/admin-visitas.component')
            .then(m => m.AdminVisitasComponent),
      },
      // gamificación: catálogo de logros, puntos manuales e indicadores; bandeja de aportes
      {
        path: 'juego',
        loadComponent: () =>
          import('./features/admin/pages/admin-juego/admin-juego.component')
            .then(m => m.AdminJuegoComponent),
      },
      {
        path: 'encuentros',
        loadComponent: () =>
          import('./features/admin/pages/admin-encuentros/admin-encuentros.component')
            .then(m => m.AdminEncuentrosComponent),
      },
      {
        path: 'aportes',
        loadComponent: () =>
          import('./features/admin/pages/admin-aportes/admin-aportes.component')
            .then(m => m.AdminAportesComponent),
      },
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
    ],
  },

  // ── Legal ────────────────────────────────────────────────────────────────
  {
    path: 'security',
    loadComponent: () =>
      import('./shared/pages/security-disclosure/security-disclosure.component')
        .then(m => m.SecurityDisclosureComponent),
  },
  {
    path: 'privacidad',
    loadComponent: () =>
      import('./shared/pages/privacy/privacy.component')
        .then(m => m.PrivacyComponent),
  },

  // ── 404 ──────────────────────────────────────────────────────────────────
  {
    path: '**',
    loadComponent: () =>
      import('./shared/pages/not-found/not-found.component')
        .then(m => m.NotFoundComponent),
  },
];
