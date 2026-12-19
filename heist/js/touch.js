'use strict';
// ===== Controles táctiles: doble joystick, arco de acciones, fila de estados y bandeja de equipo =====
const Touch = (() => {
  const isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  const root = document.getElementById('touch');
  let visible = false, gearOpen = false, size = 'n';
  const sticks = {};
  const btn = (k, ic, label, cls = '', aria) => `<button class="tb ${cls}" data-k="${k}" aria-label="${aria || label}">${icon(ic)}<span>${label}</span></button>`;
  // equipo: tecla, icono, etiqueta, campo del jugador
  const GEAR_BTNS = [['KeyX', 'coin', 'Moneda', 'coins'], ['Digit4', 'smoke', 'Humo', 'smoke'], ['Digit6', 'flash', 'Cegadora', 'flashbangs'], ['Digit3', 'ecm', 'ECM', 'ecm'], ['Digit5', 'medkit', 'Botiquín', 'medkits'], ['Digit1', 'laptop', 'Hacker', 'hackerUses'], ['Digit2', 'scope', 'Tirador', 'sniperUses'], ['KeyT', 'flag', 'Marcar', null]];
  function build() {
    root.innerHTML = `
      <div class="stick left" id="tsL" aria-label="Joystick de movimiento"><div class="knob">${icon('run')}</div><span class="lbl">Mover · o toca a la izquierda</span></div>
      <div class="stick right" id="tsR" aria-label="Joystick para apuntar y disparar"><div class="knob">${icon('target')}</div><span class="lbl">Apuntar · borde = disparar</span></div>
      ${btn('KeyE', 'hand', 'Usar', 'use act', 'Usar o interactuar (mantener)')}
      ${btn('KeyF', 'fist', 'Derribo', 'act', 'Derribo silencioso')}
      ${btn('KeyH', 'flame', 'Termita', 'act alt hidden', 'Usar termita')}
      ${btn('KeyQ', 'shout', 'Gritar', 'act', 'Gritar para intimidar')}
      ${btn('KeyG', 'bag', 'Lanzar', 'act', 'Lanzar bolsa o soltar cuerpo')}
      ${btn('KeyC', 'crouch', 'Agachar', 'row', 'Agacharse')}
      ${btn('sprint', 'run', 'Correr', 'row', 'Correr (activar o desactivar)')}
      ${btn('KeyR', 'reload', 'Recargar', 'row', 'Recargar')}
      ${btn('KeyM', 'mask', 'Máscara', 'row', 'Ponerse la máscara (mantener)')}
      ${btn('gear', 'tools', 'Equipo', 'row', 'Abrir el equipo')}
      ${btn('Tab', 'map', 'Plano', 'sm top', 'Plano del edificio')}
      ${btn('Escape', 'pause', 'Pausa', 'sm top', 'Pausa')}
      <div class="tgear hidden" id="tgear" role="group" aria-label="Equipo">${GEAR_BTNS.map(([k, ic, l]) => `<button class="tb" data-k="${k}" data-gear="1" aria-label="${l}">${icon(ic)}<span>${l}</span><b class="badge"></b></button>`).join('')}</div>`;
    for (const side of ['L', 'R']) {
      const s = root.querySelector('#ts' + side), knob = s.querySelector('.knob');
      const st = sticks[side] = { id: null, ox: 0, oy: 0, x: 0, y: 0, el: s };
      s.addEventListener('touchstart', e => { e.preventDefault(); Sound.init(); const t = e.changedTouches[0]; st.id = t.identifier; const r = s.getBoundingClientRect(); st.ox = r.left + r.width / 2; st.oy = r.top + r.height / 2; move(t); }, { passive: false });
      s.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) if (t.identifier === st.id) move(t); }, { passive: false });
      const end = e => { for (const t of e.changedTouches) if (t.identifier === st.id) { st.id = null; st.x = st.y = 0; knob.style.transform = ''; s.classList.remove('fire'); if (st.float) { st.float = false; s.classList.remove('floating'); layout(); } apply(); } };
      st.move = t => move(t); st.end = end;
      s.addEventListener('touchend', end); s.addEventListener('touchcancel', end);
      function move(t) { const m = s.offsetWidth * 0.38; let dx = t.clientX - st.ox, dy = t.clientY - st.oy; const d = Math.hypot(dx, dy); if (d > m) { dx = dx / d * m; dy = dy / d * m; } st.x = dx / m; st.y = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`; apply(); }
    }
    root.querySelectorAll('.tb').forEach(b => {
      const k = b.dataset.k;
      b.addEventListener('touchstart', e => {
        e.preventDefault(); Sound.init();
        if (k === 'sprint') { Input.touchSprint = !Input.touchSprint; return; }
        if (k === 'gear') { gearOpen = !gearOpen; refresh(); return; }
        if (k === 'Escape') { if (Game.state === 'play' && !W.minigame && !W.ended) { if (W.showMap) W.showMap = false; else showPause(); } return; }
        if (b.dataset.gear) { gearOpen = false; }
        Input.press(k); b.classList.add('on');
      }, { passive: false });
      const up = e => { e.preventDefault(); if (k === 'sprint' || k === 'Escape' || k === 'gear') return; Input.release(k); b.classList.remove('on'); };
      b.addEventListener('touchend', up); b.addEventListener('touchcancel', up);
    });
    layout();
  }
  function apply() {
    Input.touchMove.x = sticks.L.x; Input.touchMove.y = sticks.L.y;
    const r = sticks.R; const m = Math.hypot(r.x, r.y);
    Input.touchAim.active = m > 0.25; Input.touchAim.x = r.x; Input.touchAim.y = r.y; Input.touchAim.fire = m > 0.8;
    r.el.classList.toggle('fire', m > 0.8);
  }
  // colocación según el tamaño de pantalla (apaisado o vertical)
  function layout() {
    if (!root.firstChild) return;
    const ts = size === 'g' ? 1.18 : 1; root.style.setProperty('--ts', ts);
    // área útil sin la muesca ni la barra de gestos
    const sf = typeof SAFE !== 'undefined' ? SAFE : { l: 0, r: 0, t: 0, b: 0 };
    const VWp = innerWidth - sf.l - sf.r, VHp = innerHeight - sf.t - sf.b, portrait = VHp > VWp;
    const S = 132 * ts, m = 16, B = 54 * ts, U = 74 * ts;
    const put = (el, x, y) => { el.style.left = Math.round(x + sf.l) + 'px'; el.style.top = Math.round(y + sf.t) + 'px'; };
    const L = root.querySelector('#tsL'), R = root.querySelector('#tsR');
    const by = VHp - S - m - 12; put(L, m + 4, by); put(R, VWp - S - m - 4, by);
    // arco de acciones alrededor del joystick derecho
    const cx = VWp - S / 2 - m - 4, cy = by + S / 2, rad = S / 2 + 58 * ts;
    const acts = [['KeyE', 180, U], ['KeyF', 145, B], ['KeyG', 112, B], ['KeyQ', 80, B]];
    for (const [k, deg, sz] of acts) { const a = deg * Math.PI / 180, el = root.querySelector(`.act[data-k="${k}"]`); const rr = k === 'KeyE' ? rad + 8 * ts : rad; put(el, cx + Math.cos(a) * rr - sz / 2, cy - Math.sin(a) * rr - sz / 2); }
    // acción secundaria (termita) justo encima de Usar
    const ue = root.querySelector('.act[data-k="KeyE"]'), he = root.querySelector('.act[data-k="KeyH"]');
    put(he, parseFloat(ue.style.left) - sf.l + (U - B) / 2, parseFloat(ue.style.top) - sf.t - B - 12);
    // fila de estados
    const row = [...root.querySelectorAll('.tb.row:not(.hidden)')];
    let rx, ry, RB = B, gap = 8;
    if (portrait) { rx = m + 4; ry = by - B - 34 * ts - 90 * ts; }
    else {
      // entre el joystick izquierdo y el botón Usar; en pantallas estrechas los botones se encogen para no taparlo
      const x0 = m + S + 22, x1 = parseFloat(ue.style.left) - sf.l - 12;
      const fit = (x1 - x0 - (row.length - 1) * 6) / row.length;
      if (fit < B) { RB = Math.max(44, fit); gap = 6; }
      const rw = row.length * RB + (row.length - 1) * gap;
      rx = Math.max(x0, Math.min((VWp - rw) / 2, x1 - rw)); ry = VHp - RB - m - 6;
    }
    row.forEach((el, i) => { put(el, rx + i * (RB + gap), ry); el.style.width = el.style.height = RB === B ? '' : Math.round(RB) + 'px'; });
    // plano y pausa arriba a la derecha (junto al minimapa)
    const tops = [...root.querySelectorAll('.tb.top')], sb = 46 * ts;
    const hs = clamp(Math.min(VHp / 600, VWp / 1000), 0.62, 1) * ({ s: 0.85, m: 1, l: 1.15 }[(typeof Profile !== 'undefined' && Profile.settings.hud) || 'm']);
    const mapW = VWp / hs < 760 ? 0 : 196 * hs;
    tops.forEach((el, i) => put(el, VWp - mapW - (tops.length - i) * (sb + 8) - 6, 8));
    // bandeja de equipo sobre el botón Equipo
    const g = root.querySelector('#tgear'), gb = root.querySelector('[data-k="gear"]');
    g.style.left = Math.max(8, Math.min(VWp - 8 - 7 * (B + 8) - 16, parseFloat(gb.style.left) - 2 * (B + 8))) + 'px';
    g.style.top = 'auto'; g.style.bottom = (innerHeight - parseFloat(gb.style.top) + 10) + 'px';
    g.style.maxWidth = (VWp - 16) + 'px';
  }
  // estado de los botones según la situación del jugador
  function refresh() {
    if (!isTouch || !visible || !W || !W.player) return;
    root.classList.toggle('mg', !!W.minigame);
    const fpv = typeof fpOn === 'function' && fpOn(), lr = root.querySelector('#tsR .lbl'), ll = root.querySelector('#tsL .lbl');
    if (lr.dataset.fp !== String(fpv)) { lr.dataset.fp = String(fpv); lr.textContent = fpv ? 'Girar · borde = disparar' : 'Apuntar · borde = disparar'; ll.textContent = fpv ? 'Mover' : 'Mover · o toca a la izquierda'; }
    const p = W.player;
    const q = k => root.querySelector(`.tb[data-k="${k}"]:not([data-gear])`);
    const use = q('KeyE'), act = W.acts && W.acts.find(a => a.key === 'KeyE');
    use.classList.toggle('ready', !!act && !act.blocked && !(act.needMask && !p.masked));
    const verb = act ? act.label.split(/[\s:(]/)[0].replace(/le$/, '') : ''; use.querySelector('span').textContent = act ? (act.blocked ? 'Bloqueado' : (verb.length > 2 && verb.length <= 10 ? verb : 'Usar')) : 'Usar';
    use.setAttribute('aria-label', act ? act.label : 'Usar o interactuar');
    q('KeyF').classList.toggle('off', !p.masked || !!p.carry); q('KeyF').classList.toggle('ready', !!W.tdTarget);
    q('KeyQ').classList.toggle('off', !p.masked); q('KeyQ').classList.toggle('ready', !!W.shoutOk);
    const g = q('KeyG'); g.classList.toggle('off', !p.bag && !p.carry); g.querySelector('span').textContent = p.carry ? 'Soltar' : 'Lanzar';
    const hAct = W.acts && W.acts.find(a => a.key === 'KeyH'); q('KeyH').classList.toggle('hidden', !hAct); if (hAct) q('KeyH').setAttribute('aria-label', hAct.label);
    q('KeyR').classList.toggle('off', !(p.masked && p.ammo < p.weapon.mag && p.reserve > 0));
    q('KeyC').classList.toggle('on', p.crouch);
    q('sprint').classList.toggle('on', !!Input.touchSprint);
    const mk = q('KeyM'); if (mk.classList.contains('hidden') !== !!p.masked) { mk.classList.toggle('hidden', p.masked); layout(); } mk.querySelector('span').textContent = p.maskT > 0 ? Math.round(p.maskT / 0.8 * 100) + ' %' : 'Máscara';
    q('Tab').classList.toggle('on', !!W.showMap);
    // bandeja
    const tray = root.querySelector('#tgear'); tray.classList.toggle('hidden', !gearOpen || !!W.minigame);
    q('gear').classList.toggle('on', gearOpen);
    for (const [k, , , f] of GEAR_BTNS) {
      const b = tray.querySelector(`[data-k="${k}"]`), n = f ? (p[f] || 0) : -1;
      const show = f === null || n > 0 || k === 'KeyX';
      b.classList.toggle('hidden', !show); b.classList.toggle('off', f !== null && n <= 0);
      b.querySelector('.badge').textContent = n >= 0 ? n : ''; b.querySelector('.badge').classList.toggle('hidden', n < 0);
    }
  }
  setInterval(refresh, 100);
  addEventListener('resize', layout);
  addEventListener('orientationchange', () => setTimeout(layout, 200));
  // toques sobre el lienzo: minijuegos y francotirador (como ratón) y marcar enemigos tocándolos
  const cvs = document.getElementById('game');
  // joystick flotante: tocar cualquier punto libre de la mitad izquierda coloca ahí el joystick de movimiento
  const playing = () => Game.state === 'play' && W && !W.minigame && !W.sniperMode && !W.showMap && !W.ended;
  cvs.addEventListener('touchstart', e => {
    e.preventDefault();
    if (gearOpen) { gearOpen = false; refresh(); }
    for (const t of e.changedTouches) {
      const L = sticks.L;
      if (visible && playing() && L && L.id === null && t.clientX < innerWidth * 0.42 && t.clientY > innerHeight * 0.3) {
        const el = L.el, w = el.offsetWidth; L.float = true; el.classList.add('floating');
        el.style.left = (t.clientX - w / 2) + 'px'; el.style.top = (t.clientY - w / 2) + 'px';
        L.id = t.identifier; L.ox = t.clientX; L.oy = t.clientY; L.move(t); Sound.init();
        continue;
      }
      // primera persona: deslizar el dedo gira la vista; un toque corto marca (o dispara con el francotirador)
      if (visible && lookable() && look.id === null) { look.id = t.identifier; look.x = look.x0 = t.clientX; look.y = look.y0 = t.clientY; look.t0 = performance.now(); continue; }
      Input.mx = t.clientX; Input.my = t.clientY; Input.mdown = true; Input.mclick = true;
      if (playing()) Input.tapMark = true;
    }
  }, { passive: false });
  const look = { id: null, x: 0, y: 0, x0: 0, y0: 0, t0: 0 };
  const lookable = () => Game.state === 'play' && W && !W.minigame && !W.showMap && !W.ended && typeof fpOn === 'function' && fpOn();
  cvs.addEventListener('touchmove', e => { e.preventDefault(); for (const t of e.changedTouches) { if (sticks.L && t.identifier === sticks.L.id) sticks.L.move(t); else if (t.identifier === look.id) { Input.lookDX += t.clientX - look.x; Input.lookDY += t.clientY - look.y; look.x = t.clientX; look.y = t.clientY; } else { Input.mx = t.clientX; Input.my = t.clientY; } } }, { passive: false });
  const cend = e => { let other = false; for (const t of e.changedTouches) { if (sticks.L && t.identifier === sticks.L.id) sticks.L.end(e); else if (t.identifier === look.id) { look.id = null; if (Math.hypot(t.clientX - look.x0, t.clientY - look.y0) < 12 && performance.now() - look.t0 < 350) { Input.mx = t.clientX; Input.my = t.clientY; Input.mclick = true; Input.tapMark = true; } } else other = true; } if (other) Input.mdown = false; };
  cvs.addEventListener('touchend', cend); cvs.addEventListener('touchcancel', cend);
  if (isTouch) { build(); Input.touchMode = true; document.body.classList.add('touch'); }
  return {
    isTouch,
    show(v) { visible = v && isTouch; gearOpen = false; root.classList.toggle('hidden', !visible); if (visible) { layout(); refresh(); } else { for (const k in Input.keys) Input.keys[k] = false; Input.touchSprint = false; for (const s of Object.values(sticks)) { s.x = s.y = 0; s.id = null; s.el.querySelector('.knob').style.transform = ''; } if (isTouch) apply(); } },
    setSize(v) { size = v || 'n'; layout(); },
    layout
  };
})();
