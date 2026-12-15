import * as THREE from 'three';
import { ESCALA_ACTIVOS } from '../escala';
import { patrimonio } from './patrimonio';
import { CONCRETO, Ensamble, type ModeladorCategoria, type Modelo, TEJA, VERDE, VIDRIO } from './ensamble';

/* T19a · Turismo y sitios urbanos: peaje, catedral, parque principal, plaza de mercado, centro comercial, parqueaderos, central de transporte e iglesias.
 * T19b: los modelos de lugares singulares van en `especiales` y solo los lleva el punto al que se los pide sitios-<municipio>.json. Los modelos son los de siempre, movidos sin cambios desde utils/equipamientos.ts. */

/**
 * Peaje El Trapiche (Autopista Norte, Ruta 62, km 25): plaza de cobro en las dos calzadas, con separador central. El eje x va a lo
 * largo de la vía: por el lado +z se va hacia el noreste (avanza hacia +x) y por el −z hacia el suroeste (hacia −x); z va a lo ancho.
 * La plaza se ensancha desde el ancho de la autopista hasta los carriles de cobro, con islas de concreto, casetas, talanqueras,
 * semáforos de carril sobre la marquesina, bandas sonoras y pórticos de aviso. Carriles, casetas y marquesina van a la escala de
 * los vehículos (ESCALA_ACTIVOS) para que los camiones de la simulación quepan y pasen por debajo.
 */
