// Entrada: teclado, ratón con bloqueo del puntero y controles táctiles
export const Input = {
  keys: new Set(), hits: new Set(), mdx: 0, mdy: 0, mouse: [false, false, false], mhit: [false, false, false], locked: false, touch: false,
  move: { x: 0, y: 0 }, tbtn: new Set(), thit: new Set(), wheel: 0,
  down(k) { return this.keys.has(k) || this.tbtn.has(k); },
  hit(k) { return this.hits.has(k) || this.thit.has(k); },
  endFrame() { this.hits.clear(); this.thit.clear(); this.mdx = this.mdy = 0; this.mhit[0] = this.mhit[1] = this.mhit[2] = false; this.wheel = 0; },
  init(canvas, onLockChange) {
    addEventListener('keydown', e => { if (e.repeat) return; this.keys.add(e.code); this.hits.add(e.code); if (['Space', 'Tab', 'KeyQ', 'KeyE'].includes(e.code) && this.locked) e.preventDefault(); });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.fill(false); });
    canvas.addEventListener('mousedown', e => { if (!this.locked) return; this.mouse[e.button] = true; this.mhit[e.button] = true; });
    addEventListener('mouseup', e => { this.mouse[e.button] = false; });
    addEventListener('mousemove', e => { if (this.locked) { this.mdx += e.movementX; this.mdy += e.movementY; } });
    addEventListener('wheel', e => { if (this.locked) this.wheel += Math.sign(e.deltaY); }, { passive: true });
    addEventListener('contextmenu', e => { if (this.locked) e.preventDefault(); });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === canvas; if (!this.locked) this.mouse.fill(false); onLockChange && onLockChange(this.locked); });
  },
  lock(canvas) { try { const p = canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(() => { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => { }); } catch (e) { } }); } catch (e) { try { canvas.requestPointerLock(); } catch (e2) { } } },
  // ---- táctil: joystick flotante a la izquierda, mirar arrastrando a la derecha (o sobre el botón de fuego), botones ----
  initTouch(root, onLook) {
    this.touch = true;
    const stick = root.querySelector('.stick'), knob = stick.querySelector('i');
    let sid = null, sx = 0, sy = 0, lid = null, lx = 0, ly = 0;
    const R = 56;
    root.addEventListener('touchstart', e => {
      for (const t of e.changedTouches) {
        const b = t.target.closest && t.target.closest('[data-k]');
        if (b) {
          const k = b.dataset.k;
          if (b.dataset.toggle && this.tbtn.has(k)) { this.tbtn.delete(k); b.classList.remove('on'); b._tid = -1; continue; }
          this.tbtn.add(k); this.thit.add(k); b.classList.add('on'); b._tid = t.identifier;
          if (b.dataset.look && lid === null) { lid = t.identifier; lx = t.clientX; ly = t.clientY; }
          continue;
        }
        if (t.clientX < innerWidth * 0.45 && sid === null) { sid = t.identifier; sx = t.clientX; sy = t.clientY; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; stick.classList.add('on'); }
        else if (lid === null) { lid = t.identifier; lx = t.clientX; ly = t.clientY; }
      }
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    root.addEventListener('touchmove', e => {
      for (const t of e.changedTouches) {
        if (t.identifier === sid) {
          let dx = t.clientX - sx, dy = t.clientY - sy; let d = Math.hypot(dx, dy);
          // si el dedo se aleja mucho, el joystick lo sigue (no hace falta volver al centro)
          if (d > R * 1.6) { const k = (d - R * 1.6) / d; sx += dx * k; sy += dy * k; stick.style.left = sx + 'px'; stick.style.top = sy + 'px'; dx = t.clientX - sx; dy = t.clientY - sy; d = Math.hypot(dx, dy); }
          if (d > R) { dx *= R / d; dy *= R / d; }
          knob.style.transform = `translate(${dx}px,${dy}px)`;
          this.move.x = dx / R; this.move.y = -dy / R;
          const run = d >= R * 0.95 && dy < 0 && Math.abs(dx) < -dy * 0.8;
          this.tbtn[run ? 'add' : 'delete']('ShiftLeft'); stick.classList.toggle('run', run);
        }
        else if (t.identifier === lid) { onLook(t.clientX - lx, t.clientY - ly); lx = t.clientX; ly = t.clientY; }
      }
      if (e.cancelable) e.preventDefault();
    }, { passive: false });
    const end = e => {
      for (const t of e.changedTouches) {
        if (t.identifier === sid) { sid = null; this.move.x = this.move.y = 0; knob.style.transform = ''; stick.style.left = stick.style.top = ''; stick.classList.remove('on', 'run'); this.tbtn.delete('ShiftLeft'); }
        if (t.identifier === lid) lid = null;
        for (const b of root.querySelectorAll('[data-k]')) if (b._tid === t.identifier) { b._tid = null; if (!b.dataset.toggle) { b.classList.remove('on'); this.tbtn.delete(b.dataset.k); } }
      }
    };
    root.addEventListener('touchend', end); root.addEventListener('touchcancel', end);
    // al pausar se olvidan también los dedos en curso: si se levantaron con los controles ocultos, el joystick
    // o la mirada podían quedarse «ocupados» por un dedo que ya no existe
    this._resetLocal = () => { sid = lid = null; knob.style.transform = ''; stick.style.left = stick.style.top = ''; stick.classList.remove('on', 'run'); };
  },
  // suelta todo lo táctil (al pausar o al reanudar)
  resetTouch() { this.tbtn.clear(); this.thit.clear(); this.move.x = this.move.y = 0; if (this._resetLocal) this._resetLocal(); for (const b of document.querySelectorAll('#touch [data-k]')) { b.classList.remove('on'); b._tid = null; } }
};
