'use strict';
// ===== Mundo: creación, física, rutas, percepción, IA y sistemas =====
let W = null; // mundo actual

function createWorld(contract, loadout, profile, demo) {
  const L = genLevel(contract);
  const tg = L.tg, diff = DIFF[contract.diff], mods = contract.mods || [];
  const has = m => mods.includes(m);
  L.rain = has('lluvia');
  const w = {
    L, contract, loadout, profile, demo: !!demo, tg, diff, mods, has,
    t: 0, real: 0, npcs: [], cams: [], lasers: [], bags: [], drills: [], smokes: [], particles: [], tracers: [], texts: [], msgs: [], pickups: [], flashes: [], coins: [],
    alarm: false, alarmReason: '', alarmT: 0, police: null, power: true, powerT: 0, fuseUsed: false, camsLoopT: 0, ecmT: 0, terminalHacked: false,
    pagersUsed: 0, pagersMax: has('buscas') ? 2 : diff.pagers, secured: 0, securedBags: 0, pocket: 0, specialSecured: false,
    stats: { kills: 0, kos: 0, tied: 0, civHurt: 0, shots: 0, detections: 0 }, seen: new Uint8Array(L.N), mapDirty: true, mapT: 0,
    shake: 0, hurtFlash: 0, slowmo: 0, banner: null, inter: null, interProg: 0, minigame: null, sniperMode: false,
    ended: false, endT: 0, result: null, nextId: 1, evidence: [], hintsShown: {}, shiftDone: false, shiftT: has('turno') ? rnd.range(110, 170) : -1,
    cam: { x: 0, y: 0 }, visPoly: [], escapeT: 0, impacts: [], grenades: [], winVer: 0, blindT: 0, flashCD: rnd.range(10, 16)
  };
  L.winBroken = new Uint8Array(L.N);
  W = w;
  w.st = buildStatic(L);
  w.lightOn = buildLightCanvas(L, true); w.lightOff = null;
  computeLightGrid(L, L.light, true);
  // jugador
  const P = profile;
  const wdef = WEAPONS[loadout.weapon] || WEAPONS.pistola;
  const ammoMul = 1 + 0.3 * (P.up.bolsillos || 0);
  w.player = {
    x: L.playerStart.x, y: L.playerStart.y, r: 11, ang: L.frontDoor ? Math.atan2(L.frontDoor.y - L.playerStart.y, L.frontDoor.x - L.playerStart.x) : -Math.PI / 2, hp: 100, maxHp: 100, armor: 40 + 40 * (P.up.chaleco || 0), maxArmor: 40 + 40 * (P.up.chaleco || 0), armorT: 0,
    stamina: 1, crouch: false, masked: L.night && !tg.alwaysOpen, maskT: 0, bag: null, carry: null, weapon: wdef, wid: loadout.weapon,
    silenced: wdef.silencable && P.up.silenciador > 0, ammo: wdef.mag, reserve: Math.round(wdef.reserve * ammoMul), reloadT: 0, fireT: 0, walk: 0, flashT: 0,
    ties: 2 + 2 * (P.up.bolsillos || 0) + (loadout.gear.bridas || 0) * 4, coins: 5, smoke: loadout.gear.humo || 0, ecm: loadout.gear.ecm || 0, medkits: loadout.gear.botiquin || 0,
    thermite: loadout.gear.termita || 0, cutter: (loadout.gear.cortavidrios || 0) > 0, keycard: (loadout.assets || []).includes('topo'), code: false,
    hackerUses: (loadout.assets || []).includes('hacker') ? 2 : 0, flashbangs: loadout.gear.cegadora || 0, sniperUses: (loadout.assets || []).includes('tirador') ? 2 : 0,
    downed: false, trespassT: 0, stepT: 0, moving: false, sprint: false, mask: MASKS.find(m => m.id === P.mask) || MASKS[0], vx: 0, vy: 0
  };
  w.cam.x = w.player.x; w.cam.y = w.player.y;
  // npcs
  for (const g of L.guardSpecs) spawnNPC(g.outside && L.night && rnd.chance(0.5) ? 'guard' : 'guard', g.x, g.y, { route: g.route, post: g.post, operator: g.operator, baseAng: g.ang ?? rnd.range(0, TAU), outside: g.outside });
  const R = RNG(contract.seed ^ 0x55aa);
  for (const c of L.civSpecs) spawnNPC('civ', c.x, c.y, { points: c.points, staff: c.staff, manager: c.manager, outside: c.outside, pal: c.manager ? PAL.manager : c.staff ? PAL.staff : civPalette(R) });
  w.operator = w.npcs.find(n => n.operator) || null;
  // patrulla policial exterior ocasional
  if (!demo && !L.night && R.chance(0.4)) {
    const y = (L.roadTop - 1.5) * T; const route = [{ x: 2 * T, y, wait: 3 }, { x: (L.W - 2) * T, y, wait: 3 }];
    spawnNPC('cop', route[0].x, y, { route, outside: true, patrolCop: true });
  }
  if (!demo) spawnSpecials(R);
  w.bonus = demo ? null : (contract.bonus || null); w.events = demo ? [] : planEvents();
  for (const c of L.camSpecs) w.cams.push({ ...c, ang: c.base, susp: 0, dead: false, seen: false });
  for (const l of L.laserSpecs) w.lasers.push({ ...l, on: true, y: l.y, dir: 1 });
  // planos
  if ((loadout.assets || []).includes('planos') || has('planos')) { w.seen.fill(1); for (const n of w.npcs) if (n.type === 'guard') n.markT = 25; w.revealed = true; }
  w.police = { phase: 'none', t: 0, wave: 0, spawnT: 0, arriveT: 0 };
  return w;
}

function spawnNPC(type, x, y, o = {}) {
  const base = {
    guard: { hp: 80, speed: 72, pal: PAL.guard, dmg: 7, rate: 0.75, spread: 0.14, canUnlock: true },
    civ: { hp: 40, speed: 62, pal: PAL.staff, dmg: 0, rate: 0, spread: 0, canUnlock: false },
    cop: { hp: 90, speed: 128, pal: PAL.cop, dmg: 8, rate: 0.7, spread: 0.13, canUnlock: true },
    swat: { hp: 170, speed: 122, pal: PAL.swat, dmg: 9, rate: 0.16, spread: 0.1, canUnlock: true, burst: 4 },
    heavy: { hp: 420, speed: 82, pal: PAL.heavy, dmg: 14, rate: 1.0, spread: 0.2, canUnlock: true, pellets: 5 },
    shield: { hp: 200, speed: 92, pal: PAL.shield, dmg: 7, rate: 0.65, spread: 0.12, canUnlock: true },
    dog: { hp: 60, speed: 74, pal: PAL.dog, dmg: 0, rate: 0, spread: 0, canUnlock: false }
  }[type];
  const hpMul = type === 'civ' ? 1 : W.diff.hp;
  const n = {
    id: W.nextId++, type, x, y, r: type === 'heavy' ? 13 : type === 'dog' ? 9 : 11, ang: o.baseAng ?? rnd.range(0, TAU), hp: base.hp * hpMul, maxHp: base.hp * hpMul, speed: base.speed,
    pal: o.pal || base.pal, dmg: base.dmg, rate: base.rate, spread: base.spread, burst: base.burst || 1, pellets: base.pellets || 1, canUnlock: o.staff ? true : base.canUnlock,
    state: 'idle', stateT: 0, path: null, pi: 0, pathT: 0, goal: null, route: o.route || [], ri: 0, waitT: 0, post: !!o.post, operator: !!o.operator, baseAng: o.ang ?? o.baseAng ?? 0,
    homeX: x, homeY: y, outside: !!o.outside, patrolCop: !!o.patrolCop, susp: 0, stim: null, radioT: 0, lastSeen: null, seesPlayer: false, sawT: 0,
    down: false, dead: false, tied: false, hidden: false, carried: false, pager: null, fireT: rnd.range(0.4, 1.2), burstLeft: 0, markT: 0, flashT: 0, walk: 0, moving: false,
    points: o.points || [], staff: !!o.staff, manager: !!o.manager, keycard: !!o.manager, callT: 0, panicT: 0, cowerT: 0, percT: rnd.range(0, 0.12), stuckT: 0, lx: x, ly: y,
    lookT: 0, hitT: 0, escortT: 0, speech: null, speechT: 0, investT: 0, reactT: 0
  };
  if (type === 'civ') n.state = 'wander';
  else if (n.post) n.state = 'post';
  else if (n.route.length) n.state = 'patrol';
  W.npcs.push(n);
  return n;
}

// ---------- rejilla ----------
const tileOf = (x, y) => [Math.floor(x / T), Math.floor(y / T)];
function doorOf(tx, ty) { const L = W.L; if (!L.inB(tx, ty)) return null; const d = L.doorAt[L.idx(tx, ty)]; return d >= 0 ? L.doors[d] : null; }
function solidAt(tx, ty) {
  const L = W.L; if (!L.inB(tx, ty)) return true; const i = L.idx(tx, ty), t = L.tile[i];
  if (t === TL.WALL || t === TL.WIN || t === TL.HEDGE) return true;
  if (t === TL.DOOR) { const d = L.doors[L.doorAt[i]]; return !(d.open || d.type === 'arch'); }
  return L.prop[i] >= 0;
}
function opaqueAt(tx, ty) {
  const L = W.L; if (!L.inB(tx, ty)) return true; const i = L.idx(tx, ty), t = L.tile[i];
  if (t === TL.WALL || t === TL.HEDGE) return true;
  if (t === TL.DOOR) { const d = L.doors[L.doorAt[i]]; return !(d.open || d.type === 'arch' || d.type === 'glass'); }
  const p = L.prop[i]; return p >= 0 && L.props[p].tall;
}
function bulletBlockAt(tx, ty) {
  const L = W.L; if (!L.inB(tx, ty)) return true; const i = L.idx(tx, ty), t = L.tile[i];
  if (t === TL.WALL || t === TL.WIN || t === TL.HEDGE) return true;
  if (t === TL.DOOR) { const d = L.doors[L.doorAt[i]]; return !(d.open || d.type === 'arch'); }
  const p = L.prop[i]; return p >= 0 && L.props[p].tall;
}
function walkableFor(tx, ty, who) {
  const L = W.L; if (!L.inB(tx, ty)) return false; const i = L.idx(tx, ty), t = L.tile[i];
  if (t === TL.WALL || t === TL.WIN || t === TL.HEDGE) return false;
  if (L.prop[i] >= 0) return false;
  if (t === TL.DOOR) { const d = L.doors[L.doorAt[i]]; if (d.open || d.type === 'arch') return true; if (d.type === 'vault') return false; if (d.type === 'locked' || d.type === 'keycard') return !!(who && who.canUnlock); return true; }
  if (who && who.type === 'civ' && !who.staff && !W.alarm && L.restricted[i] && !who.outside) return false;
  return true;
}
// DDA: distancia hasta la primera celda bloqueante
function castRay(ox, oy, dx, dy, maxD, blockFn, mark) {
  let tx = Math.floor(ox / T), ty = Math.floor(oy / T);
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(T / dx) : Infinity, tdy = dy !== 0 ? Math.abs(T / dy) : Infinity;
  let tmx = dx !== 0 ? ((dx > 0 ? (tx + 1) * T - ox : ox - tx * T) / Math.abs(dx)) : Infinity;
  let tmy = dy !== 0 ? ((dy > 0 ? (ty + 1) * T - oy : oy - ty * T) / Math.abs(dy)) : Infinity;
  const L = W.L;
  if (mark && L.inB(tx, ty)) mark[L.idx(tx, ty)] = 1;
  for (let guard = 0; guard < 200; guard++) {
    let t;
    if (tmx < tmy) { t = tmx; tmx += tdx; tx += stepX; } else { t = tmy; tmy += tdy; ty += stepY; }
    if (t >= maxD) return maxD;
    if (mark && L.inB(tx, ty)) mark[L.idx(tx, ty)] = 1;
    if (blockFn(tx, ty)) return t;
  }
  return maxD;
}
function losClear(x1, y1, x2, y2, smoke = true) {
  const d = Math.hypot(x2 - x1, y2 - y1); if (d < 1) return true;
  const hit = castRay(x1, y1, (x2 - x1) / d, (y2 - y1) / d, d, opaqueAt);
  if (hit < d - 1) return false;
  if (smoke) for (const s of W.smokes) if (s.t > 0 && segDist(s.x, s.y, x1, y1, x2, y2) < s.r * Math.min(1, s.t / 2)) return false;
  return true;
}