function peaje(e: Ensamble): Modelo {
  const K = ESCALA_ACTIVOS, L = 96, CARRIL = 4.6, ISLA = 2, CARRILES = 4, MED = 3, VIA = 17;   // VIA: media autopista donde empieza el ensanche
  const lado = CARRILES * CARRIL + (CARRILES + 1) * ISLA, W = MED + 2 * lado, H = 6 * K;          // H: gálibo de la marquesina
  const ASF = '#3e4146', LINEA = '#f1f5f9', AMARILLO = '#facc15', NEGRO = '#111827', CONC = '#d9d5cc', BLANCO = '#f3f4f6';
  const AZUL_VIA = '#1e4f91', VERDE_AVISO = '#166534', ROJO_T = '#dc2626', VERDE_LUZ = '#22c55e';
  // plaza pavimentada: del ancho de la autopista se abre en ~22 m al ancho de los carriles de cobro; un faldón la baja al terreno
  const plaza: [number, number][] = [[-L / 2, -VIA], [-24, -W / 2], [24, -W / 2], [L / 2, -VIA], [L / 2, VIA], [24, W / 2], [-24, W / 2], [-L / 2, VIA]];
  const contorno = plaza.map(([x, z]) => new THREE.Vector2(x, -z));
  e.piezas.push({ g: new THREE.ExtrudeGeometry(new THREE.Shape(contorno), { depth: 1.7, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -1.5, 0), color: ASF });
  e.caja(L, 0.5, MED, CONC, 0, 0.2, 0).caja(L, 0.12, 0.3, AMARILLO, 0, 0.7, 0);                     // separador central
  for (const s of [1, -1]) {
    const isla = (k: number) => s * (MED / 2 + ISLA / 2 + k * (CARRIL + ISLA)), carril = (k: number) => s * (MED / 2 + ISLA + k * (CARRIL + ISLA) + CARRIL / 2);
    for (let k = 0; k <= CARRILES; k++) {
      const z = isla(k);
      e.caja(18, 0.3, ISLA, CONC, 0, 0.2, z);
      for (const x of [-9.6, 9.6]) e.caja(1.2, 0.9 * K, ISLA * 0.9, AMARILLO, x, 0.2, z).caja(1.25, 0.22 * K, ISLA * 0.92, NEGRO, x, 0.2 + 0.45 * K, z);
      // líneas de carril en la aproximación y la salida
      if (k > 0 && k < CARRILES) for (const x of [-17, 17]) e.caja(13, 0.04, 0.2, LINEA, x, 0.2, z);
      if (k === CARRILES) continue;
      // caseta de cobro a la izquierda de cada carril, con su ventanilla y techo; columna de la marquesina en las islas pares
      e.caja(3.2, 2.4 * K, 1.6, BLANCO, 0, 0.5, z).caja(3.3, 0.8 * K, 1.7, VIDRIO, 0, 0.5 + 1.1 * K, z).caja(3.8, 0.25, 2.1, AZUL_VIA, 0, 0.5 + 2.4 * K, z);
      if (k % 2 === 0) for (const x of [-5.5, 5.5]) e.cil(0.35, 0.35, H, '#9ca3af', x, 0.5, z, 8);
      // talanquera a la salida de la caseta (poste amarillo y brazo rojo y blanco sobre el carril)
      const xb = s * 3.4, zc = carril(k);
      e.caja(0.45, 1.1 * K, 0.45, AMARILLO, xb, 0.5, z).caja(0.22, 0.22, CARRIL - 0.4, ROJO_T, xb, 0.5 + K, zc);
      for (const f of [-0.25, 0.25]) e.caja(0.24, 0.24, 0.6, LINEA, xb, 0.5 + K - 0.01, zc + f * CARRIL);
      // semáforo del carril en el borde de la marquesina que mira a quien llega
      e.caja(0.2, 1.1, 1.1, VERDE_LUZ, -s * 8.4, H - 1.6, zc);
    }
    // bandas sonoras amarillas antes de la plaza y pórtico de aviso de peaje sobre la aproximación
    for (const x of [-28, -31, -34]) e.caja(0.6, 0.05, lado - 2 * ISLA, AMARILLO, s * x, 0.2, s * (MED / 2 + lado / 2));
    const xp = -s * 44, ancho = VIA - MED / 2;
    for (const z of [MED / 2 + 0.6, VIA - 0.4]) e.cil(0.3, 0.3, 6.4 * K, '#9ca3af', xp, 0.2, s * z, 8);
    e.caja(0.35, 2.6 * K, ancho - 1.4, VERDE_AVISO, xp, 5.2 * K, s * (MED / 2 + ancho / 2)).caja(0.4, 0.5 * K, ancho - 4, LINEA, xp, 6.4 * K, s * (MED / 2 + ancho / 2));
  }
  // marquesina blanca de lado a lado con franja azul en sus dos frentes (el aviso «PEAJE EL TRAPICHE»)
  e.caja(16, 1.2, W + 2, BLANCO, 0, H, 0);
  for (const x of [-8.2, 8.2]) e.caja(0.4, 2, W + 2, AZUL_VIA, x, H - 0.4, 0).caja(0.45, 0.5, 18, LINEA, x, H + 0.35, 0);
  // oficina de la concesión y su parqueadero, por fuera de la plaza del lado sureste
  e.caja(16, 0.2, 12, '#8e959c', -36, 0.2, W / 2 - 4).caja(12, 3.4 * K * 0.75, 7, BLANCO, -38, 0.4, W / 2 - 3)
    .caja(12.6, 0.4, 7.6, AZUL_VIA, -38, 0.4 + 3.4 * K * 0.75, W / 2 - 3).caja(10, 1.6, 0.3, VIDRIO, -38, 1.6, W / 2 - 6.6);
  for (const x of [-46, 24, 46]) for (const z of [-W / 2 + 1, W / 2 - 1]) if (!(x === -46 && z > 0)) e.cil(0.15, 0.2, 7 * K, '#9ca3af', x, 0.2, z, 6).caja(2.4, 0.3, 0.6, '#e5e7eb', x, 7 * K, z - Math.sign(z) * 1);
  return { piezas: e.piezas, radio: L / 2, losa: [L, W], huella: [L, W], sobreVia: true, plaza };
}

/** Sitios de interés: iglesia, kiosco de parque, mirador, pabellón de mercado o cabaña con estanque, según de qué se trate. */
function turismo(e: Ensamble, texto: string, rnd: () => number): Modelo {
  if (/arqueol|petrogl/.test(texto)) return patrimonio(e, 'sitio arqueológico', rnd);
  if (/religios|se[ñn]or|iglesia/.test(texto)) {
    const mayor = /catedral/.test(texto);
    e.caja(14, 10, 30, '#efe6d6', 0, 0, 4)
      .dosAguas(16, 5.5, 31, TEJA, 0, 10, 4)
      .caja(8, 22, 8, '#efe6d6', 0, 0, -15)
      .caja(8.8, 1, 8.8, '#d9c9ae', 0, 15, -15)
      .caja(4, 4, 0.3, '#2b2f36', 0, 16, -19.1).caja(0.3, 4, 4, '#2b2f36', 4.1, 16, -15).caja(0.3, 4, 4, '#2b2f36', -4.1, 16, -15)
      .cuatroAguas(9.5, 10, 9.5, '#8b3a1f', 0, 20, -15)
      .caja(0.4, 3.6, 0.4, '#e5e7eb', 0, 29, -15).caja(2, 0.4, 0.4, '#e5e7eb', 0, 31, -15)
      .caja(3.6, 5.6, 0.4, '#5b3a29', 0, 0, -19.2)
      .caja(5, 0.4, 2.4, '#d9c9ae', 0, 0, -20.4).caja(10, 0.2, 14, CONCRETO, 0, 0, -26)
      .caja(1.8, 3.2, 0.3, VIDRIO, 7.1, 3.5, 4).caja(1.8, 3.2, 0.3, VIDRIO, -7.1, 3.5, 4)
      .arbol(-14, -24, 9).arbol(14, -24, 9);
    return { piezas: e.piezas, radio: mayor ? 32 : 28, losa: [26, 50] };
  }
  if (/parque|espacio p[uú]blico|encuentro/.test(texto)) {
    e.cil(8, 8.4, 0.5, CONCRETO, 0, 0, 0, 8);
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      e.cil(0.25, 0.25, 4.2, '#f5ecd9', Math.cos(a) * 6.8, 0.5, Math.sin(a) * 6.8, 6);
    }
    e.cono(9.6, 3.4, VERDE, 0, 4.7, 0, 8).cil(0.2, 0.2, 2, '#e5e7eb', 0, 8, 0, 6)
      .cil(2.4, 2.6, 0.8, '#9ca3af', 15, 0, 6, 16).cil(2, 2, 0.5, '#7fc4e3', 15, 0.5, 6, 16).cil(0.4, 0.4, 2, '#cbd5e1', 15, 0.5, 6, 8)
      .caja(2.4, 0.5, 0.8, '#7c5a3a', 8, 0, 14).caja(2.4, 0.5, 0.8, '#7c5a3a', -6, 0, 14)
      .arbol(-14, -4, 9).arbol(-12, 8, 8).arbol(18, -8, 9).arbol(8, -14, 8);
    return { piezas: e.piezas, radio: 24, losa: [34, 34] };
  }
  if (/mercado|educaci[oó]n/.test(texto)) {
    const colores = ['#dc2626', '#f59e0b', '#16a34a', '#2563eb'];
    e.caja(30, 0.4, 18, CONCRETO, 0, 0, 0);
    for (const [x, z] of [[-14, -8], [14, -8], [-14, 8], [14, 8], [0, -8], [0, 8]]) e.cil(0.3, 0.3, 5, '#6b7280', x, 0.4, z, 6);
    e.dosAguas(20, 3, 31, VERDE, 0, 5.4, 0, Math.PI / 2);
    colores.forEach((c, k) => e.caja(5, 1.3, 2.4, c, -10.5 + k * 7, 0.4, -4).caja(5.4, 0.2, 3, '#fff', -10.5 + k * 7, 2.6, -4));
    e.caja(24, 0.8, 0.3, '#fff', 0, 3.4, 9.2).arbol(-19, 12, 8).arbol(19, 12, 8);
    return { piezas: e.piezas, radio: 24, losa: [34, 24] };
  }
  if (/truchera|pesca/.test(texto)) {
    e.caja(9, 3.4, 7, '#a9763f', 0, 0, -6).dosAguas(10, 2.8, 9.4, TEJA, 0, 3.4, -6, Math.PI / 2)
      .caja(1.6, 2.4, 0.3, '#5b3a29', 2, 0, -2.4).caja(2.4, 1.2, 0.3, VIDRIO, -2.4, 1.2, -2.4)
      .oval(11, 7, 0.4, '#4aa3c7', 0, 0, 10).oval(11.8, 7.8, 0.2, '#9a8f7a', 0, 0, 10, 0.92)
      .caja(1.4, 0.3, 8, '#7c5a3a', 6, 0.4, 9).arbol(-12, -4, 8).arbol(12, -8, 8);
    return { piezas: e.piezas, radio: 20, losa: [28, 26] };
  }
  // mirador: torre de madera con cabina cubierta, para cascadas, cuevas, rutas y atractivos naturales
  e.cil(0.3, 0.3, 11, '#7c5a3a', -3, 0, -3, 6).cil(0.3, 0.3, 11, '#7c5a3a', 3, 0, -3, 6).cil(0.3, 0.3, 11, '#7c5a3a', -3, 0, 3, 6).cil(0.3, 0.3, 11, '#7c5a3a', 3, 0, 3, 6)
    .caja(6.6, 0.4, 0.3, '#7c5a3a', 0, 3, 3).caja(6.6, 0.4, 0.3, '#7c5a3a', 0, 3, -3).caja(0.3, 0.4, 6.6, '#7c5a3a', 3, 3, 0).caja(0.3, 0.4, 6.6, '#7c5a3a', -3, 3, 0)
    .caja(7.6, 0.5, 7.6, '#a9763f', 0, 10.5, 0)
    .caja(7.6, 1, 0.2, '#a9763f', 0, 11, 3.7).caja(7.6, 1, 0.2, '#a9763f', 0, 11, -3.7).caja(0.2, 1, 7.6, '#a9763f', 3.7, 11, 0).caja(0.2, 1, 7.6, '#a9763f', -3.7, 11, 0)
    .cuatroAguas(9.6, 3.2, 9.6, VERDE, 0, 14.2, 0)
    .caja(7, 0.4, 1.4, '#a9763f', 0, 5, 4.6).mastil(5, 4.2, -4.2, VERDE).arbol(-9, 6, 9).arbol(9, 4, 8)
    .monticulo(8, 2.4, '#7a8b5a', 0, 0, 0);
  return { piezas: e.piezas, radio: 14 };
}

