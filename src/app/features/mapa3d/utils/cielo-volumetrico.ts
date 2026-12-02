import * as THREE from 'three';

/**
 * Cielo de fondo del mapa 3D: degradado azul radiante con sol y cirros, y cúmulos volumétricos (ray marching por un
 * ruido 3D Perlin-Worley, la técnica de las nubes de los juegos; referencia: leoawen/volumetric-clouds, MIT).
 * Prototipo aislado en entregables/cielo-threejs/index.html.
 *
 * Es un fondo "en el infinito", como un skybox: solo depende hacia dónde mira la cámara, no de dónde está. Se dibuja
 * antes que el mapa y el mapa queda encima, así que las montañas siempre tapan las nubes sin leer profundidad.
 *
 * Para que no cueste:
 * - No hay imágenes: el ruido 3D (64³) se genera al cargar, por tandas en tiempo libre, sin congelar la página.
 *   Hasta que está listo se ve el cielo sin cúmulos.
 * - Las nubes se calculan a media resolución (un tercio en pantallas táctiles) y se componen sobre el cielo.
 * - Si el cuadro no alcanza a ver el cielo por encima del horizonte (la vista normal, mirando al valle), las nubes
 *   no se calculan.
 * - Con la cámara quieta las nubes se recalculan unas 12 veces por segundo (derivan despacio); al moverla, cada cuadro.
 * - El rayo salta rápido por el cielo vacío, da pasos finos solo dentro de una nube y se corta cuando ya es opaca.
 */

const BASE = 100, TOPE = 3000;
/**
 * En el uso normal la cámara mira el valle desde arriba y el cielo solo asoma en una franja delgada sobre las montañas
 * del fondo: los cúmulos se alejan (×LEJANIA en planta) y se achatan (×ALTURA) para que su cuerpo quepa en esa franja,
 * con la base pegada al horizonte (ver horizonte en dibujar()).
 */
const LEJANIA = 2.1, ALTURA = 0.55;
/**
 * Cúpulas que dan la forma general; el ruido las vuelve coliflor. [x, y, z, radio x, radio y, radio z], frente = -z.
 * Un anillo parejo alrededor del valle: la franja de cielo que asoma entre montañas cambia según hacia dónde se mire,
 * y en cualquiera debe haber cúmulos. Cada cuarta celda es una torre más alta. Semilla fija: el cielo es siempre igual.
 */
const CELDAS: number[][] = (() => {
  let s = 20261201;
  const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const n = 16, celdas: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + (azar() - 0.5) * 0.25;
    const d = 5400 + azar() * 900;
    const torre = i % 4 === 0;
    const ry = torre ? 1700 + azar() * 500 : 900 + azar() * 500;
    celdas.push([Math.sin(a) * d, ry * 0.6, -Math.cos(a) * d, 1300 + azar() * 700, ry, 1000 + azar() * 400]);
  }
  return celdas;
})();
const NC = CELDAS.length;
/**
 * Paralaje: cuánto cuenta la posición de la cámara (0 = fondo en el infinito, 1 = nubes en su sitio real). A 14 km un
 * poco basta para que, al recorrer el valle, se desplacen despacio contra las montañas.
 */
const PARALAJE = 0.6;
/** Deriva: el anillo de cúmulos gira despacio alrededor del valle (rad/s; una vuelta en ~20 min), y se nota que avanzan. */
const DERIVA = 0.005;
const TMAX = 42000;
const HORIZONTE = new THREE.Color('#d9ebff');

const VERTICE_PANTALLA = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Cuadro a pantalla completa en el fondo de la profundidad: lo que tape el relieve se descarta antes de calcularse. */
const VERTICE_FONDO = /* glsl */`
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`;

/**
 * Dirección del rayo de un píxel, a partir de las inversas de la cámara (sin la traslación: fondo en el infinito).
 * uHorizonteAng baja (si es negativo) todo el cielo: su horizonte queda donde termina la maqueta vista desde la cámara.
 */
const RAYO = /* glsl */`
  uniform float uHorizonteAng;
  vec3 rayo(vec2 uv){
    vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
    vec3 d = normalize((uViewInv * vec4(v.xyz / v.w, 0.0)).xyz);
    float e = asin(clamp(d.y, -1.0, 1.0)) - uHorizonteAng;
    vec2 h = length(d.xz) > 1e-5 ? normalize(d.xz) : vec2(0.0, -1.0);
    return vec3(h.x * cos(e), sin(e), h.y * cos(e));
  }`;