// ---------- A* ----------
function findPath(sx, sy, gx, gy, who, maxIt = 6000) {
  const L = W.L, N = L.N, Wd = L.W;
  let [stx, sty] = tileOf(sx, sy), [gtx, gty] = tileOf(gx, gy);
  if (!walkableFor(gtx, gty, who)) {
    let best = null, bd = 1e9;
    for (let r = 1; r <= 3 && !best; r++) for (let y = gty - r; y <= gty + r; y++) for (let x = gtx - r; x <= gtx + r; x++) if (walkableFor(x, gty === y ? y : y, who) && walkableFor(x, y, who)) { const d = Math.abs(x - gtx) + Math.abs(y - gty); if (d < bd) { bd = d; best = [x, y]; } }
    if (!best) return null; [gtx, gty] = best;
  }
  const start = sty * Wd + stx, goal = gty * Wd + gtx;
  if (start === goal) return [{ x: gx, y: gy }];
  const g = new Float32Array(N).fill(1e9), came = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
  const heap = []; const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (; ;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break;[heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
  const h = i => { const x = i % Wd, y = (i / Wd) | 0; const dx = Math.abs(x - gtx), dy = Math.abs(y - gty); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  g[start] = 0; push(h(start), start);
  const dirs = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let it = 0, found = false;
  while (heap.length && it++ < maxIt) {
    const [, cur] = pop(); if (closed[cur]) continue; closed[cur] = 1;
    if (cur === goal) { found = true; break; }
    const cx = cur % Wd, cy = (cur / Wd) | 0;
    for (const [dx, dy, c] of dirs) {
      const nx = cx + dx, ny = cy + dy; if (!walkableFor(nx, ny, who)) continue;
      if (dx && dy && (!walkableFor(cx + dx, cy, who) || !walkableFor(cx, cy + dy, who))) continue;
      const ni = ny * Wd + nx; if (closed[ni]) continue;
      const doorPen = L.tile[ni] === TL.DOOR ? 0.6 : 0;
      const ng = g[cur] + c + doorPen; if (ng < g[ni]) { g[ni] = ng; came[ni] = cur; push(ng + h(ni), ni); }
    }
  }
  if (!found) return null;
  const out = []; let c = goal; while (c !== start && c >= 0) { out.push({ x: (c % Wd + 0.5) * T, y: (((c / Wd) | 0) + 0.5) * T, i: c }); c = came[c]; }
  out.reverse();
  if (out.length) { out[out.length - 1].x = clamp(gx, gtx * T + 8, gtx * T + T - 8); out[out.length - 1].y = clamp(gy, gty * T + 8, gty * T + T - 8); }
  return out;
}

// ---------- física ----------
function collideCircle(e, isNPC) {
  const r = e.r;
  for (let pass = 0; pass < 2; pass++) {
    const x0 = Math.floor((e.x - r) / T), x1 = Math.floor((e.x + r) / T), y0 = Math.floor((e.y - r) / T), y1 = Math.floor((e.y + r) / T);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      if (!solidAt(tx, ty)) continue;
      const cx = clamp(e.x, tx * T, tx * T + T), cy = clamp(e.y, ty * T, ty * T + T);
      let dx = e.x - cx, dy = e.y - cy; const d = Math.hypot(dx, dy);
      if (d < r) {
        if (d < 0.001) { const ox = e.x - (tx + 0.5) * T, oy = e.y - (ty + 0.5) * T; if (Math.abs(ox) > Math.abs(oy)) e.x += Math.sign(ox || 1) * (r + 1); else e.y += Math.sign(oy || 1) * (r + 1); }
        else { e.x += dx / d * (r - d); e.y += dy / d * (r - d); }
      }
    }
  }
}
function moveEnt(e, dx, dy, isNPC) {
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 6) || 1;
  for (let s = 0; s < steps; s++) { e.x += dx / steps; e.y += dy / steps; collideCircle(e, isNPC); }
  e.x = clamp(e.x, T + e.r, (W.L.W - 1) * T - e.r); e.y = clamp(e.y, T + e.r, (W.L.H - 1) * T - e.r);
}

// ---------- mensajes, ruido, partículas ----------
// en táctil, las teclas [X] se traducen al nombre del botón en pantalla
const TOUCH_KEYS = { E: 'Usar', Q: 'Gritar', G: 'Lanzar', C: 'Agachar', F: 'Derribo', M: 'Máscara', X: 'Moneda', 4: 'Humo', 3: 'ECM', 5: 'Botiquín', 1: 'Hacker', 2: 'Tirador', H: 'Termita', R: 'Recargar' };
function keyText(text, strip) { if (strip && Input.touchMode) return text.replace(/\s?\[[A-Z0-9]\]/g, ''); return Input.touchMode ? text.replace(/\s?\[([A-Z0-9])\]/g, (m, k) => TOUCH_KEYS[k] ? ' (' + TOUCH_KEYS[k] + ')' : '').replace(/\[T\]/g, '') : text; }
function msg(text, col = '#fff', dur = 4, icon) { text = keyText(text); W.msgs.unshift({ text, col, t: dur, max: dur, icon }); if (W.msgs.length > 6) W.msgs.pop(); }
function banner(text, sub, col = '#ff3b4e', dur = 3) { W.banner = { text, sub, col, t: dur, max: dur }; }
function floatText(x, y, text, col = '#6fdc8c') { W.texts.push({ x, y, text, col, t: 1.6, max: 1.6 }); }
function say(n, text, dur = 2.4) { n.speech = text; n.speechT = dur; }
function hint(key, text) { if (W.hintsShown[key] || W.demo) return; if (W.profile && W.profile.settings && W.profile.settings.hints === false) return; W.hintsShown[key] = true; msg(text, '#9fe6ff', 7, 'bulb'); }
function part(x, y, o) { if (W.particles.length > 900) return; W.particles.push({ x, y, vx: o.vx || 0, vy: o.vy || 0, life: o.life || 0.6, max: o.life || 0.6, size: o.size || 2, col: o.col || '#fff', type: o.type || 'dot', drag: o.drag ?? 2, g: o.g || 0, rot: o.rot || 0, vr: o.vr || 0, h: o.h }); }
function sparks(x, y, n, col = '#ffd27a', spd = 220) { for (let k = 0; k < n; k++) { const a = rnd.range(0, TAU), s = rnd.range(0.3, 1) * spd; part(x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rnd.range(0.15, 0.45), size: rnd.range(1, 2.2), col, type: 'spark', drag: 4 }); } }
function lightFlash(x, y, r, life = 0.08, col = '#ffd890') { W.flashes.push({ x, y, r, t: life, max: life, col }); }

function makeNoise(x, y, radius, kind) {
  if (W.demo) return;
  radius *= W.has('lluvia') ? 0.6 : 1;
  // onda visible: enseña hasta dónde llega el ruido (los pasos normales no se dibujan para no ensuciar)
  if (kind !== 'step' || radius >= 100) { (W.noiseFx || (W.noiseFx = [])).push({ x, y, r: radius, t: 0, kind }); if (W.noiseFx.length > 24) W.noiseFx.shift(); }
  for (const n of W.npcs) {
    if (n.down || n.dead || n.tied || n.hidden) continue;
    const d = dist(n.x, n.y, x, y); if (d > radius) continue;
    const clear = losClear(n.x, n.y, x, y, false); if (!clear && d > radius * 0.65) continue;
    if (n.type === 'dog') {
      if (W.alarm || n.state === 'combat' || n.state === 'flee' || n.state === 'bark' || kind === 'dog' || kind === 'step') continue;
      if (kind === 'coin') { n.state = 'distract'; n.investT = 6.5; n.susp = 0; setPath(n, x, y); say(n, '*olfatea*', 1.4); }
      else if (kind === 'gun') { n.state = 'bark'; n.barkT = 0; n.lastSeen = { x, y }; n.lostT = 0; n.bodyBark = true; }
      continue;
    }
    if (n.type === 'civ') {
      if ((kind === 'gun' || kind === 'thermite' || kind === 'glass') && n.state !== 'cower' && n.state !== 'tied' && !W.alarm) civPanic(n, x, y);
      continue;
    }
    if (W.alarm || n.state === 'combat') { if (kind === 'gun') { n.lastSeen = { x: W.player.x, y: W.player.y }; } continue; }
    if (kind === 'gun') { guardAlert(n, x, y, 'gun'); n.radioT = Math.min(n.radioT, 1.2); continue; }
    if (n.state === 'alert' || n.state === 'escort') continue;
    if (kind === 'step') { if (W.player.masked) { n.susp = Math.max(n.susp, 0.25); n.stim = { x, y, kind: 'noise' }; n.lookAt = Math.atan2(y - n.y, x - n.x); if (n.state !== 'investigate') investigate(n, x, y, 2.5); } continue; }
    investigate(n, x, y, kind === 'coin' ? 3.5 : 5);
    if (kind === 'glass' || kind === 'thermite' || kind === 'shout' || kind === 'dog') n.susp = Math.max(n.susp, 0.45);
  }
}

// ---------- IA: utilidades ----------
function setPath(n, x, y) { n.path = findPath(n.x, n.y, x, y, n); n.pi = 0; n.goal = { x, y }; n.pathT = 0; return !!n.path; }
function followPath(n, dt, speed) {
  if (!n.path || n.pi >= n.path.length) { n.moving = false; return true; }
  const p = n.path[n.pi];
  // abrir puertas en el camino
  const [ptx, pty] = tileOf(p.x, p.y); const d0 = doorOf(ptx, pty);
  if (d0 && !d0.open && d0.type !== 'arch') {
    if (dist(n.x, n.y, p.x, p.y) < 34) { if (d0.type === 'vault') { n.path = null; return true; } openDoor(d0, n); }
  }
  const dx = p.x - n.x, dy = p.y - n.y, d = Math.hypot(dx, dy);
  if (d < 5 || (n.stuckT > 0.45 && d < 24)) { n.pi++; return n.pi >= n.path.length; } // si alguien ocupa el punto, se da por alcanzado
  const sp = Math.min(speed * dt, d);
  const ta = Math.atan2(dy, dx);
  if (!n.aimLock) n.ang += angDiff(n.ang, ta) * Math.min(1, dt * 10);
  const ox = n.x, oy = n.y;
  moveEnt(n, dx / d * sp, dy / d * sp, true);
  n.moving = true; n.walk += sp * 0.16;
  const moved = Math.hypot(n.x - ox, n.y - oy);
  if (moved < sp * 0.2) { n.stuckT += dt; if (n.stuckT > 1.2) { n.stuckT = 0; n.stuckN = (n.stuckN || 0) + 1; const s = n.stuckN % 2 ? 1 : -1; moveEnt(n, -dy / d * 10 * s, dx / d * 10 * s, true); if (n.goal) setPath(n, n.goal.x, n.goal.y); } } else { n.stuckT = 0; n.stuckN = 0; }
  return false;
}
function openDoor(d, who) {
  if (d.open || d.type === 'arch') return;
  d.open = true; d.openT = W.t;
  // giro de la hoja hacia el lado contrario a quien abre
  if (who) { d.swing = d.axis === 'h' ? (who.y < d.y ? 1 : -1) : (who.x < d.x ? -1 : 1); }
  Sound.at(d.type === 'vault' ? 'vault' : 'door', d.x, d.y, 500, 0.8);
}
function closeDoor(d) {
  if (!d.open || d.type === 'arch' || d.type === 'vault') return;
  // no cerrar si hay alguien en el umbral
  for (const n of W.npcs) if (!n.down && dist(n.x, n.y, d.x, d.y) < 22) return;
  if (dist(W.player.x, W.player.y, d.x, d.y) < 20) return;
  d.open = false; Sound.at('door', d.x, d.y, 400, 0.6);
}
function playerLight() {
  const p = W.player, L = W.L; const [tx, ty] = tileOf(p.x, p.y);
  let l = L.light[L.idx(tx, ty)];
  for (const f of W.flashes) if (dist(f.x, f.y, p.x, p.y) < f.r) l = 1;
  return l;
}
function npcRange(n) {
  if (n.type === 'civ') return 300;
  return (n.state === 'alert' || n.state === 'investigate' || n.state === 'susp' ? 360 : 320);
}
function hasFlashlight(n) { return n.type !== 'civ' && n.type !== 'dog' && (W.L.night || !W.power) && !n.down && !n.dead && !n.tied; }
function canSeePoint(n, x, y, fov, range) {
  const d = dist(n.x, n.y, x, y);
  if (d > range) return false;
  // muy pegado se nota la presencia aunque sea por la espalda (pero solo casi tocándose)
  if (d > 21) { const a = Math.atan2(y - n.y, x - n.x); if (Math.abs(angDiff(n.ang, a)) > fov / 2) return false; }
  return losClear(n.x, n.y, x, y);
}
function behindCover(n) {
  const p = W.player; if (!p.crouch) return false;
  const d = dist(n.x, n.y, p.x, p.y); const dx = (n.x - p.x) / d, dy = (n.y - p.y) / d;
  for (let s = 14; s < 50; s += 7) { const [tx, ty] = tileOf(p.x + dx * s, p.y + dy * s); const pi = W.L.inB(tx, ty) ? W.L.prop[W.L.idx(tx, ty)] : -1; if (pi >= 0 && !W.L.props[pi].tall) return true; }
  return false;
}
function playerSuspicious() {
  const p = W.player; const [tx, ty] = tileOf(p.x, p.y);
  if (p.masked || p.bag || p.carry) return 'player';
  if (W.L.restricted[W.L.idx(tx, ty)] && W.L.open) return 'trespass';
  return null;
}
function inVanZone(x, y) { const v = W.L.vanZone; return x > v.x0 && x < v.x1 && y > v.y0 && y < v.y1; }
function npcSeesPlayer(n) {
  const p = W.player; if (p.downed) return 0;
  if (!W.alarm && inVanZone(p.x, p.y)) return 0;
  let range = npcRange(n), fov = n.state === 'alert' || n.state === 'combat' ? 3.0 : (n.type === 'civ' ? 2.4 : 2.0);
  const d = dist(n.x, n.y, p.x, p.y);
  let light = playerLight();
  if (hasFlashlight(n) && d < 300 && Math.abs(angDiff(n.ang, Math.atan2(p.y - n.y, p.x - n.x))) < 0.42) light = 1;
  range *= lerp(0.38, 1, light) * (W.has('lluvia') && !inBuilding(p.x, p.y) ? 0.8 : 1);
  if (!canSeePoint(n, p.x, p.y, fov, range)) return 0;
  if (behindCover(n) && d > 60) return 0;
  return 1 - d / (range + 1);
}
// cuánto suenan los pasos según el suelo
function floorNoise(x, y) { const L = W.L, [tx, ty] = tileOf(x, y); if (!L.inB(tx, ty)) return 1; const f = L.floor[L.idx(tx, ty)]; return f === FL.CARPET || f === FL.CARPET2 || f === FL.CASINO ? 0.55 : f === FL.GRASS ? 0.6 : f === FL.MARBLE ? 1.35 : f === FL.TILE || f === FL.VAULT ? 1.2 : f === FL.WOOD ? 1.05 : 1; }
function inBuilding(x, y) { const L = W.L; return x > L.bx * T && y > L.by * T && x < (L.bx + L.bw) * T && y < (L.by + L.bh) * T; }