/**
 * Catedral Nuestra Señora del Rosario de Girardota, a la medida de su huella en el catastro (24 × 59 m). La fachada, con las gradas del
 * atrio, da hacia −z (el parque principal). Como en la real, la fachada tiene tres cuerpos: al centro la torre del reloj, con la portada
 * mayor, dos ventanas altas, el reloj, el campanario y el remate verde de cobre; a cada lado el frente más bajo de una nave lateral, con su
 * portada en arco, su rosetón y el remate inclinado que sube hacia la torre. Todo el ladrillo lleva el patrón de ladrillo a la vista.
 */
function catedral(e: Ensamble): Modelo {
  const ladrillo = '#b0654a', claro = '#e3d3b4', oscuro = '#3b2a1f', cobre = '#6aa38f';
  const disco = (r: number, color: string, x: number, y: number, z: number) =>
    e.piezas.push({ g: new THREE.CylinderGeometry(r, r, 0.3, 18).rotateX(Math.PI / 2).translate(x, y, z), color });
  /** portada en arco de medio punto: marco claro y vano oscuro, con la cara en `z` */
  const portada = (x: number, ancho: number, alto: number, z: number) => {
    e.caja(ancho + 1, alto, 0.4, claro, x, 0, z).caja(ancho, alto - 0.4, 0.5, oscuro, x, 0, z - 0.1);
    disco(ancho / 2 + 0.5, claro, x, alto, z);
    disco(ancho / 2, oscuro, x, alto, z - 0.1);
  };
  // nave central con naves laterales más bajas, techos de teja
  e.caja(15, 13, 52, ladrillo, 0, 0, 3.5).dosAguas(16.6, 6.2, 52, TEJA, 0, 13, 3.5);
  for (const s of [-1, 1]) {
    e.caja(4.6, 8, 52, ladrillo, s * 9.9, 0, 3.5).dosAguas(5, 1.8, 52, TEJA, s * 9.9, 8, 3.5);
    for (let k = 0; k < 6; k++) e.caja(0.3, 3.4, 1.4, oscuro, s * 12.25, 2.6, -14 + k * 8);
  }
  // frentes de las dos naves laterales (x = ±8,7): cuerpo, remate inclinado que sube hacia la torre, cornisa, portada y rosetón
  const FZ = -28.5;                                                     // cara de los frentes laterales
  for (const s of [-1, 1]) {
    const x = s * 8.7;
    e.caja(7, 13, 6, ladrillo, x, 0, -25.5).caja(7.6, 0.5, 6.6, claro, x, 12.8, -25.5);
    // lo alto del remate (4,2 m) queda junto a la torre y lo bajo (0,6 m) hacia afuera
    const remate = new THREE.Shape([new THREE.Vector2(-3.5, 0), new THREE.Vector2(3.5, 0),
      new THREE.Vector2(3.5, s > 0 ? 0.6 : 4.2), new THREE.Vector2(-3.5, s > 0 ? 4.2 : 0.6)]);
    const g = new THREE.ExtrudeGeometry(remate, { depth: 6, bevelEnabled: false }).translate(x, 13.3, -28.5);
    e.piezas.push({ g, color: ladrillo });
    e.caja(0.8, 14, 0.8, ladrillo, s * 12, 0, FZ + 0.2).caja(1, 1.8, 1, ladrillo, s * 12, 14, FZ + 0.2)   // contrafuerte de la esquina con pináculo
      .cuatroAguas(1.2, 1.6, 1.2, ladrillo, s * 12, 15.8, FZ + 0.2);
    portada(x, 2.6, 5, FZ - 0.1);
    disco(1.6, claro, x, 9.4, FZ - 0.1);
    disco(1.15, oscuro, x, 9.4, FZ - 0.2);
  }
  // torre del reloj al centro de la fachada: fuste, gablete sobre la portada mayor, ventanas altas, reloj y cornisa
  const TZ = -25.6, TF = TZ - 3.5;                                      // centro y cara de la torre
  e.caja(10.4, 31, 7, ladrillo, 0, 0, TZ).caja(11, 0.6, 7.6, claro, 0, 22, TZ);
  portada(0, 3.4, 6.4, TF - 0.1);
  e.dosAguas(6.6, 2.4, 0.8, ladrillo, 0, 8.6, TF - 0.3).caja(6.8, 0.3, 1, claro, 0, 8.4, TF - 0.3);
  for (const x of [-1.4, 1.4]) e.caja(1.4, 4.6, 0.3, oscuro, x, 12.4, TF - 0.1);
  for (const x of [-4.9, 4.9]) e.caja(0.6, 31, 0.6, ladrillo, x, 0, TF - 0.2);            // pilastras de las esquinas de la torre
  disco(1.9, claro, 0, 26.6, TF - 0.1);
  disco(1.6, '#f5f5f4', 0, 26.6, TF - 0.2);
  // campanario con dos arcos por cara, pináculos en las esquinas, pirámide verde y cruz
  e.caja(8.6, 7, 6.2, ladrillo, 0, 31, TZ).caja(9.6, 0.5, 7.2, claro, 0, 38, TZ)
    .cuatroAguas(8.6, 10, 6.6, cobre, 0, 38.5, TZ)
    .cil(0.2, 0.2, 3, '#d4d4d8', 0, 48.5, TZ, 6).caja(1.6, 0.3, 0.3, '#d4d4d8', 0, 50.3, TZ);
  for (const x of [-1.8, 1.8]) for (const z of [TZ - 3.15, TZ + 3.15]) e.caja(1.6, 4, 0.3, oscuro, x, 31.8, z);
  for (const x of [-4.35, 4.35]) e.caja(0.3, 4, 1.6, oscuro, x, 31.8, TZ);
  for (const x of [-4.7, 4.7]) for (const z of [TZ - 3.4, TZ + 3.4]) e.caja(1, 2.4, 1, ladrillo, x, 38.5, z).cuatroAguas(1.2, 1.6, 1.2, ladrillo, x, 40.9, z);
  // gradas del atrio, que bajan hasta la plaza
  for (let k = 0; k < 4; k++) e.caja(30, 3 - 0.25 * k - 0.15, 1, '#c8b99c', 0, -3, -30.2 - k);
  for (const p of e.piezas) if (p.color === ladrillo) p.ladrillo = true;
  return { piezas: e.piezas, radio: 34, losa: [26, 62], huella: [26, 62] };
}

