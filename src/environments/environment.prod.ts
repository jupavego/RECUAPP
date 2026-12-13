// Producción. Mismas claves que environment.ts pero del proyecto productivo.
export const environment = {
  production: true,
  supabaseUrl: 'https://fqgpfeyrjrgxknbpjkvf.supabase.co',
  supabaseAnonKey: 'sb_publishable_q6Uw2kOYKC1smmJtMJWAAQ_Nlu4nnpT',
  sentryDsn: '',          // DSN de Sentry (opcional)
  turnstileSiteKey: '',   // site key de Cloudflare Turnstile (recomendado en producción)
  googleMapsApiKey: 'AIzaSyBrCBVmykhzYNx8rtzEOefb-YCRowLuX4Y',   // Maps JavaScript API (proyecto recuapp-516717, cuenta recuaapp@gmail.com) — solo recuaapp.com (y www), recuapp.vercel.app, recuaapp.pages.dev y localhost:4200
  // Mapa 2D: 'google' (principal) o 'libre' (MapLibre con teselas abiertas propias, alternativa sin Google ni facturación)
  mapa2d: 'google' as 'google' | 'libre',
  mapaGoogleAuto: true,   // en producción el mapa carga solo
};
