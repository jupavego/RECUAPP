// Desarrollo. Completa con las claves de TU proyecto de Supabase
// (Dashboard → Project Settings → API). La anon key es pública por diseño:
// la seguridad real la dan las políticas RLS, nunca la ocultan las claves.
// NUNCA pongas aquí la service_role key.
export const environment = {
  production: false,
  supabaseUrl: 'https://fqgpfeyrjrgxknbpjkvf.supabase.co',
  supabaseAnonKey: 'sb_publishable_q6Uw2kOYKC1smmJtMJWAAQ_Nlu4nnpT',
  sentryDsn: '',          // vacío en desarrollo — Sentry solo activo en producción
  turnstileSiteKey: '',   // clave pública de Cloudflare Turnstile (vacío = sin captcha)
  googleMapsApiKey: 'AIzaSyBrCBVmykhzYNx8rtzEOefb-YCRowLuX4Y',   // la misma de producción (proyecto recuapp-516717); admite http://localhost:4200/*
  // true = el mapa 2D carga Google Maps solo al abrir la página; false = espera al botón "Cargar mapa" (cada carga se factura)
  // Mapa 2D: 'google' (principal) o 'libre' (MapLibre con teselas abiertas propias, alternativa sin Google ni facturación)
  mapa2d: 'google' as 'google' | 'libre',
  mapaGoogleAuto: false,
};