/**
 * Centro comercial de la manzana del parque: un volumen de dos pisos con cubierta plana blanca y antepecho, vitrinas corridas en la planta baja,
 * franja de ventanas arriba, marquesina de acceso sobre la carrera (−z), aviso, y equipos de aire y escalera en la azotea.
 */
function centroComercial(e: Ensamble, [W, D]: [number, number]): Modelo {
  const MURO = '#e9e6df', ANTEPECHO = '#f5f5f4', OSCURO = '#2b2f36';
  e.caja(W, 0.2, D, '#b9bcc0', 0, 0, 0);
  e.caja(W - 2, 13, D - 2, MURO, 0, 0.2, 0);                                                  // dos pisos (exagerados como el resto de edificios)
  e.caja(W - 1.2, 0.9, D - 1.2, ANTEPECHO, 0, 13.2, 0);                                       // cubierta plana blanca con antepecho
  e.caja(W - 4, 0.15, D - 4, '#fafafa', 0, 14.1, 0);
  for (let k = 0; k < 8; k++) {                                                               // vitrinas de la planta baja y ventanas del segundo piso
    const x = -W / 2 + 4 + k * ((W - 8) / 7);
    e.caja(4, 4.2, 0.3, VIDRIO, x, 0.8, -D / 2 + 0.05).caja(4, 3.2, 0.3, VIDRIO, x, 7.6, -D / 2 + 0.05);
    e.caja(4.4, 0.7, 0.9, ['#dc2626', '#2563eb', '#f59e0b', '#16a34a'][k % 4], x, 5.2, -D / 2 - 0.3);   // rótulos de los locales
  }
  for (let k = 0; k < 5; k++) e.caja(0.3, 3.2, 4, VIDRIO, W / 2 - 0.9, 7.6, -D / 2 + 5 + k * 6);
  e.caja(10, 0.5, 4.5, OSCURO, 0, 5.8, -D / 2 - 2.2);                                         // marquesina de acceso
  for (const x of [-4.4, 4.4]) e.cil(0.25, 0.25, 5.6, '#6b7280', x, 0.2, -D / 2 - 4, 6);
  e.caja(14, 2.2, 0.5, '#2563eb', 0, 15.2, -D / 2 + 1.2);                                     // aviso en la azotea
  e.caja(5, 2.4, 4, '#cbd5e1', -W / 4, 14.2, 4).caja(4, 2, 3, '#cbd5e1', W / 4, 14.2, -3).caja(3, 3.2, 3, MURO, W / 2 - 5, 14.2, D / 2 - 5);   // aire acondicionado y salida de escalera
  return { piezas: e.piezas, radio: Math.max(W, D) / 2, losa: [W, D], huella: [W, D] };
}

