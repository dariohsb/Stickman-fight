'use strict';
// ===== Minijuegos: ganzúa, caja fuerte y hackeo =====
// Cada minijuego: update(dt) -> devuelve true/false al terminar (éxito/fracaso) o undefined; draw(c, w, h)
function mgPress() { return Input.hit('Space') || Input.hit('KeyE') || Input.mclick || Input.hit('Enter'); }

function MG_lockpick(o) {
  const lvl = W.profile.up.ganzua || 0;
  const pins = clamp(o.pins - lvl, 2, 6);
  const m = {
    type: 'lockpick', title: o.title || 'FORZAR CERRADURA', a: 0, dir: 1, speed: 2.6 + W.tg.stars * 0.25, set: 0, pins, zw: 0.55 + lvl * 0.14 - W.tg.stars * 0.03, z: 0, flash: 0, fail: 0, t: 0,
    newZone() { this.z = rnd.range(0, TAU); if (Math.abs(angDiff(this.a, this.z)) < 1.2) this.z += Math.PI; },
    update(dt) {
      this.t += dt; this.a += this.dir * this.speed * dt; this.flash -= dt; this.fail -= dt;
      if (mgPress()) {
        if (Math.abs(angDiff(this.a, this.z)) < this.zw / 2) {
          this.set++; this.flash = 0.25; Sound.play('pin', 0.9); this.speed *= 1.12; this.dir *= -1; this.newZone();
          if (this.set >= this.pins) return true;
        } else { this.set = Math.max(0, this.set - 1); this.fail = 0.3; Sound.play('fail', 0.7); W.shake = 3; makeNoise(W.player.x, W.player.y, 60, 'step'); }
      }
    },
    draw(c, w, h) {
      const cx = w / 2, cy = h / 2, R = Math.min(130, h * 0.22);
      mgPanel(c, cx, cy, R * 2 + 120, R * 2 + 150, this.title);
      c.lineWidth = 16; c.strokeStyle = '#1b2029'; c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.stroke();
      c.strokeStyle = this.flash > 0 ? '#6fdc8c' : '#f2c14e'; c.shadowColor = c.strokeStyle; c.shadowBlur = 14;
      c.beginPath(); c.arc(cx, cy, R, this.z - this.zw / 2, this.z + this.zw / 2); c.stroke(); c.shadowBlur = 0;
      c.strokeStyle = this.fail > 0 ? '#ff3b4e' : '#e8eef7'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx + Math.cos(this.a) * (R - 34), cy + Math.sin(this.a) * (R - 34)); c.lineTo(cx + Math.cos(this.a) * (R + 12), cy + Math.sin(this.a) * (R + 12)); c.stroke();
      c.fillStyle = '#2a303b'; c.beginPath(); c.arc(cx, cy, R - 42, 0, TAU); c.fill();
      c.fillStyle = '#0d1016'; c.beginPath(); c.ellipse(cx, cy, 8, 22, 0, 0, TAU); c.fill();
      for (let k = 0; k < this.pins; k++) { const x = cx - (this.pins - 1) * 14 + k * 28; c.fillStyle = k < this.set ? '#6fdc8c' : '#39404d'; rr(c, x - 9, cy + R + 22, 18, 10, 3); c.fill(); }
      mgHelp(c, cx, cy + R + 52, Input.touchMode ? 'Toca cuando la aguja pase por la zona dorada' : '[ESPACIO] / [CLIC] cuando la aguja pase por la zona dorada · [ESC] cancelar');
    }
  };
  m.newZone();
  return m;
}

