// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { Geometria } from '../../mapa/utils/polyline';
import { ponerDetalleSuelo } from '../utils/detalle-suelo';
import { cedente } from '../utils/ceder';
import { ALZA_ELEGIDA, EXAGERACION, SALTO_ID } from './comun';
import type { CapaAmbiente } from './ambiente';
import type { CapaCielo } from './cielo';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/** Resolución del croquis pintado sobre el terreno (ancho en píxeles). */
const ANCHO_TEXTURA = 3072;
const ANCHO_RESALTE = 1024;
/** Contorno de las veredas sobre la textura: grosor en píxeles (antes 2), opacidad y puntos redondos. */
const CONTORNO_ZONA_GROSOR = 3.4;
const CONTORNO_ZONA_OPACIDAD = 0.85;
/** Cuánto se oscurece el terreno bajo el centro de una nube. */
const SOMBRA_NUBE = 0.38;
/** celdas (de unos 23 m) por lado de cada tesela del terreno */
const TESELA_TERRENO = 64;
/** Opacidad del velo de color de las veredas sobre la imagen satelital. */
const VELO_VEREDA = 0.2;
/** Ajuste de tono de la foto satelital: más clara, sin desenfoque. */
const TONO_FOTO = 'brightness(1.4) contrast(0.95) saturate(1.1)';
/** Separación (m) de las muestras con que se ubica el nombre de cada municipio vecino en la parte que se ve de él. */
const PASO_MUESTRA_VECINO = 180;

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoRelieve = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'aisladas' | 'alto' | 'alturaEn' | 'alzado' | 'alzadoGpu' | 'ancho' | 'bordeClaves' | 'bordeMunicipio' | 
  'bordesHover' | 'cantera' | 'capaAmbiente' | 'capaCielo' | 'capaTerreno' | 'capas' | 'contenedorRotulos' | 'ctxIds' | 
  'ctxVecinos' | 'elegida' | 'enCapa' | 'foto' | 'hover' | 'lat0' | 'lienzoConZonas' | 'lienzoIds' | 'lienzoLimpio' | 'ligero' | 'perfil' | 
  'lon0' | 'mLat' | 'mLon' | 'mapaIds' | 'modoFoto' | 'pesoBorde' | 'piezas' | 'proxy' | 'registrarCapa' | 'relieve' | 
  'renderer' | 'rtNubes' | 'sombraCantera' | 'sombraSucia' | 'sombraTerreno' | 'terreno' | 'teselas' | 'texturaColor' | 
  'texturaResalte' | 'uSombraNubes' | 'vecinoHover' | 'vecinos' | 'destruido'>;

/**
 * T19 · Relieve y ortofoto: el croquis pintado sobre el terreno, la malla del relieve (con su faldón y la cantera), el borde del municipio y de los vecinos, el alzado de las veredas y el resalte de la vereda elegida.
 */
export class CapaRelieve {
  constructor(private readonly c: EntornoRelieve) {}

  private lienzoResalte!: HTMLCanvasElement;
  private ctxResalte!: CanvasRenderingContext2D;
  private normalesPendientes = false;
  private filasTerreno = 0;
  private piezasMovidas = new Set<number>();
  private contorno: Geometria = [];

