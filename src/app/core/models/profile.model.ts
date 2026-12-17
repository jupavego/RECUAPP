// Para añadir roles: agrégalos aquí, en el enum SQL (supabase/migrations/001),
// en ROLE_ROUTES (auth.service.ts) y en la whitelist de handle_new_user().
import { Audiencia, Sexo } from './juego.model';

export type UserRole = 'user' | 'admin' | 'funcionario';

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string | null;
  avatar_url: string | null;
  phone: string | null;
  created_at: string;
  // gamificación (013)
  audiencia: Audiencia;
  dane: string | null;
  dependencia: string | null;
  sexo: Sexo | null;
  descripcion: string | null;
  etiquetas: string[];
  registro_completo: boolean;
  /** cuándo aceptó el aviso de privacidad con su cuenta (030); null si aún no */
  privacidad_aceptada_en?: string | null;
}
