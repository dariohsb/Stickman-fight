'use strict';
// ===== Bucle principal, jugador, interacciones, render y HUD =====
const cv = document.getElementById('game'), ctx = cv.getContext('2d');
const ov = document.createElement('canvas'), oc = ov.getContext('2d');
let DPR = 1, VW = 0, VH = 0, ZOOM = 1;
const Game = { state: 'menu', paused: false, onEnd: null };
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1); VW = innerWidth; VH = innerHeight;
  cv.width = Math.round(VW * DPR); cv.height = Math.round(VH * DPR); ov.width = cv.width; ov.height = cv.height;
  ZOOM = clamp(Math.sqrt(VW * VH / (1150 * 700)), 0.5, 1.7) * (Math.min(VW, VH) < 500 ? 0.9 : 1);
}
addEventListener('resize', resize); resize();
cv.addEventListener('mousemove', e => { Input.mx = e.clientX; Input.my = e.clientY; });
cv.addEventListener('mousedown', e => { Sound.init(); if (e.button === 0) { Input.mdown = true; Input.mclick = true; } if (e.button === 2) Input.mrclick = true; Input.mx = e.clientX; Input.my = e.clientY; });
addEventListener('mouseup', e => { if (e.button === 0) Input.mdown = false; });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { Input.wheel += e.deltaY; e.preventDefault(); }, { passive: false });
const toWorld = (sx, sy) => ({ x: sx / ZOOM + W.cam.x, y: sy / ZOOM + W.cam.y });

// ---------- jugador ----------
function updatePlayer(dt) {
  const p = W.player;
  if (p.downed || W.ended) { p.vx = p.vy = 0; return; }
  if (W.minigame) {
    p.vx = p.vy = 0;
    if (Input.hit('Escape') || Input.hit('Backspace')) { W.minigame = null; Input.pressed.Escape = false; return; }
    const r = W.minigame.update(dt);
    if (r !== undefined) { const m = W.minigame; W.minigame = null; m.onDone(r); }
    return;
  }
  const mw = toWorld(Input.mx, Input.my);
  // movimiento
  let mx = 0, my = 0;
  if (Input.down('KeyW') || Input.down('ArrowUp')) my -= 1; if (Input.down('KeyS') || Input.down('ArrowDown')) my += 1;
  if (Input.down('KeyA') || Input.down('ArrowLeft')) mx -= 1; if (Input.down('KeyD') || Input.down('ArrowRight')) mx += 1;
  if (Input.touchMode) { mx += Input.touchMove.x; my += Input.touchMove.y; }
  const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
  // apuntado
  if (Input.touchMode) { if (Input.touchAim.active) p.ang = Math.atan2(Input.touchAim.y, Input.touchAim.x); else if (ml > 0.2) p.ang += angDiff(p.ang, Math.atan2(my, mx)) * Math.min(1, dt * 10); }
  else p.ang = Math.atan2(mw.y - p.y, mw.x - p.x);
  if (Input.hit('KeyC') || Input.hit('ControlLeft')) { p.crouch = !p.crouch; }
  // máscara
  if (!p.masked) {
    if (Input.down('KeyM')) { p.maskT += dt; if (p.maskT >= 0.8) { p.masked = true; Sound.play('mask'); msg('Máscara puesta. A partir de ahora, cualquiera que te vea dará la voz de alarma.', '#ff8c5a', 5); hint('masked', 'Agáchate [C] para moverte en silencio y esconderte tras mostradores. Elimina por la espalda con [F].'); } }
    else p.maskT = 0;
  }
  const atl = W.profile.up.atleta || 0;
  const heavy = p.bag && p.bag.weight * (1 - 0.1 * atl) > 1.3;
  const moving = ml > 0.1;
  p.sprint = (Input.down('ShiftLeft') || Input.down('ShiftRight') || Input.touchSprint) && moving && !p.crouch && p.stamina > 0.05 && !heavy && !p.carry;
  if (p.sprint) p.stamina = Math.max(0, p.stamina - dt * (0.28 - 0.04 * atl)); else p.stamina = Math.min(1, p.stamina + dt * 0.2);
  let speed = 150 * (1 + 0.06 * atl);
  if (p.sprint) speed *= 1.55; if (p.crouch) speed *= 0.55;
  if (p.bag) speed *= 1 - 0.2 * p.bag.weight * (1 - 0.12 * atl);
  if (p.carry) speed *= 0.62;
  if (W.inter) speed = 0;
  p.vx = lerp(p.vx, mx * speed, Math.min(1, dt * 14)); p.vy = lerp(p.vy, my * speed, Math.min(1, dt * 14));
  const ox = p.x, oy = p.y;
  moveEnt(p, p.vx * dt, p.vy * dt, false);
  for (const n of W.npcs) { if (n.down || n.dead || n.gone || n.carried || n.tied || n.state === 'cower') continue; const d = dist(p.x, p.y, n.x, n.y), m = p.r + n.r; if (d < m && d > 0.01) { p.x += (p.x - n.x) / d * (m - d) * 0.7; p.y += (p.y - n.y) / d * (m - d) * 0.7; } }
  collideCircle(p, false);
  const moved = Math.hypot(p.x - ox, p.y - oy);
  p.moving = moved > 0.3; p.walk += moved * 0.16;
  if (p.moving) { p.stepT -= moved / (p.sprint ? 52 : 40); if (p.stepT <= 0) { p.stepT = 1; Sound.play('step', p.crouch ? 0.12 : p.sprint ? 0.55 : 0.28); if (p.masked && !p.crouch) makeNoise(p.x, p.y, p.sprint ? 150 : 46, 'step'); } }
  // disparo
  const wantFire = Input.touchMode ? Input.touchAim.fire : (p.weapon.auto ? Input.mdown : Input.mclick);
  if (W.sniperMode) { if (Input.mclick) sniperShot(mw); if (Input.hit('Escape') || Input.mrclick) W.sniperMode = false; }
  else if (wantFire) { if (p.masked) playerFire(); else if (Input.mclick || Input.touchAim.fire) hint('nomask', 'Mantén [M] para ponerte la máscara y sacar el arma.'); }
  if (Input.hit('KeyR')) startReload();
  p.fireT -= dt; p.flashT -= dt;
  if (p.reloadT > 0) { p.reloadT -= dt; if (p.reloadT <= 0) { const need = p.weapon.mag - p.ammo, take = Math.min(need, p.reserve); p.ammo += take; p.reserve -= take; } }
  p.armorT -= dt; if (p.armorT <= 0 && p.armor < p.maxArmor) p.armor = Math.min(p.maxArmor, p.armor + 30 * dt);
  // acciones
  if (Input.hit('KeyQ')) shout();
  if (Input.hit('KeyF')) takedown();
  if (Input.hit('KeyG')) { if (p.carry) dropBody(); else if (p.bag) throwBag(1); }
  if (Input.hit('KeyX')) throwCoin(mw.x, mw.y);
  if (Input.hit('Digit1')) useHacker();
  if (Input.hit('Digit2') && p.sniperUses > 0) { W.sniperMode = !W.sniperMode; if (W.sniperMode) msg('Francotirador: haz clic sobre un objetivo visible', '#f2c14e'); }
  if (Input.hit('Digit3')) useECM();
  if (Input.hit('Digit4')) useSmoke(mw.x, mw.y);
  if (Input.hit('Digit5')) useMedkit();
  if (Input.hit('KeyT')) markTarget(mw);
  if (Input.hit('Tab')) W.showMap = !W.showMap;
  updateInteraction(dt);
  // botín directo a la furgoneta
  const vz = W.L.vanZone;
  if (p.bag && p.x > vz.x0 && p.x < vz.x1 && p.y > vz.y0 && p.y < vz.y1) { secureBag(p.bag); p.bag = null; }
  // munición
  for (let i = W.pickups.length - 1; i >= 0; i--) { const k = W.pickups[i]; k.t -= dt; if (k.t <= 0) { W.pickups.splice(i, 1); continue; } if (dist(k.x, k.y, p.x, p.y) < 24) { const add = Math.round(p.weapon.mag * 1.2); p.reserve += add; floatText(k.x, k.y - 10, '+' + add + ' munición', '#f2c14e'); Sound.play('reload', 0.4); W.pickups.splice(i, 1); } }
  if (p.masked) { const [tx, ty] = tileOf(p.x, p.y); if (W.L.vault && W.L.room[W.L.idx(tx, ty)] === W.L.vault.id) hint('vault', 'Estás en la bóveda: embolsa el botín [E] y llévalo a la furgoneta. Las bolsas pesadas te frenan.'); }
}
function shout() {
  const p = W.player; if (!p.masked || (W.shoutT || 0) > W.t) return;
  W.shoutT = W.t + 1.1; Sound.play('shout', 0.9); W.playerSpeech = { text: rnd.pick(['¡AL SUELO!', '¡QUIETOS TODOS!', '¡NADIE SE MUEVE!', '¡ABAJO!']), t: 1.4 };
  let n0 = 0;
  for (const n of W.npcs) {
    if (n.type !== 'civ' || n.down || n.tied || n.gone) continue;
    if (dist(n.x, n.y, p.x, p.y) < 330 && losClear(p.x, p.y, n.x, n.y)) { n.state = 'cower'; n.cowerT = 28 + rnd.range(0, 8); n.path = null; n.callT = 0; n.callSaid = false; n0++; }
  }
  if (!W.alarm) makeNoise(p.x, p.y, 240, 'shout');
  if (n0) hint('tie', 'Los civiles tirados al suelo se levantan pasado un rato: átalos con bridas [E] para que no avisen.');
}
function takedown() {
  const p = W.player; if (!p.masked || p.carry) return;
  let best = null, bd = 48;
  for (const n of W.npcs) {
    if (n.down || n.dead || n.tied || n.gone || n.carried) continue;
    const d = dist(n.x, n.y, p.x, p.y); if (d > bd) continue;
    const behind = Math.abs(angDiff(n.ang, Math.atan2(p.y - n.y, p.x - n.x))) > 1.75;
    const ok = n.type === 'civ' ? n.state === 'cower' || behind : (n.state !== 'combat' && (behind || n.state === 'idle' && n.susp < 0.2)) || (n.state === 'combat' && behind && n.type === 'cop');
    if (ok) { best = n; bd = d; }
  }
  if (!best) { msg('Para un derribo silencioso, acércate por la espalda', '#aab', 2); return; }
  Sound.play('takedown', 1); W.shake = 5;
  best.ang = Math.atan2(best.y - p.y, best.x - p.x);
  if (best.type === 'civ') { best.down = true; best.state = 'down'; best.path = null; W.stats.kos++; return; }
  npcDown(best, 'ko');
}
function sniperShot(mw) {
  const p = W.player; let best = null, bd = 40;
  for (const n of W.npcs) { if (n.down || n.dead || n.gone || !n.vis || n.type === 'civ') continue; const d = dist(mw.x, mw.y, n.x, n.y); if (d < bd) { bd = d; best = n; } }
  if (!best) { msg('Sin objetivo', '#aab', 1.5); return; }
  p.sniperUses--; W.sniperMode = false;
  setTimeout(() => { if (!W || best.down) return; Sound.at('silenced', best.x, best.y, 2000, 1); sparks(best.x, best.y, 6, '#fff'); npcDown(best, W.alarm ? 'shot' : 'ko'); W.hitmark = { t: 0.25, kill: true }; }, 500);
}
function markTarget(mw) {
  let best = null, bd = 50;
  for (const n of W.npcs) { if (n.down || n.dead || n.gone || !n.vis) continue; const d = dist(mw.x, mw.y, n.x, n.y); if (d < bd) { bd = d; best = n; } }
  if (best) { best.markT = W.alarm ? 8 : 14; Sound.play('beep', 0.5); }
}

