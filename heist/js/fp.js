'use strict';
// ===== Vista en primera persona (3D con three.js) =====
// La simulación (IA, sigilo, botín...) es la misma que en la vista cenital: aquí solo se dibuja el mundo en 3D.
// Coordenadas: x del mundo -> x 3D, y del mundo -> z 3D, la altura es el eje y (en las mismas unidades: 32 = una casilla).
function fpWanted() { return !(typeof Profile !== 'undefined' && Profile.settings && Profile.settings.view === 'top'); }
function fpOn() { return !!(window.THREE && FP.ok() && W && !W.demo && Game.state === 'play' && fpWanted()); }

const FP = (() => {
  const WALLH = 88, DOORH = 66, EYE = 50, EYE_C = 33;
  let R = null, scene = null, cam = null, cvs = null, failed = false;
  let lvl = null; // escena del nivel actual
  const st = { pitch: 0, locked: false, lockFailed: false, releasing: false, wasLocked: false, eye: EYE, fovZoom: 1 };
  let THREE_ = null;

  function init() {
    if (R) return true; if (failed || !window.THREE) return false;
    THREE_ = window.THREE;
    cvs = document.getElementById('game3d');
    try { R = new THREE_.WebGLRenderer({ canvas: cvs, antialias: !Input.touchMode, powerPreference: 'high-performance' }); }
    catch (e) { failed = true; console.warn('WebGL no disponible', e); return false; }
    R.outputColorSpace = THREE_.SRGBColorSpace;
    cam = new THREE_.PerspectiveCamera(75, 1, 2, 3200);
    sizeIt();
    addEventListener('resize', sizeIt);
    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', () => { st.lockFailed = true; });
    return true;
  }
  function sizeIt() {
    if (!R) return;
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, Input.touchMode ? 1.25 : 1.5));
    R.setSize(innerWidth, innerHeight, false);
  }

  // ---------- utilidades ----------
  const C = (hex) => new THREE_.Color(hex);
  function canvasTex(c, rep) { const t = new THREE_.CanvasTexture(c); t.colorSpace = THREE_.SRGBColorSpace; t.anisotropy = 4; if (rep) { t.wrapS = t.wrapT = THREE_.RepeatWrapping; } return t; }
  function lightAt(x, y) {
    const L = W.L, fx = x / T - 0.5, fy = y / T - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
    const g = (a, b) => { a = clamp(a, 0, L.W - 1); b = clamp(b, 0, L.H - 1); return L.light[L.idx(a, b)]; };
    return lerp(lerp(g(x0, y0), g(x0 + 1, y0), ax), lerp(g(x0, y0 + 1), g(x0 + 1, y0 + 1), ax), ay);
  }
  // brillo (0..1) -> multiplicador de color lineal; de noche las sombras son azuladas pero se sigue viendo algo
  function lightRGB(v, out) {
    const n = W.L.night, lo = n ? [0.045, 0.06, 0.12] : [0.2, 0.21, 0.25], hi = [1.04, 1.0, 0.94];
    const f = clamp(v, 0, 1), e = Math.pow(f, 0.85);
    out[0] = lo[0] + (hi[0] - lo[0]) * e; out[1] = lo[1] + (hi[1] - lo[1]) * e; out[2] = lo[2] + (hi[2] - lo[2]) * e; return out;
  }
  const tmpC = [0, 0, 0];

  // geometría combinada con color por vértice; cada vértice recuerda dónde mira la luz para poder recolorear (apagón)
  function GB() { return { pos: [], uv: [], col: [], idx: [], ls: [] }; }
  function quad(g, a, b, c, d, uvs, lx, ly, shade, shadeB) {
    const i = g.pos.length / 3;
    for (const [k, p] of [a, b, c, d].entries()) {
      g.pos.push(p[0], p[1], p[2]); g.uv.push(uvs[k * 2], uvs[k * 2 + 1]);
      const s = (k >= 2 && shadeB != null) ? shadeB : shade; g.ls.push(lx, ly, s); g.col.push(1, 1, 1);
    }
    g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  function finish(g) {
    const geo = new THREE_.BufferGeometry();
    geo.setAttribute('position', new THREE_.Float32BufferAttribute(g.pos, 3));
    geo.setAttribute('uv', new THREE_.Float32BufferAttribute(g.uv, 2));
    geo.setAttribute('color', new THREE_.Float32BufferAttribute(g.col, 3));
    geo.setIndex(g.idx); geo.userData.ls = new Float32Array(g.ls);
    recolor(geo); return geo;
  }
  function recolor(geo) {
    const ls = geo.userData.ls, col = geo.attributes.color.array;
    for (let i = 0; i < ls.length; i += 3) { lightRGB(lightAt(ls[i], ls[i + 1]), tmpC); const s = ls[i + 2]; col[i] = tmpC[0] * s; col[i + 1] = tmpC[1] * s; col[i + 2] = tmpC[2] * s; }
    geo.attributes.color.needsUpdate = true;
  }

  // ---------- texturas procedurales ----------
  const SLOTS = 7; // 0-2 estilos interiores, 3 fachada, 4 seto, 5 techo, 6 marco de ventana
  function wallAtlas(L) {
    const w = 128, h = 256, c = mkCanvas(w * SLOTS, h), x = c.getContext('2d');
    const noise = (x0, col, a, n = 400) => { for (let k = 0; k < n; k++) { x.fillStyle = col; x.globalAlpha = Math.random() * a; x.fillRect(x0 + Math.random() * w, Math.random() * h, 2, 2); } x.globalAlpha = 1; };
    // 0: yeso claro con zócalo
    x.fillStyle = '#cfc6b6'; x.fillRect(0, 0, w, h); noise(0, '#8a8070', 0.25);
    x.fillStyle = '#e6dfd2'; x.fillRect(0, 0, w, 10); x.fillStyle = '#5a4a3a'; x.fillRect(0, h - 22, w, 22); x.fillStyle = '#76614b'; x.fillRect(0, h - 24, w, 3);
    // 1: madera noble (paneles) con friso
    x.fillStyle = '#8a6a4e'; x.fillRect(w, 0, w, h);
    x.fillStyle = '#b39a7c'; x.fillRect(w, 0, w, 120); noise(w, '#6a5644', 0.2);
    for (let k = 0; k < 2; k++) { x.strokeStyle = 'rgba(40,25,15,0.55)'; x.lineWidth = 3; x.strokeRect(w + 10 + k * 60, 136, 48, 100); x.strokeStyle = 'rgba(255,230,200,0.18)'; x.lineWidth = 1; x.strokeRect(w + 13 + k * 60, 139, 42, 94); }
    x.fillStyle = '#5a4030'; x.fillRect(w, 118, w, 8); x.fillStyle = '#3c2a1e'; x.fillRect(w, h - 14, w, 14);
    // 2: panel técnico gris azulado
    x.fillStyle = '#6f7c8f'; x.fillRect(w * 2, 0, w, h); noise(w * 2, '#3a4250', 0.25);
    x.strokeStyle = 'rgba(20,26,36,0.6)'; x.lineWidth = 2; for (let k = 0; k < 4; k++) x.strokeRect(w * 2 + 2, 2 + k * 64, w - 4, 60);
    x.fillStyle = 'rgba(255,255,255,0.35)'; for (let k = 0; k < 4; k++) for (const [a, b] of [[8, 8], [w - 8, 8], [8, 56], [w - 8, 56]]) { x.beginPath(); x.arc(w * 2 + a, k * 64 + b, 2, 0, TAU); x.fill(); }
    x.fillStyle = '#2b323d'; x.fillRect(w * 2, h - 12, w, 12);
    // 3: fachada de ladrillo
    x.fillStyle = '#7a4636'; x.fillRect(w * 3, 0, w, h);
    for (let r = 0; r < h / 12; r++) for (let k = -1; k < 4; k++) { const bx = w * 3 + k * 40 + (r % 2) * 20; x.fillStyle = `hsl(${12 + Math.random() * 8},${38 + Math.random() * 12}%,${30 + Math.random() * 10}%)`; x.fillRect(Math.max(w * 3, bx + 1), r * 12 + 1, Math.min(38, w * 4 - bx - 1), 10); }
    x.fillStyle = '#3d3a37'; x.fillRect(w * 3, h - 18, w, 18);
    // 4: seto
    x.fillStyle = '#1f4a22'; x.fillRect(w * 4, 0, w, h); for (let k = 0; k < 500; k++) { x.fillStyle = Math.random() < 0.5 ? '#2b6a2e' : '#163a19'; x.beginPath(); x.arc(w * 4 + Math.random() * w, Math.random() * h, 3 + Math.random() * 5, 0, TAU); x.fill(); }
    // 5: techo de placas
    x.fillStyle = '#d9d6cf'; x.fillRect(w * 5, 0, w, h); noise(w * 5, '#9a968d', 0.25, 600);
    x.strokeStyle = 'rgba(90,88,82,0.5)'; x.lineWidth = 2; x.strokeRect(w * 5 + 1, 1, w - 2, w - 2); x.strokeRect(w * 5 + 1, w + 1, w - 2, w - 2);
    // 6: marco metálico de ventana
    x.fillStyle = '#5b6672'; x.fillRect(w * 6, 0, w, h); x.fillStyle = '#7d8994'; x.fillRect(w * 6, 0, w, 6); x.fillRect(w * 6, h - 6, w, 6);
    return canvasTex(c);
  }
  function glowTex() { const c = mkCanvas(64, 64), x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.45)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return canvasTex(c); }
  function smokeTex() { const c = mkCanvas(64, 64), x = c.getContext('2d'); for (let k = 0; k < 7; k++) { const g = x.createRadialGradient(20 + Math.random() * 24, 20 + Math.random() * 24, 0, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); } return canvasTex(c); }
  function vanTex(tg) {
    const c = mkCanvas(512, 128), x = c.getContext('2d');
    x.fillStyle = '#e9e6dc'; x.fillRect(0, 0, 512, 128); x.fillStyle = '#2b5fa0'; x.fillRect(0, 84, 512, 16); x.fillStyle = '#f2c14e'; x.fillRect(0, 100, 512, 6);
    x.fillStyle = '#1f3d6b'; x.font = 'bold 40px Verdana, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('FONTANERÍA PÉREZ', 256, 44);
    x.font = 'bold 18px Verdana'; x.fillText('Urgencias 24 h', 256, 74);
    return canvasTex(c);
  }
  function paintingTex(hue, seed) {
    const c = mkCanvas(96, 72), x = c.getContext('2d'); let s = seed || 1; const rr_ = () => (s = (s * 16807) % 2147483647) / 2147483647;
    x.fillStyle = `hsl(${hue},45%,30%)`; x.fillRect(0, 0, 96, 72);
    for (let k = 0; k < 14; k++) { x.fillStyle = `hsla(${(hue + rr_() * 140) % 360},${50 + rr_() * 30}%,${35 + rr_() * 40}%,0.8)`; x.beginPath(); x.arc(rr_() * 96, rr_() * 72, 6 + rr_() * 20, 0, TAU); x.fill(); }
    x.strokeStyle = '#c9a040'; x.lineWidth = 8; x.strokeRect(0, 0, 96, 72); x.strokeStyle = '#6a4a1e'; x.lineWidth = 2; x.strokeRect(5, 5, 86, 62);
    return canvasTex(c);
  }

  // ---------- construcción del nivel ----------
  function isSolid(L, x, y) { if (!L.inB(x, y)) return true; const t = L.tile[L.idx(x, y)]; return t === TL.WALL || t === TL.WIN; }
  function inside(L, x, y) { return x >= L.bx && y >= L.by && x < L.bx + L.bw && y < L.by + L.bh; }
  const PROP_H = { shelf: 56, register: 34, counter: 34, case: 30, bench: 14, slot: 54, desk: 28, table: 28, sofa: 22, cabinet: 58, locker: 66, server: 76, monitors: 32, fridge: 62, vending: 66, crate: 30, artcrate: 46, pedestal: 34, dumpster: 36, safe: 44, car: 24, worktable: 28, bush: 26, pile: 12, cashpile: 14, goldpile: 12, jewelpile: 10, chippile: 12 };
  const PROP_FLAT = { painting: 1, depbox: 1, fuse: 1, search: 1, special: 1, tree: 1, plant: 1 };

  function build() {
    const L = W.L, Wp = L.W * T, Hp = L.H * T;
    if (lvl) dispose();
    scene = new THREE_.Scene();
    const night = L.night;
    const sky = night ? 0x060912 : 0x9cc4e4;
    scene.background = new THREE_.Color(sky);
    scene.fog = new THREE_.Fog(night ? 0x05070d : 0xb7cde0, night ? 160 : 500, night ? 1150 : 2300);
    scene.add(new THREE_.HemisphereLight(0xffffff, 0x3a4450, 2.4));
    const dl = new THREE_.DirectionalLight(0xffffff, 1.4); dl.position.set(0.4, 1, 0.3); scene.add(dl);
    lvl = { L, groups: [], geos: [], npc: new Map(), bags: new Map(), drills: new Map(), dyn: [], power: W.power };
    const floorTex = canvasTex(W.st.floor); floorTex.minFilter = THREE_.LinearMipmapLinearFilter;
    lvl.floorTex = floorTex;
    // luz del suelo (una muestra por casilla, interpolada)
    const lmData = new Uint8Array(L.W * L.H * 4), lm = new THREE_.DataTexture(lmData, L.W, L.H); lm.magFilter = lm.minFilter = THREE_.LinearFilter; lvl.lm = lm; lvl.lmData = lmData; fillLightmap();
    // suelo
    {
      const g = new THREE_.BufferGeometry();
      g.setAttribute('position', new THREE_.Float32BufferAttribute([0, 0, 0, Wp, 0, 0, Wp, 0, Hp, 0, 0, Hp], 3));
      g.setAttribute('uv', new THREE_.Float32BufferAttribute([0, 1, 1, 1, 1, 0, 0, 0], 2));
      g.setIndex([0, 2, 1, 0, 3, 2]);
      const m = new THREE_.Mesh(g, new THREE_.MeshBasicMaterial({ map: floorTex, lightMap: lm, lightMapIntensity: Math.PI }));
      scene.add(m); lvl.geos.push(g);
      // terreno fuera del mapa
      const out = new THREE_.Mesh(new THREE_.PlaneGeometry(Wp * 4, Hp * 4), new THREE_.MeshBasicMaterial({ color: night ? 0x0b120c : 0x2d4a2c }));
      out.rotation.x = -Math.PI / 2; out.position.set(Wp / 2, -0.6, Hp / 2); scene.add(out);
    }
    // paredes, setos, dinteles y techo
    const atlas = wallAtlas(L); lvl.atlas = atlas;
    const wg = GB(), cg = GB(), gl = GB();
    const su = (s) => [s / SLOTS + 0.001, (s + 1) / SLOTS - 0.001];
    const DIRS = [[0, -1, 1.0], [0, 1, 0.82], [-1, 0, 0.9], [1, 0, 0.74]];
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      const i = L.idx(x, y), t = L.tile[i], X = x * T, Y = y * T;
      if (t === TL.WALL || t === TL.WIN || t === TL.HEDGE) {
        const hedge = t === TL.HEDGE, H = hedge ? 40 : WALLH;
        for (const [dx, dy, sh] of DIRS) {
          const nx = x + dx, ny = y + dy; if (!L.inB(nx, ny)) continue;
          const nt = L.tile[L.idx(nx, ny)]; if (nt === TL.WALL || nt === TL.WIN || (hedge && nt === TL.HEDGE)) continue;
          if (!hedge && nt === TL.HEDGE) continue;
          // segmento de la cara
          let a, b; // extremos en planta
          if (dy === -1) { a = [X + T, Y]; b = [X, Y]; } else if (dy === 1) { a = [X, Y + T]; b = [X + T, Y + T]; } else if (dx === -1) { a = [X, Y]; b = [X, Y + T]; } else { a = [X + T, Y + T]; b = [X + T, Y]; }
          const lx = (nx + 0.5) * T, ly = (ny + 0.5) * T;
          const slot = hedge ? 4 : (inside(L, x, y) && inside(L, nx, ny) ? (L.wallStyle[i] || 0) : 3);
          const [u0, u1] = su(slot);
          const face = (h0, h1, sl, v0, v1) => { const [p0, p1] = sl; quad(wg, [a[0], h0, a[1]], [b[0], h0, b[1]], [b[0], h1, b[1]], [a[0], h1, a[1]], [p0, v0, p1, v0, p1, v1, p0, v1], lx, ly, sh * (h0 < 1 ? 0.8 : 1), sh); };
          if (t === TL.WIN) {
            face(0, 28, su(slot), 0, 28 / WALLH); face(70, WALLH, su(slot), 70 / WALLH, 1);
            face(26, 30, su(6), 0, 0.05); face(68, 72, su(6), 0.95, 1);
          } else face(0, H, [u0, u1], 0, H / WALLH);
        }
        if (hedge) { const [u0, u1] = su(4); quad(wg, [X, 40, Y], [X + T, 40, Y], [X + T, 40, Y + T], [X, 40, Y + T], [u0, 0, u1, 0, u1, 0.12, u0, 0.12], X + 16, Y + 16, 1.15); }
        if (t === TL.WIN) { // cristal
          const horiz = isSolid(L, x - 1, y) || isSolid(L, x + 1, y);
          if (horiz) quad(gl, [X, 28, Y + 16], [X + T, 28, Y + 16], [X + T, 70, Y + 16], [X, 70, Y + 16], [0, 0, 1, 0, 1, 1, 0, 1], X + 16, Y + 16, 1);
          else quad(gl, [X + 16, 28, Y], [X + 16, 28, Y + T], [X + 16, 70, Y + T], [X + 16, 70, Y], [0, 0, 1, 0, 1, 1, 0, 1], X + 16, Y + 16, 1);
        }
        continue;
      }
      if (t === TL.DOOR) { // dintel sobre la puerta
        const d = L.doors[L.doorAt[i]]; const [u0, u1] = su(inside(L, x, y) ? (L.wallStyle[i] || 0) : 3);
        if (!d || d.axis === 'h') {
          quad(wg, [X, DOORH, Y], [X + T, DOORH, Y], [X + T, WALLH, Y], [X, WALLH, Y], [u0, 0.75, u1, 0.75, u1, 1, u0, 1], X + 16, Y - 16, 0.9);
          quad(wg, [X, DOORH, Y + T], [X + T, DOORH, Y + T], [X + T, WALLH, Y + T], [X, WALLH, Y + T], [u0, 0.75, u1, 0.75, u1, 1, u0, 1], X + 16, Y + T + 16, 0.9);
        } else {
          quad(wg, [X, DOORH, Y], [X, DOORH, Y + T], [X, WALLH, Y + T], [X, WALLH, Y], [u0, 0.75, u1, 0.75, u1, 1, u0, 1], X - 16, Y + 16, 0.9);
          quad(wg, [X + T, DOORH, Y], [X + T, DOORH, Y + T], [X + T, WALLH, Y + T], [X + T, WALLH, Y], [u0, 0.75, u1, 0.75, u1, 1, u0, 1], X + T + 16, Y + 16, 0.9);
        }
        quad(wg, [X, DOORH, Y], [X + T, DOORH, Y], [X + T, DOORH, Y + T], [X, DOORH, Y + T], [u0, 0.76, u1, 0.76, u1, 0.8, u0, 0.8], X + 16, Y + 16, 0.7);
      }
      // techo del edificio
      if (inside(L, x, y)) { const [u0, u1] = su(5); quad(cg, [X, WALLH, Y], [X + T, WALLH, Y], [X + T, WALLH, Y + T], [X, WALLH, Y + T], [u0, 0, (u0 + u1) / 2, 0, (u0 + u1) / 2, 0.25, u0, 0.25], X + 16, Y + 16, 0.62); }
    }
    const wallGeo = finish(wg), ceilGeo = finish(cg);
    const wmat = new THREE_.MeshBasicMaterial({ map: atlas, vertexColors: true, side: THREE_.DoubleSide });
    scene.add(new THREE_.Mesh(wallGeo, wmat)); scene.add(new THREE_.Mesh(ceilGeo, wmat));
    lvl.geos.push(wallGeo, ceilGeo);
    if (gl.pos.length) { const gg = finish(gl); scene.add(new THREE_.Mesh(gg, new THREE_.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.22, side: THREE_.DoubleSide, depthWrite: false }))); }
    // utilería: cajas con la cara de arriba tomada del plano (mismo dibujo que la vista cenital)
    const pg = GB();
    const box = (x0, y0, x1, y1, h, lx, ly, inset = 0) => {
      x0 += inset; y0 += inset; x1 -= inset; y1 -= inset;
      const U = (x) => x / Wp, V = (y) => 1 - y / Hp, e = 3;
      quad(pg, [x0, h, y0], [x1, h, y0], [x1, h, y1], [x0, h, y1], [U(x0), V(y0), U(x1), V(y0), U(x1), V(y1), U(x0), V(y1)], lx, ly, 1.12);
      quad(pg, [x1, h, y0], [x0, h, y0], [x0, 0, y0], [x1, 0, y0], [U(x1), V(y0 + e), U(x0), V(y0 + e), U(x0), V(y0 + e), U(x1), V(y0 + e)], lx, ly, 0.85, 0.45);
      quad(pg, [x0, h, y1], [x1, h, y1], [x1, 0, y1], [x0, 0, y1], [U(x0), V(y1 - e), U(x1), V(y1 - e), U(x1), V(y1 - e), U(x0), V(y1 - e)], lx, ly, 0.78, 0.42);
      quad(pg, [x0, h, y0], [x0, h, y1], [x0, 0, y1], [x0, 0, y0], [U(x0 + e), V(y0), U(x0 + e), V(y1), U(x0 + e), V(y1), U(x0 + e), V(y0)], lx, ly, 0.7, 0.4);
      quad(pg, [x1, h, y1], [x1, h, y0], [x1, 0, y0], [x1, 0, y1], [U(x1 - e), V(y1), U(x1 - e), V(y0), U(x1 - e), V(y0), U(x1 - e), V(y1)], lx, ly, 0.66, 0.38);
    };
    const pileProps = new Set(L.inter.filter(it => it.kind === 'pile' && it.prop).map(it => it.prop));
    for (const p of L.props) {
      if (PROP_FLAT[p.kind] || pileProps.has(p)) continue;
      const h = PROP_H[p.kind] || 26, lx = (p.x0 + p.x1) / 2, ly = (p.y0 + p.y1) / 2;
      if (p.kind === 'car') { box(p.x0, p.y0, p.x1, p.y1, 22, lx, ly, 2); const w = p.x1 - p.x0, hh = p.y1 - p.y0; if (w > hh) box(p.x0 + w * 0.28, p.y0 + 4, p.x1 - w * 0.22, p.y1 - 4, 38, lx, ly); else box(p.x0 + 4, p.y0 + hh * 0.28, p.x1 - 4, p.y1 - hh * 0.22, 38, lx, ly); continue; }
      if (p.kind === 'case') { box(p.x0, p.y0, p.x1, p.y1, 22, lx, ly, 3); continue; }
      box(p.x0, p.y0, p.x1, p.y1, h, lx, ly, p.kind === 'shelf' || p.kind === 'counter' || p.kind === 'register' ? 1 : 2);
    }
    const propGeo = finish(pg); scene.add(new THREE_.Mesh(propGeo, new THREE_.MeshBasicMaterial({ map: floorTex, vertexColors: true, side: THREE_.DoubleSide }))); lvl.geos.push(propGeo);
    lvl.recolor = [wallGeo, ceilGeo, propGeo];
    // árboles y plantas
    const lam = (c) => new THREE_.MeshLambertMaterial({ color: c });
    for (const p of L.props) {
      if (p.kind === 'tree') { const g = new THREE_.Group(); const tr = new THREE_.Mesh(new THREE_.CylinderGeometry(4, 5, 54, 8), lam(0x4a3322)); tr.position.y = 27; g.add(tr); for (let k = 0; k < 3; k++) { const s = new THREE_.Mesh(new THREE_.IcosahedronGeometry(26 - k * 5, 1), lam(k ? 0x2f6a32 : 0x285c2b)); s.position.set((k - 1) * 9, 66 + k * 10, (k % 2) * 8 - 4); g.add(s); } g.position.set(p.cx, 0, p.cy); scene.add(g); }
      else if (p.kind === 'plant') { const g = new THREE_.Group(); const pot = new THREE_.Mesh(new THREE_.CylinderGeometry(6, 5, 12, 10), lam(0x8a5a3a)); pot.position.y = 6; g.add(pot); const s = new THREE_.Mesh(new THREE_.IcosahedronGeometry(10, 1), lam(0x3c8a42)); s.position.y = 22; g.add(s); g.position.set(p.cx, 0, p.cy); scene.add(g); }
    }
    // luces de techo y farolas
    lvl.lamps = [];
    const gt = glowTex(); lvl.glowTex = gt;
    for (const l of L.lights) {
      if (l.room >= 0) {
        const m = new THREE_.Mesh(new THREE_.BoxGeometry(26, 2, 10), new THREE_.MeshBasicMaterial({ color: 0xffffff })); m.position.set(l.x, WALLH - 1, l.y); scene.add(m);
        const sp = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: gt, color: new THREE_.Color(l.col), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE_.AdditiveBlending })); sp.scale.set(60, 30, 1); sp.position.set(l.x, WALLH - 6, l.y); scene.add(sp);
        lvl.lamps.push({ l, m, sp });
      } else if (l.lamp) {
        const g = new THREE_.Group(); const post = new THREE_.Mesh(new THREE_.CylinderGeometry(1.6, 2.2, 104, 6), lam(0x2a2e35)); post.position.y = 52; g.add(post);
        const head = new THREE_.Mesh(new THREE_.BoxGeometry(14, 4, 8), new THREE_.MeshBasicMaterial({ color: 0xfff0c8 })); head.position.y = 104; g.add(head);
        const sp = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: gt, color: new THREE_.Color(l.col), transparent: true, opacity: night ? 0.8 : 0.15, depthWrite: false, blending: THREE_.AdditiveBlending })); sp.scale.set(70, 70, 1); sp.position.y = 100; g.add(sp);
        g.position.set(l.x, 0, l.y); scene.add(g);
      }
    }
    // furgoneta
    {
      const v = L.van, w = v.x1 - v.x0, d = v.y1 - v.y0, g = new THREE_.Group();
      const side = new THREE_.MeshLambertMaterial({ map: vanTex(L.tg) }), dark = lam(0xe9e6dc), glass = new THREE_.MeshLambertMaterial({ color: 0x1a2a3c });
      const body = new THREE_.Mesh(new THREE_.BoxGeometry(w - 4, 52, d - 6), [dark, dark, dark, lam(0x2a2e33), side, side]); body.position.y = 34; g.add(body);
      const ws = new THREE_.Mesh(new THREE_.BoxGeometry(4, 20, d - 12), glass); ws.position.set(w / 2 - 2, 48, 0); g.add(ws);
      for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { const wh = new THREE_.Mesh(new THREE_.CylinderGeometry(9, 9, 6, 12), lam(0x15171b)); wh.rotation.x = Math.PI / 2; wh.position.set(a * (w / 2 - 22), 9, b * (d / 2 - 4)); g.add(wh); }
      for (const s of [-1, 1]) { const door = new THREE_.Mesh(new THREE_.BoxGeometry(2, 46, d / 2 - 4), dark); door.position.set(-w / 2 - 8, 34, s * (d / 4 + 8)); door.rotation.y = s * 1.1; g.add(door); }
      g.position.set(v.x0 + w / 2, 0, v.y0 + d / 2); scene.add(g);
      const vz = L.vanZone, zm = new THREE_.Mesh(new THREE_.PlaneGeometry(vz.x1 - vz.x0, vz.y1 - vz.y0), new THREE_.MeshBasicMaterial({ color: 0x6fdc8c, transparent: true, opacity: 0.12, depthWrite: false }));
      zm.rotation.x = -Math.PI / 2; zm.position.set((vz.x0 + vz.x1) / 2, 0.8, (vz.y0 + vz.y1) / 2); scene.add(zm); lvl.vanZone = zm;
    }
    // puertas
    lvl.doors = L.doors.map(d => makeDoor(d));
    // objetos interactivos con estado
    for (const it of L.inter) { const o = makeInter(it); if (o) lvl.dyn.push(o); }
    // cámaras de seguridad
    lvl.cams = W.cams.map(c => { const g = new THREE_.Group(); const body = new THREE_.Mesh(new THREE_.BoxGeometry(14, 8, 8), lam(0xd8dde6)); body.position.x = 5; g.add(body); const lens = new THREE_.Mesh(new THREE_.CylinderGeometry(3, 3, 3, 10), lam(0x111111)); lens.rotation.z = Math.PI / 2; lens.position.x = 13; g.add(lens); const led = new THREE_.Mesh(new THREE_.SphereGeometry(1.4, 6, 6), new THREE_.MeshBasicMaterial({ color: 0xff3b4e })); led.position.set(2, 4.5, 0); g.add(led); const arm = new THREE_.Mesh(new THREE_.BoxGeometry(3, 10, 3), lam(0x7a828e)); arm.position.y = 6; g.add(arm); g.position.set(c.x, WALLH - 14, c.y); scene.add(g); return { c, g, body, led }; });
    // láseres
    lvl.lasers = W.lasers.map(l => { const m = new THREE_.MeshBasicMaterial({ color: 0xff2a44, transparent: true, opacity: 0.9, blending: THREE_.AdditiveBlending, depthWrite: false }); const g = new THREE_.Group(); for (const h of [20, 44]) { const b = new THREE_.Mesh(new THREE_.BoxGeometry(1, 1.2, 1.2), m); b.position.y = h; g.add(b); } scene.add(g); return { l, g, m }; });
    // conos de visión en el suelo
    lvl.cones = new Map();
    // efectos: partículas, trazadoras, ondas, humo
    {
      const N = 900, geo = new THREE_.BufferGeometry(); geo.setAttribute('position', new THREE_.Float32BufferAttribute(new Float32Array(N * 3), 3)); geo.setAttribute('color', new THREE_.Float32BufferAttribute(new Float32Array(N * 3), 3));
      const pts = new THREE_.Points(geo, new THREE_.PointsMaterial({ size: 4, vertexColors: true, map: gt, transparent: true, depthWrite: false, alphaTest: 0.02 })); pts.frustumCulled = false; scene.add(pts); lvl.parts = pts;
      const tg = new THREE_.BufferGeometry(); tg.setAttribute('position', new THREE_.Float32BufferAttribute(new Float32Array(400 * 3), 3)); const tl = new THREE_.LineSegments(tg, new THREE_.LineBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.85, blending: THREE_.AdditiveBlending, depthWrite: false })); tl.frustumCulled = false; scene.add(tl); lvl.tracers = tl;
      lvl.rings = []; for (let k = 0; k < 24; k++) { const m = new THREE_.Mesh(new THREE_.RingGeometry(0.94, 1, 48), new THREE_.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE_.DoubleSide })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); lvl.rings.push(m); }
      lvl.smokeTex = smokeTex(); lvl.smokes = new Map();
      lvl.coins = []; for (let k = 0; k < 6; k++) { const m = new THREE_.Mesh(new THREE_.CylinderGeometry(2.4, 2.4, 0.8, 10), new THREE_.MeshBasicMaterial({ color: 0xf2c14e })); m.visible = false; scene.add(m); lvl.coins.push(m); }
      lvl.pick = []; lvl.flashes = [];
    }
    // arma en primera persona
    lvl.vm = makeViewModel();
    cam.add(lvl.vm.g); scene.add(cam);
  }
  function dispose() {
    if (!lvl) return;
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const m of [].concat(o.material)) { if (m.map && m.map !== lvl.floorTex) m.map.dispose(); m.dispose(); } } });
    if (lvl.floorTex) lvl.floorTex.dispose(); if (lvl.lm) lvl.lm.dispose();
    if (cam && lvl.vm) cam.remove(lvl.vm.g);
    lvl = null;
  }
  function fillLightmap() {
    const L = W.L, d = lvl.lmData;
    for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
      lightRGB(L.light[L.idx(x, y)], tmpC); const o = ((L.H - 1 - y) * L.W + x) * 4;
      d[o] = Math.min(255, tmpC[0] * 245); d[o + 1] = Math.min(255, tmpC[1] * 245); d[o + 2] = Math.min(255, tmpC[2] * 245); d[o + 3] = 255;
    }
    lvl.lm.needsUpdate = true;
  }

  // ---------- puertas ----------
  const DOOR_COL = { normal: 0x7a5232, locked: 0x5b6270, keycard: 0x4a5563, vault: 0x6d7a8c, glass: 0xa0d7ff };
  function makeDoor(d) {
    if (d.type === 'arch') return { d, g: null };
    const pivot = new THREE_.Group(); const X = d.tx * T, Y = d.ty * T;
    if (d.axis === 'h') pivot.position.set(X + 3, 0, Y + T / 2); else pivot.position.set(X + T / 2, 0, Y + 3);
    const vault = d.type === 'vault', glass = d.type === 'glass';
    const mat = new THREE_.MeshLambertMaterial({ color: DOOR_COL[d.type] || DOOR_COL.normal, transparent: glass, opacity: glass ? 0.4 : 1 });
    const len = T - 6, h = vault ? WALLH - 4 : DOORH - 1, th = vault ? 12 : 4;
    const leaf = new THREE_.Mesh(new THREE_.BoxGeometry(len, h, th), mat); leaf.position.set(len / 2, h / 2, 0); pivot.add(leaf);
    const extra = {};
    if (vault) {
      for (const s of [-1, 1]) { const wheel = new THREE_.Group(); const ring = new THREE_.Mesh(new THREE_.TorusGeometry(9, 1.4, 6, 18), new THREE_.MeshLambertMaterial({ color: 0xcfd8e6 })); wheel.add(ring); for (let k = 0; k < 3; k++) { const sp = new THREE_.Mesh(new THREE_.BoxGeometry(18, 1.6, 1.6), ring.material); sp.rotation.z = k * Math.PI / 3; wheel.add(sp); } wheel.position.set(len / 2, 40, s * (th / 2 + 1.5)); pivot.add(wheel); (extra.wheels = extra.wheels || []).push(wheel); }
    } else {
      const handle = new THREE_.Mesh(new THREE_.BoxGeometry(6, 1.6, th + 4), new THREE_.MeshLambertMaterial({ color: 0xd8c27a })); handle.position.set(len - 5, 32, 0); pivot.add(handle);
      if (d.type === 'keycard' || d.type === 'locked') { const led = new THREE_.Mesh(new THREE_.BoxGeometry(3, 5, th + 3), new THREE_.MeshBasicMaterial({ color: d.type === 'locked' ? 0xe0b23b : 0xff3b4e })); led.position.set(len - 5, 40, 0); pivot.add(led); extra.led = led; }
    }
    scene.add(pivot);
    return { d, g: pivot, mat, base: C(DOOR_COL[d.type] || DOOR_COL.normal), ...extra };
  }
  function updDoor(o) {
    const d = o.d; if (!o.g) return;
    const base = d.axis === 'h' ? 0 : Math.PI / 2, th = base + (d.anim || 0) * (Math.PI / 2) * (d.swing || 1);
    o.g.rotation.y = -th;
    const v = lightAt(d.x, d.y); lightRGB(v, tmpC); o.mat.color.copy(o.base).multiply(new THREE_.Color(tmpC[0], tmpC[1], tmpC[2]));
    if (o.led) o.led.material.color.set(d.type === 'keycard' ? (d.open ? 0x3bd17a : (W.player.keycard ? 0xf2c14e : 0xff3b4e)) : d.type === 'locked' ? 0xe0b23b : 0x3bd17a);
    if (o.wheels) for (const w of o.wheels) w.rotation.z = d.spin || 0;
  }

  // ---------- objetos con estado ----------
  function wallOff(wd) { return { n: [0, -1], s: [0, 1], w: [-1, 0], e: [1, 0] }[wd] || [0, -1]; }
  function makeInter(it) {
    const lam = (c, o = {}) => new THREE_.MeshLambertMaterial({ color: c, ...o });
    if (it.kind === 'painting' || it.kind === 'depbox' || it.kind === 'fuse') {
      const [ox, oy] = wallOff(it.wd), g = new THREE_.Group(); let m;
      if (it.kind === 'painting') { m = new THREE_.Mesh(new THREE_.PlaneGeometry(30, 22), new THREE_.MeshLambertMaterial({ map: paintingTex(it.hue, it.seed) })); m.position.y = 46; }
      else if (it.kind === 'depbox') { m = new THREE_.Mesh(new THREE_.BoxGeometry(30, 30, 3), lam(0xa8b2c0)); m.position.y = 40; for (let k = 0; k < 9; k++) { const b = new THREE_.Mesh(new THREE_.BoxGeometry(8.5, 8.5, 1), lam(0x7d8896)); b.position.set(-10 + (k % 3) * 10, 30 + Math.floor(k / 3) * 10, 2); g.add(b); } }
      else { m = new THREE_.Mesh(new THREE_.BoxGeometry(18, 24, 6), lam(0xc7b23a)); m.position.y = 42; const sym = new THREE_.Mesh(new THREE_.PlaneGeometry(8, 12), new THREE_.MeshBasicMaterial({ color: 0x222222 })); sym.position.set(0, 42, 3.2); g.add(sym); }
      g.add(m); g.position.set(it.x + ox * 15, 0, it.y + oy * 15); g.rotation.y = Math.atan2(-ox, -oy); scene.add(g);
      return { it, g, upd() { if (it.kind === 'painting') g.visible = !it.done; } };
    }
    if (it.kind === 'pile' && it.prop) {
      const p = it.prop, lt = LOOT_TYPES[it.loot] || {}, g = new THREE_.Group();
      const col = it.loot === 'oro' ? 0xf2c14e : it.loot === 'joyas' ? 0x8a5ad0 : it.loot === 'fichas' ? 0xff5fa2 : it.loot === 'arte' ? 0xb08a5a : 0x4fa865;
      if (p.statue) { const ped = new THREE_.Mesh(new THREE_.BoxGeometry(22, 30, 22), lam(0xd8d2c4)); ped.position.y = 15; g.add(ped); const s = new THREE_.Mesh(new THREE_.IcosahedronGeometry(10, 0), lam(0xc0b8a8)); s.position.y = 42; g.add(s); g.position.set(p.cx, 0, p.cy); scene.add(g); return { it, g, upd() { s.visible = it.bags > 0; } }; }
      const w = p.x1 - p.x0 - 6, d = p.y1 - p.y0 - 6;
      const tbl = new THREE_.Mesh(new THREE_.BoxGeometry(w + 4, 22, d + 4), lam(0x3a3f48)); tbl.position.y = 11; g.add(tbl);
      const stack = []; const n0 = Math.max(1, it.bags || 1);
      const cols = Math.max(1, Math.floor(w / 10)), rows = Math.max(1, Math.floor(d / 8));
      for (let k = 0; k < n0 * 3; k++) { const b = new THREE_.Mesh(new THREE_.BoxGeometry(8, 3.2, 5), lam(col)); const i = k % (cols * rows), j = Math.floor(k / (cols * rows)); b.position.set(-w / 2 + 6 + (i % cols) * 10, 23.6 + j * 3.4, -d / 2 + 5 + Math.floor(i / cols) * 8); g.add(b); stack.push(b); }
      g.position.set(p.cx, 0, p.cy); scene.add(g);
      return { it, g, upd() { const n = Math.max(0, it.bags || 0) * 3; stack.forEach((b, k) => b.visible = k < n); } };
    }
    if (it.kind === 'case' && it.prop) {
      const p = it.prop, g = new THREE_.Group(); const w = p.x1 - p.x0 - 8, d = p.y1 - p.y0 - 8;
      const glass = new THREE_.Mesh(new THREE_.BoxGeometry(w, 12, d), new THREE_.MeshBasicMaterial({ color: 0xbfe4ff, transparent: true, opacity: 0.25, depthWrite: false })); glass.position.y = 29; g.add(glass);
      const gems = []; for (let k = 0; k < 4; k++) { const gm = new THREE_.Mesh(new THREE_.OctahedronGeometry(2.4), new THREE_.MeshBasicMaterial({ color: [0xf2c14e, 0xe6e6ff, 0xc77dff, 0x3be1ff][k] })); gm.position.set((k % 2 - 0.5) * w * 0.45, 25, ((k >> 1) - 0.5) * d * 0.45); g.add(gm); gems.push(gm); }
      g.position.set(p.cx, 0, p.cy); scene.add(g);
      return { it, g, upd(t) { glass.visible = !it.done; gems.forEach((gm, k) => { gm.visible = !it.done; gm.rotation.y = t * 1.5 + k; }); } };
    }
    if (it.kind === 'special') {
      const g = new THREE_.Group(); const m = new THREE_.Mesh(new THREE_.OctahedronGeometry(5), new THREE_.MeshBasicMaterial({ color: 0x3be1ff })); g.add(m); const halo = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: 0x3be1ff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE_.AdditiveBlending })); halo.scale.set(30, 30, 1); g.add(halo);
      g.position.set(it.x, 34, it.y); scene.add(g);
      return { it, g, upd(t) { g.visible = !it.done; m.rotation.y = t * 2; g.position.y = 34 + Math.sin(t * 2) * 2; } };
    }
    if (it.kind === 'safe' && it.prop) {
      const p = it.prop, g = new THREE_.Group(); const dial = new THREE_.Mesh(new THREE_.CylinderGeometry(4, 4, 2, 12), lam(0xaab0bb)); dial.rotation.x = Math.PI / 2;
      g.add(dial); scene.add(g);
      // la rueda en la cara más cercana al centro de la sala
      const r = p.room >= 0 ? W.L.rooms[p.room] : null, cx = r ? r.cx : p.cx, cy = r ? r.cy : p.cy + 10;
      const dx = cx - p.cx, dy = cy - p.cy; let fx = 0, fy = 0; if (Math.abs(dx) > Math.abs(dy)) fx = Math.sign(dx); else fy = Math.sign(dy) || 1;
      g.position.set(p.cx + fx * ((p.x1 - p.x0) / 2 - 1), 26, p.cy + fy * ((p.y1 - p.y0) / 2 - 1)); g.rotation.y = Math.atan2(fx, fy);
      return { it, g, upd() { dial.material.color.set(it.locked ? 0xaab0bb : 0x3bd17a); } };
    }
    return null;
  }

  // ---------- personajes ----------
  function makeHuman(pal, big) {
    const lam = (c) => new THREE_.MeshLambertMaterial({ color: c || '#555' });
    const mats = { body: lam(pal.body), pants: lam(pal.pants), skin: lam(pal.skin), hair: lam(pal.hair || '#2b2b2b'), hat: lam(pal.hat || pal.helmet || '#222'), dark: lam('#15161a'), tie: lam(pal.tie || pal.body) };
    const g = new THREE_.Group(), body = new THREE_.Group(); g.add(body);
    const S = big ? 1.12 : 1;
    const limb = (w, h, d, m, px, py, pz) => { const piv = new THREE_.Group(); piv.position.set(px, py, pz); const me = new THREE_.Mesh(new THREE_.BoxGeometry(w, h, d), m); me.position.y = -h / 2; piv.add(me); body.add(piv); return piv; };
    const legL = limb(7, 28, 7, mats.pants, 0, 28, -4.5), legR = limb(7, 28, 7, mats.pants, 0, 28, 4.5);
    const torso = new THREE_.Mesh(new THREE_.BoxGeometry(11, 25, 19), mats.body); torso.position.y = 40; body.add(torso);
    const tie = new THREE_.Mesh(new THREE_.BoxGeometry(1, 14, 3), mats.tie); tie.position.set(5.8, 43, 0); body.add(tie);
    const armL = limb(6, 23, 6, mats.body, 0, 51, -12.5), armR = limb(6, 23, 6, mats.body, 0, 51, 12.5);
    const handL = new THREE_.Mesh(new THREE_.BoxGeometry(5, 5, 5), mats.skin); handL.position.y = -25; armL.add(handL);
    const handR = new THREE_.Mesh(new THREE_.BoxGeometry(5, 5, 5), mats.skin); handR.position.y = -25; armR.add(handR);
    const head = new THREE_.Mesh(new THREE_.SphereGeometry(7, 12, 10), mats.skin); head.position.y = 60; body.add(head);
    for (const s of [-1, 1]) { const e = new THREE_.Mesh(new THREE_.BoxGeometry(1, 1.6, 1.6), mats.dark); e.position.set(6.6, 61, s * 2.6); body.add(e); }
    if (pal.helmet) { const hm = new THREE_.Mesh(new THREE_.SphereGeometry(8.2, 12, 8, 0, TAU, 0, Math.PI / 2), mats.hat); hm.position.y = 60.5; body.add(hm); if (pal.visor) { const v = new THREE_.Mesh(new THREE_.BoxGeometry(2, 4, 11), mats.dark); v.position.set(6.8, 61, 0); body.add(v); } }
    else if (pal.hat) { const hm = new THREE_.Mesh(new THREE_.CylinderGeometry(7.4, 7.6, 5, 12), mats.hat); hm.position.y = 65.5; body.add(hm); if (pal.hatBrim) { const br = new THREE_.Mesh(new THREE_.BoxGeometry(6, 1, 9), mats.hat); br.position.set(7, 63.5, 0); body.add(br); } }
    else { const hr = new THREE_.Mesh(new THREE_.SphereGeometry(7.4, 12, 8, 0, TAU, 0, Math.PI / 2.2), mats.hair); hr.position.set(-0.8, 60.6, 0); body.add(hr); }
    const gun = new THREE_.Mesh(new THREE_.BoxGeometry(16, 4, 3), mats.dark); gun.position.set(15, 41, 3); gun.visible = false; body.add(gun);
    const pager = new THREE_.Mesh(new THREE_.BoxGeometry(2, 3, 4), new THREE_.MeshBasicMaterial({ color: 0xf2c14e })); pager.position.set(6, 30, -8); pager.visible = false; body.add(pager);
    g.scale.setScalar(S);
    return { g, body, legL, legR, armL, armR, gun, pager, mats, base: Object.fromEntries(Object.entries(mats).map(([k, m]) => [k, m.color.clone()])) };
  }
  function flashCone() {
    const h = 250, geo = new THREE_.ConeGeometry(78, h, 18, 1, true);
    const pos = geo.attributes.position, col = [];
    for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const f = (y + h / 2) / h; const c = 0.05 * Math.pow(f, 1.4) * (1 - Math.pow(f, 8) * 0.6); col.push(c, c * 0.96, c * 0.85); }
    geo.setAttribute('color', new THREE_.Float32BufferAttribute(col, 3));
    geo.translate(0, -h / 2, 0); geo.rotateZ(Math.PI / 2 - 0.16);
    const m = new THREE_.Mesh(geo, new THREE_.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE_.AdditiveBlending, depthWrite: false, side: THREE_.DoubleSide, fog: false }));
    m.position.set(8, 44, 7); return m;
  }
  function npcObj(n) {
    let o = lvl.npc.get(n); if (o) return o;
    o = makeHuman(n.pal || PAL.guard, n.type === 'heavy');
    o.flash = flashCone(); o.flash.visible = false; o.body.add(o.flash);
    // silueta a través de las paredes para los marcados
    const gm = new THREE_.MeshBasicMaterial({ color: 0xffaa3c, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false });
    const ghost = new THREE_.Group(); const gb = new THREE_.Mesh(new THREE_.CylinderGeometry(9, 8, 52, 10), gm); gb.position.y = 28; ghost.add(gb); const gh = new THREE_.Mesh(new THREE_.SphereGeometry(7.5, 10, 8), gm); gh.position.y = 61; ghost.add(gh); ghost.renderOrder = 5; gb.renderOrder = gh.renderOrder = 5;
    o.ghost = ghost; o.g.add(ghost);
    scene.add(o.g); lvl.npc.set(n, o); return o;
  }
  function updNPC(n, o, t, P) {
    const far = dist(n.x, n.y, P.x, P.y) > 1500;
    const hide = n.gone || n.carried || n.hidden || far;
    o.g.visible = !hide; if (hide) return;
    o.g.position.set(n.x, 0, n.y); o.g.rotation.y = -n.ang;
    const b = o.body; b.position.set(0, 0, 0); b.rotation.set(0, 0, 0);
    let swing = n.moving ? Math.sin(n.walk * 1.0) * 0.6 : 0;
    o.legL.rotation.z = swing; o.legR.rotation.z = -swing; o.armL.rotation.set(0, 0, -swing * 0.8); o.armR.rotation.set(0, 0, swing * 0.8);
    const armed = !n.down && !n.dead && !n.tied && n.type !== 'civ' && (n.state === 'alert' || n.state === 'combat' || n.type !== 'guard');
    o.gun.visible = armed; if (armed) { o.armR.rotation.z = Math.PI / 2; o.armL.rotation.set(-0.5, 0, Math.PI / 2 - 0.15); }
    if (n.dead || n.down) { b.rotation.z = -Math.PI / 2; b.position.set(-30, 5, 0); o.legL.rotation.z = 0.05; o.legR.rotation.z = -0.05; o.armL.rotation.set(0.5, 0, 0.2); o.armR.rotation.set(-0.5, 0, -0.2); }
    else if (n.tied) { b.position.y = -24; o.legL.rotation.z = o.legR.rotation.z = Math.PI / 2; o.armL.rotation.set(0.3, 0, -0.5); o.armR.rotation.set(-0.3, 0, -0.5); }
    else if (n.state === 'cower') { b.position.y = -14; o.legL.rotation.z = o.legR.rotation.z = 1.2; o.armL.rotation.set(-0.6, 0, 2.7); o.armR.rotation.set(0.6, 0, 2.7); }
    else if (n.type === 'civ' && n.state === 'panic') { o.armL.rotation.set(-0.25, 0, Math.PI); o.armR.rotation.set(0.25, 0, Math.PI); }
    else if (n.type === 'civ' && n.state === 'flee' && !W.alarm && n.callT > 0) { o.armR.rotation.set(0.6, 0, 2.5); }
    // color según la luz del lugar (y destello blanco al recibir un impacto)
    const v = lightAt(n.x, n.y); lightRGB(Math.max(v, hasFlashlight(n) ? 0.35 : 0), tmpC);
    const hit = n.hitT > 0 ? 1 : 0;
    for (const k in o.mats) { const m = o.mats[k]; m.color.copy(o.base[k]); m.color.r = m.color.r * tmpC[0] + hit; m.color.g = m.color.g * tmpC[1] + hit; m.color.b = m.color.b * tmpC[2] + hit; }
    o.pager.visible = !!(n.pager && n.pager.active) && Math.sin(t * 12) > 0;
    o.flash.visible = hasFlashlight(n) && !n.down;
    o.ghost.visible = n.markT > 0 && !n.down && !n.dead && !n.vis;
    if (n.dead && !o.blood) { const bl = new THREE_.Mesh(new THREE_.CircleGeometry(16, 16), new THREE_.MeshBasicMaterial({ color: 0x5a0a10, transparent: true, opacity: 0.85, depthWrite: false })); bl.rotation.x = -Math.PI / 2; bl.position.set(n.x - Math.cos(n.ang) * 20, 0.5, n.y - Math.sin(n.ang) * 20); scene.add(bl); o.blood = bl; }
  }
  // cono de visión proyectado en el suelo
  function coneMesh(key) {
    let m = lvl.cones.get(key); if (m) return m;
    const N = 22, geo = new THREE_.BufferGeometry(); geo.setAttribute('position', new THREE_.Float32BufferAttribute(new Float32Array((N + 2) * 3), 3)); geo.setAttribute('color', new THREE_.Float32BufferAttribute(new Float32Array((N + 2) * 3), 3));
    const idx = []; for (let k = 1; k <= N; k++) idx.push(0, k, k + 1); geo.setIndex(idx);
    m = new THREE_.Mesh(geo, new THREE_.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE_.AdditiveBlending, depthWrite: false, side: THREE_.DoubleSide, fog: false }));
    m.frustumCulled = false; scene.add(m); lvl.cones.set(key, m); return m;
  }
  function updCone(key, x, y, ang, fov, range, rgb, a) {
    const m = coneMesh(key); m.visible = true;
    const pts = coneRays(x, y, ang, fov, range, 21), pos = m.geometry.attributes.position.array, col = m.geometry.attributes.color.array;
    for (let k = 0; k < pts.length / 2; k++) {
      pos[k * 3] = pts[k * 2]; pos[k * 3 + 1] = 0.9; pos[k * 3 + 2] = pts[k * 2 + 1];
      const f = k === 0 ? 1 : Math.max(0, 1 - dist(x, y, pts[k * 2], pts[k * 2 + 1]) / range) * 0.6;
      col[k * 3] = rgb[0] * a * f; col[k * 3 + 1] = rgb[1] * a * f; col[k * 3 + 2] = rgb[2] * a * f;
    }
    m.geometry.attributes.position.needsUpdate = true; m.geometry.attributes.color.needsUpdate = true;
  }

  // ---------- arma en primera persona ----------
  function makeViewModel() {
    const g = new THREE_.Group();
    const mat = (c) => new THREE_.MeshBasicMaterial({ color: c, depthTest: false, depthWrite: false, fog: false, transparent: true });
    const parts = {};
    const add = (k, geo, m, x, y, z) => { const me = new THREE_.Mesh(geo, m); me.position.set(x, y, z); me.renderOrder = 20; g.add(me); (parts[k] = parts[k] || []).push(me); return me; };
    const metal = mat(0x2a2d33), metal2 = mat(0x3c4048), glove = mat(0x1b1d22), sleeve = mat(0x24262e), mask = mat(0xd22f3c), gold = mat(0xf2c14e);
    // armas (se muestra la equipada)
    add('pistola', new THREE_.BoxGeometry(2.2, 2.8, 9), metal2, 0, 0, -3); add('pistola', new THREE_.BoxGeometry(2, 4.2, 2.4), metal, 0, -2.6, 0.2);
    add('subfusil', new THREE_.BoxGeometry(2.6, 3.2, 13), metal, 0, 0, -4); add('subfusil', new THREE_.BoxGeometry(1.8, 5, 2.2), metal2, 0, -3.4, -5); add('subfusil', new THREE_.BoxGeometry(2, 4, 2.4), metal, 0, -2.8, 0.8);
    add('escopeta', new THREE_.BoxGeometry(1.6, 1.6, 22), metal2, 0, 0.6, -9); add('escopeta', new THREE_.BoxGeometry(2.4, 2.4, 7), mat(0x5a3d27), 0, -1.2, -8); add('escopeta', new THREE_.BoxGeometry(2.6, 3.2, 8), metal, 0, -0.4, 0); add('escopeta', new THREE_.BoxGeometry(2.4, 3.6, 6), mat(0x5a3d27), 0, -1.6, 6);
    add('fusil', new THREE_.BoxGeometry(2.6, 3.4, 18), metal, 0, 0, -6); add('fusil', new THREE_.BoxGeometry(1.8, 5.2, 2.4), metal2, 0, -3.8, -5); add('fusil', new THREE_.CylinderGeometry(1, 1, 7, 8), metal2, 0, 2.8, -6).rotation.x = Math.PI / 2; add('fusil', new THREE_.BoxGeometry(2.2, 3.6, 6), metal, 0, -0.8, 5);
    add('sil', new THREE_.CylinderGeometry(1.1, 1.1, 7, 10), metal, 0, 0.4, -12).rotation.x = Math.PI / 2;
    // brazos
    add('arm', new THREE_.BoxGeometry(3.2, 3.2, 12), sleeve, 1.5, -3.6, 6.5).rotation.x = 0.35; add('arm', new THREE_.BoxGeometry(3, 3, 3.6), glove, 0, -2.6, 0.6);
    add('arm', new THREE_.BoxGeometry(3.2, 3.2, 12), sleeve, -5.5, -5, 3).rotation.set(0.3, -0.6, 0); add('arm', new THREE_.BoxGeometry(3, 3, 3.6), glove, -2.2, -1.8, -4.2);
    // bolsa y cuerpo cargados
    const bag = new THREE_.Group(); const bb = new THREE_.Mesh(new THREE_.BoxGeometry(10, 8, 7), mat(0x2b2a2f)); bb.renderOrder = 20; bag.add(bb); const strap = new THREE_.Mesh(new THREE_.BoxGeometry(10.2, 1.4, 7.2), gold); strap.renderOrder = 20; bag.add(strap); bag.position.set(-9, -9, -14); g.add(bag); parts.bag = bag; parts.strap = strap;
    const carry = new THREE_.Group(); const cb = new THREE_.Mesh(new THREE_.BoxGeometry(9, 8, 26), mat(0x2c4f86)); cb.renderOrder = 20; carry.add(cb); const cl = new THREE_.Mesh(new THREE_.BoxGeometry(6, 6, 14), mat(0x1a2333)); cl.position.set(0, -2, 18); cl.renderOrder = 20; carry.add(cl); carry.position.set(9, -6, -12); carry.rotation.set(0.2, 0.5, 0.15); g.add(carry); parts.carry = carry; parts.carryMat = cb.material;
    const flash = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: glowTex(), color: 0xffd890, transparent: true, depthTest: false, depthWrite: false, blending: THREE_.AdditiveBlending, fog: false })); flash.scale.set(9, 9, 1); flash.renderOrder = 21; g.add(flash); parts.flash = flash;
    g.scale.setScalar(0.24);
    return { g, parts, recoil: 0 };
  }
  function updViewModel(P, dt) {
    const vm = lvl.vm, pr = vm.parts, wid = P.wid || 'pistola', armed = P.masked && !P.carry;
    for (const k of ['pistola', 'subfusil', 'escopeta', 'fusil']) for (const m of pr[k] || []) m.visible = armed && k === wid;
    for (const m of pr.sil) m.visible = armed && !!P.silenced; for (const m of pr.arm) m.visible = armed;
    const len = { pistola: -12, subfusil: -14, escopeta: -21, fusil: -18 }[wid] || -12;
    pr.sil[0].position.z = len - 2.5;
    pr.bag.visible = !!P.bag; if (P.bag) pr.strap.material.color.set((LOOT_TYPES[P.bag.type] || {}).color || '#f2c14e');
    pr.carry.visible = !!P.carry; if (P.carry && P.carry.pal) pr.carryMat.color.set(P.carry.pal.body);
    if (P.flashT > 0 && P.fireT > P.weapon.rate * 0.7) vm.recoil = 1;
    vm.recoil = Math.max(0, vm.recoil - dt * 9);
    const bob = P.moving ? Math.sin(P.walk * 0.9) : 0, bobA = P.sprint ? 1.6 : 0.7;
    const rl = P.reloadT > 0 ? Math.sin(clamp(1 - P.reloadT / P.weapon.reload, 0, 1) * Math.PI) : 0;
    vm.g.position.set(4.1 + bob * 0.18 * bobA, -3.7 - Math.abs(bob) * 0.22 * bobA - rl * 1.5 + (P.sprint ? -0.6 : 0), -8 + vm.recoil * 0.6);
    vm.g.rotation.set(vm.recoil * 0.12 - rl * 0.7 + (P.sprint ? -0.25 : 0), (P.sprint ? 0.35 : 0), rl * 0.3);
    pr.flash.visible = armed && P.flashT > 0 && !P.silenced; pr.flash.position.set(0, 0.5, len - 3);
  }

  // ---------- proyección para el HUD ----------
  const pv = { x: 0, y: 0, z: 0 };
  function toScreen(x, h, y) {
    if (!cam) return { x: -9999, y: -9999, front: false };
    const v = new THREE_.Vector3(x, h, y).project(cam);
    let front = v.z < 1;
    // detrás de la cámara: se refleja hacia el borde para que las flechas apunten bien
    let sx = v.x, sy = v.y;
    const cp = new THREE_.Vector3(x, h, y).applyMatrix4(cam.matrixWorldInverse);
    if (cp.z > 0) { front = false; sx = -sx * 1e3; sy = -sy * 1e3; if (Math.abs(sx) < 1e-3) sx = cp.x >= 0 ? 1e3 : -1e3; }
    return { x: (sx + 1) / 2 * innerWidth, y: (1 - sy) / 2 * innerHeight, front, d: -cp.z };
  }
  // NPC más cercano a un punto de la pantalla (para marcar o el francotirador)
  function pickScreen(sx, sy, filter, maxPx = 70) {
    const P = W.player; let best = null, bd = maxPx;
    for (const n of W.npcs) {
      if (n.down || n.dead || n.gone || n.carried || n.hidden) continue; if (filter && !filter(n)) continue;
      const d = dist(P.x, P.y, n.x, n.y); if (d > 1400) continue;
      const s = toScreen(n.x, 40, n.y); if (!s.front) continue;
      const lim = Math.max(maxPx * 0.4, Math.min(maxPx, 2400 / Math.max(1, d)));
      const e = Math.hypot(s.x - sx, s.y - sy); if (e < Math.min(bd, lim) && losClear(P.x, P.y, n.x, n.y)) { bd = e; best = n; }
    }
    return best;
  }

  // ---------- fotograma ----------
  function render() {
    if (!init()) return false;
    if (!lvl || lvl.L !== W.L) build();
    cvs.style.display = 'block';
    const P = W.player, t = W.t, dt = Math.min(0.05, W._fpDt || 0.016);
    if (lvl.power !== W.power) { lvl.power = W.power; fillLightmap(); for (const g of lvl.recolor) recolor(g); }
    // cámara
    st.eye = lerp(st.eye, P.crouch ? EYE_C : EYE, Math.min(1, dt * 10));
    const bob = P.moving ? Math.sin(P.walk * 0.9 * 2) * (P.sprint ? 1.6 : 0.8) : 0;
    const shOn = W.shake && !(W.profile.settings && W.profile.settings.shake === false), sh = shOn ? W.shake * 0.25 : 0;
    const ex = P.x + rnd.range(-sh, sh), ey = st.eye + bob + rnd.range(-sh, sh) * 0.5, ez = P.y + rnd.range(-sh, sh);
    cam.position.set(ex, ey, ez);
    const zoom = W.sniperMode ? 3.2 : 1; st.fovZoom = lerp(st.fovZoom, zoom, Math.min(1, dt * 10));
    const aspect = innerWidth / innerHeight; const hf = (Input.touchMode ? 98 : 96) * Math.PI / 180;
    cam.fov = clamp(2 * Math.atan(Math.tan(hf / 2) / aspect) * 180 / Math.PI, 58, 100) / st.fovZoom; cam.aspect = aspect; cam.updateProjectionMatrix();
    const pitch = st.pitch, ca = Math.cos(P.ang), sa = Math.sin(P.ang), cp = Math.cos(pitch);
    cam.lookAt(ex + ca * cp, ey + Math.sin(pitch), ez + sa * cp);
    cam.updateMatrixWorld();
    // dinámicos
    for (const o of lvl.doors) updDoor(o);
    for (const o of lvl.dyn) o.upd(t);
    const seenNPC = new Set();
    for (const n of W.npcs) { seenNPC.add(n); updNPC(n, npcObj(n), t, P); }
    for (const [n, o] of lvl.npc) if (!seenNPC.has(n)) { scene.remove(o.g); lvl.npc.delete(n); }
    // conos de visión (como en la vista cenital: guardias y cámaras vistos o marcados)
    for (const m of lvl.cones.values()) m.visible = false;
    if (!W.alarm && !(W.profile.settings && W.profile.settings.cones === false)) {
      for (const n of W.npcs) {
        if (n.type === 'civ' || n.down || n.dead || n.tied || n.gone || !(n.vis || n.markT > 0) || dist(n.x, n.y, P.x, P.y) > 900) continue;
        const red = n.state === 'alert' || n.state === 'combat';
        updCone(n, n.x, n.y, n.ang, n.state === 'combat' ? 0.0001 : 2.0, npcRange(n) * (W.L.night ? 0.75 : 1), red ? [1, 0.23, 0.3] : n.susp > 0.05 ? [1, 0.6, 0.18] : [1, 0.85, 0.5], 0.22 + n.susp * 0.25);
      }
      const off = camsDisabled();
      for (const c of W.cams) if (c.seen && !c.dead && !off && dist(c.x, c.y, P.x, P.y) < 900) updCone(c, c.x, c.y, c.ang, 1.0, (c.range || 300) * (W.L.night ? 0.8 : 1), c.susp > 0.05 ? [1, 0.3, 0.3] : [0.45, 0.78, 1], 0.2 + c.susp * 0.3);
    }
    // cámaras
    const off = camsDisabled();
    for (const o of lvl.cams) { o.g.rotation.y = -o.c.ang; o.g.rotation.z = o.c.dead ? -0.6 : -0.25; o.led.material.color.set(o.c.dead ? 0x222222 : off ? 0x3be1ff : (Math.sin(t * 5) > 0 ? 0xff3b4e : 0x550a12)); o.body.material.color.set(o.c.dead ? 0x3a3a3a : 0xd8dde6); }
    // láseres
    for (const o of lvl.lasers) { const l = o.l, len = l.x1 - l.x0; o.g.position.set((l.x0 + l.x1) / 2, 0, l.y); o.g.children.forEach(b => b.scale.x = len); o.m.opacity = l.active ? 0.75 + 0.25 * Math.sin(t * 40 + l.x0) : 0.06; }
    // luces de techo (apagón)
    for (const lp of lvl.lamps) { const on = lp.l.on && W.power; lp.m.material.color.set(on ? 0xffffff : 0x333333); lp.sp.visible = on; }
    // bolsas lanzadas
    for (const [b, m] of lvl.bags) if (!W.bags.includes(b)) { scene.remove(m); lvl.bags.delete(b); }
    for (const b of W.bags) { let m = lvl.bags.get(b); if (!m) { m = new THREE_.Group(); const bb = new THREE_.Mesh(new THREE_.BoxGeometry(16, 12, 12), new THREE_.MeshLambertMaterial({ color: 0x2b2a2f })); m.add(bb); const s = new THREE_.Mesh(new THREE_.BoxGeometry(16.4, 2.4, 12.4), new THREE_.MeshLambertMaterial({ color: (LOOT_TYPES[b.type] || {}).color || '#f2c14e' })); m.add(s); scene.add(m); lvl.bags.set(b, m); } m.position.set(b.x, 6 + (b.z || 0), b.y); m.rotation.y = -(b.rot || 0); }
    // taladros
    for (const [d, m] of lvl.drills) if (!W.drills.includes(d)) { scene.remove(m.g); lvl.drills.delete(d); }
    for (const d of W.drills) { let m = lvl.drills.get(d); if (!m) { const g = new THREE_.Group(); const body = new THREE_.Mesh(new THREE_.BoxGeometry(16, 14, 12), new THREE_.MeshLambertMaterial({ color: d.kind === 'thermite' ? 0x8a3a1a : 0xd8a21a })); body.position.y = 40; g.add(body); const bit = new THREE_.Mesh(new THREE_.CylinderGeometry(1.5, 0.6, 14, 6), new THREE_.MeshLambertMaterial({ color: 0xcfd8e6 })); bit.rotation.z = -Math.PI / 2; bit.position.set(14, 40, 0); g.add(bit); for (let k = 0; k < 3; k++) { const leg = new THREE_.Mesh(new THREE_.BoxGeometry(2, 40, 2), new THREE_.MeshLambertMaterial({ color: 0x333 })); leg.position.set(Math.cos(k * 2.1) * 8, 20, Math.sin(k * 2.1) * 8); leg.rotation.z = Math.cos(k * 2.1) * 0.25; g.add(leg); } scene.add(g); m = { g, bit }; lvl.drills.set(d, m); } m.g.position.set(d.x, 0, d.y); m.g.rotation.y = -d.ang; if (!d.done && !d.jam) m.bit.rotation.x += dt * 40; m.g.visible = !d.done || d.kind !== 'thermite'; }
    // humo
    for (const [s, m] of lvl.smokes) if (!W.smokes.includes(s)) { scene.remove(m); lvl.smokes.delete(s); }
    for (const s of W.smokes) { let m = lvl.smokes.get(s); if (!m) { m = new THREE_.Group(); for (let k = 0; k < 9; k++) { const sp = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.smokeTex, color: 0xc8ccd2, transparent: true, depthWrite: false, opacity: 0.7 })); const a = k / 9 * TAU, r = (k % 3) * s.r * 0.3; sp.position.set(Math.cos(a) * r, 20 + (k % 4) * 14, Math.sin(a) * r); sp.scale.setScalar(s.r * 1.3); m.add(sp); } m.position.set(s.x, 0, s.y); scene.add(m); lvl.smokes.set(s, m); } const a = clamp(s.t / 2, 0, 1) * 0.75; m.children.forEach((sp, k) => { sp.material.opacity = a; sp.material.rotation = t * 0.2 + k; }); }
    // monedas en vuelo
    lvl.coins.forEach((m, k) => { const c = W.coins[k]; m.visible = !!c; if (c) { const f = c.t / c.dur; m.position.set(lerp(c.ox, c.tx, f), lerp(40, 2, f) + Math.sin(f * Math.PI) * 40, lerp(c.oy, c.ty, f)); m.rotation.x = t * 20; } });
    // ondas de ruido
    lvl.rings.forEach((m, k) => { const n = W.noiseFx && !W.alarm ? W.noiseFx[k] : null; m.visible = !!n; if (n) { const f = clamp(n.t / 0.7, 0, 1), e = 1 - Math.pow(1 - f, 3); m.scale.setScalar(Math.max(1, n.r * e)); m.position.set(n.x, 1.2, n.y); m.material.color.set(n.kind === 'gun' ? 0xff4650 : n.kind === 'coin' ? 0xf2c14e : n.kind === 'step' ? 0xdce6f5 : 0xff9a2e); m.material.opacity = (n.kind === 'step' ? 0.25 : 0.5) * (1 - f); } });
    // partículas
    {
      const g = lvl.parts.geometry, pos = g.attributes.position.array, col = g.attributes.color.array, N = pos.length / 3; let k = 0; const c = new THREE_.Color();
      for (const q of W.particles) { if (k >= N) break; const a = clamp(q.life / q.max, 0, 1); const h = q.type === 'smoke' ? 30 + (1 - a) * 40 : q.type === 'spark' ? 38 : q.type === 'shell' ? 3 + a * 20 : q.type === 'bill' ? 10 + a * 30 : q.type === 'blood' ? 30 * a : 20 + a * 12; pos[k * 3] = q.x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = q.y; c.set(q.col || '#fff'); const f = q.type === 'smoke' ? a * 0.5 : a; col[k * 3] = c.r * f; col[k * 3 + 1] = c.g * f; col[k * 3 + 2] = c.b * f; k++; }
      for (let i = k; i < Math.min(N, lvl.lastParts || N); i++) { pos[i * 3 + 1] = -999; }
      lvl.lastParts = k; g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.setDrawRange(0, Math.max(k, 1));
    }
    // trazadoras
    {
      const g = lvl.tracers.geometry, pos = g.attributes.position.array; let k = 0;
      for (const tr of W.tracers) { if (k >= 200) break; const own = dist(tr.x0, tr.y0, P.x, P.y) < 40; pos[k * 6] = own ? P.x + Math.cos(P.ang) * 18 + Math.cos(P.ang + 1.57) * 5 : tr.x0; pos[k * 6 + 1] = own ? st.eye - 7 : 40; pos[k * 6 + 2] = own ? P.y + Math.sin(P.ang) * 18 + Math.sin(P.ang + 1.57) * 5 : tr.y0; pos[k * 6 + 3] = tr.x1; pos[k * 6 + 4] = 38; pos[k * 6 + 5] = tr.y1; k++; }
      g.setDrawRange(0, k * 2); g.attributes.position.needsUpdate = true;
    }
    lvl.vanZone.material.opacity = 0.1 + 0.06 * Math.sin(t * 3);
    updViewModel(P, dt);
    R.render(scene, cam);
    return true;
  }
  function hide() { if (cvs) cvs.style.display = 'none'; }

  // ---------- ratón: bloqueo del puntero ----------
  function lock() {
    if (Input.touchMode || st.lockFailed || !cvs) return;
    const el = document.getElementById('game');
    try { const r = el.requestPointerLock && el.requestPointerLock(); if (r && r.catch) r.catch(() => { st.lockFailed = true; }); } catch (e) { st.lockFailed = true; }
  }
  function release() { if (document.pointerLockElement) { st.releasing = true; document.exitPointerLock(); } }
  function onLockChange() {
    st.locked = !!document.pointerLockElement;
    if (st.locked) { st.wasLocked = true; return; }
    const intended = st.releasing; st.releasing = false;
    if (!intended && Game.state === 'play' && W && !W.ended && !Game.paused && !W.minigame && fpOn() && typeof showPause === 'function') showPause();
  }

  return {
    ok() { return init(); }, render, hide, toScreen, pickScreen, lock, release, st,
    get locked() { return st.locked; }, EYE
  };
})();