function MG_safe(o) {
  const lvl = W.profile.up.hacker || 0;
  const digits = o.digits || 3;
  const m = {
    type: 'safe', title: o.title || 'ABRIR CAJA FUERTE', v: rnd.range(0, 100), combo: Array.from({ length: digits }, () => rnd.int(0, 99)), k: 0, hold: 0, tol: 2.2 + lvl * 0.8, clickT: 0, locked: [], t: 0, lastV: 0, vib: 0,
    update(dt) {
      this.t += dt;
      let dv = 0;
      if (Input.down('KeyA') || Input.down('ArrowLeft')) dv -= 1; if (Input.down('KeyD') || Input.down('ArrowRight')) dv += 1;
      const slow = Input.down('ShiftLeft') || Input.down('ShiftRight') ? 0.3 : 1;
      this.v += dv * 24 * slow * dt;
      if (Input.mdown && this.lastMx != null) this.v += (Input.mx - this.lastMx) * 0.12;
      this.lastMx = Input.mdown ? Input.mx : null;
      this.v += Input.wheel * -0.02;
      this.v = ((this.v % 100) + 100) % 100;
      const target = this.combo[this.k];
      let d = Math.abs(this.v - target); d = Math.min(d, 100 - d);
      const close = clamp(1 - d / 30, 0, 1);
      this.vib = close;
      this.clickT -= dt;
      if (Math.abs(this.v - this.lastV) > 0.4) { if (this.clickT <= 0) { Sound.play('click', 0.3 + close * 1.4); this.clickT = lerp(0.25, 0.04, close); } }
      const moving = Math.abs(this.v - this.lastV) > 0.05; this.lastV = this.v;
      if (d < this.tol && !moving) { this.hold += dt; if (this.hold > 0.55) { this.locked.push(target); this.k++; this.hold = 0; Sound.play('pin', 1); W.shake = 2; if (this.k >= this.combo.length) return true; } }
      else this.hold = Math.max(0, this.hold - dt * 2);
    },
    draw(c, w, h) {
      const cx = w / 2, cy = h / 2 - 10, R = Math.min(120, h * 0.2);
      mgPanel(c, cx, cy + 10, R * 2 + 160, R * 2 + 170, this.title);
      const jit = this.vib * this.vib * 3;
      c.save(); c.translate(cx + rnd.range(-jit, jit) * 0.3, cy);
      c.fillStyle = '#2a2f38'; c.beginPath(); c.arc(0, 0, R + 10, 0, TAU); c.fill();
      c.save(); c.rotate(-this.v / 100 * TAU);
      c.fillStyle = '#8b95a5'; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.fill();
      c.fillStyle = '#5f6878'; c.beginPath(); c.arc(0, 0, R * 0.55, 0, TAU); c.fill();
      for (let k = 0; k < 100; k++) { c.save(); c.rotate(k / 100 * TAU); c.fillStyle = '#20242b'; c.fillRect(-0.8, -R + 3, 1.6, k % 10 === 0 ? 12 : 6); if (k % 10 === 0) { c.font = 'bold 11px monospace'; c.textAlign = 'center'; c.fillText(k, 0, -R + 26); } c.restore(); }
      c.restore();
      c.fillStyle = '#ff3b4e'; c.beginPath(); c.moveTo(0, -R - 14); c.lineTo(-7, -R - 26); c.lineTo(7, -R - 26); c.fill();
      c.restore();
      // estetoscopio
      const bw = 220, bx = cx - bw / 2, by = cy + R + 26;
      c.fillStyle = '#12161d'; rr(c, bx, by, bw, 26, 6); c.fill();
      c.strokeStyle = `hsl(${lerp(200, 120, this.vib)},90%,60%)`; c.lineWidth = 2; c.beginPath();
      for (let x = 0; x < bw - 10; x += 2) { const amp = 2 + this.vib * this.vib * 10; c.lineTo(bx + 5 + x, by + 13 + Math.sin(x * 0.35 + this.t * 30) * amp * Math.sin(x * 0.03 + this.t * 3)); }
      c.stroke();
      if (this.hold > 0) { c.fillStyle = '#6fdc8c'; c.fillRect(bx, by + 28, bw * clamp(this.hold / 0.55, 0, 1), 3); }
      for (let k = 0; k < this.combo.length; k++) { const x = cx - (this.combo.length - 1) * 30 + k * 60; c.fillStyle = k < this.k ? '#6fdc8c' : '#39404d'; rr(c, x - 24, by + 40, 48, 26, 5); c.fill(); c.fillStyle = '#0b0e13'; c.font = 'bold 16px monospace'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(k < this.k ? String(this.locked[k]).padStart(2, '0') : '--', x, by + 53); }
      mgHelp(c, cx, by + 86, Input.touchMode ? 'Arrastra para girar · detente cuando el pulso sea máximo' : '[A]/[D] o arrastra con el ratón para girar ([SHIFT] fino) · detente cuando el pulso sea máximo');
    }
  };
  return m;
}

