// Interfaz del campo de batalla: registro de bajas, puntos ganados, clasificación y pantalla de reaparición con mapa
import { Input } from './input.js';
import { CLASSES, classOf } from './classes.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COL = { ally: '#6aa0ea', axis: '#e0705c', none: '#d9d2c0' };

// puntos ganados, bajo la mira
export function popScore(why, n, medal) {
  const el = $('#pops'), d = document.createElement('div'); d.innerHTML = `<b>+${n}</b> ${esc(why)}`; if (medal) d.className = 'medal';
  el.appendChild(d); while (el.children.length > 4) el.firstChild.remove();
  setTimeout(() => d.remove(), 2200);
}
export class BattleUI {
  constructor(cq) {
    this.cq = cq; this.g = cq.g; this.app = cq.g.app;
    this.feedEl = $('#feed'); this.popEl = $('#pops'); this.boardEl = $('#board');
    this.sp = $('#spawn'); this.map = $('#spMap'); this.list = $('#spList'); this.goBtn = $('#spGo'); this.info = $('#spInfo');
    this.feedEl.innerHTML = ''; this.popEl.innerHTML = '';
    document.body.classList.add('cq');
    this.sel = 'base'; this.cls = classOf(this.app.settings.loadout);
    this.sp.querySelector('.spcls').innerHTML = Object.entries(CLASSES).map(([k, c]) => `<button data-cls="${k}"><b>${c.name}</b><small>${c.gun}</small></button>`).join('');
    this.boardT = 0; this.mapT = 0; this.boardTouch = false; this.open = false;
    // eventos de la pantalla de reaparición (se quitan en dispose)
    this.onClick = (e) => {
      const b = e.target.closest('[data-sp],[data-cls],#spGo,#spMenu'); if (!b || !this.open) return;
      if (b.dataset.sp) { if (!b.disabled) { this.sel = b.dataset.sp; this.renderList(true); this.drawMap(); } }
      else if (b.dataset.cls) { this.cls = b.dataset.cls; this.app.settings.loadout = this.cls; this.renderCls(); }
      else if (b.id === 'spGo') this.respawn();
      else if (b.id === 'spMenu') this.app.pauseGame();
    };
    this.onMap = (e) => {
      if (!this.open) return; const r = this.map.getBoundingClientRect(), mx = (e.clientX - r.left) / r.width * this.map.width, my = (e.clientY - r.top) / r.height * this.map.height;
      let best = null, bd = 40;
      for (const o of this.options()) { if (!o.ok) continue; const [px, py] = this.toMap(o.x, o.z), d = Math.hypot(px - mx, py - my); if (d < bd) { bd = d; best = o; } }
      if (best) { this.sel = best.id; this.renderList(true); this.drawMap(); }
    };
    this.onKey = (e) => { if (this.open && (e.code === 'Enter' || e.code === 'Space') && !this.goBtn.disabled) { e.preventDefault(); this.respawn(); } };
    this.sp.addEventListener('click', this.onClick); this.map.addEventListener('click', this.onMap); addEventListener('keydown', this.onKey);
  }
  // ---------- registro de bajas ----------
  feed(killer, weapon, victim, head) {
    const nm = (s) => s ? `<span class="${s.team}${s.isMe ? ' me' : ''}">${esc(s.name)}</span>` : '';
    const d = document.createElement('div');
    d.className = 'fl' + ((killer && killer.isMe) || (victim && victim.isMe) ? ' mine' : '');
    d.innerHTML = (killer && killer !== victim ? nm(killer) + ' ' : '') + `<i>${esc(weapon)}${head ? ' · cabeza' : ''}</i> ` + nm(victim);
    this.feedEl.prepend(d); while (this.feedEl.children.length > 5) this.feedEl.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 6000); setTimeout(() => d.remove(), 6600);
  }
  // ---------- puntos ganados (bajo la mira) ----------
  score(why, n) { popScore(why, n); }
  medal(why, n) { popScore(why, n, true); }
  // ---------- clasificación ----------
  renderBoard() {
    const b = this.cq.board();
    const tbl = (rows) => '<tr><th></th><th>Soldado</th><th>Bajas</th><th>Muertes</th><th>Puntos</th></tr>' + rows.map((s, i) => `<tr class="${s.isMe ? 'me' : ''}${s.bot && !s.bot.alive || (s.isMe && this.g.p.dead) ? ' dead' : ''}"><td>${i + 1}</td><td>${esc(s.name)}</td><td>${s.k}</td><td>${s.d}</td><td>${s.pts}</td></tr>`).join('');
    const h = `<div class="bt ally"><h3>Aliados <b>${this.cq.tickets.ally}</b></h3><table>${tbl(b.ally)}</table></div><div class="bt axis"><h3>Alemanes <b>${this.cq.tickets.axis}</b></h3><table>${tbl(b.axis)}</table></div>`;
    if (this.boardEl._h !== h) { this.boardEl._h = h; this.boardEl.innerHTML = h; }
  }
  // ---------- reaparición ----------
  options() {
    const ok = new Set(this.cq.spawnable('ally').map(p => p.id)), b = this.cq.bases.ally;
    return [{ id: 'base', name: 'Base aliada', x: b.x, z: b.z, ok: true }, ...this.cq.points.map(p => ({ id: p.id, name: p.name, x: p.x, z: p.z, ok: ok.has(p.id), p }))];
  }
  openSpawn() {
    if (this.open) return; this.open = true; this.app.spawnOpen = true;
    // por defecto: el punto propio más adelantado
    this.sel = this.cq.frontPoint('ally');
    this.sp.hidden = false; $('#touch').hidden = true; Input.resetTouch();
    if (document.pointerLockElement) document.exitPointerLock();
    this.renderList(true); this.renderCls(); this.drawMap(true);
    const k = this.cq.killer, me = this.cq.me;
    this.info.innerHTML = (k ? `Te ha abatido <span class="axis">${esc(k.name)}</span>${k.how === 'grenade' ? ' con una granada' : k.weapon ? ` · ${esc(k.weapon)}` : ''}` : 'Has caído') + `<small>Bajas ${me.k} · Muertes ${me.d} · Puntos ${me.pts}</small>`;
  }
  closeSpawn() {
    if (!this.open) return; this.open = false; this.app.spawnOpen = false; this.sp.hidden = true;
  }
  respawn() {
    if (this.app.state !== 'playing' || this.cq.playerRespawn > 0 || this.cq.tickets.ally <= 0) return;
    this.cq.respawnPlayer(this.sel, this.cls);
    this.closeSpawn();
    if (this.app.state === 'playing') { if (Input.touch) $('#touch').hidden = false; else Input.lock($('#c')); }
  }
  renderList(force) {
    const opts = this.options();
    if (!opts.find(o => o.id === this.sel && o.ok)) this.sel = 'base';
    const key = opts.map(o => o.id + o.ok + (o.p ? o.p.owner : '')).join() + this.sel;
    if (!force && key === this._lk) return; this._lk = key;
    this.list.innerHTML = opts.map(o => `<button data-sp="${o.id}" class="${o.id === this.sel ? 'sel' : ''} ${o.p ? o.p.owner || 'none' : 'ally'}" ${o.ok ? '' : 'disabled'}><b>${o.id === 'base' ? '⌂' : o.id}</b><span>${esc(o.name)}</span><small>${o.ok ? (o.id === 'base' ? 'Siempre disponible' : 'Disponible') : o.p.owner === 'ally' ? 'Bajo ataque' : 'No es nuestro'}</small></button>`).join('');
  }
  renderCls() { for (const b of this.sp.querySelectorAll('[data-cls]')) b.classList.toggle('sel', b.dataset.cls === this.cls); }
  toMap(x, z) { const B = this.g.world.b, W = this.map.width, H = this.map.height; return [(x - B.x0) / (B.x1 - B.x0) * W, (z - B.z0) / (B.z1 - B.z0) * H]; }
  // fondo del mapa: la rejilla de paso (muros y casas en oscuro), dibujada una vez por partida
  mapBg() {
    if (this._bg) return this._bg;
    const w = this.g.world, c = document.createElement('canvas'); c.width = w.nw; c.height = w.nh;
    const x = c.getContext('2d'), img = x.createImageData(w.nw, w.nh), d = img.data;
    for (let j = 0; j < w.nh; j++) for (let i = 0; i < w.nw; i++) {
      const k = j * w.nw + i, o = k * 4, blk = w.nblk[k], h = w.nhgt ? w.nhgt[k] : w.heightAt(w.b.x0 + i + 0.5, w.b.z0 + j + 0.5);
      const t = Math.max(0, Math.min(1, h / 8));
      if (blk) { d[o] = 52; d[o + 1] = 46; d[o + 2] = 38; } else { d[o] = 92 + t * 40; d[o + 1] = 104 + t * 30; d[o + 2] = 70 + t * 18; }
      d[o + 3] = 255;
    }
    x.putImageData(img, 0, 0); return (this._bg = c);
  }
  drawMap() {
    const c = this.map.getContext('2d'), W = this.map.width, H = this.map.height, k = W / (this.g.world.b.x1 - this.g.world.b.x0);
    c.imageSmoothingEnabled = false; c.drawImage(this.mapBg(), 0, 0, W, H);
    c.fillStyle = 'rgba(10,9,6,.25)'; c.fillRect(0, 0, W, H);
    // aliados vivos
    c.fillStyle = COL.ally;
    for (const b of this.g.bots) if (b.alive && b.team === 'ally') { const [x, y] = this.toMap(b.pos.x, b.pos.z); c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); }
    // enemigos, mientras dura el reconocimiento
    if (this.cq.recon > 0) { c.fillStyle = COL.axis; for (const b of this.g.bots) if (b.alive && b.team === 'axis') { const [x, y] = this.toMap(b.pos.x, b.pos.z); c.beginPath(); c.arc(x, y, 3, 0, 7); c.fill(); } }
    // dónde caíste
    { const [x, y] = this.toMap(this.g.p.pos.x, this.g.p.pos.z); c.strokeStyle = '#fff'; c.lineWidth = 2.5; c.beginPath(); c.moveTo(x - 6, y - 6); c.lineTo(x + 6, y + 6); c.moveTo(x + 6, y - 6); c.lineTo(x - 6, y + 6); c.stroke(); }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    for (const o of this.options()) {
      const [x, y] = this.toMap(o.x, o.z), sel = o.id === this.sel;
      if (o.p) {
        const r = Math.max(13, o.p.r * k);
        c.fillStyle = COL[o.p.owner || 'none']; c.globalAlpha = o.ok ? 0.9 : 0.55; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); c.globalAlpha = 1;
        if (o.p.contested || (o.p.owner && o.p.n[o.p.owner === 'ally' ? 'axis' : 'ally'] > 0)) { c.strokeStyle = '#ffd98a'; c.lineWidth = 2; c.setLineDash([4, 3]); c.beginPath(); c.arc(x, y, r + 4, 0, 7); c.stroke(); c.setLineDash([]); }
        c.fillStyle = '#10100c'; c.font = '600 16px Oswald, sans-serif'; c.fillText(o.id, x, y + 1);
      } else {
        c.fillStyle = COL.ally; c.fillRect(x - 11, y - 11, 22, 22); c.fillStyle = '#10100c'; c.font = '600 14px Oswald, sans-serif'; c.fillText('⌂', x, y + 1);
      }
      if (sel) { c.strokeStyle = '#e8c46a'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, (o.p ? Math.max(13, o.p.r * k) : 15) + 8, 0, 7); c.stroke(); }
    }
    // base enemiga
    { const b = this.cq.bases.axis, [x, y] = this.toMap(b.x, b.z); c.fillStyle = COL.axis; c.fillRect(x - 11, y - 11, 22, 22); }
  }
  // ---------- cada fotograma ----------
  update(dt) {
    // clasificación: mantener Tab (teclado) o tocar el botón ☰ (móvil)
    if (Input.hit('Board')) this.boardTouch = !this.boardTouch;
    const showB = !this.open && (Input.down('Tab') || this.boardTouch) && !this.g.ended;
    if (this.boardEl.hidden === showB) { this.boardEl.hidden = !showB; this.boardT = 0; }
    if (showB && (this.boardT -= dt) <= 0) { this.boardT = 0.5; this.renderBoard(); }
    if (this.open) {
      const t = this.cq.playerRespawn, ready = t <= 0 && this.cq.tickets.ally > 0;
      this.goBtn.disabled = !ready;
      const lbl = this.cq.tickets.ally <= 0 ? 'Sin refuerzos' : ready ? 'Reaparecer' : `Reaparecer · ${Math.ceil(t)}`;
      if (this.goBtn.textContent !== lbl) this.goBtn.textContent = lbl;
      if ((this.mapT -= dt) <= 0) { this.mapT = 0.4; this.renderList(); this.drawMap(); }
    }
  }
  dispose() {
    this.closeSpawn(); this.boardEl.hidden = true; this.feedEl.innerHTML = ''; this.popEl.innerHTML = '';
    document.body.classList.remove('cq');
    this.sp.removeEventListener('click', this.onClick); this.map.removeEventListener('click', this.onMap); removeEventListener('keydown', this.onKey);
  }
}
