// T19 · Generado al separar mapa3d.component.ts por capas (entregables/linea-base-mapas/t19-capas/separar_capas.cjs); desde aquí se edita a mano.
import * as THREE from 'three';
import { Zona } from '../../mapa/services/mapa.service';
import { CATEGORIA } from '../../mapa/utils/puntos';
import { COLOR_INDUSTRIA, GLIFO, Icono, SERVICIOS } from '../utils/aura';
import { crearBalizas } from '../utils/baliza';
import type { AgendaEspacio } from '../services/agenda-espacios.service';
import { ANIOS_POBLACION, CONTAMINANTES, SECTORES } from './comun';
import type { FichaAgenda, InfraZona, Piramide, PoblacionEdad, ProyeccionVereda, ProyectoZona, RefPin } from './tipos';
import type { CapaCamara } from './camara';
import type { Mapa3dComponent } from '../pages/mapa3d/mapa3d.component';

/**
 * Grupos de edad por curso de vida (los de la política pública en Colombia: primera infancia, niñez y adolescencia,
 * juventud —Ley 1622 de 2013—, adultez y persona mayor —Ley 1251 de 2008, desde los 60—), armados con los grupos
 * quinquenales de la proyección: `desde` y `hasta` son índices de esos grupos (0 = 0–4 años … 16 = 80 y más).
 */
const GRUPOS_VIDA = [
  { nombre: 'Primera infancia', rango: '0 a 4 años', desde: 0, hasta: 0 },
  { nombre: 'Niñez y adolescencia', rango: '5 a 14 años', desde: 1, hasta: 2 },
  { nombre: 'Jóvenes', rango: '15 a 29 años', desde: 3, hasta: 5 },
  { nombre: 'Adultos jóvenes', rango: '30 a 44 años', desde: 6, hasta: 8 },
  { nombre: 'Adultos', rango: '45 a 59 años', desde: 9, hasta: 11 },
  { nombre: 'Personas mayores', rango: '60 años y más', desde: 12, hasta: 16 },
] as const;
/** Cómo se rotula un espacio del catálogo (024) que no tiene ícono propio en el mapa. */
const TIPO_ESPACIO: Record<string, { nombre: string; glifo: string }> = {
  deportivo: { nombre: 'Deportivo', glifo: '⚽' }, cultural: { nombre: 'Cultural', glifo: '🎭' },
  parque: { nombre: 'Parque', glifo: '🌳' }, plaza: { nombre: 'Plaza', glifo: '⛲' }, natural: { nombre: 'Natural', glifo: '🌿' },
};

/** Lo que la capa toma del mapa: la lista exacta de miembros del componente que usa. */
export type EntornoFichas = Pick<Mapa3dComponent,
  'aX' | 'aZ' | 'abrirPin' | 'agendaEspacios' | 'agendaPorId' | 'alternarCapa' | 'alturaEn' | 'alturaXZ' | 'anio' | 
  'anioVista' | 'balizas' | 'camara' | 'capaCamara' | 'capasActivas' | 'controles' | 'destruido' | 'edad' | 'enrutador' | 
  'equipamientos' | 'espacioDeRef' | 'fabricas' | 'grupoCapa' | 'iconosConAgenda' | 'iconosEquip' | 'idEn' | 'lat0' | 
  'lon0' | 'mLat' | 'mLon' | 'piezas' | 'pinFicha' | 'poblacion' | 'ruta' | 'servicios' | 'tipoDe' | 'zonasPlan'>;

/**
 * T19 · Fichas: lo que se cuenta de una vereda (población por año, pirámide, infraestructura, proyectos), de un pin y de una actividad de la agenda (balizas).
 */
export class CapaFichas {
  constructor(private readonly c: EntornoFichas) {}

  private refBaliza = new Map<string, RefPin>();

  zonaEdad(nombre: string, tipo: 'cabecera' | 'vereda'): PoblacionEdad['zonas'][number] | undefined {
    const norma = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    return this.c.edad?.zonas.find(z => z.tipo === tipo && (tipo === 'cabecera' || norma(z.nombre) === norma(nombre)));
  }

  /** Personas de una zona en un año (NaN si el año no está en la serie). */
  totalEdad(z: PoblacionEdad['zonas'][number], anio: number): number {
    const i = this.c.edad!.metadata.anios.indexOf(anio);
    if (i < 0) return NaN;
    return z.H[i].reduce((a, b) => a + b, 0) + z.M[i].reduce((a, b) => a + b, 0);
  }