function MG_hack(o) {
  const lvl = W.profile.up.hacker || 0;
  const HEX = '0123456789ABCDEF';
  const code = () => HEX[rnd.int(0, 15)] + HEX[rnd.int(0, 15)];
  const N = 5;
  const grid = Array.from({ length: N }, () => Array.from({ length: N }, code));
  const len = o.len || (4 + (W.tg.stars >= 4 ? 1 : 0));
  const seq = [];
  for (let k = 0; k < len; k++) { const r = rnd.int(0, N - 1), cI = rnd.int(0, N - 1); seq.push(grid[r][cI]); }
  const m = {
    type: 'hack', title: o.title || 'HACKEO', grid, seq, k: 0, time: (o.time || 14) + lvl * 3, max: (o.time || 14) + lvl * 3, shiftT: 0, cur: [2, 2], err: 0, ok: 0, offs: Array(N).fill(0), N,
    cellAt(mx, my) { const L = this.layout; if (!L) return null; const c = Math.floor((mx - L.x) / L.cs), r = Math.floor((my - L.y) / L.cs); if (r < 0 || c < 0 || r >= N || c >= N) return null; return [r, c]; },
    pick(r, c) {
      if (this.grid[r][c] === this.seq[this.k]) { this.k++; this.ok = 0.2; Sound.play('pin', 0.8); this.grid[r][c] = code(); if (this.k >= this.seq.length) return true; }
      else { this.time -= 2; this.err = 0.3; Sound.play('fail', 0.6); W.shake = 2; }
    },
    update(dt) {
      this.time -= dt; this.err -= dt; this.ok -= dt;
      if (this.time <= 0) return false;
      this.shiftT += dt;
      if (this.shiftT > 1.6 - W.tg.stars * 0.12) { this.shiftT = 0; const r = rnd.int(0, N - 1); this.grid[r].unshift(this.grid[r].pop()); }
      // garantizar que el siguiente código existe
      if (!this.grid.some(row => row.includes(this.seq[this.k]))) this.grid[rnd.int(0, N - 1)][rnd.int(0, N - 1)] = this.seq[this.k];
      if (Input.hit('ArrowUp') || Input.hit('KeyW')) this.cur[0] = (this.cur[0] + N - 1) % N;
      if (Input.hit('ArrowDown') || Input.hit('KeyS')) this.cur[0] = (this.cur[0] + 1) % N;
      if (Input.hit('ArrowLeft') || Input.hit('KeyA')) this.cur[1] = (this.cur[1] + N - 1) % N;
      if (Input.hit('ArrowRight') || Input.hit('KeyD')) this.cur[1] = (this.cur[1] + 1) % N;
      if (Input.hit('Space') || Input.hit('Enter')) { const r = this.pick(this.cur[0], this.cur[1]); if (r) return r; }
      if (Input.mclick) { const cell = this.cellAt(Input.mx, Input.my); if (cell) { this.cur = cell; const r = this.pick(cell[0], cell[1]); if (r) return r; } }
    },
    draw(c, w, h) {
      const cs = Math.min(64, h * 0.09), gw = cs * N, cx = w / 2, cy = h / 2;
      mgPanel(c, cx, cy, gw + 120, gw + 210, this.title);
      const x0 = cx - gw / 2, y0 = cy - gw / 2 + 30; this.layout = { x: x0, y: y0, cs };
      c.font = `bold ${Math.round(cs * 0.36)}px monospace`; c.textAlign = 'center'; c.textBaseline = 'middle';
      for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) {
        const sel = this.cur[0] === r && this.cur[1] === q;
        const isNext = this.grid[r][q] === this.seq[this.k];
        c.fillStyle = sel ? '#1f3a2e' : '#0f141b'; rr(c, x0 + q * cs + 3, y0 + r * cs + 3, cs - 6, cs - 6, 6); c.fill();
        c.strokeStyle = sel ? '#6fdc8c' : '#1f2a36'; c.lineWidth = 1.5; c.stroke();
        c.fillStyle = isNext && lvl >= 3 ? '#9ff0bd' : '#3be1ff'; c.fillText(this.grid[r][q], x0 + q * cs + cs / 2, y0 + r * cs + cs / 2 + 1);
      }
      // secuencia
      for (let k = 0; k < this.seq.length; k++) { const x = cx - (this.seq.length - 1) * 26 + k * 52; c.fillStyle = k < this.k ? '#6fdc8c' : k === this.k ? '#f2c14e' : '#39404d'; rr(c, x - 22, y0 - 52, 44, 30, 6); c.fill(); c.fillStyle = '#0b0e13'; c.font = 'bold 15px monospace'; c.fillText(this.seq[k], x, y0 - 37); }
      // tiempo
      const tf = clamp(this.time / this.max, 0, 1);
      c.fillStyle = '#12161d'; rr(c, x0, y0 + gw + 12, gw, 10, 5); c.fill();
      c.fillStyle = this.err > 0 ? '#ff3b4e' : tf < 0.3 ? '#ff8c5a' : '#3be1ff'; rr(c, x0, y0 + gw + 12, gw * tf, 10, 5); c.fill();
      mgHelp(c, cx, y0 + gw + 42, Input.touchMode ? 'Toca los códigos en el orden de arriba' : 'Pulsa los códigos en orden ([CLIC] o flechas + [ESPACIO]) · los errores restan tiempo');
    }
  };
  return m;
}

