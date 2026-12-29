// Entrada: teclado, ratón con bloqueo del puntero y controles táctiles
export const Input = {
  keys: new Set(), hits: new Set(), mdx: 0, mdy: 0, mouse: [false, false, false], mhit: [false, false, false], locked: false, touch: false,
  move: { x: 0, y: 0 }, tbtn: new Set(), thit: new Set(), wheel: 0, gx: 0, gy: 0, // (gx, gy: giro del móvil, en radianes)
  down(k) { return this.keys.has(k) || this.tbtn.has(k); },
  hit(k) { return this.hits.has(k) || this.thit.has(k); },
  endFrame() { this.hits.clear(); this.thit.clear(); this.mdx = this.mdy = this.gx = this.gy = 0; this.mhit[0] = this.mhit[1] = this.mhit[2] = false; this.wheel = 0; },
  init(canvas, onLockChange) {
    addEventListener('keydown', e => { if (e.repeat) return; this.keys.add(e.code); this.hits.add(e.code); if (['Space', 'Tab', 'KeyQ', 'KeyE'].includes(e.code) && this.locked) e.preventDefault(); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.aimOn = false; this.mouse.fill(false); });
    canvas.addEventListener('mousedown', e => { if (!this.locked) return; this.mouse[e.button] = true; this.mhit[e.button] = true; });
    addEventListener('mouseup', e => { this.mouse[e.button] = false; });
    addEventListener('mousemove', e => { if (this.locked) { this.mdx += e.movementX; this.mdy += e.movementY; } });
    addEventListener('wheel', e => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', e => { if (this.locked) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; if (!this.locked) this.mouse.fill(false); onLockChange && onLockChange(this.locked); });
  },
  lock(canvas) { try { const p = canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (e) { } }); } catch (e) { try { canvas.requestPointerLock(); } catch (e2) { } } },
  // ---- táctil: joystick flotante a la izquierda; a la derecha se mira arrastrando, también desde cualquier botón ----
  opts: { aimHold: false }, runLock: false,
  // onLook recibe el desplazamiento y el tiempo desde el anterior: la aceleración va por velocidad real del dedo
  // (antes por píxeles de cada evento: en pantallas de 120 Hz la mirada era más lenta que en las de 60)
  initTouch(root, onLook) {
    this.touch = true;
    const stick = root.querySelector('.stick'), knob = stick.querySelector('i'), btns = [...root.querySelectorAll('[data-k]')];
    let sid = null, sx = 0, sy = 0, sy0 = 0, running = false; const looks = new Map();
    const R = 56, DEAD = 0.13, SLOP = 12;
    const run = (on) => { running = on; this.tbtn[on ? 'add' : 'delete']('ShiftLeft'); stick.classList.toggle('run', on); };
    const lock = (on) => { this.runLock = on; stick.classList.toggle('lock', on); };
    const rest = () => { knob.style.transform = ''; stick.style.left = stick.style.top = ''; stick.classList.remove('on'); this.move.x = this.move.y = 0; run(false); };
    this.unlockRun = () => { if (this.runLock) { lock(false); if (sid === null) rest(); } };
    // un toque que cae justo al borde de un botón cuenta como el botón (el más cercano)
    const near = (t) => {
      let best = null, bd = SLOP;
      for (const b of btns) { const r = b.getBoundingClientRect(); if (!r.width) continue; const dx = Math.max(r.left - t.clientX, 0, t.clientX - r.right), dy = Math.max(r.top - t.clientY, 0, t.clientY - r.bottom); let d = Math.hypot(dx, dy); if (Math.abs(r.width - r.height) < 2) d = Math.hypot(t.clientX - r.left - r.width / 2, t.clientY - r.top - r.height / 2) - r.width / 2; if (d < bd) { bd = d; best = b; } }
      return best;
    };
    const release = (b) => { b._tid = null; b.classList.remove('on'); if (!btns.some(o => o !== b && o.dataset.k === b.dataset.k && o._tid != null && o._tid !== -1)) this.tbtn.delete(b.dataset.k); };
    root.addEventListener('touchstart', e => {
      if (root.classList.contains('editing')) return;
      for (const t of e.changedTouches) {
        const b = near(t);
        if (b) {
          const k = b.dataset.k, toggle = b.dataset.toggle && !this.opts.aimHold;
          if (b.dataset.look) looks.set(t.identifier, { x: t.clientX, y: t.clientY, t: e.timeStamp, dead: b.dataset.look === '1' ? 0 : 9 });
          if (k === 'Aim' || k === 'KeyC') this.unlockRun();
          if (toggle && this.tbtn.has(k)) { this.tbtn.delete(k); b.classList.remove('on'); b._tid = -1; continue; }
          this.tbtn.add(k); this.thit.add(k); b.classList.add('on'); b._tid = toggle ? -1 : t.identifier;
          continue;
        }
        if (t.clientX < innerWidth * 0.45 && sid === null) { if (this.runLock) { lock(false); rest(); } sid = t.identifier; sx = t.clientX; sy = sy0 = t.clientY; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; stick.classList.add('on'); }
        else looks.set(t.identifier, { x: t.clientX, y: t.clientY, t: e.timeStamp, dead: 0 });
      }
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    root.addEventListener('touchmove', e => {
      if (root.classList.contains('editing')) return;
      for (const t of e.changedTouches) {
        if (t.identifier === sid) {
          let dx = t.clientX - sx, dy = t.clientY - sy; let d = Math.hypot(dx, dy);
          // si el dedo se aleja mucho, el joystick lo sigue (no hace falta volver al centro)
          if (d > R * 1.6) { const k = (d - R * 1.6) / d; sx += dx * k; sy += dy * k; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; dx = t.clientX - sx; dy = t.clientY - sy; d = Math.hypot(dx, dy); }
          if (d > R) { dx *= R / d; dy *= R / d; }
          knob.style.transform = `translate(${dx}px,${dy}px)`;
          // zona muerta pequeña y reescalada: andar despacio es fácil y el pulgar en reposo no mueve
          const m = Math.min(1, d / R), k = m < DEAD ? 0 : (m - DEAD) / (1 - DEAD) / m;
          this.move.x = dx / R * k; this.move.y = -dy / R * k;
          // correr: al borde y hacia delante, con margen para que no entre y salga
          run(d >= R * (running ? 0.8 : 0.95) && dy < 0 && Math.abs(dx) < -dy * (running ? 1.3 : 0.9));
          // deslizar muy arriba deja la carrera fijada: se puede soltar el dedo
          const lk = running && t.clientY < sy0 - R * 2.1; if (lk !== this.runLock) lock(lk);
          continue;
        }
        const L = looks.get(t.identifier); if (!L) continue;
        const dx = t.clientX - L.x, dy = t.clientY - L.y;
        if (L.dead) { if (Math.hypot(dx, dy) > L.dead) { L.dead = 0; L.x = t.clientX; L.y = t.clientY; L.t = e.timeStamp; } continue; }
        onLook(dx, dy, Math.max(4, Math.min(50, e.timeStamp - L.t))); L.x = t.clientX; L.y = t.clientY; L.t = e.timeStamp;
      }
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const end = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === sid) { sid = null; if (this.runLock) { this.move.x = 0; this.move.y = 1; knob.style.transform = `translate(0,${-R}px)`; } else rest(); }
        looks.delete(t.identifier);
        for (const b of btns) if (b._tid === t.identifier) release(b);
      }
    };
    root.addEventListener('touchend', end); root.addEventListener('touchcancel', end);
    // al pausar se olvidan también los dedos en curso: si se levantaron con los controles ocultos, el joystick
    // o la mirada podían quedarse «ocupados» por un dedo que ya no existe
    this._resetLocal = () => { sid = null; looks.clear(); lock(false); rest(); };
  },
  // suelta todo lo táctil (al pausar o al reanudar)
  resetTouch() { this.tbtn.clear(); this.thit.clear(); this.move.x = this.move.y = 0; if (this._resetLocal) this._resetLocal(); for (const b of document.querySelectorAll('#touch [data-k]')) { b.classList.remove('on'); b._tid = null; } }
};
