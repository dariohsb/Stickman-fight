'use strict';
// ===== Núcleo: constantes, utilidades, RNG y entrada =====
const T = 32, TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function fmt$(v) { const s = Math.round(Math.abs(v)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.'); return (v < 0 ? '-$' : '$') + s; }
function fmtTime(s) { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }

function RNG(seed) {
  let s = (seed >>> 0) || 0x9e3779b9;
  const r = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  r.int = (a, b) => a + Math.floor(r() * (b - a + 1));
  r.range = (a, b) => a + r() * (b - a);
  r.pick = arr => arr[Math.floor(r() * arr.length)];
  r.chance = p => r() < p;
  r.shuffle = arr => { for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; } return arr; };
  return r;
}
const rnd = RNG((Date.now() ^ (Math.random() * 1e9)) >>> 0);

// distancia de punto a segmento
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay; const l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = clamp(t, 0, 1);
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}
// intersección rayo-círculo: devuelve t>=0 o -1
function rayCircle(ox, oy, dx, dy, cx, cy, r) {
  const fx = ox - cx, fy = oy - cy; const b = fx * dx + fy * dy; const c = fx * fx + fy * fy - r * r;
  const h = b * b - c; if (h < 0) return -1; const s = Math.sqrt(h); let t = -b - s; if (t < 0) t = -b + s; return t >= 0 ? t : -1;
}
function rectDist(px, py, x0, y0, x1, y1) { const dx = Math.max(x0 - px, 0, px - x1), dy = Math.max(y0 - py, 0, py - y1); return Math.hypot(dx, dy); }

// ===== Entrada =====
const Input = {
  keys: {}, pressed: {}, released: {}, mx: 0, my: 0, mdown: false, mclick: false, mrclick: false, wheel: 0,
  touchMode: false, lookDX: 0, lookDY: 0, touchMove: { x: 0, y: 0 }, touchAim: { x: 0, y: 0, active: false, fire: false },
  down(k) { return !!this.keys[k]; }, hit(k) { return !!this.pressed[k]; },
  endFrame() { this.pressed = {}; this.released = {}; this.mclick = false; this.mrclick = false; this.wheel = 0; },
  press(k) { if (!this.keys[k]) this.pressed[k] = true; this.keys[k] = true; },
  release(k) { this.keys[k] = false; this.released[k] = true; }
};
addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  Input.press(e.code);
  // en los menús, Tab / Espacio / flechas deben navegar y pulsar botones con normalidad
  const playing = typeof Game !== 'undefined' && Game.state === 'play' && !Game.paused && typeof W !== 'undefined' && W && !W.ended && !(e.target && e.target.closest && e.target.closest('#ui, #dialog-root'));
  if (playing && ['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ControlLeft'].includes(e.code)) e.preventDefault();
});
addEventListener('keyup', e => Input.release(e.code));
addEventListener('blur', () => { for (const k in Input.keys) Input.keys[k] = false; Input.mdown = false; });
// vibración en móviles (se puede desactivar en Ajustes)
function haptic(ms) { try { if (Input.touchMode && navigator.vibrate && !(typeof W !== 'undefined' && W && W.profile && W.profile.settings && W.profile.settings.vibrate === false)) navigator.vibrate(ms); } catch (e) { } }
