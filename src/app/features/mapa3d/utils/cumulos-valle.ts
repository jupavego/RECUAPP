import * as THREE from 'three';

/**
 * Cúmulos volumétricos que flotan sobre el valle (los que proyectan sombra en el terreno). Misma técnica que el cielo
 * de fondo (utils/cielo-volumetrico): ray marching por un ruido 3D Perlin-Worley, luz atravesando la nube hacia el sol.
 * La simulación de viento de cada nube (posición, estiramiento, dispersión) y su sombra siguen en el componente; aquí
 * solo se dibujan.
 *
 * Cómo se dibujan sin que cuesten mucho:
 * - Cada nube vive en una caja invisible (orientada con el viento); el rayo solo recorre lo que hay dentro de la caja.
 * - Todo se calcula a media resolución en su propio lienzo y se compone encima del mapa al final.
 * - Para que las montañas las tapen, antes se pinta en ese lienzo solo la profundidad del relieve grueso (la malla a
 *   media resolución que ya existe para las sombras): una pasada barata, sin color.
 * - Las cajas se dibujan por su cara de atrás: así funciona aunque la cámara quede dentro de una nube, y como las
 *   nubes flotan por encima de la cima más alta, la prueba de profundidad contra esa cara basta.
 * - Si ninguna caja entra en cuadro no se hace nada (ni la pasada de profundidad).
 * - Nivel de detalle según el zoom: una nube que en pantalla mediría menos de unos pocos píxeles no se calcula; las que
 *   se ven pequeñas dan menos pasos (de 44 a 16) y las cercanas conservan todo el detalle.
 */

/** Por debajo de este tamaño en pantalla (px de radio) la nube no se calcula; por encima de TAM_PLENO, detalle completo. */
const TAM_MINIMO = 4, TAM_PLENO = 140;

export interface FormaNube {
  /** centro (m) */
  x: number; y: number; z: number;
  /** semiejes: a favor del viento, de lado y vertical (m) */
  largo: number; ancho: number; alto: number;
  /** rumbo del viento (rad, en planta) */
  rumbo: number;
  /** 0–1: con qué fuerza se ve (borde del mapa, dispersión, cercanía a la cámara) */
  opacidad: number;
  /** 0 calma … 1 temporal: con viento la nube se deshilacha */
  dispersion: number;
}