// ---------- evidencias ----------
function collectEvidence() {
  const ev = W.evidence; ev.length = 0;
  for (const n of W.npcs) if ((n.down || n.tied || n.dead) && !n.hidden && !n.carried) ev.push({ x: n.x, y: n.y, kind: n.tied ? 'tied' : 'body', ref: n });
  for (const b of W.bags) if (!b.flying || b.z < 4) ev.push({ x: b.x, y: b.y, kind: 'bag', ref: b });
  for (const d of W.drills) if (!d.done) ev.push({ x: d.x, y: d.y, kind: d.kind, ref: d });
  if (W.brokenWins) for (const b of W.brokenWins) ev.push({ x: b.x, y: b.y, kind: 'glass', ref: b });
}
const ALERT_TXT = { agent: 'Un policía de paisano dio el aviso', glass: 'Un guardia vio una ventana rota', player: 'Un guardia te ha visto', body: 'Un guardia encontró un cuerpo', tied: 'Un guardia encontró a un rehén atado', bag: 'Un guardia vio una bolsa de botín', drill: 'Un guardia descubrió el taladro', thermite: 'Un guardia vio la termita', gun: 'Un guardia oyó disparos', trespass: 'Un guardia te pilló donde no debías', report: 'Un empleado avisó a seguridad' };

// ---------- guardias ----------
function guardAlert(n, x, y, kind) {
  if (W.alarm || n.state === 'alert' || n.state === 'combat') return;
  n.state = 'alert'; n.alertKind = kind; n.radioT = W.diff.radio; n.lastSeen = { x, y }; n.path = null; n.susp = 1;
  n.ang = Math.atan2(y - n.y, x - n.x);
  Sound.at('spotted', n.x, n.y, 900, 0.9); W.stats.detections++; haptic(80);
  say(n, kind === 'agent' ? '¡Policía!' : kind === 'player' ? '¡Eh! ¡Alto ahí!' : kind === 'body' ? '¿Qué demonios...?' : kind === 'gun' ? '¡Disparos!' : '¡Central, tenemos un problema!');
  if (kind === 'player' && W.profile.settings && W.profile.settings.coach === false) hint('radio', 'Un guardia te ha visto y va a usar la radio. ¡Neutralízalo antes de que termine!');
}
function investigate(n, x, y, look = 4) {
  if (n.state === 'alert' || n.state === 'combat' || n.state === 'escort') return;
  n.state = 'investigate'; n.investT = look; n.inspect = false; setPath(n, x, y); n.stim = { x, y, kind: 'noise' };
  if (rnd.chance(0.5)) say(n, rnd.pick(['¿Qué ha sido eso?', '¿Hola?', 'Voy a echar un vistazo.', '¿Hay alguien ahí?']), 2);
}
function resumeRoutine(n) {
  n.susp = Math.min(n.susp, 0.2);
  if (n.post) { n.state = 'return'; setPath(n, n.homeX, n.homeY); }
  else if (n.route.length) { n.state = 'patrol'; n.path = null; }
  else n.state = 'idle';
}
function guardPerceive(n, dt) {
  // jugador
  const kind = playerSuspicious();
  let vis = 0;
  if (kind) vis = npcSeesPlayer(n);
  n.seesPlayer = vis > 0;
  if (vis > 0) {
    const p = W.player;
    let rate = (0.4 + 1.9 * vis * vis) * W.diff.det * (p.crouch ? 0.55 : 1) * (p.sprint ? 1.25 : 1) * (1 - 0.12 * (W.profile.up.sigilo || 0));
    if (kind === 'trespass') rate *= 0.4;
    rate *= n.det || 1;
    if (n.state === 'investigate' || n.state === 'susp') rate *= 1.4;
    n.susp = Math.min(1, n.susp + rate * dt);
    n.stim = { x: p.x, y: p.y, kind }; n.lastSeen = { x: p.x, y: p.y };
    if (n.susp > 0.05 && n.state !== 'alert' && n.state !== 'escort' && n.state !== 'susp') { n.prevState = n.state; n.state = 'susp'; n.path = null; if (n.susp < 0.3) Sound.at('susp', n.x, n.y, 500, 0.6); }
    if (n.susp >= 1) {
      if (kind === 'trespass') { if (n.state !== 'escort') { n.state = 'escort'; n.escortT = 0; say(n, '¡Oiga! No puede estar aquí.'); } }
      else guardAlert(n, p.x, p.y, 'player');
    }
  } else {
    n.susp = Math.max(0, n.susp - 0.16 * dt);
  }
  // evidencias
  // evidencias: el guardia tarda un instante en darse cuenta (más si está lejos o a oscuras)
  let sawEv = null;
  if (n.state !== 'alert') for (const e of W.evidence) {
    if (e.ref === n) continue;
    const rng = 280 * lerp(0.5, 1, W.L.light[W.L.idx(...tileOf(e.x, e.y))] || 0.3);
    if (canSeePoint(n, e.x, e.y, 2.0, rng)) { sawEv = e; const de = dist(n.x, n.y, e.x, e.y); n.evT = (n.evT || 0) + dt * (0.8 + 1.8 * (1 - de / rng)) * W.diff.det; break; }
  }
  if (sawEv) {
    n.stim = { x: sawEv.x, y: sawEv.y, kind: sawEv.kind }; n.susp = Math.max(n.susp, Math.min(0.95, n.evT));
    if (n.state !== 'susp' && n.state !== 'escort') { n.prevState = n.state; n.state = 'susp'; n.path = null; Sound.at('susp', n.x, n.y, 500, 0.6); }
    if (n.evT >= 1) { n.evT = 0; guardAlert(n, sawEv.x, sawEv.y, sawEv.kind === 'thermite' ? 'thermite' : sawEv.kind); n.ang = Math.atan2(sawEv.y - n.y, sawEv.x - n.x); }
  } else n.evT = Math.max(0, (n.evT || 0) - dt * 0.5);
}
function updateGuard(n, dt) {
  n.percT -= dt;
  if (n.percT <= 0 && !W.alarm) { n.percT = 0.1; collectEvidenceIfStale(); guardPerceive(n, 0.1); }
  switch (n.state) {
    case 'patrol': {
      if (!n.route.length) { n.state = 'idle'; break; }
      if (n.waitT > 0) { n.waitT -= dt; n.moving = false; n.lookT += dt; n.ang = n.wAng + Math.sin(n.lookT * 1.3) * 0.9; if (n.waitT <= 0) { n.ri = (n.ri + 1) % n.route.length; n.path = null; } break; }
      if (!n.path) { const r = n.route[n.ri]; if (!setPath(n, r.x, r.y)) { n.ri = (n.ri + 1) % n.route.length; n.waitT = 1; n.wAng = n.ang; } }
      if (n.path && followPath(n, dt, n.speed * (n.patrolCop ? 0.9 : 1))) { const r = n.route[n.ri]; n.waitT = r.wait; n.wAng = n.ang; n.lookT = 0; n.path = null; if (rnd.chance(0.15)) say(n, rnd.pick(['Todo tranquilo...', '*bostezo*', 'Qué turno más largo.', 'Ni un alma.']), 2); }
      break;
    }
    case 'post': { n.moving = false; n.lookT += dt; n.ang = n.baseAng + Math.sin(n.lookT * 0.45) * (n.operator ? 0.6 : 1.1); break; }
    case 'return': { if (!n.path || followPath(n, dt, n.speed)) { n.state = 'post'; n.path = null; } break; }
    case 'idle': { n.moving = false; n.lookT += dt; n.ang += Math.sin(n.lookT * 0.5) * dt * 0.6; break; }
    case 'susp': {
      n.moving = false;
      if (n.stim) n.ang += angDiff(n.ang, Math.atan2(n.stim.y - n.y, n.stim.x - n.x)) * Math.min(1, dt * 6);
      if (!n.seesPlayer && n.susp <= 0.02) resumeRoutine(n);
      else if (!n.seesPlayer && n.susp > 0.3 && n.stim) { investigate(n, n.stim.x, n.stim.y, 4); }
      break;
    }
    case 'investigate': {
      if (n.path && !followPath(n, dt, n.speed * 1.25)) break;
      n.path = null; n.moving = false; n.investT -= dt; n.lookT += dt; n.ang += Math.sin(n.lookT * 2) * dt * 2.4;
      if (n.investT <= 0) resumeRoutine(n);
      break;
    }
    case 'escort': {
      const p = W.player; const d = dist(n.x, n.y, p.x, p.y);
      n.escortT += dt;
      if (d > 60) { if (n.pathT > 0.6) { setPath(n, p.x, p.y); n.pathT = 0; } n.pathT += dt; followPath(n, dt, n.speed * 1.2); }
      else { n.moving = false; n.ang = Math.atan2(p.y - n.y, p.x - n.x); }
      if (Math.floor(n.escortT) !== Math.floor(n.escortT - dt) && Math.floor(n.escortT) === 2) say(n, 'Salga ahora mismo o llamo a la policía.');
      const kind = playerSuspicious();
      if (kind === 'player') { guardAlert(n, p.x, p.y, 'player'); break; }
      if (!kind) { if (n.escortT > 1) { say(n, 'Eso es. Y no vuelva.'); n.susp = 0; resumeRoutine(n); } }
      else if (n.escortT > 7) guardAlert(n, p.x, p.y, 'trespass');
      break;
    }
    case 'alert': {
      n.moving = false;
      if (n.lastSeen) n.ang += angDiff(n.ang, Math.atan2(n.lastSeen.y - n.y, n.lastSeen.x - n.x)) * Math.min(1, dt * 8);
      n.radioT -= dt;
      if (n.radioT <= 0) triggerAlarm(ALERT_TXT[n.alertKind] || 'Un guardia dio la alarma', n);
      break;
    }
    case 'combat': combatAI(n, dt); break;
  }
}
let _evT = -1;
function collectEvidenceIfStale() { if (_evT !== W.t) { _evT = W.t; collectEvidence(); } }