export class CieloVolumetrico {
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly camOrto = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly escenaNubes = new THREE.Scene();
  private readonly escenaCielo = new THREE.Scene();
  private readonly matNubes: THREE.ShaderMaterial;
  private readonly matCielo: THREE.ShaderMaterial;
  private readonly geo = new THREE.PlaneGeometry(2, 2);
  /** ruido 3D compartido (lo usan también los cúmulos del valle); undefined hasta que termina de generarse */
  ruido?: THREE.Data3DTexture;
  private cancelado = false;
  private readonly escala: number;
  private readonly ultimaRotacion = new THREE.Quaternion();
  private readonly ultimaPosicion = new THREE.Vector3();
  /** Avisa cuando el ruido 3D está listo (lo reutilizan los cúmulos del valle). */
  alListo?: (ruido: THREE.Data3DTexture) => void;
  private ultimoCalculo = -1e9;
  private horizonte = 0;
  private horizonteCalculado = 0;
  private readonly colorPrevio = new THREE.Color();
  /** profundidad del relieve grueso, pintada antes de las nubes: donde el mapa tapa el cielo no se calcula nada */
  private readonly escenaRelieve = new THREE.Scene();
  private relieve?: THREE.Mesh;
  /** uniformes que comparten el cielo y las nubes (sol y colores del momento del día) */
  private readonly comunes: Record<string, THREE.IUniform>;