const VERTICE = /* glsl */`
  varying vec3 vW;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;

const FRAGMENTO = /* glsl */`
  precision highp float;
  precision highp sampler3D;
  uniform mat4 uInv;              // del mundo a la caja ([-1,1]³)
  uniform vec3 uCentro, uSol, uColorNiebla, uNubeSol, uNubeBaja, uNubeAlta;
  uniform float uOpacidad, uDispersion, uTiempo, uSemilla, uEscala, uNieblaCerca, uNieblaLejos, uPasos;
  uniform sampler3D uRuido;
  varying vec3 vW;
  const float SIGMA = 0.0045;

  float remap(float v, float a, float b, float c, float d){ return c + (v - a) / (b - a) * (d - c); }

  float densidad(vec3 p){
    vec3 q = (uInv * vec4(p, 1.0)).xyz;
    vec3 e = q * vec3(1.0, 1.0, 1.0);
    if (e.y < 0.0) e.y *= 1.7;               // vientre achatado
    float cov = 1.0 - length(e);
    if (cov <= 0.0 || q.y < -0.62) return 0.0;  // base plana
    float h = clamp((q.y + 0.62) / 1.62, 0.0, 1.0);
    vec3 s = (p - uCentro) / uEscala + uSemilla + vec3(uTiempo * 0.01, 0.0, uTiempo * 0.006);
    float forma = texture(uRuido, s).r;
    float d = clamp(remap(forma, 1.0 - clamp(cov * 1.6, 0.0, 1.0), 1.0, 0.0, 1.0), 0.0, 1.0);
    float det = texture(uRuido, s * 3.4 + uTiempo * 0.02).g;
    d = remap(d, det * mix(0.38, 0.2, h) * (1.0 + uDispersion), 1.0, 0.0, 1.0);
    d *= smoothstep(0.0, 0.04, h);
    return clamp(d, 0.0, 1.0) * (1.0 - 0.55 * uDispersion);
  }

  float luzSol(vec3 p){
    float od = 0.0, paso = uEscala * 0.06;
    for (int i = 0; i < 5; i++){ p += uSol * paso; od += densidad(p) * paso; paso *= 1.7; }
    return (exp(-od * SIGMA) + exp(-od * SIGMA * 0.25) * 0.4) * mix(1.0, 1.0 - exp(-od * SIGMA * 2.0), 0.25);
  }

  float hg(float g, float mu){ float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * mu, 1.5) / 12.566; }

  void main(){
    vec3 ro = cameraPosition, rd = normalize(vW - ro);
    // entrada y salida de la caja, en su espacio (los t son los mismos que en el mundo)
    vec3 o = (uInv * vec4(ro, 1.0)).xyz, d = mat3(uInv) * rd;
    vec3 inv = 1.0 / d, t0 = (-1.0 - o) * inv, t1 = (1.0 - o) * inv;
    vec3 tmin = min(t0, t1), tmax = max(t0, t1);
    float tIn = max(max(tmin.x, max(tmin.y, tmin.z)), 0.0), tOut = min(tmax.x, min(tmax.y, tmax.z));
    if (tOut <= tIn) discard;

    float paso = max(12.0, (tOut - tIn) / uPasos);
    float ruido = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float t = tIn + ruido * paso;
    float mu = dot(rd, uSol);
    float fase = 0.85 + hg(0.6, mu) * 4.0;
    vec3 colorSol = uNubeSol;
    vec3 col = vec3(0.0);
    float trans = 1.0, tPrimera = -1.0;
    for (int i = 0; i < 64; i++){
      if (t > tOut || trans < 0.03) break;
      vec3 p = ro + rd * t;
      float dn = densidad(p);
      if (dn > 0.002){
        if (tPrimera < 0.0) tPrimera = t;
        float h = clamp(((uInv * vec4(p, 1.0)).y + 0.62) / 1.62, 0.0, 1.0);
        vec3 amb = mix(uNubeBaja, uNubeAlta, smoothstep(0.0, 0.7, h));
        vec3 luz = colorSol * luzSol(p) * fase + amb * 0.6;
        float a = 1.0 - exp(-dn * SIGMA * paso);
        col += trans * a * luz;
        trans *= 1.0 - a;
      }
      t += paso;
    }
    float alfa = (1.0 - trans) * uOpacidad;
    if (alfa < 0.003) discard;
    col *= uOpacidad;
    // la misma bruma que el mapa: de lejos la nube se funde como las montañas
    if (tPrimera > 0.0) col = mix(col, uColorNiebla * alfa, smoothstep(uNieblaCerca, uNieblaLejos, tPrimera) * 0.45);
    gl_FragColor = vec4(col, alfa);
  }`;

export class CumulosValle {
  private readonly rt: THREE.WebGLRenderTarget;
  private readonly escena = new THREE.Scene();
  private readonly cajas: THREE.Mesh[] = [];
  private readonly geoCaja = new THREE.BoxGeometry(2, 2, 2);
  private readonly relieve: THREE.Mesh;
  private readonly componer: THREE.Mesh;
  private readonly escenaComponer = new THREE.Scene();
  private readonly camOrto = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly frustum = new THREE.Frustum();
  private readonly pv = new THREE.Matrix4();
  private readonly colorPrevio = new THREE.Color();
  private readonly escala: number;
  private visibles = false;
  private cuadro = 0;
  private readonly ultimaRotacion = new THREE.Quaternion();
  private readonly ultimaPosicion = new THREE.Vector3();
  /** sol y colores del momento del día: los mismos objetos en todas las nubes */
  private readonly luz = {
    uSol: { value: new THREE.Vector3(0, 1, 0) }, uNubeSol: { value: new THREE.Color(1.25, 1.22, 1.17) },
    uNubeBaja: { value: new THREE.Color(0.50, 0.60, 0.76) }, uNubeAlta: { value: new THREE.Color(0.80, 0.88, 1.0) },
  };

  constructor(private readonly renderer: THREE.WebGLRenderer, sol: THREE.Vector3, relieveGrueso: THREE.Mesh, n: number) {
    this.escala = matchMedia('(pointer: coarse)').matches ? 1 / 3 : 1 / 2;
    this.rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
    this.rt.texture.minFilter = this.rt.texture.magFilter = THREE.LinearFilter;

    // el relieve grueso solo escribe profundidad, con la misma posición que la malla de sombras
    this.relieve = new THREE.Mesh(relieveGrueso.geometry, new THREE.MeshBasicMaterial({ colorWrite: false }));
    this.relieve.matrixAutoUpdate = false;
    this.relieve.matrix.copy(relieveGrueso.matrixWorld);
    this.relieve.frustumCulled = false;
    this.relieve.renderOrder = -1;
    this.escena.add(this.relieve);

    this.luz.uSol.value.copy(sol).normalize();
    for (let i = 0; i < n; i++) {
      const m = new THREE.ShaderMaterial({
        uniforms: {
          ...this.luz,
          uInv: { value: new THREE.Matrix4() }, uCentro: { value: new THREE.Vector3() },
          uColorNiebla: { value: new THREE.Color('#dbeaf5') }, uOpacidad: { value: 0 }, uDispersion: { value: 0 },
          uTiempo: { value: 0 }, uSemilla: { value: i * 0.37 }, uEscala: { value: 1000 },
          uNieblaCerca: { value: 26000 }, uNieblaLejos: { value: 56000 }, uRuido: { value: null }, uPasos: { value: 44 },
        },
        vertexShader: VERTICE, fragmentShader: FRAGMENTO,
        side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: true,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      });
      const caja = new THREE.Mesh(this.geoCaja, m);
      caja.visible = false;
      this.cajas.push(caja);
      this.escena.add(caja);
    }

    this.componer = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { uNubes: { value: this.rt.texture } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: `uniform sampler2D uNubes; varying vec2 vUv; void main(){ gl_FragColor = texture2D(uNubes, vUv); }`,
      transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.componer.frustumCulled = false;
    this.escenaComponer.add(this.componer);
  }

  /** El ruido 3D lo genera el cielo de fondo; se comparte cuando está listo. */
  ponerRuido(t: THREE.Data3DTexture): void {
    for (const c of this.cajas) (c.material as THREE.ShaderMaterial).uniforms['uRuido'].value = t;
  }

  /** Forma y lugar de la nube i en este cuadro (lo decide la simulación de viento del componente). */
  forma(i: number, f: FormaNube): void {
    const caja = this.cajas[i];
    if (!caja) return;
    caja.position.set(f.x, f.y, f.z);
    // la caja es un poco mayor que el elipsoide: el ruido saca bultos por fuera
    caja.scale.set(f.largo * 1.15, f.alto * 1.15, f.ancho * 1.15);
    caja.rotation.set(0, -f.rumbo, 0);
    caja.updateMatrixWorld();
    const u = (caja.material as THREE.ShaderMaterial).uniforms;
    u['uInv'].value.copy(caja.matrixWorld).invert();
    // el ruido se escala con la nube: unas cuatro o cinco coliflores a lo ancho
    u['uEscala'].value = Math.max(f.largo, f.ancho) * 0.9;
    u['uCentro'].value.set(f.x, f.y, f.z);
    u['uOpacidad'].value = f.opacidad;
    u['uDispersion'].value = f.dispersion;
    caja.visible = f.opacidad > 0.01 && !!u['uRuido'].value;
  }

  redimensionar(anchoPx: number, altoPx: number): void {
    this.rt.setSize(Math.max(1, Math.round(anchoPx * this.escala)), Math.max(1, Math.round(altoPx * this.escala)));
  }

  /** Calcula las nubes en su lienzo (antes o después del mapa, da igual: no toca la pantalla). */
  calcular(camara: THREE.PerspectiveCamera, niebla: THREE.Fog | null, segundos: number): void {
    // Con la cámara quieta basta recalcular uno de cada tres cuadros: entre cálculos el viento las corre menos de un
    // píxel. Si la cámara se mueve, cada cuadro (si no, las nubes se atrasarían respecto del relieve).
    const quieta = camara.quaternion.angleTo(this.ultimaRotacion) < 2e-4 && camara.position.distanceToSquared(this.ultimaPosicion) < 4;
    this.ultimaRotacion.copy(camara.quaternion);
    this.ultimaPosicion.copy(camara.position);
    if (quieta && this.cuadro++ % 3 !== 0) return;
    if (!quieta) this.cuadro = 1;
    this.pv.multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.pv);
    this.visibles = false;
    // píxeles por metro a 1 m de distancia, con la altura del lienzo de las nubes
    const escalaPx = this.rt.height / (2 * Math.tan(THREE.MathUtils.degToRad(camara.fov) / 2));
    c0: for (const c of this.cajas) {
      if (!c.visible) continue;
      c.geometry.boundingSphere ?? c.geometry.computeBoundingSphere();
      const radio = Math.max(c.scale.x, c.scale.y, c.scale.z);
      const dist = Math.max(1, c.position.distanceTo(camara.position) - radio);
      const px = radio / dist * escalaPx;
      if (px < TAM_MINIMO || !this.frustum.intersectsObject(c)) { c.visible = false; continue c0; }
      (c.material as THREE.ShaderMaterial).uniforms['uPasos'].value = THREE.MathUtils.lerp(16, 44, THREE.MathUtils.clamp(px / TAM_PLENO, 0, 1));
      this.visibles = true;
    }
    if (!this.visibles) return;

    // de atrás hacia adelante para que se mezclen bien si se cruzan en pantalla
    for (const c of this.cajas) {
      c.renderOrder = -c.position.distanceTo(camara.position);
      const u = (c.material as THREE.ShaderMaterial).uniforms;
      u['uTiempo'].value = segundos;
      if (niebla) { u['uNieblaCerca'].value = niebla.near; u['uNieblaLejos'].value = niebla.far; u['uColorNiebla'].value.copy(niebla.color); }
    }
    this.relieve.renderOrder = -1e9;

    const alfa = this.renderer.getClearAlpha();
    this.renderer.getClearColor(this.colorPrevio);
    this.renderer.setRenderTarget(this.rt);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear();
    this.renderer.render(this.escena, camara);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(this.colorPrevio, alfa);
  }

  /** Compone las nubes encima de lo que ya hay en pantalla (llamar después de dibujar el mapa). */
  dibujar(): void {
    if (!this.visibles) return;
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = false;
    this.renderer.render(this.escenaComponer, this.camOrto);
    this.renderer.autoClear = auto;
  }

  /** Momento del día: dirección del sol y colores con que se iluminan las nubes. */
  ponerAmbiente(a: { sol: THREE.Vector3; nubeSol: THREE.Color; nubeBaja: THREE.Color; nubeAlta: THREE.Color }): void {
    this.luz.uSol.value.copy(a.sol).normalize();
    this.luz.uNubeSol.value.copy(a.nubeSol);
    this.luz.uNubeBaja.value.copy(a.nubeBaja);
    this.luz.uNubeAlta.value.copy(a.nubeAlta);
    this.cuadro = 0;
  }

  liberar(): void {
    this.rt.dispose();
    this.geoCaja.dispose();
    for (const c of this.cajas) (c.material as THREE.Material).dispose();
    (this.relieve.material as THREE.Material).dispose();
    this.componer.geometry.dispose();
    (this.componer.material as THREE.Material).dispose();
  }
}