/**
 * Parqueadero público a cielo abierto (el Santa Ana de la carrera 16): lote asfaltado con bahías en dos hileras a los lados de un pasillo
 * central, autos estacionados a la escala de los del tráfico, portón con cerca amarilla y negra y aviso amarillo sobre la carrera 16 (−z).
 */
function parqueaderoPublico(e: Ensamble, [W, D]: [number, number], rnd: () => number): Modelo {
  const COLORES = ['#e5e7eb', '#9ca3af', '#1f2937', '#b91c1c', '#1d4ed8', '#f1f5f9', '#6b7280', '#a16207'];
  e.caja(W, 0.12, D, '#5f656d', 0, 0, 0);
  const L = 4.5 * ESCALA_ACTIVOS, A = 1.9 * ESCALA_ACTIVOS;
  const auto = (x: number, z: number, color: string, giro: number): void => {
    const c = (lx: number, ly: number, lz: number, w: number, h: number, d: number, col: string): void => {
      const gx = x + lx * Math.cos(giro) + lz * Math.sin(giro), gz = z - lx * Math.sin(giro) + lz * Math.cos(giro);
      e.piezas.push({ g: new THREE.BoxGeometry(w, h, d).rotateY(giro).translate(gx, ly + h / 2, gz), color: col });
    };
    c(0, 0.5, 0, L, 1.6, A, color);
    c(-0.4, 2.1, 0, L * 0.5, 1.4, A * 0.92, VIDRIO);
    c(-0.4, 3.5, 0, L * 0.46, 0.15, A * 0.9, color);
  };
  const filas = [-D / 2 + 9, D / 2 - 9], porFila = Math.floor((W - 8) / (A + 0.9));
  for (const z of filas) for (let k = 0; k < porFila; k++) {
    const x = -W / 2 + 5 + k * (A + 0.9);
    e.caja(0.2, 0.15, L + 0.6, '#e5e7eb', x + (A + 0.9) / 2, 0.12, z);
    if (rnd() < 0.66) auto(x, z, COLORES[Math.floor(rnd() * COLORES.length)], Math.PI / 2 + (rnd() - 0.5) * 0.06);
  }
  for (let k = 0; k < 6; k++) if (rnd() < 0.7) auto(-W / 2 + 7 + k * 8, 0, COLORES[Math.floor(rnd() * COLORES.length)], rnd() < 0.5 ? 0 : Math.PI);
  for (let k = -3; k <= 3; k++) if (k) e.caja(0.5, 1.4, 0.5, k % 2 ? '#facc15' : '#1f2937', k * 3.6, 0.12, -D / 2 + 0.6);    // cerca amarilla y negra
  e.caja(0.6, 5.2, 0.6, '#facc15', -3.2, 0.12, -D / 2 + 0.4).caja(0.6, 5.2, 0.6, '#facc15', 3.2, 0.12, -D / 2 + 0.4);   // postes del portón
  e.caja(16, 3.4, 0.4, '#facc15', 0, 5.4, -D / 2 + 0.3).caja(13, 1.2, 0.5, '#1f2937', 0, 6.6, -D / 2 + 0.3);           // aviso
  e.caja(4, 3, 3, '#e5e7eb', W / 2 - 4, 0.12, -D / 2 + 4).caja(4.4, 0.3, 3.4, '#8b3a1f', W / 2 - 4, 3.12, -D / 2 + 4);   // caseta del cuidandero
  return { piezas: e.piezas, radio: Math.max(W, D) / 2, losa: [W, D], huella: [W, D] };
}

