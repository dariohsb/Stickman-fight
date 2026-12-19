'use strict';
// ===== Interfaz: perfil, menús, contratos, planificación, tienda, resultados y ajustes =====
const SAVE_KEY = 'golpeMaestro.v1';
const DEFAULT_SETTINGS = { sfx: 0.8, music: 0.45, view: 'fp', gfx: 'auto', sens: '1', cones: true, hud: 'm', shake: true, hints: true, coach: true, aimAssist: true, vibrate: true, touchSize: 'n' };
function defaultProfile() { return { cash: 2500, xp: 0, up: {}, weapons: ['pistola'], mask: 'payaso', contracts: [], records: {}, stats: { heists: 0, wins: 0, ghost: 0, best: 0, total: 0 }, settings: { ...DEFAULT_SETTINGS }, lastLoadout: null, seenHelp: false }; }
let Profile = (() => {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && typeof s.cash === 'number') { const p = Object.assign(defaultProfile(), s); p.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) }; p.stats = { ...defaultProfile().stats, ...(s.stats || {}) }; return p; }
  } catch (e) { }
  return defaultProfile();
})();
function saveProfile() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(Profile)); } catch (e) { } }
function applySettings() { Sound.st.sfx = Profile.settings.sfx; Sound.st.music = Profile.settings.music; Sound.apply && Sound.apply(); Touch.setSize && Touch.setSize(Profile.settings.touchSize); }
Sound.st.sfx = Profile.settings.sfx; Sound.st.music = Profile.settings.music;
const repLevel = () => repForXp(Profile.xp);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UP_ICONS = { silenciador: 'gun', chaleco: 'shield', ganzua: 'lock', taladro: 'tools', atleta: 'run', sigilo: 'eyeoff', hacker: 'laptop', bolsillos: 'bag' };

function genContract(targetId) {
  const lvl = repLevel();
  const avail = TARGETS.filter(t => t.rep <= lvl);
  const tg = targetId ? TARGET[targetId] : rnd.pick(avail);
  const keys = Object.keys(MODS);
  const nm = rnd.chance(0.25) ? 0 : rnd.chance(0.6) ? 1 : 2;
  const mods = [];
  while (mods.length < nm) { const m = rnd.pick(keys); if (!mods.includes(m) && !(m === 'laseres' && !tg.lasers)) mods.push(m); }
  return { id: 'c' + Date.now().toString(36) + rnd.int(0, 9999), target: tg.id, seed: rnd.int(1, 2 ** 30), night: rnd.chance(tg.nightChance), mods, diff: 'normal', bonus: pickBonus(tg) };
}
function ensureContracts() {
  const lvl = repLevel();
  Profile.contracts = (Profile.contracts || []).filter(c => TARGET[c.target] && TARGET[c.target].rep <= lvl);
  for (const c of Profile.contracts) if (!c.bonus) c.bonus = pickBonus(TARGET[c.target]);
  Profile.records = Profile.records || {};
  const have = new Set(Profile.contracts.map(c => c.target));
  for (const t of TARGETS) if (t.rep <= lvl && !have.has(t.id) && Profile.contracts.length < 6) Profile.contracts.push(genContract(t.id));
  while (Profile.contracts.length < Math.min(4, 2 + lvl)) Profile.contracts.push(genContract());
  saveProfile();
}

// ---------- utilidades de pantalla ----------
const UI = document.getElementById('ui');
let screenBack = null; // acción de «volver» con Esc
function el(html, back = null) {
  UI.innerHTML = html; UI.classList.remove('hidden'); UI.scrollTop = 0; screenBack = back;
  const af = UI.querySelector('[data-autofocus]'); if (af && lastInputKeyboard) af.focus({ preventScroll: true });
  return UI;
}
let lastInputKeyboard = false;
addEventListener('keydown', () => { lastInputKeyboard = true; }, true);
addEventListener('pointerdown', () => { lastInputKeyboard = false; }, true);
function on(sel, ev, fn) { UI.querySelectorAll(sel).forEach(e => e.addEventListener(ev, x => { Sound.init(); Sound.play('ui', 0.6); fn(x, e); })); }
function starsHtml(n) { let s = '<span class="stars" role="img" aria-label="Dificultad ' + n + ' de 5">'; for (let k = 0; k < 5; k++) s += icon('star', k < n ? '' : 'off'); return s + '</span>'; }
function topbar() {
  const lvl = repLevel(), cur = xpForLevel(lvl), nxt = xpForLevel(lvl + 1);
  return `<div class="topbar"><div class="cash" aria-label="Dinero">${fmt$(Profile.cash)}</div><div class="rep"><b><span>REPUTACIÓN ${lvl}</span><span>${Math.round(clamp((Profile.xp - cur) / (nxt - cur) * 100, 0, 100))} %</span></b><div class="xpbar" role="progressbar" aria-label="Progreso de reputación" aria-valuenow="${Profile.xp - cur}" aria-valuemax="${nxt - cur}"><i style="width:${clamp((Profile.xp - cur) / (nxt - cur) * 100, 0, 100)}%"></i></div><small>${Profile.xp - cur} / ${nxt - cur} XP</small></div></div>`;
}
function toast(t) { document.querySelectorAll('.toast').forEach(x => x.remove()); const d = document.createElement('div'); d.className = 'toast'; d.setAttribute('role', 'status'); d.innerHTML = icon('warn') + '<span></span>'; d.lastChild.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2400); }
// diálogo de confirmación propio (confirm() no está disponible en todos los marcos)
let dialogOpen = null;
function ask({ title, text, ok = 'Aceptar', cancel = 'Cancelar', danger = false }) {
  return new Promise(res => {
    const root = document.getElementById('dialog-root');
    const prev = document.activeElement;
    root.innerHTML = `<div class="dlg-back"><div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlg-t" aria-describedby="dlg-p"><h3 id="dlg-t">${danger ? icon('warn') : ''}<span></span></h3><p id="dlg-p"></p><div class="row-btns"><button class="btn" id="dlg-no">${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'gold'}" id="dlg-ok">${esc(ok)}</button></div></div></div>`;
    root.querySelector('#dlg-t span').textContent = title; root.querySelector('#dlg-p').textContent = text;
    const close = v => { root.innerHTML = ''; dialogOpen = null; prev && prev.focus && prev.focus({ preventScroll: true }); res(v); };
    dialogOpen = () => close(false);
    root.querySelector('#dlg-ok').onclick = () => { Sound.play('ui', 0.6); close(true); };
    root.querySelector('#dlg-no').onclick = () => { Sound.play('ui', 0.6); close(false); };
    root.querySelector('.dlg-back').onclick = e => { if (e.target.classList.contains('dlg-back')) close(false); };
    root.querySelector('#dlg-no').focus({ preventScroll: true });
  });
}

