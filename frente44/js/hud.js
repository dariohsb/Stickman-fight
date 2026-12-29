// Interfaz durante la partida: brújula, objetivo, munición, mira, avisos de daño y granadas, radio
import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
const $ = (s) => document.querySelector(s);
// escribe en el DOM solo si el valor cambia (cada escritura invalida estilo/maquetación del navegador)
const T = (el, v) => { if (el._t !== v) { el._t = v; el.textContent = v; } };
const S = (el, k, v) => { const c = el._s || (el._s = {}); if (c[k] !== v) { c[k] = v; if (k[0] === '-') el.style.setProperty(k, v); else el.style[k] = v; } };
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class HUD {
  constructor() {
    this.el = $('#hud'); this.cmp = $('#compass'); this.cx = this.cmp.getContext('2d');
    this.objT = $('#objTitle'); this.objX = $('#objText'); this.mark = $('#marker'); this.markD = $('#marker b');
    this.wName = $('#wName'); this.ammo = $('#ammo'); this.res = $('#reserve'); this.gren = $('#grenN');
    this.hpBar = $('#hp i'); this.cross = $('#cross'); this.hitm = $('#hitm'); this.prm = $('#prompt'); this.prmT = $('#prompt span'); this.prmB = $('#prompt i');
    this.radioBox = $('#radio'); this.dmg = $('#dmg'); this.gw = $('#gwarn'); this.fps = $('#fps');
    this.useBtn = $('#useBtn'); this.useT = this.useBtn.querySelector('span'); this.useB = this.useBtn.querySelector('i'); this.tGren = $('#tGren'); this.bCrouch = $('.b-crouch');
    this.cq = $('#cq'); this.tkA = $('#tkA'); this.tkX = $('#tkX'); this.cqPts = $('#cqPts'); this.cqCap = $('#cqCap'); this.cqCapT = $('#cqCap span'); this.cqCapB = $('#cqCap u');
    this.scope = $('#scope'); this.strike = $('#strike'); this.bMelee = $('.b-melee'); this.bStrike = $('.b-strike'); this.nearT = 0;
    this.sv = $('#sv'); this.svW = $('#sv b'); this.svN = $('#sv span'); this.svL = $('#sv em'); this.svB = $('#sv u');
    this.rl = $('#rl'); this.st = $('#st'); this.stI = $('#st i'); this.low = $('#low'); this.stance = $('#stance'); this.toastEl = $('#toast'); this.heartT = 0;
    this.hitT = 0; this.dirs = []; this.frames = 0; this.fpsT = 0;
    this._v = new THREE.Vector3();
  }
  show(v) { this.el.hidden = !v; this.dirs.length = 0; this.toastEl.hidden = true; }
  toast(a, b) { this.toastEl.innerHTML = `<b>${esc(a)}</b><span>${esc(b)}</span>`; this.toastEl.hidden = true; void this.el.offsetWidth; this.toastEl.hidden = false; clearTimeout(this.toastTm); this.toastTm = setTimeout(() => { this.toastEl.hidden = true; }, 3400); }
  objective(o) { this.objT.textContent = o.title; this.objX.textContent = o.text; this.el.querySelector('#obj').classList.remove('new'); void this.el.offsetWidth; this.el.querySelector('#obj').classList.add('new'); }
  radio(who, text, alert) {
    const d = document.createElement('div'); d.className = 'line' + (alert ? ' alert' : '');
    d.innerHTML = (who ? `<b>${esc(who)}:</b> ` : '') + esc(text);
    this.radioBox.appendChild(d); while (this.radioBox.children.length > 3) this.radioBox.firstChild.remove();
    setTimeout(() => d.classList.add('out'), 6500); setTimeout(() => d.remove(), 7300);
  }
  vibe(ms) { if (window.APP && APP.settings.vibrate !== false && document.body.classList.contains('touch')) try { navigator.vibrate && navigator.vibrate(ms); } catch (e) { } }
  hit(head, killed) { this.vibe(killed ? 25 : 8); this.hitT = 0.22; this.hitm.className = killed ? 'kill' : head ? 'head' : ''; }
  kill() { }
  prompt(p) {
    if (!p) { if (!this.prm.hidden) this.prm.hidden = true; if (!this.useBtn.hidden) this.useBtn.hidden = true; return; }
    if (this.useBtn.hidden) this.useBtn.hidden = false; if (this.useT.textContent !== p.label) this.useT.textContent = p.label; S(this.useB, 'width', Math.round(Math.min(1, p.k) * 100) + '%');
    if (this.prm.hidden) this.prm.hidden = false; T(this.prmT, p.label); S(this.prmB, 'width', Math.round(Math.min(1, p.k) * 100) + '%');
  }
  damageDir(from) { this.vibe(40); this.dirs.push({ x: from.x, z: from.z, t: 1.4 }); }
  update(g, dt) {
    const p = g.p, cam = g.engine.camera;
    // munición
    const w = p.weapon, d = WEAPONS[w.key];
    T(this.wName, d.short); T(this.ammo, String(w.ammo)); T(this.res, String(w.reserve)); T(this.gren, String(p.grenades)); if (this.tGren.textContent != p.grenades) this.tGren.textContent = p.grenades; this.bCrouch.classList.toggle('act', p.crouch);
    this.ammo.classList.toggle('low', w.ammo <= Math.ceil(d.mag * 0.25));
    S(this.hpBar, 'width', Math.ceil(p.hp) + '%'); this.hpBar.parentElement.classList.toggle('low', p.hp < 35);
    // recarga: aro que se completa alrededor de la mira
    const rl = p.reloadT > 0 && !p.dead; if (this.rl.hidden === rl) this.rl.hidden = !rl; if (rl) S(this.rl, '--k', Math.round((1 - p.reloadT / d.reload) * 50) * 2 + '%');
    // aliento: solo se enseña mientras no está lleno; en rojo, agotado
    const tired = p.stamina < 0.99 && !p.dead; if (this.st.hidden === tired) this.st.hidden = !tired; if (tired) S(this.stI, 'width', Math.round(p.stamina * 100) + '%'); this.st.classList.toggle('out', !!p.tired);
    if (this.stance.hidden === p.crouch) this.stance.hidden = !p.crouch;
    // aviso de cargador bajo o vacío
    const lo = p.dead || rl || g.ended ? '' : !w.ammo && !w.reserve ? 'Sin munición' : w.ammo <= Math.floor(d.mag * 0.25) && w.reserve > 0 && !p.ads ? 'Recarga' : '';
    if (this.low.hidden === !!lo) this.low.hidden = !lo; if (lo) T(this.low, lo + (lo === 'Recarga' && !document.body.classList.contains('touch') ? ' · R' : ''));
    if (p.hp < 35 && !p.dead) { if ((this.heartT -= dt) <= 0) { this.heartT = 0.55 + p.hp / 70; g.audio.heart(); } } else this.heartT = 0;
    // mira: separación según la dispersión
    const sp = p.spread(), px = sp / (cam.fov * Math.PI / 180) * innerHeight;
    S(this.cross, '--gap', Math.max(4, px).toFixed(1) + 'px');
    this.cross.classList.toggle('hot', !!(p.assistT && p.assistT.ang < p.assistT.size * 1.3));
    S(this.cross, 'opacity', p.ads || p.sprint || p.reloadT > 0 ? '0' : '0.9');
    this.hitT -= dt; S(this.hitm, 'opacity', Math.max(0, this.hitT / 0.22).toFixed(2));
    // visor de la mira telescópica
    if (this.scope.hidden === p.scoped) this.scope.hidden = !p.scoped;
    // botones que solo aparecen cuando sirven: culatazo (enemigo pegado) y artillería (racha conseguida)
    if ((this.nearT -= dt) <= 0) { this.nearT = 0.12; let n = false; for (const b of g.bots) if (b.alive && b.team !== 'ally' && Math.abs(b.pos.x - p.pos.x) < 3 && Math.abs(b.pos.z - p.pos.z) < 3) { n = true; break; } this.bMelee.classList.toggle('avail', n); }
    const cs = g.bf, rdy = !!(cs && cs.strike && !p.dead); this.bStrike.classList.toggle('avail', rdy);
    const st = !cs || p.dead ? '' : rdy ? 'Artillería lista' : cs.recon > 2 ? 'Reconocimiento · ' + Math.ceil(cs.recon) + ' s' : cs.streak > 1 ? 'Racha: ' + cs.streak : '';
    if (this.strike.hidden === !!st) this.strike.hidden = !st; T(this.strike, st); this.strike.classList.toggle('rdy', rdy);
    // brújula
    this.compass(g);
    this.conquest(g); this.survival(g);
    // marcador del objetivo
    const o = g.objective && g.objective.target;
    if (o && !g.ended) {
      const v = this._v.set(o.x, (o.y || g.world.heightAt(o.x, o.z)) + 1.6, o.z).project(cam);
      const behind = v.z > 1; let sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
      if (behind) { sx = innerWidth - sx; sy = innerHeight - 40; }
      sx = Math.max(30, Math.min(innerWidth - 30, sx)); sy = Math.max(60, Math.min(innerHeight - 90, sy));
      S(this.mark, 'transform', `translate(${sx | 0}px,${sy | 0}px)`); if (this.mark.hidden) this.mark.hidden = false;
      T(this.markD, Math.round(Math.hypot(o.x - p.pos.x, o.z - p.pos.z)) + ' m');
      S(this.mark, 'opacity', p.ads ? '0.25' : '1');
    } else if (!this.mark.hidden) this.mark.hidden = true;
    // indicadores de daño (arcos hacia la fuente)
    let html = '';
    this.dirs = this.dirs.filter(d => (d.t -= dt) > 0);
    for (const d of this.dirs) { const a = Math.atan2(d.z - p.pos.z, d.x - p.pos.x) - p.yaw; html += `<i style="transform:rotate(${a * 180 / Math.PI + 90}deg);opacity:${Math.min(1, d.t)}"></i>`; }
    if (this.dmg._h !== html) { this.dmg.innerHTML = html; this.dmg._h = html; }
    // aviso de granada cercana
    let gh = '';
    for (const gr of g.grenades) { const dd = gr.pos.distanceTo(p.pos); if (dd > 9 || gr.owner === g.player) continue; const a = Math.atan2(gr.pos.z - p.pos.z, gr.pos.x - p.pos.x) - p.yaw; const r = 110; gh += `<i style="transform:translate(${Math.sin(a) * r}px,${-Math.cos(a) * r}px)">●<b style="transform:rotate(${a * 180 / Math.PI}deg)">▲</b></i>`; }
    if (this.gw._h !== gh) { this.gw.innerHTML = gh; this.gw._h = gh; }
    // fps
    if (g.settings.fps) { const now = performance.now() / 1000; this.frames++; this.fpsT += Math.min(1, now - (this.fpsAt || now)); this.fpsAt = now; if (this.fpsT > 0.5) { this.fps.textContent = Math.round(this.frames / this.fpsT) + ' fps'; this.frames = 0; this.fpsT = 0; } this.fps.hidden = false; } else this.fps.hidden = true;
  }
  // campo de batalla: refuerzos, puntos (dueño y si se está disputando) y barra de captura
  conquest(g) {
    const cq = g.cq; if (!cq) { if (!this.cq.hidden) this.cq.hidden = true; return; }
    if (this.cq.hidden) { this.cq.hidden = false; this.cqPts.innerHTML = cq.points.map(p => `<i>${p.id}</i>`).join(''); this.ptEls = [...this.cqPts.children]; }
    T(this.tkA, String(cq.tickets.ally)); T(this.tkX, String(cq.tickets.axis));
    let inside = null; const P = g.p.pos;
    cq.points.forEach((p, i) => {
      const el = this.ptEls[i], cls = (p.owner || '') + (p.contested || (p.owner && p.n[p.owner === 'ally' ? 'axis' : 'ally'] > 0) ? ' hot' : '');
      if (el._c !== cls) { el._c = cls; el.className = cls; }
      if (!g.p.dead && Math.hypot(P.x - p.x, P.z - p.z) < p.r) inside = p;
    });
    if (inside) {
      const p = inside, k = p.prog, txt = p.contested ? `${p.id} — ${p.name}: en disputa` : p.owner === 'ally' && k >= 0.999 ? `${p.id} — ${p.name}: bajo control` : `${p.id} — ${p.name}: ${k >= 0 ? 'capturando' : 'neutralizando'}`;
      if (this.cqCap.hidden) this.cqCap.hidden = false; T(this.cqCapT, txt);
      S(this.cqCapB, 'width', Math.round(Math.abs(k) * 100) + '%'); S(this.cqCapB, 'background', k >= 0 ? '#6aa0ea' : '#d8644f');
    } else if (!this.cqCap.hidden) this.cqCap.hidden = true;
    this.tkA.classList.toggle('low', cq.tickets.ally <= 30); this.tkX.classList.toggle('low', cq.tickets.axis <= 30);
  }
  // última defensa: oleada, enemigos que quedan (o cuenta atrás), vidas y dominio de la plaza
  survival(g) {
    const s = g.sv; if (!s) { if (!this.sv.hidden) this.sv.hidden = true; return; }
    if (this.sv.hidden) this.sv.hidden = false;
    T(this.svW, s.fighting ? 'Oleada ' + s.wave : 'Oleada ' + (s.wave + 1) + ' en ' + Math.max(0, Math.ceil(s.breakT)) + ' s'); T(this.svN, s.fighting ? 'Quedan ' + s.left : s.supplies ? 'Suministros listos' : 'Reabastecido'); T(this.svL, 'Vidas ' + (s.lives + (g.p.dead ? 0 : 1)));
    S(this.svB, 'width', Math.round(s.hold * 100) + '%'); S(this.svB, 'background', s.hold < 0.4 ? '#d8644f' : '#6aa0ea'); this.sv.classList.toggle('low', s.zone.n.axis > s.zone.n.ally);
  }
  compass(g) {
    const c = this.cx, W = this.cmp.width, H = this.cmp.height, yaw = g.p.yaw, fov = 1.9;
    // solo se redibuja si cambia la orientación, la posición (marca del objetivo) o el objetivo
    const ob = g.objective && g.objective.target, key = (yaw * 600 | 0) + ',' + (ob ? (Math.atan2(ob.z - g.p.pos.z, ob.x - g.p.pos.x) * 600 | 0) : 'x');
    const rec = g.bf && g.bf.recon > 0; if (key === this._ck && !rec && !this._rec) return; this._ck = key; this._rec = rec;
    c.clearRect(0, 0, W, H);
    const pts = [['E', 0], ['SE', Math.PI / 4], ['S', Math.PI / 2], ['SO', Math.PI * 0.75], ['O', Math.PI], ['NO', -Math.PI * 0.75], ['N', -Math.PI / 2], ['NE', -Math.PI / 4]];
    c.textAlign = 'center'; c.font = '600 13px Oswald, sans-serif';
    for (let deg = 0; deg < 360; deg += 15) {
      const a = deg * Math.PI / 180; let d = ((a - yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      if (Math.abs(d) > fov / 2) continue; const x = W / 2 + d / fov * W;
      const lab = pts.find(q => Math.abs(((q[1] - a) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI) < 0.01);
      c.globalAlpha = 1 - Math.abs(d) / (fov / 2) * 0.8;
      if (lab) { c.fillStyle = lab[0] === 'N' ? '#e8c46a' : '#efe6cf'; c.fillText(lab[0], x, 17); }
      else { c.fillStyle = '#efe6cf'; c.fillRect(x - 0.5, 8, 1, 7); }
    }
    // reconocimiento: enemigos a menos de 90 m
    if (rec) { c.fillStyle = '#f0705a'; for (const b of g.bots) { if (!b.alive || b.team === 'ally') continue; const dx = b.pos.x - g.p.pos.x, dz = b.pos.z - g.p.pos.z, q = Math.hypot(dx, dz); if (q > 90) continue; const d = ((Math.atan2(dz, dx) - yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; if (Math.abs(d) > fov / 2) continue; c.globalAlpha = 1 - q / 130; c.beginPath(); c.arc(W / 2 + d / fov * W, 26, q < 30 ? 4.5 : 3.2, 0, 7); c.fill(); } }
    const o = g.objective && g.objective.target;
    if (o) { const a = Math.atan2(o.z - g.p.pos.z, o.x - g.p.pos.x); let d = ((a - yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; d = Math.max(-fov / 2, Math.min(fov / 2, d)); const x = W / 2 + d / fov * W; c.globalAlpha = 1; c.fillStyle = '#e8c46a'; c.beginPath(); c.moveTo(x, 30); c.lineTo(x - 5, 23); c.lineTo(x + 5, 23); c.fill(); }
    c.globalAlpha = 1; c.fillStyle = '#efe6cf'; c.fillRect(W / 2 - 1, 0, 2, 5);
  }
}
