// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { AMBIENTES, MOMENTOS, MomentoDia, mezclarAmbiente } from '../utils/ambiente';
import { SOL_DIRECCION } from './comun';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Por debajo de esta distancia de cámara, árboles y edificios proyectan sombra. */
export const DISTANCIA_SOMBRAS = 9000;
const LIGERO_SOMBRA = 2048;

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoAmbiente = Pick<Mapa3dComponent,
  'alzadoGpu' | 'ambiente' | 'ambienteDesde' | 'atlasFachadas' | 'atlasNoche' | 'bloquesArboles' | 'cajasViv' | 'camara' | 
  'cielo' | 'controles' | 'cumulos' | 'disco' | 'enCapa' | 'escena' | 'host' | 'ligero' | 'lucesPueblo' | 
  'mallasEdificios' | 'momento' | 'renderer' | 'sol' | 'sombraSucia' | 'teselasArboles' | 'transicionAmbiente' | 
  'uAtlasNoche' | 'uSinLuz' | 'uSombraNubes' | 'uVentanas' | 'ultimaActividad'>;

/**
 * T19 · Luz y momento del día: sol, cielo y luces, la transición entre momentos, las luces de noche (ventanas y faroles) y el mapa de sombras.
 */
export class CapaAmbiente {
  constructor(private readonly c: EntornoAmbiente) {}

  private hemi!: THREE.HemisphereLight;
  private readonly tamLuces = new THREE.Vector2();
  /** Lo que se dibuja sin iluminación (vías, agua, bruma, base de la maqueta): se atenúa a mano con la luz del momento. */
  private readonly sinLuz = new Set<THREE.Material>();
  private claveSombra = '';
  private centroSombra = new THREE.Vector3();

  construirLuces(): void {
    this.hemi = new THREE.HemisphereLight('#ffffff', '#a8b090', 1.9);
    this.c.enCapa('luces/hemisférica', this.hemi);
    const sol = new THREE.DirectionalLight('#fff6e8', 1.9);
    sol.castShadow = true;
    sol.shadow.mapSize.setScalar(this.c.ligero ? LIGERO_SOMBRA : 4096);
    sol.shadow.camera.near = 1000;
    sol.shadow.camera.far = 40000;
    sol.shadow.bias = -0.0004;
    this.c.sol = sol;
    this.c.enCapa('luces/sol', sol); this.c.enCapa('luces/blanco del sol', sol.target);
    // momento del día: el de la dirección (?hora=atardecer) o el de siempre; sin transición al arrancar
    const pedido = new URLSearchParams(location.search).get('hora') as MomentoDia | null;
    this.c.momento.set(pedido && MOMENTOS.includes(pedido) ? pedido : 'dia');
    mezclarAmbiente(AMBIENTES[this.c.momento()], AMBIENTES[this.c.momento()], 1, this.c.ambiente);
    this.c.transicionAmbiente = 1;
    this.aplicarAmbiente();
    this.actualizarSombras();
  }

  /** Anota un material sin iluminación que es parte del paisaje (no las capas ni las marcaciones) para atenuarlo de noche. */
  registrarSinLuz(m: THREE.Material | THREE.Material[]): void {
    for (const x of Array.isArray(m) ? m : [m]) {
      this.sinLuz.add(x);
      this.atenuarSinLuz(x, this.c.uSinLuz.value);
    }
  }

  /** Color de día por el factor de luz; en los que tienen brillo propio (los pájaros), el brillo en vez del color. */
  private atenuarSinLuz(m: THREE.Material, k: number): void {
    const brillo = (m as THREE.MeshLambertMaterial).emissive, c = (m as THREE.MeshBasicMaterial).color;
    const objetivo = brillo ?? c;
    if (!objetivo) return;
    m.userData['colorDeDia'] ??= objetivo.clone();
    objetivo.copy(m.userData['colorDeDia']).multiplyScalar(k);
  }