  /** Población de la zona en el año pedido por grupo de edad; los anchos usan la escala de toda la serie para comparar años. */
  private piramideDe(z: PoblacionEdad['zonas'][number], anio: number): Piramide | null {
    const m = this.c.edad!.metadata, i = m.anios.indexOf(anio);
    if (i < 0) return null;
    const suma = (v: number[], g: (typeof GRUPOS_VIDA)[number]) => v.slice(g.desde, g.hasta + 1).reduce((a, x) => a + x, 0);
    let maximo = 1;
    for (let t = 0; t < m.anios.length; t++) for (const g of GRUPOS_VIDA) maximo = Math.max(maximo, suma(z.H[t], g) + suma(z.M[t], g));
    const hombres = z.H[i].reduce((a, v) => a + v, 0), mujeres = z.M[i].reduce((a, v) => a + v, 0), total = hombres + mujeres;
    return {
      anio, extrapolado: anio > m.oficial_hasta, base: m.anios[0], total, hombres, mujeres,
      grupos: GRUPOS_VIDA.map(g => {
        const h = suma(z.H[i], g), mu = suma(z.M[i], g), antes = suma(z.H[0], g) + suma(z.M[0], g);
        return {
          nombre: g.nombre, rango: g.rango, total: h + mu, hombres: h, mujeres: mu,
          peso: total ? (h + mu) / total * 100 : 0, cambio: antes ? ((h + mu) / antes - 1) * 100 : null,
          ah: h / maximo * 100, am: mu / maximo * 100, base: antes / maximo * 100,
        };
      }),
      indicadores: z.indicadores[i],
    };
  }

  /** Al volver del mapa 2D (?punto=…&lat=…&lng=…) se abre el panel de ese punto y la cámara se acerca a él. */
  abrirPuntoDeLaRuta(): void {
    const q = this.c.ruta.snapshot.queryParamMap, nombre = q.get('punto');
    if (!nombre) return;
    // el punto se abre una sola vez: la dirección queda limpia para que recargar la página muestre la vista normal
    this.c.enrutador.navigate([], { queryParams: {}, replaceUrl: true });
    const lat = Number(q.get('lat')), lng = Number(q.get('lng'));
    let mejor = -1, dMejor = Infinity;
    this.c.equipamientos.forEach((e, i) => {
      if (e.n !== nombre) return;
      const d = Math.hypot(((e.datos.p.lat ?? e.lat) - lat) * this.c.mLat, ((e.datos.p.lng ?? e.lon) - lng) * this.c.mLon);
      if (d < dMejor) { dMejor = d; mejor = i; }
    });
    if (mejor < 0) return;
    this.c.abrirPin({ tipo: 'equip', i: mejor });
    const e = this.c.equipamientos[mejor];
    const objetivo = new THREE.Vector3(e.x, this.c.alturaXZ(e.x, e.z) + 10, e.z);
    this.c.capaCamara.volarA(objetivo.clone().add(this.c.camara.position.clone().sub(this.c.controles.target).normalize().multiplyScalar(450)), objetivo);
  }

  private infraPorZona = new Map<number, InfraZona>();

  /** Equipamientos e industrias cuya coordenada original cae dentro de la zona `id`, por categoría. */
  private infraDe(id: number): InfraZona {
    const guardada = this.infraPorZona.get(id);
    if (guardada) return guardada;
    const grupos = new Map<string, InfraZona['grupos'][number]>();
    const poner = (clave: string, nombre: string, color: string, glifo: string, n: string, ref: RefPin) => {
      const g = grupos.get(clave) ?? grupos.set(clave, { id: clave, nombre, color, glifo, items: [] }).get(clave)!;
      g.items.push({ n, ref });
    };
    this.c.equipamientos.forEach((e, i) => {
      const p = e.datos.p;
      if (this.c.idEn(p.lng ?? e.lon, p.lat ?? e.lat) !== id) return;
      const cat = CATEGORIA.get(p.c);
      poner(p.c, cat?.nombre ?? p.c, cat?.color ?? '#64748b', GLIFO[p.c], p.n, { tipo: 'equip', i });
    });
    this.c.fabricas.forEach((f, i) => {
      if (this.c.idEn(f.datos.lon, f.datos.lat) === id) poner('industria', 'Industrias', COLOR_INDUSTRIA, GLIFO.industria, f.n, { tipo: 'fabrica', i });
    });
    this.c.servicios.forEach((e, i) => {
      const c = e.pts[0];
      if (this.c.idEn(this.c.lon0 + c.x / this.c.mLon, this.c.lat0 - c.z / this.c.mLat) !== id) return;
      const info = SERVICIOS.find(x => x.id === e.pin!.cat)!;
      poner(info.id, info.nombre, info.color, info.glifo, e.nombre, { tipo: 'servicio', i });
    });
    const lista = [...grupos.values()].sort((a, b) => b.items.length - a.items.length || a.nombre.localeCompare(b.nombre, 'es'));
    lista.forEach(g => g.items.sort((a, b) => a.n.localeCompare(b.n, 'es')));
    const infra = { total: lista.reduce((t, g) => t + g.items.length, 0), grupos: lista };
    this.infraPorZona.set(id, infra);
    return infra;
  }

