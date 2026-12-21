// Extractor de Gmail para actualizar_tablero.py (pegar en javascript_tool sobre una pestaña de mail.google.com, cuenta recuaapp@gmail.com).
// Paso 1 (devuelve al instante): lanza la lectura de Enviados y Recibidos desde DESDE (AAAA/MM/DD) y la deja en window.__p.
// Paso 2 (>=40 s despues): `await window.__p; window.__salida(CORTE_MIN)` -> texto compacto, solo lo posterior a CORTE_MIN (minutos desde las 00:00 de hoy).
// Si la salida pasa de ~1000 car., pedirla por trozos: window.__salida(CORTE_MIN).slice(0,900), .slice(900,1800)...
window.__o = new Map();
const W = m => new Promise(r => setTimeout(r, m)), DESDE = '2026/12/17';
const g = k => [...document.querySelectorAll('tr.zA')].filter(r => r.offsetParent).forEach(r => {
  const q = s => r.querySelector(s), t = (q('td.xW span') || {}).title || '', s = (q('.bog') || {}).textContent || '',
    f = [...r.querySelectorAll('.yW span[email]')].map(e => e.getAttribute('email')),
    n = ((q('.yW') || {}).textContent || '').trim().slice(0, 30), y = ((q('.y2') || {}).textContent || '').replace(/\s+/g, ' ').slice(0, 230);
  window.__o.set(k + t + s + f, { k, t, s, f, n, y });
});
window.__p = (async () => {
  for (const [k, q] of [['S', 'in:sent after:' + DESDE], ['I', 'in:inbox after:' + DESDE]])
    for (let p = 1; p <= 10; p++) {
      location.hash = '#search/' + encodeURIComponent(q) + (p > 1 ? '/p' + p : '');
      await W(2800); const c = window.__o.size; g(k); if (window.__o.size - c < 50) break;
    }
})();
const mn = t => { const m = /(\d+):(\d+)\s*(AM|PM)/.exec(t); return m ? ((+m[1] % 12) + (m[3] == 'PM' ? 12 : 0)) * 60 + +m[2] : 0; };
const hm = t => { const m = mn(t); return String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
window.__salida = (corte) => [...window.__o.values()].filter(x => mn(x.t) >= corte).map(x => {
  const muni = ((x.s + ' ' + x.y).match(/([A-ZÁÉÍÓÚÑ][\wáéíóúñÁÉÍÓÚÑ.\- ]*?) en un mapa 3D/) || [, ''])[1];
  if (x.k == 'S') return 'S|' + x.s.replace(/ en un mapa 3D.*/, '').replace('Corrección: ', 'C:') + '|' + hm(x.t);
  if (/mailer-daemon|postmaster/.test(x.f.join()) || /Delivery|postmaster/i.test(x.n))
    return 'RB|' + muni + '|' + ((x.y.match(/[\w.\-]+@[\w.\-]+\.\w+/) || [''])[0]) + '|' + (/blocked/i.test(x.y) ? 'BLOQ' : 'NF') + '|' + hm(x.t);
  return 'RE|' + muni + '|' + x.n.slice(0, 20) + '|' + x.y.slice(0, 200) + '|' + hm(x.t);
}).join('\n');
'iniciado';
