import { inject } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { UserRole } from '../models/profile.model';
import { SessionService } from '../services/session.service';
import { waitForInit } from './auth.guard';

// Uso: canActivate: [authGuard, roleGuard], data: { roles: ['admin'] }
// Angular arranca los guards a la vez: sin esperar al perfil, al abrir /admin/... directamente
// el rol aún es null y redirigía a «/».
export const roleGuard: CanActivateFn = async (route: ActivatedRouteSnapshot) => {
  const session      = inject(SessionService);
  const auth         = inject(AuthService);
  const router       = inject(Router);
  const allowedRoles = (route.data['roles'] ?? []) as UserRole[];

  if (allowedRoles.length === 0) return true;

  await waitForInit(session);

  if (session.hasAnyRole(allowedRoles)) return true;

  // Redirige a su área usando AuthService como fuente única de verdad
  return router.createUrlTree([auth.getRouteForRole(session.role() ?? '')]);
};