  /** Indicadores del plan cuyo informe de seguimiento nombra esta zona (ver scripts/plan_desarrollo/zonas_indicadores.py). */
  proyectosDe(z: Zona): ProyectoZona[] {
    return this.c.zonasPlan?.zonas[z.n] ?? [];
  }

  /** Población y viviendas de una vereda en todos los años del estudio; null si la zona no tiene datos. */
  proyeccion(z: Zona): ProyeccionVereda | null {
    const anio = this.c.anio(), vista = this.c.anioVista() ?? anio;
    const ze = this.c.edad && (z.t === 'VE' || z.t === 'CM') ? this.zonaEdad(z.n, z.t === 'CM' ? 'cabecera' : 'vereda') : undefined;
    if (ze) return this.proyeccionEdad(z, ze, anio, vista);
    const datos = this.c.poblacion;
    if (!datos || z.t !== 'VE') return null;
    const norma = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
    const f = datos.features.find(x => norma(x.properties.nombre) === norma(z.n));
    if (!f) return null;
    const p = f.properties, base = Number(p['pob2018']);
    if (!(base > 0)) return null;
    const serie = ANIOS_POBLACION.map(anio => ({ anio, pob: Number(p[`pob${anio}`]) })).filter(a => Number.isFinite(a.pob));
    const maximo = Math.max(...serie.map(a => a.pob));
    const primero = serie[0], ultimo = serie[serie.length - 1];
    const cambio = (ultimo.pob - primero.pob) / primero.pob * 100;
    const pct = `${cambio >= 0 ? '+' : '−'}${Math.abs(cambio).toFixed(1).replace('.', ',')} %`;
    return {
      nombre: z.n, tipo: this.c.tipoDe(z),
      anios: serie.map(a => ({
        ...a, viv: Math.round(p.viv2018 * a.pob / base), alto: maximo > 0 ? Math.max(4, a.pob / maximo * 78) : 4, actual: a.anio === this.c.anio(),
        extrapolado: false,
      })),
      variacion: `Variación ${primero.anio}–${ultimo.anio}: ${pct} (${ultimo.pob - primero.pob >= 0 ? '+' : '−'}${Math.abs(ultimo.pob - primero.pob).toLocaleString('es-CO')} personas)`,
      fuente: datos.metadata?.fuente ?? 'DANE, Censo 2018 y proyecciones',
      infra: this.infraDe(this.c.piezas.findIndex(q => q.zona === z)),
      piramide: null, rango: null,
    };
  }

  /** Ficha de una vereda o de la cabecera con la proyección por sexo y edad. */
  private proyeccionEdad(z: Zona, ze: PoblacionEdad['zonas'][number], anio: number, vista: number): ProyeccionVereda {
    const m = this.c.edad!.metadata, cabecera = ze.tipo === 'cabecera';
    const f = cabecera ? undefined : this.c.poblacion?.features.find(x => this.zonaEdad(x.properties.nombre, 'vereda') === ze);
    const viv2018 = f ? Number(f.properties.viv2018) : NaN, base = this.totalEdad(ze, m.anios[0]);
    // la tabla muestra el año que se está viendo y, para comparar, el primero de la serie
    const lista = [...new Set([m.anios[0], vista])].filter(a => m.anios.includes(a)).sort((a, b) => a - b);
    const serie = lista.map(a => ({ anio: a, pob: this.totalEdad(ze, a) }));
    const maximo = Math.max(...serie.map(a => a.pob));
    const primero = { anio: m.anios[0], pob: base }, ultimo = { anio: m.anios[m.anios.length - 1], pob: this.totalEdad(ze, m.anios[m.anios.length - 1]) };
    const dif = ultimo.pob - primero.pob, cambio = dif / primero.pob * 100;
    const signo = (v: number) => (v >= 0 ? '+' : '−');
    return {
      nombre: cabecera ? 'Cabecera municipal' : z.n, tipo: this.c.tipoDe(z),
      anios: serie.map(a => ({
        ...a, viv: Number.isFinite(viv2018) && base > 0 ? Math.round(viv2018 * a.pob / base) : null,
        alto: maximo > 0 ? Math.max(4, a.pob / maximo * 78) : 4, actual: a.anio === vista, extrapolado: a.anio > m.oficial_hasta,
      })),
      variacion: `Variación ${primero.anio}–${ultimo.anio}: ${signo(cambio)}${Math.abs(cambio).toFixed(1).replace('.', ',')} % ` +
        `(${signo(dif)}${Math.abs(dif).toLocaleString('es-CO')} personas)`,
      fuente: `DANE, proyección municipal por sexo y edad hasta ${m.oficial_hasta} (la misma de la Gobernación de Antioquia); ` +
        `${cabecera ? '' : 'reparto por vereda con el Censo 2018 y las viviendas; '}después de ${m.oficial_hasta}, extrapolación con la ${m.referencia_2043_2050}.`,
      infra: this.infraDe(this.c.piezas.findIndex(q => q.zona === z)),
      piramide: this.piramideDe(ze, vista),
      rango: { desde: m.anios[0], hasta: m.anios[m.anios.length - 1], oficial: m.oficial_hasta },
    };
  }

