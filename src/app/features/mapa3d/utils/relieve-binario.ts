// T43 · Relieve del mapa 3D en binario: las mismas alturas de relieve-<id>.json (decímetros, sin perder nada) en menos de
// la mitad de bytes. El mismo código codifica (scripts/niveles_relieve.mjs) y decodifica (el mapa).
//
// Cada altura se predice con sus vecinas de la izquierda y de arriba (plano: a + b − c) y solo se guarda el error, en
// zigzag (0, −1, 1, −2 → 0, 1, 2, 3) y separando los bytes bajos de los altos, que así gzip aprieta mucho más. El gzip va
// dentro del archivo, como en los .bin de T9, porque Vercel no comprime application/octet-stream.
//
// Formato (antes del gzip): «RLV1» (4 bytes), largo de la cabecera (uint32 LE), cabecera JSON, bytes bajos, bytes altos.

export interface CabeceraRelieve {
  bbox: [number, number, number, number];
  nx: number;
  ny: number;
  min: number;
  max: number;
}

export interface RelieveBinario extends CabeceraRelieve {
  /** alturas en decímetros, fila 0 = norte */
  alturas: Int16Array;
}

const MARCA = 'RLV1';

/** Predicción plana de la celda (i, j) a partir de lo ya leído. */
function prediccion(h: Int16Array, nx: number, i: number, j: number): number {
  if (j === 0) return i === 0 ? 0 : h[i - 1];
  if (i === 0) return h[(j - 1) * nx];
  return h[j * nx + i - 1] + h[(j - 1) * nx + i] - h[(j - 1) * nx + i - 1];
}

/** Sin comprimir: quien escribe el archivo le aplica gzip. */
export function codificarRelieve(r: CabeceraRelieve, alturas: Int16Array): Uint8Array {
  const { bbox, nx, ny, min, max } = r, n = nx * ny;
  const cabecera = new TextEncoder().encode(JSON.stringify({ bbox, nx, ny, min, max }));
  const out = new Uint8Array(8 + cabecera.length + 2 * n);
  out.set(new TextEncoder().encode(MARCA));
  new DataView(out.buffer).setUint32(4, cabecera.length, true);
  out.set(cabecera, 8);
  const bajos = 8 + cabecera.length, altos = bajos + n;
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      // el error cabe en 16 bits con vuelta (módulo 65536): al leer se suma con la misma vuelta
      const d = ((alturas[k] - prediccion(alturas, nx, i, j)) << 16) >> 16;
      const z = ((d << 1) ^ (d >> 15)) & 0xffff;
      out[bajos + k] = z & 0xff;
      out[altos + k] = z >> 8;
    }
  }
  return out;
}

/** Recibe los bytes ya descomprimidos. Lanza si no es del formato. */
export function decodificarRelieve(datos: Uint8Array): RelieveBinario {
  if (new TextDecoder().decode(datos.subarray(0, 4)) !== MARCA) throw new Error('no es un relieve en binario');
  const largo = new DataView(datos.buffer, datos.byteOffset).getUint32(4, true);
  const cab = JSON.parse(new TextDecoder().decode(datos.subarray(8, 8 + largo))) as CabeceraRelieve;
  const { nx, ny } = cab, n = nx * ny, bajos = 8 + largo, altos = bajos + n;
  if (datos.length !== altos + n) throw new Error('el relieve en binario está incompleto');
  const alturas = new Int16Array(n);
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const k = j * nx + i, z = datos[bajos + k] | (datos[altos + k] << 8);
      alturas[k] = prediccion(alturas, nx, i, j) + ((z >>> 1) ^ -(z & 1));
    }
  }
  return { ...cab, alturas };
}