/** Colores de la carrocería de los camperos veredales (el rojo con techo blanco es el de las rutas de Girardota). */
export const COLORES_RURALES = ['#b91c1c', '#b91c1c', '#b91c1c', '#1d4ed8', '#15803d', '#c2410c', '#a16207'];

/**
 * Plaza de mercado de Girardota: la manzana entre la carrera 16, la calle 6 y la calle 5B (62 × 58 m). Ala blanca de locales de cubierta
 * plana a lo largo de la carrera 16 (−z), galpón central de lámina acanalada sobre columnas con los puestos abiertos, y el edificio
 * grande de cubierta gris hacia la calle 6 (+z, −x).
 */
function plazaMercado(e: Ensamble): Modelo {
  const W = 62, D = 58, GRIS = '#9aa3ad', BLANCO = '#e8ebee';
  e.caja(W, 0.2, D, '#b8bcc2', 0, 0, 0);
  e.caja(W - 4, 8.5, 15, BLANCO, 0, 0.2, -D / 2 + 9).caja(W - 3.4, 0.6, 15.6, '#cfd4d9', 0, 8.7, -D / 2 + 9);       // ala de locales sobre la carrera 16
  for (let k = 0; k < 7; k++) e.caja(5.6, 3.4, 0.3, VIDRIO, -24 + k * 8, 1.2, -D / 2 + 1.4).caja(5.8, 0.5, 1.6, ['#dc2626', '#f59e0b', '#16a34a', '#2563eb'][k % 4], -24 + k * 8, 4.8, -D / 2 + 1.9);
  e.caja(25, 11, 26, '#c7ccd2', -17, 0.2, 14).caja(25.6, 0.7, 26.6, '#aeb4bb', -17, 11.2, 14);                       // edificio grande de cubierta gris
  e.caja(0.3, 3, 20, VIDRIO, -4.3, 2, 14).caja(8, 2.2, 0.3, '#2b2f36', -17, 0.2, 27.2);
  const px = 16, pz = 6;                                                                                            // galpón central abierto
  for (const x of [-12, -4, 4, 12]) for (const z of [-9, 9]) e.cil(0.28, 0.28, 5.6, '#6b7280', px + x, 0.2, pz + z, 6);
  e.dosAguas(31, 3.6, 22, GRIS, px, 5.6, pz, Math.PI / 2);
  ['#dc2626', '#f59e0b', '#16a34a', '#2563eb', '#dc2626', '#f59e0b', '#16a34a', '#2563eb'].forEach((c, k) => {      // puestos con toldo
    const x = px - 11 + (k % 4) * 7.4, z = pz - 5 + Math.floor(k / 4) * 10;
    e.caja(5.4, 1.1, 2.2, '#e5e7eb', x, 0.2, z).caja(5.8, 0.2, 2.8, c, x, 2.7, z);
  });
  e.caja(14, 0.8, 0.4, '#fff', -17, 12.3, 27).caja(2.4, 1.2, 8, '#f1f5f9', 26, 0.2, -4);
  return { piezas: e.piezas, radio: 36, losa: [W, D], huella: [W, D] };
}