// ---------- planos (canvas estilo blueprint) ----------
const levelCache = new Map();
function levelFor(contract, diff, assets) {
  const key = contract.id + '|' + (diff || contract.diff) + '|' + (assets || []).join(',');
  if (!levelCache.has(key)) { if (levelCache.size > 24) levelCache.clear(); levelCache.set(key, genLevel({ ...contract, diff: diff || contract.diff, assets: assets || [] })); }
  return levelCache.get(key);
}
function drawBlueprint(cnv, L, full, col) {
  const dpr = Math.min(2, devicePixelRatio || 1);
  const cw = cnv.clientWidth || 360, ch = cnv.clientHeight || 128;
  cnv.width = Math.round(cw * dpr); cnv.height = Math.round(ch * dpr);
  const c = cnv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#0b1a2c'; c.fillRect(0, 0, cw, ch);
  const x0 = L.bx - 3, y0 = L.by - 2, x1 = L.bx + L.bw + 3, y1 = L.roadBot + 1;
  const s = Math.min(cw / (x1 - x0), ch / (y1 - y0)), ox = (cw - (x1 - x0) * s) / 2 - x0 * s, oy = (ch - (y1 - y0) * s) / 2 - y0 * s;
  // cuadrícula
  c.lineWidth = 1;
  for (let x = Math.floor(x0); x <= x1; x++) { c.strokeStyle = x % 5 ? 'rgba(120,180,255,0.05)' : 'rgba(120,180,255,0.12)'; c.beginPath(); c.moveTo(ox + x * s, 0); c.lineTo(ox + x * s, ch); c.stroke(); }
  for (let y = Math.floor(y0); y <= y1; y++) { c.strokeStyle = y % 5 ? 'rgba(120,180,255,0.05)' : 'rgba(120,180,255,0.12)'; c.beginPath(); c.moveTo(0, oy + y * s); c.lineTo(cw, oy + y * s); c.stroke(); }
  // calle
  c.fillStyle = 'rgba(120,180,255,0.07)'; c.fillRect(0, oy + L.roadTop * s, cw, (L.roadBot - L.roadTop + 1) * s);
  c.strokeStyle = 'rgba(170,210,255,0.35)'; c.setLineDash([6, 5]); c.beginPath(); c.moveTo(0, oy + (L.roadTop + L.roadBot + 1) / 2 * s); c.lineTo(cw, oy + (L.roadTop + L.roadBot + 1) / 2 * s); c.stroke(); c.setLineDash([]);
  const bx = ox + L.bx * s, by = oy + L.by * s, bw = L.bw * s, bh = L.bh * s;
  if (full) {
    for (const r of L.rooms) { c.fillStyle = r.role === 'boveda' ? 'rgba(59,225,255,0.22)' : 'rgba(80,150,255,0.07)'; c.fillRect(ox + r.x * s, oy + r.y * s, r.w * s, r.h * s); }
    for (let y = L.by - 1; y <= L.by + L.bh + 1; y++) for (let x = L.bx - 1; x <= L.bx + L.bw + 1; x++) {
      if (!L.inB(x, y)) continue; const t = L.tile[L.idx(x, y)];
      if (t === TL.WALL) c.fillStyle = 'rgba(190,220,255,0.9)'; else if (t === TL.WIN) c.fillStyle = 'rgba(110,190,255,0.8)'; else if (t === TL.DOOR) c.fillStyle = col || '#f2c14e'; else continue;
      c.fillRect(ox + x * s, oy + y * s, Math.ceil(s), Math.ceil(s));
    }
    if (s > 4.5) { c.font = `600 ${Math.max(8, Math.min(11, s * 1.6))}px Barlow, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (const r of L.rooms) if (r.w * s > 46) { c.fillStyle = r.role === 'boveda' ? '#9fe6ff' : 'rgba(190,220,255,0.65)'; c.fillText(r.name, ox + (r.x + r.w / 2) * s, oy + (r.y + r.h / 2) * s); } }
  } else {
    c.save(); c.beginPath(); c.rect(bx, by, bw, bh); c.clip();
    c.strokeStyle = 'rgba(120,180,255,0.16)'; c.lineWidth = 1.2;
    for (let k = -bh; k < bw; k += 9) { c.beginPath(); c.moveTo(bx + k, by + bh); c.lineTo(bx + k + bh, by); c.stroke(); }
    c.restore();
    c.strokeStyle = 'rgba(190,220,255,0.85)'; c.lineWidth = 2; c.strokeRect(bx, by, bw, bh);
    c.fillStyle = 'rgba(190,220,255,0.35)'; c.font = `400 ${Math.min(bh * 0.6, 48)}px "Bebas Neue", Impact, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('?', bx + bw / 2, by + bh / 2 + 2);
  }
  // furgoneta
  const v = L.vanZone; c.fillStyle = 'rgba(111,220,140,0.85)'; c.fillRect(ox + v.x0 / T * s, oy + v.y0 / T * s, (v.x1 - v.x0) / T * s, (v.y1 - v.y0) / T * s);
}

// ---------- demo de fondo ----------
function startDemo() {
  const tg = rnd.pick(TARGETS.filter(t => t.id !== 'super'));
  const c = { target: tg.id, seed: rnd.int(1, 1e9), night: rnd.chance(0.6), mods: [], diff: 'normal' };
  startWorld(c, { weapon: 'pistola', gear: {}, assets: [] }, Profile, true);
  Game.state = 'demo'; Game.paused = false;
  document.body.classList.remove('playing');
}

// ---------- menú principal ----------
function showMenu() {
  if (Game.state !== 'demo') startDemo();
  const st = Profile.stats;
  el(`<div class="screen menu">
    ${topbar()}
    <main class="menu-main">
      <div class="logo"><div class="kicker">Atracos tácticos · sigilo o acción</div><h1>GOLPE<span>MAESTRO</span></h1><p>Planea el golpe, entra sin que te vean y sal con el botín antes de que llegue la policía.</p></div>
      <nav class="menu-buttons" aria-label="Menú principal">
        <button class="mbtn primary" id="play" data-autofocus><span class="ico">${icon('play')}</span><span><b>Jugar</b><small>Elige un contrato del tablón</small></span><span class="chev">${icon('next')}</span></button>
        <button class="mbtn" id="shop"><span class="ico">${icon('home')}</span><span><b>Guarida</b><small>Armas, mejoras y máscaras</small></span><span class="chev">${icon('next')}</span></button>
        <button class="mbtn" id="help"><span class="ico">${icon('book')}</span><span><b>Cómo jugar</b><small>Controles y consejos de sigilo</small></span><span class="chev">${icon('next')}</span></button>
        <button class="mbtn" id="settings"><span class="ico">${icon('sliders')}</span><span><b>Ajustes</b><small>Sonido, interfaz y accesibilidad</small></span><span class="chev">${icon('next')}</span></button>
      </nav>
    </main>
    <div class="menu-foot">
      <span class="chip">${icon('target')} Golpes <b>${st.heists}</b></span>
      <span class="chip">${icon('check')} Éxitos <b>${st.wins}</b></span>
      <span class="chip">${icon('eyeoff')} Fantasma <b>${st.ghost}</b></span>
      <span class="chip">${icon('trophy')} Mejor golpe <b>${fmt$(st.best)}</b></span>
    </div>
  </div>`);
  on('#play', 'click', () => { if (!Profile.seenHelp) { Profile.seenHelp = true; saveProfile(); showHelp(showBoard); } else showBoard(); });
  on('#shop', 'click', () => showShop('armas'));
  on('#help', 'click', () => showHelp(showMenu));
  on('#settings', 'click', () => showSettings(showMenu));
}

// ---------- tablón de contratos ----------
function estimateRange(tg) { return { super: 4000, joyeria: 30000, banco: 45000, casino: 80000, museo: 120000, reserva: 160000 }[tg.id]; }
function showBoard() {
  ensureContracts();
  const lvl = repLevel();
  const cards = Profile.contracts.map((c, i) => {
    const tg = TARGET[c.target];
    return `<article class="card contract" data-i="${i}" style="--c:${tg.color}">
      <div class="bp"><canvas data-bp="${i}" aria-hidden="true"></canvas><span class="tag">${icon(c.night ? 'moon' : 'sun')} ${c.night ? 'Noche' : 'Día'}</span><span class="stamp">${esc(tg.sign)}</span></div>
      <div class="body">
        <div class="c-row"><h3 class="c-name">${esc(tg.name)}</h3>${starsHtml(tg.stars)}</div>
        ${recordHtml(tg.id)}<p>${esc(tg.desc)}</p>
        <div class="mods">${c.mods.length ? c.mods.map(m => `<span class="mod ${MODS[m].good ? 'good' : 'bad'}" title="${esc(MODS[m].desc)}">${icon(MODS[m].icon)} ${esc(MODS[m].name)}</span>`).join('') : '<span class="mod">Sin condiciones especiales</span>'}${bonusHtml(c)}</div>
        <div class="c-foot"><span>Botín potencial<b>hasta ${fmt$(estimateRange(tg))}+</b></span><button class="btn gold plan-btn" data-i="${i}" aria-label="Planificar ${esc(tg.name)}">Planificar ${icon('next')}</button></div>
      </div>
    </article>`;
  }).join('');
  const locked = TARGETS.filter(t => t.rep > lvl).map(t => `<div class="card locked" style="--c:${t.color}"><div class="c-name">${icon('lock')} ${esc(t.name)}</div>${starsHtml(t.stars)}<p>Se desbloquea con reputación ${t.rep}.</p></div>`).join('');
  el(`<div class="screen board"><div class="wrap">${topbar()}
    <div class="head"><button class="btn small" id="back">${icon('back')} Menú</button><h2>Tablón de contratos<small>Cada edificio se genera de nuevo en cada contrato</small></h2><button class="btn small" id="refresh">${icon('refresh')} Nuevos contratos · $500</button></div>
    <div class="grid">${cards}${locked}</div>
  </div></div>`, showMenu);
  requestAnimationFrame(() => UI.querySelectorAll('canvas[data-bp]').forEach(cv => { const c = Profile.contracts[+cv.dataset.bp]; drawBlueprint(cv, levelFor(c), false, TARGET[c.target].color); }));
  on('#back', 'click', showMenu);
  on('#refresh', 'click', () => { if (Profile.cash < 500) { toast('No tienes suficiente dinero'); return; } Profile.cash -= 500; Profile.contracts = []; ensureContracts(); showBoard(); });
  UI.querySelectorAll('.contract').forEach(card => card.addEventListener('click', e => { Sound.init(); Sound.play('ui', 0.6); plan = null; showPlan(Profile.contracts[+card.dataset.i]); }));
}

// ---------- planificación ----------
// ---------- consejos de planificación: qué te vas a encontrar y qué herramienta resuelve cada problema ----------
function planAdvice(L, contract) {
  const tg = L.tg, out = [];
  const civs = L.civSpecs.filter(c => !c.outside).length, cams = L.camSpecs.length, lasers = L.laserSpecs.length;
  const manager = L.open && L.hasKeycardDoors && tg.staff[1] > 0;
  out.push(['eye', L.open ? '<b>Reconocimiento:</b> entra sin máscara. En las zonas públicas nadie sospecha; el suelo oscuro es zona privada y si te pillan allí te echan.' : '<b>De noche:</b> todo el edificio es zona privada y empiezas con la máscara puesta. Agáchate en las zonas oscuras y evita las linternas.']);
  out.push(['camera', L.security ? '<b>Cámaras:</b> las vigila un guardia en la sala de seguridad. Si lo derribas o hackeas su terminal, dejan de avisar.' : '<b>Cámaras:</b> nadie las vigila, así que avisan solas. Esquiva sus conos o ciégalas con el hacker, el ECM, el apagón o un disparo silenciado.']);
  if (L.vault) {
    const src = [];
    if (L.codeNote) src.push('apuntado en algún despacho o taquilla');
    if (manager) src.push('lo sabe el gerente');
    if (L.terminal) src.push('está en el terminal de seguridad');
    out.push(['vault', '<b>Bóveda:</b> el código la abre en silencio' + (src.length ? ' (' + src.join('; ') + ')' : '') + '. Sin código: taladro (ruidoso, se atasca) o termita (rápida y muy ruidosa).']);
  } else out.push(['lock', '<b>Sin bóveda:</b> el botín está en la caja fuerte del encargado, las cajas registradoras y el almacén.']);
  out.push(['fist', `<b>Guardias:</b> derríbalos por la espalda. Su buscapersonas sonará: responde manteniendo Usar (máximo ${contract.mods.includes('buscas') ? 2 : DIFF[contract.diff || 'normal'].pagers}) y esconde el cuerpo en una taquilla.`]);
  if (L.open && civs) out.push(['shout', `<b>Civiles (${civs}):</b> si te ven con máscara, llamarán a la policía. Grita para que se tiren al suelo, átalos y llévatelos de la vista de los guardias.`]);
  if (lasers) out.push(['warn', '<b>Láseres:</b> cruzarlos dispara la alarma. Pasa cuando parpadeen o apágalos con el apagón o el terminal.']);
  if (L.inter.some(i => i.kind === 'case')) out.push(['gem', '<b>Vitrinas:</b> romperlas hace ruido. El cortavidrios las abre en silencio.']);
  if (['banco', 'casino', 'museo', 'reserva'].includes(tg.id)) out.push(['shield', '<b>Perros guardianes:</b> probables. Huelen a los intrusos aunque no te vean: lleva monedas para distraerlos o una granada cegadora.']);
  if (L.open && ['joyeria', 'banco', 'casino', 'reserva'].includes(tg.id)) out.push(['users', '<b>Policía de paisano:</b> el informador cree que hay agentes entre los clientes. Llevan pinganillo y no se asustan al gritar: márcalos antes de actuar.']);
  if (L.vents && L.vents.length) out.push(['door', `<b>Conductos:</b> ${L.vents.length} rejilla${L.vents.length > 1 ? 's' : ''} de ventilación comunican salas: rutas para evitar cámaras y guardias.`]);
  return out;
}
function planRecommend(L, contract, reveal) {
  const r = {}, civs = L.civSpecs.filter(c => !c.outside).length, cams = L.camSpecs.length;
  if (L.inter.some(i => i.kind === 'case')) r.cortavidrios = 'Hay vitrinas';
  if (L.open && civs >= 4) r.bridas = 'Muchos civiles';
  if (L.open && civs >= 4) r.ecm = 'Corta sus llamadas';
  else if (!L.security && cams >= 4) r.ecm = 'Cámaras sin vigilante';
  if (!L.security && cams >= 3) r.hacker = 'Cámaras sin vigilante';
  if (cams >= 7) r.humo = 'Muchas cámaras';
  if (!reveal) r.planos = 'No conoces el edificio';
  if (L.hasKeycardDoors) r.topo = 'Puertas con tarjeta';
  if (L.vault && !L.codeNote && !L.terminal) r.termita = 'Código difícil de conseguir';
  if (L.guardSpecs.length >= 6) r.tirador = 'Muchos guardias';
  return r;
}
let plan = null;
function showPlan(contract) {
  const tg = TARGET[contract.target];
  const prev = Profile.lastLoadout || {};
  plan = plan && plan.contract === contract ? plan : { contract, diff: contract.diff || 'normal', weapon: Profile.weapons.includes(prev.weapon) ? prev.weapon : 'pistola', gear: {}, assets: [] };
  const cost = () => Object.entries(plan.gear).reduce((a, [k, v]) => a + GEAR[k].price * v, 0) + plan.assets.reduce((a, k) => a + ASSETS[k].price, 0);
  const render = (focusSel) => {
    const L = levelFor(contract, plan.diff, plan.assets);
    const reveal = plan.assets.includes('planos') || contract.mods.includes('planos');
    const c = cost();
    const rec = planRecommend(L, contract, reveal);
    const police = Math.round(tg.police * DIFF[plan.diff].police * (plan.assets.includes('conductor') ? 1.5 : 1) * (contract.mods.includes('alerta') ? 0.6 : 1));
    const scroll = UI.scrollTop;
    el(`<div class="screen plan"><div class="wrap">${topbar()}
      <div class="head"><button class="btn small" id="back">${icon('back')} Contratos</button><h2>Planificación<small>${esc(tg.name)} · ${contract.night ? 'de noche' : 'de día'}</small></h2><span></span></div>
      <div class="plan-grid">
        <div class="col">
          <section class="card" style="--c:${tg.color}" aria-label="Informe del objetivo">
            <div class="c-row"><h3 class="c-name">${esc(tg.name)}</h3>${starsHtml(tg.stars)}</div>
            <div class="bpview" style="margin-top:12px"><canvas id="bpc" style="height:${Math.round(220)}px" aria-label="${reveal ? 'Planos del edificio' : 'Planos no disponibles'}" role="img"></canvas></div>
            ${reveal ? '' : '<p class="muted">Sin planos: compra el activo «Planos del edificio» o explora de incógnito para descubrir la distribución.</p>'}
            ${contract.mods.length ? `<div class="mods" style="margin-top:10px">${contract.mods.map(m => `<span class="mod ${MODS[m].good ? 'good' : 'bad'}">${icon(MODS[m].icon)} ${esc(MODS[m].name)}: ${esc(MODS[m].desc)}</span>`).join('')}</div>` : ''}
            <div class="mods" style="margin-top:8px">${bonusHtml(contract)}<span class="mod">${icon('warn')} Imprevistos: ${tg.stars <= 1 ? 'uno' : 'dos'} a lo largo del golpe</span></div>
            <div class="intel">
              <div>${icon('target')}<span>Botín mínimo del contrato: <b>${fmt$(L.minTake)}</b></span></div>
              ${tg.special ? `<div>${icon('gem')}<span>Objetivo opcional: <b>${esc(tg.special.name)}</b> (${fmt$(L.specialValue)})</span></div>` : ''}
              <div>${icon('shield')}<span>Guardias: <b>${reveal ? L.guardSpecs.length : '¿?'}</b> · Cámaras: <b>${reveal ? L.camSpecs.length : '¿?'}</b></span></div>
              <div>${icon('bell')}<span>Si salta la alarma, la policía llega en <b>~${police} s</b></span></div>
            </div>
          </section>
          <section class="card" aria-label="Cómo abordarlo en sigilo"><h3>${icon('eyeoff')} Cómo hacerlo sin que salte la alarma</h3><div class="intel advice">${planAdvice(L, contract).map(([i, t]) => `<div>${icon(i)}<span>${keyText(t)}</span></div>`).join('')}</div></section>
          <section class="card"><h3>${icon('warn')} Dificultad</h3><div class="seg" role="group" aria-label="Dificultad">${DIFFS.map(d => `<button class="btn small" aria-pressed="${plan.diff === d.id}" data-d="${d.id}">${esc(d.name)}<small>×${d.pay} botín</small></button>`).join('')}</div></section>
        </div>
        <div class="col">
          <section class="card"><h3>${icon('gun')} Arma</h3><div class="list" role="radiogroup" aria-label="Arma">${Object.entries(WEAPONS).filter(([k]) => Profile.weapons.includes(k)).map(([k, w]) => `<button class="opt ${plan.weapon === k ? 'sel' : ''}" role="radio" aria-checked="${plan.weapon === k}" data-w="${k}"><b>${esc(w.name)}</b><small>${esc(w.desc)}${w.silencable && Profile.up.silenciador ? ' · Silenciada' : ''}</small></button>`).join('')}</div>${Profile.weapons.length < 4 ? '<p class="muted" style="font-size:13px">Compra más armas en la Guarida.</p>' : ''}</section>
          <section class="card"><h3>${icon('bag')} Equipo</h3><div class="list">${Object.entries(GEAR).map(([k, g]) => { const n = plan.gear[k] || 0, max = k === 'cortavidrios' ? 1 : 3; return `<div class="opt row gear"><span class="ic">${icon(g.icon)}</span><div><div class="nm"><b>${esc(g.name)}</b><span class="price">${fmt$(g.price)}</span></div>${rec[k] ? `<span class="rec">${icon('star')} Recomendado · ${esc(rec[k])}</span>` : ''}<small>${esc(keyText(g.desc, true))}</small></div><div class="qty"><button class="q" data-g="${k}" data-v="-1" aria-label="Quitar ${esc(g.name)}" ${n <= 0 ? 'disabled' : ''}>−</button><b aria-live="polite">${n}</b><button class="q" data-g="${k}" data-v="1" aria-label="Añadir ${esc(g.name)} (${fmt$(g.price)})" ${n >= max ? 'disabled' : ''}>+</button></div></div>`; }).join('')}</div></section>
        </div>
        <div class="col">
          <section class="card"><h3>${icon('users')} Activos</h3><div class="list">${Object.entries(ASSETS).map(([k, a]) => `<button class="opt row ${plan.assets.includes(k) ? 'sel' : ''}" aria-pressed="${plan.assets.includes(k)}" data-a="${k}"><span class="ic">${icon(a.icon)}</span><div><b>${esc(a.name)}</b>${rec[k] ? `<span class="rec">${icon('star')} Recomendado · ${esc(rec[k])}</span>` : ''}<small>${esc(keyText(a.desc, true))}</small></div><span class="price">${fmt$(a.price)}</span></button>`).join('')}</div></section>
          <section class="card"><h3>${icon('mask')} Máscara</h3><div class="masks" role="radiogroup" aria-label="Máscara">${MASKS.map(m => { const lk = m.rep > repLevel(); return `<button class="mask ${Profile.mask === m.id ? 'sel' : ''} ${lk ? 'lock' : ''}" role="radio" aria-checked="${Profile.mask === m.id}" data-m="${m.id}" aria-label="${esc(m.name)}${lk ? ', bloqueada hasta reputación ' + m.rep : ''}"><canvas width="88" height="88" data-mask="${m.id}"></canvas>${lk ? icon('lock') : esc(m.name.split(' ')[0])}</button>`; }).join('')}</div></section>
          <section class="card summary" aria-label="Resumen"><div class="sumrow"><span>Coste de la preparación</span><b>${fmt$(c)}</b></div><div class="sumrow"><span>Tu dinero</span><b>${fmt$(Profile.cash)}</b></div><div class="sumrow pos"><span>Te quedará</span><b>${fmt$(Math.max(0, Profile.cash - c))}</b></div>
            <button class="btn big gold" id="go" data-autofocus ${c > Profile.cash ? 'disabled' : ''}>${c > Profile.cash ? 'Dinero insuficiente' : 'Empezar el golpe'}</button></section>
        </div>
      </div></div></div>`, showBoard);
    UI.scrollTop = scroll;
    UI.querySelectorAll('canvas[data-mask]').forEach(cnv => drawMaskIcon(cnv, MASKS.find(m => m.id === cnv.dataset.mask)));
    requestAnimationFrame(() => { const cv = UI.querySelector('#bpc'); if (cv) drawBlueprint(cv, L, reveal, tg.color); });
    if (focusSel) { const f = UI.querySelector(focusSel); if (f) f.focus({ preventScroll: true }); }
    on('#back', 'click', showBoard);
    on('[data-d]', 'click', (e, n) => { plan.diff = n.dataset.d; render(`[data-d="${n.dataset.d}"]`); });
    on('[data-w]', 'click', (e, n) => { plan.weapon = n.dataset.w; render(`[data-w="${n.dataset.w}"]`); });
    on('.q', 'click', (e, n) => { const k = n.dataset.g; plan.gear[k] = clamp((plan.gear[k] || 0) + (+n.dataset.v), 0, k === 'cortavidrios' ? 1 : 3); render(`.q[data-g="${k}"][data-v="${n.dataset.v}"]:not(:disabled), .q[data-g="${k}"]`); });
    on('[data-a]', 'click', (e, n) => { const k = n.dataset.a; plan.assets = plan.assets.includes(k) ? plan.assets.filter(x => x !== k) : [...plan.assets, k]; render(`[data-a="${k}"]`); });
    on('[data-m]', 'click', (e, n) => { const m = MASKS.find(x => x.id === n.dataset.m); if (m.rep > repLevel()) { toast('Necesitas reputación ' + m.rep); return; } Profile.mask = m.id; saveProfile(); render(`[data-m="${m.id}"]`); });
    on('#go', 'click', () => { const c2 = cost(); if (c2 > Profile.cash) return; Profile.cash -= c2; launchHeist(contract, { weapon: plan.weapon, gear: { ...plan.gear }, assets: [...plan.assets] }); });
  };
  render();
}
function drawMaskIcon(cnv, m) { const c = cnv.getContext('2d'), s = cnv.width; c.clearRect(0, 0, s, s); c.save(); c.translate(s / 2, s / 2); c.scale(s / 17, s / 17); c.rotate(-Math.PI / 2); drawHead(c, 0, 0, { pal: PAL.player, mask: m }); c.restore(); }

// ---------- partida ----------
let current = null;
function launchHeist(contract, loadout) {
  Sound.init();
  contract.diff = plan ? plan.diff : contract.diff;
  Profile.lastLoadout = loadout; saveProfile();
  current = { contract: { ...contract, assets: loadout.assets }, loadout };
  UI.innerHTML = ''; UI.classList.add('hidden'); screenBack = null;
  Game.state = 'play'; Game.paused = false;
  document.body.classList.add('playing');
  startWorld(current.contract, loadout, Profile, false);
  Touch.show(true);
  if (Touch.isTouch && innerHeight > innerWidth * 1.15) setTimeout(() => toast('Consejo: gira el móvil en horizontal para ver más del edificio'), 1200);
  cv.focus && cv.focus();
}
function gradeOf(res) { return res.grade || gradeScore(res).grade; }
function recordHtml(tid) { const r = (Profile.records || {})[tid]; return r ? `<span class="rec" title="Tu mejor golpe aquí">${icon('trophy')} ${r.grade} · ${fmt$(r.payout)}</span>` : ''; }
function bonusHtml(c) { const B = c.bonus && BONUSES[c.bonus]; return B ? `<span class="mod bonus" title="Objetivo extra opcional">${icon(B.icon)} ${esc(B.name)}: ${esc(B.text(TARGET[c.target]))} · +${Math.round(B.pct * 100)} %</span>` : ''; }
Game.onEnd = (res) => {
  Touch.show(false);
  document.body.classList.remove('playing');
  Profile.stats.heists++;
  if (res.escaped) { Profile.stats.wins++; if (res.stealth) Profile.stats.ghost++; Profile.stats.best = Math.max(Profile.stats.best, res.payout); Profile.stats.total += res.payout; }
  const lvlBefore = repLevel();
  const tid = res.contract.target, prevRec = (Profile.records = Profile.records || {})[tid];
  const g0 = gradeOf(res); let newRec = false;
  if (res.escaped && (!prevRec || GRADES.indexOf(g0) > GRADES.indexOf(prevRec.grade) || (g0 === prevRec.grade && res.payout > prevRec.payout))) { Profile.records[tid] = { grade: g0, payout: Math.max(res.payout, prevRec ? prevRec.payout : 0), time: res.time }; newRec = true; }
  else if (res.escaped && prevRec && res.payout > prevRec.payout) prevRec.payout = res.payout;
  Profile.cash += res.payout; Profile.xp += res.xp;
  const lvlAfter = repLevel();
  Profile.contracts = Profile.contracts.filter(c => c.id !== res.contract.id);
  ensureContracts(); saveProfile();
  Game.paused = true;
  const unlocked = TARGETS.filter(t => t.rep > lvlBefore && t.rep <= lvlAfter);
  const g = gradeOf(res);
  el(`<div class="screen center results ${res.escaped ? 'win' : 'lose'}">
    <div class="res-card" role="dialog" aria-labelledby="res-t"><div class="res-a">
      <div class="grade ${g === 'C' || g === 'F' ? 'c' : ''}" aria-label="Nota ${g}">${g}</div>
      <h2 class="res-title" id="res-t">${res.escaped ? (res.stealth ? 'Golpe fantasma' : 'Golpe completado') : 'Golpe fallido'}</h2>
      <div class="res-sub">${res.escaped ? esc(TARGET[res.contract.target].name) + ' · ' + fmtTime(res.time) : esc(res.reason)}
      ${res.escaped ? `<div class="res-score">Puntuación ${res.score}/100${newRec ? ' · <b class="newrec">¡Nuevo récord!</b>' : prevRec ? ' · Récord: ' + prevRec.grade : ''}</div>` : ''}
      ${res.events && res.events.length ? `<div class="res-events">${res.events.map(id => `<span class="mod">${icon(EVENTS[id].icon)} ${esc(EVENTS[id].name)}</span>`).join('')}</div>` : ''}</div>
      </div><div class="res-b">
      <div class="res-lines">${res.lines.map(([l, v]) => `<div class="sumrow ${v < 0 ? 'neg' : v > 0 ? 'pos' : ''}"><span>${esc(l)}</span><b>${v ? fmt$(v) : '—'}</b></div>`).join('')}</div>
      <div class="res-total"><span>Cobras</span><b id="payout" aria-live="polite">${fmt$(0)}</b></div>
      <div class="res-xp">+${res.xp} XP ${lvlAfter > lvlBefore ? `<b class="lvlup">¡Reputación ${lvlAfter}!</b>` : ''}</div>
      ${unlocked.length ? `<div class="unlock">${icon('unlock')} Nuevo objetivo: ${unlocked.map(t => esc(t.name)).join(', ')}</div>` : ''}
      <div class="res-stats"><div><b>${res.stats.kos}</b>Derribos</div><div><b>${res.stats.kills}</b>Bajas</div><div><b>${res.stats.tied}</b>Rehenes</div><div><b>${res.stats.detections}</b>Detecciones</div></div>
      <div class="row-btns"><button class="btn" id="retry">${icon('refresh')} Repetir contrato</button><button class="btn gold" id="cont" data-autofocus>Continuar ${icon('next')}</button></div>
    </div></div></div>`, () => { showBoard(); startDemo(); });
  // cuenta progresiva del pago
  const out = UI.querySelector('#payout'), t0 = performance.now(), dur = Math.min(1600, 400 + res.payout / 60);
  const tick = now => { if (!out.isConnected) return; const f = clamp((now - t0) / dur, 0, 1); out.textContent = fmt$(Math.round(res.payout * (1 - Math.pow(1 - f, 3)))); if (f < 1) requestAnimationFrame(tick); else if (res.payout > 0) Sound.play('cash', 0.6); };
  requestAnimationFrame(tick);
  on('#cont', 'click', () => { showBoard(); startDemo(); });
  on('#retry', 'click', () => { const c = { ...res.contract, id: 'c' + Date.now().toString(36) }; delete c.assets; Profile.contracts.unshift(c); saveProfile(); plan = null; showPlan(c); startDemo(); });
};

// ---------- pausa ----------
function showPause() {
  Game.paused = true; if (typeof FP !== 'undefined') FP.release();
  Touch.show(false);
  const total = W.secured + W.pocket;
  el(`<div class="screen center pause"><div class="res-card" role="dialog" aria-labelledby="pz-t">
    <h2 class="res-title" id="pz-t">Pausa</h2>
    <div class="res-sub">${esc(W.tg.name)} · ${fmtTime(W.t)} · ${fmt$(total)} de ${fmt$(W.L.minTake)}${W.alarm ? ' · alarma activada' : ' · sin alarma'}</div>
    <div class="row-btns col"><button class="btn gold big" id="resume" data-autofocus>${icon('play')} Continuar</button><button class="btn" id="help">${icon('book')} Controles</button><button class="btn" id="settings">${icon('sliders')} Ajustes</button><button class="btn" id="restart">${icon('refresh')} Reiniciar golpe</button><button class="btn danger" id="quit">${icon('door')} Abandonar el golpe</button></div>
  </div></div>`, resume);
  on('#resume', 'click', resume);
  on('#help', 'click', () => showHelp(showPause));
  on('#settings', 'click', () => showSettings(showPause));
  on('#restart', 'click', async () => { if (!await ask({ title: 'Reiniciar el golpe', text: 'Empezarás desde la furgoneta con el mismo equipo. Perderás lo que lleves robado.', ok: 'Reiniciar' })) return; UI.classList.add('hidden'); screenBack = null; Game.paused = false; startWorld(current.contract, current.loadout, Profile, false); Touch.show(true); });
  on('#quit', 'click', async () => { if (!await ask({ title: 'Abandonar el golpe', text: 'El golpe contará como fallido y no cobrarás nada.', ok: 'Abandonar', danger: true })) return; Game.paused = false; UI.classList.add('hidden'); screenBack = null; endHeist(false, 'Has abandonado el golpe'); });
}
function resume() { UI.innerHTML = ''; UI.classList.add('hidden'); screenBack = null; Game.paused = false; Touch.show(true); Input.lookDX = Input.lookDY = 0; if (typeof FP !== 'undefined' && fpOn()) FP.lock(); }
addEventListener('keydown', e => {
  if (e.code !== 'Escape' && e.code !== 'KeyP' && e.code !== 'Backspace') return;
  if (dialogOpen) { if (e.code === 'Escape') { e.preventDefault(); dialogOpen(); } return; }
  if (e.target && e.target.tagName === 'INPUT') return;
  if (Game.state === 'play' && W && !W.ended && !Game.paused) {
    if (e.code === 'Backspace') return;
    if (W.minigame || W.sniperMode) return;
    if (W.showMap) { W.showMap = false; return; }
    showPause(); return;
  }
  if (screenBack && !UI.classList.contains('hidden') && (e.code === 'Escape' || e.code === 'Backspace')) { e.preventDefault(); Sound.play('ui', 0.5); screenBack(); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden && Game.state === 'play' && W && !W.ended && !Game.paused) showPause(); });

// ---------- guarida ----------
function showShop(tab) {
  const lvl = repLevel();
  let body = '';
  if (tab === 'armas') body = Object.entries(WEAPONS).map(([k, w]) => {
    const own = Profile.weapons.includes(k);
    return `<div class="card item"><div class="top"><span class="ic">${icon('gun')}</span><h3 class="c-name">${esc(w.name)}</h3></div><p>${esc(w.desc)}</p><div class="statbars">${statbar('Daño', w.dmg * w.pellets / 160)}${statbar('Cadencia', 0.08 / w.rate)}${statbar('Precisión', 0.02 / w.spread)}${statbar('Cargador', w.mag / 32)}</div>
      <div class="c-foot"><span>${w.silencable ? 'Silenciable' : 'Ruidosa: activa la alarma'}</span>${own ? `<span class="owned">${icon('check')} En propiedad</span>` : `<button class="btn small gold buy" data-k="${k}" data-t="w" ${Profile.cash < w.price ? 'disabled' : ''} aria-label="Comprar ${esc(w.name)} por ${fmt$(w.price)}">${fmt$(w.price)}</button>`}</div></div>`;
  }).join('');
  else if (tab === 'mejoras') body = Object.entries(UPGRADES).map(([k, u]) => {
    const l = Profile.up[k] || 0, max = l >= u.max, price = max ? 0 : u.price[l];
    return `<div class="card item"><div class="top"><span class="ic">${icon(UP_ICONS[k] || 'star')}</span><h3 class="c-name">${esc(u.name)}</h3></div><p>${esc(u.desc)}</p><div class="pips" role="img" aria-label="Nivel ${l} de ${u.max}">${Array.from({ length: u.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div>
      <div class="c-foot"><span>Nivel ${l} de ${u.max}</span>${max ? `<span class="owned">${icon('check')} Máximo</span>` : `<button class="btn small gold buy" data-k="${k}" data-t="u" ${Profile.cash < price ? 'disabled' : ''} aria-label="Mejorar ${esc(u.name)} por ${fmt$(price)}">${fmt$(price)}</button>`}</div></div>`;
  }).join('');
  else body = MASKS.map(m => `<div class="card item mask-item ${Profile.mask === m.id ? 'sel' : ''}"><canvas width="128" height="128" data-mask="${m.id}" aria-hidden="true"></canvas><h3 class="c-name">${esc(m.name)}</h3><p>${m.rep > lvl ? 'Se desbloquea con reputación ' + m.rep : 'Disponible'}</p>${m.rep <= lvl ? `<button class="btn small ${Profile.mask === m.id ? '' : 'gold'} pick" data-m="${m.id}" ${Profile.mask === m.id ? 'disabled' : ''}>${Profile.mask === m.id ? icon('check') + ' Equipada' : 'Equipar'}</button>` : `<span class="muted">${icon('lock')}</span>`}</div>`).join('');
  const tabs = [['armas', 'Armas', 'gun'], ['mejoras', 'Mejoras', 'tools'], ['mascaras', 'Máscaras', 'mask']];
  el(`<div class="screen shop"><div class="wrap">${topbar()}
    <div class="head"><button class="btn small" id="back">${icon('back')} Menú</button><h2>La guarida<small>Lo que compres aquí es permanente</small></h2><span></span></div>
    <div class="tabs" role="tablist" aria-label="Secciones de la guarida">${tabs.map(([k, n, ic]) => `<button class="tab" role="tab" aria-selected="${tab === k}" data-tab="${k}" ${tab === k ? 'data-autofocus' : ''}>${icon(ic)} ${n}</button>`).join('')}</div>
    <div class="grid" role="tabpanel">${body}</div></div></div>`, showMenu);
  UI.querySelectorAll('canvas[data-mask]').forEach(cnv => drawMaskIcon(cnv, MASKS.find(m => m.id === cnv.dataset.mask)));
  on('#back', 'click', showMenu);
  on('[data-tab]', 'click', (e, n) => showShop(n.dataset.tab));
  on('.buy', 'click', (e, n) => {
    const k = n.dataset.k;
    if (n.dataset.t === 'w') { const w = WEAPONS[k]; if (Profile.cash < w.price) return; Profile.cash -= w.price; Profile.weapons.push(k); }
    else { const u = UPGRADES[k], l = Profile.up[k] || 0; if (l >= u.max || Profile.cash < u.price[l]) return; Profile.cash -= u.price[l]; Profile.up[k] = l + 1; }
    Sound.play('cash'); saveProfile(); showShop(tab);
  });
  on('.pick', 'click', (e, n) => { Profile.mask = n.dataset.m; saveProfile(); showShop(tab); });
}
function statbar(name, f) { return `<div class="sb"><span>${name}</span><div role="img" aria-label="${name} ${Math.round(clamp(f, 0.05, 1) * 100)} %"><i style="width:${clamp(f, 0.05, 1) * 100}%"></i></div></div>`; }

// ---------- ayuda ----------
const SOLUTIONS = [
  ['camera', 'Una cámara vigila el paso', 'Rodea su cono, pasa cuando gire o ciégala: hacker [1], ECM [3], apagón en el cuadro eléctrico o un disparo silenciado. Si derribas al vigilante de la sala de seguridad, ninguna avisa.'],
  ['shield', 'Un guardia te corta el camino', 'Lanza una moneda [X] lejos para que vaya a mirar, acércate agachado [C] por la espalda y derríbalo [F], o tapa su vista con humo [4].'],
  ['warn', 'Un guardia te ha visto y saca la radio', 'Tienes unos segundos: derríbalo [F] o dispárale antes de que termine de hablar.'],
  ['pager', 'Suena el buscapersonas de un guardia', 'Mantén [E] junto a él para responder. Hay un límite por golpe: no derribes a más guardias de la cuenta.'],
  ['users', 'Un cuerpo o un rehén a la vista', 'Cárgalo [E] y llévalo a una taquilla. Si un guardia lo ve, dará la alarma.'],
  ['phone', 'Un civil te ha visto con máscara', 'Grita [Q] para que se tire al suelo y átalo con bridas [E]. Si ya está llamando, el ECM [3] corta la llamada.'],
  ['door', 'Una puerta cerrada', 'Fuerza la cerradura [E]. Las de lector necesitan tarjeta: la lleva el gerente o está en algún cajón.'],
  ['vault', 'La bóveda', 'El código la abre en silencio: búscalo en notas, sácaselo al gerente o hackea el terminal de seguridad. Si no, taladro (ruidoso) o termita [H] (muy ruidosa).'],
  ['bolt', 'Láseres y zonas muy iluminadas', 'El cuadro eléctrico de fuera corta la luz: cámaras y láseres se apagan, pero los guardias sacan la linterna.'],
  ['bag', 'Bolsas pesadas', 'Lánzalas [G] por encima de mostradores y hacia la furgoneta. Con oro encima no puedes correr.'],
  ['door', 'No hay forma de pasar sin que te vean', 'Busca rejillas de ventilación (azules en el plano): gatea [E] por el conducto hasta la otra sala. Las ventanas se cortan en silencio con el cortavidrios y se saltan [E].'],
  ['shield', 'Un perro guardián', 'Huele a los intrusos aunque estés a oscuras o a su espalda (el círculo del suelo marca su olfato). Distráelo con una moneda [X], duérmelo por la espalda [F] o aturde con la cegadora [6]. Si ladra mucho rato, salta la alarma.'],
  ['users', 'Clientes que te miran demasiado', 'Puede ser un policía de paisano (lleva pinganillo): no se asusta al gritar y da el aviso. Márcalo [T] para descubrirlo y derríbalo por la espalda.'],
  ['flash', 'Policías con escudo', 'Paran las balas de frente: rodéalos, dispara a los costados o lánzales una granada cegadora [6] para que bajen la guardia.'],
  ['warn', 'Imprevistos', 'A mitad del golpe pueden llegar un supervisor, un perro, un cliente VIP con maletín o una entrega de efectivo, o cortarse la luz. Adáptate: algunos son oportunidades.'],
  ['eyeoff', 'Pasos que delatan', 'El mármol y las baldosas suenan mucho; la moqueta y el césped casi nada. Agáchate o camina despacio en suelos duros.']
];
function showHelp(back) {
  const touch = Input.touchMode;
  const k = (...a) => a.map(x => `<kbd>${x}</kbd>`).join('');
  const fpv = typeof fpWanted === 'function' && fpWanted();
  const keys = [
    [k('W', 'A', 'S', 'D'), fpv ? 'Avanzar, retroceder y moverse de lado' : 'Moverse'], [k('Shift'), 'Correr'], [k('C'), 'Agacharse'],
    ...(fpv ? [[k('Ratón'), 'Mirar (haz clic para capturarlo)'], [k('Clic'), 'Disparar'], [k('←', '→'), 'Girar sin ratón']] : [[k('Ratón'), 'Apuntar y disparar']]), [k('R'), 'Recargar'],
    [k('E'), 'Interactuar (mantener)'], [k('H'), 'Acción alternativa: termita'], [k('M'), 'Ponerse la máscara (mantener)'], [k('F'), 'Derribo silencioso por la espalda'],
    [k('Q'), 'Gritar: los civiles se tiran al suelo'], [k('G'), 'Lanzar bolsa o soltar cuerpo'], [k('X'), 'Lanzar moneda para distraer'], [k('T'), fpv ? 'Marcar a quien está en el centro de la mira' : 'Marcar a quien está bajo el cursor'],
    [k('1', '2', '3', '4', '5'), 'Hacker · Francotirador · ECM · Humo · Botiquín'], [k('6'), 'Granada cegadora'], [k('Tab'), 'Plano del edificio'], [k('Esc'), 'Pausa · volver en los menús']];
  const tl = [['hand', 'Usar (mantener)'], ['fist', 'Derribo'], ['shout', 'Gritar'], ['bag', 'Lanzar bolsa'], ['crouch', 'Agacharse'], ['run', 'Correr'], ['reload', 'Recargar'], ['mask', 'Máscara (mantener)'], ['tools', 'Equipo'], ['map', 'Plano'], ['pause', 'Pausa']];
  el(`<div class="screen center help"><div class="res-card wide" role="dialog" aria-labelledby="hp-t">
    <h2 class="res-title" id="hp-t">Cómo jugar</h2>
    <div class="help-grid">
      <div><h3>${icon('target')} El golpe</h3><ul>
        <li><b>Exploración:</b> de día entras sin máscara. En las zonas públicas nadie sospecha: observa, marca guardias y localiza cámaras y el cuadro eléctrico.</li>
        <li><b>Máscara:</b> necesaria para robar, forzar y disparar. Desde ese momento, cualquiera que te vea reacciona.</li>
        <li><b>Botín:</b> lo pequeño va al bolsillo; lo grande va en bolsas que pesan. Llévalas a la furgoneta o lánzalas.</li>
        <li><b>Huida:</b> entra en la zona verde de la furgoneta y mantén Usar.</li>
      </ul>
      <h3>${icon('eyeoff')} Sigilo</h3><ul>
        <li>Los conos amarillos del suelo son la vista de los guardias (puedes ocultarlos en Ajustes). El <b>?</b> se llena mientras te ven: si llega a <b>!</b>, sacan la radio y tienes unos segundos para neutralizarlos.</li>
        <li>La oscuridad y agacharte te ocultan. Agachado tras un mostrador eres invisible.</li>
        <li>Derriba por la espalda, responde al buscapersonas (hay un límite por golpe) y esconde los cuerpos.</li>
        <li>Grita para tirar a los civiles al suelo y átalos, o llamarán a la policía.</li>
        <li>Corta la luz, neutraliza al vigilante de las cámaras o hackea su terminal. Lanza monedas para distraer.</li>
      </ul></div>
      <div>${touch ? `<h3>${icon('touch')} Controles táctiles</h3><p class="muted" style="margin-bottom:10px">${fpv ? 'Toca la mitad izquierda para moverte y desliza el dedo por la derecha para mirar. El joystick derecho también gira y, si lo llevas al borde, dispara (con ayuda al apuntar).' : 'Toca cualquier punto de la mitad izquierda para moverte. El joystick derecho apunta y, si lo llevas al borde, dispara (con ayuda al apuntar).'} Toca a un enemigo para marcarlo. Los botones que brillan en dorado son los que puedes usar ahora mismo.</p><div class="tlegend">${tl.map(([i, n]) => `<div><span class="ic">${icon(i)}</span>${n}</div>`).join('')}</div>` : `<h3>${icon('hud')} Controles</h3><div class="keys">${keys.map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('')}</div>`}
      <h3>${icon('bell')} Si suena la alarma</h3><ul><li>La policía llega en oleadas cada vez más duras, con pausas entre asaltos. Aprovecha las pausas para mover el botín.</li><li>El blindaje se regenera; la salud no. Recoge munición de los agentes abatidos.</li><li><b>Cobertura:</b> agachado tras un mostrador o una mesa las balas dan en el mueble. Si te quedas quieto, te flanquearán o lanzarán una <b>granada cegadora</b>: date la vuelta al oír el clic.</li><li>Un tiro en la cabeza hace mucho más daño; los cascos de los GEO lo reducen.</li></ul>
      <h3>${icon('trophy')} Nota y récords</h3><ul><li>Cada contrato trae un <b>objetivo extra</b> opcional con recompensa (huir rápido, no disparar, que nadie te detecte...).</li><li>Al terminar recibes una nota de la S a la D según botín, sigilo, bajas, rapidez y objetivo extra. Tu mejor nota en cada edificio queda como récord.</li></ul></div>
    </div>
    <h3 style="margin-top:18px">${icon('tools')} Cada problema tiene su herramienta</h3>
    <div class="solve">${SOLUTIONS.map(([ic, pr, so]) => `<div class="sv"><span class="ic">${icon(ic)}</span><div><b>${pr}</b><span>${keyText(so, true)}</span></div></div>`).join('')}</div>
    <div class="row-btns"><button class="btn gold" id="ok" data-autofocus>Entendido</button></div>
  </div></div>`, back);
  on('#ok', 'click', back);
}

// ---------- ajustes ----------
function showSettings(back) {
  const S = Profile.settings;
  const pick = (key, opts) => `<div class="pick3" role="group">${opts.map(([v, n]) => `<button data-set="${key}" data-v="${v}" aria-pressed="${S[key] === v}">${n}</button>`).join('')}</div>`;
  const tog = (key, label) => `<button class="toggle" role="switch" aria-checked="${!!S[key]}" data-tog="${key}" aria-label="${label}"></button>`;
  el(`<div class="screen center settings"><div class="res-card" role="dialog" aria-labelledby="st-t">
    <h2 class="res-title" id="st-t">Ajustes</h2>
    <div class="set-row">${icon('volume')}<label for="sfx">Efectos</label><input type="range" min="0" max="1" step="0.05" id="sfx" value="${S.sfx}"></div>
    <div class="set-row">${icon('volume')}<label for="mus">Música</label><input type="range" min="0" max="1" step="0.05" id="mus" value="${S.music}"></div>
    <div class="set-row">${icon('eye')}<span class="lab">Vista<small>Primera persona en 3D o vista cenital clásica</small></span>${pick('view', [['fp', '1.ª persona'], ['top', 'Cenital']])}</div>
    <div class="set-row">${icon('bulb')}<span class="lab">Calidad gráfica<small>Baja si el juego va a tirones en tu dispositivo</small></span>${pick('gfx', [['auto', 'Auto'], ['alta', 'Alta'], ['baja', 'Baja']])}</div>
    <div class="set-row">${icon('target')}<span class="lab">Sensibilidad de la vista<small>Velocidad al girar con el ratón o el dedo</small></span>${pick('sens', [['0.6', 'Baja'], ['1', 'Media'], ['1.6', 'Alta']])}</div>
    <div class="set-row">${icon('eyeoff')}<span class="lab">Conos de visión<small>Marca en el suelo lo que ven guardias y cámaras</small></span>${tog('cones', 'Conos de visión')}</div>
    <div class="set-row">${icon('hud')}<span class="lab">Tamaño de la interfaz<small>Textos y paneles durante el golpe</small></span>${pick('hud', [['s', 'S'], ['m', 'M'], ['l', 'L']])}</div>
    <div class="set-row">${icon('vibrate')}<span class="lab">Temblor de pantalla<small>Desactívalo si te molesta el movimiento</small></span>${tog('shake', 'Temblor de pantalla')}</div>
    <div class="set-row">${icon('flag')}<span class="lab">Guía paso a paso<small>Te dice qué hacer a continuación y lo marca en el mapa</small></span>${tog('coach', 'Guía paso a paso')}</div>
    <div class="set-row">${icon('bulb')}<span class="lab">Consejos durante el golpe<small>Explican cada herramienta cuando es útil</small></span>${tog('hints', 'Consejos durante el golpe')}</div>
    ${Touch.isTouch ? `<div class="set-row">${icon('touch')}<span class="lab">Botones táctiles</span>${pick('touchSize', [['n', 'Normal'], ['g', 'Grandes']])}</div>
    <div class="set-row">${icon('target')}<span class="lab">Ayuda al apuntar<small>El disparo se orienta hacia el enemigo más cercano a tu mira</small></span>${tog('aimAssist', 'Ayuda al apuntar')}</div>
    <div class="set-row">${icon('vibrate')}<span class="lab">Vibración<small>Al ser detectado, recibir daño o saltar la alarma</small></span>${tog('vibrate', 'Vibración')}</div>` : ''}
    <div class="row-btns col"><button class="btn" id="fs">${icon('expand')} Pantalla completa</button>${Game.paused ? '' : `<button class="btn danger" id="reset">${icon('trash')} Borrar todo el progreso</button>`}<button class="btn gold" id="ok" data-autofocus>Volver</button></div>
  </div></div>`, back);
  const upd = () => { S.sfx = +UI.querySelector('#sfx').value; S.music = +UI.querySelector('#mus').value; applySettings(); saveProfile(); };
  UI.querySelector('#sfx').addEventListener('input', upd); UI.querySelector('#mus').addEventListener('input', upd);
  on('[data-set]', 'click', (e, n) => { S[n.dataset.set] = n.dataset.v; saveProfile(); applySettings(); UI.querySelectorAll(`[data-set="${n.dataset.set}"]`).forEach(b => b.setAttribute('aria-pressed', b === n)); });
  on('[data-tog]', 'click', (e, n) => { const k = n.dataset.tog; S[k] = !S[k]; n.setAttribute('aria-checked', S[k]); saveProfile(); });
  on('#fs', 'click', () => {
    const d = document.documentElement;
    try { const p = !document.fullscreenElement ? (d.requestFullscreen || d.webkitRequestFullscreen)?.call(d) : document.exitFullscreen?.(); if (p && p.catch) p.catch(() => toast('Este navegador no permite la pantalla completa aquí')); }
    catch (e) { toast('Este navegador no permite la pantalla completa aquí'); }
  });
  on('#reset', 'click', async () => { if (await ask({ title: 'Borrar el progreso', text: 'Perderás todo tu dinero, armas, mejoras y reputación. No se puede deshacer.', ok: 'Borrar todo', danger: true })) { Profile = defaultProfile(); saveProfile(); applySettings(); levelCache.clear(); showMenu(); } });
  on('#ok', 'click', back);
}

// arranque
applySettings();
addEventListener('pointerdown', () => Sound.init(), { once: true });
addEventListener('keydown', () => Sound.init(), { once: true });
addEventListener('resize', () => { if (UI.classList.contains('hidden')) return; UI.querySelectorAll('canvas[data-bp]').forEach(cv => { const c = Profile.contracts[+cv.dataset.bp]; if (c) drawBlueprint(cv, levelFor(c), false, TARGET[c.target].color); }); });
