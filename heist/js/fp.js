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
  let FPvm = null;
  const st = { gfx: -1, pitch: 0, locked: false, lockFailed: false, releasing: false, wasLocked: false, eye: EYE, fovZoom: 1 };
  let THREE_ = null;

  function init() {
    if (R) return true; if (failed || !window.THREE) return false;
    THREE_ = window.THREE;
    cvs = document.getElementById('game3d');
    try { R = new THREE_.WebGLRenderer({ canvas: cvs, antialias: !Input.touchMode, powerPreference: 'high-performance' }); }
    catch (e) { failed = true; console.warn('WebGL no disponible', e); return false; }
    R.outputColorSpace = THREE_.SRGBColorSpace;
    cam = new THREE_.PerspectiveCamera(75, 1, 2, 4200);
    sizeIt();
    addEventListener('resize', sizeIt);
    document.addEventListener('pointerlockchange', onLockChange);
    document.addEventListener('pointerlockerror', () => { if (!st.wasLocked) st.lockFailed = true; });
    return true;
  }
  // calidad: 0 baja (sin posprocesado), 1 media, 2 alta (antialias, resplandor a más resolución)
  function gfxLevel() { const g = (typeof Profile !== 'undefined' && Profile.settings && Profile.settings.gfx) || 'auto'; return g === 'baja' ? 0 : g === 'alta' ? 2 : Input.touchMode ? 1 : 2; }
  function sizeIt() {
    if (!R) return;
    const q = gfxLevel();
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, q === 0 ? 1 : Input.touchMode ? 1.5 : 2) * (q === 0 && Input.touchMode ? 0.85 : 1));
    R.setSize(innerWidth, innerHeight, false);
    if (post) { post.dispose(); post = null; }
  }

  // ---------- posprocesado: resplandor, gradación de color, viñeta, aberración al recibir daño ----------
  let post = null;
  const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
  function makePost() {
    const q = gfxLevel(); if (q === 0) return null;
    const w = R.domElement.width, h = R.domElement.height;
    const rtOpt = { type: THREE_.HalfFloatType, depthBuffer: false };
    const main = new THREE_.WebGLRenderTarget(w, h, { type: THREE_.HalfFloatType, samples: q >= 2 && R.capabilities.isWebGL2 ? 4 : 0 });
    const d1 = q >= 2 ? 3 : 4, b1w = Math.max(8, Math.round(w / d1)), b1h = Math.max(8, Math.round(h / d1));
    const A = new THREE_.WebGLRenderTarget(b1w, b1h, rtOpt), B = new THREE_.WebGLRenderTarget(b1w, b1h, rtOpt);
    const C2 = new THREE_.WebGLRenderTarget(Math.max(4, b1w >> 2), Math.max(4, b1h >> 2), rtOpt), D2 = new THREE_.WebGLRenderTarget(Math.max(4, b1w >> 2), Math.max(4, b1h >> 2), rtOpt);
    const quadScene = new THREE_.Scene(), oc = new THREE_.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const mesh = new THREE_.Mesh(new THREE_.PlaneGeometry(2, 2), null); mesh.frustumCulled = false; quadScene.add(mesh);
    const sm = (fs, u) => new THREE_.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false });
    const bright = sm(`uniform sampler2D t; uniform float th; varying vec2 vUv;
      void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(th, th + 0.5, l), 1.0); }`, { t: { value: null }, th: { value: 0.82 } });
    const blur = sm(`uniform sampler2D t; uniform vec2 dir; varying vec2 vUv;
      void main(){ vec3 s = texture2D(t, vUv).rgb * 0.227027;
        s += (texture2D(t, vUv + dir * 1.3846).rgb + texture2D(t, vUv - dir * 1.3846).rgb) * 0.3162162;
        s += (texture2D(t, vUv + dir * 3.2308).rgb + texture2D(t, vUv - dir * 3.2308).rgb) * 0.0702703;
        gl_FragColor = vec4(s, 1.0); }`, { t: { value: null }, dir: { value: new THREE_.Vector2() } });
    const comp = sm(`uniform sampler2D t; uniform sampler2D b1; uniform sampler2D b2; uniform float time; uniform float vig; uniform float ca; uniform float grain; uniform float expo; uniform float alarm; uniform float sat; uniform vec3 grade; uniform vec2 res; uniform float bloom;
      varying vec2 vUv;
      void main(){
        vec2 d = vUv - 0.5; float r2 = dot(d, d);
        vec3 c;
        if (ca > 0.0005) { vec2 o = d * ca * (0.3 + r2 * 2.0); c = vec3(texture2D(t, vUv + o).r, texture2D(t, vUv).g, texture2D(t, vUv - o).b); }
        else c = texture2D(t, vUv).rgb;
        c += (texture2D(b1, vUv).rgb * 0.55 + texture2D(b2, vUv).rgb * 0.85) * bloom;
        c *= grade * expo;
        vec3 hi = max(c - 0.78, 0.0); c = min(c, 0.78) + hi / (1.0 + hi * 4.5);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = mix(vec3(l), c, sat);
        c = mix(c, c * vec3(1.3, 0.62, 0.6), alarm);
        c *= 1.0 - vig * smoothstep(0.08, 0.62, r2 * 2.2);
        c += (fract(sin(dot(vUv * res + fract(time) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <colorspace_fragment>
      }`, { t: { value: main.texture }, b1: { value: A.texture }, b2: { value: C2.texture }, time: { value: 0 }, vig: { value: 0.32 }, ca: { value: 0 }, grain: { value: 0.012 }, expo: { value: 1 }, alarm: { value: 0 }, sat: { value: 1.08 }, grade: { value: new THREE_.Vector3(1, 1, 1) }, res: { value: new THREE_.Vector2(w, h) }, bloom: { value: 1 } });
    const pass = (mat, target) => { mesh.material = mat; R.setRenderTarget(target); R.render(quadScene, oc); };
    return {
      main, comp,
      run() {
        bright.uniforms.t.value = main.texture; pass(bright, A);
        blur.uniforms.t.value = A.texture; blur.uniforms.dir.value.set(1 / b1w, 0); pass(blur, B);
        blur.uniforms.t.value = B.texture; blur.uniforms.dir.value.set(0, 1 / b1h); pass(blur, A);
        blur.uniforms.t.value = A.texture; blur.uniforms.dir.value.set(4 / C2.width, 0); pass(blur, D2);
        blur.uniforms.t.value = D2.texture; blur.uniforms.dir.value.set(0, 4 / C2.height); pass(blur, C2);
        blur.uniforms.t.value = C2.texture; blur.uniforms.dir.value.set(2 / C2.width, 0); pass(blur, D2);
        blur.uniforms.t.value = D2.texture; blur.uniforms.dir.value.set(0, 2 / C2.height); pass(blur, C2);
        pass(comp, null);
      },
      dispose() { for (const r of [main, A, B, C2, D2]) r.dispose(); for (const m of [bright, blur, comp]) m.dispose(); mesh.geometry.dispose(); }
    };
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
    // grano fino (no manchas): muchos puntos de un píxel muy tenues
    const noise = (x0, col, a, n = 400) => { x.fillStyle = col; for (let k = 0; k < n * 4; k++) { x.globalAlpha = Math.random() * a * 0.35; x.fillRect(x0 + Math.random() * w, Math.random() * h, 1, 1); } x.globalAlpha = 1; };
    // oclusión ambiental falsa: las esquinas con el techo y el suelo quedan algo más oscuras
    const ao = (x0, bot = 0) => {
      let g = x.createLinearGradient(0, 0, 0, 34); g.addColorStop(0, 'rgba(0,0,0,0.32)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(x0, 0, w, 34);
      g = x.createLinearGradient(0, h - bot - 40, 0, h - bot); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.22)'); x.fillStyle = g; x.fillRect(x0, h - bot - 40, w, 40);
    };
    // 0: yeso claro con zócalo
    x.fillStyle = '#cfc6b6'; x.fillRect(0, 0, w, h); noise(0, '#8a8070', 0.25);
    { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,250,240,0.10)'); g.addColorStop(1, 'rgba(60,50,40,0.10)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    ao(0, 24);
    x.fillStyle = '#e6dfd2'; x.fillRect(0, 0, w, 10); x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, 10, w, 2);
    x.fillStyle = '#5a4a3a'; x.fillRect(0, h - 22, w, 22); x.fillStyle = '#76614b'; x.fillRect(0, h - 24, w, 3); x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(0, h - 21, w, 1);
    // 1: madera noble (paneles) con friso
    x.fillStyle = '#8a6a4e'; x.fillRect(w, 0, w, h);
    x.fillStyle = '#b39a7c'; x.fillRect(w, 0, w, 120); noise(w, '#6a5644', 0.2);
    for (let k = 0; k < 2; k++) { x.strokeStyle = 'rgba(40,25,15,0.55)'; x.lineWidth = 3; x.strokeRect(w + 10 + k * 60, 136, 48, 100); x.strokeStyle = 'rgba(255,230,200,0.18)'; x.lineWidth = 1; x.strokeRect(w + 13 + k * 60, 139, 42, 94); }
    ao(w, 14);
    x.fillStyle = '#5a4030'; x.fillRect(w, 118, w, 8); x.fillStyle = 'rgba(255,230,200,0.2)'; x.fillRect(w, 118, w, 1); x.fillStyle = '#3c2a1e'; x.fillRect(w, h - 14, w, 14);
    // 2: panel técnico gris azulado
    x.fillStyle = '#6f7c8f'; x.fillRect(w * 2, 0, w, h); noise(w * 2, '#3a4250', 0.25);
    x.strokeStyle = 'rgba(20,26,36,0.6)'; x.lineWidth = 2; for (let k = 0; k < 4; k++) x.strokeRect(w * 2 + 2, 2 + k * 64, w - 4, 60);
    x.fillStyle = 'rgba(255,255,255,0.35)'; for (let k = 0; k < 4; k++) for (const [a, b] of [[8, 8], [w - 8, 8], [8, 56], [w - 8, 56]]) { x.beginPath(); x.arc(w * 2 + a, k * 64 + b, 2, 0, TAU); x.fill(); }
    ao(w * 2, 12); x.fillStyle = '#2b323d'; x.fillRect(w * 2, h - 12, w, 12);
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
  function detailTex() { const N = 128, d = new Uint8Array(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const v = 128 + (Math.random() - 0.5) * 50 + Math.sin(x * 0.4 + Math.sin(y * 0.13) * 3) * 10; const o = (y * N + x) * 4; d[o] = d[o + 1] = d[o + 2] = clamp(Math.round(v), 0, 255); d[o + 3] = 255; } const t = new THREE_.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE_.RepeatWrapping; t.magFilter = THREE_.LinearFilter; t.minFilter = THREE_.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }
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

  let HGP_ = null; function HGP() { if (!HGP_) { HGP_ = new THREE_.PlaneGeometry(1, 1); HGP_.rotateX(-Math.PI / 2); } return HGP_; }
  const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  // haz de luz: cono abierto que se desvanece hacia abajo
  function lightBeam(h, r0, r1, col, a) {
    const geo = new THREE_.CylinderGeometry(r0, r1, h, 20, 4, true); geo.translate(0, -h / 2, 0);
    const pos = geo.attributes.position, cl = [], c = new THREE_.Color(col);
    for (let i = 0; i < pos.count; i++) { const f = 1 + pos.getY(i) / h; const k = a * Math.pow(f, 1.3); cl.push(c.r * k, c.g * k, c.b * k); }
    geo.setAttribute('color', new THREE_.Float32BufferAttribute(cl, 3));
    return new THREE_.Mesh(geo, new THREE_.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE_.AdditiveBlending, depthWrite: false, side: THREE_.DoubleSide, fog: false }));
  }
  // oclusión ambiental del suelo: rincones, bases de paredes y de muebles
  function floorAO(L) {
    const Rz = 4, aw = L.W * Rz, ah = L.H * Rz, d = new Uint8Array(aw * ah * 4), q = T / Rz;
    const solid = (tx, ty) => { if (!L.inB(tx, ty)) return 0; const t = L.tile[L.idx(tx, ty)]; return t === TL.WALL || t === TL.WIN ? 1 : t === TL.HEDGE ? 0.5 : 0; };
    const grid = new Map(); const key = (x, y) => x + y * 4096;
    for (const p of L.props) { if (PROP_FLAT[p.kind] || p.kind === 'tree') continue; const tx0 = Math.floor(p.x0 / T) - 1, tx1 = Math.floor(p.x1 / T) + 1, ty0 = Math.floor(p.y0 / T) - 1, ty1 = Math.floor(p.y1 / T) + 1; for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) { const k = key(x, y); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p); } }
    const rd = (px, py, x0, y0, x1, y1) => Math.hypot(Math.max(x0 - px, 0, px - x1), Math.max(y0 - py, 0, py - y1));
    for (let ay = 0; ay < ah; ay++) for (let ax = 0; ax < aw; ax++) {
      const px = (ax + 0.5) * q, py = (ay + 0.5) * q, tx = Math.floor(px / T), ty = Math.floor(py / T); let ao = 1;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const sv = solid(tx + dx, ty + dy); if (!sv) continue; const X = (tx + dx) * T, Y = (ty + dy) * T; ao *= 1 - 0.5 * sv * (1 - sstep(0, 22, rd(px, py, X, Y, X + T, Y + T))); }
      const ps = grid.get(key(tx, ty)); if (ps) for (const p of ps) { const dd = rd(px, py, p.x0, p.y0, p.x1, p.y1); ao *= 1 - (p.kind === 'car' ? 0.45 : 0.36) * (1 - sstep(0, p.kind === 'car' ? 16 : 11, dd)); }
      const o = ((ah - 1 - ay) * aw + ax) * 4, v = Math.round(Math.max(0.3, ao) * 255); d[o] = d[o + 1] = d[o + 2] = v; d[o + 3] = 255;
    }
    const tex = new THREE_.DataTexture(d, aw, ah); tex.magFilter = tex.minFilter = THREE_.LinearFilter; tex.needsUpdate = true; return tex;
  }
  // cielo con degradado, estrellas y siluetas de la ciudad
  function buildSky(L, Wp, Hp) {
    const n = L.night;
    const top = C(n ? 0x01030a : 0x3f80c8), hor = C(n ? 0x0f1a2c : 0xc6dbeb), bot = C(n ? 0x070b14 : 0x9fb3c2);
    const sky = new THREE_.Mesh(new THREE_.SphereGeometry(3000, 24, 12), new THREE_.ShaderMaterial({
      side: THREE_.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: { top: { value: top }, hor: { value: hor }, bot: { value: bot } },
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 hor; uniform vec3 bot; varying vec3 vD; void main(){ float h = normalize(vD).y; vec3 c = h > 0.0 ? mix(hor, top, pow(min(h * 1.6, 1.0), 0.7)) : mix(hor, bot, pow(min(-h * 4.0, 1.0), 0.5)); gl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}'
    }));
    sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky); lvl.sky = sky;
    if (n) {
      const N = 700, pos = []; for (let k = 0; k < N; k++) { const a = Math.random() * TAU, e = Math.asin(0.08 + Math.random() * 0.92); pos.push(Math.cos(a) * Math.cos(e) * 2800, Math.sin(e) * 2800, Math.sin(a) * Math.cos(e) * 2800); }
      const g = new THREE_.BufferGeometry(); g.setAttribute('position', new THREE_.Float32BufferAttribute(pos, 3));
      const stars = new THREE_.Points(g, new THREE_.PointsMaterial({ color: 0xaab4d8, size: 1.6, sizeAttenuation: false, fog: false, depthWrite: false }));
      stars.renderOrder = -9; stars.frustumCulled = false; sky.add(stars);
      const moon = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: new THREE_.Color(1.3, 1.35, 1.5), fog: false, depthWrite: false, transparent: true })); moon.scale.set(260, 260, 1); moon.position.set(1600, 1500, -1700); moon.renderOrder = -9; sky.add(moon);
    }
    // ciudad alrededor
    const c = mkCanvas(128, 256), x = c.getContext('2d');
    x.fillStyle = n ? '#141a26' : '#8d9cad'; x.fillRect(0, 0, 128, 256);
    for (let r = 0; r < 16; r++) for (let k = 0; k < 8; k++) { const lit = n ? Math.random() < 0.28 : false; x.fillStyle = lit ? (Math.random() < 0.7 ? '#e8c07a' : '#bcd8ff') : n ? '#0b0f17' : (Math.random() < 0.5 ? '#6f8aa6' : '#a9bdd0'); x.fillRect(k * 16 + 3, r * 16 + 4, 10, 9); }
    const tex = canvasTex(c, true);
    const pos = [], uv = [], idx = []; const cx = Wp / 2, cz = Hp / 2, R0 = Math.hypot(Wp, Hp) / 2 + 520;
    let seed = (L.seed || 7) * 31 + 11; const rr_ = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 64; k++) {
      const a = k / 64 * TAU + rr_() * 0.05, dd = R0 + rr_() * 420, w = 110 + rr_() * 170, h = 160 + rr_() * rr_() * 620, bx = cx + Math.cos(a) * dd, bz = cz + Math.sin(a) * dd;
      const bg = new THREE_.BoxGeometry(w, h, w); bg.rotateY(-a); bg.translate(bx, h / 2 - 2, bz);
      const p = bg.attributes.position.array, u = bg.attributes.uv.array, base = pos.length / 3;
      for (let i = 0; i < p.length; i++) pos.push(p[i]);
      for (let i = 0; i < u.length; i += 2) { uv.push(u[i] * w / 128, u[i + 1] * h / 256); }
      for (const i of bg.index.array) idx.push(i + base);
      bg.dispose();
    }
    const geo = new THREE_.BufferGeometry(); geo.setAttribute('position', new THREE_.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE_.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    const city = new THREE_.Mesh(geo, new THREE_.MeshBasicMaterial({ map: tex, color: n ? 0xffffff : 0xd6e0ea, fog: false }));
    scene.add(city);
    // asfalto alrededor del mapa
  }
  // pantallas, luces de servidores, tragaperras y máquinas expendedoras (brillan)
  function towardRoom(p) { const r = p.room >= 0 ? W.L.rooms[p.room] : null, cx = r ? r.cx : p.cx, cy = r ? r.cy : p.cy + 10; const dx = cx - p.cx, dy = cy - p.cy; return Math.abs(dx) > Math.abs(dy) ? [Math.sign(dx) || 1, 0] : [0, Math.sign(dy) || 1]; }
  function screenTex(kind) {
    const c = mkCanvas(64, 64), x = c.getContext('2d');
    if (kind === 'server') { x.fillStyle = '#05070a'; x.fillRect(0, 0, 64, 64); for (let k = 0; k < 40; k++) { x.fillStyle = ['#3bd17a', '#3be1ff', '#f2c14e', '#3bd17a'][k % 4]; x.fillRect(6 + (k % 5) * 12, 4 + Math.floor(k / 5) * 8, 3, 2); } }
    else if (kind === 'slot') { const g = x.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, '#ff3bd4'); g.addColorStop(1, '#3b6bff'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); x.fillStyle = '#fff'; for (let k = 0; k < 3; k++) x.fillRect(6 + k * 19, 22, 14, 20); x.fillStyle = '#e8323c'; x.font = 'bold 14px sans-serif'; x.textAlign = 'center'; for (let k = 0; k < 3; k++) x.fillText('7', 13 + k * 19, 38); }
    else if (kind === 'vending') { x.fillStyle = '#cfe8ff'; x.fillRect(0, 0, 64, 64); for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) { x.fillStyle = ['#e8323c', '#2b8ad8', '#f2c14e', '#3bd17a'][(r + k) % 4]; x.fillRect(6 + k * 13, 6 + r * 14, 8, 10); } }
    else { x.fillStyle = '#0b2a4a'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#6fc3ff'; for (let k = 0; k < 7; k++) x.fillRect(6, 8 + k * 7, 16 + ((k * 37) % 36), 3); x.strokeStyle = '#3bd17a'; x.beginPath(); x.moveTo(30, 52); for (let k = 0; k < 6; k++) x.lineTo(30 + k * 6, 52 - ((k * 13) % 20)); x.stroke(); }
    return canvasTex(c);
  }
  function buildScreens(L) {
    const mats = {}; const mat = (k) => mats[k] || (mats[k] = new THREE_.MeshBasicMaterial({ map: screenTex(k), color: new THREE_.Color(1.25, 1.25, 1.25) }));
    lvl.screens = [];
    for (const p of L.props) {
      const k = p.kind; if (k !== 'server' && k !== 'monitors' && k !== 'slot' && k !== 'vending') continue;
      const [fx, fy] = towardRoom(p), w = p.x1 - p.x0, d = p.y1 - p.y0, h = PROP_H[k];
      const along = fx ? d : w;
      let sw, sh, y, off;
      if (k === 'server') { sw = along - 6; sh = h - 14; y = h / 2; off = 0.6; }
      else if (k === 'monitors') { sw = Math.min(along * 0.7, 30); sh = 13; y = h + 8; off = -(fx ? w : d) / 2 + 4; }
      else if (k === 'slot') { sw = along - 6; sh = 18; y = 34; off = 0.6; }
      else { sw = along - 8; sh = 34; y = 36; off = 0.6; }
      const m = new THREE_.Mesh(new THREE_.PlaneGeometry(sw, sh), mat(k));
      const ox = fx ? fx * ((w / 2) + off) : 0, oz = fy ? fy * ((d / 2) + off) : 0;
      m.position.set(p.cx + ox, y, p.cy + oz); m.rotation.y = Math.atan2(fx, fy);
      if (k === 'monitors') { const back = new THREE_.Mesh(new THREE_.BoxGeometry(sw + 2, sh + 2, 1.5), new THREE_.MeshLambertMaterial({ color: 0x1a1c20 })); back.position.copy(m.position); back.rotation.copy(m.rotation); back.translateZ(-1); scene.add(back); }
      scene.add(m); lvl.screens.push({ m, p });
    }
  }
  // coches de policía (aparecen cuando llega la policía)
  function buildPolice(L) {
    const out = [];
    for (const s of L.policeSpawns.slice(0, 2)) {
      const g = new THREE_.Group(), lam = (c) => new THREE_.MeshLambertMaterial({ color: c });
      const body = new THREE_.Mesh(new THREE_.BoxGeometry(64, 14, 30), [lam(0x1b2b5a), lam(0x1b2b5a), lam(0xf2f2f2), lam(0x1a1a1a), lam(0xf2f2f2), lam(0xf2f2f2)]); body.position.y = 13; g.add(body);
      const cab = new THREE_.Mesh(new THREE_.BoxGeometry(32, 12, 27), [lam(0x16202e), lam(0x16202e), lam(0xf2f2f2), lam(0x111), lam(0x16202e), lam(0x16202e)]); cab.position.set(-4, 26, 0); g.add(cab);
      for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) { const wh = new THREE_.Mesh(new THREE_.CylinderGeometry(7, 7, 5, 12), lam(0x111214)); wh.rotation.x = Math.PI / 2; wh.position.set(a * 20, 7, b * 14); g.add(wh); }
      const red = new THREE_.Mesh(new THREE_.BoxGeometry(5, 3, 10), new THREE_.MeshBasicMaterial({ color: 0x400 })), blue = new THREE_.Mesh(new THREE_.BoxGeometry(5, 3, 10), new THREE_.MeshBasicMaterial({ color: 0x004 }));
      red.position.set(-4, 33.5, -6); blue.position.set(-4, 33.5, 6); g.add(red, blue);
      const gr = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: new THREE_.Color(2.4, 0.2, 0.3), transparent: true, depthWrite: false, blending: THREE_.AdditiveBlending })); gr.scale.set(120, 120, 1); gr.position.set(-4, 36, -6); g.add(gr);
      const gb = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: new THREE_.Color(0.3, 0.6, 2.6), transparent: true, depthWrite: false, blending: THREE_.AdditiveBlending })); gb.scale.set(120, 120, 1); gb.position.set(-4, 36, 6); g.add(gb);
      const px = s.x + (s.x < L.W * T / 2 ? 30 : -30), py = s.y - 20; g.position.set(px, 0, py); g.visible = false; scene.add(g);
      out.push({ g, red, blue, gr, gb });
    }
    return out;
  }
  function build() {
    const L = W.L, Wp = L.W * T, Hp = L.H * T;
    if (lvl) dispose();
    scene = new THREE_.Scene();
    const night = L.night;
    scene.background = new THREE_.Color(night ? 0x0a1220 : 0xbcd2e4);
    scene.fog = new THREE_.Fog(night ? 0x0a1220 : 0xbcd2e4, night ? 160 : 500, night ? 1250 : 2400);
    scene.add(new THREE_.HemisphereLight(0xffffff, 0x3a4450, 2.4));
    const dl = new THREE_.DirectionalLight(0xffffff, 1.4); dl.position.set(0.4, 1, 0.3); scene.add(dl);
    lvl = { L, groups: [], geos: [], npc: new Map(), bags: new Map(), drills: new Map(), pickups: new Map(), dyn: [], power: W.power };
    lvl.shadowTex = shadowTex(); lvl.glowTex = glowTex();
    buildSky(L, Wp, Hp);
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
      const ao = floorAO(L); lvl.ao = ao;
      const fm = new THREE_.MeshBasicMaterial({ map: floorTex, lightMap: lm, lightMapIntensity: Math.PI, aoMap: ao, aoMapIntensity: 1 });
      // textura de detalle: grano fino para que el suelo no se vea borroso de cerca
      const dt_ = detailTex(); lvl.detail = dt_;
      fm.onBeforeCompile = (sh) => { sh.uniforms.detailMap = { value: dt_ }; sh.uniforms.detailRep = { value: new THREE_.Vector2(Wp / 48, Hp / 48) };
        sh.fragmentShader = 'uniform sampler2D detailMap; uniform vec2 detailRep;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.rgb *= 0.78 + 0.44 * texture2D(detailMap, vMapUv * detailRep).r;'); };
      const m = new THREE_.Mesh(g, fm);
      scene.add(m); lvl.geos.push(g);
      // terreno fuera del mapa
      const out = new THREE_.Mesh(new THREE_.PlaneGeometry(Wp * 4, Hp * 4), new THREE_.MeshBasicMaterial({ color: night ? 0x0b120c : 0x2d4a2c }));
      out.rotation.x = -Math.PI / 2; out.position.set(Wp / 2, -0.6, Hp / 2); scene.add(out);
    }
    // paredes, setos, dinteles y techo
    const atlas = wallAtlas(L); lvl.atlas = atlas;
    const wg = GB(), cg = GB(), gl = GB(), winList = [];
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
          } else if (hedge) face(0, H, [u0, u1], 0, H / WALLH);
          else { // bandas: base y encuentro con el techo más oscuros (oclusión)
            const inB = inside(L, nx, ny), hs = [0, 7, 20, WALLH - 8, WALLH], sv = [0.5, 0.86, 1, 1, inB ? 0.68 : 1];
            for (let k = 0; k < 4; k++) quad(wg, [a[0], hs[k], a[1]], [b[0], hs[k], b[1]], [b[0], hs[k + 1], b[1]], [a[0], hs[k + 1], a[1]], [u0, hs[k] / WALLH, u1, hs[k] / WALLH, u1, hs[k + 1] / WALLH, u0, hs[k + 1] / WALLH], lx, ly, sh * sv[k], sh * sv[k + 1]);
          }
        }
        if (hedge) { const [u0, u1] = su(4); quad(wg, [X, 40, Y], [X + T, 40, Y], [X + T, 40, Y + T], [X, 40, Y + T], [u0, 0, u1, 0, u1, 0.12, u0, 0.12], X + 16, Y + 16, 1.15); }
        if (t === TL.WIN) { // cristal (uno por ventana: se puede romper)
          const horiz = isSolid(L, x - 1, y) || isSolid(L, x + 1, y) || L.tile[L.idx(x - 1, y)] === TL.DOOR || L.tile[L.idx(x + 1, y)] === TL.DOOR;
          winList.push({ i, X, Y, horiz });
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
    {
      const gm = new THREE_.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.22, side: THREE_.DoubleSide, depthWrite: false });
      const sm = new THREE_.MeshBasicMaterial({ color: 0xb8e0ff, transparent: true, opacity: 0.45, side: THREE_.DoubleSide, depthWrite: false });
      const gg = new THREE_.PlaneGeometry(T, 42);
      // cristal roto: picos que quedan en el marco
      const sg = new THREE_.BufferGeometry(); const sp = [], H2 = 21, h2 = T / 2;
      for (let k = 0; k < 5; k++) { const x0 = -h2 + k * T / 5, x1 = x0 + T / 5, xm = (x0 + x1) / 2; sp.push(x0, -H2, 0, x1, -H2, 0, xm, -H2 + 5 + ((k * 7) % 9), 0); sp.push(x1, H2, 0, x0, H2, 0, xm, H2 - 4 - ((k * 5) % 8), 0); }
      sp.push(-h2, -H2, 0, -h2, H2, 0, -h2 + 6, 3, 0, h2, H2, 0, h2, -H2, 0, h2 - 5, -2, 0);
      sg.setAttribute('position', new THREE_.Float32BufferAttribute(sp, 3));
      lvl.wins = winList.map(w => { const m = new THREE_.Mesh(gg, gm), b = new THREE_.Mesh(sg, sm); for (const o of [m, b]) { o.position.set(w.X + 16, 49, w.Y + 16); if (!w.horiz) o.rotation.y = Math.PI / 2; scene.add(o); } b.visible = false; return { i: w.i, m, b }; });
      lvl.winVer = -1;
    }
    // rejillas de ventilación
    {
      const c = mkCanvas(64, 48), x = c.getContext('2d'); x.fillStyle = '#2a2f36'; x.fillRect(0, 0, 64, 48); x.fillStyle = '#0b0d10'; for (let k = 0; k < 6; k++) x.fillRect(6, 6 + k * 7, 52, 4); x.strokeStyle = '#8a939e'; x.lineWidth = 3; x.strokeRect(1.5, 1.5, 61, 45); x.fillStyle = '#b8c0c8'; for (const [a, b] of [[5, 5], [59, 5], [5, 43], [59, 43]]) { x.beginPath(); x.arc(a, b, 1.6, 0, TAU); x.fill(); }
      const vm_ = new THREE_.MeshLambertMaterial({ map: canvasTex(c) }), vg = new THREE_.PlaneGeometry(22, 16);
      for (const v of L.vents || []) for (const sd of [v.a, v.b]) { const fx = Math.sign(Math.round(sd.x - v.x)), fy = Math.sign(Math.round(sd.y - v.y)); const m = new THREE_.Mesh(vg, vm_); m.position.set(v.x + fx * (T / 2 + 0.5), 11, v.y + fy * (T / 2 + 0.5)); m.rotation.y = Math.atan2(fx, fy); scene.add(m); }
    }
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
    const gt = lvl.glowTex;
    for (const l of L.lights) {
      if (l.room >= 0) {
        const frame = new THREE_.Mesh(new THREE_.BoxGeometry(30, 1.6, 13), new THREE_.MeshBasicMaterial({ color: 0x9a9ca2 })); frame.position.set(l.x, WALLH - 0.6, l.y); scene.add(frame);
        const m = new THREE_.Mesh(new THREE_.BoxGeometry(26, 2, 10), new THREE_.MeshBasicMaterial({ color: new THREE_.Color(l.col).multiplyScalar(2.4) })); m.position.set(l.x, WALLH - 1.4, l.y); scene.add(m);
        const sp = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: gt, color: new THREE_.Color(l.col), transparent: true, opacity: 0.35, depthWrite: false, blending: THREE_.AdditiveBlending })); sp.scale.set(60, 30, 1); sp.position.set(l.x, WALLH - 6, l.y); scene.add(sp);
        // reflejo en el suelo y haz de luz (de noche)
        const pool = new THREE_.Mesh(HGP(), new THREE_.MeshBasicMaterial({ map: gt, color: new THREE_.Color(l.col), transparent: true, opacity: night ? 0.14 : 0.08, depthWrite: false, blending: THREE_.AdditiveBlending })); pool.scale.set(80, 1, 64); pool.position.set(l.x, 0.6, l.y); scene.add(pool);
        let beam = null; if (night) { beam = lightBeam(WALLH - 3, 9, 40, l.col, 0.032); beam.position.set(l.x, WALLH - 2, l.y); scene.add(beam); }
        lvl.lamps.push({ l, m, sp, pool, beam, col: new THREE_.Color(l.col).multiplyScalar(2.4) });
      } else if (l.lamp) {
        const g = new THREE_.Group(); const post = new THREE_.Mesh(new THREE_.CylinderGeometry(1.6, 2.2, 104, 6), lam(0x2a2e35)); post.position.y = 52; g.add(post);
        const head = new THREE_.Mesh(new THREE_.BoxGeometry(14, 4, 8), new THREE_.MeshBasicMaterial({ color: night ? new THREE_.Color(2.6, 2.3, 1.7) : 0xd8d2c0 })); head.position.y = 104; g.add(head);
        const arm = new THREE_.Mesh(new THREE_.BoxGeometry(10, 2, 2), lam(0x2a2e35)); arm.position.set(-4, 104, 0); g.add(arm);
        if (night) { const beam = lightBeam(102, 5, 62, l.col, 0.07); beam.position.y = 102; g.add(beam); const pool = new THREE_.Mesh(HGP(), new THREE_.MeshBasicMaterial({ map: gt, color: new THREE_.Color(l.col), transparent: true, opacity: 0.22, depthWrite: false, blending: THREE_.AdditiveBlending })); pool.scale.set(150, 1, 150); pool.position.y = 0.7; g.add(pool); }
        const sp = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: gt, color: new THREE_.Color(l.col), transparent: true, opacity: night ? 0.8 : 0.15, depthWrite: false, blending: THREE_.AdditiveBlending })); sp.scale.set(70, 70, 1); sp.position.y = 100; g.add(sp);
        g.position.set(l.x, 0, l.y); scene.add(g); (lvl.posts = lvl.posts || []).push(g);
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
    lvl.lasers = W.lasers.map(l => { const m = new THREE_.MeshBasicMaterial({ color: new THREE_.Color(3, 0.25, 0.4), transparent: true, opacity: 0.9, blending: THREE_.AdditiveBlending, depthWrite: false }); const g = new THREE_.Group(); for (const h of [20, 44]) { const b = new THREE_.Mesh(new THREE_.BoxGeometry(1, 1.2, 1.2), m); b.position.y = h; g.add(b); } scene.add(g); return { l, g, m }; });
    buildScreens(L);
    lvl.police = buildPolice(L);
    // conos de visión en el suelo
    lvl.cones = new Map();
    // efectos: partículas, trazadoras, ondas, humo
    {
      const N = 900, geo = new THREE_.BufferGeometry(); geo.setAttribute('position', new THREE_.Float32BufferAttribute(new Float32Array(N * 3), 3)); geo.setAttribute('color', new THREE_.Float32BufferAttribute(new Float32Array(N * 3), 3));
      const pts = new THREE_.Points(geo, new THREE_.PointsMaterial({ size: 4, vertexColors: true, map: gt, transparent: true, depthWrite: false, alphaTest: 0.02 })); pts.frustumCulled = false; scene.add(pts); lvl.parts = pts;
      const tg = new THREE_.BufferGeometry(); tg.setAttribute('position', new THREE_.Float32BufferAttribute(new Float32Array(400 * 3), 3)); const tl = new THREE_.LineSegments(tg, new THREE_.LineBasicMaterial({ color: new THREE_.Color(2.2, 1.7, 0.8), transparent: true, opacity: 0.85, blending: THREE_.AdditiveBlending, depthWrite: false })); tl.frustumCulled = false; scene.add(tl); lvl.tracers = tl;
      lvl.rings = []; for (let k = 0; k < 24; k++) { const m = new THREE_.Mesh(new THREE_.RingGeometry(0.94, 1, 48), new THREE_.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE_.DoubleSide })); m.rotation.x = -Math.PI / 2; m.visible = false; scene.add(m); lvl.rings.push(m); }
      lvl.smokeTex = smokeTex(); lvl.smokes = new Map();
      lvl.coins = []; for (let k = 0; k < 6; k++) { const m = new THREE_.Mesh(new THREE_.CylinderGeometry(2.4, 2.4, 0.8, 10), new THREE_.MeshBasicMaterial({ color: 0xf2c14e })); m.visible = false; scene.add(m); lvl.coins.push(m); }
      lvl.pick = []; lvl.flashes = [];
      { const c = mkCanvas(32, 32), x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(10,10,10,0.95)'); g.addColorStop(0.3, 'rgba(25,22,20,0.8)'); g.addColorStop(0.6, 'rgba(60,55,50,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); lvl.holeTex = canvasTex(c); }
      const hm = new THREE_.MeshBasicMaterial({ map: lvl.holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
      const hg = new THREE_.PlaneGeometry(4, 4); lvl.holes = []; for (let k = 0; k < 70; k++) { const m = new THREE_.Mesh(hg, hm); m.visible = false; m.renderOrder = 2; scene.add(m); lvl.holes.push(m); }
    }
    // arma en primera persona
    if (!FPvm) FPvm = makeViewModel(); lvl.vm = FPvm;
  }
  function dispose() {
    if (!lvl) return;
    scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const m of [].concat(o.material)) { if (m.map && m.map !== lvl.floorTex) m.map.dispose(); m.dispose(); } } });
    if (lvl.floorTex) lvl.floorTex.dispose(); if (lvl.lm) lvl.lm.dispose(); if (lvl.ao) lvl.ao.dispose(); if (lvl.detail) lvl.detail.dispose();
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
      const gems = []; for (let k = 0; k < 4; k++) { const gm = new THREE_.Mesh(new THREE_.OctahedronGeometry(2.4), new THREE_.MeshBasicMaterial({ color: new THREE_.Color([0xf2c14e, 0xe6e6ff, 0xc77dff, 0x3be1ff][k]).multiplyScalar(1.8) })); gm.position.set((k % 2 - 0.5) * w * 0.45, 25, ((k >> 1) - 0.5) * d * 0.45); g.add(gm); gems.push(gm); }
      g.position.set(p.cx, 0, p.cy); scene.add(g);
      return { it, g, upd(t) { glass.visible = !it.done; gems.forEach((gm, k) => { gm.visible = !it.done; gm.rotation.y = t * 1.5 + k; }); } };
    }
    if (it.kind === 'special') {
      const g = new THREE_.Group(); const m = new THREE_.Mesh(new THREE_.OctahedronGeometry(5), new THREE_.MeshBasicMaterial({ color: new THREE_.Color(0x3be1ff).multiplyScalar(2) })); g.add(m); const halo = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: 0x3be1ff, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE_.AdditiveBlending })); halo.scale.set(30, 30, 1); g.add(halo);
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
  // Cada personaje es un esqueleto articulado (cadera, columna, cabeza, muslos, rodillas,
  // hombros, codos) cuyas piezas rígidas son una sola malla con colores por vértice:
  // pocas llamadas de dibujo y un único material por persona para la luz del lugar.
  const HG = {};
  function humanGeos() {
    if (HG.shadow) return HG;
    HG.shadow = new THREE_.PlaneGeometry(1, 1); HG.shadow.rotateX(-Math.PI / 2);
    HG.cache = new Map();
    return HG;
  }
  function shadowTex() { const c = mkCanvas(64, 64), x = c.getContext('2d'); const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(0.55, 'rgba(0,0,0,0.32)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return canvasTex(c); }
  // une varias geometrías (ya colocadas) en una sola con color por vértice
  function mergeParts(parts) {
    const pos = [], nor = [], col = [], c = new THREE_.Color();
    for (const p of parts) {
      const g0 = p.g; // normales suaves de la geometría indexada original
      if (p.s) g0.scale(p.s[0], p.s[1], p.s[2]);
      if (p.r) { if (p.r[0]) g0.rotateX(p.r[0]); if (p.r[1]) g0.rotateY(p.r[1]); if (p.r[2]) g0.rotateZ(p.r[2]); }
      if (p.t) g0.translate(p.t[0], p.t[1], p.t[2]);
      const g = g0.index ? g0.toNonIndexed() : g0;
      if (g !== g0) g0.dispose();
      c.set(p.c);
      const pa = g.attributes.position.array, na = g.attributes.normal.array;
      for (let i = 0; i < pa.length; i++) { pos.push(pa[i]); nor.push(na[i]); }
      for (let i = 0; i < pa.length / 3; i++) col.push(c.r, c.g, c.b);
      g.dispose();
    }
    const out = new THREE_.BufferGeometry();
    out.setAttribute('position', new THREE_.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE_.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE_.Float32BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }
  function strHash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const RX = Math.PI / 2;
  const Box = (w, h, d) => new THREE_.BoxGeometry(w, h, d);
  const Sph = (r, a = 12, b = 9) => new THREE_.SphereGeometry(r, a, b);
  const Cap = (r, l, a = 4, b = 10) => new THREE_.CapsuleGeometry(r, l, a, b);
  const Cyl = (t, b, h, s = 12) => new THREE_.CylinderGeometry(t, b, h, s);
  function humanParts(pal) {
    const G = humanGeos();
    const key = JSON.stringify(pal);
    let P = G.cache.get(key); if (P) return P;
    const h = strHash(key);
    const civ = !pal.hat && !pal.helmet && !pal.tie && pal !== PAL.player;
    const short = civ && (h & 1);                  // manga corta
    const longHair = civ && !pal.big && ((h >> 1) % 3 === 0);
    const bald = civ && !longHair && ((h >> 3) % 5 === 0);
    const jacket = !!pal.tie;                       // americana sobre camisa
    const armor = !!pal.helmet;
    const skin = pal.skin, hair = pal.hair || '#2b2b2b', dark = '#15161a', cloth = pal.body, pants = pal.pants;
    const shirt = jacket ? '#f2f2f2' : cloth;
    const shoe = civ && (h >> 5) % 3 === 0 ? '#e9e9e9' : '#121316';
    const lip = new THREE_.Color(skin).multiplyScalar(0.62).getHex();
    // pelvis (cuelga del cuerpo, coordenadas absolutas)
    const pelvis = [
      { g: Cyl(7.8, 7.4, 8, 12), s: [0.66, 1, 1], t: [0, 29, 0], c: pants },
      { g: Box(10.8, 2.2, 16.4), t: [0, 32.6, 0], c: '#1b1c20' },
      { g: Box(0.8, 2.2, 3), t: [5.5, 32.6, 0], c: '#b9a46a' }
    ];
    // torso (cuelga de la columna en y=31)
    const torso = [
      { g: Cyl(8.3, 7.5, 13, 14), s: [0.64, 1, 1], t: [0, 6.5, 0], c: cloth },
      { g: Cap(5.9, 9.8, 4, 12), r: [RX, 0, 0], s: [1.02, 1, 1], t: [0, 15.5, 0], c: cloth },
      { g: Sph(3.7, 10, 8), s: [1, 0.85, 1], t: [0, 19.8, -9.2], c: cloth },
      { g: Sph(3.7, 10, 8), s: [1, 0.85, 1], t: [0, 19.8, 9.2], c: cloth },
      { g: Cyl(2.6, 3, 5.5, 10), t: [0.3, 23.6, 0], c: skin }
    ];
    if (jacket) {
      torso.push({ g: Box(1, 15, 4.4), t: [5.25, 12.5, 0], c: shirt });
      torso.push({ g: Box(1.1, 12, 1.9), t: [5.85, 12.2, 0], c: pal.tie });
      torso.push({ g: Box(1.4, 2.2, 2.4), t: [5.9, 19.2, 0], c: pal.tie });
      for (const s of [-1, 1]) torso.push({ g: Box(1.2, 11, 2.2), r: [s * 0.32, 0, 0], t: [5.6, 15, s * 3.1], c: cloth });
    } else if (pal.hatBrim) {
      torso.push({ g: Box(5.8, 2, 12.5), t: [2.4, 21.6, 0], c: cloth });
      torso.push({ g: Box(1, 3.2, 2.6), t: [5.6, 15.5, -4.4], c: pal.badge || '#d8b24a' });
      for (const s of [-1, 1]) torso.push({ g: Box(1, 4, 4), t: [5.5, 10, s * 4.4], c: new THREE_.Color(cloth).multiplyScalar(0.8).getHex() });
      torso.push({ g: Box(1, 1.6, 2.2), t: [5.6, 17.8, 4.4], c: '#22252b' });
    } else if (!armor) {
      torso.push({ g: Box(3.6, 1.5, 9.5), t: [3.3, 21.4, 0], c: new THREE_.Color(cloth).multiplyScalar(0.82).getHex() });
    }
    if (armor) {
      torso.push({ g: Box(12.6, 15, 18.6), t: [0, 11.5, 0], c: '#202227' });
      for (const z of [-5, 0, 5]) torso.push({ g: Box(2.4, 5, 3.6), t: [6.8, 7, z], c: '#2c2f35' });
      torso.push({ g: Box(1, 3, 9), t: [6.4, 15.5, 0], c: pal.body });
    }
    // cabeza (pivote en el cuello, y=24 sobre la columna)
    const head = [
      { g: Sph(6.5, 16, 12), s: [1, 1.1, 0.94], t: [0, 6.6, 0], c: skin },
      { g: Sph(4.9, 12, 9), s: [1, 0.8, 0.88], t: [0.5, 3.0, 0], c: skin },
      { g: Sph(2.2, 10, 8), s: [0.9, 0.8, 1.2], t: [4.3, 0.9, 0], c: skin },
      { g: Box(1.9, 2.4, 1.5), r: [0, 0, 0.3], t: [6.3, 5.7, 0], c: skin },
      { g: Box(0.4, 0.45, 2.2), t: [5.75, 3.0, 0], c: lip }
    ];
    for (const s of [-1, 1]) {
      head.push({ g: Sph(1.5, 7, 6), s: [0.55, 1, 1], t: [-0.4, 6, s * 6.1], c: skin });
      head.push({ g: Sph(1.05, 8, 6), s: [0.45, 0.72, 1], t: [5.75, 7.2, s * 2.35], c: '#ece8df' });
      head.push({ g: Sph(0.6, 8, 6), s: [0.5, 1, 1], t: [6.05, 7.2, s * 2.3], c: '#20170f' });
      head.push({ g: Box(0.8, 0.55, 2.4), r: [s * 0.12, 0, 0], t: [6.05, 8.75, s * 2.45], c: bald ? lip : hair });
    }
    if (armor) {
      head.push({ g: new THREE_.SphereGeometry(8.2, 16, 9, 0, TAU, 0, Math.PI / 2), t: [0, 6.5, 0], c: pal.helmet });
      head.push({ g: Box(16, 1.6, 16.6), s: [1, 1, 1], t: [0, 6.6, 0], c: pal.helmet });
      if (pal.visor) head.push({ g: Box(2, 4.6, 11.6), t: [6.9, 7.2, 0], c: '#0b0c10' });
      head.push({ g: Box(1.4, 1.2, 12), t: [5.4, 1.2, 0], c: '#2a2d33' });
    } else if (pal.hat) {
      head.push({ g: Cyl(7.7, 7, 5.2, 16), t: [0, 12, 0], c: pal.hat });
      head.push({ g: Cyl(7.75, 7.75, 1.4, 16), t: [0, 9.8, 0], c: '#0e0f12' });
      if (pal.hatBrim) { head.push({ g: new THREE_.CylinderGeometry(7.4, 7.4, 0.9, 16, 1, false, 0, Math.PI), r: [0, Math.PI, 0], t: [2.2, 9.6, 0], c: '#0e0f12' }); head.push({ g: Box(0.8, 2.2, 2.2), t: [7.6, 12.6, 0], c: pal.badge || '#d8b24a' }); }
      head.push({ g: Box(4, 3, 13.2), t: [-3.5, 8.2, 0], c: hair });
    } else if (!bald) {
      head.push({ g: new THREE_.SphereGeometry(7.05, 16, 9, 0, TAU, 0, Math.PI / 2.05), s: [1.02, 1.05, 1], t: [-0.6, 7.1, 0], c: hair });
      head.push({ g: Box(5, 6, 12.6), t: [-3.6, 6, 0], c: hair });
      if (longHair) head.push({ g: Cap(4.6, 7, 3, 10), s: [0.8, 1, 1.35], t: [-4.2, 2.6, 0], c: hair });
      else head.push({ g: Box(3, 3, 13), t: [3.5, 12, 0], s: [1, 0.6, 0.92], c: hair });
    } else {
      head.push({ g: Box(4.5, 3, 13.3), t: [-3.2, 5.2, 0], c: hair });
    }
    // piernas: muslo (pivote cadera) y espinilla + zapato (pivote rodilla)
    const thigh = [{ g: Cap(3.75, 8.5, 4, 10), t: [0, -6.6, 0], c: pants }];
    const shin = [
      { g: Cap(3.2, 8.4, 4, 10), t: [0, -6.4, 0], c: pants },
      { g: Box(8.4, 3.4, 5.4), t: [1.9, -12.8, 0], c: shoe },
      { g: Sph(2.8, 8, 6), s: [1, 0.6, 0.95], t: [5.6, -13.4, 0], c: shoe }
    ];
    if (armor) thigh.push({ g: Box(3.2, 5, 4.6), t: [0, -6, 0], s: [1, 1, 1], c: '#25272c' }), shin.push({ g: Box(2.4, 6, 5), t: [2.8, -1.5, 0], c: '#25272c' });
    // brazos: brazo (pivote hombro) y antebrazo + mano (pivote codo)
    const upper = [{ g: Cap(2.95, 7.6, 4, 10), t: [0, -5.6, 0], c: cloth }];
    const fore = [
      { g: Cap(2.55, 7.2, 4, 10), t: [0, -5.3, 0], c: short ? skin : cloth },
      { g: Sph(2.85, 10, 8), s: [0.8, 1.2, 0.7], t: [0.4, -12.6, 0], c: skin },
      { g: Box(1.6, 3.4, 1.6), r: [0, 0, 0.6], t: [1.9, -11.6, 0], c: skin }
    ];
    if (short) upper.push({ g: Cap(2.6, 2, 3, 10), t: [0, -11, 0], c: skin });
    else if (jacket) fore.push({ g: Cyl(2.75, 2.75, 1.6, 10), t: [0, -10.2, 0], c: shirt });
    if (pal.armorSleeve || armor) upper.push({ g: Box(6, 6, 6.6), t: [0, -1.5, 0], c: '#25272c' });
    P = {
      pelvis: mergeParts(pelvis), torso: mergeParts(torso), head: mergeParts(head),
      thigh: mergeParts(thigh), shin: mergeParts(shin), upper: mergeParts(upper), fore: mergeParts(fore)
    };
    G.cache.set(key, P);
    return P;
  }
  function gunGeo(rifle) {
    const G = humanGeos(), k = rifle ? 'rifle' : 'pistol';
    if (G[k]) return G[k];
    const d = '#16171b', m = '#2a2c31';
    G[k] = rifle ? mergeParts([
      { g: Box(22, 3.4, 2.6), t: [6, 1.4, 0], c: d }, { g: Box(9, 2, 2), t: [21, 1.6, 0], c: m },
      { g: Box(2.4, 6.5, 2.2), t: [3.5, -2.6, 0], c: d }, { g: Box(2.4, 4.6, 2), r: [0, 0, 0.3], t: [-1, -1.8, 0], c: d },
      { g: Box(9, 3.6, 2.4), r: [0, 0, -0.1], t: [-7, 0.2, 0], c: m }, { g: Box(5, 1.8, 1.8), t: [8, 4, 0], c: '#0b0c0f' }
    ]) : mergeParts([
      { g: Box(10, 2.9, 2.2), t: [3.8, 1.5, 0], c: d }, { g: Box(2.6, 5.4, 2), r: [0, 0, 0.22], t: [0.2, -1.6, 0], c: m },
      { g: Box(1.2, 1.2, 2.3), t: [8.4, 0.7, 0], c: '#0b0c0f' }
    ]);
    return G[k];
  }
  function makeHuman(pal, big, rifle) {
    const P = humanParts(pal);
    const mat = new THREE_.MeshLambertMaterial({ vertexColors: true });
    const g = new THREE_.Group(), body = new THREE_.Group(); g.add(body);
    const S = big ? 1.12 : 1;
    const M = (geo, parent) => { const me = new THREE_.Mesh(geo, mat); parent.add(me); return me; };
    const piv = (parent, x, y, z) => { const p = new THREE_.Group(); p.position.set(x, y, z); parent.add(p); return p; };
    M(P.pelvis, body);
    const spine = piv(body, 0, 31, 0); M(P.torso, spine);
    const head = piv(spine, 0, 24, 0); M(P.head, head);
    const hipL = piv(body, 0, 28, -4.4), hipR = piv(body, 0, 28, 4.4);
    const kneeL = piv(hipL, 0, -13.5, 0), kneeR = piv(hipR, 0, -13.5, 0);
    for (const [a, b] of [[hipL, kneeL], [hipR, kneeR]]) { M(P.thigh, a); M(P.shin, b); }
    const shL = piv(spine, 0, 20, -12.3), shR = piv(spine, 0, 20, 12.3);
    const elL = piv(shL, 0, -11.5, 0), elR = piv(shR, 0, -11.5, 0);
    for (const [a, b] of [[shL, elL], [shR, elR]]) { M(P.upper, a); M(P.fore, b); }
    // arma en la mano derecha: espacio del arma con el cañón hacia +x
    const gun = new THREE_.Group(); gun.position.set(0.6, -12.6, 0); gun.rotation.z = -Math.PI / 2; elR.add(gun);
    const gm = new THREE_.Mesh(gunGeo(rifle), new THREE_.MeshLambertMaterial({ vertexColors: true })); gun.add(gm); gun.visible = false;
    gun.userData.mat = gm.material; gun.userData.tip = rifle ? 26 : 10;
    const pager = new THREE_.Mesh(new THREE_.BoxGeometry(2, 3, 4), new THREE_.MeshBasicMaterial({ color: 0xf2c14e })); pager.position.set(5.6, 29, -7.4); pager.visible = false; body.add(pager);
    const sh = new THREE_.Mesh(humanGeos().shadow, new THREE_.MeshBasicMaterial({ map: lvl.shadowTex, transparent: true, depthWrite: false })); sh.position.y = 0.7; sh.scale.set(30, 1, 30); sh.renderOrder = 1; g.add(sh);
    g.scale.setScalar(S);
    const J = {};
    for (const [k, p] of Object.entries({ spine, head, hipL, hipR, kneeL, kneeR, shL, shR, elL, elR })) J[k] = p;
    return { g, body, spine, head, J, gun, pager, mat, shadow: sh, rifle, fall: 0, yaw: null, ph: 0, spd: 0, seed: Math.random() * 10 };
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
  // perro: cuerpo, cuatro patas articuladas, cabeza con hocico y orejas, cola
  function makeDog(pal) {
    const lam = (c) => new THREE_.MeshLambertMaterial({ color: c });
    const mats = { body: lam(pal.body), dark: lam(pal.hair), muzzle: lam(pal.skin), collar: lam('#c0392b'), nose: lam('#111111') };
    const g = new THREE_.Group(), body = new THREE_.Group(); g.add(body);
    const M = (geo, m, parent = body) => { const me = new THREE_.Mesh(geo, m); parent.add(me); return me; };
    const torso = M(new THREE_.CapsuleGeometry(5.2, 15, 4, 10), mats.body); torso.rotation.z = Math.PI / 2; torso.position.set(0, 18, 0);
    const back = M(new THREE_.BoxGeometry(14, 3, 6), mats.dark); back.position.set(-1, 22.5, 0);
    const head = new THREE_.Group(); head.position.set(12, 23, 0); body.add(head);
    M(new THREE_.SphereGeometry(4.6, 12, 9), mats.body, head).scale.set(1.05, 1, 0.95);
    const mz = M(new THREE_.BoxGeometry(6.5, 3.6, 4), mats.muzzle, head); mz.position.set(5, -1.2, 0);
    const ns = M(new THREE_.BoxGeometry(1.4, 1.6, 2), mats.nose, head); ns.position.set(8.3, -0.6, 0);
    for (const s of [-1, 1]) { const e = M(new THREE_.ConeGeometry(1.7, 4.6, 6), mats.dark, head); e.position.set(-0.5, 4.6, s * 2.6); e.rotation.x = s * 0.25; const ey = M(new THREE_.BoxGeometry(0.6, 1, 1), mats.nose, head); ey.position.set(3.9, 1.3, s * 1.9); }
    const col = M(new THREE_.TorusGeometry(3.6, 0.7, 6, 14), mats.collar); col.position.set(9, 20.5, 0); col.rotation.y = Math.PI / 2;
    const legs = [];
    for (const [x, z] of [[8, -3.2], [8, 3.2], [-8, -3.2], [-8, 3.2]]) { const pv = new THREE_.Group(); pv.position.set(x, 15, z); body.add(pv); const l = M(new THREE_.CapsuleGeometry(1.5, 10, 3, 6), mats.dark, pv); l.position.y = -7; const paw = M(new THREE_.BoxGeometry(3, 1.6, 2.6), mats.dark, pv); paw.position.set(0.8, -14, 0); legs.push(pv); }
    const tail = new THREE_.Group(); tail.position.set(-10, 21, 0); body.add(tail); const tl = M(new THREE_.CapsuleGeometry(1, 8, 3, 6), mats.body, tail); tl.position.set(-3, 3, 0); tl.rotation.z = 0.9;
    const sh = new THREE_.Mesh(humanGeos().shadow, new THREE_.MeshBasicMaterial({ map: lvl.shadowTex, transparent: true, depthWrite: false })); sh.position.y = 0.7; sh.scale.set(34, 1, 16); sh.renderOrder = 1; g.add(sh);
    const dummy = new THREE_.Group(); dummy.visible = false; body.add(dummy); g.scale.setScalar(1.15);
    return { g, body, head, legs, tail, legL: legs[0], legR: legs[1], armL: legs[2], armR: legs[3], gun: dummy, pager: dummy, mats, shadow: sh, dog: true, base: Object.fromEntries(Object.entries(mats).map(([k, m]) => [k, m.color.clone()])) };
  }
  // ---- animación por poses: cada articulación persigue su objetivo con suavizado ----
  const JT = {}; // objetivos reutilizados: [x, y, z] por articulación
  for (const k of ['spine', 'head', 'hipL', 'hipR', 'kneeL', 'kneeR', 'shL', 'shR', 'elL', 'elR']) JT[k] = [0, 0, 0];
  const setT = (k, x, y, z) => { const a = JT[k]; a[0] = x; a[1] = y; a[2] = z; };
  function humanPose(n, o, t, dt, armed) {
    // velocidad visual medida por el desplazamiento real (suavizada)
    const mv = o.lx == null ? 0 : Math.hypot(n.x - o.lx, n.y - o.ly) / Math.max(dt, 1e-3);
    o.lx = n.x; o.ly = n.y;
    o.spd += (Math.min(mv, 260) - o.spd) * (1 - Math.exp(-dt * 8));
    const moving = n.moving && o.spd > 8;
    const run = Math.max(0, Math.min(1, (o.spd - 105) / 70));
    const amp = moving ? Math.min(1, o.spd / 70) : 0;
    const ph = n.walk * 0.7;
    const s = Math.sin(ph), c = Math.cos(ph);
    const A = (0.42 + run * 0.32) * amp;
    const breath = Math.sin(t * 1.7 + o.seed) * 0.025;
    // caminar
    setT('hipL', 0, 0, s * A); setT('hipR', 0, 0, -s * A);
    setT('kneeL', 0, 0, -(0.08 + (0.75 + run * 0.6) * Math.max(0, c) * amp));
    setT('kneeR', 0, 0, -(0.08 + (0.75 + run * 0.6) * Math.max(0, -c) * amp));
    const aA = (0.36 + run * 0.5) * amp;
    setT('shL', 0.06, 0, -s * aA + breath); setT('shR', -0.06, 0, s * aA + breath);
    setT('elL', 0, 0, 0.22 + Math.max(0, -s) * aA * 0.9 + run * 0.9);
    setT('elR', 0, 0, 0.22 + Math.max(0, s) * aA * 0.9 + run * 0.9);
    setT('spine', 0, s * 0.07 * amp, -0.03 - run * 0.2 + breath * 0.6);
    // la cabeza mira hacia lo que le inquieta
    let hy = 0, hz = 0;
    const st = n.lastSeen && (n.state === 'combat' || n.state === 'alert') ? n.lastSeen : (n.stim && (n.state === 'investigate' || n.susp > 0.2) ? n.stim : null);
    if (st) { const rel = angDiff(n.ang, Math.atan2(st.y - n.y, st.x - n.x)); hy = -Math.max(-0.9, Math.min(0.9, rel)); }
    else if (!moving && n.type !== 'civ') hy = Math.sin(t * 0.37 + o.seed) * 0.35;
    else if (!moving) { hy = Math.sin(t * 0.29 + o.seed) * 0.25; hz = -0.08; }
    setT('head', 0, hy, hz + run * 0.15);
    o.bob = moving ? (Math.abs(c) - 1) * (1.1 + run * 1.4) * amp : 0;
    // armas: en alerta apunta con las dos manos; en patrulla, arma baja
    if (armed) {
      const aim = n.state === 'combat' || n.state === 'alert' || n.flashT > 0;
      if (aim) {
        setT('shR', 0, 0.3, 1.5); setT('elR', 0, 0, 0.12);
        setT('shL', 0, -0.62, 1.38); setT('elL', 0, 0, 0.42);
        setT('spine', 0, 0.12 + s * 0.03 * amp, -0.06 - run * 0.12);
        setT('head', 0, 0.05, 0.02);
      } else {
        setT('shR', -0.05, 0.25, 0.55); setT('elR', 0, 0, 0.85);
        setT('shL', 0.05, -0.4, 0.45 - s * aA * 0.3); setT('elL', 0, 0, 1.0);
      }
    }
    if (o.shieldArm) { setT('shL', 0, 0, 1.15); setT('elL', 0, 0, 0.75); }
    if (o.briefcase && n.briefcase) { setT('shL', 0.1, 0, -s * aA * 0.3); setT('elL', 0, 0, 0.05); }
    // estados especiales
    let by = o.bob;
    if (n.tied) {
      by = -20.5;
      setT('hipL', 0.08, 0, 1.5); setT('hipR', -0.08, 0, 1.5); setT('kneeL', 0, 0, -0.25); setT('kneeR', 0, 0, -0.25);
      setT('shL', -0.25, 0, -0.55); setT('shR', 0.25, 0, -0.55); setT('elL', 0, 0, 0.9); setT('elR', 0, 0, 0.9);
      setT('spine', 0, 0, 0.08 + breath); setT('head', 0, Math.sin(t * 0.5 + o.seed) * 0.5, -0.25);
    } else if (n.state === 'cower') {
      by = -11.5;
      setT('hipL', 0, 0, 0.3); setT('hipR', 0, 0, 0.3); setT('kneeL', 0, 0, -1.8); setT('kneeR', 0, 0, -1.8);
      setT('spine', 0, 0, -0.45 + Math.sin(t * 9) * 0.015); setT('head', 0, 0, -0.45);
      setT('shL', 0.35, 0, 2.55); setT('shR', -0.35, 0, 2.55); setT('elL', 0, 0, 1.75); setT('elR', 0, 0, 1.75);
    } else if (n.type === 'civ' && n.state === 'panic') {
      setT('shL', -0.35, 0, 2.9); setT('shR', 0.35, 0, 2.9); setT('elL', 0, 0, 0.45); setT('elR', 0, 0, 0.45);
      setT('spine', 0, 0, 0.06);
    } else if (n.type === 'civ' && n.state === 'flee' && !W.alarm && n.callT > 0) {
      setT('shR', 0, 0.35, 1.0); setT('elR', 0, 0, 2.4); setT('head', 0, 0, 0.12);
    }
    if (n.stunT > 0 && !n.down && !n.dead) {
      setT('shL', 0.2, 0, 2.2); setT('shR', -0.2, 0, 2.2); setT('elL', 0, 0, 2.0); setT('elR', 0, 0, 2.0);
      JT.spine[0] = Math.sin(t * 5) * 0.18; JT.spine[2] = -0.25; JT.head[2] = -0.3;
      setT('kneeL', 0, 0, -0.35); setT('kneeR', 0, 0, -0.35); by = -1.5;
    }
    if (n.hitT > 0) JT.spine[2] += 0.32;
    // caer: el cuerpo gira sobre los pies hasta quedar tumbado de espaldas
    const downed = n.dead || n.down;
    if (downed) {
      o.fall = Math.min(1, o.fall + dt * 2.4);
      setT('hipL', 0.15, 0, 0.12); setT('hipR', -0.12, 0, -0.05); setT('kneeL', 0, 0, -0.35); setT('kneeR', 0, 0, -0.1);
      setT('shL', 0.75, 0, 0.35); setT('shR', -0.55, 0, 0.1); setT('elL', 0, 0, 0.4); setT('elR', 0, 0, 0.7);
      setT('spine', 0, 0, 0.05); setT('head', 0.35, 0.3, 0.12);
    } else o.fall = Math.max(0, o.fall - dt * 3);
    const f = o.fall, fe = f * f * (3 - 2 * f);
    const b = o.body;
    b.rotation.set(0, 0, fe * Math.PI / 2);
    b.position.set(fe * 24, fe * 5.5 + (1 - fe) * by, 0);
    // persecución suavizada de los objetivos
    const k = 1 - Math.exp(-dt * (downed ? 9 : 13));
    for (const key in JT) { const r = o.J[key].rotation, a = JT[key]; r.x += (a[0] - r.x) * k; r.y += (a[1] - r.y) * k; r.z += (a[2] - r.z) * k; }
  }
  function npcObj(n) {
    let o = lvl.npc.get(n); if (o) return o;
    if (n.type === 'dog') {
      o = makeDog(n.pal || PAL.dog);
      const gm = new THREE_.MeshBasicMaterial({ color: 0xffaa3c, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false });
      const ghost = new THREE_.Mesh(new THREE_.CapsuleGeometry(6, 18, 3, 8), gm); ghost.rotation.z = Math.PI / 2; ghost.position.y = 18; ghost.renderOrder = 5; o.ghost = ghost; o.g.add(ghost);
      o.flash = new THREE_.Group(); o.mf = new THREE_.Group();
      scene.add(o.g); lvl.npc.set(n, o); return o;
    }
    o = makeHuman(n.pal || PAL.guard, n.type === 'heavy', n.type === 'swat' || n.type === 'heavy');
    if (n.type === 'shield') {
      const sg = new THREE_.Group(); sg.position.set(14, 0, -2); o.body.add(sg);
      const pl = new THREE_.Mesh(new THREE_.BoxGeometry(2.2, 46, 24), new THREE_.MeshLambertMaterial({ color: 0x1a2438 })); pl.position.y = 33; sg.add(pl);
      const vp = new THREE_.Mesh(new THREE_.BoxGeometry(2.4, 8, 14), new THREE_.MeshLambertMaterial({ color: 0x8fb4e8, transparent: true, opacity: 0.6 })); vp.position.y = 46; sg.add(vp);
      const st = new THREE_.Mesh(new THREE_.BoxGeometry(2.5, 3, 24.2), new THREE_.MeshBasicMaterial({ color: new THREE_.Color(0.9, 0.95, 1.3) })); st.position.y = 30; sg.add(st);
      o.shield = sg; o.shieldArm = true;
    }
    if (n.vip) { const bc = new THREE_.Mesh(new THREE_.BoxGeometry(12, 9, 3.5), new THREE_.MeshLambertMaterial({ color: 0x5a3a1e })); bc.position.set(0.4, -18, 0); o.J.elL.add(bc); o.briefcase = bc; }
    if (n.undercover || n.agent) { const ep = new THREE_.Mesh(new THREE_.SphereGeometry(1.3, 6, 5), new THREE_.MeshLambertMaterial({ color: 0x15161a })); ep.position.set(-0.3, 5.8, -6.4); o.head.add(ep); const cord = new THREE_.Mesh(new THREE_.CylinderGeometry(0.3, 0.3, 8, 4), new THREE_.MeshBasicMaterial({ color: 0x15161a })); cord.position.set(-1, 24, -6); o.spine.add(cord); }
    o.flash = flashCone(); o.flash.position.set(8, 13, 7); o.flash.visible = false; o.spine.add(o.flash);
    o.mf = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: new THREE_.Color(2.2, 1.6, 0.8), transparent: true, depthWrite: false, blending: THREE_.AdditiveBlending })); o.mf.scale.set(22, 22, 1); o.mf.position.set(o.gun.userData.tip + 4, 1.4, 0); o.mf.visible = false; o.gun.add(o.mf);
    // silueta a través de las paredes para los marcados
    const gm = new THREE_.MeshBasicMaterial({ color: 0xffaa3c, transparent: true, opacity: 0.45, depthTest: false, depthWrite: false });
    const ghost = new THREE_.Group(); const gb = new THREE_.Mesh(new THREE_.CylinderGeometry(9, 8, 52, 10), gm); gb.position.y = 28; ghost.add(gb); const gh = new THREE_.Mesh(new THREE_.SphereGeometry(7.5, 10, 8), gm); gh.position.y = 61; ghost.add(gh); ghost.renderOrder = 5; gb.renderOrder = gh.renderOrder = 5;
    o.ghost = ghost; o.g.add(ghost);
    scene.add(o.g); lvl.npc.set(n, o); return o;
  }
  function updDog(n, o, t, P) {
    o.g.position.set(n.x, 0, n.y); o.g.rotation.y = -n.ang;
    const b = o.body; b.position.set(0, 0, 0); b.rotation.set(0, 0, 0);
    const sw = n.moving ? Math.sin(n.walk * 1.3) * 0.7 : 0;
    o.legs[0].rotation.z = sw; o.legs[3].rotation.z = sw; o.legs[1].rotation.z = -sw; o.legs[2].rotation.z = -sw;
    const agit = n.state === 'bark' || n.state === 'combat' || n.state === 'growl';
    o.head.rotation.set(0, 0, agit ? 0.15 + (n.state === 'bark' ? Math.abs(Math.sin(t * 9)) * 0.2 : 0) : n.state === 'distract' ? -0.5 : Math.sin(t * 1.5) * 0.08);
    o.tail.rotation.set(agit ? 0 : Math.sin(t * (n.state === 'patrol' ? 10 : 3)) * 0.6, 0, agit ? 0.5 : -0.2);
    if (n.down) { b.rotation.x = Math.PI / 2; b.position.y = 6; o.legs.forEach(l => l.rotation.z = 0.4); o.head.rotation.z = -0.2; }
    if (n.stunT > 0) b.rotation.x = Math.sin(t * 6) * 0.2;
    const v = lightAt(n.x, n.y); lightRGB(v, tmpC); const hit = n.hitT > 0 ? 1 : 0;
    for (const k in o.mats) { const m = o.mats[k]; m.color.copy(o.base[k]); m.color.r = m.color.r * tmpC[0] + hit; m.color.g = m.color.g * tmpC[1] + hit; m.color.b = m.color.b * tmpC[2] + hit; }
    o.shadow.scale.set(n.down ? 30 : 34, 1, n.down ? 26 : 16);
    o.ghost.visible = n.markT > 0 && !n.down && !n.vis;
  }
  function updNPC(n, o, t, P) {
    const far = dist(n.x, n.y, P.x, P.y) > 1500;
    const hide = n.gone || n.carried || n.hidden || far;
    o.g.visible = !hide; if (hide) { o.lx = null; return; }
    if (o.dog) return updDog(n, o, t, P);
    const dt = o.lt == null ? 1 / 60 : Math.min(0.1, Math.max(0, t - o.lt)); o.lt = t;
    if (o.briefcase) o.briefcase.visible = !!n.briefcase && !n.down;
    if (o.shield) { const up = !(n.stunT > 0) && !n.down && !n.dead; o.shield.visible = !n.down && !n.dead; o.shield.rotation.set(up ? 0 : 0.2, up ? 0 : 1.1, up ? 0 : -0.5); }
    // giro suavizado: el cuerpo no salta de golpe a la nueva dirección
    if (o.yaw == null) o.yaw = n.ang; else o.yaw += angDiff(o.yaw, n.ang) * (1 - Math.exp(-dt * 11));
    o.g.position.set(n.x, 0, n.y); o.g.rotation.y = -o.yaw;
    const armed = !n.down && !n.dead && !n.tied && n.type !== 'civ' && (n.state === 'alert' || n.state === 'combat' || n.type !== 'guard');
    o.gun.visible = armed;
    humanPose(n, o, t, dt, armed);
    // color según la luz del lugar (y destello al recibir un impacto)
    const v = lightAt(n.x, n.y); lightRGB(Math.max(v, hasFlashlight(n) ? 0.35 : 0), tmpC);
    const hit = n.hitT > 0 ? 0.9 : 0;
    o.mat.color.setRGB(tmpC[0], tmpC[1], tmpC[2]); o.mat.emissive.setRGB(hit, hit * 0.9, hit * 0.85);
    if (armed) o.gun.userData.mat.color.setRGB(tmpC[0], tmpC[1], tmpC[2]);
    o.pager.visible = !!(n.pager && n.pager.active) && Math.sin(t * 12) > 0;
    o.flash.visible = hasFlashlight(n) && !n.down;
    o.mf.visible = n.flashT > 0 && armed; if (o.mf.visible) o.mf.material.rotation = Math.random() * TAU;
    const fe = o.fall;
    o.shadow.scale.set(30 + fe * 34, 1, 30); o.shadow.position.x = -7 * fe;
    o.ghost.visible = n.markT > 0 && !n.down && !n.dead && !n.vis;
    if (n.dead && !o.blood && o.fall >= 1) { const bl = new THREE_.Mesh(new THREE_.CircleGeometry(16, 20), new THREE_.MeshBasicMaterial({ color: 0x5a0a10, transparent: true, opacity: 0.85, depthWrite: false })); bl.rotation.x = -Math.PI / 2; bl.position.set(n.x - Math.cos(o.yaw) * 16, 0.5, n.y - Math.sin(o.yaw) * 16); bl.scale.setScalar(0.3); scene.add(bl); o.blood = bl; }
    if (o.blood && o.blood.scale.x < 1.15) o.blood.scale.setScalar(Math.min(1.15, o.blood.scale.x + dt * 0.25));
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

  // ---------- arma en primera persona (escena aparte, con su propia luz, dibujada encima del mundo) ----------
  let vmScene = null, vmCam = null, vmLights = null;
  function makeViewModel() {
    vmScene = new THREE_.Scene(); vmCam = new THREE_.PerspectiveCamera(62, 1, 0.5, 200); vmScene.add(vmCam);
    const amb = new THREE_.HemisphereLight(0xdfe8ff, 0x2a2420, 1.6), key = new THREE_.DirectionalLight(0xfff2e0, 2.2), fill = new THREE_.PointLight(0xffc070, 0, 40, 1.5);
    key.position.set(1.2, 2, 1.5); fill.position.set(0.5, 0.6, -4); vmScene.add(amb, key); vmCam.add(fill); vmLights = { amb, key, fill };
    const g = new THREE_.Group(); vmCam.add(g);
    const ph = (c, sh = 40, o = {}) => new THREE_.MeshPhongMaterial({ color: c, shininess: sh, specular: 0x555a66, fog: false, ...o });
    const parts = {};
    const add = (k, geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const me = new THREE_.Mesh(geo, m); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); g.add(me); (parts[k] = parts[k] || []).push(me); return me; };
    const Bx = (w, h, d) => new THREE_.BoxGeometry(w, h, d), Cy = (r, l, n = 12) => new THREE_.CylinderGeometry(r, r, l, n);
    const steel = ph(0x3a3f48, 70), steel2 = ph(0x525865, 90), poly = ph(0x1d1f24, 12), wood = ph(0x6b4428, 25), tan = ph(0x8a7656, 18), glass = ph(0x3b7fd0, 120, { emissive: 0x0d2a55 });
    const glow = new THREE_.MeshBasicMaterial({ color: 0x4cff8a, fog: false });
    const RX = Math.PI / 2;
    // pistola
    add('pistola', Bx(2.2, 2.3, 9.5), steel2, 0, 0.7, -3.2); add('pistola', Bx(2, 1.4, 8), poly, 0, -0.9, -2.8);
    add('pistola', Bx(2, 5, 2.8), poly, 0, -3.2, 0.9, -0.22); add('pistola', Bx(0.35, 0.6, 0.35), glow, 0, 2.05, -7.4); add('pistola', Bx(1.8, 0.8, 0.7), steel, 0, 2.1, 1.2);
    add('pistola', Cy(0.55, 1.2), steel, 0, 0.6, -8.1, RX); add('pistola', Bx(0.5, 1.6, 2.6), steel, 0, -2.2, -2.2);
    for (let k = 0; k < 4; k++) add('pistola', Bx(2.3, 0.35, 0.3), steel, 0, 1.25, -0.2 - k * 0.7);
    // subfusil
    add('subfusil', Bx(2.8, 3.4, 12), steel, 0, 0, -4); add('subfusil', Bx(2.2, 1, 11), steel2, 0, 2.1, -4.2);
    add('subfusil', Bx(1.8, 6, 2.4), poly, 0, -4.2, -6.2, 0.18); add('subfusil', Bx(2.1, 4.4, 2.6), poly, 0, -3, 1.2, -0.25);
    add('subfusil', Cy(0.7, 6), steel2, 0, 0.3, -12.5, RX); add('subfusil', Bx(1, 1, 8), poly, 0, -0.6, 6); add('subfusil', Bx(2, 3.4, 1), poly, 0, -1.2, 10);
    add('subfusil', Bx(0.35, 0.6, 0.35), glow, 0, 2.8, -9.6); add('subfusil', Bx(1.6, 1.2, 1.6), steel2, 0, 2.9, -0.5);
    // escopeta
    add('escopeta', Cy(0.95, 24), steel2, 0, 0.9, -10, RX); add('escopeta', Cy(0.8, 18), steel, 0, -1.1, -7, RX);
    add('escopeta', Bx(2.6, 2.8, 7), wood, 0, -1.1, -9.5); for (let k = 0; k < 5; k++) add('escopeta', Bx(2.7, 0.3, 0.5), ph(0x4a2e1a, 10), 0, -1.1, -7 - k * 1.2);
    add('escopeta', Bx(2.8, 3.6, 8), steel, 0, -0.2, 0); add('escopeta', Bx(2.6, 4, 9), wood, 0, -1.8, 7.5, 0.18); add('escopeta', Bx(0.6, 0.7, 0.6), ph(0xf2c14e, 80), 0, 2, -21.5);
    // fusil
    add('fusil', Bx(2.8, 3.6, 13), steel, 0, 0, -3); add('fusil', Bx(3, 3.2, 9), tan, 0, 0, -12); add('fusil', Cy(0.75, 9), steel2, 0, 0.3, -20, RX);
    add('fusil', Bx(1.9, 6.4, 2.6), steel2, 0, -4.4, -4.8, 0.3); add('fusil', Bx(2.1, 4.6, 2.6), poly, 0, -3, 2.2, -0.25); add('fusil', Bx(2.4, 4, 9), tan, 0, -0.8, 8.5);
    add('fusil', Cy(1.05, 10, 14), poly, 0, 3.4, -4, RX); add('fusil', Cy(1.3, 1.6, 14), poly, 0, 3.4, -9.2, RX); add('fusil', Cy(1.05, 0.3, 14), glass, 0, 3.4, -10.05, RX); add('fusil', Cy(1.3, 1.4, 14), poly, 0, 3.4, 1.4, RX);
    add('fusil', Bx(1.2, 1.6, 1.2), steel, 0, 2.3, -6); add('fusil', Bx(1.2, 1.6, 1.2), steel, 0, 2.3, -2);
    add('sil', Cy(1.2, 8, 14), ph(0x22252b, 30), 0, 0.5, -12, RX);
    // brazos: guantes tácticos y mangas de chaqueta
    const glove = ph(0x30333b, 18), sleeve = ph(0x3d4558, 8), cuff = ph(0x181a1f, 8);
    const arm = (x, y, z, rx, ry, rz, hand) => {
      const a = new THREE_.Group(); a.position.set(x, y, z); a.rotation.set(rx, ry, rz); g.add(a); (parts.arm = parts.arm || []).push(a);
      const fore = new THREE_.Mesh(new THREE_.CapsuleGeometry(1.8, 11, 4, 10), sleeve); fore.rotation.x = RX; fore.position.z = 7; a.add(fore);
      const cf = new THREE_.Mesh(Cy(1.9, 1.6, 12), cuff); cf.rotation.x = RX; cf.position.z = 1.2; a.add(cf);
      const palm = new THREE_.Mesh(Bx(2.6, 2.4, 3.4), glove); palm.position.z = -1.2; a.add(palm);
      for (let k = 0; k < 4; k++) { const f = new THREE_.Mesh(new THREE_.CapsuleGeometry(0.42, 1.6, 2, 6), glove); f.position.set(hand * (1.05 - k * 0.0), 1 - k * 0.65, -3.2); f.rotation.set(RX, 0, 0); a.add(f); }
      const th = new THREE_.Mesh(new THREE_.CapsuleGeometry(0.5, 1.8, 2, 6), glove); th.position.set(-hand * 1.2, 0.8, -2.4); th.rotation.set(RX, 0, hand * 0.6); a.add(th);
      return a;
    };
    parts.armR = arm(0.2, -3.4, 1.4, 0.5, 0, 0, 1); parts.armL = arm(-2.6, -1.8, -5.5, 0.12, -0.5, 0.2, -1);
    // bolsa y cuerpo cargados
    const bag = new THREE_.Group(); const bb = new THREE_.Mesh(new THREE_.CapsuleGeometry(4.2, 5, 4, 10), ph(0x2b2a2f, 6)); bb.rotation.z = RX; bag.add(bb); const strap = new THREE_.Mesh(Bx(2, 9.4, 9.4), ph(0xf2c14e, 30)); bag.add(strap); bag.position.set(-10, -9, -15); bag.rotation.set(0.2, 0.4, 0); g.add(bag); parts.bag = bag; parts.strap = strap;
    const carry = new THREE_.Group(); const cbm = ph(0x2c4f86, 10); const cb = new THREE_.Mesh(new THREE_.CapsuleGeometry(4.5, 18, 4, 10), cbm); cb.rotation.x = RX; carry.add(cb); const cl = new THREE_.Mesh(new THREE_.CapsuleGeometry(2.8, 12, 4, 8), ph(0x1a2333, 10)); cl.rotation.x = RX; cl.position.set(0, -2, 18); carry.add(cl); carry.position.set(9, -6, -12); carry.rotation.set(0.2, 0.5, 0.15); g.add(carry); parts.carry = carry; parts.carryMat = cbm;
    const flash = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: glowTex(), color: 0xffc070, transparent: true, depthWrite: false, blending: THREE_.AdditiveBlending, fog: false })); flash.scale.set(12, 12, 1); g.add(flash); parts.flash = flash;
    const star = new THREE_.Mesh(new THREE_.PlaneGeometry(9, 2.2), new THREE_.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, blending: THREE_.AdditiveBlending, depthWrite: false, fog: false, side: THREE_.DoubleSide })); flash.add(star); parts.star = star;
    g.scale.setScalar(0.24);
    return { g, parts, recoil: 0, sway: { x: 0, y: 0 }, lastAng: null, lastPitch: 0 };
  }
  function updViewModel(P, dt) {
    const vm = lvl.vm, pr = vm.parts, wid = P.wid || 'pistola', armed = P.masked && !P.carry;
    vm.g.visible = armed || !!P.bag || !!P.carry;
    for (const k of ['pistola', 'subfusil', 'escopeta', 'fusil']) for (const m of pr[k] || []) m.visible = armed && k === wid;
    for (const m of pr.sil) m.visible = armed && !!P.silenced; for (const m of pr.arm) m.visible = armed;
    const len = { pistola: -8.6, subfusil: -15.4, escopeta: -22, fusil: -24.4 }[wid] || -9;
    pr.sil[0].position.z = len - 3.6; pr.sil[0].position.y = wid === 'pistola' ? 0.6 : 0.3;
    // mano izquierda: sujeta el guardamanos (o se queda junto a la pistola)
    const lz = { pistola: -1.5, subfusil: -7, escopeta: -9.5, fusil: -12 }[wid] || -2;
    if (wid === 'pistola') { pr.armL.position.set(-1.5, -3.9, 0.4); pr.armL.rotation.set(0.75, -0.2, 0.5); } else { pr.armL.position.set(-1.4, -2.4, lz); pr.armL.rotation.set(0.62, -0.12, 0.3); }
    pr.bag.visible = !!P.bag; if (P.bag) pr.strap.material.color.set((LOOT_TYPES[P.bag.type] || {}).color || '#f2c14e');
    pr.carry.visible = !!P.carry; if (P.carry && P.carry.pal) pr.carryMat.color.set(P.carry.pal.body);
    if (P.flashT > 0 && P.fireT > P.weapon.rate * 0.7) vm.recoil = 1;
    vm.recoil = Math.max(0, vm.recoil - dt * 9);
    // inercia al girar
    if (vm.lastAng != null) { const da = angDiff(vm.lastAng, P.ang), dp = st.pitch - vm.lastPitch; vm.sway.x = clamp(lerp(vm.sway.x, -da * 6, Math.min(1, dt * 12)), -1.2, 1.2); vm.sway.y = clamp(lerp(vm.sway.y, dp * 6, Math.min(1, dt * 12)), -1, 1); }
    vm.lastAng = P.ang; vm.lastPitch = st.pitch;
    const bob = P.moving ? Math.sin(P.walk * 0.9) : 0, bobA = P.sprint ? 1.6 : 0.7, idle = Math.sin(W.t * 1.6) * 0.06;
    const rl = P.reloadT > 0 ? Math.sin(clamp(1 - P.reloadT / P.weapon.reload, 0, 1) * Math.PI) : 0;
    const kick = vm.recoil * ({ escopeta: 1.8, fusil: 0.9, subfusil: 0.6, pistola: 1 }[wid] || 1);
    vm.g.position.set(2.7 + bob * 0.18 * bobA + vm.sway.x * 0.5, -2.7 - Math.abs(bob) * 0.22 * bobA - rl * 1.5 + idle + (P.sprint ? -0.6 : 0) - vm.sway.y * 0.4, -7 + kick * 0.7);
    vm.g.rotation.set(kick * 0.14 - rl * 0.7 + (P.sprint ? -0.25 : 0) + vm.sway.y * 0.08, (P.sprint ? 0.35 : 0.05) + vm.sway.x * 0.1, rl * 0.3 + vm.sway.x * 0.06);
    const fl = armed && P.flashT > 0 && !P.silenced;
    pr.flash.visible = fl; pr.flash.position.set(0, wid === 'fusil' ? 0.3 : 0.6, len - 2.5); if (fl) { pr.star.rotation.z = Math.random() * Math.PI; pr.flash.material.rotation = Math.random() * TAU; }
    // luz del lugar sobre las manos
    const v = lightAt(P.x, P.y); lightRGB(v, tmpC); const k = 0.35 + 0.75 * Math.pow(clamp(v, 0, 1), 0.8);
    vmLights.amb.intensity = 1.5 * k; vmLights.key.intensity = 2.1 * k; vmLights.amb.color.setRGB(tmpC[0] * 0.8 + 0.2, tmpC[1] * 0.8 + 0.2, tmpC[2] * 0.8 + 0.2);
    vmLights.fill.intensity = fl ? 60 : 0;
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
    const P = W.player, t = W.t, dt = Math.min(0.05, W._fpDt || 0.016), L = W.L;
    if (lvl.power !== W.power) { lvl.power = W.power; fillLightmap(); for (const g of lvl.recolor) recolor(g); }
    // cámara
    st.eye = lerp(st.eye, P.crouch ? EYE_C : EYE, Math.min(1, dt * 10));
    // balanceo de la cabeza: sube y baja con cada paso y se mece de lado a lado cada dos
    const spdN = clamp(Math.hypot(P.vx || 0, P.vy || 0) / 140, 0, 1.6);
    st.bobAmp = lerp(st.bobAmp || 0, P.moving ? spdN : 0, Math.min(1, dt * 8));
    const bph = P.walk * 0.62, bk = P.crouch ? 0.6 : 1;
    const bob = (Math.abs(Math.sin(bph)) - 0.5) * 2.4 * st.bobAmp * bk;
    const side = Math.cos(bph) * 1.3 * st.bobAmp * bk;
    const shOn = W.shake && !(W.profile.settings && W.profile.settings.shake === false), sh = shOn ? W.shake * 0.25 : 0;
    const rx = -Math.sin(P.ang), ry = Math.cos(P.ang); // vector a la derecha
    const ex = P.x + rx * side + (Math.random() * 2 - 1) * sh, ey = st.eye + bob + (Math.random() * 2 - 1) * sh * 0.5, ez = P.y + ry * side + (Math.random() * 2 - 1) * sh;
    cam.position.set(ex, ey, ez);
    const zoom = W.sniperMode ? 3.2 : 1; st.fovZoom = lerp(st.fovZoom, zoom, Math.min(1, dt * 10));
    const aspect = innerWidth / innerHeight; const hf = (Input.touchMode ? 98 : 96) * Math.PI / 180;
    st.sprintK = lerp(st.sprintK || 0, P.sprint && P.moving ? 1 : 0, Math.min(1, dt * 5));
    cam.fov = (clamp(2 * Math.atan(Math.tan(hf / 2) / aspect) * 180 / Math.PI, 58, 100) + st.sprintK * 5) / st.fovZoom; cam.aspect = aspect; cam.updateProjectionMatrix();
    const pitch = st.pitch, ca = Math.cos(P.ang), sa = Math.sin(P.ang), cp = Math.cos(pitch);
    cam.lookAt(ex + ca * cp, ey + Math.sin(pitch), ez + sa * cp);
    // inclinación lateral al desplazarse de lado o girar rápido
    const strafe = ((P.vx || 0) * rx + (P.vy || 0) * ry) / 140;
    const turn = st.lastAng == null ? 0 : angDiff(st.lastAng, P.ang) / Math.max(dt, 1e-3); st.lastAng = P.ang;
    st.roll = lerp(st.roll || 0, clamp(-strafe * 0.018 - turn * 0.004, -0.04, 0.04) + Math.cos(bph) * 0.004 * st.bobAmp, Math.min(1, dt * 6));
    if (!(W.profile.settings && W.profile.settings.shake === false)) cam.rotateZ(st.roll);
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
        updCone(n, n.x, n.y, n.ang, n.type === 'dog' ? TAU - 0.02 : n.state === 'combat' ? 0.0001 : 2.0, n.type === 'dog' ? (P.crouch ? 62 : 105) : npcRange(n) * (W.L.night ? 0.75 : 1), red ? [1, 0.23, 0.3] : n.susp > 0.05 ? [1, 0.6, 0.18] : [1, 0.85, 0.5], 0.22 + n.susp * 0.25);
      }
      const off = camsDisabled();
      for (const c of W.cams) if (c.seen && !c.dead && !off && dist(c.x, c.y, P.x, P.y) < 900) updCone(c, c.x, c.y, c.ang, CAM_FOV, camRange(c), c.susp > 0.05 ? [1, 0.3, 0.3] : [0.45, 0.78, 1], 0.2 + c.susp * 0.3);
    }
    // cámaras
    const off = camsDisabled();
    for (const o of lvl.cams) { o.g.rotation.y = -o.c.ang; o.g.rotation.z = o.c.dead ? -0.6 : -0.25; o.led.material.color.set(o.c.dead ? 0x222222 : off ? 0x3be1ff : (Math.sin(t * 5) > 0 ? 0xff3b4e : 0x550a12)); o.body.material.color.set(o.c.dead ? 0x3a3a3a : 0xd8dde6); }
    // láseres
    for (const o of lvl.lasers) { const l = o.l, len = l.x1 - l.x0; o.g.position.set((l.x0 + l.x1) / 2, 0, l.y); o.g.children.forEach(b => b.scale.x = len); o.m.opacity = l.active ? 0.75 + 0.25 * Math.sin(t * 40 + l.x0) : 0.06; }
    // luces de techo (apagón)
    const alarmOn = W.alarm && Math.sin(t * 5) > 0;
    for (const lp of lvl.lamps) { const on = lp.l.on && W.power; if (on) { lp.m.material.color.copy(lp.col); if (alarmOn) lp.m.material.color.setRGB(2.6, 0.35, 0.35); } else lp.m.material.color.set(0x2a2a2a); lp.sp.visible = on; lp.sp.material.color.set(alarmOn ? 0xff3040 : lp.l.col); lp.pool.visible = on; if (lp.beam) lp.beam.visible = on; }
    for (const sc of lvl.screens) sc.m.material.color.setScalar(W.power || sc.p.kind === 'server' ? 1.25 : 0.12);
    lvl.sky.position.copy(cam.position);
    if (lvl.winVer !== W.winVer) { lvl.winVer = W.winVer; for (const w of lvl.wins) { const b = W.L.winBroken[w.i] > 0; w.m.visible = !b; w.b.visible = b; } }
    if (lvl.posts) for (const g of lvl.posts) g.visible = dist(g.position.x, g.position.z, P.x, P.y) > 30;
    // policía
    const pol = W.police && W.police.phase !== 'none' && W.police.phase !== 'waiting';
    for (const pc of lvl.police) { pc.g.visible = pol; if (pol) { const on = Math.sin(t * 12) > 0; pc.red.material.color.set(on ? 0xff3040 : 0x400008); pc.blue.material.color.set(on ? 0x000820 : 0x3070ff); pc.gr.visible = on; pc.gb.visible = !on; } }
    // munición en el suelo
    // maletín de la entrega
    if (W.delivery && !lvl.deliv) { const gr = new THREE_.Group(); const bx = new THREE_.Mesh(new THREE_.BoxGeometry(14, 10, 4.5), new THREE_.MeshLambertMaterial({ color: 0x5a3a1e })); bx.position.y = 5; gr.add(bx); const hd = new THREE_.Mesh(new THREE_.BoxGeometry(5, 2, 1.5), new THREE_.MeshBasicMaterial({ color: new THREE_.Color(1.4, 1.1, 0.4) })); hd.position.y = 11; gr.add(hd); const gw = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: 0x6fdc8c, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE_.AdditiveBlending })); gw.scale.set(34, 34, 1); gw.position.y = 7; gr.add(gw); scene.add(gr); lvl.deliv = gr; }
    if (lvl.deliv) { if (!W.delivery) { scene.remove(lvl.deliv); lvl.deliv = null; } else { lvl.deliv.position.set(W.delivery.x, 0, W.delivery.y); lvl.deliv.rotation.y = t * 0.8; } }
    if (!lvl.grens) lvl.grens = new Map();
    for (const [g, m] of lvl.grens) if (!W.grenades.includes(g)) { scene.remove(m); lvl.grens.delete(g); }
    for (const g of W.grenades) { let m = lvl.grens.get(g); if (!m) { m = new THREE_.Group(); const b = new THREE_.Mesh(new THREE_.CylinderGeometry(2.6, 2.6, 8, 10), new THREE_.MeshLambertMaterial({ color: 0x2f3a44 })); b.rotation.z = Math.PI / 2; m.add(b); const c = new THREE_.Mesh(new THREE_.BoxGeometry(2, 3, 3), new THREE_.MeshBasicMaterial({ color: 0xaab4c0 })); c.position.set(4.5, 0, 0); m.add(c); const gw = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: new THREE_.Color(1.6, 1.5, 1.1), transparent: true, depthWrite: false, blending: THREE_.AdditiveBlending })); gw.scale.set(26, 26, 1); m.add(gw); m.userData.gw = gw; scene.add(m); lvl.grens.set(g, m); m.userData.led = c; }
      m.userData.gw.material.opacity = 0.45 + 0.35 * Math.sin(t * 22); m.userData.gw.scale.setScalar(g.fuse < 0.5 ? 40 : 26); m.position.set(g.x, g.z + 2.6, g.y); m.rotation.y = g.spin; m.userData.led.material.color.setRGB(...(g.fuse < 0.5 && Math.floor(g.fuse * 16) % 2 === 0 ? [3, 3, 3] : [0.67, 0.7, 0.75])); }
    for (const [k, m] of lvl.pickups) if (!W.pickups.includes(k)) { scene.remove(m); lvl.pickups.delete(k); }
    for (const k of W.pickups) { let m = lvl.pickups.get(k); if (!m) { m = new THREE_.Group(); const bx = new THREE_.Mesh(new THREE_.BoxGeometry(12, 7, 8), new THREE_.MeshLambertMaterial({ color: 0x3d4a2f })); bx.position.y = 3.5; m.add(bx); const st_ = new THREE_.Mesh(new THREE_.BoxGeometry(12.2, 1.6, 8.2), new THREE_.MeshBasicMaterial({ color: new THREE_.Color(1.6, 1.2, 0.35) })); st_.position.y = 5; m.add(st_); const gl_ = new THREE_.Sprite(new THREE_.SpriteMaterial({ map: lvl.glowTex, color: 0xf2c14e, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE_.AdditiveBlending })); gl_.scale.set(30, 30, 1); gl_.position.y = 6; m.add(gl_); scene.add(m); lvl.pickups.set(k, m); } m.position.set(k.x, 0, k.y); m.rotation.y = t * 1.2; }
    // bolsas lanzadas
    for (const [b, m] of lvl.bags) if (!W.bags.includes(b)) { scene.remove(m); lvl.bags.delete(b); }
    for (const b of W.bags) { let m = lvl.bags.get(b); if (!m) { m = new THREE_.Group(); const bb = new THREE_.Mesh(new THREE_.CapsuleGeometry(6, 8, 4, 10), new THREE_.MeshLambertMaterial({ color: 0x2b2a2f })); bb.rotation.z = Math.PI / 2; m.add(bb); const sh_ = new THREE_.Mesh(HG.shadow || HGP(), new THREE_.MeshBasicMaterial({ map: lvl.shadowTex, transparent: true, depthWrite: false })); sh_.scale.set(28, 1, 20); sh_.position.y = -5.4; m.add(sh_); const s = new THREE_.Mesh(new THREE_.BoxGeometry(3, 12.4, 12.4), new THREE_.MeshLambertMaterial({ color: (LOOT_TYPES[b.type] || {}).color || '#f2c14e' })); m.add(s); scene.add(m); lvl.bags.set(b, m); } m.position.set(b.x, 6 + (b.z || 0), b.y); m.rotation.y = -(b.rot || 0); m.children[1].position.y = -5.4 - (b.z || 0); }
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
      for (const q of W.particles) { if (k >= N) break; const a = clamp(q.life / q.max, 0, 1); const h = q.h != null ? q.h + (q.type === 'smoke' ? (1 - a) * 20 : 0) : q.type === 'smoke' ? 30 + (1 - a) * 40 : q.type === 'spark' ? 38 : q.type === 'shell' ? 3 + a * 20 : q.type === 'bill' ? 10 + a * 30 : q.type === 'blood' ? 30 * a : 20 + a * 12; pos[k * 3] = q.x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = q.y; c.set(q.col || '#fff'); const f = q.type === 'smoke' ? a * 0.5 : a; col[k * 3] = c.r * f; col[k * 3 + 1] = c.g * f; col[k * 3 + 2] = c.b * f; k++; }
      for (let i = k; i < Math.min(N, lvl.lastParts || N); i++) { pos[i * 3 + 1] = -999; }
      lvl.lastParts = k; g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.setDrawRange(0, Math.max(k, 1));
    }
    // agujeros de bala
    lvl.holes.forEach((m, k) => { const im = W.impacts[k]; m.visible = !!im; if (!im) return; m.position.set(im.x + im.nx * 0.4, im.h, im.y + im.ny * 0.4); if (im.up) m.rotation.set(-Math.PI / 2 * im.up, 0, 0); else m.rotation.set(0, Math.atan2(im.nx, im.ny), 0); });
    // trazadoras
    {
      const g = lvl.tracers.geometry, pos = g.attributes.position.array; let k = 0;
      for (const tr of W.tracers) { if (k >= 200) break; const own = dist(tr.x0, tr.y0, P.x, P.y) < 40; pos[k * 6] = own ? P.x + Math.cos(P.ang) * 18 + Math.cos(P.ang + 1.57) * 5 : tr.x0; pos[k * 6 + 1] = own ? st.eye - 7 : 40; pos[k * 6 + 2] = own ? P.y + Math.sin(P.ang) * 18 + Math.sin(P.ang + 1.57) * 5 : tr.y0; if (!own && tr.h0 != null) pos[k * 6 + 1] = tr.h0; pos[k * 6 + 3] = tr.x1; pos[k * 6 + 4] = tr.h1 != null ? tr.h1 : 38; pos[k * 6 + 5] = tr.y1; k++; }
      g.setDrawRange(0, k * 2); g.attributes.position.needsUpdate = true;
    }
    lvl.vanZone.material.opacity = 0.1 + 0.06 * Math.sin(t * 3);
    updViewModel(P, dt);
    // fotograma: mundo + arma encima (con su propia profundidad) + posprocesado
    if (st.gfx !== gfxLevel()) { st.gfx = gfxLevel(); sizeIt(); }
    if (!post && st.gfx > 0) { try { post = makePost(); } catch (e) { console.warn('posprocesado no disponible', e); st.gfx = 0; } }
    vmCam.aspect = aspect; vmCam.fov = clamp(2 * Math.atan(Math.tan(64 * Math.PI / 360) / Math.min(aspect, 1.9) * 1.6) * 180 / Math.PI, 50, 80); vmCam.updateProjectionMatrix();
    R.autoClear = false;
    R.setRenderTarget(post ? post.main : null); R.clear();
    R.render(scene, cam);
    if (lvl.vm.g.visible && !W.sniperMode) { R.clearDepth(); R.render(vmScene, vmCam); }
    if (post) {
      const u = post.comp.uniforms, n = L.night;
      u.time.value = t; u.ca.value = Math.min(0.05, (W.hurtFlash || 0) * 0.035 + (P.hp < 35 ? 0.006 : 0));
      u.alarm.value = W.alarm ? 0.05 + 0.05 * Math.sin(t * 5) : 0;
      u.grade.value.set(n ? 0.94 : 1.03, n ? 0.98 : 1.0, n ? 1.08 : 0.95);
      let fl = 0; for (const f of W.flashes) { const d = dist(f.x, f.y, P.x, P.y); if (d < f.r * 3) fl = Math.max(fl, (f.t / f.max) * (1 - d / (f.r * 3))); }
      u.expo.value = 1 + fl * 0.18; u.vig.value = W.sniperMode ? 0 : n ? 0.42 : 0.3; u.grain.value = n ? 0.016 : 0.01;
      u.res.value.set(post.main.width, post.main.height);
      post.run();
    }
    R.setRenderTarget(null);
    return true;
  }
  function hide() { if (cvs) cvs.style.display = 'none'; }

  // ---------- ratón: bloqueo del puntero ----------
  function lock() {
    if (Input.touchMode || st.lockFailed || !cvs) return;
    const el = document.getElementById('game');
    if (!el.requestPointerLock) { st.lockFailed = true; return; }
    try { const r = el.requestPointerLock(); if (r && r.catch) r.catch(() => { if (!st.wasLocked) st.lockFailed = true; }); } catch (e) { if (!st.wasLocked) st.lockFailed = true; }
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
