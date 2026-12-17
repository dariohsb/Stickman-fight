'use strict';
// ===== Interfaz: perfil, menús, contratos, planificación, tienda y resultados =====
const SAVE_KEY = 'golpeMaestro.v1';
function defaultProfile() { return { cash: 2500, xp: 0, up: {}, weapons: ['pistola'], mask: 'payaso', contracts: [], stats: { heists: 0, wins: 0, ghost: 0, best: 0, total: 0 }, settings: { sfx: 0.8, music: 0.45 }, lastLoadout: null, seenHelp: false }; }
let Profile = (() => { try { const s = JSON.parse(localStorage.getItem(SAVE_KEY)); if (s && typeof s.cash === 'number') return Object.assign(defaultProfile(), s); } catch (e) { } return defaultProfile(); })();
function saveProfile() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(Profile)); } catch (e) { } }
Sound.st.sfx = Profile.settings.sfx; Sound.st.music = Profile.settings.music;
const repLevel = () => repForXp(Profile.xp);

function genContract(targetId) {
  const lvl = repLevel();
  const avail = TARGETS.filter(t => t.rep <= lvl);
  const tg = targetId ? TARGET[targetId] : rnd.pick(avail);
  const keys = Object.keys(MODS).filter(m => !(m === 'lluvia' && false));
  const nm = rnd.chance(0.25) ? 0 : rnd.chance(0.6) ? 1 : 2;
  const mods = [];
  while (mods.length < nm) { const m = rnd.pick(keys); if (!mods.includes(m) && !(m === 'laseres' && !tg.lasers)) mods.push(m); }
  return { id: 'c' + Date.now().toString(36) + rnd.int(0, 9999), target: tg.id, seed: rnd.int(1, 2 ** 30), night: rnd.chance(tg.nightChance), mods, diff: 'normal' };
}
function ensureContracts() {
  const lvl = repLevel();
  Profile.contracts = (Profile.contracts || []).filter(c => TARGET[c.target] && TARGET[c.target].rep <= lvl);
  const have = new Set(Profile.contracts.map(c => c.target));
  // un contrato por objetivo desbloqueado (hasta 6) y alguno repetido
  for (const t of TARGETS) if (t.rep <= lvl && !have.has(t.id) && Profile.contracts.length < 6) Profile.contracts.push(genContract(t.id));
  while (Profile.contracts.length < Math.min(4, 2 + lvl)) Profile.contracts.push(genContract());
  saveProfile();
}

const UI = document.getElementById('ui');
function el(html) { UI.innerHTML = html; UI.classList.remove('hidden'); return UI; }
function on(sel, ev, fn) { UI.querySelectorAll(sel).forEach(e => e.addEventListener(ev, x => { Sound.init(); Sound.play('ui', 0.6); fn(x, e); })); }
function stars(n) { return '<span class="stars">' + '★'.repeat(n) + '<i>' + '★'.repeat(5 - n) + '</i></span>'; }
function topbar() {
  const lvl = repLevel(), cur = xpForLevel(lvl), nxt = xpForLevel(lvl + 1);
  return `<div class="topbar"><div class="cash">${fmt$(Profile.cash)}</div><div class="rep"><b>REPUTACIÓN ${lvl}</b><div class="xpbar"><i style="width:${clamp((Profile.xp - cur) / (nxt - cur) * 100, 0, 100)}%"></i></div><small>${Profile.xp - cur} / ${nxt - cur} XP</small></div></div>`;
}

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
  el(`<div class="screen menu">
    ${topbar()}
    <div class="logo"><div class="kicker">ATRACOS TÁCTICOS · SIGILO O ACCIÓN</div><h1>GOLPE<span>MAESTRO</span></h1></div>
    <div class="menu-buttons">
      <button class="btn big gold" id="play">▶ JUGAR</button>
      <button class="btn" id="shop">🏠 GUARIDA</button>
      <button class="btn" id="help">📖 CÓMO JUGAR</button>
      <button class="btn" id="settings">⚙ AJUSTES</button>
    </div>
    <div class="menu-stats">Golpes: <b>${Profile.stats.heists}</b> · Éxitos: <b>${Profile.stats.wins}</b> · Fantasma: <b>${Profile.stats.ghost}</b> · Mejor golpe: <b>${fmt$(Profile.stats.best)}</b></div>
  </div>`);
  on('#play', 'click', () => { if (!Profile.seenHelp) { Profile.seenHelp = true; saveProfile(); showHelp(showBoard); } else showBoard(); });
  on('#shop', 'click', () => showShop('armas'));
  on('#help', 'click', () => showHelp(showMenu));
  on('#settings', 'click', () => showSettings(showMenu));
}