// ---------- combate de enemigos ----------
function combatAI(n, dt) {
  const p = W.player;
  n.pathT += dt; n.fireT -= dt; n.percT -= dt;
  if (n.percT <= 0) { n.percT = 0.15; const vis = !p.downed && dist(n.x, n.y, p.x, p.y) < 650 && losClear(n.x, n.y, p.x, p.y); if (vis && !n.seesPlayer) n.reactT = 0.35 + rnd.range(0, 0.3); n.seesPlayer = vis; if (vis) n.lastSeen = { x: p.x, y: p.y }; }
  n.reactT -= dt;
  if (n.hitT > 0) n.fireT = Math.max(n.fireT, 0.18); // se tambalea al recibir un impacto
  const d = dist(n.x, n.y, p.x, p.y);
  if (n.flank) { // rodeando al jugador: avanza disparando si tiene tiro limpio
    n.flank.t -= dt;
    if (n.seesPlayer) { n.aimLock = true; n.ang += angDiff(n.ang, Math.atan2(p.y - n.y, p.x - n.x)) * Math.min(1, dt * 9); if (n.reactT <= 0 && n.fireT <= 0 && rnd.chance(0.5)) enemyFire(n); else if (n.fireT <= 0) n.fireT = 0.3; }
    else n.aimLock = false;
    if (followPath(n, dt, n.speed * 1.05) || n.flank.t <= 0) { n.flank = null; n.pathT = 0; }
    return;
  }
  if (n.seesPlayer) {
    n.aimLock = true; n.ang += angDiff(n.ang, Math.atan2(p.y - n.y, p.x - n.x)) * Math.min(1, dt * 9);
    if (n.reactT <= 0 && n.fireT <= 0) enemyFire(n);
    if ((n.blockedShots || 0) >= 3 && (n.type === 'cop' || n.type === 'swat') && !n.flank) tryFlank(n);
    const pref = n.type === 'heavy' ? 90 : n.type === 'shield' ? 130 : n.type === 'swat' ? 200 : 240;
    if (d > pref + 60) { if ((!n.path && n.pathT > 0.4) || n.pathT > 0.9) { setPath(n, p.x, p.y); n.pathT = 0; } followPath(n, dt, n.speed * 0.75); }
    else if (d < pref - 80) { const a = Math.atan2(n.y - p.y, n.x - p.x); moveEnt(n, Math.cos(a) * n.speed * 0.5 * dt, Math.sin(a) * n.speed * 0.5 * dt, true); n.moving = true; n.walk += dt * 6; }
    else { n.strafeT = (n.strafeT || 0) - dt; if (n.strafeT <= 0) { n.strafeT = rnd.range(0.8, 2); n.strafeDir = rnd.chance(0.5) ? 1 : -1; } const a = Math.atan2(p.y - n.y, p.x - n.x) + Math.PI / 2 * n.strafeDir; moveEnt(n, Math.cos(a) * n.speed * 0.4 * dt, Math.sin(a) * n.speed * 0.4 * dt, true); n.moving = true; n.walk += dt * 5; }
  } else {
    n.aimLock = false;
    const tgt = W.police.phase !== 'none' && n.type !== 'guard' ? p : (n.lastSeen || p);
    if ((!n.path && n.pathT > 0.6) || n.pathT > 1.5) { setPath(n, tgt.x, tgt.y); n.pathT = 0; }
    if (followPath(n, dt, n.speed) && n.lastSeen === tgt) n.lastSeen = { x: p.x, y: p.y };
  }
}
function enemyFire(n) {
  const p = W.player;
  if (n.burstLeft <= 0) n.burstLeft = n.burst;
  n.burstLeft--;
  n.fireT = n.burstLeft > 0 ? 0.11 : n.rate * rnd.range(0.85, 1.3);
  const base = Math.atan2(p.y - n.y, p.x - n.x);
  const moving = Math.hypot(p.vx, p.vy) > 40 ? 1 : 0;
  const spr = n.spread * (1 + moving * 0.6) * (p.crouch ? 0.85 : 1);
  const mx = n.x + Math.cos(base) * 18, my = n.y + Math.sin(base) * 18;
  n.flashT = 0.06; lightFlash(mx, my, 90, 0.06);
  Sound.at(n.type === 'heavy' ? 'shotgun' : 'enemyShot', n.x, n.y, 1100, 0.7);
  // apuntan al centro del cuerpo: si estás agachado tras un mueble bajo, las balas dan en él
  const sh = n.type === 'heavy' ? 46 : 43, th = p.crouch ? 21 : 40, dP = Math.max(20, dist(mx, my, p.x, p.y)), sl0 = (th - sh) / dP;
  for (let k = 0; k < n.pellets; k++) {
    const a = base + rnd.range(-1, 1) * spr;
    const dx = Math.cos(a), dy = Math.sin(a), sl = sl0 + rnd.range(-1, 1) * spr * 0.3;
    const r = shotRay(mx, my, sh, sl, dx, dy, 900);
    let t = rayCircle(mx, my, dx, dy, p.x, p.y, p.r);
    let blocked = false;
    for (const s of W.smokes) if (s.t > 1 && segDist(s.x, s.y, mx, my, p.x, p.y) < s.r * 0.8 && rnd.chance(0.7)) blocked = true;
    const hh = sh + sl * t, top = p.crouch ? 38 : 70;
    if (t >= 0 && t < r.t && !blocked && hh <= top && hh >= 0) { hurtPlayer(n.dmg * W.diff.dmg, n); W.tracers.push({ x0: mx, y0: my, x1: mx + dx * t, y1: my + dy * t, h0: sh, h1: hh, t: 0.07, col: '255,200,120' }); }
    else {
      W.tracers.push({ x0: mx, y0: my, x1: mx + dx * r.t, y1: my + dy * r.t, h0: sh, h1: r.h, t: 0.07, col: '255,200,120' }); bulletImpact(mx + dx * r.t, my + dy * r.t, r);
      if (r.kind === 'prop' && t >= 0 && r.t < t && dist(mx + dx * r.t, my + dy * r.t, p.x, p.y) < 70) { n.blockedShots = (n.blockedShots || 0) + 1; if (dist(p.x, p.y, mx + dx * r.t, my + dy * r.t) < 50) { W.coverHits = (W.coverHits || 0) + 1; if (W.coverHits === 3) hint('cover', 'El mueble te cubre: agachado [C] tras mostradores y mesas, las balas no te alcanzan. Pero te rodearán.'); } }
    }
  }
}
function hurtPlayer(dmg, src) {
  const p = W.player; if (p.downed || W.ended) return;
  p.armorT = 4.5;
  if (p.armor > 0) { const a = Math.min(p.armor, dmg); p.armor -= a; dmg -= a; Sound.play('hit', 0.6); }
  if (dmg > 0) { haptic(25); p.hp -= dmg; W.hurtFlash = Math.min(1, W.hurtFlash + 0.35); Sound.play('hurt', 0.7); }
  W.shake = Math.max(W.shake, 4);
  if (src) W.hitDirs = (W.hitDirs || []).concat([{ a: Math.atan2(src.y - p.y, src.x - p.x), t: 1 }]).slice(-6);
  if (p.hp <= 0) { p.hp = 0; p.downed = true; p.carry && dropBody(); endHeist(false, 'Te han abatido. La policía te detiene.'); }
}

// ---------- flanqueo y granadas cegadoras ----------
function tryFlank(n) {
  const p = W.player, base = Math.atan2(n.y - p.y, n.x - p.x), th = p.crouch ? 21 : 40;
  for (const off of [1.1, -1.1, 1.7, -1.7, 0.6, -0.6]) for (const R of [170, 130, 220]) {
    const a = base + off, cx = p.x + Math.cos(a) * R, cy = p.y + Math.sin(a) * R;
    const [tx, ty] = tileOf(cx, cy); if (!walkableFor(tx, ty, n)) continue;
    if (!losClear(cx, cy, p.x, p.y, false)) continue;
    const d = dist(cx, cy, p.x, p.y), r = shotRay(cx, cy, 43, (th - 43) / d, (p.x - cx) / d, (p.y - cy) / d, d, true);
    if (r.t < d - p.r - 2) continue;
    if (setPath(n, cx, cy) && n.path.length < 32) {
      n.flank = { t: 5.5, x: cx, y: cy }; n.blockedShots = 0;
      say(n, rnd.pick(['¡Te rodeo!', '¡Flanqueando!', '¡Cubridme, voy por el lado!', '¡Está tras el mueble!']), 1.4);
      if (!W.flankHint) { W.flankHint = true; hint('flank', 'La policía te está rodeando: cambia de cobertura o tendrás que salir a la vista.'); }
      return true;
    }
  }
  n.blockedShots = 0; return false;
}
function throwFlash(n, tx, ty) {
  const d = Math.min(380, dist(n.x, n.y, tx, ty)), a = Math.atan2(ty - n.y, tx - n.x);
  const hit = castRay(n.x, n.y, Math.cos(a), Math.sin(a), d, solidAtFlying);
  const L = Math.max(30, hit - 14), fly = 0.65 + L / 900;
  W.grenades.push({ x: n.x + Math.cos(a) * 14, y: n.y + Math.sin(a) * 14, z: 48, vx: Math.cos(a) * L / fly, vy: Math.sin(a) * L / fly, vz: 0.5 * 600 * fly - 48 / fly, fuse: 1.6, spin: 0 });
  say(n, rnd.pick(['¡Granada cegadora!', '¡Flash fuera!', '¡Cegadora!']), 1.4);
  Sound.at('click', n.x, n.y, 600, 0.6);
}
function solidAtFlying(tx, ty) {
  const L = W.L; if (!L.inB(tx, ty)) return true; const i = L.idx(tx, ty), t = L.tile[i];
  if (t === TL.WALL || t === TL.HEDGE || (t === TL.WIN && !L.winBroken[i])) return true;
  if (t === TL.DOOR) { const d = L.doors[L.doorAt[i]]; return !(d.open || d.type === 'arch'); }
  const pi = L.prop[i]; return pi >= 0 && L.props[pi].tall;
}
function updateGrenades(dt) {
  const p = W.player;
  if (W.blindT > 0) W.blindT = Math.max(0, W.blindT - dt);
  // decide lanzar
  if (W.police.phase === 'assault' && !W.ended) {
    W.flashCD -= dt;
    const seen = W.npcs.some(n => !n.dead && !n.down && n.seesPlayer);
    W.unseenT = seen ? 0 : (W.unseenT || 0) + dt;
    // atrincherarse en un sitio también les invita a usar la cegadora
    if (!W.campAt || dist(W.campAt.x, W.campAt.y, p.x, p.y) > 90) { W.campAt = { x: p.x, y: p.y }; W.campT = 0; } else W.campT += dt;
    if (W.flashCD <= 0) {
      const cands = W.npcs.filter(n => n.type === 'swat' && !n.dead && !n.down && !n.tied && n.state === 'combat' && dist(n.x, n.y, p.x, p.y) < 400 && dist(n.x, n.y, p.x, p.y) > 110 && (n.blockedShots >= 2 || W.campT > 9 || (W.unseenT > 3 && n.lastSeen)));
      if (cands.length) {
        const n = rnd.pick(cands), tgt = n.seesPlayer || !n.lastSeen ? p : n.lastSeen;
        throwFlash(n, tgt.x + rnd.range(-30, 30), tgt.y + rnd.range(-30, 30));
        W.flashCD = rnd.range(16, 26) / Math.min(1.6, 0.8 + W.police.wave * 0.2);
      } else W.flashCD = 1.5;
    }
  }
  for (const g of W.grenades) {
    g.fuse -= dt; g.spin += dt * 12;
    if (g.z > 2 && rnd.chance(dt * 30)) part(g.x, g.y, { life: 0.4, size: 3, col: 'rgba(235,238,245,0.45)', type: 'smoke', drag: 1, h: g.z + 2 });
    if (g.z > 0 || g.vz > 0) { g.vz -= 600 * dt; g.z += g.vz * dt; if (g.z <= 0) { g.z = 0; g.vz = Math.abs(g.vz) > 80 ? -g.vz * 0.3 : 0; g.vx *= 0.6; g.vy *= 0.6; Sound.at('click', g.x, g.y, 500, 0.4); } }
    else { const f = Math.exp(-4 * dt); g.vx *= f; g.vy *= f; }
    const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt;
    if (solidAtFlying(Math.floor(nx / T), Math.floor(g.y / T))) g.vx *= -0.4; else g.x = nx;
    if (solidAtFlying(Math.floor(g.x / T), Math.floor(ny / T))) g.vy *= -0.4; else g.y = ny;
    if (g.fuse <= 0) flashBoom(g);
  }
  W.grenades = W.grenades.filter(g => g.fuse > 0);
}
function flashBoom(g) {
  const p = W.player;
  Sound.at('flashbang', g.x, g.y, 1400, 1);
  lightFlash(g.x, g.y, 420, 0.35, '#ffffff');
  for (let k = 0; k < 14; k++) part(g.x, g.y, { vx: rnd.range(-160, 160), vy: rnd.range(-160, 160), life: rnd.range(0.2, 0.5), size: rnd.range(2, 4), col: '#fff6d8', type: 'spark', h: 10 });
  for (let k = 0; k < 5; k++) part(g.x, g.y, { vx: rnd.range(-30, 30), vy: rnd.range(-30, 30), life: 2.2, size: rnd.range(20, 34), col: 'rgba(220,222,228,0.35)', type: 'smoke', drag: 0.5, h: 14 });
  const d = dist(g.x, g.y, p.x, p.y);
  if (d < 300 && losClear(p.x, p.y, g.x, g.y, false) && !p.downed) {
    const facing = Math.cos(angDiff(p.ang, Math.atan2(g.y - p.y, g.x - p.x)));
    const k = clamp(1 - d / 300, 0, 1) * 0.6 + 0.4, look = facing > 0.2 ? 1 : 0.45;
    W.blindT = Math.max(W.blindT, 3.4 * k * look); W.blindMax = W.blindT;
    Sound.muffle && Sound.muffle(clamp(k * look, 0.3, 1), 2 + 3 * k * look);
    W.shake = Math.max(W.shake, 8 * k);
    haptic(60);
    if (!W.hintsShown.flash) hint('flash', '¡Granada cegadora! Date la vuelta cuando oigas el «clic» metálico: mirando hacia otro lado te ciega mucho menos.');
  }
  // aturde a quien mire hacia ella (las de la policía no afectan a sus agentes, que van protegidos)
  const POLICE = { cop: 1, swat: 1, heavy: 1, shield: 1 };
  let stunned = 0;
  for (const n of W.npcs) {
    if (n.dead || n.down || n.tied || n.gone || n.hidden || n.carried || (!g.player && POLICE[n.type])) continue;
    const dn = dist(n.x, n.y, g.x, g.y); if (dn > (g.player ? 290 : 160) || !losClear(n.x, n.y, g.x, g.y, false)) continue;
    const look = Math.cos(angDiff(n.ang, Math.atan2(g.y - n.y, g.x - n.x))) > 0 ? 1 : 0.5;
    const st = (g.player ? 4.2 : 1.6) * (1 - dn / 400) * look * (n.type === 'heavy' ? 0.5 : 1);
    if (n.type === 'civ') { if (!W.alarm && !n.undercover) { n.state = 'cower'; n.cowerT = 20; n.path = null; n.callT = 0; } else if (n.undercover) revealAgent(n); }
    n.stunT = Math.max(n.stunT || 0, st); n.path = null; n.moving = false; n.fireT = Math.max(n.fireT || 0, st); stunned++;
    if (n.type !== 'civ') say(n, rnd.pick(['¡Aaargh, mis ojos!', '¡No veo nada!', '¡Estoy ciego!']), 1.6);
  }
  if (g.player) {
    if (stunned) { floatText(g.x, g.y - 30, stunned + ' aturdido' + (stunned > 1 ? 's' : ''), '#fff6d8'); hint('stunned', 'Los aturdidos no ven ni disparan durante unos segundos: puedes derribarlos [F] aunque te miren de frente.'); }
    makeNoise(g.x, g.y, 520, 'thermite');
    if (!W.alarm) for (const n of W.npcs) if (n.type === 'guard' && !n.down && !n.dead && n.stunT > 0) n.susp = Math.max(n.susp, 0.9);
  } else makeNoise(g.x, g.y, 500, 'shot');
}