  /** Arma la ficha del pin (equipamiento, servicio o industria). */
  fichaPin(ref: RefPin): void {
    const capa: string = ref.tipo === 'fabrica' ? 'industria' : ref.tipo === 'servicio' ? this.c.servicios[ref.i].pin!.cat : this.c.equipamientos[ref.i].datos.p.c;
    if (!this.c.capasActivas().has(capa)) this.c.alternarCapa(capa);     // el pin que se abre debe verse
    if (ref.tipo === 'servicio') {
      const e = this.c.servicios[ref.i], p = e.pin!, info = SERVICIOS.find(x => x.id === p.cat)!;
      const filas = [
        { k: 'Tipo', v: p.tipo }, { k: 'Estado', v: p.estado },
        { k: 'Ubicación', v: p.aprox ? 'Aproximada (± 25 m, tomada del mapa del PBOT)' : '' },
        { k: 'Detalle', v: e.detalle },
      ].filter(f => f.v);
      this.c.pinFicha.set({ color: info.color, glifo: info.glifo, categoria: info.nombre, titulo: e.nombre, filas, fuente: p.fuente, mapa2d: null, aproximada: p.aprox });
      return;
    }
    if (ref.tipo === 'fabrica') {
      const d = this.c.fabricas[ref.i].datos;
      const num = (v: number) => (v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toFixed(2)).replace('.', ',');
      const filas = [
        { k: 'Sector', v: SECTORES[d.c] ?? d.c },
        { k: 'Dirección', v: (d.dir ?? '').replace(/\s+/g, ' ').trim() },
        { k: 'Fuentes fijas', v: `${d.fuentes ?? 0}${d.chimenea ? ` · chimenea hasta ${num(d.chimenea)} m` : ''}` },
        { k: 'Combustibles', v: d.combustibles?.join(', ') ?? '' },
        { k: 'Control de emisiones', v: d.control?.join(', ') ?? '' },
        { k: 'Emisiones estimadas', v: CONTAMINANTES.filter(([c]) => d.em?.[c]).map(([c, n]) => `${n} ${num(d.em![c])} Mg/año`).join(' · ') },
        { k: 'Medido en chimenea', v: Object.entries(d.kgh ?? {}).map(([c, v]) => `${c} ${num(v)} kg/h`).join(' · ') },
      ].filter(f => f.v);
      this.c.pinFicha.set({ color: COLOR_INDUSTRIA, glifo: GLIFO.industria, categoria: 'Industria', titulo: d.n, filas, fuente: 'Inventario de emisiones atmosféricas · Corantioquia 2021', mapa2d: null, aproximada: false });
      return;
    }
    const q = this.c.equipamientos[ref.i], p = q.datos.p, cat = CATEGORIA.get(p.c);
    const filas = [
      { k: 'Tipo', v: p.t }, { k: 'Dirección', v: p.d ?? '' }, { k: 'Vereda o zona', v: p.v ?? '' },
      { k: 'Teléfono', v: p.tel ?? '' }, { k: 'Correo', v: p.mail ?? '' }, { k: 'Web', v: p.web ?? '' },
      { k: 'Detalle', v: p.x ?? '' }, { k: 'Estado del dato', v: p.e ?? '' },
      { k: 'Ubicación', v: p.a ? 'Aproximada (centro de la vereda)' : p.g ? 'Estimada a partir de la dirección' : '' },
    ].filter(f => f.v);
    this.c.pinFicha.set({ color: cat?.color ?? '#64748b', glifo: GLIFO[p.c], categoria: cat?.nombre ?? p.c, titulo: p.n, filas, fuente: p.f, mapa2d: { punto: p.n, lat: p.lat ?? q.lat, lng: p.lng ?? q.lon, desde: '3d' }, aproximada: !!p.a || !!p.g });
  }