// ---------- tablón de contratos ----------
function estimateRange(tg) { const base = { super: 4000, joyeria: 30000, banco: 45000, casino: 80000, museo: 120000, reserva: 160000 }[tg.id]; return base; }
function showBoard() {
  ensureContracts();
  const lvl = repLevel();
  const cards = Profile.contracts.map((c, i) => {
    const tg = TARGET[c.target];
    return `<div class="card contract" data-i="${i}" style="--c:${tg.color}">
      <div class="c-head"><div><div class="c-name">${tg.name}</div>${stars(tg.stars)}</div><div class="c-time">${c.night ? '🌙 Noche' : '☀ Día'}</div></div>
      <p>${tg.desc}</p>
      <div class="mods">${c.mods.length ? c.mods.map(m => `<span class="mod ${MODS[m].good ? 'good' : 'bad'}" title="${MODS[m].desc}">${MODS[m].icon} ${MODS[m].name}</span>`).join('') : '<span class="mod">Sin condiciones especiales</span>'}</div>
      <div class="c-foot"><span>Botín potencial: <b>hasta ~${fmt$(estimateRange(tg))}+</b></span><button class="btn small gold">Planificar ›</button></div>
    </div>`;
  }).join('');
  const locked = TARGETS.filter(t => t.rep > lvl).map(t => `<div class="card locked" style="--c:${t.color}"><div class="c-name">🔒 ${t.name}</div>${stars(t.stars)}<p>Requiere reputación ${t.rep}</p></div>`).join('');
  el(`<div class="screen board">${topbar()}
    <div class="head"><button class="btn small" id="back">‹ Menú</button><h2>TABLÓN DE CONTRATOS</h2><button class="btn small" id="refresh" title="Nuevos contratos">↻ Nuevos ($500)</button></div>
    <div class="grid">${cards}${locked}</div>
  </div>`);
  on('#back', 'click', showMenu);
  on('#refresh', 'click', () => { if (Profile.cash < 500) { toast('No tienes suficiente dinero'); return; } Profile.cash -= 500; Profile.contracts = []; ensureContracts(); showBoard(); });
  on('.contract', 'click', (e, n) => showPlan(Profile.contracts[+n.dataset.i]));
}