// ---------- capa de interfaz sobre la vista 3D (indicadores sobre las cabezas, etc.) ----------
function fpWorldUI() {
  const p = W.player, t = W.t;
  const S = (x, y, h) => FP.toScreen(x, h, y);
  // objetivo de derribo
  if (W.tdTarget && !W.tdTarget.down) { const n = W.tdTarget, s = S(n.x, n.y, 40); if (s.front) { ctx.save(); ctx.strokeStyle = '#f2c14e'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]); ctx.lineDashOffset = -t * 24; const r = clamp(1400 / Math.max(30, s.d), 18, 60); ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, TAU); ctx.stroke(); ctx.restore(); drawIcon(ctx, 'fist', s.x, s.y - r - 12, 18, '#f2c14e'); } }
  if (W.aimLock && p.masked) { const a = W.aimLock, s = S(a.x, a.y, a.type ? 42 : WALLH_FP - 14); if (s.front) { ctx.save(); ctx.translate(s.x, s.y); ctx.strokeStyle = '#ff5a6a'; ctx.lineWidth = 2; for (let k = 0; k < 4; k++) { ctx.rotate(Math.PI / 2); ctx.beginPath(); ctx.moveTo(16, 9); ctx.lineTo(16, 16); ctx.lineTo(9, 16); ctx.stroke(); } ctx.restore(); } }
  // indicadores sobre las cabezas
  for (const n of W.npcs) {
    if (n.gone || n.carried || n.hidden || !(n.vis || n.markT > 0)) continue;
    const d = dist(p.x, p.y, n.x, n.y); if (d > 1100) continue;
    const s = S(n.x, n.y, n.down || n.dead ? 14 : n.tied ? 50 : 78); if (!s.front) continue;
    const hx = s.x, hy = s.y;
    if (n.down && n.pager && n.pager.active && !W.alarm) {
      const f = clamp(n.pager.t / 12, 0, 1); ctx.fillStyle = 'rgba(10,12,18,0.85)'; ctx.beginPath(); ctx.arc(hx, hy, 14, 0, TAU); ctx.fill();
      ctx.strokeStyle = f < 0.35 ? '#ff3b4e' : '#f2c14e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 14, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke();
      drawIcon(ctx, 'pager', hx, hy, 14, '#f2c14e'); continue;
    }
    if (n.down || n.dead || n.tied) continue;
    if (n.state === 'alert') {
      const f = clamp(n.radioT / W.diff.radio, 0, 1);
      ctx.fillStyle = 'rgba(10,12,18,0.85)'; ctx.beginPath(); ctx.arc(hx, hy, 13, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ff3b4e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 13, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - f)); ctx.stroke();
      ctx.fillStyle = '#ff3b4e'; ctx.font = 'bold 17px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', hx, hy + 1);
    } else if (n.type === 'civ' && n.state === 'flee' && !W.alarm && n.callT > 0) {
      const f = clamp(n.callT / 4.5, 0, 1); ctx.fillStyle = 'rgba(10,12,18,0.85)'; ctx.beginPath(); ctx.arc(hx, hy, 13, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ff8c5a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 13, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke(); drawIcon(ctx, 'phone', hx, hy, 13, '#ff8c5a');
    } else if (n.state === 'cower' && !W.alarm && n.cowerT < 8) {
      txt(Math.ceil(n.cowerT) + ' s', hx, hy, { s: 13, w: 800, a: 'center', c: '#f2c14e', sh: true });
    } else if (n.susp > 0.03 && !W.alarm && n.state !== 'combat') {
      ctx.fillStyle = 'rgba(10,12,18,0.82)'; ctx.beginPath(); ctx.arc(hx, hy, 12, 0, TAU); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, 12, 0, TAU); ctx.clip(); ctx.fillStyle = n.state === 'escort' ? '#ffd23b' : '#ff9a2e'; ctx.fillRect(hx - 12, hy + 12 - 24 * n.susp, 24, 24 * n.susp); ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', hx, hy + 1);
    }
    if (n.speechT > 0 && n.speech && n.vis && d < 600) speechBubble(hx, hy - 26, n.speech);
  }
  // interacción: rombo sobre el objeto
  if (W.acts && W.acts.length && !W.minigame) { const a = W.acts[0]; if (a.x != null && a.d < 99) { const s = S(a.x, a.y, 30); if (s.front) { ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(Math.PI / 4); ctx.strokeStyle = `rgba(242,193,78,${0.6 + 0.3 * Math.sin(t * 6)})`; ctx.lineWidth = 2; ctx.strokeRect(-7, -7, 14, 14); ctx.restore(); } } }
  for (const d of W.drills) if (!d.done && d.kind === 'drill') { const s = S(d.x, d.y, 62); if (s.front) txt(d.jam ? 'ATASCADO' : fmtTime((1 - d.prog) * d.dur), s.x, s.y, { s: 13, w: 800, a: 'center', c: d.jam ? '#ff3b4e' : '#fff', sh: true }); }
  for (const tx of W.texts) { const s = S(tx.x, tx.y, 50 + (1 - tx.t / tx.max) * 20); if (!s.front) continue; ctx.globalAlpha = clamp(tx.t / tx.max * 1.5, 0, 1); txt(tx.text, s.x, s.y, { s: 15, w: 800, a: 'center', c: tx.col, sh: true }); }
  ctx.globalAlpha = 1;
  // de dónde viene la sospecha: arcos alrededor de la mira
  if (!W.alarm) {
    const cx = innerWidth / 2, cy = innerHeight / 2, R = Math.min(innerWidth, innerHeight) * 0.16;
    const src = [];
    for (const n of W.npcs) if (!n.down && !n.dead && !n.tied && !n.gone && n.susp > 0.02) src.push({ x: n.x, y: n.y, s: n.state === 'alert' ? 1 : n.susp });
    for (const c of W.cams) if (c.susp > 0.02) src.push({ x: c.x, y: c.y, s: c.susp, cam: true });
    for (const a of src) {
      const rel = angDiff(p.ang, Math.atan2(a.y - p.y, a.x - p.x)) - Math.PI / 2;
      ctx.strokeStyle = `rgba(255,${Math.round(200 - 170 * a.s)},${a.cam ? 120 : 60},${0.4 + 0.55 * a.s})`; ctx.lineWidth = 4 + 5 * a.s;
      ctx.beginPath(); ctx.arc(cx, cy, R, rel - 0.32, rel + 0.32); ctx.stroke();
    }
  }
  // francotirador: mira telescópica
  if (W.sniperMode) {
    const cx = innerWidth / 2, cy = innerHeight / 2, r = Math.min(innerWidth, innerHeight) * 0.42;
    ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.92)'; ctx.beginPath(); ctx.rect(0, 0, innerWidth, innerHeight); ctx.arc(cx, cy, r, 0, TAU, true); ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(255,60,80,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx - r, cy); ctx.lineTo(cx + r, cy); ctx.moveTo(cx, cy - r); ctx.lineTo(cx, cy + r); ctx.stroke(); ctx.beginPath(); ctx.arc(cx, cy, 10, 0, TAU); ctx.stroke(); ctx.restore();
    txt(Input.touchMode ? 'Toca para disparar · desliza para apuntar' : 'Clic para disparar · clic derecho o Esc para salir', cx, cy + r + 22 > innerHeight - 10 ? innerHeight - 24 : cy + r + 22, { s: 14, w: 700, a: 'center', c: '#ffb3bb', sh: true });
  }
  // aviso para recuperar el control del ratón
  if (!Input.touchMode && !FP.locked && !FP.st.lockFailed && !W.minigame && !W.ended && !Game.paused) {
    const cx = innerWidth / 2, cy = innerHeight * 0.62; ctx.font = `700 15px ${FONT}`; const msgT = 'Haz clic para controlar la vista con el ratón', w = ctx.measureText(msgT).width + 40;
    ctx.fillStyle = 'rgba(8,11,16,0.8)'; rr(ctx, cx - w / 2, cy - 18, w, 36, 10); ctx.fill(); txt(msgT, cx, cy, { s: 15, w: 700, a: 'center', c: '#f2c14e' });
  }
}
const WALLH_FP = 88;