// ---------- interacciones ----------
function handsFree() { const p = W.player; return !p.bag && !p.carry; }
function addPocket(v, x, y) { W.pocket += v; floatText(x, y - 14, '+' + fmt$(v)); Sound.play('cash', 0.7); }
function takeSpecial(it) {
  const sp = W.tg.special, val = W.L.specialValue; it.specialTaken = true;
  if (sp.bag) { W.player.bag = makeBag('especial', val, { special: true, weight: sp.weight || 1.3, name: sp.name }); msg(sp.name + ': ¡llévalo a la furgoneta!', '#3be1ff', 5); }
  else { W.pocket += val; W.specialTaken = true; banner('¡' + sp.name.toUpperCase() + '!', '+' + fmt$(val), '#3be1ff', 3); Sound.play('secure'); }
}
function gatherActions() {
  const p = W.player, L = W.L, acts = [];
  const add = (a) => { if (a) acts.push(a); };
  const R = 30;
  if (p.carry) {
    for (const it of L.inter) if (it.kind === 'closet' && rectDist(p.x, p.y, it.x0, it.y0, it.x1, it.y1) < R) {
      if (it.hidden < it.cap) add({ id: 'cl' + it.x, key: 'KeyE', d: 0, label: it.dumpster ? 'Tirar el cuerpo al contenedor' : 'Esconder el cuerpo en la taquilla', time: 0.8, x: it.x, y: it.y, fn: () => { const n = p.carry; p.carry = null; n.carried = false; n.hidden = true; it.hidden++; Sound.play('thud'); msg('Cuerpo escondido', '#6fdc8c', 2); } });
      else add({ id: 'clf', key: 'KeyE', d: 0, label: 'Está lleno', blocked: 'No cabe nada más aquí', x: it.x, y: it.y });
    }
    return acts;
  }
  // npcs
  for (const n of W.npcs) {
    if (n.gone || n.carried || n.hidden) continue;
    const d = dist(n.x, n.y, p.x, p.y); if (d > 46) continue;
    if (n.down && n.pager && n.pager.active) { add({ id: 'pg' + n.id, key: 'KeyE', d: d - 30, label: `Responder buscapersonas (${W.pagersUsed}/${W.pagersMax})`, time: 2.3, x: n.x, y: n.y, needMask: true, fn: () => { n.pager = null; if (W.pagersUsed >= W.pagersMax) { triggerAlarm('La central sospecha de tantas respuestas'); return; } W.pagersUsed++; msg('"Todo en orden, falsa alarma." Buscapersonas ' + W.pagersUsed + '/' + W.pagersMax, '#6fdc8c', 3); } }); continue; }
    if ((n.down || n.tied) && n.manager && n.keycard) { add({ id: 'kc' + n.id, key: 'KeyE', d: d - 5, label: 'Quitarle la tarjeta de acceso', time: 0.6, x: n.x, y: n.y, needMask: true, fn: () => { n.keycard = false; p.keycard = true; msg('Tarjeta de acceso conseguida', '#f2c14e'); Sound.play('uiok'); } }); continue; }
    if (n.down && !n.tied && !(n.pager && !n.pager.active)) { add({ id: 'bd' + n.id, key: 'KeyE', d, label: 'Cargar el cuerpo', time: 0.45, x: n.x, y: n.y, needMask: true, fn: () => { if (handsFree()) pickBody(n); else msg('Suelta la bolsa primero [G]', '#aab'); } }); continue; }
    if (n.type === 'civ' && n.state === 'cower') {
      if (n.manager && n.keycard) add({ id: 'kc' + n.id, key: 'KeyE', d: d - 5, label: 'Quitarle la tarjeta de acceso', time: 0.6, x: n.x, y: n.y, needMask: true, fn: () => { n.keycard = false; p.keycard = true; msg('Tarjeta de acceso conseguida', '#f2c14e'); Sound.play('uiok'); } });
      else if (p.ties > 0) add({ id: 'tie' + n.id, key: 'KeyE', d, label: `Atar con bridas (${p.ties})`, time: 0.9, x: n.x, y: n.y, needMask: true, fn: () => { n.state = 'tied'; n.tied = true; p.ties--; W.stats.tied++; Sound.play('click', 1); } });
      else add({ id: 'tie0', key: 'KeyE', d, label: 'Sin bridas', blocked: 'No te quedan bridas', x: n.x, y: n.y });
    }
  }
  // bolsas sueltas
  for (const b of W.bags) { const d = dist(b.x, b.y, p.x, p.y); if (d < 34 && b.z < 10) add({ id: 'bag', key: 'KeyE', d: d - 10, label: `Coger bolsa (${LOOT_TYPES[b.type]?.name || ''} ${fmt$(b.value)})`, time: 0.25, x: b.x, y: b.y, needMask: true, fn: () => { if (!handsFree()) return; W.bags.splice(W.bags.indexOf(b), 1); p.bag = { type: b.type, value: b.value, weight: b.weight, cases: b.cases, special: b.special, name: b.name }; Sound.play('thud', 0.4); } }); }
  // taladros atascados
  for (const dr of W.drills) if (dr.kind === 'drill' && dr.jam && !dr.done && dist(dr.x, dr.y, p.x, p.y) < 50) add({ id: 'dr', key: 'KeyE', d: 0, label: 'Reparar el taladro', time: 1.4, x: dr.x, y: dr.y, needMask: true, fn: () => { dr.jam = false; dr.jamT = rnd.range(12, 26) * (1 + 0.3 * (W.profile.up.taladro || 0)); Sound.play('uiok'); } });
  // objetos
  for (const it of L.inter) {
    const d = rectDist(p.x, p.y, it.x0, it.y0, it.x1, it.y1); if (d > R) continue;
    const a = actForInter(it); if (a) { a.d = d; a.x = it.x; a.y = it.y; a.id = a.id || ('it' + L.inter.indexOf(it) + a.label); acts.push(a); }
  }
  // puertas
  for (const dr of L.doors) {
    if (dr.type === 'arch') continue;
    const d = dist(dr.x, dr.y, p.x, p.y); if (d > 42) continue;
    const base = { d: d + 4, x: dr.x, y: dr.y };
    if (dr.type === 'vault') {
      if (dr.open) continue;
      if (W.drills.some(k => k.door === dr && !k.done)) continue;
      if (p.code && L.vaultCode) add({ ...base, id: 'vc', key: 'KeyE', label: 'Introducir el código ' + L.vaultCode, time: 2.2, needMask: true, fn: () => { openDoor(dr, p); banner('BÓVEDA ABIERTA', 'Silencio absoluto. Buen trabajo.', '#6fdc8c', 2.5); } });
      else add({ ...base, id: 'vd', key: 'KeyE', label: 'Colocar el taladro', time: 1.0, needMask: true, fn: () => placeDrill(dr, 'drill') });
      if (p.thermite > 0) add({ ...base, id: 'vt', key: 'KeyH', label: 'Usar termita', time: 1.0, needMask: true, fn: () => { p.thermite--; placeDrill(dr, 'thermite'); } });
      continue;
    }
    if (dr.open) { add({ ...base, id: 'dc' + dr.id, key: 'KeyE', label: 'Cerrar la puerta', time: 0, fn: () => closeDoor(dr) }); continue; }
    if (dr.type === 'locked') add({ ...base, id: 'dl' + dr.id, key: 'KeyE', label: 'Forzar la cerradura', time: 0, needMask: !(!W.L.restricted[W.L.idx(dr.tx, dr.ty)] && false), fn: () => startMG(MG_lockpick({ pins: 3 + Math.floor(W.tg.stars / 2) }), ok => { if (ok) { dr.type = 'normal'; openDoor(dr, p); } }) });
    else if (dr.type === 'keycard') { if (p.keycard) add({ ...base, id: 'dk' + dr.id, key: 'KeyE', label: 'Pasar la tarjeta', time: 0.5, fn: () => { dr.type = 'normal'; openDoor(dr, p); Sound.play('beep'); } }); else add({ ...base, id: 'dk0', key: 'KeyE', label: 'Necesitas una tarjeta de acceso', blocked: 'Busca la tarjeta en despachos o en el gerente' }); }
    else add({ ...base, id: 'do' + dr.id, key: 'KeyE', label: 'Abrir la puerta', time: 0, fn: () => openDoor(dr, p) });
  }
  // furgoneta
  const vz = L.vanZone;
  if (p.x > vz.x0 && p.x < vz.x1 && p.y > vz.y0 && p.y < vz.y1) {
    const total = W.secured + W.pocket;
    add({ id: 'van', key: 'KeyE', d: 99, label: total >= L.minTake ? 'Escapar con ' + fmt$(total) : `Escapar (objetivo: ${fmt$(total)} / ${fmt$(L.minTake)})`, time: 1.5, x: (L.van.x0 + L.van.x1) / 2, y: L.van.y0, fn: () => endHeist(true) });
  }
  acts.sort((a, b) => a.d - b.d);
  return acts;
}
function actForInter(it) {
  const p = W.player, L = W.L, hf = handsFree();
  const busy = { blocked: p.carry ? 'Llevas un cuerpo encima' : 'Tienes las manos ocupadas: lanza la bolsa [G]' };
  switch (it.kind) {
    case 'pocket': if (it.done) return null; return { key: 'KeyE', label: `${it.label} (${fmt$(it.value)})`, time: it.time, needMask: true, fn: () => { it.done = true; addPocket(it.value, it.x, it.y); if (it.noise) makeNoise(p.x, p.y, it.noise, 'step'); } };
    case 'search': if (it.done) return null; return { key: 'KeyE', label: it.label, time: 1.1, fn: () => searchIt(it) };
    case 'case': {
      if (it.done) return null;
      const canAdd = hf || (p.bag && p.bag.type === 'joyas' && p.bag.cases > 0 && p.bag.cases < 4);
      if (!canAdd) return { key: 'KeyE', label: 'Vitrina', ...(p.bag && p.bag.type === 'joyas' ? { blocked: 'La bolsa de joyas está llena (4 vitrinas)' } : busy) };
      return { key: 'KeyE', label: (p.cutter ? 'Cortar la vitrina' : 'Romper la vitrina') + ` (${fmt$(it.value)})`, time: p.cutter ? 1.3 : 0.35, needMask: true, fn: () => {
        it.done = true; it.broken = !p.cutter;
        if (!p.cutter) { Sound.play('glass', 1); makeNoise(it.x, it.y, 260, 'glass'); for (let k = 0; k < 16; k++) part(it.x, it.y, { vx: rnd.range(-120, 120), vy: rnd.range(-120, 120), life: 0.7, size: 2.5, col: 'rgba(200,235,255,0.8)', type: 'glass', drag: 5, vr: 10 }); }
        else Sound.play('click', 1);
        if (!p.bag) p.bag = makeBag('joyas', it.value, { cases: 1 }); else { p.bag.value += it.value; p.bag.cases++; p.bag.weight += 0.08; }
        floatText(it.x, it.y - 12, '+' + fmt$(it.value), '#c77dff');
      } };
    }
    case 'safe': {
      if (it.locked) return { key: 'KeyE', label: 'Abrir la caja fuerte', time: 0, needMask: true, fn: () => startMG(MG_safe({ digits: W.tg.stars >= 3 ? 3 : 2 }), ok => { if (ok) { it.locked = false; Sound.play('done'); } }) };
      if (it.isSpecial && !it.specialTaken) return hf ? { key: 'KeyE', label: 'Coger: ' + W.tg.special.name, time: 1.0, needMask: true, fn: () => takeSpecial(it) } : { key: 'KeyE', label: W.tg.special.name, ...busy };
      if (it.content && it.content.bags > 0) return hf ? { key: 'KeyE', label: `Embolsar ${LOOT_TYPES[it.content.loot].name.toLowerCase()} (${fmt$(it.content.per)})`, time: 0.9, needMask: true, fn: () => { it.content.bags--; p.bag = makeBag(it.content.loot, it.content.per); Sound.play('cash', 0.5); } } : { key: 'KeyE', label: 'Caja fuerte', ...busy };
      return null;
    }
    case 'pile': if (it.bags <= 0) return null; return hf ? { key: 'KeyE', label: (it.label || `Embolsar ${LOOT_TYPES[it.loot].name.toLowerCase()}`) + ` (${fmt$(it.per)})`, time: 1.1, needMask: true, fn: () => { it.bags--; p.bag = makeBag(it.loot, it.per); Sound.play('cash', 0.5); if (it.loot === 'oro') hint('gold', 'El oro pesa mucho: no puedes correr. Lánzalo [G] para avanzar más rápido.'); } } : { key: 'KeyE', label: 'Botín', ...busy };
    case 'depbox': if (it.done) return null; return { key: 'KeyE', label: 'Abrir una caja de seguridad', time: 1.5, needMask: true, fn: () => { it.done = true; addPocket(it.value, it.x, it.y); Sound.play('click', 1); } };
    case 'painting': if (it.done) return null; return hf ? { key: 'KeyE', label: `Recortar el cuadro (${fmt$(it.value)})`, time: 2.0, needMask: true, fn: () => { it.done = true; p.bag = makeBag('arte', it.value); Sound.play('click', 1); } } : { key: 'KeyE', label: 'Cuadro', ...busy };
    case 'server': if (it.done) return null; if (it.lockT > W.t) return { key: 'KeyE', label: 'Servidor bloqueado', blocked: 'Espera ' + Math.ceil(it.lockT - W.t) + ' s' }; return { key: 'KeyE', label: `Descargar datos bancarios (${fmt$(it.value)})`, time: 0, needMask: true, fn: () => startMG(MG_hack({ title: 'DESCARGAR DATOS', time: 15 }), ok => { if (ok) { it.done = true; addPocket(it.value, it.x, it.y); Sound.play('done'); } else { it.lockT = W.t + 10; msg('Conexión rechazada. Reintenta en 10 s', '#ff8c5a'); } }) };
    case 'terminal': {
      if (W.terminalHacked) return null;
      const op = W.operator; if (op && !op.down && !op.dead && dist(op.x, op.y, it.x, it.y) < 90) return { key: 'KeyE', label: 'Sistema de seguridad', blocked: 'El vigilante está en su puesto' };
      if (it.lockT > W.t) return { key: 'KeyE', label: 'Sistema bloqueado', blocked: 'Espera ' + Math.ceil(it.lockT - W.t) + ' s' };
      return { key: 'KeyE', label: 'Hackear el sistema de seguridad', time: 0, needMask: true, fn: () => startMG(MG_hack({ title: 'SISTEMA DE SEGURIDAD', time: 16, len: 5 }), ok => { if (ok) { W.terminalHacked = true; banner('SEGURIDAD HACKEADA', 'Cámaras y láseres desactivados', '#3be1ff', 3); Sound.play('done'); } else { it.lockT = W.t + 12; msg('Intrusión detectada: alguien viene a mirar', '#ff8c5a'); const g = nearestGuard(it.x, it.y); if (g && !W.alarm) investigate(g, it.x, it.y, 6); } }) };
    }
    case 'fuse': if (W.fuseUsed) return null; return { key: 'KeyE', label: 'Cortar la luz del edificio', time: 1.5, needMask: true, fn: cutPower };
    case 'special': if (it.done) return null; return hf ? { key: 'KeyE', label: 'Coger: ' + W.tg.special.name, time: 1.6, needMask: true, fn: () => { it.done = true; takeSpecial(it); } } : { key: 'KeyE', label: W.tg.special.name, ...busy };
  }
  return null;
}
function searchIt(it) {
  const p = W.player; it.done = true; let found = false;
  for (const c of it.contents) {
    if (c === 'keycard') { p.keycard = true; found = true; msg('¡Tarjeta de acceso encontrada!', '#f2c14e', 4); Sound.play('uiok'); }
    else if (c === 'code') { p.code = true; found = true; banner('CÓDIGO DE LA BÓVEDA', W.L.vaultCode + ' — ábrela en silencio', '#3be1ff', 4); Sound.play('done'); }
    else if (c === 'special') { found = true; takeSpecial(it); }
    else if (c.cash) { found = true; addPocket(c.cash, it.x, it.y); }
  }
  if (!found) floatText(it.x, it.y - 12, 'Nada', '#aab');
}
function placeDrill(dr, kind) {
  const p = W.player; const lvl = W.profile.up.taladro || 0;
  const side = dr.axis === 'h' ? (p.y < dr.y ? -1 : 1) : (p.x < dr.x ? -1 : 1);
  const x = dr.axis === 'h' ? dr.x : dr.x + side * 20, y = dr.axis === 'h' ? dr.y + side * 20 : dr.y;
  W.drills.push({ kind, door: dr, x, y, prog: 0, dur: kind === 'thermite' ? 12 : (40 + 12 * W.tg.stars) * (1 - 0.18 * lvl), jam: false, jamT: rnd.range(10, 22) * (1 + 0.35 * lvl), noiseT: 1, done: false, ang: Math.atan2(dr.y - y, dr.x - x) });
  if (kind === 'drill') { msg('Taladro en marcha. Vigila que no se atasque.', '#f2c14e', 4); hint('drill', 'El taladro hace ruido: los guardias cercanos vendrán a mirar. Si lo ven, darán la alarma.'); }
  else { msg('¡Termita! Va a llamar mucho la atención.', '#ff8c5a', 4); }
}
function startMG(m, onDone) { m.onDone = onDone; W.minigame = m; W.inter = null; W.interProg = 0; }
function updateInteraction(dt) {
  const p = W.player;
  const acts = gatherActions(); W.acts = acts;
  const prim = acts.find(a => a.key === 'KeyE'), sec = acts.find(a => a.key === 'KeyH');
  let holding = false;
  for (const act of [prim, sec]) {
    if (!act) continue;
    const k = act.key;
    const down = Input.down(k) || (k === 'KeyE' && Input.touchUse), hit = Input.hit(k) || (k === 'KeyE' && Input.touchUseHit);
    if (act.blocked) { if (hit) { Sound.play('fail', 0.4); msg(act.blocked, '#aab', 2); } continue; }
    if (act.needMask && !p.masked) { if (hit) { msg('Necesitas la máscara: mantén [M]', '#ff8c5a', 2.5); Sound.play('fail', 0.4); } continue; }
    if (!act.time) { if (hit) act.fn(); continue; }
    if (down) {
      holding = true;
      if (!W.inter || W.inter.id !== act.id) { W.inter = act; W.interProg = 0; }
      W.interProg += dt;
      if (W.interProg >= act.time) { W.inter = null; W.interProg = 0; act.fn(); Input.keys[k] = false; Input.touchUse = false; }
      break;
    }
  }
  if (!holding) { W.inter = null; W.interProg = 0; }
}

