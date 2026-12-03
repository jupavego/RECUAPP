// Pegar una vez en una página de resultados de Google (javascript_tool). Guarda EX en localStorage.
// Uso tras cada búsqueda: eval('('+localStorage.EX+')')('dominio-antioquia.gov.co')
window.EX = (d) => {
  const re = new RegExp('([^\\n.:]{0,45})\\b([\\w.-]+@' + d.replace(/\./g, '\\.') + ')', 'gi'); const o = {};
  document.querySelectorAll('div.MjjYud').forEach(r => {
    const a = r.querySelector('a[href^="http"]'); if (!a) return; const h = new URL(a.href).host;
    for (const m of r.innerText.matchAll(re)) { const k = m[2].toLowerCase(); (o[k] = o[k] || new Set()).add(h + ' «' + m[1].trim().slice(-40) + '»'); }
  });
  return Object.entries(o).map(([k, v]) => k + ' ← ' + [...v].slice(0, 2).join(' | ')).join('\n');
};
localStorage.EX = window.EX.toString(); 'ok';
