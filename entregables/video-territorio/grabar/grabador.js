// Grabador de tomas del video «Lo que no se ve desde la autopista».
// Se carga en localhost:4200/mapa3d con receptor.py corriendo (127.0.0.1:9979):
//   (0,eval)(await (await fetch('http://127.0.0.1:9979/grabador.js')).text()); GRAB.todas()
// Detiene el bucle del mapa, usa un reloj virtual (30 fps) y manda cada cuadro 1080×1920 al receptor.
//
// Alturas: el relieve (alturaXZ) queda por DEBAJO de losas, andenes y vías (parque +2,1 m, placa huella +1,9 m).
// A pie, la altura del suelo sale de un rayo vertical contra la escena, medido 1 vez por metro antes de grabar
// (cada rayo tarda ~0,9 s) e interpolado. Velocidades: a pie 1,3 m/s; vuelo junto a la autopista 25 m/s (como los carros).
// Duración de cada toma = duración de su escena en el montaje + 0,38 s de transición: el montaje no acelera ni frena.
(() => {
  const C = ng.getComponent(document.querySelector('app-mapa3d'));
  const V3 = C.camara.position.constructor;
  const FPS = 30, W = 540, H = 960, OJOS = 1.6, A_PIE = 1.3;

  // ── preparación: bucle detenido, reloj virtual, modo foto, sin tilt-shift, lienzo de 1080×1920
  cancelAnimationFrame(C.animacion);
  window.__t = window.__t || performance.now();
  performance.now = () => window.__t;
  if (!C.modoFoto()) C.alternarFoto();
  C.tiltShift = false; C.tiltK = 0;
  C.renderer.setPixelRatio(2);
  C.renderer.setSize(W, H, false);
  C.cielo?.redimensionar(W * 2, H * 2);
  C.camara.aspect = W / H;

  // ── utilidades
  const lerp = (a, b, u) => a + (b - a) * u;
  const ease = u => 0.55 * u + 0.45 * u * u * (3 - 2 * u);
  const suave = u => u * u * (3 - 2 * u);
  const LL = (a, b, u) => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  const metros = (a, b) => Math.hypot((b[0] - a[0]) * 110540, (b[1] - a[1]) * 110626);
  const P = (ll, h) => { const x = C.aX(ll[1]), z = C.aZ(ll[0]); return new V3(x, C.alturaXZ(x, z) + h, z); };
  const paso = t => 0.025 * Math.sin(2 * Math.PI * 1.8 * t);                 // balanceo: 1,8 pasos/s a 1,3 m/s
  const via = s => [6.399593 + 0.629 * s / 110540, -75.43296 + 0.777 * s / 110626];   // autopista, s m desde el peaje
  const lado = (ll, m) => [ll[0] + 0.777 * m / 110540, ll[1] - 0.629 * m / 110626];   // m al noroeste de la vía
  const CATEDRAL = [6.376837, -75.445853], PEAJE = [6.399593, -75.43296];
  const CASCO = [6.3775, -75.446], CENTRO = [6.385, -75.455];
  const PALMAR_SIG = [6.32453, -75.44421], PLACA = [6.3234, -75.44331];
  const SAN_ANDRES = [6.40117, -75.44326], MIRADOR = [6.4255, -75.4800];   // ~150 m adentro de la cima: evita el borde del modelo

  // suelo real bajo un punto: la superficie más alta que no pase de 4 m sobre el relieve (losa, andén, vía),
  // sin árboles, gente ni carros (InstancedMesh) ni sprites
  const rc = new C.raycaster.constructor(); rc.camera = C.camara; rc.far = 800;
  function sueloRayo(ll) {
    const x = C.aX(ll[1]), z = C.aZ(ll[0]), r = C.alturaXZ(x, z);
    rc.set(new V3(x, r + 400, z), new V3(0, -1, 0));
    const hits = rc.intersectObjects(C.escena.children, true)
      .filter(i => i.object.visible && !i.object.isSprite && !i.object.isInstancedMesh && i.point.y <= r + 4);
    return hits.length ? Math.max(r, hits[0].point.y) : r;
  }
  // caminata a velocidad constante: desde a, en dirección a b, durante dur s; suelo medido cada metro
  function caminata(a, b, dur) {
    const largo = A_PIE * dur, tot = metros(a, b), fin = LL(a, b, largo / tot);
    const n = Math.max(2, Math.ceil(largo)), y = [];
    for (let i = 0; i <= n; i++) y.push(sueloRayo(LL(a, fin, i / n)));
    return u => {                                   // u en [0,1] → posición de los ojos
      const ll = LL(a, fin, u), k = Math.min(n - 1e-9, u * n), i = Math.floor(k);
      const piso = lerp(y[i], y[i + 1], k - i);
      return new V3(C.aX(ll[1]), piso + OJOS, C.aZ(ll[0]));
    };
  }
  const RUTAS = {};
  function momentoYa(m) { C.irAMomento(m); C.animarAmbiente(3); }
  function orbita(ang, R, centro) {
    const a = ang * Math.PI / 180;
    return [centro[0] - Math.cos(a) * R / 110540, centro[1] + Math.sin(a) * R / 110626];
  }

  // cortes de las miradas al ritmo de la voz (tiempo del clip): El Palmar · parque · autopista · La Holanda
  const CORTES = [0, 2.5, 4.25, 6.7, 11.3];

  // ── tomas: f(u, t) → { p, q, fov, amb (dt del ambiente) }; kn/kt = nubes y tráfico acelerados
  const TOMAS = {
    gancho: { dur: 9.2, pre: () => { momentoYa('dia'); RUTAS.gancho = caminata([6.37758, -75.446193], [6.37750, -75.44612], 9.2); },
      f: (u, t) => { const p = RUTAS.gancho(u); p.y += paso(t);
        return { p, q: P(CATEDRAL, lerp(5, 8, suave(u))), fov: 65 }; } },

    paso: { dur: 10.4, pre: () => momentoYa('dia'), f: (u) => {
      const s = lerp(-260, 0, u);                                    // 25 m/s constantes, como los carros
      return { p: P(lado(via(s), 50), lerp(45, 90, suave(u))), q: P(via(s + 300), 0), fov: lerp(62, 56, u) }; } },

    entero: { dur: 7, pre: () => momentoYa('dia'), f: (u, t) => {
      const v = ease(Math.min(1, t / 6));
      const a = lado(via(0), 50), b = [CENTRO[0] - 0.0317, CENTRO[1]];
      return { p: P(LL(a, b, v), lerp(90, 6000, Math.pow(v, 1.4))), q: P(LL(via(300), CENTRO, v), 0), fov: lerp(38, 50, v) }; } },

    miradas: { dur: 11.3, pre: () => { momentoYa('dia');
        RUTAS.palmar = caminata([6.3236, -75.44352], PALMAR_SIG, CORTES[1] - CORTES[0]);
        RUTAS.parque = caminata([6.37753, -75.44627], CATEDRAL, CORTES[2] - CORTES[1]); },
      f: (u, t) => {
        const k = CORTES.findIndex((c, i) => t >= c && t < CORTES[i + 1]), su = (t - CORTES[k]) / (CORTES[k + 1] - CORTES[k]), e = ease(su);
        if (k === 0) { const p = RUTAS.palmar(su); p.y += paso(t); return { p, q: P(PALMAR_SIG, 3), fov: 65 }; }
        if (k === 1) { const p = RUTAS.parque(su); p.y += paso(t);
          return { p, q: P(LL([6.3772, -75.4455], CATEDRAL, e), lerp(4, 9, e)), fov: 65 }; }
        if (k === 2) return { p: P(LL([6.39831, -75.43541], [6.39838, -75.43532], su), 40), q: P(PEAJE, 5), fov: 45 };
        return { p: P(MIRADOR, 40), q: P(LL([6.405, -75.43], CASCO, e), 500), fov: 55 }; } },

    vias: { dur: 13.4, pre: async () => { momentoYa('dia'); if (!C.flujoVisible()) C.alternarFlujo(); for (let i = 0; i < 200 && C.cargandoFlujo(); i++) await new Promise(r => setTimeout(r, 100)); },
      post: () => { if (C.flujoVisible()) C.alternarFlujo(); },
      f: (u, t) => {
        const A = [6.392, -75.44];
        if (t < 4.4) return { p: P([A[0] - 0.00045, A[1]], 3000), q: P(A, 0), fov: 38 };
        const v = ease((t - 4.4) / 9);
        return { p: P(LL([A[0] - 0.00045, A[1]], [PLACA[0] + 0.00054, PLACA[1]], v), lerp(3000, 180, Math.pow(v, 0.7))),
          q: P(LL(A, PLACA, v), 0), fov: 38 }; } },

    tiempo: { dur: 15, kn: 40, kt: 20, pre: () => momentoYa('dia'), f: (u, t) => {
      let amb = 1 / FPS;
      if (t >= 2 && t < 2 + 1 / FPS) C.irAMomento('atardecer');
      if (t >= 8.5 && t < 8.5 + 1 / FPS) C.irAMomento('noche');
      if ((t >= 2 && t < 6.5) || (t >= 8.5 && t < 13)) amb = (1 / FPS) * 2.5 / 4.5;
      return { p: P(MIRADOR, 300), q: P([CASCO[0], lerp(-75.450, -75.442, u)], 320), fov: 33, amb }; } },

    plan: { dur: 10.1, pre: () => { momentoYa('noche');
        const i = C.piezas.findIndex(x => /san andr/i.test(x.zona?.n ?? '')); if (i >= 0) C.elegir(i); C.vuelo = null; },
      post: () => C.deseleccionar(),
      f: (u) => ({ p: P(LL([6.392, -75.452], [6.395, -75.4495], ease(u)), lerp(900, 700, ease(u))), q: P(SAN_ANDRES, 0), fov: 40 }) },

    cierre: { dur: 11, pre: () => momentoYa('noche'), f: (u, t) => {
      let amb = 1 / FPS;
      if (t >= 7.5 && t < 7.5 + 1 / FPS) C.irAMomento('amanecer');
      if (t >= 7.5) amb = (1 / FPS) * 2.5 / 3;
      const ll = orbita(lerp(200, 290, ease(u)), 3200, CASCO);      // 90° en 11 s: ~8°/s
      return { p: P(ll, 800), q: P(CASCO, 150), fov: 38, amb }; } },
  };

  // ── un cuadro con el reloj virtual
  function cuadro(s, kn = 1, kt = 1) {
    const dt = 1 / FPS;
    window.__t += dt * 1000;
    C.camara.fov = s.fov; C.camara.position.copy(s.p); C.controles.target.copy(s.q); C.camara.lookAt(s.q);
    C.camara.updateProjectionMatrix();
    C.ajustarPlanoCercano();
    C.animarAmbiente(s.amb ?? dt);
    C.ajustarAtmosfera();
    C.tiltK = 0;
    C.animarAlzado(); C.sombraSucia = true; C.actualizarSombras();
    C.actualizarArboles(); C.actualizarFachadas(); C.actualizarCercas(); C.animarSemaforos();
    C.animarNubes(dt * kn); C.animarNiebla(dt * kn); C.animarPajaros(dt); C.animarAvion(dt); C.animarEstela(dt);
    C.animarTrafico(dt * kt); C.animarGente(dt); C.animarHumo(); C.animarAuras(window.__t / 1000);
    C.animarConfluencias(); C.animarColorRio(dt);
    if (C.texturaRio) C.texturaRio.offset.y -= dt * 0.6;
    C.renderizar();
  }

  async function una(id, desde = 0) {
    const T = TOMAS[id], N = Math.round(T.dur * FPS);
    GRAB.estado = { toma: id, n: 0, N, listo: false, fase: 'preparando' };
    await T.pre?.();
    for (let w = 0; w < 4; w++) { window.__t -= 1000 / FPS; cuadro(T.f(0, 0)); }   // precalentar sin avanzar el tiempo
    for (let n = desde; n < N; n++) {
      const t = n / FPS, s = T.f(n / (N - 1), t);
      cuadro(s, T.kn ?? 1, T.kt ?? 1);
      const img = C.renderer.domElement.toDataURL('image/jpeg', 0.92);
      await fetch('http://127.0.0.1:9979', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ toma: id, n, img }) });
      GRAB.estado = { toma: id, n: n + 1, N, listo: false };
    }
    await T.post?.();
  }

  async function todas(ids = Object.keys(TOMAS)) {
    GRAB.error = null;
    try { for (const id of ids) await una(id); GRAB.estado = { ...GRAB.estado, listo: true }; }
    catch (e) { GRAB.error = String(e); }
  }

  window.GRAB = { TOMAS, una, todas, cuadro, sueloRayo, caminata, P, estado: null, error: null };
  return 'grabador listo: ' + Object.keys(TOMAS).join(', ');
})();