// ---------- civiles ----------
function civPanic(n, x, y) {
  if (n.undercover && !n.down && !n.tied) { revealAgent(n); return; }
  if (n.state === 'panic' || n.state === 'flee' || n.state === 'cower' || n.tied || n.down) return;
  n.state = 'panic'; n.panicT = 0.9; n.path = null; n.ang = Math.atan2(y - n.y, x - n.x); n.callT = 0;
  say(n, rnd.pick(['¡¡Aaah!!', '¡Socorro!', '¡Un atraco!', '¡No me haga daño!']), 1.8);
  Sound.at('shout', n.x, n.y, 600, 0.35);
  hint('civ', 'Un civil te ha visto. Grita [Q] para que se tire al suelo antes de que llame a la policía, y átalo con [E].');
}
function civPerceive(n, dt) {
  const p = W.player; const kind = playerSuspicious();
  if (kind) {
    const vis = npcSeesPlayer(n);
    if (vis > 0) {
      if (kind === 'player') { n.susp += (0.5 + 1.6 * vis) * dt * W.diff.det; if (n.susp >= 1) civPanic(n, p.x, p.y); }
      else if (n.staff && n.state !== 'reported') { n.susp += 0.6 * dt; if (n.susp >= 1) { n.state = 'reported'; n.reportT = 3; say(n, '¡Seguridad! Hay alguien aquí.'); const g = nearestGuard(n.x, n.y); if (g && g.state !== 'alert') { g.susp = Math.max(g.susp, 0.6); investigate(g, p.x, p.y, 4); } } }
    } else n.susp = Math.max(0, n.susp - 0.3 * dt);
  } else n.susp = Math.max(0, n.susp - 0.3 * dt);
  for (const e of W.evidence) { if (e.ref === n) continue; if ((e.kind === 'body' || e.kind === 'tied' || e.kind === 'drill' || e.kind === 'thermite') && canSeePoint(n, e.x, e.y, 2.2, 220)) { civPanic(n, e.x, e.y); break; } }
}
function nearestGuard(x, y) { let b = null, bd = 1e9; for (const n of W.npcs) if (n.type === 'guard' && !n.down && !n.dead && !n.tied) { const d = dist(x, y, n.x, n.y); if (d < bd) { bd = d; b = n; } } return b; }
function updateCiv(n, dt) {
  n.percT -= dt;
  if (n.percT <= 0 && !W.alarm && ['wander', 'reported'].includes(n.state)) { n.percT = 0.12; collectEvidenceIfStale(); civPerceive(n, 0.12); }
  switch (n.state) {
    case 'wander': case 'reported': {
      if (n.state === 'reported') { n.reportT -= dt; if (n.reportT <= 0) n.state = 'wander'; }
      if (n.waitT > 0) { n.waitT -= dt; n.moving = false; if (n.undercover) { const p = W.player; if (dist(n.x, n.y, p.x, p.y) < 280 && losClear(n.x, n.y, p.x, p.y)) n.ang += angDiff(n.ang, Math.atan2(p.y - n.y, p.x - n.x)) * Math.min(1, dt * 2); } break; }
      if (!n.path) { const pt = rnd.pick(n.points); if (!setPath(n, pt.x + rnd.range(-20, 20), pt.y + rnd.range(-20, 20))) n.waitT = 1; }
      if (n.path && followPath(n, dt, n.speed)) { n.path = null; n.waitT = rnd.range(2, 7); }
      break;
    }
    case 'panic': {
      n.moving = false; n.panicT -= dt;
      if (n.panicT <= 0) { n.state = 'flee'; n.callT = 0; const ex = W.L.frontDoor; setPath(n, ex.x + rnd.range(-200, 200), (W.L.roadTop + 1) * T); }
      break;
    }
    case 'flee': {
      const fast = W.alarm ? 1.9 : 1.3;
      if (n.path) followPath(n, dt, n.speed * fast); else n.moving = false;
      if (!W.alarm) {
        if (W.ecmT > 0) { n.callT = Math.max(0, n.callT - dt); }
        else { n.callT += dt; if (n.callT > 0.5 && !n.callSaid) { n.callSaid = true; say(n, '¿Policía? ¡Están robando!', 2.5); } if (n.callT >= 4.5) triggerAlarm('Un civil llamó a la policía', n); }
      } else if (!n.path || n.pi >= (n.path?.length || 0)) { if (n.y > W.L.roadTop * T - 10 || !inBuilding(n.x, n.y)) { n.gone = true; } else { n.state = 'cower'; n.cowerT = 999; } }
      break;
    }
    case 'cower': {
      n.moving = false; if (!W.alarm) { n.cowerT -= dt; if (n.cowerT <= 0) { n.state = 'panic'; n.panicT = 0.6; say(n, '¡Voy a por ayuda!'); } }
      break;
    }
    case 'tied': n.moving = false; break;
  }
}

// ---------- alarma y policía ----------
function triggerAlarm(reason, src) {
  if (W.alarm || W.demo || W.ended) return;
  W.alarm = true; W.alarmReason = reason; W.alarmT = W.t; haptic([70, 60, 140]);
  const conductor = (W.loadout.assets || []).includes('conductor') ? 1.5 : 1;
  const arrive = W.tg.police * W.diff.police * conductor * (W.has('alerta') ? 0.6 : 1) * (W.tipped ? 0.65 : 1);
  W.police = { phase: 'waiting', arriveT: arrive, wave: 0, t: 0, spawnT: 0 };
  banner('¡ALARMA!', reason, '#ff3b4e', 4);
  Sound.play('alarm', 1); W.loops.alarm.set(0.05);
  Sound.music.set(2);
  const p = W.player;
  for (const n of W.npcs) {
    if (n.down || n.dead || n.tied) continue;
    if (n.type === 'civ') { if (n.state !== 'cower') { n.state = 'flee'; n.panicT = 0; const ex = W.L.frontDoor; setPath(n, ex.x + rnd.range(-250, 250), (W.L.roadTop + 4) * T); } }
    else { n.state = 'combat'; n.lastSeen = { x: p.x, y: p.y }; n.path = null; n.pathT = 9; n.speed = Math.max(n.speed, 105); n.pager = null; }
  }
  for (const n of W.npcs) if (n.pager) n.pager = null;
  hint('loud', 'Modo ruidoso: asegura el botín y vuelve a la furgoneta antes de que la policía te rodee.');
}
function updatePolice(dt) {
  const P = W.police; if (P.phase === 'none') return;
  if (P.phase === 'waiting') { P.arriveT -= dt; if (P.arriveT <= 0) { P.phase = 'assault'; P.wave = 1; P.t = 70; P.spawnT = 0; banner('ASALTO POLICIAL', 'Oleada 1 · ¡Aguanta!', '#3b8cff', 3); W.loops.siren.set(0.06); } return; }
  P.t -= dt;
  if (P.phase === 'assault') {
    P.spawnT -= dt;
    const alive = W.npcs.filter(n => (n.type === 'cop' || n.type === 'swat' || n.type === 'heavy' || n.type === 'shield') && !n.dead && !n.down && !n.patrolCop).length;
    const max = Math.min(5 + P.wave * 3, 22);
    if (P.spawnT <= 0 && alive < max) {
      P.spawnT = Math.max(0.5, 2.3 - P.wave * 0.25);
      const roll = rnd();
      const type = P.wave === 1 ? (roll < 0.8 ? 'cop' : 'swat') : P.wave === 2 ? (roll < 0.42 ? 'cop' : roll < 0.78 ? 'swat' : roll < 0.9 ? 'shield' : 'heavy') : (roll < 0.25 ? 'cop' : roll < 0.62 ? 'swat' : roll < 0.8 ? 'shield' : 'heavy');
      const pts = W.L.policeSpawns.concat(P.wave >= 2 ? W.L.policeSpawnsBack : []).filter(s => dist(s.x, s.y, W.player.x, W.player.y) > 260);
      const s = rnd.pick(pts.length ? pts : W.L.policeSpawns);
      const n = spawnNPC(type, s.x + rnd.range(-20, 20), s.y + rnd.range(-20, 20), {}); n.state = 'combat'; n.lastSeen = { x: W.player.x, y: W.player.y }; n.pathT = 9;
    }
    if (P.t <= 0) { P.phase = 'break'; P.t = 22; banner('PAUSA EN EL ASALTO', '¡Aprovecha para mover el botín!', '#f2c14e', 3); }
  } else if (P.phase === 'break') {
    if (P.t <= 0) { P.phase = 'assault'; P.wave++; P.t = 70 + P.wave * 10; banner('ASALTO POLICIAL', 'Oleada ' + P.wave, '#3b8cff', 3); }
  }
}

// ---------- abatir / noquear ----------
function npcDown(n, how) {
  if (n.down || n.dead) return;
  const stealth = !W.alarm;
  if (n.type === 'dog' && how === 'shot') { dogFlee(n); return; }
  n.path = null; n.moving = false; n.state = 'down'; n.susp = 0; n.stunT = 0;
  if (n.type === 'dog') { n.down = true; W.stats.kos++; floatText(n.x, n.y - 20, 'Dormido', '#9fe6ff'); return; }
  if (n.type === 'civ' && n.undercover) { n.down = true; n.dead = how === 'shot'; if (how === 'shot') W.stats.kills++; else W.stats.kos++; floatText(n.x, n.y - 24, 'Era policía de paisano', '#3b8cff'); return; }
  if (n.type === 'civ') { n.down = true; W.stats.civHurt++; W.civPenalty = (W.civPenalty || 0) + 1; floatText(n.x, n.y - 20, '-' + fmt$(Math.round(2500 * W.tg.lootMult)), '#ff6b6b'); if (stealth) triggerAlarm('Has herido a un civil'); return; }
  if (how === 'shot') W.stats.kills++; else W.stats.kos++;
  if (stealth && n.type === 'guard') { n.down = true; n.pager = { delay: 2.2, t: 12, active: false, answered: false }; if (n === W.operator) msg('Operador de cámaras neutralizado: las cámaras ya no pueden avisar', '#6fdc8c', 5); }
  else { n.dead = true; n.down = true; if (n.type !== 'guard' && rnd.chance(0.75)) W.pickups.push({ x: n.x + rnd.range(-6, 6), y: n.y + rnd.range(-6, 6), kind: 'ammo', t: 40 }); }
  if (n.type === 'guard' && stealth) hint('pager', 'Al neutralizar a un guardia en sigilo suena su buscapersonas: mantén [E] sobre él para responder. Luego escóndelo.');
}

// ---------- balística con altura ----------
// los muros y muebles altos paran las balas; los bajos (mostradores, mesas...) solo si la bala pasa por debajo de su altura
const PROP_HT = { shelf: 56, register: 34, counter: 34, case: 30, bench: 14, slot: 54, desk: 28, table: 28, sofa: 22, cabinet: 58, locker: 66, server: 76, monitors: 32, fridge: 62, vending: 66, crate: 30, artcrate: 46, pedestal: 34, dumpster: 36, safe: 44, car: 34, worktable: 28, bush: 26, pile: 24, cashpile: 24, goldpile: 24, jewelpile: 24, chippile: 24, tree: 0, plant: 20, painting: 0, depbox: 0, fuse: 0, search: 0, special: 0 };
function propHeight(p) { return p.tall ? 999 : (PROP_HT[p.kind] ?? 26); }
const WIN_LO = 28, WIN_HI = 70, CEIL_H = 88, DOOR_H = 66;
function breakWindow(tx, ty, quiet) {
  const L = W.L, i = L.idx(tx, ty); if (L.tile[i] !== TL.WIN || L.winBroken[i]) return false;
  L.winBroken[i] = quiet ? 2 : 1; W.winVer++; (W.brokenWins = W.brokenWins || []).push({ x: (tx + 0.5) * T, y: (ty + 0.5) * T, tx, ty });
  const x = (tx + 0.5) * T, y = (ty + 0.5) * T;
  if (!quiet) {
    Sound.at('glass', x, y, 800, 1); makeNoise(x, y, 340, 'glass');
    for (let k = 0; k < 16; k++) part(x + rnd.range(-12, 12), y + rnd.range(-12, 12), { vx: rnd.range(-110, 110), vy: rnd.range(-110, 110), life: 0.8, size: 2.5, col: '#cfeaff', type: 'spark', drag: 3, h: rnd.range(30, 66) });
  } else Sound.at('click', x, y, 300, 0.6);
  return true;
}
function brokenWindowAt(tx, ty) { const L = W.L; return L.inB(tx, ty) && L.tile[L.idx(tx, ty)] === TL.WIN && L.winBroken[L.idx(tx, ty)] > 0; }
// devuelve { t, kind, nx, ny, h }: distancia al impacto, qué se golpeó y la normal de la superficie
function shotRay(ox, oy, h0, slope, dx, dy, maxD, dry) {
  const L = W.L;
  const tFloor = slope < -1e-4 ? -h0 / slope : Infinity, tCeil = slope > 1e-4 && inBuilding(ox, oy) ? (CEIL_H - h0) / slope : Infinity;
  const end = Math.min(maxD, tFloor, tCeil), endKind = end === tFloor ? 'floor' : end === tCeil ? 'ceil' : 'max';
  let tx = Math.floor(ox / T), ty = Math.floor(oy / T);
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
  const tdx = dx !== 0 ? Math.abs(T / dx) : Infinity, tdy = dy !== 0 ? Math.abs(T / dy) : Infinity;
  let tmx = dx !== 0 ? ((dx > 0 ? (tx + 1) * T - ox : ox - tx * T) / Math.abs(dx)) : Infinity;
  let tmy = dy !== 0 ? ((dy > 0 ? (ty + 1) * T - oy : oy - ty * T) / Math.abs(dy)) : Infinity;
  const res = (t, kind, nx, ny) => ({ t, kind, nx, ny, h: h0 + slope * t, tx, ty });
  for (let guard = 0; guard < 260; guard++) {
    let t, nx = 0, ny = 0;
    if (tmx < tmy) { t = tmx; tmx += tdx; tx += stepX; nx = -stepX; } else { t = tmy; tmy += tdy; ty += stepY; ny = -stepY; }
    if (t >= end) return res(end, endKind, 0, 0);
    if (!L.inB(tx, ty)) return res(t, 'wall', nx, ny);
    const i = L.idx(tx, ty), tl = L.tile[i], h = h0 + slope * t, tOut = Math.min(tmx, tmy, end), hOut = h0 + slope * tOut;
    if (tl === TL.WALL || tl === TL.HEDGE) return res(t, 'wall', nx, ny);
    if (tl === TL.WIN) {
      if (h < WIN_LO || h > WIN_HI) return res(t, 'wall', nx, ny);
      if (!L.winBroken[i]) { if (dry) return res(t, 'win', nx, ny); breakWindow(tx, ty); } // la bala atraviesa el cristal y lo rompe
      continue;
    }
    if (tl === TL.DOOR) { const d = L.doors[L.doorAt[i]]; if (h > DOOR_H || !(d.open || d.type === 'arch')) return res(t, h > DOOR_H ? 'wall' : 'door', nx, ny); continue; }
    const pi = L.prop[i];
    if (pi >= 0) {
      const ph = propHeight(L.props[pi]);
      if (h < ph) return res(t, 'prop', nx, ny);
      if (hOut < ph) { const th = clamp((ph - h0) / slope, t, tOut); const r = res(th, 'prop', 0, 0); r.top = true; return r; }
    }
  }
  return res(end, endKind, 0, 0);
}
function bulletImpact(x, y, r) {
  // agujero de bala y chispas a la altura del impacto (en 1.ª persona se ven en la pared)
  if (r.kind === 'max') return;
  const top = r.kind === 'floor' || r.top, ceil = r.kind === 'ceil';
  W.impacts.push({ x, y, h: top ? (r.kind === 'floor' ? 0.4 : r.h + 0.4) : ceil ? CEIL_H - 0.4 : r.h, nx: r.nx, ny: r.ny, up: top ? 1 : ceil ? -1 : 0, t: 40 });
  if (W.impacts.length > 70) W.impacts.shift();
  for (let k = 0; k < 4; k++) { const a = rnd.range(0, TAU), s = rnd.range(60, 180); part(x, y, { vx: Math.cos(a) * s + r.nx * 80, vy: Math.sin(a) * s + r.ny * 80, life: rnd.range(0.15, 0.35), size: 2, col: '#ffd27a', type: 'spark', drag: 4, h: r.h }); }
  part(x, y, { life: 0.5, size: 5, col: 'rgba(180,180,180,0.4)', type: 'smoke', drag: 1, h: r.h });
}
// zona del cuerpo que alcanza una bala a esa altura (la cabeza es más estrecha)
function hitZone(n, hh, ox, oy, dx, dy) {
  if (n.type === 'dog') return hh >= 2 && hh <= 30 ? (hh > 22 ? 'head' : 'body') : null;
  const S = n.type === 'heavy' ? 1.12 : 1;
  if (hh > 71 * S || hh < 0) return null;
  if (hh >= 54 * S) return rayCircle(ox, oy, dx, dy, n.x, n.y, 7.5) >= 0 ? 'head' : null;
  return hh < 25 * S ? 'legs' : 'body';
}

