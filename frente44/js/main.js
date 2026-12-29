// Arranque: carga, menú con escena en vivo, ajustes, pausa y fin de misión
import * as THREE from 'three';
import { Engine, QUALITY } from './engine.js';
import { makeTexturesAsync, setAniso } from './tex.js';
import { buildLevel } from './level.js';
import { FX } from './fx.js';
import { Audio } from './audio.js';
import { buildViewmodels, ViewModel } from './weapons.js';
import { Game, DIFFS } from './game.js';
import { HUD } from './hud.js';
import { applyLayout, editLayout } from './touchui.js';
import { Input } from './input.js';
import { warmSoldiers } from './soldier.js';
import { Gyro } from './gyro.js';
import { Campaign, CHECKPOINTS } from './campaign.js';
import { Tips } from './tips.js';
import { CLASSES, classOf, Record, rankOf } from './classes.js';

const $ = (s) => document.querySelector(s);
const KEY = 'frente44.settings';
const DEF = { fpsCap: 'auto', quality: 'alta', sens: 1, touchSens: 1, touchAds: 0.85, btnSize: 1, btnOpacity: 1, aimAssist: 'normal', autoFire: false, autoVault: true, aimHold: false, fireAim: false, scopeHold: true, touchScope: 0.85, lookAccel: 'normal', gyro: 'no', gyroSens: 1, layout: {}, vibrate: true, dynRes: true, prio: 'equilibrio', v: 3, film: false, fov: 72, vol: 0.8, invert: false, fps: false, shake: true, tips: true, adsSens: 1, adsToggle: false, crouchHold: false, diff: 'veterano', loadout: 'fusilero' };
function loadSettings() { try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'), s = { ...DEF, ...o }; if (!o.v && s.prio === 'nitidez') s.prio = 'equilibrio'; /* el valor de fábrica anterior sacrificaba fotogramas */ if (isTouch && !(o.v >= 3) && s.fov === 72) s.fov = 62; /* en una pantalla pequeña y apaisada, con 72° los enemigos salían diminutos */ s.v = 3; if (typeof s.aimAssist === 'boolean') s.aimAssist = s.aimAssist ? 'normal' : 'off'; return s; } catch (e) { return { ...DEF, fov: isTouch ? 62 : 72 }; } }
function saveSettings(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { } }
const isTouch = matchMedia('(pointer: coarse)').matches && 'ontouchstart' in window;

const app = window.APP = { settings: loadSettings(), state: 'loading', Input_endFrame: () => Input.endFrame(), _I: Input };
let firstRun = true; try { firstRun = !localStorage.getItem(KEY); } catch (e) { }
if (isTouch && firstRun) { app.settings.quality = 'media'; }
if (isTouch) document.body.classList.add('touch');
document.documentElement.style.setProperty('--bs', app.settings.btnSize);

const bar = $('#loadBar i'), ltxt = $('#loadText');
const step = (k, t) => new Promise(r => { bar.style.width = Math.round(k * 100) + '%'; ltxt.textContent = t; requestAnimationFrame(() => setTimeout(r, 16)); });

// memoria: las texturas procedurales guardaban una copia en la RAM además de la de la GPU (decenas de MB:
// en móvil, el sistema cierra antes las pestañas que más ocupan). Se suelta la copia al subirla a la GPU y se
// descartan los mapas de rugosidad que ya no usa nadie (la rugosidad va en el alfa del mapa de normales)
function freeTextureMemory(T) {
  const used = new Set();
  const scan = (o) => { const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const v of Object.values(m)) if (v && v.isTexture) used.add(v); };
  app.engine.scene.traverse(scan); app.engine.vmScene.traverse(scan);
  for (const m of Object.values(app.vmModels || {})) if (m && m.model) m.model.traverse(scan);
  for (const e of Object.values(T)) {
    if (!e || typeof e !== 'object') continue;
    for (const [k, t] of Object.entries(e)) {
      if (!t || !t.isDataTexture) continue;
      if (k === 'roughnessMap' && !used.has(t)) { t.dispose(); e[k] = null; continue; }
      const prev = t.onUpdate; t.onUpdate = (tt) => { if (prev) prev(tt); tt.image = { data: null, width: tt.image.width, height: tt.image.height }; tt.onUpdate = null; };
    }
  }
}
// límite de fotogramas: en móvil 60 (las pantallas de 90/120 Hz dibujarían el doble para casi nada y el
// móvil se calienta y acaba bajando el rendimiento); «ahorro» = 30 estables
function fpsCap() { const c = app.settings.fpsCap; return c === '30' ? 30 : c === '60' ? 60 : c === 'max' ? 0 : (isTouch ? 60 : 0); }
function applyPrio(e, s) { e.dynRes = s.dynRes !== false && s.prio !== 'fija'; e.priority = s.prio === 'fija' ? 'nitidez' : s.prio; }
async function boot() {
  const canvas = $('#c');
  const engine = app.engine = new Engine(canvas);
  const q = QUALITY[app.settings.quality] || QUALITY.alta;
  setAniso(q.aniso);
  await step(0.05, 'Preparando el cielo de Normandía…');
  engine.setupSky({ elev: 12, az: 245, size: isTouch || app.settings.quality === 'baja' ? 768 : 1024 });
  engine.setQuality(app.settings.quality);
  await step(0.15, 'Tallando la piedra, el yeso y la madera…');
  const T = app.tex = await makeTexturesAsync(q.tex || 1024); // texturas a 1024 (2048 en ultra): detalle nítido de cerca
  await step(0.45, 'Levantando Le Mesnil-Sauveur…');
  const level = app.level = buildLevel(engine, T, q);
  await step(0.75, 'Encendiendo los incendios…');
  const fx = app.fx = new FX(engine, q);
  for (const f of level.fires) fx.addFire(f.x, f.y, f.z, f.s);
  for (const s of level.smokes) fx.addSmoke(s.x, s.y, s.z, s.s);
  fx.setBase(); fx.syncFog(engine.scene);
  app.vmModels = buildViewmodels(T); app.vm = new ViewModel(engine, app.vmModels);
  freeTextureMemory(T);
  app.audio = new Audio(); app.audio.setVolume(app.settings.vol);
  app.hud = new HUD();
  await step(0.9, 'Compilando sombreadores…');
  engine.followSun(new THREE.Vector3(0, 0, 0));
  engine.camera.position.set(-20, 14, 30); engine.camera.lookAt(15, 2, -20);
  // con el búfer de la escena puesto: contra el lienzo se compilaría otra variante de cada sombreador que luego no se usa
  try { engine.renderer.setRenderTarget(engine.composer.readBuffer); engine.renderer.compile(engine.scene, engine.camera); } catch (e) { } engine.renderer.setRenderTarget(null);
  engine.resize();
  addEventListener('resize', () => engine.resize());
  // si el sistema le quita la GPU a la página (pasa en móvil con poca memoria), se recarga limpia al recuperarla
  canvas.addEventListener('webglcontextlost', (ev) => { ev.preventDefault(); pause(); $('#ctxLost').hidden = false; });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  // (con la pantalla de reaparición abierta se suelta el ratón a propósito: no es una pausa)
  Input.init(canvas, (locked) => { if (!locked && app.state === 'playing' && !isTouch && !app.spawnOpen) pause(); });
  // tras Esc, el navegador rechaza durante un segundo volver a bloquear el ratón: un clic en la partida lo recupera
  canvas.addEventListener('mousedown', () => { if (app.state === 'playing' && !isTouch && !Input.locked && !app.spawnOpen) Input.lock(canvas); });
  // mirar en táctil con una ligera aceleración: precisión en gestos lentos, giros rápidos con gestos amplios
  if (isTouch) Input.initTouch($('#touch'), (dx, dy, ms) => { const v = Math.hypot(dx, dy) / ms, a = 1 + ({ no: 0, alta: 1.7 }[app.settings.lookAccel] ?? 1) * Math.min(1.3, Math.max(0, v - 0.4) * 0.65) * (app.game && app.game.p.ads ? 0.35 : 1); Input.mdx += dx * a; Input.mdy += dy * a; });
  applyLayout(app.settings); Input.opts.aimHold = !!app.settings.aimHold;
  applyPrio(engine, app.settings); engine.setFilm(app.settings.film);
  await step(1, 'Listo');
  $('#loading').hidden = true;
  showMenu();
  try { if (sessionStorage.getItem('f44autoQ')) { sessionStorage.removeItem('f44autoQ'); $('#autoQ').hidden = false; } } catch (e) { }
  if (isTouch && firstRun) app.bench = { n: 0, t: 0, k: 0 };
  app.last = performance.now();
  requestAnimationFrame(loop);
}