// ---------- sistemas por fotograma ----------
function operatorOk() { if (!W.L.security) return true; const o = W.operator; return !!(o && !o.down && !o.dead); }
function camsDisabled() { return W.camsLoopT > 0 || W.ecmT > 0 || !W.power || W.terminalHacked; }
function updateCams(dt) {
  const p = W.player, off = camsDisabled();
  for (const c of W.cams) {
    c.ang = c.base + Math.sin(W.t * c.speed + c.phase) * c.sweep;
    if (c.dead || off || W.alarm || W.demo) { c.susp = Math.max(0, c.susp - dt); c.watching = false; continue; }
    c.watching = false;
    const range = c.range || 300, fov = 1.0;
    let rate = 0;
    if (playerSuspicious() === 'player' && !p.downed && !inVanZone(p.x, p.y)) {
      const d = dist(c.x, c.y, p.x, p.y);
      const l = lerp(0.5, 1, playerLight());
      if (d < range * l && Math.abs(angDiff(c.ang, Math.atan2(p.y - c.y, p.x - c.x))) < fov / 2 && losClear(c.x, c.y, p.x, p.y)) { rate = (0.7 + 1.9 * (1 - d / range)) * W.diff.det * (W.has('camaras') ? 1.25 : 1) * (p.crouch ? 0.7 : 1) * (1 - 0.12 * (W.profile.up.sigilo || 0)); c.watching = true; }
    }
    if (!rate) for (const e of W.evidence) { const d = dist(c.x, c.y, e.x, e.y); if (d < range && Math.abs(angDiff(c.ang, Math.atan2(e.y - c.y, e.x - c.x))) < fov / 2 && losClear(c.x, c.y, e.x, e.y)) { rate = 1.4; c.watching = true; break; } }
    if (rate) c.susp = Math.min(1, c.susp + rate * dt); else c.susp = Math.max(0, c.susp - 0.3 * dt);
    if (c.susp >= 1) {
      if (operatorOk()) triggerAlarm(c.outside ? 'La cámara exterior te ha grabado' : 'Una cámara te ha grabado');
      else if (!c.noOpMsg) { c.noOpMsg = true; msg('La cámara te ve… pero nadie vigila los monitores', '#6fdc8c', 3); }
    }
  }
}
function updateLasers(dt) {
  const p = W.player, off = !W.power || W.terminalHacked;
  for (const l of W.lasers) {
    if (l.mode === 'blink') l.on = ((W.t + l.phase) % l.period) / l.period < l.duty;
    else { l.y += l.dir * l.speed * dt; if (l.y > l.ymax) { l.y = l.ymax; l.dir = -1; } if (l.y < l.ymin) { l.y = l.ymin; l.dir = 1; } l.on = true; }
    l.active = l.on && !off;
    if (l.active && !W.alarm && !W.demo && !p.downed && segDist(p.x, p.y, l.x0, l.y, l.x1, l.y) < p.r - 3) { triggerAlarm('Has cruzado un láser'); sparks(p.x, l.y, 10, '#ff3b4e'); }
  }
}
function updateDrills(dt) {
  let drillVol = 0, thermVol = 0;
  for (const d of W.drills) {
    if (d.done) continue;
    const dd = dist(d.x, d.y, W.player.x, W.player.y);
    if (d.kind === 'drill') {
      if (!d.jam) {
        d.prog += dt / d.dur; d.jamT -= dt; d.noiseT -= dt; drillVol = Math.max(drillVol, 0.09 * Math.max(0, 1 - dd / 700));
        if (rnd.chance(dt * 12)) sparks(d.x + Math.cos(d.ang) * 12, d.y + Math.sin(d.ang) * 12, 1, '#ffd27a', 120);
        if (d.noiseT <= 0) { d.noiseT = 3; makeNoise(d.x, d.y, 130, 'drill'); }
        if (d.jamT <= 0 && d.prog < 0.97) { d.jam = true; Sound.at('drillJam', d.x, d.y, 900, 1); msg('¡El taladro se ha atascado!', '#ff8c5a', 3); }
      }
    } else {
      d.prog += dt / d.dur; d.noiseT -= dt; thermVol = Math.max(thermVol, 0.12 * Math.max(0, 1 - dd / 800));
      for (let k = 0; k < 3; k++) part(d.x + rnd.range(-8, 8), d.y + rnd.range(-8, 8), { vx: rnd.range(-90, 90), vy: rnd.range(-160, -30), life: rnd.range(0.2, 0.6), size: rnd.range(1.5, 3), col: rnd.pick(['#fff3b0', '#ffb347', '#ff6a2a']), type: 'spark', drag: 2, g: 260 });
      if (rnd.chance(dt * 6)) part(d.x, d.y, { vx: rnd.range(-20, 20), vy: -30, life: 1.5, size: 10, col: 'rgba(120,120,120,0.35)', type: 'smoke', drag: 0.5 });
      lightFlash(d.x, d.y, 120 + rnd.range(0, 40), 0.05, '#ffb347');
      if (d.noiseT <= 0) { d.noiseT = 1.6; makeNoise(d.x, d.y, 340, 'thermite'); }
    }
    if (d.prog >= 1) { d.done = true; d.door.open = true; d.door.melted = d.kind === 'thermite'; Sound.at('vault', d.x, d.y, 1200, 1); Sound.play('done'); banner('BÓVEDA ABIERTA', '¡A por el botín!', '#6fdc8c', 2.5); W.shake = 6; }
  }
  W.loops.drill.set(drillVol); W.loops.thermite.set(thermVol);
}
function updatePagers(dt) {
  if (W.alarm) return;
  for (const n of W.npcs) {
    const pg = n.pager; if (!pg) continue;
    if (!pg.active) { pg.delay -= dt; if (pg.delay <= 0) { pg.active = true; Sound.at('pager', n.x, n.y, 1000, 1); msg('📟 El buscapersonas del guardia está sonando', '#f2c14e', 3); pg.beepT = 1.5; } continue; }
    if (W.inter && W.inter.id === 'pg' + n.id) continue;
    pg.t -= dt; pg.beepT -= dt;
    if (pg.beepT <= 0) { pg.beepT = 1.6; Sound.at('pager', n.x, n.y, 900, 0.6); }
    if (pg.t <= 0) { n.pager = null; triggerAlarm('Nadie respondió al buscapersonas'); }
  }
}
function updateNPCs(dt) {
  for (const n of W.npcs) {
    if (n.gone || n.carried) continue;
    n.speechT -= dt; n.markT -= dt; n.flashT -= dt; n.hitT -= dt;
    if (n.down || n.tied || n.dead) continue;
    if (n.type === 'civ') updateCiv(n, dt); else updateGuard(n, dt);
  }
  // separación
  const list = W.npcs.filter(n => !n.down && !n.dead && !n.gone && !n.carried && !n.tied && n.state !== 'cower');
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j]; const d = dist(a.x, a.y, b.x, b.y), m = a.r + b.r;
    if (d < m && d > 0.01) { const push = (m - d) / 2; const ux = (a.x - b.x) / d, uy = (a.y - b.y) / d; a.x += ux * push; a.y += uy * push; b.x -= ux * push; b.y -= uy * push; collideCircle(a, true); collideCircle(b, true); }
  }
  for (let i = W.npcs.length - 1; i >= 0; i--) if (W.npcs[i].gone) W.npcs.splice(i, 1);
}
function updateMisc(dt) {
  W.camsLoopT -= dt; W.ecmT -= dt;
  if (!W.power) { W.powerT -= dt; if (W.powerT <= 0) { W.power = true; computeLightGrid(W.L, W.L.light, true); msg('Ha vuelto la luz', '#f2c14e'); } }
  for (const s of W.smokes) { s.t -= dt; if (s.t > 0 && rnd.chance(dt * 10)) part(s.x + rnd.range(-s.r, s.r) * 0.6, s.y + rnd.range(-s.r, s.r) * 0.6, { vx: rnd.range(-10, 10), vy: rnd.range(-10, 10), life: 3, size: rnd.range(26, 44), col: 'rgba(190,195,205,0.32)', type: 'smoke', drag: 0.3 }); }
  W.smokes = W.smokes.filter(s => s.t > 0);
  for (let i = W.coins.length - 1; i >= 0; i--) { const c = W.coins[i]; c.t += dt; if (c.t >= c.dur) { makeNoise(c.tx, c.ty, 210, 'coin'); Sound.at('coin', c.tx, c.ty, 500, 1); W.coins.splice(i, 1); } }
  for (let i = W.particles.length - 1; i >= 0; i--) { const q = W.particles[i]; q.life -= dt; if (q.life <= 0) { W.particles.splice(i, 1); continue; } q.vx *= Math.exp(-q.drag * dt); q.vy *= Math.exp(-q.drag * dt); q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt; }
  for (let i = W.tracers.length - 1; i >= 0; i--) { W.tracers[i].t -= dt; if (W.tracers[i].t <= 0) W.tracers.splice(i, 1); }
  for (let i = W.flashes.length - 1; i >= 0; i--) { W.flashes[i].t -= dt; if (W.flashes[i].t <= 0) W.flashes.splice(i, 1); }
  for (let i = W.texts.length - 1; i >= 0; i--) { const t = W.texts[i]; t.t -= dt; t.y -= dt * 22; if (t.t <= 0) W.texts.splice(i, 1); }
  for (let i = W.msgs.length - 1; i >= 0; i--) { W.msgs[i].t -= dt; if (W.msgs[i].t <= 0) W.msgs.splice(i, 1); }
  if (W.banner) { W.banner.t -= dt; if (W.banner.t <= 0) W.banner = null; }
  if (W.hitDirs) for (const h of W.hitDirs) h.t -= dt * 1.5;
  if (W.hitmark) { W.hitmark.t -= dt; if (W.hitmark.t <= 0) W.hitmark = null; }
  if (W.playerSpeech) { W.playerSpeech.t -= dt; if (W.playerSpeech.t <= 0) W.playerSpeech = null; }
  W.shake = Math.max(0, W.shake - dt * 18); W.hurtFlash = Math.max(0, W.hurtFlash - dt * 1.5);
  for (const d of W.L.doors) { const target = d.open ? 1 : 0; d.anim += (target - d.anim) * Math.min(1, dt * 10); if (d.type === 'vault' && !d.open) d.spin = (d.spin || 0) + (W.drills.some(k => k.door === d && !k.done && !k.jam) ? dt * 0.6 : 0); }
  // eventos
  if (W.shiftT > 0 && !W.shiftDone && W.t > W.shiftT && !W.alarm && !W.demo) {
    W.shiftDone = true; const fd = W.L.frontDoor;
    for (let k = 0; k < 2; k++) { const rooms = W.L.rooms.filter(r => r.role !== 'boveda'); const route = []; for (let j = 0; j < 3; j++) { const p = W.L.randFree(rnd.pick(rooms)); route.push({ x: p.x, y: p.y, wait: rnd.range(2, 4) }); } spawnNPC('guard', fd.x + (k ? 20 : -20), fd.y + 30, { route }); }
    msg('⏱ Cambio de turno: dos guardias más acaban de entrar', '#ff8c5a', 5);
  }
}
function computeVisibility() {
  const p = W.player, N = 200, pts = W.visPoly; pts.length = 0;
  for (let k = 0; k < N; k++) { const a = k / N * TAU, dx = Math.cos(a), dy = Math.sin(a); const d = Math.min(800, castRay(p.x, p.y, dx, dy, 800, opaqueAt, W.seen) + 14); pts.push(p.x + dx * d, p.y + dy * d); }
  for (const n of W.npcs) { if (n.gone || n.carried || n.hidden) { n.vis = false; continue; } n.vis = dist(n.x, n.y, p.x, p.y) < 800 && losClear(p.x, p.y, n.x, n.y, false); }
  for (const c of W.cams) if (!c.seen && dist(c.x, c.y, p.x, p.y) < 700 && losClear(p.x, p.y, c.x, c.y, false)) c.seen = true;
  W.mapT -= 1 / 60; if (W.mapT <= 0) { W.mapT = 0.5; W.minimap = buildMinimap(W.L, W.seen, W.revealed); }
}
function updateCamera(dt) {
  const p = W.player, L = W.L;
  let tx, ty;
  if (W.demo) { const t = W.real * 0.05; tx = (L.bx + L.bw / 2) * T + Math.cos(t) * L.bw * T * 0.35; ty = (L.by + L.bh / 2) * T + Math.sin(t * 1.3) * L.bh * T * 0.3; }
  else {
    const mw = toWorld(Input.mx, Input.my);
    const ax = Input.touchMode ? Math.cos(p.ang) * 60 : clamp((mw.x - p.x) * 0.22, -150, 150), ay = Input.touchMode ? Math.sin(p.ang) * 60 : clamp((mw.y - p.y) * 0.22, -110, 110);
    tx = p.x + ax; ty = p.y + ay;
  }
  const vw = VW / ZOOM, vh = VH / ZOOM;
  const cx = clamp(tx - vw / 2, -40, L.W * T - vw + 40), cy = clamp(ty - vh / 2, -40, L.H * T - vh + 40);
  const k = Math.min(1, dt * (W.demo ? 1 : 7));
  W.cam.x += (cx - W.cam.x) * k; W.cam.y += (cy - W.cam.y) * k;
}