  /** Traza los anillos de una geometría (lat/lon) sobre un canvas que cubre todo el bbox. */
  private trazar(ctx: CanvasRenderingContext2D, g: Geometria, w: number, h: number): void {
    const [o, s, e, n] = this.c.relieve.bbox;
    ctx.beginPath();
    for (const poligono of g) {
      for (const anillo of poligono) {
        anillo.forEach(([lat, lon], i) => {
          const x = (lon - o) / (e - o) * w, y = (n - lat) / (n - s) * h;
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.closePath();
      }
    }
  }

  pintarTerreno(contorno: Geometria): void {
    const W = this.c.perfil.anchoTextura, H = Math.round(W * this.c.alto / this.c.ancho);

    // textura del terreno
    const color = document.createElement('canvas');
    color.width = W; color.height = H;
    const c = color.getContext('2d')!;
    // fondo: la imagen satelital de la montaña
    if (this.c.foto) {
      this.pintarFoto(c, W, H);
    } else {
      c.fillStyle = '#7c9a62';
      c.fillRect(0, 0, W, H);
    }
    // copia sin las zonas dibujadas, para el modo fotografía
    this.c.lienzoLimpio = document.createElement('canvas');
    this.c.lienzoLimpio.width = W; this.c.lienzoLimpio.height = H;
    this.c.lienzoLimpio.getContext('2d')!.drawImage(color, 0, 0);
    this.c.lienzoConZonas = color;
    this.contorno = contorno;
    this.pintarEncima(c, contorno, W, H);

    this.c.texturaColor = new THREE.CanvasTexture(color);
    this.c.texturaColor.colorSpace = THREE.SRGBColorSpace;
    this.c.texturaColor.anisotropy = this.c.renderer.capabilities.getMaxAnisotropy();

    // mapa de identificadores: cada vereda con un rojo distinto, para elegirla con el cursor
    this.c.lienzoIds = document.createElement('canvas');
    this.c.lienzoIds.width = W; this.c.lienzoIds.height = H;
    this.c.ctxIds = this.c.lienzoIds.getContext('2d', { willReadFrequently: true })!;
    this.c.ctxIds.fillStyle = '#000';
    this.c.ctxIds.fillRect(0, 0, W, H);
    this.c.piezas.forEach((p, i) => {
      this.trazar(this.c.ctxIds, p.geometria, W, H);
      this.c.ctxIds.fillStyle = `rgb(${(i + 1) * SALTO_ID},0,0)`;
      this.c.ctxIds.fill('evenodd');
    });

    // capa transparente de resalte (se repinta al pasar el cursor)
    this.lienzoResalte = document.createElement('canvas');
    this.lienzoResalte.width = ANCHO_RESALTE;
    this.lienzoResalte.height = Math.round(ANCHO_RESALTE * this.c.alto / this.c.ancho);
    this.ctxResalte = this.lienzoResalte.getContext('2d')!;
    this.c.texturaResalte = new THREE.CanvasTexture(this.lienzoResalte);
    // sin conversión de color: el shader del terreno la mezcla ya codificada, como lo hacía la capa transparente
    this.c.texturaResalte.colorSpace = THREE.NoColorSpace;
  }

  /** Lo que va sobre la foto: el velo y el límite de cada vereda, los vecinos apagados y el borde del municipio. */
  private pintarEncima(c: CanvasRenderingContext2D, contorno: Geometria, anchoPx: number, altoPx: number): void {
    c.save();
    // T47: se dibuja siempre en las medidas del croquis completo (grosores y trama iguales) y se escala al del perfil
    const k = anchoPx / ANCHO_TEXTURA, W = ANCHO_TEXTURA, H = altoPx / k;
    c.scale(k, k);
    // encima, un velo muy tenue del color de cada vereda y sus límites finos
    c.lineJoin = 'round';
    for (const p of this.c.piezas) {
      this.trazar(c, p.geometria, W, H);
      c.globalAlpha = VELO_VEREDA;
      c.fillStyle = p.color;
      c.fill('evenodd');
      // límite de la vereda: punteado espaciado (interlineado), translúcido y grueso (12 px)
      c.globalAlpha = CONTORNO_ZONA_OPACIDAD;
      c.lineWidth = CONTORNO_ZONA_GROSOR;
      c.lineCap = 'round';
      // rayitas de mapa del tesoro: con la punta redondeada cada raya mide ~2.4 veces el grosor y deja ~1.6 de hueco
      c.setLineDash([CONTORNO_ZONA_GROSOR * 1.4, CONTORNO_ZONA_GROSOR * 2.6]);
      c.strokeStyle = '#ffffff';
      c.stroke();
      c.setLineDash([]);
    }
    c.globalAlpha = 1;
    c.lineCap = 'butt';
    this.pintarVecinos(c, contorno, W, H);
    this.trazar(c, contorno, W, H);
    c.lineWidth = 4;
    c.strokeStyle = 'rgba(255,255,255,.95)';
    c.stroke();
    c.restore();
  }

  /**
   * T43 · Cambia la foto de un rectángulo del croquis por una de más resolución (capas/terreno-niveles.ts), en el limpio
   * del modo foto y en el de las zonas, donde se vuelve a pintar encima lo de siempre.
   */
  ponerFoto(foto: CanvasImageSource, dx: number, dy: number, dw: number, dh: number, zona: { x: number; y: number; w: number; h: number }): void {
    for (const lienzo of [this.c.lienzoLimpio, this.c.lienzoConZonas]) {
      const c = lienzo.getContext('2d')!;
      c.save();
      c.beginPath();
      c.rect(zona.x, zona.y, zona.w, zona.h);
      c.clip();
      c.filter = TONO_FOTO;
      c.drawImage(foto, dx, dy, dw, dh);
      c.filter = 'none';
      if (lienzo === this.c.lienzoConZonas) this.pintarEncima(c, this.contorno, lienzo.width, lienzo.height);
      c.restore();
    }
  }

  /**
   * Zonas limítrofes: lo que ya es de otro municipio se apaga con un velo gris pizarra y un rayado diagonal, y la
   * frontera entre dos vecinos queda en línea discontinua; así se distingue de un vistazo de las veredas propias.
   */
  private pintarVecinos(c: CanvasRenderingContext2D, contorno: Geometria, W: number, H: number): void {
    if (!this.c.vecinos.length) return;
    const trama = document.createElement('canvas');
    trama.width = trama.height = 22;
    const t = trama.getContext('2d')!;
    t.strokeStyle = 'rgba(255,255,255,.55)';
    t.lineWidth = 2.2;
    t.beginPath();
    for (const d of [-22, 0, 22]) { t.moveTo(d, 22); t.lineTo(d + 22, 0); }
    t.stroke();
    const rayado = c.createPattern(trama, 'repeat')!;
    c.save();
    // fuera de Girardota (por si un contorno vecino se monta unos metros sobre el propio)
    c.beginPath();
    c.rect(0, 0, W, H);
    this.trazarAnillos(c, contorno, W, H);
    c.clip('evenodd');
    for (const v of this.c.vecinos) {
      this.trazar(c, v.geometria, W, H);
      // la foto pierde casi todo el color: lo de afuera se lee gris frente al verde vivo de Girardota
      c.globalCompositeOperation = 'saturation';
      c.globalAlpha = 0.8;
      c.fillStyle = '#808080';
      c.fill('evenodd');
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 0.26;
      c.fillStyle = '#2f3d4c';
      c.fill('evenodd');
      c.globalAlpha = 0.3;
      c.fillStyle = rayado;
      c.fill('evenodd');
    }
    c.globalAlpha = 0.8;
    c.lineWidth = 3.2;
    c.lineCap = 'round';
    c.setLineDash([12, 9]);
    c.strokeStyle = '#e8edf2';
    for (const v of this.c.vecinos) { this.trazar(c, v.geometria, W, H); c.stroke(); }
    c.setLineDash([]);
    c.restore();
  }

  /** Como trazar, pero sin abrir un camino nuevo: suma los anillos al camino en curso. */
  private trazarAnillos(ctx: CanvasRenderingContext2D, g: Geometria, w: number, h: number): void {
    const [o, s, e, n] = this.c.relieve.bbox;
    for (const poligono of g) {
      for (const anillo of poligono) {
        anillo.forEach(([lat, lon], i) => {
          const x = (lon - o) / (e - o) * w, y = (n - lat) / (n - s) * h;
          if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.closePath();
      }
    }
  }

  /**
   * Muestras de cada municipio vecino dentro del relieve (y fuera de Girardota), en una rejilla de PASO_MUESTRA_VECINO
   * metros: el nombre se pone en la que quede más al centro de la parte que se ve en pantalla.
   */
  muestrearVecinos(contorno: Geometria): void {
    const nx = Math.ceil(this.c.ancho / PASO_MUESTRA_VECINO), ny = Math.ceil(this.c.alto / PASO_MUESTRA_VECINO);
    const lienzo = document.createElement('canvas');
    lienzo.width = nx; lienzo.height = ny;
    const ctx = lienzo.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, nx, ny);
    this.c.vecinos.forEach((v, i) => { this.trazar(ctx, v.geometria, nx, ny); ctx.fillStyle = `rgb(${(i + 1) * 30},0,0)`; ctx.fill('evenodd'); });
    this.trazar(ctx, contorno, nx, ny);
    ctx.fillStyle = '#000';
    ctx.fill('evenodd');
    const px = ctx.getImageData(0, 0, nx, ny).data;
    const [o, s, e, n] = this.c.relieve.bbox;
    const listas = this.c.vecinos.map(() => [] as number[]);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = (j * nx + i) * 4, r = px[k];
      // el borde suavizado mezcla colores: solo cuentan los píxeles con el valor exacto de un vecino
      if (!r || r % 30 || px[k + 1] || px[k + 2]) continue;
      const lon = o + (i + 0.5) / nx * (e - o), lat = n - (j + 0.5) / ny * (n - s);
      listas[r / 30 - 1]?.push(this.c.aX(lon), this.c.alturaEn(lon, lat) + 50, this.c.aZ(lat));
    }
    this.c.vecinos.forEach((v, i) => {
      const l = listas[i], m = l.length / 3;
      v.xs = new Float32Array(m); v.ys = new Float32Array(m); v.zs = new Float32Array(m);
      for (let q = 0; q < m; q++) { v.xs[q] = l[q * 3]; v.ys[q] = l[q * 3 + 1]; v.zs[q] = l[q * 3 + 2]; }
    });
    // solo los que de verdad asoman en el relieve
    this.c.vecinos = this.c.vecinos.filter(v => v.xs.length >= 6);
    // croquis de ~30 m por píxel para el hover (el de las veredas no se toca: muchas cosas leen idEn)
    const fw = Math.round(this.c.ancho / 30), fh = Math.round(this.c.alto / 30);
    const fino = document.createElement('canvas');
    fino.width = fw; fino.height = fh;
    const cf = fino.getContext('2d', { willReadFrequently: true })!;
    cf.fillStyle = '#000';
    cf.fillRect(0, 0, fw, fh);
    this.c.vecinos.forEach((v, i) => { this.trazar(cf, v.geometria, fw, fh); cf.fillStyle = `rgb(${(i + 1) * 30},0,0)`; cf.fill('evenodd'); });
    this.trazar(cf, contorno, fw, fh);
    cf.fillStyle = '#000';
    cf.fill('evenodd');
    this.c.ctxVecinos = cf;
    for (const v of this.c.vecinos) {
      v.rotulo.className = 'rot limitrofe';
      v.rotulo.style.display = 'none';
      const nombre = document.createElement('b');
      nombre.textContent = v.nombre;
      const nota = document.createElement('small');
      nota.textContent = 'Municipio vecino';
      v.rotulo.append(nombre, nota);
      this.c.contenedorRotulos.nativeElement.appendChild(v.rotulo);
    }
  }

  /** La foto satelital tal cual, solo aclarada para que el terreno se vea más luminoso. */
  private pintarFoto(c: CanvasRenderingContext2D, w: number, h: number): void {
    c.filter = TONO_FOTO;
    c.imageSmoothingQuality = 'high';          // T43: al abrir es la foto a media resolución, estirada
    c.drawImage(this.c.foto!, 0, 0, w, h);
    c.filter = 'none';
  }

  /**
   * T46: por tramos. Hecho de un tirón era una sola tarea de 4 s en un teléfono (la página no atendía ni un toque); ahora cede el
   * hilo entre pasos y dentro de cada bucle largo. Devuelve false si se salió del mapa a medias.
   */
  async construirTerreno(): Promise<boolean> {
    const { nx, ny, bbox: [o, s, e, n] } = this.c.relieve;
    const ceder = cedente();
    const malla = async (paso: number, conHueco = false) => {
      const cx = Math.floor((nx - 1) / paso), cy = Math.floor((ny - 1) / paso);
      const pos = new Float32Array((cx + 1) * (cy + 1) * 3);
      const uv = new Float32Array((cx + 1) * (cy + 1) * 2);
      for (let j = 0; j <= cy; j++) {
        await ceder();
        for (let i = 0; i <= cx; i++) {
          const u = Math.min(i * paso, nx - 1) / (nx - 1), v = Math.min(j * paso, ny - 1) / (ny - 1);
          const lon = o + u * (e - o), lat = n - v * (n - s);
          const k = j * (cx + 1) + i;
          pos.set([this.c.aX(lon), this.c.alturaEn(lon, lat), this.c.aZ(lat)], k * 3);
          uv.set([u, 1 - v], k * 2);
        }
      }
      const idx = new Uint32Array(cx * cy * 6);
      let t = 0;
      for (let j = 0; j < cy; j++) {
        await ceder();
        for (let i = 0; i < cx; i++) {
          // el hueco de la cantera lo llena su parche fino; el terreno de ahí no debe tapar el foso ni sombrearlo
          if (conHueco && this.c.cantera?.hueco(i * paso, j * paso, paso)) continue;
          const a = j * (cx + 1) + i, b = a + 1, c = a + cx + 1, d = c + 1;
          idx.set([a, c, b, b, c, d], t);
          t += 6;
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setIndex(new THREE.BufferAttribute(conHueco ? idx.slice(0, t) : idx, 1));
      g.computeVertexNormals();
      return { g, cx, cy, pos };
    };

    const fino = await malla(1);
    if (this.c.destruido) return false;
    fino.g.setAttribute('aCavidad', new THREE.BufferAttribute(await this.cavidades(fino.pos, fino.cx + 1, fino.cy + 1, ceder), 1));
    await this.prepararVertices(fino.g, fino.pos, ceder);
    if (this.c.destruido) return false;
    this.c.capaTerreno = this.c.capas[this.c.capas.length - 1];
    this.filasTerreno = fino.cx + 1;
    this.c.capaCielo.crearTexturaNubes();
    const material = new THREE.MeshStandardMaterial({ map: this.c.texturaColor, roughness: 1, metalness: 0 });
    // Las caras casi verticales (el corte de una vereda levantada) se pintan de tierra con estratos en vez
    // de la foto estirada. La inclinación sale de las derivadas, así que no depende de normales desactualizadas.
    material.onBeforeCompile = shader => {
      shader.uniforms['uNubesTex'] = { value: this.c.rtNubes.texture };
      shader.uniforms['uCaja'] = { value: new THREE.Vector4(-this.c.ancho / 2, -this.c.alto / 2, this.c.ancho, this.c.alto) };
      shader.uniforms['uResalte'] = { value: this.c.texturaResalte };
      shader.uniforms['uSombraNubes'] = this.c.uSombraNubes;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vPos;\nattribute float aCavidad;\nvarying float vCavidad;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPos = position;\nvCavidad = aCavidad;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vPos;
          varying float vCavidad;
          uniform sampler2D uResalte;
          uniform sampler2D uNubesTex;
          uniform float uSombraNubes;
          uniform vec4 uCaja;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          float inclinacion = abs(normalize(cross(dFdx(vPos), dFdy(vPos))).y);
          float roca = 1.0 - smoothstep(0.30, 0.55, inclinacion);
          float estrato = 0.5 + 0.5 * sin(vPos.y * 0.11);
          vec3 tierra = mix(vec3(0.40, 0.28, 0.18), vec3(0.60, 0.46, 0.30), estrato);
          diffuseColor.rgb = mix(diffuseColor.rgb, tierra, roca);
          // oclusión de cañadas y quebradas, calculada una vez al cargar (ver cavidades)
          diffuseColor.rgb *= vCavidad;
          // sombra de las nubes: se calcula aparte en una textura que cubre todo el terreno (ver pintarNubes)
          float despejado = texture2D(uNubesTex, (vPos.xz - uCaja.xy) / uCaja.zw).r;
          vec3 sombraNube = vec3(1.0) - vec3(${SOMBRA_NUBE.toFixed(2)}, ${(SOMBRA_NUBE * 0.8).toFixed(2)}, ${(SOMBRA_NUBE * 0.55).toFixed(2)}) * uSombraNubes;
          diffuseColor.rgb *= mix(sombraNube, vec3(1.0), despejado);`)
        // resalte de la vereda: se mezcla sin iluminar, ya codificado, y no se pinta sobre las paredes verticales
        // (ahí se vería la textura estirada); antes era una segunda pasada transparente sobre todo el terreno
        .replace('#include <colorspace_fragment>', `#include <colorspace_fragment>
          if (inclinacion >= 0.55) {
            vec4 resalte = texture2D(uResalte, vMapUv);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, resalte.rgb, resalte.a);
          }`);
    };
    ponerDetalleSuelo(material, this.c.ligero);
    // La malla completa queda fuera de la escena (de ella se recalculan las normales); lo que se dibuja son teselas
    // de TESELA_TERRENO celdas que comparten sus vértices pero tienen su propio índice, para que la GPU descarte las que no se ven.
    this.c.terreno = new THREE.Mesh(fino.g, material);
    const { cx, cy, pos } = fino;
    const normal = fino.g.getAttribute('normal'), uv = fino.g.getAttribute('uv'), posicion = fino.g.getAttribute('position');
    const filas = (cx + 1);
    for (let j0 = 0; j0 < cy; j0 += TESELA_TERRENO) {
      await ceder();
      for (let i0 = 0; i0 < cx; i0 += TESELA_TERRENO) {
        const i1 = Math.min(i0 + TESELA_TERRENO, cx), j1 = Math.min(j0 + TESELA_TERRENO, cy);
        const idx = new Uint32Array((i1 - i0) * (j1 - j0) * 6);
        let t = 0;
        for (let j = j0; j < j1; j++) {
          for (let i = i0; i < i1; i++) {
            if (this.c.cantera?.hueco(i, j)) continue;       // lo cubre el parche de la cantera
            const a = j * filas + i, b = a + 1, c = a + filas, d = c + 1;
            idx.set([a, c, b, b, c, d], t);
            t += 6;
          }
        }
        if (!t) continue;
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', posicion);
        g.setAttribute('normal', normal);
        g.setAttribute('uv', uv);
        g.setAttribute('aCavidad', fino.g.getAttribute('aCavidad'));
        g.setIndex(new THREE.BufferAttribute(idx.slice(0, t), 1));
        // esfera de recorte a partir de la caja de la tesela, con holgura por si una vereda se levanta
        const caja = new THREE.Box3();
        for (let j = j0; j <= j1; j++) {
          for (let i = i0; i <= i1; i++) caja.expandByPoint(new THREE.Vector3(pos[(j * filas + i) * 3], pos[(j * filas + i) * 3 + 1], pos[(j * filas + i) * 3 + 2]));
        }
        g.boundingSphere = caja.getBoundingSphere(new THREE.Sphere());
        g.boundingSphere.radius += ALZA_ELEGIDA + 30;
        const malla = new THREE.Mesh(g, material);
        malla.receiveShadow = true;
        this.c.enCapa('terreno/tesela', malla);
        this.c.teselas.push({ malla, i0, i1, j0, j1 });
      }
    }

    // La sombra del relieve la proyecta una malla a la mitad de resolución (4 veces menos triángulos), un poco
    // más baja para que no sombree la superficie fina. Solo está visible mientras se repinta el mapa de sombras.
    if (this.c.destruido) return false;
    this.c.sombraTerreno = new THREE.Mesh((await malla(2, true)).g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    this.c.sombraTerreno.position.y = -2;
    this.c.sombraTerreno.castShadow = true;
    this.c.sombraTerreno.frustumCulled = false;
    this.c.sombraTerreno.visible = false;
    this.c.enCapa('terreno/sombra del relieve', this.c.sombraTerreno);

    // malla gruesa fuera de la escena: sirve para elegir con el cursor sin recorrer 600 mil triángulos
    this.c.proxy = new THREE.Mesh((await malla(8)).g);

    if (this.c.destruido) return false;
    await this.construirCantera(material, ceder);
    this.construirFaldon(fino.pos, fino.cx, fino.cy);
    return !this.c.destruido;
  }

  /**
   * Cantera: un parche de terreno de 2,5 m con bancos escalonados que ocupa el hueco que se dejó en la malla de 25 m. Usa la misma
   * foto y el mismo sombreado del terreno (nubes, oclusión), pero las paredes casi verticales (los taludes de cada banco) se
   * pintan de roca caliza con vetas por altura, y el fondo se oscurece con la profundidad. El lago es una lámina de agua más baja
   * que el fondo del foso.
   */
  private async construirCantera(terreno: THREE.MeshStandardMaterial, ceder: () => Promise<void>): Promise<void> {
    const c = this.c.cantera;
    if (!c) return;
    const { nx, ny } = c, [o, s, e, n] = c.bbox, [ro, rs, re, rn] = this.c.relieve.bbox;
    const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const lon = o + i / (nx - 1) * (e - o), lat = n - j / (ny - 1) * (n - s), k = j * nx + i;
        pos.set([this.c.aX(lon), this.c.alturaEn(lon, lat), this.c.aZ(lat)], k * 3);
        uv.set([(lon - ro) / (re - ro), 1 - (rn - lat) / (rn - rs)], k * 2);
      }
    }
    const idx = new Uint32Array((nx - 1) * (ny - 1) * 6);
    let t = 0;
    for (let j = 0; j < ny - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i, b = a + 1, d = a + nx, f = d + 1;
        idx.set([a, d, b, b, d, f], t);
        t += 6;
      }
    }
    // pendiente de cada nodo (gradiente por diferencias centrales, en m/m) → cuánto es pared de roca; y oclusión por profundidad
    const paso = (e - o) / (nx - 1) * this.c.mLon;
    const roca = new Float32Array(nx * ny), cavidad = new Float32Array(nx * ny), grava = new Float32Array(nx * ny);
    const suave = (a: number, b: number, v: number) => { const q = Math.min(1, Math.max(0, (v - a) / (b - a))); return q * q * (3 - 2 * q); };
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const k = j * nx + i;
        const gx = (pos[(j * nx + Math.min(i + 1, nx - 1)) * 3 + 1] - pos[(j * nx + Math.max(i - 1, 0)) * 3 + 1]) / (2 * paso);
        const gz = (pos[(Math.min(j + 1, ny - 1) * nx + i) * 3 + 1] - pos[(Math.max(j - 1, 0) * nx + i) * 3 + 1]) / (2 * paso);
        roca[k] = suave(0.75, 1.9, Math.hypot(gx, gz));
        cavidad[k] = 1 - 0.4 * Math.min(1, Math.max(0, -c.desn[k] / 24));
        grava[k] = suave(1.5, 7, -c.desn[k]);          // dentro del foso la foto (verde de rastrojo) se vuelve grava gris, como en la captura
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setAttribute('aCavidad', new THREE.BufferAttribute(cavidad, 1));
    g.setAttribute('aRoca', new THREE.BufferAttribute(roca, 1));
    g.setAttribute('aGrava', new THREE.BufferAttribute(grava, 1));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({ map: this.c.texturaColor, roughness: 1, metalness: 0 });
    material.onBeforeCompile = (shader, renderer) => {
      terreno.onBeforeCompile(shader, renderer);
      shader.vertexShader = shader.vertexShader
        .replace('varying float vCavidad;', 'varying float vCavidad;\nattribute float aRoca;\nattribute float aGrava;\nvarying float vRoca;\nvarying float vGrava;')
        .replace('vCavidad = aCavidad;', 'vCavidad = aCavidad;\nvRoca = aRoca;\nvGrava = aGrava;');
      shader.fragmentShader = shader.fragmentShader
        .replace('varying float vCavidad;', 'varying float vCavidad;\nvarying float vRoca;\nvarying float vGrava;')
        .replace('diffuseColor.rgb = mix(diffuseColor.rgb, tierra, roca);', `
          float luzFoto = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          vec3 gravaGris = mix(vec3(0.52, 0.50, 0.46), vec3(0.74, 0.72, 0.66), smoothstep(0.08, 0.45, luzFoto));
          diffuseColor.rgb = mix(diffuseColor.rgb, gravaGris, vGrava * 0.75);
          float paredC = max(roca, vRoca);
          float banda = 0.5 + 0.5 * sin(vPos.y * 0.85);
          float veta = 0.5 + 0.5 * sin(vPos.y * 0.31 + 1.7);
          vec3 piedra = mix(vec3(0.70, 0.67, 0.60), vec3(0.50, 0.47, 0.41), banda * 0.55);
          piedra = mix(piedra, vec3(0.66, 0.52, 0.36), smoothstep(0.6, 0.95, veta) * 0.55);
          diffuseColor.rgb = mix(diffuseColor.rgb, piedra, paredC);`);
    };
    material.customProgramCacheKey = () => 'cantera';
    const malla = new THREE.Mesh(g, material);
    malla.receiveShadow = true;
    this.c.enCapa('cantera/foso', malla);
    // al levantar una vereda el parche sube con ella, como el terreno de al lado
    await this.prepararVertices(g, pos, ceder);
    g.computeBoundingSphere();
    g.boundingSphere!.radius += ALZA_ELEGIDA + 30;

    // el relieve del foso proyecta su sombra sobre sí mismo (el terreno de la malla, hundido aparte, no lo hace)
    this.c.sombraCantera = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    this.c.sombraCantera.position.y = -1.2;
    this.c.sombraCantera.castShadow = true;
    this.c.sombraCantera.frustumCulled = false;
    this.c.sombraCantera.visible = false;
    this.c.enCapa('cantera/sombra del foso', this.c.sombraCantera);

    // lago de la cantera: lámina de agua turquesa por debajo del fondo del foso
    const poli = c.datos.agua.poligono.map(([lo, la]) => new THREE.Vector2(this.c.aX(lo), this.c.aZ(la)));
    const tris = THREE.ShapeUtils.triangulateShape(poli, []);
    const y = (c.datos.agua.nivel - this.c.relieve.min) * EXAGERACION;
    const gp = new THREE.BufferGeometry();
    gp.setAttribute('position', new THREE.Float32BufferAttribute(poli.flatMap(p => [p.x, y, p.y]), 3));
    gp.setIndex(tris.flat());
    gp.computeVertexNormals();
    const agua = new THREE.Mesh(gp, new THREE.MeshStandardMaterial({ color: '#3d9c8c', roughness: 0.25, metalness: 0, transparent: true, opacity: 0.9, side: THREE.DoubleSide }));
    // sin forceSinglePass (a diferencia de las cintas y halos): recibe sombra, y en una sola pasada la normal de la cara
    // de atrás no se invierte en el vértice, lo que corre la sombra (normalBias) y oscurece la orilla del lago
    agua.receiveShadow = true;
    this.c.enCapa('cantera/lago', agua);
  }

  /** Registra el croquis de identificadores y agrupa los vértices del terreno por vereda. */
  private async prepararVertices(g: THREE.BufferGeometry, pos: Float32Array, ceder: () => Promise<void>): Promise<void> {
    const n = pos.length / 3;
    const W = this.c.lienzoIds.width, H = this.c.lienzoIds.height;
    const datos = this.c.ctxIds.getImageData(0, 0, W, H).data;
    this.c.mapaIds = new Uint8Array(W * H);
    for (let q = 0; q < W * H; q++) {
      if (!(q & 0x3fff)) await ceder();
      const r = datos[q * 4];
      if (r && !datos[q * 4 + 1] && !datos[q * 4 + 2] && !(r % SALTO_ID)) this.c.mapaIds[q] = r / SALTO_ID;
    }
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    const ids = new Array<number>(n), pesos = new Float32Array(n);
    for (let k = 0; k < n; k++) {
      if (!(k & 0x1fff)) await ceder();
      const x = Math.min(W - 1, Math.round(uv.getX(k) * (W - 1)));
      const y = Math.min(H - 1, Math.round((1 - uv.getY(k)) * (H - 1)));
      ids[k] = this.c.mapaIds[y * W + x] - 1;
      if (ids[k] >= 0) pesos[k] = this.c.pesoBorde(this.c.lon0 + pos[k * 3] / this.c.mLon, this.c.lat0 - pos[k * 3 + 2] / this.c.mLat, ids[k]);
    }
    this.c.registrarCapa(g.getAttribute('position') as THREE.BufferAttribute, ids, pesos);
  }

  /** Esfera de recorte con holgura: al levantar una vereda los vértices suben hasta ALZA_ELEGIDA metros. */
  /**
   * Oclusión ambiental del relieve, horneada por vértice una sola vez: cuánto está cada punto por debajo del promedio de
   * su entorno (~70 m). Las cañadas, quebradas y cortes quedan algo más oscuros, como en la luz real donde llega menos
   * cielo; las lomas no cambian. Promedio por tabla de sumas acumuladas: lineal en el número de vértices.
   */
  private async cavidades(pos: Float32Array, filas: number, cols: number, ceder: () => Promise<void>): Promise<Float32Array> {
    const n = filas * cols, out = new Float32Array(n);
    const celda = Math.max(1, Math.hypot(pos[3] - pos[0], pos[5] - pos[2]));
    const r = Math.max(1, Math.round(70 / celda));
    const suma = new Float64Array((filas + 1) * (cols + 1));
    for (let j = 0; j < cols; j++) {
      await ceder();
      let fila = 0;
      for (let i = 0; i < filas; i++) {
        fila += pos[(j * filas + i) * 3 + 1];
        suma[(j + 1) * (filas + 1) + i + 1] = suma[j * (filas + 1) + i + 1] + fila;
      }
    }
    // hondura (m del modelo) a la que la oclusión es plena y cuánto oscurece como máximo
    const plena = 14 * EXAGERACION, maximo = 0.3;
    for (let j = 0; j < cols; j++) {
      await ceder();
      const j0 = Math.max(0, j - r), j1 = Math.min(cols - 1, j + r);
      for (let i = 0; i < filas; i++) {
        const i0 = Math.max(0, i - r), i1 = Math.min(filas - 1, i + r);
        const total = suma[(j1 + 1) * (filas + 1) + i1 + 1] - suma[j0 * (filas + 1) + i1 + 1] - suma[(j1 + 1) * (filas + 1) + i0] + suma[j0 * (filas + 1) + i0];
        const media = total / ((i1 - i0 + 1) * (j1 - j0 + 1));
        const hondo = Math.min(1, Math.max(0, media - pos[(j * filas + i) * 3 + 1]) / plena);
        out[j * filas + i] = 1 - maximo * hondo * (2 - hondo);
      }
    }
    return out;
  }

  /** Costados de la "maqueta": una cortina que baja desde el borde del terreno. */
  private construirFaldon(pos: Float32Array, cx: number, cy: number): void {
    const base = -260;
    const de = (i: number, j: number) => (j * (cx + 1) + i) * 3;
    const borde: number[] = [];
    for (let i = 0; i <= cx; i++) borde.push(de(i, 0));
    for (let j = 1; j <= cy; j++) borde.push(de(cx, j));
    for (let i = cx - 1; i >= 0; i--) borde.push(de(i, cy));
    for (let j = cy - 1; j > 0; j--) borde.push(de(0, j));
    const v: number[] = [];
    for (let k = 0; k < borde.length; k++) {
      const a = borde[k], b = borde[(k + 1) % borde.length];
      v.push(pos[a], pos[a + 1], pos[a + 2], pos[a], base, pos[a + 2], pos[b], pos[b + 1], pos[b + 2],
        pos[b], pos[b + 1], pos[b + 2], pos[a], base, pos[a + 2], pos[b], base, pos[b + 2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: '#9a7d58', roughness: 1, side: THREE.DoubleSide }));
    m.receiveShadow = true;
    this.c.enCapa('terreno/faldón', m);

    // base de la maqueta: cierra el fondo para verla desde abajo
    const tapa = new THREE.Mesh(new THREE.PlaneGeometry(this.c.ancho, this.c.alto),
      new THREE.MeshBasicMaterial({ color: '#8a6f4c', side: THREE.DoubleSide }));
    tapa.rotation.x = Math.PI / 2;
    this.c.capaAmbiente.registrarSinLuz(tapa.material);
    tapa.position.y = base;
    this.c.enCapa('terreno/base de la maqueta', tapa);
  }

  /** Muro translúcido sobre el límite municipal: separa la "isla" de sus vecinos. */
  construirBorde(contorno: Geometria, tono: number): void {
    const v: number[] = [];
    const linea: number[] = [];
    const ALTO = 220;
    for (const poligono of contorno) {
      const anillo = poligono[0];
      for (let i = 0; i < anillo.length; i++) {
        const [la, lo] = anillo[i];
        const [lb, lob] = anillo[(i + 1) % anillo.length];
        const ya = this.c.alturaEn(lo, la), yb = this.c.alturaEn(lob, lb);
        const ax = this.c.aX(lo), az = this.c.aZ(la), bx = this.c.aX(lob), bz = this.c.aZ(lb);
        v.push(ax, ya, az, ax, ya + ALTO, az, bx, yb, bz, bx, yb, bz, ax, ya + ALTO, az, bx, yb + ALTO, bz);
        linea.push(ax, ya + ALTO, az, bx, yb + ALTO, bz);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    const muro = new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: new THREE.Color().setHSL((((tono % 360) + 360) % 360) / 360, 0.65, 0.5),
      transparent: true, opacity: 0.28, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, toneMapped: false,
    }));
    this.c.enCapa('borde municipal/muro', muro);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.Float32BufferAttribute(linea, 3));
    const lineaBorde = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#ffffff', toneMapped: false }));
    this.c.enCapa('borde municipal/línea', lineaBorde);
    this.c.bordeMunicipio = [muro, lineaBorde];
  }

  /**
   * Recalcula las normales solo de las veredas que se movieron y de los vértices que las rodean, con el mismo
   * criterio de computeVertexNormals (suma de normales de las caras, ponderada por área).
   */
  private actualizarNormalesTerreno(): void {
    const filas = this.filasTerreno;
    const pos = this.c.capaTerreno.atributo.array as Float32Array;
    const normal = this.c.terreno.geometry.getAttribute('normal') as THREE.BufferAttribute;
    const total = pos.length / 3, columnas = total / filas;
    const afectados = new Set<number>();
    for (const id of this.piezasMovidas) {
      for (const k of this.c.capaTerreno.porPieza[id]) {
        const i = k % filas, j = Math.floor(k / filas);
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            if (i + di >= 0 && i + di < filas && j + dj >= 0 && j + dj < columnas) afectados.add((j + dj) * filas + i + di);
          }
        }
      }
    }
    this.piezasMovidas.clear();
    const salida = normal.array as Float32Array;
    let nx = 0, ny = 0, nz = 0;
    // suma la normal de la cara (A, B, C), con el mismo orden de vértices que usa three.js
    const cara = (a: number, b: number, c: number) => {
      const ax = pos[a * 3] - pos[b * 3], ay = pos[a * 3 + 1] - pos[b * 3 + 1], az = pos[a * 3 + 2] - pos[b * 3 + 2];
      const cx = pos[c * 3] - pos[b * 3], cy = pos[c * 3 + 1] - pos[b * 3 + 1], cz = pos[c * 3 + 2] - pos[b * 3 + 2];
      nx += cy * az - cz * ay;
      ny += cz * ax - cx * az;
      nz += cx * ay - cy * ax;
    };
    for (const v of afectados) {
      const i = v % filas, j = Math.floor(v / filas);
      nx = ny = nz = 0;
      // cada celda (ci, cj) tiene las caras (a, c, b) y (b, c, d), con a = (ci, cj), b = a + 1, c = a + filas, d = c + 1
      for (let cj = j - 1; cj <= j; cj++) {
        for (let ci = i - 1; ci <= i; ci++) {
          if (ci < 0 || cj < 0 || ci >= filas - 1 || cj >= columnas - 1) continue;
          const a = cj * filas + ci, b = a + 1, c = a + filas, d = c + 1;
          if (v === a || v === c || v === b) cara(a, c, b);
          if (v === b || v === c || v === d) cara(b, c, d);
        }
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      salida[v * 3] = nx / l;
      salida[v * 3 + 1] = ny / l;
      salida[v * 3 + 2] = nz / l;
    }
    normal.needsUpdate = true;
  }

  /** Borde de la vereda elegida y de la que está bajo el cursor: el mismo muro translúcido con línea blanca que rodea el municipio. */
  private mostrarBordeHover(): void {
    const claves = `${this.c.elegida}|${this.c.hover}|${this.c.vecinoHover}|${[...this.c.aisladas].join(',')}|${this.c.modoFoto()}`;
    if (claves === this.c.bordeClaves) return;
    this.c.bordeClaves = claves;
    for (const g of this.c.bordesHover.values()) g.visible = false;
    if (this.c.modoFoto()) return;
    for (const id of new Set([this.c.elegida, this.c.hover, ...this.c.aisladas])) if (id >= 0) this.bordeDe(id).visible = true;
    if (this.c.vecinoHover >= 0) this.bordeVecino(this.c.vecinoHover).visible = true;
  }

  /**
   * Muro del municipio vecino bajo el cursor, como el de las veredas pero gris pizarra. El contorno vecino sigue más allá
   * del relieve: solo se levantan los tramos que caen dentro de él.
   */
  private bordeVecino(i: number): THREE.Group {
    const clave = -100 - i;
    let g = this.c.bordesHover.get(clave);
    if (!g) {
      const [o, s, e, n] = this.c.relieve.bbox;
      const dentro = (la: number, lo: number) => lo > o && lo < e && la > s && la < n;
      const v: number[] = [], linea: number[] = [];
      const ALTO = 140;
      for (const poligono of this.c.vecinos[i].geometria) {
        const anillo = poligono[0];
        for (let k = 0; k < anillo.length; k++) {
          const [la, lo] = anillo[k], [lb, lob] = anillo[(k + 1) % anillo.length];
          if (!dentro(la, lo) || !dentro(lb, lob)) continue;
          const ya = this.c.alturaEn(lo, la), yb = this.c.alturaEn(lob, lb);
          const ax = this.c.aX(lo), az = this.c.aZ(la), bx = this.c.aX(lob), bz = this.c.aZ(lb);
          v.push(ax, ya, az, ax, ya + ALTO, az, bx, yb, bz, bx, yb, bz, ax, ya + ALTO, az, bx, yb + ALTO, bz);
          linea.push(ax, ya + ALTO, az, bx, yb + ALTO, bz);
        }
      }
      g = new THREE.Group();
      const m = new THREE.BufferGeometry();
      m.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.add(new THREE.Mesh(m, new THREE.MeshBasicMaterial({ color: '#5b6b7c', transparent: true, opacity: 0.34, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false })));
      const l = new THREE.BufferGeometry();
      l.setAttribute('position', new THREE.Float32BufferAttribute(linea, 3));
      g.add(new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: '#ffffff' })));
      g.traverse(c => { c.frustumCulled = false; c.userData['sinMascara'] = true; });
      this.c.enCapa('marcaciones/borde vecino', g);
      this.c.bordesHover.set(clave, g);
    }
    return g;
  }

  private bordeDe(id: number): THREE.Group {
    let g = this.c.bordesHover.get(id);
    if (!g) {
      const pieza = this.c.piezas[id], v: number[] = [], linea: number[] = [];
      const ALTO = 140;
      for (const poligono of pieza.geometria) {
        const anillo = poligono[0];
        for (let i = 0; i < anillo.length; i++) {
          const [la, lo] = anillo[i], [lb, lob] = anillo[(i + 1) % anillo.length];
          const ya = this.c.alturaEn(lo, la), yb = this.c.alturaEn(lob, lb);
          const ax = this.c.aX(lo), az = this.c.aZ(la), bx = this.c.aX(lob), bz = this.c.aZ(lb);
          v.push(ax, ya, az, ax, ya + ALTO, az, bx, yb, bz, bx, yb, bz, ax, ya + ALTO, az, bx, yb + ALTO, bz);
          linea.push(ax, ya + ALTO, az, bx, yb + ALTO, bz);
        }
      }
      g = new THREE.Group();
      const m = new THREE.BufferGeometry();
      m.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
      g.add(new THREE.Mesh(m, new THREE.MeshBasicMaterial({ color: pieza.color, transparent: true, opacity: 0.32, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false })));
      const l = new THREE.BufferGeometry();
      l.setAttribute('position', new THREE.Float32BufferAttribute(linea, 3));
      g.add(new THREE.LineSegments(l, new THREE.LineBasicMaterial({ color: '#ffffff' })));
      g.traverse(o => { o.frustumCulled = false; });
      this.c.enCapa('marcaciones/borde de zona', g);
      this.c.bordesHover.set(id, g);
    }
    return g;
  }

  /** Acerca el levantamiento de cada vereda a su meta (hover o elegida) con una suave aceleración. */
  animarAlzado(): void {
    this.mostrarBordeHover();
    let cambio = false;
    this.c.piezas.forEach((_, id) => {
      const meta = 0;
      const actual = this.c.alzado[id];
      if (actual === meta) return;
      const nuevo = Math.abs(meta - actual) < 0.5 ? meta : actual + (meta - actual) * 0.16;
      this.c.alzado[id] = nuevo;
      this.c.alzadoGpu[id] = nuevo;
      for (const capa of this.c.capas) {
        for (const k of capa.porPieza[id]) capa.atributo.setY(k, capa.base[k] + nuevo * capa.peso[k]);
      }
      cambio = true;
      this.normalesPendientes = true;
      this.piezasMovidas.add(id);
    });
    if (cambio) {
      this.c.sombraSucia = true;
      for (const capa of this.c.capas) capa.atributo.needsUpdate = true;
    } else if (this.normalesPendientes) {
      this.actualizarNormalesTerreno();
      this.normalesPendientes = false;
    }
  }

  pintarResalte(): void {
    // T46: un toque o el puntero que sale del lienzo antes de que se pinte el terreno (carga a medias) llegaba aquí sin lienzo
    if (!this.lienzoResalte) return;
    const c = this.ctxResalte, w = this.lienzoResalte.width, h = this.lienzoResalte.height;
    c.clearRect(0, 0, w, h);
    c.lineJoin = 'round';
    const dibujar = (id: number, relleno: string, trazo: string, grosor: number) => {
      if (id < 0) return;
      this.trazar(c, this.c.piezas[id].geometria, w, h);
      c.fillStyle = relleno;
      c.fill('evenodd');
      // sin trazo grueso: sobre el borde levantado se estiraría como un muro
      c.lineWidth = grosor;
      c.strokeStyle = trazo;
      if (grosor) c.stroke();
    };
    if (this.c.modoFoto()) { this.c.texturaResalte.needsUpdate = true; return; }
    dibujar(this.c.elegida, 'rgba(255,200,60,.3)', 'rgba(255,190,30,1)', 0);
    for (const a of this.c.aisladas) if (a !== this.c.elegida) dibujar(a, 'rgba(255,200,60,.3)', 'rgba(255,190,30,1)', 0);
    if (this.c.hover !== this.c.elegida) dibujar(this.c.hover, 'rgba(255,255,255,.2)', 'rgba(255,255,255,1)', 0);
    if (this.c.vecinoHover >= 0) {
      this.trazar(c, this.c.vecinos[this.c.vecinoHover].geometria, w, h);
      c.fillStyle = 'rgba(255,255,255,.2)';
      c.fill('evenodd');
    }
    this.c.texturaResalte.needsUpdate = true;
  }
}