// ---------- planificación ----------
let plan = null;
function showPlan(contract) {
  const tg = TARGET[contract.target];
  const prev = Profile.lastLoadout || {};
  plan = plan && plan.contract === contract ? plan : { contract, diff: contract.diff || 'normal', weapon: Profile.weapons.includes(prev.weapon) ? prev.weapon : 'pistola', gear: {}, assets: [] };
  const L = genLevel({ ...contract, diff: plan.diff, assets: plan.assets });
  const cost = () => Object.entries(plan.gear).reduce((a, [k, v]) => a + GEAR[k].price * v, 0) + plan.assets.reduce((a, k) => a + ASSETS[k].price, 0);
  const reveal = plan.assets.includes('planos') || contract.mods.includes('planos');
  const render = () => {
    const c = cost();
    const mm = buildMinimap(L, new Uint8Array(L.N), true);
    el(`<div class="screen plan">${topbar()}
      <div class="head"><button class="btn small" id="back">‹ Contratos</button><h2>PLANIFICACIÓN</h2><div></div></div>
      <div class="plan-grid">
        <div class="col">
          <div class="card" style="--c:${tg.color}"><div class="c-name">${tg.name}</div>${stars(tg.stars)} <span class="c-time">${contract.night ? '🌙 Noche' : '☀ Día'}</span><p>${tg.desc}</p>
            <div class="mods">${contract.mods.map(m => `<span class="mod ${MODS[m].good ? 'good' : 'bad'}">${MODS[m].icon} ${MODS[m].name}: ${MODS[m].desc}</span>`).join('') || ''}</div>
            <div class="intel">
              <div>🎯 Botín mínimo del contrato: <b>${fmt$(L.minTake)}</b></div>
              ${tg.special ? `<div>💎 Objetivo opcional: <b>${tg.special.name}</b> (${fmt$(L.specialValue)})</div>` : ''}
              <div>👮 Guardias: <b>${reveal ? L.guardSpecs.length : '¿?'}</b> · 📷 Cámaras: <b>${reveal ? L.camSpecs.length : '¿?'}</b> · 🚨 Policía en ~${Math.round(tg.police * DIFF[plan.diff].police * (plan.assets.includes('conductor') ? 1.5 : 1) * (contract.mods.includes('alerta') ? 0.6 : 1))} s</div>
              <div>${L.vault ? '🔐 Hay una bóveda: taladro, termita o el código si lo encuentras.' : '🔐 Sin bóveda: busca la caja fuerte del encargado.'}</div>
              <div>${L.security ? '🖥 Hay sala de seguridad: neutraliza al vigilante o hackea el sistema para cegar las cámaras.' : '🖥 Sin sala de seguridad: las cámaras avisan automáticamente.'}</div>
            </div>
          </div>
          <div class="card"><h3>DIFICULTAD</h3><div class="seg">${DIFFS.map(d => `<button class="btn small ${plan.diff === d.id ? 'sel' : ''}" data-d="${d.id}">${d.name}<small>×${d.pay} botín</small></button>`).join('')}</div></div>
          <div class="card bp"><h3>${reveal ? 'PLANOS DEL EDIFICIO' : 'PLANOS: NO DISPONIBLES'}</h3>${reveal ? `<img src="${mm.toDataURL()}" alt="plano">` : '<p class="muted">Compra los planos (activo) o explora de incógnito para descubrir la distribución.</p>'}</div>
        </div>
        <div class="col">
          <div class="card"><h3>ARMA</h3><div class="list">${Object.entries(WEAPONS).filter(([k]) => Profile.weapons.includes(k)).map(([k, w]) => `<button class="opt ${plan.weapon === k ? 'sel' : ''}" data-w="${k}"><b>${w.name}</b><small>${w.desc}${w.silencable && Profile.up.silenciador ? ' · Silenciada' : ''}</small></button>`).join('')}</div></div>
          <div class="card"><h3>EQUIPO</h3><div class="list">${Object.entries(GEAR).map(([k, g]) => `<div class="opt row"><span class="ic">${g.icon}</span><div><b>${g.name}</b><small>${g.desc}</small></div><div class="qty"><button class="q" data-g="${k}" data-v="-1">−</button><b>${plan.gear[k] || 0}</b><button class="q" data-g="${k}" data-v="1">+</button></div><span class="price">${fmt$(g.price)}</span></div>`).join('')}</div></div>
        </div>
        <div class="col">
          <div class="card"><h3>ACTIVOS</h3><div class="list">${Object.entries(ASSETS).map(([k, a]) => `<button class="opt row ${plan.assets.includes(k) ? 'sel' : ''}" data-a="${k}"><span class="ic">${a.icon}</span><div><b>${a.name}</b><small>${a.desc}</small></div><span class="price">${fmt$(a.price)}</span></button>`).join('')}</div></div>
          <div class="card"><h3>MÁSCARA</h3><div class="masks">${MASKS.map(m => `<button class="mask ${Profile.mask === m.id ? 'sel' : ''} ${m.rep > repLevel() ? 'lock' : ''}" data-m="${m.id}" title="${m.name}${m.rep > repLevel() ? ' (reputación ' + m.rep + ')' : ''}"><canvas width="44" height="44" data-mask="${m.id}"></canvas></button>`).join('')}</div></div>
          <div class="card summary"><div class="sumrow"><span>Coste de la preparación</span><b>${fmt$(c)}</b></div><div class="sumrow"><span>Tu dinero</span><b>${fmt$(Profile.cash)}</b></div>
            <button class="btn big gold" id="go" ${c > Profile.cash ? 'disabled' : ''}>${c > Profile.cash ? 'DINERO INSUFICIENTE' : '¡EMPEZAR EL GOLPE!'}</button></div>
        </div>
      </div></div>`);
    UI.querySelectorAll('canvas[data-mask]').forEach(cnv => drawMaskIcon(cnv, MASKS.find(m => m.id === cnv.dataset.mask)));
    on('#back', 'click', showBoard);
    on('[data-d]', 'click', (e, n) => { plan.diff = n.dataset.d; showPlan(contract); });
    on('[data-w]', 'click', (e, n) => { plan.weapon = n.dataset.w; render(); });
    on('.q', 'click', (e, n) => { const k = n.dataset.g; plan.gear[k] = clamp((plan.gear[k] || 0) + (+n.dataset.v), 0, k === 'cortavidrios' ? 1 : 3); render(); });
    on('[data-a]', 'click', (e, n) => { const k = n.dataset.a; plan.assets = plan.assets.includes(k) ? plan.assets.filter(x => x !== k) : [...plan.assets, k]; if (k === 'planos' || k === 'topo' || k === 'conductor') showPlan(contract); else render(); });
    on('[data-m]', 'click', (e, n) => { const m = MASKS.find(x => x.id === n.dataset.m); if (m.rep > repLevel()) { toast('Necesitas reputación ' + m.rep); return; } Profile.mask = m.id; saveProfile(); render(); });
    on('#go', 'click', () => { const c = cost(); if (c > Profile.cash) return; Profile.cash -= c; launchHeist(contract, { weapon: plan.weapon, gear: { ...plan.gear }, assets: [...plan.assets] }); });
  };
  render();
}
function drawMaskIcon(cnv, m) { const c = cnv.getContext('2d'); c.clearRect(0, 0, 44, 44); c.save(); c.translate(22, 22); c.scale(2.6, 2.6); c.rotate(-Math.PI / 2); drawHead(c, 0, 0, { pal: PAL.player, mask: m }); c.restore(); }