  constructor(private readonly renderer: THREE.WebGLRenderer, sol: THREE.Vector3, private readonly quieto = false) {
    this.escala = matchMedia('(pointer: coarse)').matches ? 1 / 3 : 1 / 2;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
    this.rt.texture.minFilter = this.rt.texture.magFilter = THREE.LinearFilter;
    const dirSol = sol.clone().normalize();
    const comunes = {
      uProjInv: { value: new THREE.Matrix4() }, uViewInv: { value: new THREE.Matrix4() },
      uSol: { value: dirSol }, uHorizonte: { value: HORIZONTE.clone() }, uTiempo: { value: 0 }, uHorizonteAng: { value: 0 },
      // colores del momento del día (ver ponerAmbiente); arrancan con los de siempre
      uMedio: { value: new THREE.Color(0.16, 0.55, 1.0) }, uCenit: { value: new THREE.Color(0.03, 0.30, 0.82) },
      uBajo: { value: new THREE.Color(0.62, 0.74, 0.88) }, uHalo: { value: new THREE.Color(1.0, 0.95, 0.84) },
      uCirros: { value: new THREE.Color(1, 1, 1) }, uNubeSol: { value: new THREE.Color(1.25, 1.22, 1.17) },
      uNubeBaja: { value: new THREE.Color(0.50, 0.60, 0.76) }, uNubeAlta: { value: new THREE.Color(0.80, 0.88, 1.0) },
    };
    this.comunes = comunes;

    this.matNubes = new THREE.ShaderMaterial({
      defines: { NC },
      uniforms: {
        ...comunes,
        uRuido: { value: null }, uOrigen: { value: new THREE.Vector3() }, uGiro: { value: 0 },
        uCentro: { value: CELDAS.map(c => new THREE.Vector3(c[0] * LEJANIA, c[1] * ALTURA, c[2] * LEJANIA)) },
        uRadio: { value: CELDAS.map(c => new THREE.Vector3(c[3], c[4] * ALTURA, c[5])) },
      },
      vertexShader: VERTICE_FONDO,
      fragmentShader: /* glsl */`
        precision highp float;
        precision highp sampler3D;
        uniform mat4 uProjInv, uViewInv;
        uniform vec3 uSol, uHorizonte, uNubeSol, uNubeBaja, uNubeAlta;
        uniform float uTiempo;
        uniform sampler3D uRuido;
        uniform vec3 uCentro[NC], uRadio[NC];
        uniform vec3 uOrigen;   // dónde está la cámara para las nubes (paralaje)
        uniform float uGiro;    // cuánto ha girado el anillo con el viento
        varying vec2 vUv;
        const float BASE = ${BASE.toFixed(1)}, TOPE = ${TOPE.toFixed(1)}, TMAX = ${TMAX.toFixed(1)};
        const float SIGMA = 0.012;   // extinción por metro con densidad 1
        ${RAYO}

        float remap(float v, float a, float b, float c, float d){ return c + (v - a) / (b - a) * (d - c); }

        // cuánto "dentro" de alguna cúpula está el punto (>0 dentro); la mitad baja más achatada
        // el anillo gira con el viento: se evalúa en su propio marco, así forma y ruido viajan juntos
        vec3 enAnillo(vec3 p){ float c = cos(uGiro), s = sin(uGiro); return vec3(c * p.x - s * p.z, p.y, s * p.x + c * p.z); }

        float cobertura(vec3 p){
          float c = -1.0;
          for (int i = 0; i < NC; i++){
            vec3 q = (p - uCentro[i]) / uRadio[i];
            if (q.y < 0.0) q.y *= 1.6;
            c = max(c, 1.0 - length(q));
          }
          return c;
        }

        float densidad(vec3 p, float cov){
          float h = clamp((p.y - BASE) / (TOPE - BASE), 0.0, 1.0);
          vec3 viento = vec3(uTiempo * 0.006, -uTiempo * 0.002, 0.0);   // además las coliflores se revuelven
          float forma = texture(uRuido, p / 1700.0 + viento).r;
          // en el centro de la cúpula sobrevive casi todo el ruido; en el borde, solo los bultos
          float d = clamp(remap(forma, 1.0 - clamp(cov * 1.7, 0.0, 1.0), 1.0, 0.0, 1.0), 0.0, 1.0);
          // erosión fina: más fuerte en la base (desflecada) que arriba (bultos limpios)
          float det = texture(uRuido, p / 480.0 + viento * 3.0).g;
          d = remap(d, det * mix(0.35, 0.18, h), 1.0, 0.0, 1.0);
          d *= smoothstep(0.0, 0.025, h);   // base plana
          return clamp(d, 0.0, 1.0);
        }

        // luz del sol que llega a un punto: densidad acumulada en 6 pasos hacia el sol
        float luzSol(vec3 p){
          float od = 0.0, paso = 70.0;
          for (int i = 0; i < 6; i++){
            p += uSol * paso;
            vec3 q = enAnillo(p);
            float cov = cobertura(q);
            if (cov > 0.0) od += densidad(q, cov) * paso;
            paso *= 1.6;
          }
          float beer = exp(-od * SIGMA);
          float multiple = exp(-od * SIGMA * 0.25) * 0.4;   // dispersión múltiple: la luz que rebota dentro y la blanquea
          float powder = 1.0 - exp(-od * SIGMA * 2.0);
          return (beer + multiple) * mix(1.0, powder, 0.25);
        }

        float hg(float g, float mu){ float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * mu, 1.5) / 12.566; }

        void main(){
          vec3 dir = rayo(vUv);
          if (dir.y < 0.01) { gl_FragColor = vec4(0.0); return; }   // la capa de nubes está sobre el horizonte
          float tIn = BASE / dir.y, tOut = min(TOPE / dir.y, TMAX);
          if (tIn >= tOut) { gl_FragColor = vec4(0.0); return; }

          float mu = dot(dir, uSol);
          float fase = 0.85 + hg(0.6, mu) * 4.0;   // parte pareja + lóbulo hacia adelante (ribete plateado al trasluz)
          vec3 colorSol = uNubeSol;

          float ruido = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float t = tIn + ruido * 60.0;
          vec3 col = vec3(0.0);
          float trans = 1.0, tPrimera = -1.0;
          for (int i = 0; i < 160; i++){
            if (t > tOut || trans < 0.03) break;
            vec3 p = enAnillo(uOrigen + dir * t);
            float cov = cobertura(p);
            if (cov <= 0.0) { t += max(150.0, -cov * 1200.0); continue; }   // cielo vacío: salto largo
            float paso = max(35.0, t * 0.006);
            float d = densidad(p, cov);
            if (d > 0.002){
              if (tPrimera < 0.0) tPrimera = t;
              float h = clamp((p.y - BASE) / (TOPE - BASE), 0.0, 1.0);
              vec3 amb = mix(uNubeBaja, uNubeAlta, smoothstep(0.0, 0.6, h));
              vec3 luz = colorSol * luzSol(uOrigen + dir * t) * fase + amb * 0.6;
              float a = 1.0 - exp(-d * SIGMA * paso);
              col += trans * a * luz;
              trans *= 1.0 - a;
            }
            t += paso;
          }
          float alfa = 1.0 - trans;
          if (tPrimera > 0.0) col = mix(col, uHorizonte * alfa, smoothstep(14000.0, 36000.0, tPrimera) * 0.5);
          gl_FragColor = vec4(col, alfa);   // color ya multiplicado por la opacidad
        }`,
      depthTest: true, depthWrite: false,   // el relieve pintado antes descarta lo que tapa
    });

    this.matCielo = new THREE.ShaderMaterial({
      uniforms: { ...comunes, uNubes: { value: this.rt.texture }, uConNubes: { value: 0 } },
      vertexShader: VERTICE_PANTALLA,
      fragmentShader: /* glsl */`
        uniform mat4 uProjInv, uViewInv;
        uniform vec3 uSol, uHorizonte, uMedio, uCenit, uBajo, uHalo, uCirros;
        uniform float uTiempo, uConNubes;
        uniform sampler2D uNubes;
        varying vec2 vUv;
        ${RAYO}
        float hash2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float ruido2(vec2 p){
          vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash2(i), hash2(i + vec2(1,0)), f.x), mix(hash2(i + vec2(0,1)), hash2(i + vec2(1,1)), f.x), f.y);
        }
        float fbm2(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ s += a * ruido2(p); p *= 2.03; a *= 0.5; } return s; }
        void main(){
          vec3 d = rayo(vUv);
          float y = d.y;
          // azul radiante que se aclara hacia el horizonte; bajo el horizonte, bruma (lo tapa casi siempre el mapa)
          vec3 c = mix(uHorizonte, uMedio, smoothstep(0.0, 0.22, y));
          c = mix(c, uCenit, smoothstep(0.2, 0.95, y));
          c = mix(c, uBajo, smoothstep(0.0, -0.35, y));
          float s = max(dot(d, uSol), 0.0);
          c += uHalo * (pow(s, 6.0) * 0.22 + pow(s, 80.0) * 0.6);   // halo del sol
          c += uHalo * smoothstep(0.9994, 0.9997, s) * 0.8;         // disco
          if (y > 0.0) {   // cirros: vetas largas y tenues muy arriba
            vec2 uv = d.xz / (y + 0.12);
            float n = fbm2(vec2(uv.x * 0.9 + uv.y * 0.5, uv.y * 4.0 - uv.x) + uTiempo * 0.004);
            c = mix(c, uCirros, smoothstep(0.6, 0.92, n) * 0.35 * smoothstep(0.1, 0.45, y));
          }
          if (uConNubes > 0.5) { vec4 n = texture2D(uNubes, vUv); c = c * (1.0 - n.a) + n.rgb; }
          gl_FragColor = vec4(c, 1.0);
        }`,
      depthTest: false, depthWrite: false,
    });

    const quadNubes = new THREE.Mesh(this.geo, this.matNubes);
    const quadCielo = new THREE.Mesh(this.geo, this.matCielo);
    quadNubes.frustumCulled = quadCielo.frustumCulled = false;
    this.escenaNubes.add(quadNubes);
    this.escenaCielo.add(quadCielo);
    this.generarRuido(64);
  }

