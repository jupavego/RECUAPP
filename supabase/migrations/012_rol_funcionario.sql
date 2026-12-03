-- ============================================================
-- 012_rol_funcionario.sql
-- Gamificación, fase 1 (docs/gamificacion/fase-1.md) · paso 1 de 5.
-- Rol nuevo para el personal de las alcaldías. Va solo en su propio script: Postgres no deja usar un
-- valor de enum en la misma transacción en que se crea, y la 013 ya lo usa.
-- Solo un admin puede asignarlo (trigger protect_profile_role de la 002).
-- En el frontend: UserRole en core/models/profile.model.ts y ROLE_ROUTES en core/services/auth.service.ts.
-- ============================================================

ALTER TYPE public.user_role ADD VALUE IF NOT EXISTS 'funcionario';