// ---------- partida ----------
let current = null;
function launchHeist(contract, loadout) {
  Sound.init();
  contract.diff = plan ? plan.diff : contract.diff;
  Profile.lastLoadout = loadout; saveProfile();
  current = { contract: { ...contract, assets: loadout.assets }, loadout };
  UI.innerHTML = ''; UI.classList.add('hidden');
  Game.state = 'play'; Game.paused = false;
  document.body.classList.add('playing');
  startWorld(current.contract, loadout, Profile, false);
  Touch.show(true);
}
Game.onEnd = (res) => {
  Touch.show(false);
  document.body.classList.remove('playing');
  Profile.stats.heists++;
  if (res.escaped) { Profile.stats.wins++; if (res.stealth) Profile.stats.ghost++; Profile.stats.best = Math.max(Profile.stats.best, res.payout); Profile.stats.total += res.payout; }
  const lvlBefore = repLevel();
  Profile.cash += res.payout; Profile.xp += res.xp;
  const lvlAfter = repLevel();
  Profile.contracts = Profile.contracts.filter(c => c.id !== res.contract.id);
  ensureContracts(); saveProfile();
  Game.paused = true;
  const unlocked = TARGETS.filter(t => t.rep > lvlBefore && t.rep <= lvlAfter);
  el(`<div class="screen results ${res.escaped ? 'win' : 'lose'}">
    <div class="res-card">
      <div class="res-title">${res.escaped ? (res.stealth ? 'GOLPE FANTASMA' : 'GOLPE COMPLETADO') : 'GOLPE FALLIDO'}</div>
      <div class="res-sub">${res.escaped ? TARGET[res.contract.target].name + ' · ' + fmtTime(res.time) : res.reason}</div>
      <div class="res-lines">${res.lines.map(([l, v]) => `<div class="sumrow ${v < 0 ? 'neg' : ''}"><span>${l}</span><b>${v ? fmt$(v) : '—'}</b></div>`).join('')}</div>
      <div class="res-total"><span>COBRAS</span><b>${fmt$(res.payout)}</b></div>
      <div class="res-xp">+${res.xp} XP ${lvlAfter > lvlBefore ? `<b class="lvlup">¡REPUTACIÓN ${lvlAfter}!</b>` : ''}</div>
      ${unlocked.length ? `<div class="unlock">🔓 Nuevo objetivo: ${unlocked.map(t => t.name).join(', ')}</div>` : ''}
      <div class="res-stats">Derribos: ${res.stats.kos} · Bajas: ${res.stats.kills} · Rehenes atados: ${res.stats.tied} · Detecciones: ${res.stats.detections}</div>
      <div class="row-btns"><button class="btn" id="retry">↻ Repetir contrato</button><button class="btn gold" id="cont">Continuar ›</button></div>
    </div></div>`);
  on('#cont', 'click', () => { showBoard(); startDemo(); });
  on('#retry', 'click', () => { const c = { ...res.contract, id: 'c' + Date.now().toString(36) }; Profile.contracts.unshift(c); saveProfile(); plan = null; showPlan(c); startDemo(); });
};