/** Un campero veredal estacionado (caja simplificada del FJ): carrocería de color, techo blanco, vidrios y parrilla de techo. Mira hacia +x. */
function jeepVeredal(e: Ensamble, x: number, z: number, color: string, giro = 0): void {
  const c = Math.cos(giro), s = Math.sin(giro);
  const r = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
  const pieza = (w: number, h: number, d: number, col: string, lx: number, y: number, lz: number): void => {
    const [wx, wz] = r(lx, lz);
    const g = new THREE.BoxGeometry(w, h, d).rotateY(giro).translate(wx, y + h / 2, wz);
    e.piezas.push({ g, color: col });
  };
  pieza(7.5, 1.8, 3.2, color, 0, 0.7, 0);
  pieza(2.4, 0.3, 3.2, color, 2.6, 2.5, 0);
  pieza(5.2, 1.7, 3.0, VIDRIO, -0.8, 2.5, 0);
  pieza(5.8, 0.25, 3.2, '#f1f5f9', -0.8, 4.2, 0);
  pieza(0.2, 0.9, 2.6, '#2b2f36', 3.8, 1.0, 0);
  for (const dx of [-2.4, 2.4]) for (const dz of [-1.6, 1.6]) pieza(1.0, 1.0, 0.4, '#1f2328', dx, 0, dz);
}

/**
 * Central de transporte veredal: lote pavimentado con bahías pintadas, cubierta metálica con taquilla y camperos de ruta en fila
 * (rojos con techo blanco y otros colores), más algún bus de línea. Los camperos de la simulación salen de aquí hacia las veredas.
 */
function centralVeredal(e: Ensamble, [W, D]: [number, number], rnd: () => number): Modelo {
  e.caja(W, 0.15, D, '#6b7078', 0, 0, 0);
  e.caja(W - 3, 0.2, 0.25, '#e5e7eb', 0, 0.15, -D / 2 + 1.6).caja(W - 3, 0.2, 0.25, '#e5e7eb', 0, 0.15, D / 2 - 1.6);
  const filas = D > 40 ? 3 : 2, porFila = Math.floor((W - 12) / 8.6);
  for (let f = 0; f < filas; f++) for (let k = 0; k < porFila; k++) {
    const x = -W / 2 + 8 + k * 8.6, z = -D / 2 + 7 + f * ((D - 18) / Math.max(1, filas - 1)) + (filas === 2 ? f * 2 : 0);
    e.caja(0.2, 0.2, 4.4, '#e5e7eb', x + 4.3, 0.15, z);
    if (rnd() < 0.78) jeepVeredal(e, x, z, COLORES_RURALES[Math.floor(rnd() * COLORES_RURALES.length)], Math.PI / 2 * (f % 2 ? 1 : -1) + (rnd() - 0.5) * 0.08);
  }
  e.caja(W - 14, 0.3, 6, '#2563eb', 0, 5.2, D / 2 - 5);                                   // cubierta metálica de la zona de espera
  for (const x of [-(W - 18) / 2, 0, (W - 18) / 2]) e.cil(0.2, 0.2, 5, '#6b7280', x, 0.15, D / 2 - 7.6, 6).cil(0.2, 0.2, 5, '#6b7280', x, 0.15, D / 2 - 2.4, 6);
  e.caja(4, 2.6, 3, '#f1f5f9', -W / 2 + 5, 0.15, D / 2 - 5).caja(4.4, 0.25, 3.4, '#b91c1c', -W / 2 + 5, 2.75, D / 2 - 5);   // taquilla
  e.caja(5, 0.5, 1.2, '#7c5a3a', 2, 0.15, D / 2 - 4).caja(5, 0.5, 1.2, '#7c5a3a', -6, 0.15, D / 2 - 4);
  return { piezas: e.piezas, radio: Math.max(W, D) / 2, losa: [W, D], huella: [W, D] };
}

