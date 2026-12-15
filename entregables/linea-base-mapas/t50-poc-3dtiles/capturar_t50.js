// T50 · Fragmento para la consola del mapa 3D (servidor de desarrollo), con el mapa ya construido y la ventana en
// 1600 × 900. Fija las cámaras de la comparación, captura el lienzo y lo manda a scripts/t50_recibir_volcado.py
// (arrancado con --capturas --carpeta entregables/linea-base-mapas/t50-poc-3dtiles/capturas).
// Prefijo «hoy» sin parámetro y «poc» con ?tiles=poc. Después: python -I .../comparar_capturas.py
// Sin ?perf ni ?tiles no existe window.__mapa3d: se toma con ng.getComponent.
const c = window.__mapa3d ?? ng.getComponent(document.querySelector('app-mapa3d'));
const prefijo = c.capaTeselas3d.modo === 'poc' ? 'poc' : 'hoy';
const cx = c.aX(-75.446118), cz = c.aZ(6.377512);
const geo = (lon, lat, s) => { const x = c.aX(lon), z = c.aZ(lat); return [x, c.alturaEn(lon, lat) + s, z]; };
const esc = (x, z, s) => [x, c.alturaXZ(x, z) + s, z];
window.__t50 = {
  vistas: {
    'parque': { p: geo(-75.4490, 6.3748, 260), o: geo(-75.446176, 6.37768, 10) },          // 3d-02 de camaras.json
    'calle': { p: geo(-75.44695, 6.37695, 22), o: geo(-75.446118, 6.377512, 6) },
    'borde-este': { p: esc(cx + 120, cz + 170, 160), o: esc(cx + 200, cz + 20, 0) },        // costura con lo no horneado
    'cenital': { p: esc(cx + 1, cz + 1, 620), o: esc(cx, cz, 0) },
    'general': { p: geo(-75.5180, 6.3770, 5200), o: geo(-75.4460, 6.3770, 0) },             // 3d-01 de camaras.json
  },
  async fijar(nombre, espera = 5000) {
    const v = this.vistas[nombre];
    if (!c.modoFoto()) c.alternarFoto();
    c.vuelo = null; c.camara.position.set(...v.p); c.controles.target.set(...v.o); c.controles.update();
    c.cielo?.orientar(c.controles.target.clone().sub(c.camara.position));
    const fin = performance.now() + espera;
    while (performance.now() < fin) { c.ultimaActividad = performance.now(); await new Promise(r => setTimeout(r, 200)); }
  },
  // el lienzo no conserva el dibujo: se dibuja y se lee en el mismo paso
  async capturar(nombre) {
    c.capaTeselas3d.actualizar(); c.renderizar();
    const blob = await (await fetch(c.renderer.domElement.toDataURL('image/png'))).blob();
    await fetch('http://127.0.0.1:4239/' + nombre + '.png', { method: 'POST', body: blob });
    return blob.size;
  },
};
const G = ['calzada', 'aceras', 'franjas', 'vías', 'edificios', 'fachadas', 'equipamientos', 'teselas 3d'];
const capasVista = () => Object.fromEntries(c.resumenCapas(false).filter(r => G.includes(r.capa)).map(r => [r.capa, [r.trisAhora, r.llamadasAhora]]));
const salida = {};
for (const v of ['parque', 'calle', 'borde-este', 'cenital', 'general']) {
  await __t50.fijar(v);
  salida[v] = { tam: await __t50.capturar(`${prefijo}-${v}`), capas: capasVista() };
}
c.irAMomento('noche'); await __t50.fijar('parque', 7000);
salida.noche = { tam: await __t50.capturar(`${prefijo}-parque-noche`) };
c.irAMomento('dia');
await fetch(`http://127.0.0.1:4239/cifras-${prefijo}.json`, { method: 'POST', body: JSON.stringify({ vistas: salida, cifras: c.capaTeselas3d.medirCarga() }, null, 1) });