// ---------- proyectiles de jugador ----------
function playerFire() {
  const p = W.player, w = p.weapon;
  if (p.reloadT > 0 || p.fireT > 0 || p.carry) return;
  if (p.ammo <= 0) { Sound.play('empty'); p.fireT = 0.25; startReload(); return; }
  p.ammo--; p.fireT = w.rate; W.stats.shots++;
  const a0 = p.ang, mx = p.x + Math.cos(a0) * 22, my = p.y + Math.sin(a0) * 22;
  const moving = Math.hypot(p.vx, p.vy) > 30;
  const spr = w.spread * (moving ? 1.6 : 1) * (p.crouch ? 0.6 : 1);
  p.flashT = 0.06;
  const quiet = p.silenced;
  Sound.play(quiet ? 'silenced' : w.sfx, 0.9);
  W.shake = Math.max(W.shake, quiet ? 1 : w.shake);
  if (!quiet) lightFlash(mx, my, 140, 0.07);
  // altura del disparo: en primera persona sale de los ojos y sigue la inclinación de la mira;
  // en la vista cenital va recto a la altura del pecho (por encima de los mostradores)
  const FPV = typeof fpOn === 'function' && fpOn();
  const h0 = FPV ? FP.st.eye - 3 : 46;
  let slope = FPV ? Math.tan(FP.st.pitch) : 0;
  if (FPV && Input.touchMode && W.aimLock) { const t = W.aimLock, d = Math.max(30, dist(p.x, p.y, t.x, t.y)); slope = ((t.type ? (t.type === 'dog' ? 16 : 42 * (t.type === 'heavy' ? 1.12 : 1)) : CEIL_H - 14) - h0) / d; }
  const hs = h0 + slope * 22;
  for (let k = 0; k < w.pellets; k++) {
    const a = a0 + rnd.range(-1, 1) * spr; const dx = Math.cos(a), dy = Math.sin(a);
    const sl = slope + (FPV ? rnd.range(-1, 1) * spr * 0.5 : 0);
    const r = shotRay(mx, my, hs, sl, dx, dy, 1000);
    let best = null, bt = r.t, zone = 'body';
    for (const n of W.npcs) {
      if (n.dead || n.gone || n.carried || n.hidden || n.down || n.tied || (n.type === 'civ' && n.state === 'cower') || (n.type === 'dog' && n.state === 'flee')) continue;
      const t = rayCircle(mx, my, dx, dy, n.x, n.y, n.r + 1); if (t < 0 || t >= bt) continue;
      const z = FPV ? hitZone(n, hs + sl * t, mx, my, dx, dy) : 'body'; if (!z) continue;
      bt = t; best = n; zone = z;
    }
    let camHit = null;
    for (const c of W.cams) { if (c.dead) continue; const t = rayCircle(mx, my, dx, dy, c.x, c.y, 8); if (t >= 0 && t < bt) { const hh = hs + sl * t; if (FPV && (hh < CEIL_H - 26 || hh > CEIL_H - 2)) continue; bt = t; camHit = c; best = null; } }
    W.tracers.push({ x0: mx, y0: my, x1: mx + dx * bt, y1: my + dy * bt, h0: hs, h1: hs + sl * bt, t: 0.06, col: '255,240,190' });
    if (best && best.type === 'dog') { dogFlee(best); W.hitmark = { t: 0.15 }; }
    else if (best && shieldBlocks(best, mx, my)) {
      sparks(best.x + Math.cos(best.ang) * 12, best.y + Math.sin(best.ang) * 12, 6, '#e8f4ff', 180); W.particles.slice(-6).forEach(q => q.h = hs + sl * bt);
      Sound.at('shieldHit', best.x, best.y, 700, 0.8); W.hitmark = { t: 0.12, shield: true };
      if (!best.state || best.state !== 'combat') { best.state = 'combat'; best.lastSeen = { x: p.x, y: p.y }; }
      W.shieldHits = (W.shieldHits || 0) + 1; if (W.shieldHits === 4) hint('shield', 'Los escudos paran las balas de frente: rodéalos, dispara a los costados o lánzales una cegadora [6] para que bajen la guardia.');
    }
    else if (best) {
      const sneak = !W.alarm && best.state !== 'combat';
      const helmet = best.type === 'swat' || best.type === 'heavy';
      const zm = zone === 'head' ? (helmet ? 1.6 : 2.6) : zone === 'legs' ? 0.7 : 1;
      let dmg = w.dmg * zm * (sneak ? 3 : 1) * lerp(1, 0.6, clamp(bt / 900, 0, 1));
      best.hp -= dmg; best.hitT = zone === 'head' ? 0.3 : 0.14;
      sparks(best.x - dx * 6, best.y - dy * 6, 5, zone === 'head' && helmet ? '#fff2c0' : '#c0303a', 150);
      W.particles.slice(-5).forEach(q => q.h = hs + sl * bt);
      // empuje: el impacto desplaza (y si cae, el cuerpo sale despedido en la dirección del disparo)
      const kb = Math.min(60, dmg * 1.2) * (best.type === 'heavy' ? 0.4 : 1);
      best.kvx = (best.kvx || 0) + dx * kb; best.kvy = (best.kvy || 0) + dy * kb;
      if (best.type !== 'civ' && !best.down && best.state !== 'combat' && W.alarm) { best.state = 'combat'; best.lastSeen = { x: p.x, y: p.y }; }
      if (best.hp <= 0) {
        npcDown(best, 'shot'); best.ang = Math.atan2(dy, dx); const fk = Math.min(220, 80 + dmg * 2.2); best.kvx = dx * fk; best.kvy = dy * fk;
        W.hitmark = { t: 0.25, kill: true, head: zone === 'head' }; Sound.play('takedown', 0.4); if (zone === 'head') floatText(best.x, best.y - 30, '¡En la cabeza!', '#f2c14e');
      }
      else { W.hitmark = { t: 0.15, head: zone === 'head' }; if (!W.alarm && best.type === 'guard') guardAlert(best, p.x, p.y, 'player'); if (best.type === 'civ') civPanic(best, p.x, p.y); }
    } else if (camHit) { camHit.dead = true; sparks(camHit.x, camHit.y, 12, '#9fe6ff', 200); Sound.at('glass', camHit.x, camHit.y, 600, 0.5); makeNoise(camHit.x, camHit.y, 160, 'glass'); W.hitmark = { t: 0.15 }; }
    else bulletImpact(mx + dx * bt, my + dy * bt, r);
    if (!best && !camHit && r.kind === 'prop' && FPV && p.crouch && bt < 40) hint('coverShoot', 'Agachado tras un mueble, tus balas dan en él: levántate [C] para disparar por encima.');
  }
  // casquillo
  part(p.x + Math.cos(a0 + 1.6) * 8, p.y + Math.sin(a0 + 1.6) * 8, { vx: Math.cos(a0 + 1.6) * 120 + rnd.range(-30, 30), vy: Math.sin(a0 + 1.6) * 120, life: 0.6, size: 2, col: '#d9b45a', type: 'shell', drag: 5, vr: 20 });
  makeNoise(p.x, p.y, quiet ? 90 : w.noise, quiet ? 'silenced' : 'gun');
  if (!quiet && !W.alarm) triggerAlarm('Has disparado sin silenciador');
  if (p.ammo === 0 && p.reserve > 0) startReload();
}
function startReload() { const p = W.player; if (p.reloadT > 0 || p.ammo >= p.weapon.mag || p.reserve <= 0) return; p.reloadT = p.weapon.reload; Sound.play('reload', 0.7); }

// ---------- bolsas ----------
function makeBag(type, value, extra = {}) { const lt = LOOT_TYPES[type] || LOOT_TYPES.dinero; return { type, value, weight: extra.weight ?? lt.weight, cases: extra.cases || 0, special: !!extra.special, name: extra.name }; }
function throwBag(power = 1) {
  const p = W.player; if (!p.bag) return;
  const b = p.bag; p.bag = null;
  const str = 1 + 0.12 * (W.profile.up.atleta || 0);
  const sp = 430 * str * power / Math.sqrt(b.weight);
  const ob = { ...b, x: p.x + Math.cos(p.ang) * 14, y: p.y + Math.sin(p.ang) * 14, vx: Math.cos(p.ang) * sp + p.vx * 0.4, vy: Math.sin(p.ang) * sp + p.vy * 0.4, z: 8, vz: 170 * power, flying: true, rot: 0 };
  W.bags.push(ob); Sound.play('throw', 0.6);
  hint('throw', 'Puedes lanzar bolsas [G] por encima de mostradores y desde lejos hasta la furgoneta.');
}
function updateBags(dt) {
  const vz = W.L.vanZone;
  for (let i = W.bags.length - 1; i >= 0; i--) {
    const b = W.bags[i];
    if (b.flying) {
      b.vz -= 620 * dt; b.z += b.vz * dt; b.rot += dt * 8;
      if (b.z <= 0) { b.z = 0; b.vz = -b.vz * 0.25; if (Math.abs(b.vz) < 40) { b.vz = 0; } Sound.at('thud', b.x, b.y, 300, 0.5); makeNoise(b.x, b.y, 50, 'step'); }
      const fr = b.z > 0 ? 0.2 : 4;
      b.vx *= Math.exp(-fr * dt); b.vy *= Math.exp(-fr * dt);
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt;
      const [tx, ty] = tileOf(nx, b.y); if (solidAt(tx, ty) && !(b.z > 14 && lowPropAt(tx, ty))) { b.vx *= -0.35; } else b.x = nx;
      const [tx2, ty2] = tileOf(b.x, ny); if (solidAt(tx2, ty2) && !(b.z > 14 && lowPropAt(tx2, ty2))) { b.vy *= -0.35; } else b.y = ny;
      if (b.z <= 0 && Math.hypot(b.vx, b.vy) < 12) { b.flying = false; b.vx = b.vy = 0; }
    }
    if (b.x > vz.x0 && b.x < vz.x1 && b.y > vz.y0 && b.y < vz.y1 && b.z < 30) { secureBag(b); W.bags.splice(i, 1); }
  }
}
function lowPropAt(tx, ty) { const L = W.L; if (!L.inB(tx, ty)) return false; const p = L.prop[L.idx(tx, ty)]; return p >= 0 && !L.props[p].tall && L.tile[L.idx(tx, ty)] !== TL.WALL; }
function secureBag(b) {
  W.secured += b.value; W.securedBags++;
  if (b.special) { W.specialSecured = true; banner('¡OBJETIVO ESPECIAL ASEGURADO!', b.name, '#3be1ff', 3); }
  floatText((W.L.van.x0 + W.L.van.x1) / 2, W.L.van.y0 - 10, '+' + fmt$(b.value), LOOT_TYPES[b.type]?.color || '#6fdc8c');
  Sound.play('secure', 0.8);
  for (let k = 0; k < 14; k++) part((W.L.van.x0 + W.L.van.x1) / 2 + rnd.range(-30, 30), (W.L.van.y0 + W.L.van.y1) / 2, { vx: rnd.range(-60, 60), vy: rnd.range(-140, -40), life: 1.2, size: 4, col: '#6fdc8c', type: 'bill', drag: 1.5, g: 120, vr: rnd.range(-6, 6) });
  if (W.secured >= W.L.minTake && !W.minReached) { W.minReached = true; banner('OBJETIVO CUMPLIDO', 'Ya puedes escapar… o arriesgarte por más', '#6fdc8c', 3.5); }
}