// ---------- final ----------
function endHeist(escaped, reason) {
  if (W.ended) return;
  W.ended = true; W.endT = 0;
  const L = W.L, tg = W.tg;
  const take = escaped ? W.secured + W.pocket : 0;
  const lines = [];
  let payout = take;
  if (escaped) {
    lines.push(['Botín asegurado en la furgoneta', W.secured]);
    lines.push(['Botín en los bolsillos', W.pocket]);
    const met = take >= L.minTake;
    if (met) { const b = Math.round(take * 0.15); lines.push(['Contrato cumplido (+15 %)', b]); payout += b; }
    else lines.push(['Contrato no cumplido (mínimo ' + fmt$(L.minTake) + ')', 0]);
    if (!W.alarm) { const b = Math.round(take * 0.25); lines.push(['Fantasma: sin alarma (+25 %)', b]); payout += b; }
    if (W.stats.kills === 0) { const b = Math.round(take * 0.1); lines.push(['Profesional: sin bajas (+10 %)', b]); payout += b; }
    if (W.civPenalty) { const pen = Math.round(W.civPenalty * 2500 * tg.lootMult); lines.push(['Civiles heridos', -pen]); payout -= pen; }
  }
  payout = Math.max(0, payout);
  const xp = escaped ? Math.round((payout / 14 + (W.alarm ? 0 : 450) + 250 * tg.stars + (W.specialSecured || W.specialTaken ? 600 : 0)) * W.diff.xp) : 120;
  W.result = { escaped, reason: reason || '', take, payout, lines, xp, stealth: !W.alarm, time: W.t, stats: { ...W.stats }, special: W.specialSecured || W.specialTaken, met: take >= L.minTake, contract: W.contract };
  for (const k in W.loops) W.loops[k].stop();
  Sound.music.set(0);
  Sound.play(escaped ? 'win' : 'lose');
  if (escaped) banner('¡HUIDA COMPLETADA!', fmt$(payout), '#6fdc8c', 3); else banner('DETENIDO', reason, '#ff3b4e', 3);
  setTimeout(() => { if (Game.onEnd) Game.onEnd(W.result); }, 2600);
}