  /**
   * Relieve grueso del mapa (la malla de sombras). Se pinta solo su profundidad antes de las nubes, y unos metros más
   * abajo que el real: así nunca descarta cielo que sí se ve en el borde de las montañas (lo que sobra lo tapa el mapa).
   */
  usarRelieve(malla: THREE.Mesh): void {
    if (this.relieve) return;
    malla.updateMatrixWorld();
    this.relieve = new THREE.Mesh(malla.geometry, new THREE.MeshBasicMaterial({ colorWrite: false }));
    this.relieve.matrixAutoUpdate = false;
    this.relieve.matrix.copy(malla.matrixWorld).premultiply(new THREE.Matrix4().makeTranslation(0, -60, 0));
    this.relieve.frustumCulled = false;
    this.escenaRelieve.add(this.relieve);
    this.ultimoCalculo = -1e9;
  }

  /** Gira los cúmulos para que la nube protagonista quede hacia donde mira `dir` (la vista inicial). */
  orientar(dir: THREE.Vector3): void {
    const giro = Math.atan2(-dir.x, -dir.z);
    const centros = this.matNubes.uniforms['uCentro'].value as THREE.Vector3[];
    const radios = this.matNubes.uniforms['uRadio'].value as THREE.Vector3[];
    CELDAS.forEach((c, i) => {
      centros[i].set(c[0] * LEJANIA, c[1] * ALTURA, c[2] * LEJANIA).applyAxisAngle(THREE.Object3D.DEFAULT_UP, giro);
      // un elipsoide girado deja de estar alineado a los ejes: se usa el radio horizontal mayor en x y z (no se nota)
      const r = Math.max(c[3], c[5]);
      radios[i].set(r, c[4] * ALTURA, r);
    });
  }

