const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** '2026-11-03' → '3 nov' (sin pasar por zona horaria) */
export function fechaCorta(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${MESES[m - 1]}`;
}

/** 95 → '1 min 35 s'; 7260 → '2 h 1 min' */
export function duracion(s: number | null | undefined): string {
  if (!s) return '—';
  if (s >= 3600) return `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`;
  return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
}

export function numero(n: number): string { return n.toLocaleString('es-CO'); }
export function porcentaje(parte: number, total: number): string { return total ? Math.round(parte / total * 100) + ' %' : '—'; }
/** promedio con un decimal: '3,4' */
export function promedio(suma: number, n: number): string {
  return n ? (suma / n).toLocaleString('es-CO', { maximumFractionDigits: 1 }) : '—';
}