// ---------- render ----------
function render() {
  const L = W.L, z = ZOOM, p = W.player;
  const shx = W.shake ? rnd.range(-W.shake, W.shake) : 0, shy = W.shake ? rnd.range(-W.shake, W.shake) : 0;
  const cx = W.cam.x + shx / z, cy = W.cam.y + shy / z;
  const vw = VW / z, vh = VH / z;
  const wt = () => ctx.setTransform(z * DPR, 0, 0, z * DPR, -cx * z * DPR, -cy * z * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.fillStyle = '#05070b'; ctx.fillRect(0, 0, VW, VH);
  wt();
  const x0 = Math.max(0, Math.floor(cx)), y0 = Math.max(0, Math.floor(cy)), x1 = Math.min(L.W * T, Math.ceil(cx + vw)), y1 = Math.min(L.H * T, Math.ceil(cy + vh));
  const inView = (x, y, m = 60) => x > cx - m && x < cx + vw + m && y > cy - m && y < cy + vh + m;
  if (x1 > x0 && y1 > y0) ctx.drawImage(W.st.floor, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
  const t = W.t;
  // furgoneta
  const vz = L.vanZone;
  if (!W.demo) { ctx.fillStyle = `rgba(111,220,140,${0.08 + 0.05 * Math.sin(t * 3)})`; rr(ctx, vz.x0, vz.y0, vz.x1 - vz.x0, vz.y1 - vz.y0, 8); ctx.fill(); ctx.strokeStyle = 'rgba(111,220,140,0.5)'; ctx.setLineDash([8, 6]); ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); }
  drawVan(ctx, L.van, t, true);
  // coches de policía
  if (W.police.phase === 'assault' || W.police.phase === 'break') for (const s of L.policeSpawns.slice(0, 2)) drawPoliceCar(ctx, s.x + (s.x < L.W * T / 2 ? 30 : -30), s.y - 20, t);
  // objetos
  for (const it of L.inter) if (inView(it.x, it.y)) drawInter(ctx, it, t);
  for (const k of W.pickups) { ctx.fillStyle = '#3d4a2f'; rr(ctx, k.x - 7, k.y - 5, 14, 10, 2); ctx.fill(); ctx.fillStyle = '#f2c14e'; ctx.fillRect(k.x - 4, k.y - 2, 8, 2); }
  for (const c of W.coins) { const f = c.t / c.dur; const x = lerp(p.x, c.tx, f), y = lerp(p.y, c.ty, f) - Math.sin(f * Math.PI) * 40; ctx.fillStyle = '#f2c14e'; ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill(); }
  for (const d of W.drills) drawDrill(ctx, d, t);
  // bolsas
  for (const b of W.bags) { ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(b.x + 2, b.y + 4, 10, 6, 0, 0, TAU); ctx.fill(); ctx.save(); ctx.translate(b.x, b.y - b.z * 0.6); ctx.rotate(b.rot || 0); ctx.fillStyle = '#2b2a2f'; rr(ctx, -9, -7, 18, 14, 5); ctx.fill(); ctx.fillStyle = LOOT_TYPES[b.type]?.color || '#6fdc8c'; ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('$', 0, 1); ctx.restore(); }
  // personajes
  const show = n => W.demo || n.vis;
  const order = W.npcs.filter(n => !n.gone && !n.carried && !n.hidden && inView(n.x, n.y)).sort((a, b) => (b.down || b.tied ? 1 : 0) - (a.down || a.tied ? 1 : 0));
  for (const n of order) if (show(n)) drawNPC(ctx, n);
  if (!W.demo) drawHuman(ctx, p.x, p.y, p.ang, { pal: PAL.player, walk: p.walk, stride: p.moving ? (p.sprint ? 7 : 5) : 0, weapon: p.masked && !p.carry ? p.wid : null, silenced: p.silenced, mask: p.masked ? p.mask : null, bag: p.bag, body: p.carry, pose: p.carry ? 'carry' : null, flash: p.flashT > 0, scale: p.crouch ? 0.88 : 1, alpha: p.downed ? 0.6 : 1 });
  // trazadoras
  ctx.globalCompositeOperation = 'lighter';
  for (const tr of W.tracers) { ctx.strokeStyle = `rgba(${tr.col},${tr.t / 0.07})`; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(tr.x0, tr.y0); ctx.lineTo(tr.x1, tr.y1); ctx.stroke(); }
  if (p.flashT > 0 && !p.silenced) { const mx = p.x + Math.cos(p.ang) * 30, my = p.y + Math.sin(p.ang) * 30; const g = ctx.createRadialGradient(mx, my, 0, mx, my, 22); g.addColorStop(0, 'rgba(255,230,150,0.9)'); g.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = g; ctx.fillRect(mx - 22, my - 22, 44, 44); }
  for (const n of order) if (n.flashT > 0 && show(n)) { const mx = n.x + Math.cos(n.ang) * 26, my = n.y + Math.sin(n.ang) * 26; const g = ctx.createRadialGradient(mx, my, 0, mx, my, 18); g.addColorStop(0, 'rgba(255,230,150,0.9)'); g.addColorStop(1, 'rgba(255,150,50,0)'); ctx.fillStyle = g; ctx.fillRect(mx - 18, my - 18, 36, 36); }
  ctx.globalCompositeOperation = 'source-over';
  drawParticles(ctx, false);
  // paredes
  const wy0 = Math.max(0, y0), wy1 = Math.min(L.H * T + WH, y1 + WH);
  if (x1 > x0) ctx.drawImage(W.st.walls, x0, wy0, x1 - x0, wy1 - wy0, x0, wy0 - WH, x1 - x0, wy1 - wy0);
  for (const d of L.doors) if (inView(d.x, d.y)) drawDoor(ctx, d, L, p.keycard);
  for (const pr of W.st.canopy) if (inView(pr.cx, pr.cy, 80)) drawTreeCanopy(ctx, pr, dist(pr.cx, pr.cy, p.x, p.y) < 50 ? 0.45 : 0.95);
  drawParticles(ctx, true);
  // iluminación
  drawLighting(cx, cy, z);
  // niebla de guerra
  wt();
  if (!W.demo && W.visPoly.length) {
    ctx.beginPath(); ctx.rect(cx - 100, cy - 100, vw + 200, vh + 200);
    const vp = W.visPoly; ctx.moveTo(vp[0], vp[1]); for (let i = 2; i < vp.length; i += 2) ctx.lineTo(vp[i], vp[i + 1]); ctx.closePath();
    ctx.fillStyle = 'rgba(3,5,10,0.5)'; ctx.fill('evenodd');
  }
  // brillos
  ctx.globalCompositeOperation = 'lighter';
  for (const l of W.lasers) {
    if (!inView((l.x0 + l.x1) / 2, l.y, 400)) continue;
    if (!l.active) { ctx.strokeStyle = 'rgba(255,60,80,0.08)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(l.x0, l.y); ctx.lineTo(l.x1, l.y); ctx.stroke(); continue; }
    const fl = 0.75 + 0.25 * Math.sin(t * 40 + l.x0);
    ctx.strokeStyle = `rgba(255,30,60,${0.25 * fl})`; ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(l.x0, l.y); ctx.lineTo(l.x1, l.y); ctx.stroke();
    ctx.strokeStyle = `rgba(255,120,140,${0.9 * fl})`; ctx.lineWidth = 1.6; ctx.stroke();
    ctx.fillStyle = 'rgba(255,60,80,0.8)'; ctx.beginPath(); ctx.arc(l.x0, l.y, 3, 0, TAU); ctx.arc(l.x1, l.y, 3, 0, TAU); ctx.fill();
  }
  if (W.police.phase !== 'none' && W.police.phase !== 'waiting') for (const s of L.policeSpawns.slice(0, 2)) { const px = s.x + (s.x < L.W * T / 2 ? 30 : -30), py = s.y - 20; const on = Math.sin(t * 12) > 0; const g = ctx.createRadialGradient(px, py, 0, px, py, 160); g.addColorStop(0, on ? 'rgba(255,40,60,0.35)' : 'rgba(40,90,255,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(px - 160, py - 160, 320, 320); }
  if (W.alarm) { ctx.fillStyle = `rgba(255,30,40,${0.04 + 0.04 * Math.sin(t * 6)})`; ctx.fillRect(L.bx * T, L.by * T, L.bw * T, L.bh * T); }
  for (const pr of L.props) if ((pr.kind === 'server' || pr.kind === 'monitors' || pr.kind === 'slot' || pr.kind === 'vending') && inView(pr.cx, pr.cy)) drawPropGlow(ctx, pr, t);
  ctx.globalCompositeOperation = 'source-over';
  // conos de visión
  if (!W.demo) {
    for (const n of order) { if (n.type === 'civ' || n.down || n.dead || n.tied || !(n.vis || n.markT > 0)) continue; drawCone(ctx, n.x, n.y, n.ang, n.state === 'combat' ? 0 : 2.0, npcRange(n) * (W.L.night ? 0.75 : 1), n.state === 'alert' || n.state === 'combat' ? '255,59,78' : n.susp > 0.05 ? '255,170,60' : '242,220,120', n.state === 'combat' ? 0 : 0.16); }
    const off = camsDisabled();
    for (const c of W.cams) { if (!c.seen || !inView(c.x, c.y, 300)) continue; drawCamera(ctx, c, off, t); }
  }
  // marcados a través de paredes
  for (const n of W.npcs) if (n.markT > 0 && !n.down && !n.dead && !n.gone && !n.vis) { ctx.globalAlpha = 0.55; drawNPC(ctx, n); ctx.globalAlpha = 1; }
  for (const n of W.npcs) if (n.markT > 0 && !n.down && !n.dead && !n.gone) { ctx.strokeStyle = `rgba(255,170,60,${0.6 + 0.3 * Math.sin(t * 8)})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(n.x, n.y, n.r + 6, 0, TAU); ctx.stroke(); ctx.fillStyle = '#ffaa3c'; ctx.beginPath(); ctx.moveTo(n.x, n.y - 24); ctx.lineTo(n.x - 5, n.y - 32); ctx.lineTo(n.x + 5, n.y - 32); ctx.fill(); }
  if (!W.demo) drawWorldUI();
  // pantalla
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (L.rain) drawRain();
  if (!W.demo) drawHUD();
}
function drawPoliceCar(c, x, y, t) {
  c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,0.4)'; rr(c, -30, -14, 64, 32, 8); c.fill();
  c.fillStyle = '#f2f2f2'; rr(c, -32, -16, 64, 32, 8); c.fill();
  c.fillStyle = '#1d3d8f'; c.fillRect(-14, -16, 28, 32);
  c.fillStyle = '#1b2430'; rr(c, -20, -12, 10, 24, 3); c.fill(); rr(c, 10, -12, 10, 24, 3); c.fill();
  const on = Math.sin(t * 12) > 0; c.fillStyle = on ? '#ff3b4e' : '#3b6bff'; c.fillRect(-4, -12, 8, 10); c.fillStyle = on ? '#3b6bff' : '#ff3b4e'; c.fillRect(-4, 2, 8, 10);
  c.restore();
}
function drawDrill(c, d, t) {
  c.save(); c.translate(d.x, d.y); c.rotate(d.ang);
  if (d.kind === 'drill') {
    c.fillStyle = 'rgba(0,0,0,0.4)'; rr(c, -12, -9, 26, 20, 4); c.fill();
    c.fillStyle = d.jam ? '#a33' : '#d9a21b'; rr(c, -14, -10, 24, 20, 4); c.fill();
    c.fillStyle = '#333'; c.fillRect(10, -3, 8, 6); c.fillStyle = '#aaa'; c.fillRect(17, -1.5, 6, 3);
    c.rotate(-d.ang); c.fillStyle = '#111'; rr(c, -18, -26, 36, 8, 3); c.fill(); c.fillStyle = d.jam ? '#ff3b4e' : '#6fdc8c'; rr(c, -17, -25, 34 * d.prog, 6, 2); c.fill();
    if (d.jam) { c.fillStyle = '#ff3b4e'; c.font = 'bold 14px sans-serif'; c.textAlign = 'center'; c.fillText('!', 0, -32 + Math.sin(t * 10) * 2); }
  } else {
    c.fillStyle = '#5b4a3a'; c.beginPath(); c.arc(0, 0, 10, 0, TAU); c.fill(); c.fillStyle = '#ffb347'; c.beginPath(); c.arc(0, 0, 5 + Math.sin(t * 30) * 2, 0, TAU); c.fill();
  }
  c.restore();
}
function drawPropGlow(c, p, t) {
  if (p.kind === 'server') { for (let k = 0; k < 6; k++) { const on = Math.sin(t * (3 + k) + p.tx * 7 + k) > 0.2; if (!on) continue; c.fillStyle = k % 3 === 0 ? 'rgba(80,255,140,0.8)' : 'rgba(80,180,255,0.8)'; c.fillRect(p.x0 + 7 + (k % 2) * 10, p.y0 + 8 + Math.floor(k / 2) * ((p.y1 - p.y0 - 14) / 3), 2, 2); } }
  else if (p.kind === 'monitors') { if (!W.power) return; for (let k = 0; k < 4; k++) { const w = (p.x1 - p.x0 - 10) / 4; c.fillStyle = `rgba(80,${180 + 40 * Math.sin(t * 2 + k)},255,0.35)`; c.fillRect(p.x0 + 5 + k * w, p.y0 + 4, w - 2, 10); } }
  else if (p.kind === 'slot') { if (!W.power) return; c.fillStyle = `rgba(255,${120 + 100 * Math.sin(t * 4 + p.tx)},180,0.25)`; c.fillRect(p.x0 + 6, p.y0 + 6, p.x1 - p.x0 - 12, p.y1 - p.y0 - 12); }
  else if (p.kind === 'vending') { if (!W.power) return; c.fillStyle = 'rgba(160,220,255,0.2)'; c.fillRect(p.x0 + 6, p.y0 + 6, p.x1 - p.x0 - 16, p.y1 - p.y0 - 12); }
}
function coneRays(x, y, ang, fov, range, n) {
  const pts = [x, y];
  for (let k = 0; k <= n; k++) { const a = ang - fov / 2 + fov * k / n; const dx = Math.cos(a), dy = Math.sin(a); const d = castRay(x, y, dx, dy, range, opaqueAt); pts.push(x + dx * d, y + dy * d); }
  return pts;
}
function polyPath(c, pts) { c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.closePath(); }
function drawCone(c, x, y, ang, fov, range, col, alpha) {
  if (fov <= 0) return;
  const pts = coneRays(x, y, ang, fov, range, 22);
  const g = c.createRadialGradient(x, y, 0, x, y, range); g.addColorStop(0, `rgba(${col},${alpha})`); g.addColorStop(1, `rgba(${col},0)`);
  c.fillStyle = g; polyPath(c, pts); c.fill();
}
function drawCamera(c, cam, off, t) {
  if (!cam.dead && !off && !W.alarm) drawCone(c, cam.x, cam.y, cam.ang, 1.0, (cam.range || 300) * (W.L.night ? 0.8 : 1), cam.susp > 0.05 ? '255,80,80' : '120,200,255', 0.14 + cam.susp * 0.2);
  c.save(); c.translate(cam.x, cam.y); c.rotate(cam.ang);
  c.fillStyle = 'rgba(0,0,0,0.5)'; c.fillRect(-6, -5, 16, 10);
  c.fillStyle = cam.dead ? '#3a3a3a' : '#d8dde6'; rr(c, -6, -5, 15, 10, 2); c.fill();
  c.fillStyle = '#222'; c.fillRect(7, -3, 4, 6);
  if (!cam.dead) { c.fillStyle = off ? '#3be1ff' : (Math.sin(t * 5) > 0 ? '#ff3b4e' : '#661018'); c.beginPath(); c.arc(-2, 0, 2, 0, TAU); c.fill(); }
  c.restore();
  if (cam.susp > 0.02 && !W.alarm) { c.strokeStyle = '#ff3b4e'; c.lineWidth = 3; c.beginPath(); c.arc(cam.x, cam.y - 16, 7, -Math.PI / 2, -Math.PI / 2 + TAU * cam.susp); c.stroke(); }
}
function drawNPC(c, n) {
  let pose = null, weapon = null;
  if (n.dead || n.down) pose = 'down'; else if (n.tied) pose = 'tied'; else if (n.state === 'cower') pose = 'cower';
  else if (n.type === 'civ') { if (n.state === 'panic') pose = 'hands'; else if (n.state === 'flee' && !W.alarm && n.callT > 0) pose = 'phone'; }
  else if (n.state === 'alert' || n.state === 'combat' || n.type !== 'guard') weapon = n.type === 'swat' ? 'fusil' : n.type === 'heavy' ? 'escopeta' : 'pistola';
  drawHuman(c, n.x, n.y, n.ang, { pal: n.pal, walk: n.walk, stride: n.moving ? 5 : 0, pose, weapon, flash: n.flashT > 0, pager: n.pager && n.pager.active, alpha: n.dead ? 0.85 : undefined });
  if (n.hitT > 0) { c.fillStyle = 'rgba(255,255,255,0.5)'; c.beginPath(); c.arc(n.x, n.y, n.r, 0, TAU); c.fill(); }
}
function drawParticles(c, top) {
  for (const q of W.particles) {
    const isTop = q.type === 'smoke' || q.type === 'spark' || q.type === 'bill';
    if (isTop !== top) continue;
    const a = clamp(q.life / q.max, 0, 1);
    if (q.type === 'spark') { c.globalCompositeOperation = 'lighter'; c.strokeStyle = q.col; c.globalAlpha = a; c.lineWidth = q.size; c.beginPath(); c.moveTo(q.x, q.y); c.lineTo(q.x - q.vx * 0.02, q.y - q.vy * 0.02); c.stroke(); c.globalCompositeOperation = 'source-over'; }
    else if (q.type === 'smoke') { c.globalAlpha = a; c.fillStyle = q.col; c.beginPath(); c.arc(q.x, q.y, q.size * (1.5 - a * 0.5), 0, TAU); c.fill(); }
    else if (q.type === 'bill') { c.globalAlpha = a; c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.fillStyle = '#6fdc8c'; c.fillRect(-4, -2, 8, 4); c.restore(); }
    else { c.globalAlpha = a; c.fillStyle = q.col; c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.fillRect(-q.size / 2, -q.size / 2, q.size, q.size * (q.type === 'shell' ? 0.5 : 1)); c.restore(); }
  }
  c.globalAlpha = 1;
}
function drawLighting(cx, cy, z) {
  const L = W.L, p = W.player, lc = W.power ? W.lightOn : (W.lightOff || W.lightOn);
  oc.setTransform(1, 0, 0, 1, 0, 0); oc.globalCompositeOperation = 'source-over'; oc.clearRect(0, 0, ov.width, ov.height);
  oc.setTransform(z * DPR, 0, 0, z * DPR, -cx * z * DPR, -cy * z * DPR);
  oc.drawImage(lc.dark, 0, 0, L.W * T, L.H * T);
  oc.globalCompositeOperation = 'destination-out';
  const halo = (x, y, r, a) => { const g = oc.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(1, 'rgba(0,0,0,0)'); oc.fillStyle = g; oc.fillRect(x - r, y - r, r * 2, r * 2); };
  if (!W.demo) halo(p.x, p.y, 140, L.night || !W.power ? 0.55 : 0.2);
  for (const f of W.flashes) halo(f.x, f.y, f.r, 0.9 * (f.t / f.max));
  for (const s of L.lights) if (s.lamp && s.on) halo(s.x, s.y, 26, 0.7);
  if (L.night || !W.power) {
    for (const n of W.npcs) {
      if (!hasFlashlight(n) || n.gone || n.carried) continue;
      if (dist(n.x, n.y, cx + VW / z / 2, cy + VH / z / 2) > Math.max(VW, VH) / z) continue;
      const pts = coneRays(n.x, n.y, n.ang, 0.85, 300, 14);
      const g = oc.createRadialGradient(n.x, n.y, 0, n.x, n.y, 300); g.addColorStop(0, 'rgba(0,0,0,0.85)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      oc.fillStyle = g; polyPath(oc, pts); oc.fill(); halo(n.x, n.y, 34, 0.4);
    }
  }
  if (W.police.phase === 'assault' || W.police.phase === 'break') for (const s of L.policeSpawns.slice(0, 2)) halo(s.x, s.y, 140, 0.5);
  oc.globalCompositeOperation = 'source-over';
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(ov, 0, 0);
  ctx.setTransform(z * DPR, 0, 0, z * DPR, -cx * z * DPR, -cy * z * DPR);
  ctx.globalCompositeOperation = 'lighter'; ctx.drawImage(lc.tint, 0, 0, L.W * T, L.H * T);
  // linternas visibles (haz de color)
  if (L.night || !W.power) for (const n of W.npcs) { if (!hasFlashlight(n) || !n.vis) continue; const pts = coneRays(n.x, n.y, n.ang, 0.85, 300, 12); const g = ctx.createRadialGradient(n.x, n.y, 0, n.x, n.y, 300); g.addColorStop(0, 'rgba(255,240,200,0.12)'); g.addColorStop(1, 'rgba(255,240,200,0)'); ctx.fillStyle = g; polyPath(ctx, pts); ctx.fill(); }
  ctx.globalCompositeOperation = 'source-over';
}
function drawWorldUI() {
  const p = W.player, t = W.t;
  // indicadores sobre cabezas
  for (const n of W.npcs) {
    if (n.gone || n.carried || n.hidden || !(n.vis || n.markT > 0)) continue;
    const hx = n.x, hy = n.y - 26;
    if (n.down && n.pager && n.pager.active && !W.alarm) {
      const f = clamp(n.pager.t / 12, 0, 1); ctx.fillStyle = 'rgba(10,12,18,0.8)'; ctx.beginPath(); ctx.arc(hx, hy, 11, 0, TAU); ctx.fill();
      ctx.strokeStyle = f < 0.35 ? '#ff3b4e' : '#f2c14e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 11, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke();
      ctx.font = '12px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('📟', hx, hy + 1);
      continue;
    }
    if (n.down || n.dead || n.tied) continue;
    if (n.state === 'alert') {
      const f = clamp(n.radioT / W.diff.radio, 0, 1);
      ctx.fillStyle = 'rgba(10,12,18,0.85)'; ctx.beginPath(); ctx.arc(hx, hy, 11, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ff3b4e'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 11, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - f)); ctx.stroke();
      ctx.fillStyle = '#ff3b4e'; ctx.font = 'bold 15px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('!', hx, hy + 1);
    } else if (n.type === 'civ' && n.state === 'flee' && !W.alarm && n.callT > 0) {
      const f = clamp(n.callT / 4.5, 0, 1); ctx.fillStyle = 'rgba(10,12,18,0.85)'; ctx.beginPath(); ctx.arc(hx, hy, 11, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#ff8c5a'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(hx, hy, 11, -Math.PI / 2, -Math.PI / 2 + TAU * f); ctx.stroke(); ctx.font = '11px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('📞', hx, hy + 1);
    } else if (n.state === 'cower' && !W.alarm && n.cowerT < 8) {
      ctx.fillStyle = '#f2c14e'; ctx.font = 'bold 11px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(Math.ceil(n.cowerT) + 's', hx, hy);
    } else if (n.susp > 0.03 && !W.alarm && n.state !== 'combat') {
      ctx.fillStyle = 'rgba(10,12,18,0.8)'; ctx.beginPath(); ctx.arc(hx, hy, 10, 0, TAU); ctx.fill();
      ctx.save(); ctx.beginPath(); ctx.arc(hx, hy, 10, 0, TAU); ctx.clip(); ctx.fillStyle = n.state === 'escort' ? '#ffd23b' : '#ff9a2e'; ctx.fillRect(hx - 10, hy + 10 - 20 * n.susp, 20, 20 * n.susp); ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', hx, hy + 1);
    }
    if (n.speechT > 0 && n.speech && n.vis) speechBubble(n.x, n.y - 44, n.speech);
  }
  if (W.playerSpeech) speechBubble(p.x, p.y - 34, W.playerSpeech.text, '#ff8c5a');
  // arcos de detección alrededor del jugador
  if (!W.alarm) {
    const arcs = [];
    for (const n of W.npcs) if (!n.down && !n.dead && !n.tied && !n.gone && n.susp > 0.02) arcs.push({ x: n.x, y: n.y, s: n.state === 'alert' ? 1 : n.susp });
    for (const c of W.cams) if (c.susp > 0.02) arcs.push({ x: c.x, y: c.y, s: c.susp, cam: true });
    for (const a of arcs) {
      const an = Math.atan2(a.y - p.y, a.x - p.x);
      ctx.strokeStyle = `rgba(255,${Math.round(200 - 170 * a.s)},${a.cam ? 120 : 60},${0.35 + 0.6 * a.s})`; ctx.lineWidth = 3 + 4 * a.s;
      ctx.beginPath(); ctx.arc(p.x, p.y, 30, an - 0.35, an + 0.35); ctx.stroke();
    }
  }
  // objetivo de interacción
  if (W.acts && W.acts.length && !W.minigame) { const a = W.acts[0]; if (a.x != null) { ctx.strokeStyle = `rgba(242,193,78,${0.5 + 0.3 * Math.sin(t * 6)})`; ctx.lineWidth = 2; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.arc(a.x, a.y, 18, 0, TAU); ctx.stroke(); ctx.setLineDash([]); } }
  // cronómetro sobre el taladro
  for (const d of W.drills) if (!d.done && d.kind === 'drill') { ctx.fillStyle = '#fff'; ctx.font = 'bold 10px monospace'; ctx.textAlign = 'center'; ctx.fillText(d.jam ? 'ATASCADO' : fmtTime((1 - d.prog) * d.dur), d.x, d.y + 28); }
  for (const tx of W.texts) { ctx.globalAlpha = clamp(tx.t / tx.max * 1.5, 0, 1); ctx.font = 'bold 13px "Segoe UI", sans-serif'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(tx.text, tx.x + 1, tx.y + 1); ctx.fillStyle = tx.col; ctx.fillText(tx.text, tx.x, tx.y); }
  ctx.globalAlpha = 1;
  // retícula del francotirador
  if (W.sniperMode) { const m = toWorld(Input.mx, Input.my); ctx.strokeStyle = 'rgba(255,60,80,0.9)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(m.x, m.y, 22, 0, TAU); ctx.moveTo(m.x - 34, m.y); ctx.lineTo(m.x + 34, m.y); ctx.moveTo(m.x, m.y - 34); ctx.lineTo(m.x, m.y + 34); ctx.stroke(); }
}
function speechBubble(x, y, text, col = '#fff') {
  ctx.font = '11px "Segoe UI", sans-serif'; const w = ctx.measureText(text).width + 12;
  ctx.fillStyle = 'rgba(12,14,20,0.85)'; rr(ctx, x - w / 2, y - 9, w, 18, 6); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 4, y + 9); ctx.lineTo(x, y + 14); ctx.lineTo(x + 4, y + 9); ctx.fill();
  ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, x, y);
}
const rainDrops = Array.from({ length: 160 }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 0.8 }));
function drawRain() {
  ctx.strokeStyle = 'rgba(170,200,255,0.25)'; ctx.lineWidth = 1; ctx.beginPath();
  for (const d of rainDrops) { d.y += 0.02 * d.s; d.x += 0.004 * d.s; if (d.y > 1) { d.y = 0; d.x = Math.random(); } const x = (d.x % 1) * VW, y = d.y * VH; ctx.moveTo(x, y); ctx.lineTo(x - 4, y - 14 * d.s); }
  ctx.stroke();
}

// ---------- HUD ----------
const FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
function hudPanel(x, y, w, h, a = 0.72) { ctx.fillStyle = `rgba(10,13,19,${a})`; rr(ctx, x, y, w, h, 10); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.07)'; ctx.lineWidth = 1; ctx.stroke(); }
function txt(s, x, y, o = {}) { ctx.font = `${o.w || 600} ${o.s || 13}px ${o.f || FONT}`; ctx.textAlign = o.a || 'left'; ctx.textBaseline = o.b || 'middle'; if (o.sh) { ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillText(s, x + 1, y + 1); } ctx.fillStyle = o.c || '#e8eef7'; ctx.fillText(s, x, y); }
function drawHUD() {
  // escala del HUD: en pantallas pequeñas (móvil apaisado) se reduce para no tapar el juego
  const hs = Input.touchMode ? clamp(Math.min(VH / 600, VW / 1000), 0.62, 1) : clamp(Math.min(VW / 1150, VH / 700), 0.72, 1);
  const rw = VW, rh = VH;
  ctx.save(); ctx.scale(hs, hs); VW = rw / hs; VH = rh / hs;
  try { drawHUDInner(); } finally { VW = rw; VH = rh; ctx.restore(); }
  // retícula
  const p = W.player;
  if (!Input.touchMode && !W.minigame) {
    const m = { x: Input.mx, y: Input.my };
    const spread = p.masked ? (p.weapon.spread * (p.moving ? 1.6 : 1) * (p.crouch ? 0.6 : 1)) * dist(0, 0, (Input.mx - VW / 2), (Input.my - VH / 2)) + 6 : 4;
    ctx.strokeStyle = p.masked ? 'rgba(255,255,255,0.9)' : 'rgba(159,230,255,0.6)'; ctx.lineWidth = 1.5;
    if (p.masked) { const s = clamp(spread, 6, 40); ctx.beginPath(); ctx.moveTo(m.x - s - 6, m.y); ctx.lineTo(m.x - s, m.y); ctx.moveTo(m.x + s, m.y); ctx.lineTo(m.x + s + 6, m.y); ctx.moveTo(m.x, m.y - s - 6); ctx.lineTo(m.x, m.y - s); ctx.moveTo(m.x, m.y + s); ctx.lineTo(m.x, m.y + s + 6); ctx.stroke(); }
    else { ctx.beginPath(); ctx.arc(m.x, m.y, 5, 0, TAU); ctx.stroke(); }
    if (W.hitmark) { ctx.strokeStyle = W.hitmark.kill ? '#ff3b4e' : '#fff'; ctx.lineWidth = 2; for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { ctx.beginPath(); ctx.moveTo(m.x + a * 6, m.y + b * 6); ctx.lineTo(m.x + a * 12, m.y + b * 12); ctx.stroke(); } }
  }
  if (W.minigame) W.minigame.draw(ctx, VW, VH);
}
function drawHUDInner() {
  const p = W.player, L = W.L, t = W.t, small = VW < 760, TM = Input.touchMode;
  // viñeta de daño
  if (W.hurtFlash > 0 || p.hp < 35) {
    const a = Math.max(W.hurtFlash * 0.5, p.hp < 35 ? 0.25 + 0.15 * Math.sin(t * 6) : 0);
    const g = ctx.createRadialGradient(VW / 2, VH / 2, Math.min(VW, VH) * 0.3, VW / 2, VH / 2, Math.max(VW, VH) * 0.7); g.addColorStop(0, 'rgba(255,0,0,0)'); g.addColorStop(1, `rgba(200,0,20,${a})`); ctx.fillStyle = g; ctx.fillRect(0, 0, VW, VH);
  }
  if (W.hitDirs) for (const h of W.hitDirs) if (h.t > 0) { const a = h.a; ctx.save(); ctx.translate(VW / 2, VH / 2); ctx.rotate(a); ctx.fillStyle = `rgba(255,50,60,${h.t * 0.7})`; ctx.beginPath(); ctx.moveTo(110, -16); ctx.lineTo(130, 0); ctx.lineTo(110, 16); ctx.fill(); ctx.restore(); }
  // objetivos (arriba izquierda)
  const ox = 14, oy = 14, ow = small ? 220 : 290;
  const total = W.secured + W.pocket;
  const objs = [];
  objs.push({ done: total >= L.minTake, text: `Botín: ${fmt$(total)} / ${fmt$(L.minTake)}`, sub: `${fmt$(W.secured)} en la furgoneta · ${fmt$(W.pocket)} en los bolsillos` });
  if (W.tg.special) objs.push({ done: W.specialSecured || W.specialTaken, text: 'Opcional: ' + W.tg.special.name, opt: true });
  objs.push({ done: !W.alarm, text: W.alarm ? 'Sigilo perdido' : 'Bonus: sin alarma (+25 %)', fail: W.alarm, opt: true });
  objs.push({ done: false, text: total >= L.minTake ? 'Escapa en la furgoneta' : 'Lleva el botín a la furgoneta' });
  const oh = 38 + objs.length * 22 + 14;
  hudPanel(ox, oy, ow, oh);
  txt(W.tg.name.toUpperCase(), ox + 12, oy + 16, { s: 12, w: 800, c: W.tg.color });
  if (!small) txt(DIFF[W.contract.diff].name + (W.L.night ? ' · Noche' : ' · Día'), ox + ow - 12, oy + 16, { s: 11, a: 'right', c: '#8b97a8' });
  objs.forEach((o, i) => {
    const y = oy + 40 + i * 22;
    ctx.strokeStyle = o.fail ? '#ff3b4e' : o.done ? '#6fdc8c' : '#8b97a8'; ctx.lineWidth = 1.6; rr(ctx, ox + 12, y - 6, 12, 12, 3); ctx.stroke();
    if (o.done) { ctx.strokeStyle = '#6fdc8c'; ctx.beginPath(); ctx.moveTo(ox + 14.5, y); ctx.lineTo(ox + 17.5, y + 3); ctx.lineTo(ox + 22, y - 3); ctx.stroke(); }
    txt(o.text, ox + 32, y, { s: 12, w: o.opt ? 500 : 650, c: o.fail ? '#ff6b7a' : o.done ? '#9be8b0' : '#e8eef7' });
  });
  // estado (centro arriba)
  let st = 'SIGILO', col = '#6fdc8c', sub = '';
  const alertN = W.npcs.find(n => n.state === 'alert' && !n.down);
  const caller = W.npcs.find(n => n.type === 'civ' && n.state === 'flee' && n.callT > 0 && !W.alarm);
  const susp = Math.max(0, ...W.npcs.filter(n => !n.down).map(n => n.susp), ...W.cams.map(c => c.susp));
  if (W.alarm) {
    const P = W.police; st = 'ALARMA'; col = '#ff3b4e';
    if (P.phase === 'waiting') sub = 'Policía en ' + fmtTime(P.arriveT); else if (P.phase === 'assault') sub = 'Asalto · Oleada ' + P.wave; else if (P.phase === 'break') sub = 'Pausa · ' + fmtTime(P.t);
  } else if (alertN) { st = '¡DETECTADO!'; col = '#ff3b4e'; sub = 'Radio en ' + alertN.radioT.toFixed(1) + ' s'; }
  else if (caller) { st = '¡LLAMADA!'; col = '#ff8c5a'; sub = 'Un civil llama a la policía'; }
  else if (susp > 0.05) { st = 'SOSPECHA'; col = '#ff9a2e'; }
  else if (!p.masked) { st = 'DE INCÓGNITO'; col = '#9fe6ff'; sub = L.open ? 'Explora sin levantar sospechas' : ''; }
  const sw = small ? 180 : 230, sx = VW / 2 - sw / 2;
  hudPanel(sx, 12, sw, sub ? 50 : 34, 0.8);
  const pulse = (W.alarm || alertN) ? 0.6 + 0.4 * Math.sin(t * 10) : 1;
  ctx.globalAlpha = pulse; txt(st, VW / 2, 29, { s: 16, w: 900, a: 'center', c: col }); ctx.globalAlpha = 1;
  if (sub) txt(sub, VW / 2, 49, { s: 11, a: 'center', c: '#c7d0dc' });
  // chips de estado
  const chips = [];
  if (W.camsLoopT > 0) chips.push(['📷 Bucle ' + Math.ceil(W.camsLoopT) + 's', '#3be1ff']);
  if (W.ecmT > 0) chips.push(['📡 ECM ' + Math.ceil(W.ecmT) + 's', '#3be1ff']);
  if (!W.power) chips.push(['⚡ Apagón ' + Math.ceil(W.powerT) + 's', '#f2c14e']);
  if (W.terminalHacked) chips.push(['🛡 Seguridad hackeada', '#3be1ff']);
  if (W.L.security && !operatorOk() && !W.terminalHacked) chips.push(['👁 Sin operador', '#6fdc8c']);
  if (!W.alarm) chips.push(['📟 ' + W.pagersUsed + '/' + W.pagersMax, W.pagersUsed >= W.pagersMax ? '#ff3b4e' : '#c7d0dc']);
  let cxp = VW / 2 - chips.length * 62;
  chips.forEach((c, i) => { const x = VW / 2 - (chips.length * 124) / 2 + i * 124; hudPanel(x, sub ? 68 : 52, 118, 22, 0.7); txt(c[0], x + 59, (sub ? 68 : 52) + 11, { s: 11, a: 'center', c: c[1] }); });
  // minimapa
  let mapBottom = 0;
  if (W.minimap && !small) {
    const mw = 210, mh = Math.round(mw * L.H / L.W), mx = VW - mw - 14, my = 14;
    mapBottom = my + mh + (TM ? 12 : 24);
    hudPanel(mx - 6, my - 6, mw + 12, mh + 12, 0.8);
    ctx.save(); rr(ctx, mx, my, mw, mh, 6); ctx.clip();
    ctx.imageSmoothingEnabled = false; ctx.drawImage(W.minimap, mx, my, mw, mh); ctx.imageSmoothingEnabled = true;
    const sc = mw / (L.W * T);
    const vz = L.vanZone; ctx.fillStyle = '#6fdc8c'; ctx.fillRect(mx + vz.x0 * sc, my + vz.y0 * sc, (vz.x1 - vz.x0) * sc, (vz.y1 - vz.y0) * sc);
    for (const n of W.npcs) if ((n.markT > 0 || (n.vis && n.type !== 'civ')) && !n.down) { ctx.fillStyle = n.type === 'civ' ? '#bbb' : '#ff9a2e'; ctx.fillRect(mx + n.x * sc - 1.5, my + n.y * sc - 1.5, 3, 3); }
    for (const c of W.cams) if (c.seen && !c.dead) { ctx.fillStyle = '#ff3b4e'; ctx.fillRect(mx + c.x * sc - 1, my + c.y * sc - 1, 2, 2); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(mx + p.x * sc, my + p.y * sc, 2.6, 0, TAU); ctx.fill();
    ctx.restore();
    if (!TM) txt('[TAB] mapa', mx + mw, my + mh + 16, { s: 10, a: 'right', c: '#6b778a' });
  }
  // mensajes
  let my0 = TM ? Math.max(VH * 0.42, oy + oh + 122) : VH * 0.42;
  if (TM && small) my0 = Math.max(my0, oy + oh + 330);
  ctx.font = `600 13px ${FONT}`;
  for (const m of W.msgs) {
    const a = clamp(m.t / m.max * 4, 0, 1); ctx.globalAlpha = a;
    // partir en líneas si no cabe
    const words = m.text.split(' '), maxW = VW - 40; let line = '';
    for (const w of words) { const tt = line ? line + ' ' + w : w; if (ctx.measureText(tt).width > maxW && line) { txt(line, 16, my0, { s: 13, c: m.col, sh: true, w: 600 }); my0 += 18; line = w; } else line = tt; }
    txt(line, 16, my0, { s: 13, c: m.col, sh: true, w: 600 }); my0 += 22;
  }
  ctx.globalAlpha = 1;
  // banner
  if (W.banner) { const b = W.banner; const a = clamp(Math.min(b.t, b.max - b.t) * 3, 0, 1); ctx.globalAlpha = a; txt(b.text, VW / 2, VH * 0.24, { s: small ? 26 : 38, w: 900, a: 'center', c: b.col, sh: true }); if (b.sub) txt(b.sub, VW / 2, VH * 0.24 + (small ? 26 : 34), { s: 15, a: 'center', c: '#e8eef7', sh: true }); ctx.globalAlpha = 1; }
  // vida y blindaje
  const bx = 16, by = TM ? oy + oh + 22 : VH - 92;
  hudPanel(bx - 6, by - 10, 250, 84, 0.72);
  txt('BLINDAJE', bx + 4, by + 2, { s: 10, w: 800, c: '#8fb7ff' }); bar(bx + 70, by - 3, 160, 9, p.armor / p.maxArmor, '#5f9cff');
  txt('SALUD', bx + 4, by + 20, { s: 10, w: 800, c: '#ff8c8c' }); bar(bx + 70, by + 15, 160, 9, p.hp / p.maxHp, p.hp < 35 ? '#ff3b4e' : '#6fdc8c');
  txt('AGUANTE', bx + 4, by + 38, { s: 10, w: 800, c: '#c7d0dc' }); bar(bx + 70, by + 34, 160, 6, p.stamina, '#e8eef7');
  const status = [p.masked ? '🎭 Máscara' : (p.maskT > 0 ? '🎭 ' + Math.round(p.maskT / 0.8 * 100) + ' %' : '🙂 Sin máscara [M]'), p.crouch ? '· Agachado' : '', p.keycard ? '· 💳' : '', p.code ? '· 🔢' : ''].filter(Boolean).join(' ');
  txt(status, bx + 4, by + 58, { s: 11, c: p.masked ? '#ff8c5a' : '#9fe6ff' });
  if (!p.masked && p.maskT > 0) bar(bx + 4, by + 66, 120, 3, p.maskT / 0.8, '#ff8c5a');
  // bolsa
  if (p.bag || p.carry) {
    const tx = TM ? bx : bx + 258, ty = TM ? by + 100 : VH - 58;
    hudPanel(tx - 6, ty - 18, 196, 42, 0.72);
    if (p.bag) { const lt = LOOT_TYPES[p.bag.type]; txt('🎒 ' + (p.bag.name || lt.name) + (p.bag.type === 'joyas' ? ` (${p.bag.cases}/4)` : ''), tx + 4, ty - 4, { s: 12, c: lt.color, w: 700 }); txt(fmt$(p.bag.value) + ' · peso ' + p.bag.weight.toFixed(1) + ' · [G] lanzar', tx + 4, ty + 12, { s: 10, c: '#aab4c3' }); }
    else { txt('🧍 Cargando un cuerpo', tx + 4, ty - 4, { s: 12, c: '#ff8c5a', w: 700 }); txt('[E] esconder · [G] soltar', tx + 4, ty + 12, { s: 10, c: '#aab4c3' }); }
  }
  // arma y equipo
  const rx = TM && small ? 16 + 262 : VW - 16, wy = TM ? (small ? by + 84 + 130 : Math.max(mapBottom, 14) + 92) : VH;
  hudPanel(rx - 262, wy - 92, 268, 84, 0.72);
  txt(p.weapon.name + (p.silenced ? ' · silenciada' : ''), rx - 250, wy - 76, { s: 11, c: '#aab4c3' });
  txt(p.reloadT > 0 ? 'RECARGANDO' : String(p.ammo), rx - 250, wy - 52, { s: p.reloadT > 0 ? 16 : 28, w: 900, c: p.ammo === 0 ? '#ff3b4e' : '#fff' });
  if (p.reloadT <= 0) txt('/ ' + p.reserve, rx - 250 + ctx.measureText(String(p.ammo)).width + 30, wy - 48, { s: 13, c: '#8b97a8' });
  const gear = [['➰', p.ties, 'bridas'], ['🪙', p.coins, 'X'], ['☁', p.smoke, '4'], ['📡', p.ecm, '3'], ['✚', p.medkits, '5'], ['🔥', p.thermite, 'H'], ['💻', p.hackerUses, '1'], ['🎯', p.sniperUses, '2']].filter(g => g[1] > 0 || g[0] === '➰' || g[0] === '🪙');
  gear.forEach((g, i) => { const x = rx - 250 + i * 31, y = wy - 24; txt(g[0], x, y, { s: 14 }); txt(String(g[1]), x + 17, y + 2, { s: 10, w: 800, c: '#f2c14e' }); });
  // interacción
  if (W.acts && W.acts.length && !W.minigame) {
    const shown = [W.acts.find(a => a.key === 'KeyE'), W.acts.find(a => a.key === 'KeyH')].filter(Boolean);
    shown.forEach((a, i) => {
      const y = TM ? VH * 0.36 - i * 40 : VH - 150 - i * 40;
      const key = a.key === 'KeyH' ? 'H' : 'E';
      const lab = a.blocked ? a.label : (a.needMask && !p.masked ? a.label + ' — ponte la máscara' : a.label);
      ctx.font = `600 14px ${FONT}`; const w = ctx.measureText(lab).width + (a.time > 0 && !a.blocked ? 120 : 70);
      hudPanel(VW / 2 - w / 2, y - 17, w, 34, 0.82);
      const kx = VW / 2 - w / 2 + 22;
      ctx.fillStyle = a.blocked ? '#4a4f5a' : '#f2c14e'; rr(ctx, kx - 12, y - 11, 24, 22, 5); ctx.fill();
      txt(Input.touchMode ? '✋' : key, kx, y + 1, { s: 13, w: 900, a: 'center', c: '#111' });
      if (W.inter && W.inter.id === a.id) { ctx.strokeStyle = '#6fdc8c'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(kx, y, 16, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(W.interProg / a.time, 0, 1)); ctx.stroke(); }
      txt(lab, kx + 22, y + 1, { s: 14, c: a.blocked ? '#8b97a8' : (a.needMask && !p.masked ? '#ff8c5a' : '#fff') });
      if (a.time > 0 && !a.blocked && !(W.inter && W.inter.id === a.id)) txt('mantener', VW / 2 + w / 2 - 8, y + 1, { s: 9, a: 'right', c: '#6b778a' });
    });
  }
  // mapa grande
  if (W.showMap && W.minimap) {
    ctx.fillStyle = 'rgba(4,6,10,0.85)'; ctx.fillRect(0, 0, VW, VH);
    const s = Math.min((VW - 80) / (L.W * T), (VH - 120) / (L.H * T)), mw = L.W * T * s, mh = L.H * T * s, mx = (VW - mw) / 2, my = (VH - mh) / 2 + 20;
    ctx.imageSmoothingEnabled = false; ctx.drawImage(W.minimap, mx, my, mw, mh); ctx.imageSmoothingEnabled = true;
    txt('PLANO · ' + W.tg.name, VW / 2, my - 24, { s: 18, w: 800, a: 'center', c: W.tg.color });
    ctx.font = `600 ${Math.max(9, 11 * s * 3)}px ${FONT}`;
    for (const r of L.rooms) if (W.seen[L.idx(Math.floor(r.cx / T), Math.floor(r.cy / T))] || W.revealed) txt(r.name, mx + r.cx * s, my + r.cy * s, { s: 10, a: 'center', c: r.role === 'boveda' ? '#9fe6ff' : '#8b97a8' });
    const vz = L.vanZone; ctx.fillStyle = '#6fdc8c'; ctx.fillRect(mx + vz.x0 * s, my + vz.y0 * s, (vz.x1 - vz.x0) * s, (vz.y1 - vz.y0) * s); txt('FURGONETA', mx + (vz.x0 + vz.x1) / 2 * s, my + vz.y1 * s + 10, { s: 10, a: 'center', c: '#6fdc8c' });
    if (L.fuse && (W.seen[L.idx(...tileOf(L.fuse.x, L.fuse.y))] || W.revealed)) txt('⚡', mx + L.fuse.x * s, my + L.fuse.y * s, { s: 12, a: 'center' });
    for (const n of W.npcs) if ((n.markT > 0 || n.vis) && !n.down && !n.gone) { ctx.fillStyle = n.type === 'civ' ? '#ccc' : '#ff9a2e'; ctx.beginPath(); ctx.arc(mx + n.x * s, my + n.y * s, 3, 0, TAU); ctx.fill(); }
    for (const c of W.cams) if (c.seen && !c.dead) { ctx.fillStyle = '#ff3b4e'; ctx.beginPath(); ctx.arc(mx + c.x * s, my + c.y * s, 2.5, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(mx + p.x * s, my + p.y * s, 4, 0, TAU); ctx.fill();
    txt((TM ? '🗺 cerrar' : '[TAB] cerrar') + ' · ⚡ cuadro eléctrico · ● guardias marcados · ● cámaras', VW / 2, my + mh + 26, { s: 12, a: 'center', c: '#8b97a8' });
  }
}
function bar(x, y, w, h, f, col) { ctx.fillStyle = 'rgba(255,255,255,0.08)'; rr(ctx, x, y, w, h, h / 2); ctx.fill(); if (f > 0) { ctx.fillStyle = col; rr(ctx, x, y, Math.max(h, w * clamp(f, 0, 1)), h, h / 2); ctx.fill(); } }

// ---------- bucle ----------
function update(dt) {
  W.real += dt;
  if (W.ended) { W.endT += dt; dt *= 0.35; }
  W.t += dt;
  if (!W.demo) updatePlayer(dt);
  collectEvidenceIfStale();
  updateNPCs(dt);
  updateCams(dt); updateLasers(dt); updateDrills(dt); updatePagers(dt); updatePolice(dt); updateBags(dt); updateMisc(dt);
  if (!W.demo) {
    computeVisibility();
    Sound.listener(W.player.x, W.player.y);
    if (!W.alarm && !W.ended) Sound.music.set(W.npcs.some(n => n.state === 'alert' || (n.type === 'civ' && n.state === 'flee')) || W.cams.some(c => c.susp > 0.3) || W.npcs.some(n => n.susp > 0.35) ? 1 : 0);
    if (W.alarm && !W.ended) { const ws = W.police.phase; W.loops.alarm.set(ws === 'waiting' ? 0.05 : 0.02); W.loops.siren.set(ws === 'assault' ? 0.05 : ws === 'break' ? 0.02 : 0); }
    W.loops.rain.set(W.L.rain ? 0.05 : 0);
  }
  updateCamera(dt);
}
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  try {
    if (W && (Game.state === 'play' || Game.state === 'demo')) { if (!Game.paused) update(dt); render(); }
  } catch (e) { console.error(e); }
  Input.endFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function startWorld(contract, loadout, profile, demo) {
  if (W && W.loops) for (const k in W.loops) W.loops[k].stop();
  createWorld(contract, loadout, profile, demo);
  W.loops = { alarm: Sound.loop('alarm'), siren: Sound.loop('siren'), drill: Sound.loop('drill'), thermite: Sound.loop('thermite'), rain: Sound.loop('rain') };
  if (demo) { W.loops = { alarm: { set() { }, stop() { } }, siren: { set() { }, stop() { } }, drill: { set() { }, stop() { } }, thermite: { set() { }, stop() { } }, rain: { set() { }, stop() { } } }; }
  const L = W.L; W.cam.x = W.player.x - VW / ZOOM / 2; W.cam.y = W.player.y - VH / ZOOM / 2;
  if (!demo) {
    computeVisibility();
    banner(W.tg.name.toUpperCase(), (L.night ? 'De noche' : 'De día') + ' · Botín mínimo ' + fmt$(L.minTake), W.tg.color, 3.5);
    if (!W.player.masked) { msg('Estás de incógnito: recorre las zonas públicas, marca guardias [T] y busca el cuadro eléctrico y las cámaras.', '#9fe6ff', 9); msg('Mantén [M] para ponerte la máscara cuando estés listo.', '#ff8c5a', 9); }
    else msg('Es de noche: todo el edificio es zona restringida. Muévete agachado [C] y evita las linternas.', '#9fe6ff', 8);
    if (W.mods.length) msg('Condiciones: ' + W.mods.map(m => MODS[m].name).join(', '), '#f2c14e', 7);
    Sound.music.start(); Sound.music.set(0);
  }
}