  /** Tamaño del lienzo en píxeles reales (con la densidad ya aplicada). */
  redimensionar(anchoPx: number, altoPx: number): void {
    this.rt.setSize(Math.max(1, Math.round(anchoPx * this.escala)), Math.max(1, Math.round(altoPx * this.escala)));
    this.ultimoCalculo = -1e9;
  }

  /**
   * Dibuja el cielo en pantalla (limpia color y profundidad). Llamar antes que el mapa, con autoClear apagado después.
   * `horizonte`: ángulo en radianes (negativo = por debajo de la horizontal de la cámara) donde se ve el fin del mundo,
   * es decir, el borde de la maqueta; ahí se asientan el horizonte del cielo y la base de los cúmulos.
   */
  dibujar(camara: THREE.PerspectiveCamera, segundos: number, horizonte = 0): void {
    const t = this.quieto ? 0 : segundos;
    // se suaviza: el borde de la maqueta salta al cambiar de lado y el cielo no debe dar brincos
    this.horizonte += (horizonte - this.horizonte) * 0.15;
    for (const m of [this.matNubes, this.matCielo]) {
      m.uniforms['uProjInv'].value.copy(camara.projectionMatrixInverse);
      m.uniforms['uViewInv'].value.copy(camara.matrixWorld);
      m.uniforms['uTiempo'].value = t;
      m.uniforms['uHorizonteAng'].value = this.horizonte;
    }

    this.matNubes.uniforms['uOrigen'].value.set(camara.position.x * PARALAJE, 0, camara.position.z * PARALAJE);
    this.matNubes.uniforms['uGiro'].value = t * DERIVA;

    // ¿se ve cielo por encima del horizonte? basta mirar las dos esquinas de arriba del cuadro
    const conNubes = !!this.ruido && Math.asin(this.alturaBordeSuperior(camara)) - this.horizonte > 0.01;
    this.matCielo.uniforms['uConNubes'].value = conNubes ? 1 : 0;
    if (conNubes) {
      // umbrales: el amortiguamiento de los controles mueve la cámara milímetros durante un rato y eso no se ve
      const giro = camara.quaternion.angleTo(this.ultimaRotacion) > 2e-4 || camara.position.distanceToSquared(this.ultimaPosicion) > 4
        || Math.abs(this.horizonte - this.horizonteCalculado) > 0.002;
      if (giro || segundos - this.ultimoCalculo > 1 / 12) {
        this.ultimaRotacion.copy(camara.quaternion);
        this.ultimaPosicion.copy(camara.position);
        this.horizonteCalculado = this.horizonte;
        this.ultimoCalculo = segundos;
        const alfa = this.renderer.getClearAlpha();
        this.renderer.getClearColor(this.colorPrevio);
        this.renderer.setRenderTarget(this.rt);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.clear();
        const auto = this.renderer.autoClear;
        this.renderer.autoClear = false;
        if (this.relieve) this.renderer.render(this.escenaRelieve, camara);
        this.renderer.render(this.escenaNubes, this.camOrto);
        this.renderer.autoClear = auto;
        this.renderer.setRenderTarget(null);
        this.renderer.setClearColor(this.colorPrevio, alfa);
      }
    }
    this.renderer.clear();
    this.renderer.render(this.escenaCielo, this.camOrto);
  }

  /** Momento del día: dirección del sol y colores del cielo y de las nubes. Solo cambia uniformes. */
  ponerAmbiente(a: { sol: THREE.Vector3; horizonte: THREE.Color; medio: THREE.Color; cenit: THREE.Color; bajo: THREE.Color; halo: THREE.Color;
    cirros: THREE.Color; nubeSol: THREE.Color; nubeBaja: THREE.Color; nubeAlta: THREE.Color }): void {
    const u = this.comunes;
    (u['uSol'].value as THREE.Vector3).copy(a.sol).normalize();
    (u['uHorizonte'].value as THREE.Color).copy(a.horizonte);
    (u['uMedio'].value as THREE.Color).copy(a.medio);
    (u['uCenit'].value as THREE.Color).copy(a.cenit);
    (u['uBajo'].value as THREE.Color).copy(a.bajo);
    (u['uHalo'].value as THREE.Color).copy(a.halo);
    (u['uCirros'].value as THREE.Color).copy(a.cirros);
    (u['uNubeSol'].value as THREE.Color).copy(a.nubeSol);
    (u['uNubeBaja'].value as THREE.Color).copy(a.nubeBaja);
    (u['uNubeAlta'].value as THREE.Color).copy(a.nubeAlta);
    this.ultimoCalculo = -1e9;   // las nubes se recalculan en el próximo cuadro
  }