/**
 * Parque principal de Girardota: la manzana entera entre las calles 6 y 7 y las carreras 16 y 15 (75 × 77 m). Jardín arbolado hacia la
 * calle 7 y el lado noroeste (−z), plaza adoquinada con palmas y fuente hacia la carrera 15 (+z), y dentro de ella los toldos del
 * mercado agroverde, el kiosco del café y la cubierta del costado este.
 */
function parquePrincipal(e: Ensamble, rnd: () => number): Modelo {
  const W = 75, D = 77.5, camino = '#d3c5aa';
  const copas = ['#2f7d3a', '#3f8f45', '#256b34', '#4b9a4a'];
  e.caja(W, 0.15, D, '#c4b49a', 0, 0, 0);
  e.caja(44, 0.3, 54, '#5d9648', -14.5, 0.1, -10.5);                       // jardín
  e.caja(2.8, 0.4, 54, camino, -14.5, 0.1, -10.5).caja(44, 0.4, 2.8, camino, -14.5, 0.1, -10.5);
  for (let k = 0; k < 40; k++) {                                           // arbolado del jardín
    const x = -35.5 + rnd() * 42, z = -36.5 + rnd() * 52;
    if (Math.abs(x + 14.5) < 2.6 || Math.abs(z + 10.5) < 2.6) continue;
    const h = 9 + rnd() * 6;
    e.cil(0.3, 0.45, h * 0.6, '#6b4423', x, 0, z, 6);
    e.piezas.push({ g: new THREE.SphereGeometry(h * 0.34, 8, 6).scale(1, 0.85, 1).translate(x, h * 0.72, z), color: copas[Math.floor(rnd() * copas.length)] });
  }
  for (const x of [6, 13, 20, 27, 34]) e.cil(0.25, 0.35, 9, '#8a7355', x, 0, 20, 6).cono(3, 1.6, '#3a8f3f', x, 8.6, 20, 7);   // palmas
  e.cil(3.2, 3.4, 0.7, '#9ca3af', 20, 0.15, 6, 16).cil(2.6, 2.6, 0.4, '#7fc4e3', 20, 0.85, 6, 16).cil(0.4, 0.4, 2.4, '#cbd5e1', 20, 0.85, 6, 8);
  e.caja(11, 3.4, 7, '#e8dcc3', 22, 0, -31).caja(12.4, 0.4, 8.4, '#8b3a1f', 22, 3.4, -31);        // kiosco del café y el turismo
  ['#dc2626', '#f59e0b', '#16a34a', '#2563eb', '#dc2626', '#f59e0b'].forEach((c, k) => {          // toldos del mercado agroverde
    const x = 6 + k * 5.2, z = 28;
    e.caja(3.8, 0.25, 3, c, x, 2.9, z).caja(3.2, 1.1, 1.2, '#e5e7eb', x, 0.15, z + 0.4)
      .cil(0.08, 0.08, 2.8, '#6b7280', x - 1.7, 0.15, z - 1.3, 5).cil(0.08, 0.08, 2.8, '#6b7280', x + 1.7, 0.15, z - 1.3, 5);
  });
  for (const x of [-4, 4]) for (const z of [-4, 4]) e.cil(0.25, 0.25, 4.4, '#6b7280', 31 + x * 1.4, 0.15, 6 + z * 1.4, 6);   // cubierta metálica del costado este
  e.caja(10, 0.35, 8, '#64748b', 31, 4.5, 6);
  for (const [x, z] of [[-14.5, -20], [-14.5, 0], [5, -10.5], [-25, -10.5], [20, 14], [34, 6]]) e.caja(2.2, 0.5, 0.7, '#7c5a3a', x, 0.15, z).caja(2.2, 0.5, 0.15, '#7c5a3a', x, 0.65, z - 0.3);
  for (const [x, z] of [[-14.5, -10.5], [0, 0], [20, 0], [20, 22], [-14.5, 12], [-30, -10.5], [36, 20]]) e.cil(0.12, 0.12, 4.5, '#374151', x, 0.15, z, 5).caja(0.5, 0.35, 0.5, '#fde68a', x, 4.6, z);
  e.caja(0.9, 0.8, 70, '#9c8a6e', -36.8, 0.15, 0);                         // jardinera de piedra sobre la calle 7
  return { piezas: e.piezas, radio: 32, losa: [W, D], huella: [W, D] };
}

export const TURISMO: ModeladorCategoria = {
  categoria: 'turismo',
  modelar: (e, _tipo, t, rnd) => turismo(e, t, rnd),
  especiales: {
    'peaje': e => peaje(e),
    'catedral': e => catedral(e),
    'parque-principal': (e, _m, rnd) => parquePrincipal(e, rnd),
    'plaza-mercado': e => plazaMercado(e),
    'centro-comercial': (e, m) => centroComercial(e, m ?? [44, 36]),
    'parqueadero-publico': (e, m, rnd) => parqueaderoPublico(e, m ?? [56, 46], rnd),
    'central-veredal': (e, m, rnd) => centralVeredal(e, m ?? [40, 36], rnd),
  },
};
