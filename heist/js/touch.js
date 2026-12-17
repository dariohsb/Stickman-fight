'use strict';
// ===== Controles táctiles: doble joystick y botones =====
const Touch = (() => {
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  const root = document.getElementById('touch');
  let visible = false;
  const sticks = {};
  function build() {
    root.innerHTML = `
      <div class="stick left" id="tsL"><div class="knob"></div></div>
      <div class="stick right" id="tsR"><div class="knob"></div></div>
      <div class="tbtns">
        <button data-k="KeyE" class="tb big">✋</button>
        <button data-k="KeyF" class="tb">👊</button>
        <button data-k="KeyQ" class="tb">📢</button>
        <button data-k="KeyG" class="tb">🎒</button>
        <button data-k="KeyC" class="tb">🧎</button>
        <button data-k="KeyR" class="tb">⟳</button>
        <button data-k="KeyM" class="tb">🎭</button>
        <button data-k="sprint" class="tb">🏃</button>
      </div>
      <div class="tgear">
        <button data-k="KeyX" class="tb s">🪙</button><button data-k="KeyT" class="tb s">🎯</button><button data-k="Digit1" class="tb s">💻</button><button data-k="Digit3" class="tb s">📡</button><button data-k="Digit4" class="tb s">☁</button><button data-k="Digit5" class="tb s">✚</button><button data-k="KeyH" class="tb s">🔥</button><button data-k="Tab" class="tb s">🗺</button><button data-k="Escape" class="tb s">⏸</button>
      </div>`;
    for (const side of ['L', 'R']) {
      const s = root.querySelector('#ts' + side), knob = s.querySelector('.knob');
      const st = sticks[side] = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
      s.addEventListener('touchstart', e => { e.preventDefault(); const t = e.changedTouches[0]; st.id = t.identifier; const r = s.getBoundingClientRect(); st.ox = r.left + r.width / 2; st.oy = r.top + r.height / 2; move(t); }, { passive: false });
      s.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === st.id) move(t); }, { passive: false });
      const end = e => { for (const t of e.changedTouches) if (t.identifier === st.id) { st.id = null; st.x = st.y = 0; knob.style.transform = ''; apply(); } };
      s.addEventListener('touchend', end); s.addEventListener('touchcancel', end);
      function move(t) { let dx = t.clientX - st.ox, dy = t.clientY - st.oy; const m = 50, d = Math.hypot(dx, dy); if (d > m) { dx = dx / d * m; dy = dy / d * m; } st.x = dx / m; st.y = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`; apply(); }
    }
    root.querySelectorAll('.tb').forEach(b => {
      const k = b.dataset.k;
      b.addEventListener('touchstart', e => {
        e.preventDefault(); Sound.init();
        if (k === 'sprint') { Input.touchSprint = !Input.touchSprint; b.classList.toggle('on', Input.touchSprint); return; }
        if (k === 'Escape') { if (Game.state === 'play' && !W.minigame) { if (W.showMap) W.showMap = false; else showPause(); } return; }
        if (k === 'KeyE') { Input.touchUse = true; Input.touchUseHit = true; setTimeout(() => Input.touchUseHit = false, 50); }
        Input.press(k); b.classList.add('on');
      }, { passive: false });
      const up = e => { e.preventDefault(); if (k === 'sprint' || k === 'Escape') return; if (k === 'KeyE') Input.touchUse = false; Input.release(k); b.classList.remove('on'); };
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    });
  }
  function apply() {
    Input.touchMove.x = sticks.L.x; Input.touchMove.y = sticks.L.y;
    const r = sticks.R; const m = Math.hypot(r.x, r.y);
    Input.touchAim.active = m > 0.25; Input.touchAim.x = r.x; Input.touchAim.y = r.y; Input.touchAim.fire = m > 0.75;
  }
  // toques sobre el lienzo (minijuegos) como ratón
  const cvs = document.getElementById('game');
  cvs.addEventListener('touchstart', e => { const t = e.changedTouches[0]; Input.mx = t.clientX; Input.my = t.clientY; Input.mdown = true; Input.mclick = true; e.preventDefault(); }, { passive: false });
  cvs.addEventListener('touchmove', e => { const t = e.changedTouches[0]; Input.mx = t.clientX; Input.my = t.clientY; e.preventDefault(); }, { passive: false });
  cvs.addEventListener('touchend', () => { Input.mdown = false; });
  if (isTouch) { build(); Input.touchMode = true; document.body.classList.add('touch'); }
  setInterval(() => { if (!isTouch || !visible) return; root.classList.toggle('mg', !!(W && W.minigame)); }, 100);
  return { show(v) { visible = v && isTouch; root.classList.toggle('hidden', !visible); }, isTouch };
})();
