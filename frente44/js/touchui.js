// Disposición de los botones táctiles: se aplica la guardada por el jugador y se edita arrastrándolos
const $ = (s) => document.querySelector(s);
const KEYS = { fire: 'Disparar', fireL: 'Disparar (izq.)', aim: 'Mira', jump: 'Saltar', crouch: 'Agacharse', reload: 'Recargar', gren: 'Granada', swap: 'Cambiar arma', melee: 'Culatazo', strike: 'Artillería' };
const NOHIDE = { fire: 1 };
const el = (k) => $('.b-' + k);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function applyLayout(s) {
  const L = s.layout || {};
  document.documentElement.style.setProperty('--to', s.btnOpacity ?? 1);
  for (const k in KEYS) {
    const b = el(k), o = L[k]; b.classList.toggle('off', !!(o && o.off));
    if (o && o.s) b.style.setProperty('--bs', (s.btnSize * o.s).toFixed(3)); else b.style.removeProperty('--bs');
    if (o && o.x != null) { b.style.left = o.x * 100 + '%'; b.style.top = o.y * 100 + '%'; b.style.right = b.style.bottom = 'auto'; b.style.transform = 'translate(-50%,-50%)'; }
    else b.style.left = b.style.top = b.style.right = b.style.bottom = b.style.transform = '';
  }
}
export function editLayout(app, save, done) {
  const root = $('#touch'), bar = $('#editBar'), s = app.settings, was = root.hidden; let sel = 'fire', drag = null;
  let L = JSON.parse(JSON.stringify(s.layout || {}));
  const show = () => {
    s.layout = L; applyLayout(s);
    for (const k in KEYS) el(k).classList.toggle('sel', k === sel);
    $('#editName').textContent = KEYS[sel] + ' · ' + Math.round(((L[sel] && L[sel].s) || 1) * 100) + ' %';
    const h = $('[data-ed=hide]'); h.disabled = !!NOHIDE[sel]; h.textContent = L[sel] && L[sel].off ? 'Mostrar' : 'Ocultar';
  };
  const at = (k) => L[k] || (L[k] = {});
  const down = (e) => {
    const b = e.target.closest('.tbtn'); if (!b) return; const k = Object.keys(KEYS).find(k => b.classList.contains('b-' + k)); if (!k) return;
    e.preventDefault(); sel = k; const r = b.getBoundingClientRect(); drag = { k, id: e.pointerId, ox: e.clientX - r.left - r.width / 2, oy: e.clientY - r.top - r.height / 2, w: r.width / 2, h: r.height / 2 }; show();
  };
  const move = (e) => {
    if (!drag || e.pointerId !== drag.id) return; const o = at(drag.k), W = innerWidth, H = innerHeight;
    o.x = clamp(e.clientX - drag.ox, drag.w + 4, W - drag.w - 4) / W; o.y = clamp(e.clientY - drag.oy, drag.h + 4, H - drag.h - 4) / H; show();
  };
  const up = (e) => { if (drag && e.pointerId === drag.id) drag = null; };
  const click = (e) => {
    const a = e.target.dataset.ed; if (!a || (a === 'done') !== (e.type === 'click')) return; // («Hecho» con click: si no, el toque pasaría al menú de debajo)
    if (a === 'minus' || a === 'plus') at(sel).s = +clamp((at(sel).s || 1) + (a === 'plus' ? 0.1 : -0.1), 0.6, 1.8).toFixed(2);
    else if (a === 'hide') at(sel).off = !at(sel).off;
    else if (a === 'reset') L = {};
    else if (a === 'done') {
      root.classList.remove('editing'); root.hidden = was; bar.hidden = true; for (const k in KEYS) el(k).classList.remove('sel');
      root.removeEventListener('pointerdown', down); removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); bar.removeEventListener('click', click); bar.removeEventListener('pointerup', click);
      s.layout = L; applyLayout(s); save(); done && done(); return;
    }
    show();
  };
  root.addEventListener('pointerdown', down); addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up); bar.addEventListener('click', click); bar.addEventListener('pointerup', click);
  drag = null; root.hidden = false; root.classList.add('editing'); bar.hidden = false; show();
}