// ---------- pausa ----------
function showPause() {
  Game.paused = true;
  Touch.show(false);
  el(`<div class="screen pause"><div class="res-card">
    <div class="res-title">PAUSA</div>
    <div class="row-btns col"><button class="btn gold" id="resume">▶ Continuar</button><button class="btn" id="help">📖 Controles</button><button class="btn" id="settings">⚙ Ajustes</button><button class="btn" id="restart">↻ Reiniciar golpe</button><button class="btn danger" id="quit">✖ Abandonar</button></div>
  </div></div>`);
  on('#resume', 'click', resume);
  on('#help', 'click', () => showHelp(showPause));
  on('#settings', 'click', () => showSettings(showPause));
  on('#restart', 'click', () => { UI.classList.add('hidden'); Game.paused = false; startWorld(current.contract, current.loadout, Profile, false); Touch.show(true); });
  on('#quit', 'click', () => { Game.paused = false; UI.classList.add('hidden'); W.ended = false; endHeist(false, 'Has abandonado el golpe'); });
}
function resume() { UI.innerHTML = ''; UI.classList.add('hidden'); Game.paused = false; Touch.show(true); }
addEventListener('keydown', e => {
  if (e.code !== 'Escape' && e.code !== 'KeyP') return;
  if (Game.state !== 'play' || !W || W.ended) return;
  if (W.minigame || W.sniperMode) return;
  if (W.showMap) { W.showMap = false; return; }
  if (Game.paused) { if (!UI.querySelector('.results')) resume(); } else showPause();
});
document.addEventListener('visibilitychange', () => { if (document.hidden && Game.state === 'play' && W && !W.ended && !Game.paused) showPause(); });