function mgPanel(c, cx, cy, w, h, title) {
  c.fillStyle = 'rgba(4,6,10,0.55)'; c.fillRect(0, 0, c.canvas.width, c.canvas.height);
  c.save(); c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 30;
  c.fillStyle = 'rgba(14,18,26,0.96)'; rr(c, cx - w / 2, cy - h / 2, w, h, 16); c.fill(); c.restore();
  c.strokeStyle = 'rgba(242,193,78,0.35)'; c.lineWidth = 1.5; rr(c, cx - w / 2, cy - h / 2, w, h, 16); c.stroke();
  c.fillStyle = '#f2c14e'; c.font = 'bold 15px "Segoe UI", system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(title, cx, cy - h / 2 + 22);
  // botón de cancelar (necesario en táctil, donde no hay tecla ESC)
  const bw = Input.touchMode ? 140 : 150, bh = 44; let bx = cx - bw / 2, by = cy + h / 2 + 14;
  if (by + bh > VH - 6) { bx = Math.min(cx + w / 2 + 14, VW - bw - 8); by = cy - h / 2; }
  mgCancelRect = { x: bx, y: by, w: bw, h: bh };
  c.fillStyle = 'rgba(14,18,26,0.96)'; rr(c, bx, by, bw, bh, 10); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 1; c.stroke();
  c.fillStyle = '#e8eef7'; c.font = '700 13px ' + FONT; c.fillText(Input.touchMode ? '✕ Cancelar' : '✕ Cancelar [Esc]', bx + bw / 2, by + bh / 2 + 1);
}
let mgCancelRect = null;
function mgHelp(c, x, y, text) { c.fillStyle = 'rgba(220,230,245,0.75)'; c.font = '600 12px ' + FONT; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, x, y); }
