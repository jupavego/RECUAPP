import type { HttpClient } from '@angular/common/http';
import { Observable, catchError, forkJoin, of } from 'rxjs';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Punto } from '../../../mapa/services/mapa.service';
import { CATEGORIA } from '../../../mapa/utils/puntos';
import { Aura, Icono, ItemAura, crearAuras, crearIcono } from '../aura';
import type { Planta } from '../choque';
import type { Modelo } from './ensamble';
import { EntornoEspacio, EspacioPublico, mulberry32 } from './espacio';
import { SitiosMunicipio, cargarSitios } from './sitios';

/** scripts/generar_equipamientos_catastro.py: terreno de un edificio institucional según su predio (centro, giro de la fachada hacia la vía, medidas y pisos). */
export interface AjusteCatastro { lon: number; lat: number; yaw: number; ancho: number; fondo: number; pisos: number; predio: string; conf: 'alta' | 'media' }

/** Lo que descarga `EdificiosPublicos.cargar`: el terreno de cada edificio en el catastro y las reglas del municipio (T19b, sitios-<id>.json). */
export interface DatosEquipamientos { ajustes: Record<string, AjusteCatastro>; sitios: SitiosMunicipio }

/**
 * Un punto de interés ya ubicado en la escena, con el edificio que lo representa (utils/equipamientos.ts y los módulos de
 * cada categoría). `pin`: dónde va el icono (y su altura sobre la losa) cuando el lugar es parte de un edificio compartido
 * (partes de sitios-<municipio>.json), que se nombra en `sitio`. `cota`: altura de la plaza nivelada de lo que va sobre la vía (nivelarPlazas).
 */
export interface SitioEquipamiento {
  x: number; z: number; lon: number; lat: number; n: string; r: number; yaw?: number;
  pin?: { x: number; z: number; alto: number; nivel?: [number, number]; base?: number };
  sitio?: string; cota?: number;
  datos: { p: Punto; modelo: Modelo };
}

/** Caja redonda de un equipamiento que la cámara no atraviesa: centro, radio, techo y vereda. */
/**
 * T46 · Lo que `construir` mide de cada sitio con el terreno (base de la losa, alto del modelo, base compartida del edificio y vereda):
 * se guarda en public/data/mapa3d/equipamientos-ubicados-<id>.json para no repetir esas cuentas ni armar la malla en el teléfono.
 * `h` es la altura del terreno en el centro, para comprobar que el terreno no cambió desde el precálculo.
 */
export interface ValoresSitio { base: number; alto: number; b: number; id: number; h: number }

/** Caja redonda de un equipamiento que la cámara no atraviesa: centro, radio, techo y vereda. */
export interface CajaEquipamiento {
  x: number; z: number; r: number; top: number; id: number;
  /** la losa del edificio, cuando se sabe su giro: contra ella choca el carro (el círculo alcanza a pisar la calle) */
  planta?: Planta;
  /** sin su giro: radio (m) del círculo que cabe dentro de la losa, donde seguro hay edificio */
  nucleo?: number;
  /** va encima de la vía (un peaje): el carro pasa */
  sobreVia?: boolean;
}

/** Ladrillo a la vista (catedral): tamaño de cada ladrillo con su junta (m, un poco mayor que el real para que se lea a la distancia del mapa). */
const LADRILLO_TAM = [0.62, 0.24];

/**
 * Pinta ladrillo a la vista sobre los vértices con `aLadrillo` = 1: hiladas trabadas en coordenadas del mundo (sobre la cara, sin UV),
 * un tono distinto por ladrillo y la junta de mortero clara. De lejos el patrón se funde en el color liso para que no haga muaré.
 */
