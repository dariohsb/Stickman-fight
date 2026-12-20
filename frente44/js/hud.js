// Interfaz durante la partida: brújula, objetivo, munición, mira, avisos de daño y granadas, radio
import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class HUD {
  constructor() {
    this.el = $('#hud'); this.cmp = $('#compass'); this.cx = this.cmp.getContext('2d');
    this.objT = $('#objTitle'); this.objX = $('#objText'); this.mark = $('#marker'); this.markD = $('#marker b');
    this.wName = $('#wName'); this.ammo = $('#ammo'); this.res = $('#reserve'); this.gren = $('#grenN');
    this.hpBar = $('#hp i'); this.cross = $('#cross'); this.hitm = $('#hitm'); this.prm = $('#prompt'); this.prmT = $('#prompt span'); this.prmB = $('#prompt i');
    this.radioBox = $('#radio'); this.dmg = $('#dmg'); this.gw = $('#gwarn'); this.fps = $('#fps');
    this.useBtn = $('#useBtn'); this.useT = this.useBtn.querySelector('span'); this.useB = this.useBtn.querySelector('i'); this.tGren = $('#tGren'); this.bCrouch = $('.b-crouch');
    this.hitT = 0; this.dirs = []; this.frames = 0; this.fpsT = 0;
    this._v = new THREE.Vector3();
  }
  show(v) { this.el.hidden = !v; }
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
    if (!p) { this.prm.hidden = true; if (!this.useBtn.hidden) this.useBtn.hidden = true; return; }
    if (this.useBtn.hidden) this.useBtn.hidden = false; if (this.useT.textContent !== p.label) this.useT.textContent = p.label; this.useB.style.width = Math.round(Math.min(1, p.k) * 100) + '%';
    this.prm.hidden = false; this.prmT.textContent = p.label; this.prmB.style.width = Math.round(Math.min(1, p.k) * 100) + '%';
  }
  damageDir(from) { this.vibe(40); this.dirs.push({ x: from.x, z: from.z, t: 1.4 }); }
  update(g, dt) {
    const p = g.p, cam = g.engine.camera;
    // munición
    const w = p.weapon, d = WEAPONS[w.key];
    this.wName.textContent = d.short; this.ammo.textContent = p.reloadT > 0 ? '—' : w.ammo; this.res.textContent = w.reserve; this.gren.textContent = p.grenades; if (this.tGren.textContent != p.grenades) this.tGren.textContent = p.grenades; this.bCrouch.classList.toggle('act', p.crouch);
    this.ammo.classList.toggle('low', w.ammo <= Math.ceil(d.mag * 0.25));
    this.hpBar.style.width = p.hp + '%'; this.hpBar.parentElement.classList.toggle('low', p.hp < 35);
    // mira: separación según la dispersión
    const sp = p.spread(), px = sp / (cam.fov * Math.PI / 180) * innerHeight;
    this.cross.style.setProperty('--gap', Math.max(4, px) + 'px');
    this.cross.style.opacity = p.ads || p.sprint || p.reloadT > 0 ? 0 : 0.9;
    this.hitT -= dt; this.hitm.style.opacity = Math.max(0, this.hitT / 0.22);
    // brújula
    this.compass(g);
    // marcador del objetivo
    const o = g.objective && g.objective.target;
    if (o && !g.ended) {
      const v = this._v.set(o.x, (o.y || g.world.heightAt(o.x, o.z)) + 1.6, o.z).project(cam);
      const behind = v.z > 1; let sx = (v.x * 0.5 + 0.5) * innerWidth, sy = (-v.y * 0.5 + 0.5) * innerHeight;
      if (behind) { sx = innerWidth - sx; sy = innerHeight - 40; }
      sx = Math.max(30, Math.min(innerWidth - 30, sx)); sy = Math.max(60, Math.min(innerHeight - 90, sy));
      this.mark.style.transform = `translate(${sx}px,${sy}px)`; this.mark.hidden = false;
      this.markD.textContent = Math.round(Math.hypot(o.x - p.pos.x, o.z - p.pos.z)) + ' m';
      this.mark.style.opacity = p.ads ? 0.25 : 1;
    } else this.mark.hidden = true;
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
    if (g.settings.fps) { this.frames++; this.fpsT += dt; if (this.fpsT > 0.5) { this.fps.textContent = Math.round(this.frames / this.fpsT) + ' fps'; this.frames = 0; this.fpsT = 0; } this.fps.hidden = false; } else this.fps.hidden = true;
  }
  compass(g) {
    const c = this.cx, W = this.cmp.width, H = this.cmp.height, yaw = g.p.yaw, fov = 1.9;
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
    const o = g.objective && g.objective.target;
    if (o) { const a = Math.atan2(o.z - g.p.pos.z, o.x - g.p.pos.x); let d = ((a - yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; d = Math.max(-fov / 2, Math.min(fov / 2, d)); const x = W / 2 + d / fov * W; c.globalAlpha = 1; c.fillStyle = '#e8c46a'; c.beginPath(); c.moveTo(x, 30); c.lineTo(x - 5, 23); c.lineTo(x + 5, 23); c.fill(); }
    c.globalAlpha = 1; c.fillStyle = '#efe6cf'; c.fillRect(W / 2 - 1, 0, 2, 5);
  }
}
