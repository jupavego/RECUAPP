/** Nombres de lugar que entrega Cloudflare (a veces en inglés o sin tildes) → como se escriben en Colombia. */
const DEPARTAMENTOS: Record<string, string> = {
  'bogota d c': 'Bogotá D. C.', 'bogota': 'Bogotá D. C.', 'atlantico': 'Atlántico', 'bolivar': 'Bolívar', 'boyaca': 'Boyacá',
  'caqueta': 'Caquetá', 'choco': 'Chocó', 'cordoba': 'Córdoba', 'quindio': 'Quindío', 'narino': 'Nariño', 'guainia': 'Guainía',
  'vaupes': 'Vaupés',
};

/** sin tildes, en minúsculas y sin signos: «Bogotá, D.C.» → «bogota d c» */
export function clave(s: string | null | undefined): string {
  return (s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function regionEs(r: string | null | undefined): string {
  const s = (r ?? '').replace(/\s+(Department|Province|State)$/i, '').replace(/^Departamento (de |del )?/i, '').trim();
  const k = clave(s);
  if (/san andres/.test(k)) return 'San Andrés y Providencia';
  return DEPARTAMENTOS[k] ?? s;
}

/** «CO» → «Colombia», «US» → «Estados Unidos» */
export function paisEs(codigo: string | null | undefined): string {
  try { return new Intl.DisplayNames(['es'], { type: 'region' }).of((codigo ?? '').toUpperCase()) ?? (codigo ?? '—'); } catch { return codigo ?? '—'; }
}

/** Nombre de municipio para comparar: sin artículo inicial y con «Santa Fe» en una palabra («El Retiro» = «Retiro»). */
function claveMunicipio(s: string | null): string {
  return clave(s).replace(/^(el|la|los|las) (?=.)/, '').replace(/\bsanta fe\b/, 'santafe').replace(/\btolu viejo\b/, 'toluviejo');
}

/** Lo que trae cada municipio en data/mapa/colombia-municipios.json. */
export interface PropMunicipio { c: string; n: string; d: string; p: [number, number] }

/**
 * Busca el municipio de una ciudad aproximada. Primero por nombre exacto en su departamento; si no, el único del
 * departamento cuyo nombre contiene todas las palabras («Cartagena» → «Cartagena de Indias»). Sin departamento solo vale
 * un nombre que no se repita en el país. Devuelve null antes que adivinar.
 */
export function buscadorDeMunicipios(lista: PropMunicipio[]): (region: string | null, ciudad: string | null) => PropMunicipio | null {
  const porDepto = new Map<string, { k: string; m: PropMunicipio }[]>();
  const porNombre = new Map<string, PropMunicipio[]>();
  for (const m of lista) {
    const k = claveMunicipio(m.n), d = clave(m.d);
    porDepto.set(d, [...(porDepto.get(d) ?? []), { k, m }]);
    porNombre.set(k, [...(porNombre.get(k) ?? []), m]);
  }
  const bogota = lista.find(m => m.c === '11001') ?? null;
  return (region, ciudad) => {
    const k = claveMunicipio(ciudad), d = clave(regionEs(region));
    if (!k) return null;
    if (d === 'bogota d c' || k === 'bogota' || k === 'bogota d c') return bogota;
    const depto = porDepto.get(d);
    if (!depto) { const iguales = porNombre.get(k) ?? []; return iguales.length === 1 ? iguales[0] : null; }
    const exacto = depto.find(x => x.k === k);
    if (exacto) return exacto.m;
    const palabras = k.split(' ');
    const parecidos = depto.filter(x => { const t = x.k.split(' '); return palabras.every(p => t.includes(p)); });
    return parecidos.length === 1 ? parecidos[0].m : null;
  };
}

type Anillo = number[][];
function dentro(x: number, y: number, poligonos: Anillo[][]): boolean {
  let en = false;
  for (const pol of poligonos) for (const a of pol) {
    for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
      if ((a[i][1] > y) !== (a[j][1] > y) && x < (a[j][0] - a[i][0]) * (y - a[i][1]) / (a[j][1] - a[i][1]) + a[i][0]) en = !en;
    }
  }
  return en;
}

/**
 * Reparte n puntos alrededor de la cabecera, sin salirse del municipio y más juntos hacia el centro, para que con puntos
 * translúcidos se lea la densidad. El lugar exacto de cada visita no se conoce, solo su municipio. El orden sale mezclado:
 * si no, las visitas de una misma fecha formarían anillos. Siempre da el mismo resultado para los mismos datos.
 */
export function repartir(n: number, centro: [number, number], poligonos: Anillo[][]): [number, number][] {
  let area = 0;
  for (const pol of poligonos) for (const a of pol) {
    for (let i = 0, j = a.length - 1; i < a.length; j = i++) area += (a[j][0] * a[i][1] - a[i][0] * a[j][1]) / 2;
  }
  let radio = Math.min(0.03 * Math.sqrt(n), 0.9 * Math.sqrt(Math.abs(area) / Math.PI));
  const sal: [number, number][] = [centro];
  // Con la cabecera pegada al borde caben menos puntos por vuelta: los que falten salen de otra vuelta, más cerrada.
  for (let v = 0; sal.length < n && v < 60; v++, radio *= 0.85) {
    for (let i = 1; sal.length < n && i < n * 6 + 60; i++) {
      const r = radio * Math.pow(i / n, 0.8), t = i * 2.399963 + v;
      const x = centro[0] + r * Math.cos(t), y = centro[1] + r * Math.sin(t);
      if (dentro(x, y, poligonos)) sal.push([x, y]);
    }
  }
  while (sal.length < n) sal.push(centro);
  let s = 1;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 48271) % 2147483647;
    const k = s % (i + 1);
    [sal[i], sal[k]] = [sal[k], sal[i]];
  }
  return sal.slice(0, n);
}