  /**
   * Luces de la noche, armadas la primera vez que hacen falta: la máscara de vidrios del atlas de fachadas (las ventanas
   * que brillan de cerca) y un punto de luz por construcción para verlas de lejos. Los puntos son una sola llamada de
   * dibujo con un shader mínimo; de cerca se desvanecen y quedan las ventanas de las fachadas.
   */
  prepararLucesNoche(): void {
    if (!this.c.atlasNoche && this.c.atlasFachadas) {
      this.c.atlasNoche = this.crearAtlasNoche(this.c.atlasFachadas.image as HTMLCanvasElement);
      this.c.uAtlasNoche.value = this.c.atlasNoche;
    }
    if (this.c.lucesPueblo || !this.c.cajasViv.size) return;
    const pos: number[] = [], col: number[] = [], zona: number[] = [];
    let semilla = 12345;
    for (const lista of this.c.cajasViv.values()) {
      for (const c of lista) {
        semilla = (semilla * 16807) % 2147483647;
        const r = semilla / 2147483647;
        if (r < 0.2) continue;                         // no todas las casas tienen la luz prendida
        pos.push((c.x0 + c.x1) / 2, c.top + 1.2, (c.z0 + c.z1) / 2);
        // casi todas cálidas (bombillo, sodio); unas pocas frías (LED, televisor)
        const k = 0.55 + 0.45 * ((r * 13.7) % 1), fria = (r * 31.3) % 1 < 0.15;
        if (fria) col.push(0.75 * k, 0.85 * k, 1.0 * k); else col.push(1.0 * k, 0.74 * k, 0.42 * k);
        zona.push(c.id >= 0 ? c.id : 31);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
    geo.setAttribute('aZona', new THREE.Float32BufferAttribute(zona, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uVentanas: this.c.uVentanas, uAlza: { value: this.c.alzadoGpu }, uEscala: { value: 1 } },
      vertexShader: /* glsl */`
        attribute vec3 aColor;
        attribute float aZona;
        uniform float uVentanas, uEscala, uAlza[32];
        varying vec3 vColor;
        varying float vFuerza;
        void main(){
          vec3 p = position;
          p.y += uAlza[int(aZona + 0.5)];
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float d = -mv.z;
          gl_PointSize = clamp(uEscala * 7.0 / d, 1.5, 6.0);
          // de cerca la luz la dan las ventanas de las fachadas; de lejos, este punto
          vFuerza = uVentanas * smoothstep(220.0, 800.0, d);
          vColor = aColor;
        }`,
      fragmentShader: /* glsl */`
        varying vec3 vColor;
        varying float vFuerza;
        void main(){
          vec2 q = gl_PointCoord * 2.0 - 1.0;
          float r = dot(q, q);
          if (r > 1.0 || vFuerza < 0.01) discard;
          float a = (1.0 - r) * (1.0 - r);
          gl_FragColor = vec4(vColor * a * vFuerza * 1.6, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    });
    this.c.lucesPueblo = new THREE.Points(geo, mat);
    this.c.lucesPueblo.frustumCulled = false;
    this.c.lucesPueblo.renderOrder = 5;
    this.c.lucesPueblo.visible = this.c.ambiente.ventanas > 0.02;
    this.c.lucesPueblo.onBeforeRender = (r, _e, cam) => {
      const h = r.getDrawingBufferSize(this.tamLuces).y;
      mat.uniforms['uEscala'].value = h / (2 * Math.tan(THREE.MathUtils.degToRad((cam as THREE.PerspectiveCamera).fov) / 2));
    };
    this.c.enCapa('luces del pueblo/ventanas', this.c.lucesPueblo);
  }

  /** Máscara de noche del atlas de fachadas: los vidrios (y letreros azulados) en luz cálida, el resto en negro. A media resolución. */
  private crearAtlasNoche(img: HTMLCanvasElement): THREE.CanvasTexture {
    const W = Math.max(8, Math.round(img.width / 2)), H = Math.max(8, Math.round(img.height / 2));
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(img, 0, 0, W, H);
    const datos = x.getImageData(0, 0, W, H), p = datos.data;
    for (let i = 0; i < p.length; i += 4) {
      const r = p[i], g = p[i + 1], b = p[i + 2];
      // vidrio: azulado (más azul que rojo y verde por encima del rojo) y no muy oscuro
      if (b - r > 26 && g > r && b > 80) {
        const k = 0.7 + 0.3 * (b / 255);
        p[i] = 255 * k; p[i + 1] = 190 * k; p[i + 2] = 112 * k;
      } else p[i] = p[i + 1] = p[i + 2] = 0;
      p[i + 3] = 255;
    }
    x.putImageData(datos, 0, 0);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }

  /** Avanza la mezcla entre el ambiente anterior y el elegido (~2,5 s, con aceleración suave). */
  animarAmbiente(dt: number): void {
    if (this.c.transicionAmbiente >= 1) return;
    this.c.transicionAmbiente = Math.min(1, this.c.transicionAmbiente + dt / 2.5);
    const t = this.c.transicionAmbiente, k = t * t * (3 - 2 * t);
    mezclarAmbiente(this.c.ambienteDesde, AMBIENTES[this.c.momento()], k, this.c.ambiente);
    this.aplicarAmbiente();
    this.c.ultimaActividad = performance.now();
  }

  /** Lleva el ambiente actual a las luces, el cielo, las nubes, la niebla, la exposición y la viñeta. Solo cambia números. */
  private aplicarAmbiente(): void {
    const a = this.c.ambiente;
    SOL_DIRECCION.copy(a.sol);
    this.c.sol.color.copy(a.colorSol);
    this.c.sol.intensity = a.intensidadSol;
    this.hemi.color.copy(a.hemiCielo);
    this.hemi.groundColor.copy(a.hemiSuelo);
    this.hemi.intensity = a.intensidadHemi;
    this.c.renderer.toneMappingExposure = a.exposicion;
    this.c.cielo?.ponerAmbiente(a);
    this.c.cumulos?.ponerAmbiente(a);
    this.c.uVentanas.value = a.ventanas;
    this.c.uSombraNubes.value = a.sombraNubes;
    // lo que no recibe luz se apaga a mano con la luz que hay: casi nada a mediodía, mucho de noche
    if (Math.abs(this.c.uSinLuz.value - a.sinLuz) > 1e-4) {
      this.c.uSinLuz.value = a.sinLuz;
      for (const m of this.sinLuz) this.atenuarSinLuz(m, a.sinLuz);
    }
    // el disco del sol se va con el sol (de noche alumbra la luna, sin disco)
    if (this.c.disco) this.c.disco.material.opacity = THREE.MathUtils.smoothstep(a.intensidadSol, 0.6, 1.6);
    if (this.c.lucesPueblo) this.c.lucesPueblo.visible = a.ventanas > 0.02;
    (this.c.escena.fog as THREE.Fog).color.copy(a.niebla);
    const h = this.c.host.nativeElement.style;
    h.setProperty('--vin', a.vineta.map(Math.round).join(', '));
    h.setProperty('--vin-k', a.vinetaFuerza.toFixed(3));
    // la luz cambió de lugar: el mapa de sombras se vuelve a pintar
    this.claveSombra = '';
    if (this.c.controles) this.actualizarSombras();
  }

  /**
   * La sombra solo se calcula alrededor de lo que se mira: así, al acercarse, cada píxel del mapa de sombras
   * cubre ~1 m y los edificios y árboles proyectan sombra nítida; de lejos basta con una sombra del relieve.
   */
  actualizarSombras(): void {
    const dist = this.c.camara.position.distanceTo(this.c.controles.target);
    // el encuadre de la sombra cambia por saltos y no con cada centímetro que se mueve la cámara: su tamaño sube o baja
    // en escalones de 25 % y su centro se pega a una cuadrícula de 1/8 de ese tamaño. Así, al desplazarse o acercarse,
    // el mapa de sombras (4096², todo lo que proyecta sombra se vuelve a dibujar) se repinta unas pocas veces y no en
    // cada cuadro. El 7 % extra cubre lo que el centro pegado se aparta del punto que se mira.
    const necesaria = Math.min(11000, Math.max(2200, dist * 0.85 * 1.07));
    const mitad = Math.min(11000, 2200 * Math.pow(1.25, Math.ceil(Math.log(necesaria / 2200) / Math.log(1.25) - 1e-6)));
    const paso = mitad / 8, t = this.c.controles.target;
    const centro = this.centroSombra.set(Math.round(t.x / paso) * paso, Math.round(t.y / paso) * paso, Math.round(t.z / paso) * paso);
    const c = this.c.sol.shadow.camera;
    c.left = -mitad; c.right = mitad; c.top = mitad; c.bottom = -mitad;
    c.updateProjectionMatrix();
    this.c.sol.target.position.copy(centro);
    this.c.sol.position.copy(centro).add(SOL_DIRECCION);
    this.c.sol.shadow.normalBias = (mitad * 2 / 4096) * 4;
    // los árboles y edificios solo proyectan sombra cuando se ven de cerca (ahorra mucho trabajo a la GPU)
    const cerca = dist < DISTANCIA_SOMBRAS;
    for (const m of this.c.mallasEdificios) m.castShadow = cerca;
    for (const t of this.c.teselasArboles) {
      t.cerca.castShadow = t.lejos.castShadow = cerca;
      if (t.medio) t.medio.castShadow = cerca;
    }
    for (const b of this.c.bloquesArboles) b.lejos.castShadow = cerca;
    // el mapa de sombras solo se repinta si la luz se movió, cambió su alcance o algo que proyecta sombra se alzó
    const clave = `${centro.x}|${centro.y}|${centro.z}|${mitad}|${cerca}`;
    if (clave !== this.claveSombra) { this.claveSombra = clave; this.c.sombraSucia = true; }
  }
}