  liberar(): void {
    this.cancelado = true;
    this.rt.dispose();
    this.geo.dispose();
    this.matNubes.dispose();
    this.matCielo.dispose();
    (this.relieve?.material as THREE.Material | undefined)?.dispose();
    this.ruido?.dispose();
  }

  private readonly esquina = new THREE.Vector3();
  private alturaBordeSuperior(camara: THREE.PerspectiveCamera): number {
    let max = -1;
    for (const x of [-1, 1]) {
      this.esquina.set(x, 1, 0.5).unproject(camara).sub(camara.position).normalize();
      max = Math.max(max, this.esquina.y);
    }
    return max;
  }

  /**
   * Ruido 3D Perlin-Worley repetible, por tandas de rebanadas en tiempo libre (unos 0,4 s en total).
   * R: forma (Worley invertido en 3 octavas: bultos redondos). G: detalle (más fino, para desflecar los bordes).
   */
  private generarRuido(T: number): void {
    const datos = new Uint8Array(T * T * T * 2);
    const puntos = (f: number) => {
      const p = new Float32Array(f * f * f * 3);
      let s = f * 7919;
      for (let i = 0; i < p.length; i++) p[i] = (s = (s * 16807) % 2147483647) / 2147483647;
      return p;
    };
    const worley = (x: number, y: number, z: number, f: number, pts: Float32Array) => {
      const fx = x * f, fy = y * f, fz = z * f;
      const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
      let min = 9;
      for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const cx = ix + dx, cy = iy + dy, cz = iz + dz;
        const k = ((((cz % f) + f) % f * f + ((cy % f) + f) % f) * f + ((cx % f) + f) % f) * 3;
        const px = cx + pts[k] - fx, py = cy + pts[k + 1] - fy, pz = cz + pts[k + 2] - fz;
        const d = px * px + py * py + pz * pz;
        if (d < min) min = d;
      }
      return Math.min(1, Math.sqrt(min));
    };
    const [p4, p8, p16, p32] = [4, 8, 16, 32].map(puntos);
    let z = 0;
    const tanda = (plazo?: IdleDeadline) => {
      if (this.cancelado) return;
      const hasta = performance.now() + 8;
      while (z < T && (plazo ? plazo.timeRemaining() > 1 : performance.now() < hasta)) {
        for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
          const u = x / T, v = y / T, w = z / T;
          const w4 = 1 - worley(u, v, w, 4, p4), w8 = 1 - worley(u, v, w, 8, p8);
          const w16 = 1 - worley(u, v, w, 16, p16), w32 = 1 - worley(u, v, w, 32, p32);
          const i = (z * T * T + y * T + x) * 2;
          datos[i] = Math.round(Math.min(1, w4 * 0.625 + w8 * 0.25 + w16 * 0.125) * 255);
          datos[i + 1] = Math.round(Math.min(1, w8 * 0.5 + w16 * 0.3 + w32 * 0.2) * 255);
        }
        z++;
      }
      if (z < T) { programar(); return; }
      const tex = new THREE.Data3DTexture(datos, T, T, T);
      tex.format = THREE.RGFormat;
      tex.minFilter = tex.magFilter = THREE.LinearFilter;
      tex.wrapS = tex.wrapT = tex.wrapR = THREE.RepeatWrapping;
      tex.unpackAlignment = 1;
      tex.needsUpdate = true;
      this.ruido = tex;
      this.matNubes.uniforms['uRuido'].value = tex;
      this.ultimoCalculo = -1e9;
      this.alListo?.(tex);
    };
    const programar = () => 'requestIdleCallback' in window
      ? requestIdleCallback(tanda, { timeout: 200 })
      : setTimeout(() => tanda(), 16);
    programar();
  }
}