// ---------- cuerpos ----------
function pickBody(n) { const p = W.player; p.carry = n; n.carried = true; Sound.play('thud', 0.5); hint('body', 'Llévalo a una taquilla o un contenedor (la guía te marca el más cercano) y pulsa [E]. Con [G] lo sueltas.'); }
function dropBody() { const p = W.player, n = p.carry; if (!n) return; p.carry = null; n.carried = false; n.kvx = n.kvy = 0; n.x = p.x + Math.cos(p.ang) * 16; n.y = p.y + Math.sin(p.ang) * 16; collideCircle(n, true); n.ang = p.ang; Sound.play('thud', 0.5); }

// ---------- equipamiento ----------
function useHacker() { const p = W.player; if (p.hackerUses <= 0) return; p.hackerUses--; W.camsLoopT = 20; msg('Hacker: cámaras en bucle durante 20 s', '#3be1ff'); Sound.play('beep'); }
function useECM() { const p = W.player; if (p.ecm <= 0) return; p.ecm--; W.ecmT = 15; msg('ECM activado: cámaras y móviles bloqueados 15 s', '#3be1ff'); Sound.play('radio'); }
function useSmoke(x, y) { const p = W.player; if (p.smoke <= 0) return; p.smoke--; const d = Math.min(260, dist(p.x, p.y, x, y)); const a = p.ang; W.smokes.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d, r: 110, t: 12 }); Sound.play('smoke', 0.8); }
function useMedkit() { const p = W.player; if (p.medkits <= 0 || p.hp >= p.maxHp) return; p.medkits--; p.hp = p.maxHp; msg('Salud restaurada', '#6fdc8c'); Sound.play('uiok'); }
function throwCoin(x, y) { const p = W.player; if (p.coins <= 0) return; p.coins--; const d = Math.min(300, dist(p.x, p.y, x, y)); const a = Math.atan2(y - p.y, x - p.x); W.coins.push({ x: p.x, y: p.y, ox: p.x, oy: p.y, tx: p.x + Math.cos(a) * d, ty: p.y + Math.sin(a) * d, t: 0, dur: 0.45 + d / 900 }); Sound.play('throw', 0.4); }
function cutPower() { if (W.fuseUsed) return; W.fuseUsed = true; W.power = false; W.powerT = W.has('apagon') ? 70 : 38; if (!W.lightOff) W.lightOff = buildLightCanvas(W.L, false); computeLightGrid(W.L, W.L.light, false); msg('Apagón: luces, cámaras y láseres fuera de servicio', '#f2c14e', 5); Sound.play('thud', 1); banner('APAGÓN', fmtTime(W.powerT) + ' de oscuridad', '#f2c14e', 2.2);
  const g = nearestGuard(W.L.fuse.x, W.L.fuse.y); if (g && !W.alarm) investigate(g, W.L.fuse.x, W.L.fuse.y, 6);
}

// ================= enemigos especiales =================
const GUARD_NAMES = ['Martínez', 'Ruiz', 'Navarro', 'Ortega', 'Serrano', 'Molina', 'Castro', 'Rubio', 'Vidal', 'Prieto', 'Gil', 'Herrera', 'Ibáñez', 'Lozano'];
function spawnSpecials(R) {
  const L = W.L, tg = W.tg, extra = W.diff.guards >= 1 ? 1 : 0;
  // perros guardianes: patrullan por zonas restringidas (o por todo el edificio de noche)
  let nd = ({ banco: 1, casino: 1, museo: 2, reserva: 2 })[tg.id] || 0;
  if (nd && tg.id === 'banco' && !L.night && R.chance(0.5)) nd = 0;
  if (nd) nd += W.diff.guards >= 3 ? 1 : 0;
  const rooms = L.rooms.filter(r => r.role !== 'boveda' && r.w >= 3 && r.h >= 3 && (L.night || !r.pub));
  for (let k = 0; k < nd && rooms.length; k++) {
    const route = []; for (let j = 0; j < 4; j++) { const p = L.randFree(R.pick(rooms)); route.push({ x: p.x, y: p.y, wait: R.range(1.5, 4) }); }
    spawnNPC('dog', route[0].x, route[0].y, { route });
  }
  // agentes de paisano entre los clientes
  const na = ({ joyeria: R.chance(0.3) ? 1 : 0, banco: R.chance(0.7) ? 1 : 0, casino: 1, reserva: 1 })[tg.id] || 0;
  const civs = W.npcs.filter(n => n.type === 'civ' && !n.staff && !n.manager && !n.outside);
  for (let k = 0; k < Math.min(civs.length - 1, na + (na ? extra : 0)); k++) { const c = civs.splice(R.int(0, civs.length - 1), 1)[0]; c.undercover = true; }
  for (const n of W.npcs) if (n.type === 'guard') n.name = R.pick(GUARD_NAMES);
}
// ---------- perros ----------
function dogSense(n) {
  const p = W.player; if (p.downed || !playerSuspicious()) return 0;
  if (!W.alarm && inVanZone(p.x, p.y)) return 0;
  const d = dist(n.x, n.y, p.x, p.y), R = (p.crouch ? 62 : 105) * (p.sprint ? 1.35 : 1);
  if (d < R && losClear(n.x, n.y, p.x, p.y, false)) return 1 - (d / R) * 0.5; // el olfato no depende de la luz ni de hacia dónde mire
  const v = npcSeesPlayer(n); return v > 0 ? v * 0.8 : 0;
}
function dogResume(n) { n.state = n.route.length ? 'patrol' : 'idle'; n.path = null; n.susp = Math.min(n.susp, 0.2); }
function updateDog(n, dt) {
  const p = W.player;
  n.biteT = (n.biteT || 0) - dt; n.barkCD = (n.barkCD || 0) - dt;
  if (n.state === 'flee') { if (!n.path || followPath(n, dt, 175)) n.gone = true; return; }
  if (W.alarm && n.state !== 'combat') { n.state = 'combat'; n.path = null; }
  if (n.state === 'combat') {
    const d = dist(n.x, n.y, p.x, p.y); n.pathT += dt; n.aimLock = false;
    if (d > 20) { if (!n.path || n.pathT > 0.5) { setPath(n, p.x, p.y); n.pathT = 0; } followPath(n, dt, 158); }
    else { n.moving = false; n.ang = Math.atan2(p.y - n.y, p.x - n.x); }
    if (d < 27 && n.biteT <= 0 && !p.downed) { n.biteT = 0.85; hurtPlayer(9 * W.diff.dmg, n); Sound.at('bite', n.x, n.y, 400, 1); }
    if (n.barkCD <= 0) { n.barkCD = rnd.range(1.2, 2.2); Sound.at('bark', n.x, n.y, 900, 0.7); }
    return;
  }
  n.percT -= dt;
  if (n.percT <= 0) {
    n.percT = 0.1;
    const s = dogSense(n); n.seesPlayer = s > 0;
    if (s > 0) { n.susp = Math.min(1.3, n.susp + (0.9 + 2.2 * s) * 0.1 * W.diff.det * (1 - 0.08 * (W.profile.up.sigilo || 0))); n.lastSeen = { x: p.x, y: p.y }; n.lostT = 0; }
    else { n.susp = Math.max(0, n.susp - 0.015); n.lostT = (n.lostT || 0) + 0.1; }
    // también olfatea cuerpos y rehenes cercanos
    if (n.state !== 'bark') { collectEvidenceIfStale(); for (const e of W.evidence) if ((e.kind === 'body' || e.kind === 'tied') && e.ref !== n && dist(n.x, n.y, e.x, e.y) < 90 && losClear(n.x, n.y, e.x, e.y, false)) { n.state = 'bark'; n.barkT = 0; n.lastSeen = { x: e.x, y: e.y }; n.bodyBark = true; n.lostT = 0; break; } }
  }
  if (n.state !== 'bark' && n.susp >= 1) { n.state = 'bark'; n.barkT = 0; n.path = null; n.bodyBark = false; say(n, '¡GUAU! ¡GUAU!', 1.6); hint('dog', '¡Un perro te ha olido! Sus ladridos atraen a los guardias: aléjate, distráelo con una moneda [X] o duérmelo por la espalda [F].'); }
  else if (n.state !== 'bark' && n.state !== 'growl' && n.state !== 'distract' && n.susp > 0.25) { n.state = 'growl'; n.path = null; Sound.at('growl', n.x, n.y, 500, 0.9); say(n, '*Grrr...*', 1.5); if (!W.hintsShown.dogNear) hint('dogNear', 'Un perro gruñe: huele a los intrusos aunque estés a oscuras o a su espalda. Mantén la distancia o agáchate.'); }
  switch (n.state) {
    case 'patrol': {
      if (n.waitT > 0) { n.waitT -= dt; n.moving = false; n.lookT += dt; n.ang = n.wAng + Math.sin(n.lookT * 2.2) * 0.7; if (n.waitT <= 0) { n.ri = (n.ri + 1) % n.route.length; n.path = null; } break; }
      if (!n.path) { const r = n.route[n.ri]; if (!setPath(n, r.x, r.y)) { n.ri = (n.ri + 1) % n.route.length; n.waitT = 1; n.wAng = n.ang; } }
      if (n.path && followPath(n, dt, n.speed)) { const r = n.route[n.ri]; n.waitT = r.wait; n.wAng = n.ang; n.lookT = 0; n.path = null; }
      break;
    }
    case 'growl': { n.moving = false; if (n.lastSeen) n.ang += angDiff(n.ang, Math.atan2(n.lastSeen.y - n.y, n.lastSeen.x - n.x)) * Math.min(1, dt * 6); if (n.susp <= 0.08) dogResume(n); break; }
    case 'distract': {
      if (n.path && !followPath(n, dt, n.speed * 1.6)) break;
      n.path = null; n.moving = false; n.investT -= dt; n.lookT += dt; n.ang += Math.sin(n.lookT * 3) * dt * 3;
      if (n.investT <= 0) dogResume(n);
      break;
    }
    case 'bark': {
      n.barkT += dt;
      if (n.barkCD <= 0) { n.barkCD = 0.75; Sound.at('bark', n.x, n.y, 1000, 1); makeNoise(n.x, n.y, 430, 'dog'); if (rnd.chance(0.3)) say(n, '¡GUAU!', 0.8); }
      if (n.lastSeen) {
        const dl = dist(n.x, n.y, n.lastSeen.x, n.lastSeen.y); n.pathT += dt;
        if (dl > 58) { if (!n.path || n.pathT > 0.6) { setPath(n, n.lastSeen.x, n.lastSeen.y); n.pathT = 0; } followPath(n, dt, n.speed * 1.7); } else n.moving = false;
        n.ang += angDiff(n.ang, Math.atan2(n.lastSeen.y - n.y, n.lastSeen.x - n.x)) * Math.min(1, dt * 8);
      }
      if (!n.bodyBark && n.seesPlayer && n.barkT > 10) triggerAlarm('Los ladridos de un perro alertaron a seguridad', n);
      if (n.lostT > (n.bodyBark ? 9 : 6)) { n.susp = 0.3; say(n, '*olfatea*', 1.4); dogResume(n); }
      break;
    }
    default: n.moving = false;
  }
}
function dogFlee(n) {
  if (n.state === 'flee') return;
  n.state = 'flee'; n.susp = 0; Sound.at('yelp', n.x, n.y, 800, 1); say(n, '¡Caiii!', 1.2);
  const fd = W.L.frontDoor; if (!setPath(n, fd.x + rnd.range(-120, 120), (W.L.roadTop + 2) * T)) n.gone = true;
  if (!W.alarm) makeNoise(n.x, n.y, 300, 'glass');
  floatText(n.x, n.y - 24, 'Huye asustado', '#f2c14e');
  hint('dogShot', 'Los perros huyen al recibir un disparo, pero el aullido atrae a los guardias.');
}
// ---------- agentes de paisano ----------
function revealAgent(n) {
  const p = W.player;
  n.type = 'guard'; n.undercover = false; n.agent = true; n.hp = n.maxHp = 95 * W.diff.hp; n.dmg = 8; n.rate = 0.7; n.spread = 0.13; n.speed = 110; n.canUnlock = true;
  n.route = []; n.post = false; n.points = []; n.homeX = n.x; n.homeY = n.y; n.path = null; n.markT = Math.max(n.markT, 10); n.name = 'el agente';
  if (W.alarm) { n.state = 'combat'; n.lastSeen = { x: p.x, y: p.y }; n.pathT = 9; }
  else { n.state = 'idle'; guardAlert(n, p.x, p.y, 'agent'); n.radioT = W.diff.radio * 0.85; }
  say(n, rnd.pick(['¡Policía! ¡Quieto ahí!', '¡Alto, policía!', '¡Policía! ¡Las manos donde pueda verlas!']), 2.2);
  hint('agent', '¡Era un policía de paisano! Los agentes de incógnito no se asustan al gritar y van a dar el aviso: neutralízalo ya. Márcalos [T] antes de ponerte la máscara para descubrirlos.');
}
// ---------- escudos ----------
function shieldBlocks(n, ox, oy) { return n.type === 'shield' && !(n.stunT > 0) && Math.abs(angDiff(n.ang, Math.atan2(oy - n.y, ox - n.x))) < 1.15; }
// ---------- comprobación por radio ----------
function updateRadioCheck(dt) {
  if (W.alarm || W.demo || W.ended) return;
  if (W.radioT == null) W.radioT = rnd.range(50, 70);
  W.radioT -= dt; if (W.radioT > 0) return;
  W.radioT = rnd.range(45, 65);
  const missing = W.npcs.filter(n => n.type === 'guard' && n.down && !n.dead && !n.pager && !n.radioChecked);
  if (!missing.length) return;
  const m = rnd.pick(missing); m.radioChecked = true;
  let g = null, bd = 1e9; for (const n of W.npcs) { if (n.type !== 'guard' || n.down || n.dead || n.tied || n.operator || n.outside || n.state === 'alert' || n.state === 'combat') continue; const d = dist(n.x, n.y, m.homeX, m.homeY); if (d < bd) { bd = d; g = n; } }
  if (!g) return;
  msg(`Radio: «${m.name || 'Compañero'}, ¿me recibes?» Un guardia va a mirar su puesto: que no encuentre nada allí.`, '#ffb35a', 6, 'pager');
  Sound.at('pager', g.x, g.y, 900, 0.5);
  investigate(g, m.homeX, m.homeY, 6); g.susp = Math.max(g.susp, 0.35);
  say(g, `¿${m.name || 'Compañero'}? No contesta... Voy a ver.`, 2.6);
  hint('radioCheck', 'Los guardias se comunican por radio: si uno deja de responder, otro irá a buscarlo a su puesto. Esconde los cuerpos lejos de donde estaban.');
}
// ---------- granada cegadora del jugador ----------
function useFlashbang(x, y) {
  const p = W.player; if (!p.flashbangs || p.flashbangs <= 0) return;
  p.flashbangs--;
  const d = clamp(dist(p.x, p.y, x, y), 60, 320), a = p.ang;
  const hit = castRay(p.x, p.y, Math.cos(a), Math.sin(a), d, solidAtFlying), Lr = Math.max(30, hit - 14), fly = 0.55 + Lr / 1000;
  W.grenades.push({ x: p.x + Math.cos(a) * 14, y: p.y + Math.sin(a) * 14, z: 44, vx: Math.cos(a) * Lr / fly, vy: Math.sin(a) * Lr / fly, vz: 0.5 * 600 * fly - 44 / fly, fuse: 1.3, spin: 0, player: true });
  Sound.play('pin', 1);
  hint('myFlash', 'Aparta la vista o ponte a cubierto: la cegadora también te ciega a ti si la miras de cerca.');
}

