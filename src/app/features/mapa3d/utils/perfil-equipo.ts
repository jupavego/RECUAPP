/**
 * T47 · Presupuesto del mapa 3D según el equipo: tres perfiles que se eligen al abrir. `alto` y `medio` son los dos de antes
 * (escritorio y modo ligero de T15); `bajo` es para teléfonos de gama de entrada.
 *
 * Los umbrales de `bajo` NO están calibrados en teléfonos reales: salen de las especificaciones de los equipos y de medidas
 * emuladas (entregables/linea-base-mapas/t47-perfiles). `?perfil=alto|medio|bajo` los fuerza para calibrarlos a mano.
 */
export type NombrePerfil = 'alto' | 'medio' | 'bajo';

export interface PerfilEquipo {
  nombre: NombrePerfil;
  /** cargador de teselas (capas/teselas3d.ts): error en pantalla aceptado (px) y caché LRU en MB */
  errorTarget: number;
  minMB: number;
  maxMB: number;
  /** densidad de píxeles máxima del lienzo y si se pide el suavizado por hardware (null: según la densidad, como siempre) */
  ratioMax: number;
  suavizado: boolean | null;
  /** lado del mapa de sombras */
  sombra: number;
  /** ancho en píxeles del croquis que viste el terreno (la textura más grande de la escena) */
  anchoTextura: number;
  /** píxeles de desvío del terreno y de ampliación de la foto base antes de pedir más detalle (capas/terreno-niveles.ts) */
  terrenoPx: number;
  fotoPx: number;
  /** metros hasta los que las fachadas van detalladas (null: DISTANCIA_FACHADA) */
  distanciaFachada: number | null;
  /** autos y gente: uno de cada `factorTrafico` */
  factorTrafico: number;
  /** bosque: uno de cada `pasoBosque` árboles (solo con ?tiles=0; en teselas los árboles ya van horneados) */
  pasoBosque: number;
}

export const PERFILES: Record<NombrePerfil, PerfilEquipo> = {
  alto: {
    nombre: 'alto', errorTarget: 16, minMB: 160, maxMB: 256, ratioMax: 2, suavizado: null, sombra: 4096,
    anchoTextura: 3072, terrenoPx: 1, fotoPx: 1.6, distanciaFachada: null, factorTrafico: 1, pasoBosque: 1,
  },
  medio: {
    nombre: 'medio', errorTarget: 24, minMB: 64, maxMB: 112, ratioMax: 1.5, suavizado: null, sombra: 2048,
    anchoTextura: 3072, terrenoPx: 1.6, fotoPx: 2.4, distanciaFachada: 400, factorTrafico: 2, pasoBosque: 2,
  },
  bajo: {
    nombre: 'bajo', errorTarget: 32, minMB: 40, maxMB: 80, ratioMax: 1.25, suavizado: false, sombra: 1024,
    anchoTextura: 2048, terrenoPx: 2.4, fotoPx: 3.2, distanciaFachada: 250, factorTrafico: 4, pasoBosque: 3,
  },
};

export interface SenalesEquipo {
  /** `location.search` */
  consulta: string;
  /** `navigator.deviceMemory` en GB (solo Chromium; en los demás, undefined) */
  memoria?: number;
  /** puntero táctil */
  tactil: boolean;
  /** nombre de la GPU (WEBGL_debug_renderer_info) o '' */
  gpu: string;
  /** MAX_TEXTURE_SIZE, o 0 si no se supo */
  texturaMax: number;
  /** el navegador ya cerró el contexto WebGL en esta pestaña (casi siempre por falta de memoria) */
  contextoPerdido?: boolean;
}

/**
 * GPU de teléfonos de gama de entrada (o por software). Apple solo dice «Apple GPU»: queda en `medio` y, si no da abasto,
 * el ajuste en marcha baja la calidad.
 */
const GPU_MODESTA = /mali-(4\d\d|t\d{3}|g31|g51|g52)\b|adreno[^0-9]*([345]\d\d|61[0-2])\b|powervr (sgx|rogue ge8)|videocore|swiftshader|llvmpipe|basic render/i;

export function elegirPerfil(s: SenalesEquipo): NombrePerfil {
  const q = new URLSearchParams(s.consulta);
  const pedido = q.get('perfil');
  if (pedido === 'alto' || pedido === 'medio' || pedido === 'bajo') return pedido;
  if (q.get('ligero') === '1') return 'medio';
  if (q.get('ligero') === '0') return 'alto';
  if (s.contextoPerdido) return 'bajo';
  // equipo modesto, como en T15: ≤ 4 GB o táctil
  const ligero = (s.memoria !== undefined && s.memoria <= 4) || s.tactil;
  if (!ligero) return 'alto';
  const bajo = (s.memoria !== undefined && s.memoria <= 2) || (s.texturaMax > 0 && s.texturaMax <= 4096) || GPU_MODESTA.test(s.gpu);
  return bajo ? 'bajo' : 'medio';
}

/** Clave de sessionStorage: el contexto WebGL se perdió; al volver a cargar se abre en `bajo`. */
export const CLAVE_CONTEXTO_PERDIDO = 'mapa3d-contexto-perdido';

/** Nombre de la GPU y tamaño máximo de textura, con un contexto desechable que se suelta enseguida. */
function datosGpu(): { gpu: string; texturaMax: number } {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return { gpu: '', texturaMax: 0 };
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    const texturaMax = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 0;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return { gpu, texturaMax };
  } catch {
    return { gpu: '', texturaMax: 0 };
  }
}

export function detectarPerfil(): PerfilEquipo {
  if (typeof location === 'undefined' || typeof navigator === 'undefined') return PERFILES.alto;
  let contextoPerdido = false;
  try { contextoPerdido = sessionStorage.getItem(CLAVE_CONTEXTO_PERDIDO) === '1'; } catch { /* almacenamiento bloqueado */ }
  const senales: SenalesEquipo = {
    consulta: location.search,
    memoria: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
    tactil: matchMedia('(pointer: coarse)').matches,
    gpu: '', texturaMax: 0, contextoPerdido,
  };
  // la GPU solo decide entre medio y bajo: en los demás equipos no se crea el contexto de prueba
  if (elegirPerfil(senales) === 'medio') Object.assign(senales, datosGpu());
  return PERFILES[elegirPerfil(senales)];
}
