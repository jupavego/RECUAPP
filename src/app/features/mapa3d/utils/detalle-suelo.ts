/**
 * Prototipo: textura de detalle del suelo. La ortofoto ve a 10 m por píxel y de cerca queda lisa; esto le suma un
 * grano inventado (matas en lo verde, grano fino en tierra y urbano) que solo cambia el brillo, sin añadir objetos ni
 * cambiar el color medio. No baja nada: la textura se genera aquí. De lejos los mipmaps la llevan a su media y el
 * mapa queda igual que sin ella.
 */
import * as THREE from 'three';

const LADO = 256;

/** Ruido de valor que se repite sin costura: `celdas` divide a LADO. Sorteo con semilla, siempre el mismo dibujo. */
function ruido(celdas: number, semilla: number): Float32Array {
  let s = semilla >>> 0;
  const azar = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  const n = LADO / celdas;
  const red = Float32Array.from({ length: n * n }, azar);
  const out = new Float32Array(LADO * LADO);
  const suave = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < LADO; y++) {
    const j = Math.floor(y / celdas), v = suave(y / celdas - j);
    for (let x = 0; x < LADO; x++) {
      const i = Math.floor(x / celdas), u = suave(x / celdas - i);
      const de = (a: number, b: number) => red[(b % n) * n + (a % n)];
      const arriba = de(i, j) + (de(i + 1, j) - de(i, j)) * u;
      const abajo = de(i, j + 1) + (de(i + 1, j + 1) - de(i, j + 1)) * u;
      out[y * LADO + x] = arriba + (abajo - arriba) * v;
    }
  }
  return out;
}

/** R: grano fino (tierra, urbano). G: matas redondeadas con sombra entre ellas (vegetación). Media exacta 0,5. */
function texturaGrano(): THREE.DataTexture {
  const a = ruido(32, 7), b = ruido(16, 11), c = ruido(8, 13), d = ruido(4, 17);
  const m1 = ruido(16, 23), m2 = ruido(8, 29);
  const grano = new Float32Array(LADO * LADO), matas = new Float32Array(LADO * LADO);
  for (let k = 0; k < grano.length; k++) {
    grano[k] = a[k] * 0.3 + b[k] * 0.25 + c[k] * 0.25 + d[k] * 0.2;
    matas[k] = Math.abs(m1[k] - 0.5) * 1.3 + Math.abs(m2[k] - 0.5) * 0.7;
  }
  const datos = new Uint8Array(LADO * LADO * 2);
  [grano, matas].forEach((canal, c2) => {
    let suma = 0, max = 0;
    for (const v of canal) suma += v;
    const media = suma / canal.length;
    for (const v of canal) max = Math.max(max, Math.abs(v - media));
    for (let k = 0; k < canal.length; k++) datos[k * 2 + c2] = Math.round(127.5 + (canal[k] - media) / max * 127);
  });
  const t = new THREE.DataTexture(datos, LADO, LADO, THREE.RGFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/**
 * Engancha el detalle al material del terreno (se llama antes de la primera compilación). La fuerza queda en
 * material.userData['detalle'].value (0 = apagado). `?detalle=0|1` lo fuerza; sin él va apagado en modo ligero.
 */
export function ponerDetalleSuelo(material: THREE.MeshStandardMaterial, ligero: boolean): void {
  const pedido = new URLSearchParams(location.search).get('detalle');
  const fuerza = { value: pedido === '0' ? 0 : pedido === '1' || !ligero ? 1 : 0 };
  const textura = texturaGrano();
  material.userData['detalle'] = fuerza;
  material.addEventListener('dispose', () => textura.dispose());
  const antes = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    antes.call(material, shader, renderer);
    shader.uniforms['uGrano'] = { value: textura };
    shader.uniforms['uDetalle'] = fuerza;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGrano;\nuniform float uDetalle;')
      .replace('diffuseColor.rgb *= vCavidad;', `
          if (uDetalle > 0.0) {
            // qué hay en la foto (en lineal): verde = vegetación, rojizo = tierra o teja
            float verde = smoothstep(0.0, 0.04, diffuseColor.g - max(diffuseColor.r, diffuseColor.b));
            float rojizo = smoothstep(0.0, 0.06, diffuseColor.r - diffuseColor.g);
            vec2 g1 = texture2D(uGrano, vPos.xz / 96.0).rg - 0.5;
            vec2 g2 = texture2D(uGrano, mat2(0.8, 0.6, -0.6, 0.8) * vPos.xz / 17.0).rg - 0.5;
            // punto medio: en lo verde las matas van a tres cuartos con el grano fino (solas se veían como musgo)
            float liso = (g1.r + g2.r) * 0.6;
            float d = mix(liso, mix(liso, g1.g + g2.g * 0.7, 0.75), verde);
            float peso = 0.25 + 0.45 * verde + 0.18 * rojizo;
            diffuseColor.rgb *= 1.0 + d * peso * uDetalle;
          }
          diffuseColor.rgb *= vCavidad;`);
  };
}