// ---------- menús ----------
function showMenu() {
  app.state = 'menu'; document.body.classList.remove('playing', 'paused', 'needRotate'); $('#menu').hidden = false; $('#pause').hidden = true; $('#end').hidden = true; app.hud.show(false); $('#touch').hidden = true;
  setPanel('main'); showService();
}
// solo los paneles del menú principal (antes también ocultaba los de pausa y fin de misión, que quedaban vacíos)
function setPanel(id) { for (const p of document.querySelectorAll('#menu .panel')) p.hidden = p.dataset.p !== id; }
// el primer fotograma de la partida era el más lento (13 sombreadores por compilar, las rutas de todos los bots...):
// se hace aquí, al pulsar, con lo que suele estar oculto (marcas, etiquetas) visible un momento para compilarlo también.
// Lo de este bloque no llega a verse: la pantalla solo muestra el último dibujo de la tarea, el normal
function prewarm() {
  const e = app.engine, g = app.game, hid = [];
  try {
    g.update(1e-4); e.followSun(g.p.pos);
    e.scene.userData.warming = true;
    e.scene.traverse(o => { if (!o.visible && (o.isMesh || o.isPoints || o.isSprite)) { o.visible = true; hid.push(o); } });
    e.render(0, { viewmodel: true });
  } catch (err) { console.warn(err); }
  for (const o of hid) o.visible = false; e.scene.userData.warming = false;
  try { e.render(0, { viewmodel: true }); } catch (err) { }
}
// lo ganado en la partida pasa a la hoja de servicio (una sola vez, también si se abandona)
function bank(g, win, left) {
  if (!g || g.banked) return null; g.banked = true;
  const c = g.bf, B = g.statBase || { kills: 0, heads: 0 }, K = g.p.stats.kills - B.kills, /* lo de antes del punto de control ya se sumó */ pts = c ? c.me.pts : K * 100 + (g.p.stats.heads - B.heads) * 25, xp = Math.round(pts + (left ? 0 : win ? 1000 : 300));
  return xp > 0 ? Record.add({ xp, pts, kills: c ? c.me.k : K, streak: c ? c.bestStreak : 0, battle: !!g.cq, waves: g.sv ? g.sv.result().waves : 0, win, left }) : null;
}
function showService() {
  const r = Record.load(), k = rankOf(r.xp), n = (v) => v.toLocaleString('es');
  $('#service').innerHTML = `<b>${k.name}</b><i><u style="width:${Math.round(k.k * 100)}%"></u></i><span>${k.next ? `${n(k.left)} puntos para ${k.next}` : 'Rango máximo'}</span>` + (r.games ? `<small>${n(r.games)} ${r.games === 1 ? 'partida' : 'partidas'} · ${n(r.wins)} ${r.wins === 1 ? 'victoria' : 'victorias'} · ${n(r.kills)} bajas${r.best ? ' · récord ' + n(r.best) : ''}${r.wave ? ' · ' + n(r.wave) + (r.wave === 1 ? ' oleada' : ' oleadas') : ''}</small>` : '');
}
function endService(b) {
  $('#endRank').hidden = !b; if (!b) return; const k = b.rank;
  $('#endRank').innerHTML = `<b>${b.up ? '¡Ascenso! Ya eres ' : ''}${k.name}</b><i><u style="width:${Math.round(k.k * 100)}%"></u></i><span>+${b.xp.toLocaleString('es')} puntos de servicio${b.record ? ' · ¡nuevo récord!' : ''}</span>`;
  $('#endRank').classList.toggle('up', b.up); if (b.up) app.audio.notes([523, 659, 784, 1047]);
}
function startMission(cont) {
  const cp = cont ? Campaign.get() : null;
  if (cont && !cp) return; if (cp) app.mode = 'campaign'; else app.deaths = 0; // (lo guardado no se borra hasta llegar a un punto nuevo o ganar)
  gyroOn();
  app.audio.init();
  bank(app.game, false, true);
  if (app.game) { app.game.dispose(); app.game = null; }
  app.fx.reset();
  const lo = CLASSES[classOf(app.settings.loadout)];
  warmSoldiers(app.engine.scene, 1e4); // lo que no dio tiempo a preparar en el menú
  app.game = new Game(app, { diff: app.settings.diff, loadout: lo.weapons, grenades: lo.grenades, mode: app.mode, checkpoint: cp });
  app.game.warmShaders(); prewarm();
  $('#menu').hidden = true; $('#pause').hidden = true; $('#end').hidden = true; app.hud.show(true);
  app.state = 'playing'; app.portraitT = 0; document.body.classList.remove('paused', 'needRotate'); document.body.classList.add('playing'); Input.resetTouch();
  if (isTouch) { $('#touch').hidden = false; goFull(); }
  else Input.lock($('#c'));
}
// pantalla completa y horizontal en móvil (necesita un toque del jugador: se llama desde botones)
function goFull() {
  try { const de = document.documentElement; if (document.fullscreenElement || !de.requestFullscreen) return; const fs = de.requestFullscreen({ navigationUI: 'hide' }); if (fs && fs.then) fs.then(() => { app.wasFull = true; return screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape'); }).catch(() => { }); } catch (e) { }
}
const portrait = () => isTouch && matchMedia('(orientation: portrait)').matches;
const wakeAudio = () => { const c = app.audio && app.audio.c; if (c && c.state !== 'running') c.resume().catch(() => { }); }; // iOS deja el audio «interrumpido» tras una llamada o al cambiar de app
app.pauseGame = () => pause();
// botones de «continuar» de la campaña (menú, pausa y fin): solo si hay un punto guardado
function refreshCont(show = true) { const cp = show ? Campaign.get() : null; for (const b of document.querySelectorAll('[data-act=cont]')) { b.hidden = !cp; if (cp) b.textContent = b.closest('#end') ? 'Continuar' : (b.closest('#pause') ? 'Volver a: ' : 'Continuar: ') + CHECKPOINTS[cp.n].name; } return !!cp; }
// reiniciar o salir con la partida en marcha pide una segunda pulsación
function sure(b, txt) {
  if (b._sure) { clearTimeout(b._sure); b._sure = 0; b.classList.remove('ask'); b.textContent = b._txt; return true; }
  b._txt = b.textContent; b.textContent = txt; b.classList.add('ask'); b._sure = setTimeout(() => { b._sure = 0; b.classList.remove('ask'); b.textContent = b._txt; }, 3500); return false;
}
function pauseInfo() {
  const g = app.game; if (!g) return ''; const s = g.p.stats, o = g.objective;
  if (g.cq) return `Refuerzos: ${g.cq.tickets.ally} – ${g.cq.tickets.axis} · Tus bajas: ${g.cq.me.k}`;
  if (g.sv) return `Oleada ${g.sv.wave} · Tus bajas: ${g.sv.me.k}`;
  return (o ? `${o.title}. ${o.text}` : '') + ` Bajas: ${s.kills}.`;
}
function pause() { if (app.state !== 'playing') return; $('#pauseInfo').textContent = pauseInfo(); refreshCont(app.game && !app.game.bf); app.state = 'paused'; if (app.game) app.game.p.letGo(); app.pausedFrames = 0; document.body.classList.remove('playing'); document.body.classList.add('paused'); $('#pause').hidden = false; $('#touch').hidden = true; Input.resetTouch(); }
function resume() {
  if (app.state !== 'paused') return;
  // en vertical no se reanuda: se pide girar el móvil (antes la partida seguía detrás del aviso)
  if (portrait()) { document.body.classList.add('needRotate'); return; }
  $('#pause').hidden = true; app.state = 'playing'; app.portraitT = 0; document.body.classList.remove('paused', 'needRotate'); document.body.classList.add('playing'); Input.resetTouch(); wakeAudio();
  if (app.spawnOpen) { if (isTouch) goFull(); return; } // se vuelve a la pantalla de reaparición
  if (isTouch) { $('#touch').hidden = false; goFull(); } else Input.lock($('#c'));
}
app.endMission = (r) => {
  const gm = app.game, svc = bank(gm, r.win, false);
  setTimeout(() => {
    if (app.game !== gm || app.state === 'menu') return; // se reinició o salió mientras tanto
    app.state = 'end'; $('#pause').hidden = true; document.body.classList.remove('playing', 'paused', 'needRotate'); Input.resetTouch(); if (document.pointerLockElement) document.exitPointerLock();
    $('#end').hidden = false; $('#touch').hidden = true; app.hud.show(false); endService(svc);
    $('#easier').hidden = true; const cont = refreshCont(!r.mode || r.mode === 'campaign') && !r.win; if (!cont) refreshCont(false); $('#again').textContent = cont ? 'Desde el principio' : 'Jugar de nuevo'; $('#again').classList.toggle('big', !cont);
    if (r.mode === 'conquest') return endBattle(r);
    if (r.mode === 'survival') return endDefense(r);
    $('#endTitle').textContent = r.win ? 'Misión cumplida' : 'Caído en combate';
    $('#endText').textContent = r.win ? 'Los planos de defensa llegan al mando aliado. Le Mesnil-Sauveur es libre.' : (r.killer ? killedBy(r.killer) + ' ' : '') + (cont ? `Tu avance está guardado: ${CHECKPOINTS[Campaign.get().n].name.toLowerCase()}.` : 'Inténtalo de nuevo.');
    if (!r.win && ++app.deaths >= 2 && app.settings.diff !== 'recluta') $('#easier').hidden = false;
    const m = Math.floor(r.time / 60), s = Math.floor(r.time % 60);
    $('#endStats').innerHTML = [['Tiempo', `${m}:${String(s).padStart(2, '0')}`], ['Bajas', r.kills], ['Disparos a la cabeza', r.heads], ['Precisión', r.acc + ' %'], ['Compañeros vivos', r.allies + ' de 3'], ['Dificultad', r.diff]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
    $('#end').classList.toggle('win', r.win);
  }, r.win ? 600 : 0);
};
function killedBy(k) { const w = { sniper: 'un tirador', mg: 'una ametralladora', smg: 'un soldado con subfusil', rifle: 'un fusilero' }[k.role] || 'un enemigo'; return k.how === 'grenade' ? `Te alcanzó una granada de ${w}.` : `Te abatió ${w} a ${k.d} m.`; }
// resultados del campo de batalla
function endBattle(r) {
  const c = r.cq, m = Math.floor(r.time / 60), s = Math.floor(r.time % 60); app.spawnOpen = false;
  $('#endTitle').textContent = r.win ? 'Victoria' : 'Derrota';
  $('#endText').textContent = r.win ? 'El enemigo se ha quedado sin refuerzos. Le Mesnil-Sauveur es nuestro.' : 'Nos hemos quedado sin refuerzos. El enemigo controla el pueblo.';
  const best = c.best.isMe ? 'Tú' : `${c.best.name} (${c.best.team === 'ally' ? 'aliado' : 'alemán'})`;
  $('#endStats').innerHTML = [['Puntuación', c.pts], ['Puesto en tu bando', `${c.rank}.º de ${c.of}`], ['Bajas / muertes', `${c.kills} / ${c.deaths}`], ['Refuerzos', `${c.tickets.ally} – ${c.tickets.axis}`], ['Mejor soldado', `${best} · ${c.best.pts}`], ['Capturas / medallas', `${c.captured} / ${c.medals}`], ['Mejor racha', c.streak], ['Precisión · tiempo', `${r.acc} % · ${m}:${String(s).padStart(2, '0')}`]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  $('#end').classList.toggle('win', r.win);
}
// resultados de la última defensa
function endDefense(r) {
  const s = r.sv, t = `${Math.floor(r.time / 60)}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`;
  $('#endTitle').textContent = s.waves === 1 ? 'Una oleada superada' : s.waves ? `${s.waves} oleadas superadas` : 'La plaza ha caído';
  $('#endText').textContent = s.lost === 'plaza' ? 'El enemigo se ha hecho con la plaza. La próxima vez, no la dejes sola.' : 'Tu escuadra resistió hasta el final en la plaza de Le Mesnil-Sauveur.';
  $('#endStats').innerHTML = [['Puntuación', s.pts], ['Bajas', s.kills], ['Mejor racha', s.streak], ['Medallas', s.medals], ['Precisión', r.acc + ' %'], ['Tiempo', t]].map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('');
  $('#end').classList.toggle('win', s.waves >= 5);
}
// el mismo panel de preparación sirve para los tres modos
function brief(mode) {
  app.mode = mode; const cq = mode === 'conquest', sv = mode === 'survival';
  $('#briefTitle').textContent = cq ? 'Campo de batalla — Conquista' : sv ? 'Última defensa' : 'Operación Amanecer';
  $('#briefCq').hidden = !cq; $('#briefSv').hidden = !sv; $('#briefCamp').hidden = cq || sv;
  $('#goBtn').textContent = cq ? 'Comenzar batalla' : sv ? 'Comenzar defensa' : 'Comenzar misión';
  $('#restartBtn').textContent = cq ? 'Reiniciar batalla' : sv ? 'Reiniciar defensa' : 'Reiniciar misión';
  const saved = refreshCont(!cq && !sv); if (saved) $('#goBtn').textContent = 'Desde el principio'; $('#goBtn').classList.toggle('big', !saved); setPanel('brief');
}

// ajustes
function fillSettings() {
  const s = app.settings;
  $('#sQuality').value = s.quality; $('#sFpsCap').value = s.fpsCap || 'auto'; $('#sSens').value = s.sens; $('#sFov').value = s.fov; $('#sVol').value = s.vol;
  $('#sTouch').value = s.touchSens; $('#sBtn').value = s.btnSize; $('#sAssist').value = s.aimAssist; $('#sAds').value = s.touchAds; $('#vAds').textContent = (+s.touchAds).toFixed(2); $('#sOpac').value = s.btnOpacity; $('#vOpac').textContent = Math.round(s.btnOpacity * 100) + ' %'; $('#sAuto').checked = s.autoFire; $('#sVault').checked = s.autoVault; $('#sHold').checked = s.aimHold; $('#sFireAim').checked = s.fireAim; $('#sScopeHold').checked = s.scopeHold; $('#sScope').value = s.touchScope; $('#vScope').textContent = (+s.touchScope).toFixed(2); $('#sAccel').value = s.lookAccel; $('#sGyro').value = s.gyro; $('#sGyroS').value = s.gyroSens; $('#vGyro').textContent = (+s.gyroSens).toFixed(2); $('#gyroSet').hidden = s.gyro === 'no'; $('#sVibe').checked = s.vibrate; $('#sPrio').value = s.dynRes === false ? 'fija' : s.prio; $('#sFilm').checked = !!s.film;
  $('#vTouch').textContent = (+s.touchSens).toFixed(2); $('#vBtn').textContent = Math.round(s.btnSize * 100) + ' %';
  $('#sAdsM').value = s.adsSens; $('#vAdsM').textContent = (+s.adsSens).toFixed(2); $('#sAdsT').checked = !!s.adsToggle; $('#sCrH').checked = !!s.crouchHold; $('#sTips').checked = s.tips !== false; $('#sInvert').checked = s.invert; $('#sFps').checked = s.fps; $('#sShake').checked = s.shake;
  for (const k of ['Sens', 'Fov', 'Vol']) $('#v' + k).textContent = k === 'Vol' ? Math.round($('#s' + k).value * 100) + ' %' : k === 'Fov' ? $('#s' + k).value + '°' : (+$('#s' + k).value).toFixed(2);
}
function readSettings() {
  const s = app.settings, oldQ = s.quality;
  s.quality = $('#sQuality').value; s.fpsCap = $('#sFpsCap').value; s.sens = +$('#sSens').value; s.fov = +$('#sFov').value; s.vol = +$('#sVol').value;
  s.touchSens = +$('#sTouch').value; s.btnSize = +$('#sBtn').value; s.aimAssist = $('#sAssist').value; s.touchAds = +$('#sAds').value; s.btnOpacity = +$('#sOpac').value; s.autoFire = $('#sAuto').checked; s.autoVault = $('#sVault').checked; s.aimHold = Input.opts.aimHold = $('#sHold').checked; s.vibrate = $('#sVibe').checked; s.fireAim = $('#sFireAim').checked; s.scopeHold = $('#sScopeHold').checked; s.touchScope = +$('#sScope').value; s.lookAccel = $('#sAccel').value; s.gyro = $('#sGyro').value; s.gyroSens = +$('#sGyroS').value; s.prio = $('#sPrio').value; s.dynRes = s.prio !== 'fija'; s.film = $('#sFilm').checked;
  document.documentElement.style.setProperty('--bs', s.btnSize); applyLayout(s); applyPrio(app.engine, s); if (app.engine.film !== s.film) app.engine.setFilm(s.film);
  s.adsSens = +$('#sAdsM').value; s.adsToggle = $('#sAdsT').checked; s.crouchHold = $('#sCrH').checked; if ($('#sTips').checked && s.tips === false) Tips.reset(); s.tips = $('#sTips').checked; s.invert = $('#sInvert').checked; s.fps = $('#sFps').checked; s.shake = $('#sShake').checked;
  saveSettings(s); app.audio.setVolume(s.vol);
  if (oldQ !== s.quality) { app.engine.setQuality(s.quality); $('#qNote').hidden = false; }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b) return; const a = b.dataset.act;
  if (a === 'play') brief('campaign');
  else if (a === 'bf') brief('conquest');
  else if (a === 'sv') brief('survival');
  else if (a === 'go') startMission();
  else if (a === 'settings') { fillSettings(); setPanel('settings'); app.settingsFrom = app.state; }
  else if (a === 'controls') setPanel('controls');
  else if (a === 'back') { if (app.state === 'paused') { $('#menu').hidden = true; $('#pause').hidden = false; } else setPanel('main'); }
  else if (a === 'pctl') { $('#pause').hidden = true; $('#menu').hidden = false; setPanel('controls'); }
  else if (a === 'cont') { if (app.state !== 'paused' || sure(b, '¿Volver? Pulsa otra vez')) startMission(true); }
  else if (a === 'easier') { app.settings.diff = 'recluta'; saveSettings(app.settings); for (const r of document.querySelectorAll('input[name=diff]')) r.checked = r.value === 'recluta'; startMission(!!Campaign.get()); }
  else if (a === 'resume') resume();
  else if (a === 'restart') { if (app.state === 'paused' && !sure(b, '¿Empezar de cero? Pulsa otra vez')) return; $('#pause').hidden = true; startMission(); }
  else if (a === 'quit') { if (app.state === 'paused' && !sure(b, '¿Salir? Pulsa otra vez')) return; bank(app.game, false, true); if (app.game) { app.game.dispose(); app.game = null; } app.fx.reset(); showMenu(); }
  else if (a === 'pset') { fillSettings(); $('#pause').hidden = true; $('#menu').hidden = false; setPanel('settings'); app.settingsFrom = 'paused'; }
  else if (a === 'sback') { readSettings(); if (app.settingsFrom === 'paused') { $('#menu').hidden = true; $('#pause').hidden = false; } else setPanel('main'); }
  else if (a === 'layout') { readSettings(); if (portrait()) { $('#layNote').hidden = false; return; } $('#layNote').hidden = true; editLayout(app, () => saveSettings(app.settings)); }
  else if (a === 'reload') location.reload();
});
document.addEventListener('input', (e) => { if (e.target.closest('#settingsForm')) { readSettings(); fillSettings(); } });
// giroscopio: se activa (y en iPhone pide permiso) con el toque del jugador; si no llegan lecturas, se dice
async function gyroOn() { if (!isTouch || app.settings.gyro === 'no') { Gyro.stop(); $('#gyroNote').hidden = true; return; } const ok = await Gyro.start(); $('#gyroNote').hidden = ok || app.settings.gyro === 'no'; }
$('#sGyro').addEventListener('change', () => { app.settings.gyro = $('#sGyro').value; gyroOn(); });
for (const g of ['diff', 'loadout']) document.addEventListener('change', (e) => { if (e.target.name === g) { app.settings[g] = e.target.value; saveSettings(app.settings); } });
for (const r of document.querySelectorAll('input[name=diff]')) r.checked = r.value === app.settings.diff;
for (const r of document.querySelectorAll('input[name=loadout]')) r.checked = r.value === classOf(app.settings.loadout);
addEventListener('keydown', (e) => { if (e.code === 'Escape' && app.state === 'paused' && isTouch) resume(); if ((e.code === 'KeyP') && app.state === 'playing') { if (document.pointerLockElement) document.exitPointerLock(); else pause(); } });
// al salir de la app o girar el móvil en vertical, la partida se pausa sola
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { pause(); if (app.audio && app.audio.c && app.audio.c.state === 'running') app.audio.c.suspend().catch(() => { }); }
  else if (app.state !== 'paused') wakeAudio();
});
// Ctrl+W (agachado y avanzando) cerraría la pestaña sin preguntar
if (!isTouch) addEventListener('beforeunload', (e) => { if (app.state === 'playing') { e.preventDefault(); e.returnValue = ''; } });
addEventListener('pagehide', () => pause());
// salir de pantalla completa (gesto o botón «atrás» de Android) pausa la partida; al reanudar se vuelve a entrar
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && isTouch && app.wasFull) pause(); });
// botón «atrás» del móvil durante la partida: pausa en vez de salir de la página
if (isTouch) {
  try { history.pushState({ f44: 1 }, ''); } catch (e) { }
  addEventListener('popstate', () => { if (app.state === 'playing' || app.state === 'paused') { if (app.state === 'playing') pause(); try { history.pushState({ f44: 1 }, ''); } catch (e) { } } });
}
if (isTouch) matchMedia('(orientation: portrait)').addEventListener('change', (e) => { if (e.matches) { const was = app.state === 'playing'; pause(); if (was) document.body.classList.add('needRotate'); } else document.body.classList.remove('needRotate'); });