// ---------- guarida ----------
function showShop(tab) {
  const lvl = repLevel();
  let body = '';
  if (tab === 'armas') body = Object.entries(WEAPONS).map(([k, w]) => {
    const own = Profile.weapons.includes(k);
    return `<div class="card item"><div class="c-name">${w.name}</div><p>${w.desc}</p><div class="statbars">${statbar('Daño', w.dmg * w.pellets / 160)}${statbar('Cadencia', 0.08 / w.rate)}${statbar('Precisión', 0.02 / w.spread)}${statbar('Cargador', w.mag / 32)}</div>
      <div class="c-foot"><span>${w.silencable ? 'Silenciable' : 'Ruidosa'}</span>${own ? '<span class="owned">✔ En propiedad</span>' : `<button class="btn small gold buy" data-k="${k}" data-t="w" ${Profile.cash < w.price ? 'disabled' : ''}>${fmt$(w.price)}</button>`}</div></div>`;
  }).join('');
  else if (tab === 'mejoras') body = Object.entries(UPGRADES).map(([k, u]) => {
    const l = Profile.up[k] || 0, max = l >= u.max, price = max ? 0 : u.price[l];
    return `<div class="card item"><div class="c-name">${u.name}</div><p>${u.desc}</p><div class="pips">${Array.from({ length: u.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div>
      <div class="c-foot"><span>Nivel ${l}/${u.max}</span>${max ? '<span class="owned">✔ Máximo</span>' : `<button class="btn small gold buy" data-k="${k}" data-t="u" ${Profile.cash < price ? 'disabled' : ''}>${fmt$(price)}</button>`}</div></div>`;
  }).join('');
  else body = MASKS.map(m => `<div class="card item mask-item ${Profile.mask === m.id ? 'sel' : ''}"><canvas width="44" height="44" data-mask="${m.id}"></canvas><div class="c-name">${m.name}</div><p>${m.rep > lvl ? '🔒 Reputación ' + m.rep : 'Disponible'}</p>${m.rep <= lvl ? `<button class="btn small ${Profile.mask === m.id ? '' : 'gold'} pick" data-m="${m.id}">${Profile.mask === m.id ? 'Equipada' : 'Equipar'}</button>` : ''}</div>`).join('');
  el(`<div class="screen shop">${topbar()}
    <div class="head"><button class="btn small" id="back">‹ Menú</button><h2>LA GUARIDA</h2><div></div></div>
    <div class="tabs">${[['armas', 'Armas'], ['mejoras', 'Mejoras'], ['mascaras', 'Máscaras']].map(([k, n]) => `<button class="tab ${tab === k ? 'sel' : ''}" data-tab="${k}">${n}</button>`).join('')}</div>
    <div class="grid">${body}</div></div>`);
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
function statbar(name, f) { return `<div class="sb"><span>${name}</span><div><i style="width:${clamp(f, 0.05, 1) * 100}%"></i></div></div>`; }

// ---------- ayuda y ajustes ----------
function showHelp(back) {
  el(`<div class="screen help"><div class="res-card wide">
    <div class="res-title">CÓMO JUGAR</div>
    <div class="help-grid">
      <div><h3>El golpe</h3><ul>
        <li><b>Exploración:</b> de día entras sin máscara. En las zonas públicas nadie sospecha: observa, marca guardias <kbd>T</kbd> y localiza cámaras y el cuadro eléctrico.</li>
        <li><b>Máscara</b> <kbd>M</kbd> (mantener): necesaria para robar, forzar y disparar. Desde ese momento, cualquiera que te vea reacciona.</li>
        <li><b>Botín:</b> lo pequeño va al bolsillo; lo grande va en bolsas que pesan. Llévalas a la furgoneta o lánzalas <kbd>G</kbd>.</li>
        <li><b>Huida:</b> entra en la zona verde de la furgoneta y mantén <kbd>E</kbd>.</li>
      </ul>
      <h3>Sigilo</h3><ul>
        <li>Los conos amarillos son la vista de los guardias. El <b>?</b> se llena mientras te ven: si llega a <b>!</b>, sacarán la radio. Tienes un par de segundos para neutralizarlos.</li>
        <li>La oscuridad y agacharte <kbd>C</kbd> te ocultan. Detrás de mostradores agachado eres invisible.</li>
        <li>Derribo silencioso <kbd>F</kbd> por la espalda. Responde al buscapersonas <kbd>E</kbd> (límite por golpe) y esconde los cuerpos.</li>
        <li>Grita <kbd>Q</kbd> para tirar civiles al suelo y átalos <kbd>E</kbd>, o llamarán a la policía.</li>
        <li>Corta la luz, neutraliza al vigilante de las cámaras o hackea su terminal. Lanza monedas <kbd>X</kbd> para distraer.</li>
      </ul></div>
      <div><h3>Controles</h3><table>
        <tr><td><kbd>WASD</kbd></td><td>Moverse · <kbd>Shift</kbd> correr · <kbd>C</kbd> agacharse</td></tr>
        <tr><td><kbd>Ratón</kbd></td><td>Apuntar y disparar · <kbd>R</kbd> recargar</td></tr>
        <tr><td><kbd>E</kbd></td><td>Interactuar (mantener) · <kbd>H</kbd> acción alternativa (termita)</td></tr>
        <tr><td><kbd>F</kbd></td><td>Derribo silencioso por la espalda</td></tr>
        <tr><td><kbd>Q</kbd></td><td>Gritar / intimidar</td></tr>
        <tr><td><kbd>G</kbd></td><td>Lanzar bolsa / soltar cuerpo</td></tr>
        <tr><td><kbd>X</kbd></td><td>Lanzar moneda (distracción)</td></tr>
        <tr><td><kbd>T</kbd></td><td>Marcar objetivo bajo el cursor</td></tr>
        <tr><td><kbd>1</kbd>–<kbd>5</kbd></td><td>Hacker · Francotirador · ECM · Humo · Botiquín</td></tr>
        <tr><td><kbd>TAB</kbd></td><td>Plano · <kbd>ESC</kbd> pausa</td></tr>
      </table>
      <h3>Si suena la alarma</h3><ul><li>La policía llega en oleadas cada vez más duras, con pausas entre asaltos. Aprovecha las pausas para mover el botín.</li><li>El blindaje se regenera; la salud no. Recoge munición de los agentes abatidos.</li></ul></div>
    </div>
    <div class="row-btns"><button class="btn gold" id="ok">Entendido</button></div>
  </div></div>`);
  on('#ok', 'click', back);
}
function showSettings(back) {
  el(`<div class="screen settings"><div class="res-card">
    <div class="res-title">AJUSTES</div>
    <label class="slider">Efectos <input type="range" min="0" max="1" step="0.05" id="sfx" value="${Profile.settings.sfx}"></label>
    <label class="slider">Música <input type="range" min="0" max="1" step="0.05" id="mus" value="${Profile.settings.music}"></label>
    <div class="row-btns col"><button class="btn" id="fs">⛶ Pantalla completa</button><button class="btn danger" id="reset">Borrar todo el progreso</button><button class="btn gold" id="ok">Volver</button></div>
  </div></div>`);
  const upd = () => { Profile.settings.sfx = +UI.querySelector('#sfx').value; Profile.settings.music = +UI.querySelector('#mus').value; Sound.st.sfx = Profile.settings.sfx; Sound.st.music = Profile.settings.music; Sound.apply(); saveProfile(); };
  UI.querySelector('#sfx').addEventListener('input', upd); UI.querySelector('#mus').addEventListener('input', upd);
  on('#fs', 'click', () => { const d = document.documentElement; if (!document.fullscreenElement) (d.requestFullscreen || d.webkitRequestFullscreen)?.call(d); else document.exitFullscreen?.(); });
  on('#reset', 'click', () => { if (confirm('¿Seguro? Se perderá todo tu dinero, mejoras y reputación.')) { Profile = defaultProfile(); saveProfile(); showMenu(); } });
  on('#ok', 'click', back);
}
function toast(t) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 2200); }

// arranque
addEventListener('pointerdown', () => Sound.init(), { once: true });
addEventListener('keydown', () => Sound.init(), { once: true });