export function materialConLadrillo(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float aLadrillo;
        varying float vLadrillo;
        varying vec3 vPosLad;
        varying vec3 vNorLad;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vLadrillo = aLadrillo;
        vPosLad = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vNorLad = mat3(modelMatrix) * objectNormal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vLadrillo;
        varying vec3 vPosLad;
        varying vec3 vNorLad;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (vLadrillo > 0.5) {
          vec3 n = normalize(vNorLad);
          vec2 uv = abs(n.y) > 0.7 ? vPosLad.xz : vec2(dot(vPosLad.xz, normalize(vec2(-n.z, n.x))), vPosLad.y);
          vec2 q = uv / vec2(${LADRILLO_TAM[0].toFixed(3)}, ${LADRILLO_TAM[1].toFixed(3)});
          q.x += mod(floor(q.y), 2.0) * 0.5;                                // hiladas trabadas
          vec2 celda = floor(q), f = fract(q), w = fwidth(q) + 1e-4;
          vec2 borde = min(f, 1.0 - f);
          vec2 junta = vec2(0.045, 0.1);
          float ladr = smoothstep(junta.x - w.x, junta.x + w.x, borde.x) * smoothstep(junta.y - w.y, junta.y + w.y, borde.y);
          float h = fract(sin(dot(celda, vec2(12.9898, 78.233))) * 43758.5453);
          vec3 pieza = diffuseColor.rgb * (0.8 + 0.34 * h);
          vec3 mortero = mix(diffuseColor.rgb, vec3(0.62, 0.56, 0.48), 0.75);
          float cerca = 1.0 - smoothstep(0.18, 0.5, max(w.x, w.y));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(mortero, pieza, ladr), cerca);
        }`);
  };
  return m;
}

/**
 * Los edificios de los equipamientos (deporte, educación, salud, cultura, turismo, justicia, patrimonio): uno por punto de
 * interés, modelado según su categoría. Cada uno se asienta sobre una losa en la ladera, con una orientación fija por punto
 * (o, si no la tiene, la que sale de mulberry32(5150) en el orden de los puntos, como siempre). Todo en una sola malla con
 * color por vértice; además, el neón de cada uno (auras) y su icono flotante.
 *
 * `cargar` trae los ajustes del catastro (terreno de cada edificio institucional) y los sitios del municipio (T19b); la ubicación de
 * los puntos (corrimientos, sitios fijos y conjuntos deportivos) la hace el componente y llega a `construir` ya resuelta.
 */
export class EdificiosPublicos implements EspacioPublico<SitioEquipamiento[], DatosEquipamientos> {
  readonly capa = 'equipamientos';
  malla: THREE.Mesh | null = null;
  private geo: THREE.BufferGeometry | null = null;
  private mat: THREE.Material | null = null;
  aura: Aura | null = null;
  /** primer vértice de cada sitio en la malla (para saber qué sitio está bajo el cursor) */
  readonly inicio: number[] = [];
  readonly cajas: CajaEquipamiento[] = [];
  /** iconos de los sitios, en su orden; el componente los suma a los demás pines y los cuelga de su capa */
  readonly iconos: Icono[] = [];
  /** T46: lo medido de cada sitio, en su orden (lo guarda el precálculo) */
  readonly valores: ValoresSitio[] = [];
  /** ?tiles=volcar: la malla lleva el índice del sitio en `_rasgo` (así se reconoce al hacer clic en la tesela horneada) */
  volcado = false;
  /** T46: con las teselas, la malla viene horneada y esto muestra u oculta sus mallas */
  mostrarHorneado: ((visible: boolean) => void) | null = null;
  private matTesela: THREE.MeshStandardMaterial | null = null;

  /** Material de la malla (para las teselas horneadas: el mismo de siempre, con el ladrillo de la catedral). */
  crearMaterial(): THREE.MeshStandardMaterial {
    return this.matTesela ??= materialConLadrillo(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.05, side: THREE.DoubleSide }));
  }

  cargar(http: HttpClient, municipio: number): Observable<DatosEquipamientos> {
    return forkJoin({
      ajustes: http.get<Record<string, AjusteCatastro>>(`data/mapa3d/equipamientos-catastro-${municipio}.json`).pipe(catchError(() => of({} as Record<string, AjusteCatastro>))),
      sitios: cargarSitios(http, municipio),
    });
  }

  construir(sitios: SitioEquipamiento[] | null, en: EntornoEspacio): void {
    if (!sitios?.length) return;
    const rnd = mulberry32(5150);
    const geos: THREE.BufferGeometry[] = [], ids: number[] = [], pesos: number[] = [], sitioDe: number[] = [];
    const giro = new THREE.Matrix4();
    const losaColor = new THREE.Color('#9aa0a6');
    const items: ItemAura[] = [];
    const basesSitio = new Map<string, number>();

    for (const q of sitios) {
      this.inicio.push(ids.length);
      const { modelo } = q.datos;
      const azar = rnd() * Math.PI * 2, yaw = q.yaw ?? azar, cos = Math.cos(yaw), sin = Math.sin(yaw);
      const [lw, ld] = modelo.losa ?? [0, 0];
      // cuadrícula de 5 × 5 sobre la losa (no solo el centro y las esquinas): una loma entre ellas la enterraría
      const alturas: number[] = [];
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
        const a = i / 2, b = j / 2;
        alturas.push(en.alturaXZ(q.x + a * (lw / 2) * cos + b * (ld / 2) * sin, q.z - a * (lw / 2) * sin + b * (ld / 2) * cos));
      }
      // lo que va sobre la vía se apoya en la calzada (la más alta de las que cruzan su eje transversal), no en una losa en la ladera
      const sobreVia = modelo.sobreVia
        ? q.cota ?? Math.max(...[-ld / 4, -ld / 8, ld / 8, ld / 4].map(b => en.calzadaXZ(q.x + b * sin, q.z + b * cos))) + 0.05 : null;
      const base = sobreVia ?? (modelo.losa ? Math.max(...alturas) : alturas[12]) + 1, minimo = Math.min(...alturas);
      const id = en.idEn(q.lon, q.lat), peso = id >= 0 ? en.pesoBorde(q.lon, q.lat, id) : 0;
      giro.makeRotationY(yaw);
      const poner = (g: THREE.BufferGeometry, color: THREE.Color, ladrillo = false) => {
        const geo = g.index ? g.toNonIndexed() : g.clone();
        geo.applyMatrix4(giro);
        geo.translate(q.x, base, q.z);
        const cnt = geo.getAttribute('position').count, col = new Float32Array(cnt * 3);
        for (let i = 0; i < cnt; i++) { col[i * 3] = color.r; col[i * 3 + 1] = color.g; col[i * 3 + 2] = color.b; }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.setAttribute('aLadrillo', new THREE.BufferAttribute(new Float32Array(cnt).fill(ladrillo ? 1 : 0), 1));
        geo.deleteAttribute('uv');
        geos.push(geo);
        for (let i = 0; i < cnt; i++) { ids.push(id); pesos.push(peso); sitioDe.push(this.inicio.length - 1); }
      };
      if (modelo.losa && sobreVia === null) {                     // losa que se asienta en la ladera
        const prof = base - minimo + 2;
        poner(new THREE.BoxGeometry(lw, prof, ld).translate(0, -prof / 2, 0), losaColor);
      }
      let alto = 0;
      for (const p of modelo.piezas) {
        poner(p.g, new THREE.Color(p.color), p.ladrillo);
        p.g.computeBoundingBox();
        alto = Math.max(alto, p.g.boundingBox!.max.y);
      }
      // una parte de un edificio compartido se apoya en la losa de su sitio (puesto antes) y su icono va sobre su ala, no en el centro
      if (q.sitio === q.n) basesSitio.set(q.n, base);
      const b = (q.sitio ? basesSitio.get(q.sitio) : undefined) ?? base;
      const v = { base, alto, b, id, h: alturas[12] };
      this.valores.push(v);
      this.anotar(q, v, items, en);
    }

    const geo = mergeGeometries(geos, false);
    geos.forEach(g => g.dispose());
    if (!geo) return;
    this.geo = geo;
    if (this.volcado) geo.setAttribute('_rasgo', new THREE.Float32BufferAttribute(sitioDe, 1));
    this.mat = this.crearMaterial();
    const malla = new THREE.Mesh(geo, this.mat);
    this.malla = malla;
    malla.castShadow = true;
    malla.receiveShadow = true;
    en.enCapa('equipamientos/edificios públicos', malla);
    en.registrarCapa(geo.getAttribute('position') as THREE.BufferAttribute, ids, pesos);
    this.armarAuras(items, en);
  }

  /** Caja, neón e icono de un sitio, con lo medido de él (lo mismo con la malla armada aquí que con la horneada). */
  private anotar(q: SitioEquipamiento, v: ValoresSitio, items: ItemAura[], en: EntornoEspacio): void {
    const { base, alto, b, id } = v, cima = q.pin ? b + q.pin.alto : base + alto;
    if (q.pin) q.pin.base = b;
    const parteSuelta = !!q.sitio && q.sitio !== q.n;
    const { losa, sobreVia } = q.datos.modelo;
    this.cajas.push({
      x: q.x, z: q.z, r: q.r, top: parteSuelta ? cima : base + alto, id, sobreVia,
      ...(losa && q.yaw !== undefined ? { planta: { ancho: losa[0], fondo: losa[1], yaw: q.yaw } } : losa ? { nucleo: Math.min(...losa) / 2 } : {}),
    });
    const color = CATEGORIA.get(q.datos.p.c)?.color ?? '#ffffff';
    items.push(q.pin && parteSuelta ? { x: q.x, y: b, z: q.z, radio: q.r + 2, alto: q.pin.alto * 1.15 + 4, color }
      : { x: q.x, y: base, z: q.z, radio: q.r + 2, alto: alto * 1.15 + 4, color });
    const icono = crearIcono(q.datos.p.c, color, q.pin?.x ?? q.x, cima, q.pin?.z ?? q.z);
    icono.ref = { tipo: 'equip', i: items.length - 1 };
    icono.zona = en.idEn(q.datos.p.lng ?? q.lon, q.datos.p.lat ?? q.lat);
    this.iconos.push(icono);
  }

  private armarAuras(items: ItemAura[], en: EntornoEspacio): void {
    this.aura = crearAuras(items);
    this.aura.resaltar(-1);
    en.enCapa('auras/equipamientos', this.aura.grupo);
  }

  /** T46: con la malla horneada en las teselas, solo se arman cajas, neón e iconos con lo medido en el precálculo. */
  construirHorneado(sitios: SitioEquipamiento[], valores: ValoresSitio[], en: EntornoEspacio): void {
    const items: ItemAura[] = [];
    sitios.forEach((q, i) => { this.valores.push(valores[i]); this.anotar(q, valores[i], items, en); });
    if (items.length) this.armarAuras(items, en);
  }

  /** Muestra u oculta los edificios y su neón (los iconos los gobierna la leyenda del mapa). */
  mostrar(visible: boolean): void {
    if (this.malla) this.malla.visible = visible;
    this.mostrarHorneado?.(visible);
    if (this.aura) this.aura.grupo.visible = visible;
  }

  /** Suelta la malla, su material y el neón. Los iconos los suelta el componente junto con los demás pines. */
  liberar(): void {
    this.malla?.removeFromParent();
    this.geo?.dispose();
    this.mat?.dispose();
    this.aura?.dispose();
    this.malla = this.geo = this.mat = this.aura = null;
  }
}