// primera vez en móvil: se mide cuánto tarda el menú (que dibuja el pueblo) y, si el móvil no da para «Media»,
// se baja a «Baja» antes de jugar
function bench(dt) {
  const b = app.bench; b.n++; if (b.n <= 40) return; // fuera la compilación y el calentamiento
  b.t += dt; b.k++;
  if (b.k >= 90) {
    const ms = b.t / b.k * 1000; app.bench = null;
    if (ms > 38 && app.settings.quality !== 'baja') {
      app.settings.quality = 'baja'; saveSettings(app.settings); try { sessionStorage.setItem('f44autoQ', '1'); } catch (e) { }
      $('#loading').hidden = false; ltxt.textContent = 'Ajustando la calidad a tu dispositivo…'; setTimeout(() => location.reload(), 50);
    }
  }
}

// ---------- bucle ----------
function loop(now) {
  requestAnimationFrame(loop); if (app.freeze) return;
  // ritmo: se salta el fotograma de pantalla si aún no toca (con margen para no perder uno por fluctuaciones)
  let cap = fpsCap(); if (isTouch && app.state === 'menu' && !app.bench) cap = cap ? Math.min(cap, 30) : 30; // el menú no necesita más
  if (cap) { const iv = 1000 / cap; if (now < (app.nextT || 0) - 2.5) return; app.nextT = (app.nextT || now) + iv; if (app.nextT < now - iv) app.nextT = now + iv; }
  app.engine.frameTarget = cap ? Math.max(1000 / cap, 16.7) : 16.7;
  const e = app.engine; const raw = (now - app.last) / 1000; let dt = Math.min(0.05, raw); app.last = now;
  if (app.bench) { if (app.state === 'menu') bench(dt); else app.bench = null; }
  const L = app.level; L.windU.value += dt;
  let fx = { hurt: 0, flash: 0, viewmodel: false };
  if (app.state === 'playing' && Input.hit('Pause')) pause();
  // si se empieza o se sigue en vertical (p. ej. iPhone, que no bloquea la orientación), se pausa enseguida
  if (app.state === 'playing' && portrait()) { if (!app.portraitT) app.portraitT = now; else if (now - app.portraitT > 700) { pause(); document.body.classList.add('needRotate'); } } else app.portraitT = 0;
  const cp = e.camera.position, gd = e.grassDist; if (L.grassFar) L.grassFar.value = gd;
  if (app.state === 'playing' || app.state === 'menu') e.adapt(raw);
  if (app.state === 'playing' && app.game) {
    app.game.update(dt);
    const g = app.game; fx.hurt = Math.max(g.hurtFlash, (1 - g.p.hp / 100) * 0.8); fx.flash = g.flash; fx.viewmodel = !g.p.dead && !g.p.scoped; fx.sunVis = g.sunVis;
    app.audio.tickAmbience(dt, g.phase >= 1 ? 0.8 : 0.3);
    e.followSun(g.p.pos);
  } else if (app.state === 'menu' || app.state === 'loading') {
    // cámara lenta sobre el pueblo
    const t = now / 1000 * 0.035; const c = e.camera; c.fov = 60; c.updateProjectionMatrix();
    c.position.set(-6 + Math.cos(t) * 62, 16 + Math.sin(t * 0.7) * 3, -8 + Math.sin(t) * 50); c.lookAt(12, 3, -16);
    e.followSun(new THREE.Vector3(14, 0, -15));
    if (!app.bench && (app.menuN = (app.menuN || 0) + 1) % 4 === 0) warmSoldiers(e.scene);
  } else if (app.game) { fx.viewmodel = app.state === 'paused' && !app.game.p.dead && !app.game.p.scoped; const g = app.game; fx.hurt = (1 - g.p.hp / 100) * 0.8; }
  if (app.state !== 'paused') app.fx.update(dt, e.camera, { x: 0.6, z: 0.25 });
  // en pausa la imagen está quieta: se redibuja poco (ahorra batería y calor en el móvil)
  if (L.updateGrass) L.updateGrass(cp, gd); // con la cámara ya en su sitio
  if (app.state !== 'paused' || (app.pausedFrames = (app.pausedFrames || 0) + 1) % 12 === 1) e.render(dt, fx);
  Input.endFrame();
}
boot().catch(err => { console.error(err); ltxt.textContent = 'Error al cargar: ' + err.message; });