// ================= objetivo extra =================
// devuelve 'ok' (cumplido), 'fail' (ya imposible) o 'pending'
function bonusState(final) {
  const b = W.bonus; if (!b) return null;
  const total = W.secured + W.pocket;
  switch (b) {
    case 'rapido': return W.t > bonusTime(W.tg) ? 'fail' : final ? 'ok' : 'pending';
    case 'intocable': return W.stats.detections > 0 || W.alarm ? 'fail' : final ? 'ok' : 'pending';
    case 'pacifista': return W.stats.shots > 0 ? 'fail' : final ? 'ok' : 'pending';
    case 'limpio': { const vis = W.npcs.some(n => (n.down || n.tied || n.dead) && !n.hidden && !n.carried && !n.gone); return final ? (vis ? 'fail' : 'ok') : (vis ? 'pending' : 'pending'); }
    case 'codicia': return total >= W.L.minTake * 2 ? 'ok' : 'pending';
    case 'especial': return W.specialSecured || W.specialTaken ? 'ok' : 'pending';
  }
  return null;
}
// nota por puntos (S a D; F si no escapas)
function gradeScore(res) {
  if (!res.escaped) return { grade: 'F', score: 0 };
  let s = 0;
  if (res.met) s += 30;
  if (res.stealth) s += 25;
  if (res.stats.kills === 0) s += 15;
  if (res.bonusOk) s += 15;
  if (res.special) s += 10;
  s += Math.round(10 * clamp(1 - (res.time - 120) / (240 + res.stars * 120), 0, 1));
  s -= Math.min(15, res.stats.detections * 3) + res.stats.civHurt * 10;
  s = clamp(s, 0, 100);
  return { grade: s >= 88 ? 'S' : s >= 70 ? 'A' : s >= 50 ? 'B' : s >= 30 ? 'C' : 'D', score: s };
}

// ================= imprevistos =================
const EVENTS = {
  ronda: { name: 'Inspección sorpresa', icon: 'eye', col: '#ff8c5a' },
  canina: { name: 'Unidad canina', icon: 'shield', col: '#ff8c5a' },
  soplo: { name: 'Soplo a la policía', icon: 'phone', col: '#ff3b4e' },
  mantenimiento: { name: 'Mantenimiento eléctrico', icon: 'bolt', col: '#f2c14e' },
  entrega: { name: 'Entrega de efectivo', icon: 'cash', col: '#6fdc8c' },
  vip: { name: 'Cliente VIP', icon: 'star', col: '#6fdc8c' }
};
function planEvents() {
  const tg = W.tg, L = W.L;
  const pool = ['ronda', 'soplo', 'entrega'];
  if (L.fuse) pool.push('mantenimiento');
  if (tg.stars >= 2) pool.push('canina');
  if (L.open && tg.civs[1] > 0) pool.push('vip');
  const n = (tg.stars <= 1 ? 1 : 2) + (W.contract.diff === 'leyenda' ? 1 : 0);
  const out = []; let t = rnd.range(45, 85);
  while (out.length < n && pool.length) { const id = pool.splice(rnd.int(0, pool.length - 1), 1)[0]; out.push({ id, t, done: false }); t += rnd.range(40, 75); }
  return out;
}
function eventBanner(id, sub) { const e = EVENTS[id]; banner('IMPREVISTO: ' + e.name.toUpperCase(), sub, e.col, 4); msg(sub, e.col, 7, e.icon); Sound.play('susp', 0.6); }
function tourRoute(R, nPts, restrictedFirst) {
  const L = W.L; let rooms = L.rooms.filter(r => r.role !== 'boveda' && r.w >= 3 && r.h >= 3);
  if (restrictedFirst) { const rr = rooms.filter(r => !r.pub); if (rr.length >= 2) rooms = rr.concat(rooms.filter(r => r.pub).slice(0, 1)); }
  const route = []; for (let j = 0; j < nPts; j++) { const p = L.randFree(rnd.pick(rooms)); route.push({ x: p.x, y: p.y, wait: rnd.range(2, 4.5) }); }
  return route;
}
function startEvent(e) {
  const L = W.L, fd = L.frontDoor, p = W.player;
  const entry = { x: fd.x, y: fd.y + 34 };
  switch (e.id) {
    case 'ronda': {
      const route = tourRoute(rnd, 5, true); route.push({ x: entry.x, y: entry.y, wait: 0.1 });
      const n = spawnNPC('guard', entry.x, entry.y, { route, pal: PAL.inspector }); n.inspector = true; n.det = 1.35; n.name = 'el supervisor'; n.ri = 0;
      say(n, 'Inspección. A ver cómo está esto.', 2.5);
      eventBanner('ronda', 'Un supervisor ha llegado y va a recorrer las salas restringidas: detecta más rápido que un guardia. Se irá al terminar.');
      break;
    }
    case 'canina': {
      const route = tourRoute(rnd, 4, true);
      const g = spawnNPC('guard', entry.x - 14, entry.y, { route: route.map(r => ({ ...r })) }); g.name = rnd.pick(GUARD_NAMES);
      const d = spawnNPC('dog', entry.x + 14, entry.y, { route: route.map(r => ({ ...r, wait: r.wait + 0.5 })) });
      eventBanner('canina', 'Ha llegado un guardia con un perro: huele a los intrusos aunque no te vea. Distráelo con monedas o evítalo.');
      break;
    }
    case 'soplo': {
      W.tipped = true;
      for (const n of W.npcs) if (n.type === 'guard') n.det = Math.max(n.det || 1, 1.15);
      eventBanner('soplo', 'Alguien ha dado un soplo: los guardias están nerviosos y, si salta la alarma, la policía llegará mucho antes.');
      break;
    }
    case 'mantenimiento': {
      if (!W.power) { msg('El mantenimiento eléctrico se ha suspendido', '#95a1b3', 4, 'bolt'); break; }
      W.power = false; W.powerT = 25; if (!W.lightOff) W.lightOff = buildLightCanvas(L, false); computeLightGrid(L, L.light, false);
      Sound.play('thud', 1); banner('APAGÓN PROGRAMADO', '25 s sin luces ni cámaras: ¡aprovecha!', '#f2c14e', 3);
      break;
    }
    case 'entrega': {
      const rooms = L.rooms.filter(r => !r.pub && r.role !== 'boveda' && r.w >= 3 && r.h >= 3);
      if (!rooms.length) break;
      rooms.sort((a, b) => dist(b.cx, b.cy, p.x, p.y) - dist(a.cx, a.cy, p.x, p.y));
      const r = rooms[Math.min(rooms.length - 1, rnd.int(0, 1))], pt = L.randFree(r, true);
      const value = Math.max(500, Math.round(L.minTake * 0.28 / 50) * 50);
      W.delivery = { x: pt.x, y: pt.y, value, t: 80, max: 80 };
      eventBanner('entrega', `Un mensajero ha dejado un maletín con ${fmt$(value)} en una sala restringida. En 80 s lo guardarán en la caja fuerte.`);
      break;
    }
    case 'vip': {
      const pts = []; for (const r of L.rooms.filter(r => r.pub)) for (let k = 0; k < 2; k++) pts.push(L.randFree(r));
      const off = L.rooms.find(r => r.role === 'oficina'); if (off) pts.push(L.randFree(off));
      const value = Math.max(800, Math.round(L.minTake * 0.35 / 50) * 50);
      const v = spawnNPC('civ', entry.x, entry.y, { points: pts, pal: PAL.vip }); v.vip = true; v.briefcase = value; v.vipT = 110; v.state = 'wander';
      const g = spawnNPC('guard', entry.x + 20, entry.y + 10, { route: [{ x: entry.x, y: entry.y, wait: 0.3 }] }); g.escortOf = v; g.name = 'el escolta'; v.escort = g;
      say(v, 'Vengo a revisar mi caja de seguridad.', 2.5);
      eventBanner('vip', `Ha llegado un cliente VIP con un maletín (${fmt$(value)}) y su escolta. Róbaselo por la espalda sin que el escolta te vea.`);
      break;
    }
  }
}
function updateEvents(dt) {
  if (W.demo || W.ended || !W.events) return;
  for (const e of W.events) {
    if (e.done) continue;
    if (e.id === 'mantenimiento' && !e.warned && W.t > e.t - 20 && !W.alarm) { e.warned = true; msg('Megafonía: «Corte de luz por mantenimiento en 20 segundos»', '#f2c14e', 6, 'bolt'); Sound.play('beep', 0.6); }
    if (W.t < e.t) continue;
    e.done = true; if (!W.alarm) { e.started = true; startEvent(e); }
  }
  const D = W.delivery;
  if (D) { D.t -= dt; if (D.t <= 0) { W.delivery = null; msg('Han guardado el maletín de la entrega en la caja fuerte', '#95a1b3', 4, 'cash'); } }
  for (const n of W.npcs) {
    if (n.inspector && !n.down && !n.dead && n.state === 'patrol' && n.ri === n.route.length - 1 && dist(n.x, n.y, n.route[n.ri].x, n.route[n.ri].y) < 48) { n.gone = true; msg('El supervisor se ha marchado', '#6fdc8c', 3, 'eye'); }
    if (n.escortOf) {
      const v = n.escortOf;
      if (n.state === 'patrol' && !v.down && !v.tied && !v.gone && v.state !== 'cower') { n.escT = (n.escT || 0) - dt; if (n.escT <= 0) { n.escT = 0.6; const a = v.ang + 0.75; n.route = [{ x: v.x + Math.cos(a) * 34, y: v.y + Math.sin(a) * 34, wait: 0.2 }]; n.ri = 0; n.path = null; n.waitT = 0; } }
      if (v.gone && !n.down && n.state === 'patrol') n.gone = true;
      if ((v.down || v.tied) && !W.alarm && n.state !== 'alert' && n.state !== 'combat' && canSeePoint(n, v.x, v.y, 2.6, 300)) guardAlert(n, v.x, v.y, v.tied ? 'tied' : 'body');
    }
    if (n.vip && !n.down && !n.tied && !n.gone) {
      n.vipT -= dt;
      if (n.vipT <= 0 && n.state === 'wander' && !n.leaving) { n.leaving = true; n.points = [{ x: L_exit().x, y: L_exit().y }]; n.path = null; n.waitT = 0; say(n, 'Bueno, me marcho.', 2); }
      if (n.leaving && dist(n.x, n.y, L_exit().x, L_exit().y) < 40) { n.gone = true; if (n.briefcase) msg('El VIP se ha ido con su maletín', '#95a1b3', 4, 'star'); }
    }
  }
}
function L_exit() { const fd = W.L.frontDoor; return { x: fd.x, y: (W.L.roadTop + 1) * T }; }
