// Producción. Mismas claves que environment.ts pero del proyecto productivo.
export const environment = {
  production: true,
  supabaseUrl: 'https://fqgpfeyrjrgxknbpjkvf.supabase.co',
  supabaseAnonKey: 'sb_publishable_q6Uw2kOYKC1smmJtMJWAAQ_Nlu4nnpT',
  sentryDsn: '',          // DSN de Sentry (opcional)
  turnstileSiteKey: '',   // site key de Cloudflare Turnstile (recomendado en producción)
  googleMapsApiKey: 'AIzaSyDZSmwahIUWDBQPwwTKcImp5FvL3FjhMLo',   // Maps JavaScript API (proyecto comeren) — solo https://recuapp.vercel.app/* y solo Maps JavaScript API
  mapaGoogleAuto: true,   // en producción el mapa carga solo
};