  /**
   * Levanta la señal roja de cada espacio con actividad próxima. Va aparte del arranque (no lo retrasa) y, si la base no
   * responde, simplemente no hay señales. Si el espacio ya tiene ícono a menos de 35 m, el punto se prende de su esquina.
   */
  async construirBalizas(): Promise<void> {
    const agenda = await this.c.agendaEspacios.agenda();
    if (this.c.destruido || !agenda.length) return;
    this.c.agendaPorId = new Map(agenda.map(a => [a.espacio, a]));
    this.refBaliza.clear();
    this.c.espacioDeRef.clear();
    this.c.iconosConAgenda.clear();
    const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\b(de|del|la|el|los|las|girardota)\b/g, '').replace(/\s+/g, ' ').trim();
    const equip = this.c.iconosEquip.filter(ic => ic.ref?.tipo === 'equip');
    const datos = agenda.map(a => {
      // el ícono del edificio manda sobre las coordenadas del catálogo: primero por nombre, si no, el más cercano a menos de 35 m
      const nombre = sinTildes(a.nombre), x0 = this.c.aX(a.lng), z0 = this.c.aZ(a.lat);
      let cerca: Icono | undefined = equip.find(ic => {
        const n = sinTildes(this.c.equipamientos[ic.ref!.i].n);
        return n.length > 3 && (n === nombre || n.includes(nombre) || nombre.includes(n));
      });
      if (!cerca) {
        let dMin = 35;
        for (const ic of equip) { const d = Math.hypot(ic.x - x0, ic.z - z0); if (d < dMin) { dMin = d; cerca = ic; } }
      }
      if (cerca?.ref) { this.refBaliza.set(a.espacio, cerca.ref); this.c.espacioDeRef.set(`${cerca.ref.tipo}:${cerca.ref.i}`, a.espacio); this.c.iconosConAgenda.add(cerca); }
      const x = cerca ? cerca.x : x0, z = cerca ? cerca.z : z0;
      return { id: a.espacio, x, z, suelo: cerca ? this.c.alturaXZ(x, z) : this.c.alturaEn(a.lng, a.lat), cima: cerca ? cerca.cima : null, total: a.total };
    });
    this.c.balizas ??= crearBalizas(this.c.grupoCapa('balizas'));
    this.c.balizas.poner(datos);
  }

  /** Abre el panel del espacio con su agenda; si tiene ícono usa su ficha de siempre, si no arma una con lo del catálogo. */
  abrirBaliza(id: string): void {
    const a = this.c.agendaPorId.get(id);
    if (!a) return;
    const ref = this.refBaliza.get(id);
    if (ref) this.c.abrirPin(ref);                          // ya incorpora la agenda del espacio
    else {
      const t = TIPO_ESPACIO[a.tipoEspacio] ?? TIPO_ESPACIO['parque'];
      this.c.pinFicha.set({
        color: '#7B5EA7', glifo: t.glifo, categoria: `Espacio público · ${t.nombre}`, titulo: a.nombre,
        filas: [], fuente: 'Catálogo de espacios públicos · Interacción territorial', mapa2d: null, aproximada: false,
      });
    }
    const ficha = this.c.pinFicha();
    if (ficha && !ficha.agenda) this.c.pinFicha.set({ ...ficha, agenda: this.fichaAgenda(a) });
    const objetivo = new THREE.Vector3(this.c.aX(a.lng), this.c.alturaEn(a.lng, a.lat) + 10, this.c.aZ(a.lat));
    this.c.capaCamara.volarA(objetivo.clone().add(this.c.camara.position.clone().sub(this.c.controles.target).normalize().multiplyScalar(450)), objetivo);
  }

  fichaAgenda(a: AgendaEspacio): FichaAgenda {
    const dia = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'America/Bogota' });
    return {
      espacio: a.espacio, total: a.total,
      items: a.proximas.map(p => ({
        id: p.id, titulo: p.titulo, cuando: dia.format(new Date(p.inicio)),
        quien: p.organiza === 'ciudadania' ? 'Organiza la ciudadanía' : p.dependencia,
        cupos: p.cupos ? `${Math.max(p.cupos - p.inscritos, 0)} de ${p.cupos} cupos libres` : '',
      })),
    };
  }
}
