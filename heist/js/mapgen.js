'use strict';
// ===== Generador procedural de edificios =====
const TL = { OUT: 0, WALL: 1, FLOOR: 2, DOOR: 3, WIN: 4, HEDGE: 5 };
const FL = { ASPHALT: 0, SIDEWALK: 1, GRASS: 2, MARBLE: 3, CARPET: 4, WOOD: 5, TILE: 6, CONCRETE: 7, VAULT: 8, CASINO: 9, PARKING: 10, CARPET2: 11 };
const ROLE_FLOOR = { tienda: FL.TILE, exposicion: FL.MARBLE, vestibulo: FL.MARBLE, casino: FL.CASINO, galeria: FL.WOOD, oficina: FL.CARPET, archivo: FL.CARPET2,
  descanso: FL.TILE, servidores: FL.CONCRETE, almacen: FL.CONCRETE, seguridad: FL.CARPET2, boveda: FL.VAULT, taller: FL.CONCRETE, contaduria: FL.CARPET };
const ROLE_NAME = { tienda: 'Tienda', exposicion: 'Exposición', vestibulo: 'Vestíbulo', casino: 'Sala de juego', galeria: 'Galería', oficina: 'Despacho', archivo: 'Archivo',
  descanso: 'Sala de descanso', servidores: 'Servidores', almacen: 'Almacén', seguridad: 'Seguridad', boveda: 'Bóveda', taller: 'Taller', contaduria: 'Sala de recuento' };

function genLevel(contract) {
  const tg = TARGET[contract.target], diff = DIFF[contract.diff], R = RNG(contract.seed);
  const mods = contract.mods || [], has = m => mods.includes(m);
  const night = contract.night, open = !night || !!tg.alwaysOpen;
  const lootMul = tg.lootMult * diff.pay * (has('botin') ? 1.3 : 1);
  const bw = R.int(tg.bw[0], tg.bw[1]), bh = R.int(tg.bh[0], tg.bh[1]);
  const padX = 8, padTop = 6, padBot = 12;
  const W = bw + padX * 2, H = bh + padTop + padBot, bx = padX, by = padTop, N = W * H;
  const idx = (x, y) => y * W + x;
  const L = {
    W, H, bx, by, bw, bh, N, idx, tg, contract, night, open, lootMul,
    tile: new Uint8Array(N), floor: new Uint8Array(N), room: new Int16Array(N).fill(-1), prop: new Int16Array(N).fill(-1),
    doorAt: new Int16Array(N).fill(-1), wallStyle: new Uint8Array(N), restricted: new Uint8Array(N), light: new Float32Array(N), lightOff: new Float32Array(N),
    rooms: [], doors: [], props: [], inter: [], lights: [], decor: [], guardSpecs: [], civSpecs: [], camSpecs: [], laserSpecs: [],
    hasKeycardDoors: false, codeKnownSource: false, totalValue: 0
  };
  const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
  L.inB = inB;
  const roadTop = by + bh + 3, roadBot = by + bh + 7;
  L.roadTop = roadTop; L.roadBot = roadBot;

  // --- exterior ---
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y);
    L.tile[i] = (x === 0 || y === 0 || x === W - 1 || y === H - 1) ? TL.HEDGE : TL.OUT;
    let f = FL.GRASS;
    if (x >= bx - 1 && x <= bx + bw && y >= by - 1 && y <= by + bh) f = FL.SIDEWALK;
    if (y >= by + bh && y < roadTop) f = FL.SIDEWALK;
    if (y >= roadTop && y <= roadBot) f = FL.ASPHALT;
    if (y === roadBot + 1) f = FL.SIDEWALK;
    L.floor[i] = f;
  }
  // camino lateral hasta la acera de la calle
  const parkLeft = R.chance(0.5);
  for (let y = by; y < by + bh; y++) for (let x = 1; x < bx - 1; x++) {
    if (parkLeft ? x <= bx - 3 : false) L.floor[idx(x, y)] = FL.PARKING;
  }
  for (let y = by; y < by + bh; y++) for (let x = bx + bw + 1; x < W - 1; x++) {
    if (!parkLeft && x >= bx + bw + 2) L.floor[idx(x, y)] = FL.PARKING;
  }

  // --- edificio ---
  for (let y = by; y < by + bh; y++) for (let x = bx; x < bx + bw; x++) {
    const i = idx(x, y);
    const edge = x === bx || y === by || x === bx + bw - 1 || y === by + bh - 1;
    L.tile[i] = edge ? TL.WALL : TL.FLOOR;
    L.wallStyle[i] = edge ? 1 : 0;
    L.floor[i] = FL.CONCRETE;
  }
  // BSP
  const minR = tg.rooms[0], maxR = tg.rooms[1];
  const leaves = [], internals = [];
  function split(x, y, w, h, depth) {
    const node = { x, y, w, h };
    const canV = w >= minR * 2 + 1, canH = h >= minR * 2 + 1;
    const must = w > maxR || h > maxR;
    if (!(canV || canH) || (!must && depth >= 2 && R() < 0.3)) { node.leaf = true; node.id = leaves.length; leaves.push(node); return node; }
    let vert;
    if (canV && canH) vert = w > h ? R() < 0.8 : R() < 0.2; else vert = canV;
    if (vert) { const s = R.int(minR, w - minR - 1); node.vert = true; node.at = x + s; node.a = split(x, y, s, h, depth + 1); node.b = split(x + s + 1, y, w - s - 1, h, depth + 1); }
    else { const s = R.int(minR, h - minR - 1); node.vert = false; node.at = y + s; node.a = split(x, y, w, s, depth + 1); node.b = split(x, y + s + 1, w, h - s - 1, depth + 1); }
    internals.push(node);
    return node;
  }
  split(bx + 1, by + 1, bw - 2, bh - 2, 0);
  for (const n of internals) {
    if (n.vert) for (let y = n.y; y < n.y + n.h; y++) L.tile[idx(n.at, y)] = TL.WALL;
    else for (let x = n.x; x < n.x + n.w; x++) L.tile[idx(x, n.at)] = TL.WALL;
  }
  for (const lf of leaves) {
    const room = { id: lf.id, x: lf.x, y: lf.y, w: lf.w, h: lf.h, role: null, pub: false, doors: [], depth: 99 };
    room.cx = (room.x + room.w / 2) * T; room.cy = (room.y + room.h / 2) * T;
    L.rooms.push(room);
    for (let y = lf.y; y < lf.y + lf.h; y++) for (let x = lf.x; x < lf.x + lf.w; x++) L.room[idx(x, y)] = room.id;
  }
  function makeDoor(tx, ty, axis, ra, rb, type) {
    const d = { id: L.doors.length, tx, ty, axis, rooms: [ra, rb], type: type || 'normal', open: false, anim: 0, x: (tx + 0.5) * T, y: (ty + 0.5) * T };
    L.doors.push(d); L.tile[idx(tx, ty)] = TL.DOOR; L.doorAt[idx(tx, ty)] = d.id;
    if (ra >= 0) L.rooms[ra].doors.push(d); if (rb >= 0) L.rooms[rb].doors.push(d);
    return d;
  }
  function doorCandidates(n) {
    const c = [];
    if (n.vert) { for (let y = n.y; y < n.y + n.h; y++) if (L.tile[idx(n.at - 1, y)] === TL.FLOOR && L.tile[idx(n.at + 1, y)] === TL.FLOOR && L.tile[idx(n.at, y)] === TL.WALL) c.push([n.at, y]); }
    else { for (let x = n.x; x < n.x + n.w; x++) if (L.tile[idx(x, n.at - 1)] === TL.FLOOR && L.tile[idx(x, n.at + 1)] === TL.FLOOR && L.tile[idx(x, n.at)] === TL.WALL) c.push([x, n.at]); }
    return c;
  }
  for (const n of internals) {
    const c = doorCandidates(n); if (!c.length) continue;
    // preferir el centro, sin pegarse a otras puertas
    const good = c.filter(([x, y]) => { for (let k = -1; k <= 1; k += 2) { if (n.vert ? L.tile[idx(x, y + k)] === TL.DOOR : L.tile[idx(x + k, y)] === TL.DOOR) return false; } return true; });
    const pickFrom = good.length ? good : c;
    const p = pickFrom[Math.floor(clamp(R.range(0.25, 0.75), 0, 0.999) * pickFrom.length)];
    const [x, y] = p;
    const ra = n.vert ? L.room[idx(x - 1, y)] : L.room[idx(x, y - 1)];
    const rb = n.vert ? L.room[idx(x + 1, y)] : L.room[idx(x, y + 1)];
    makeDoor(x, y, n.vert ? 'v' : 'h', ra, rb);
  }
  // puerta principal
  const bottomRooms = L.rooms.filter(r => r.y + r.h - 1 === by + bh - 2 && r.w >= 5);
  bottomRooms.sort((a, b) => Math.abs(a.cx - (bx + bw / 2) * T) - Math.abs(b.cx - (bx + bw / 2) * T));
  const lobby = bottomRooms[0] || L.rooms[0];
  const fx = clamp(Math.floor(lobby.x + lobby.w / 2) - 1, lobby.x + 1, lobby.x + lobby.w - 3);
  const front = [makeDoor(fx, by + bh - 1, 'h', lobby.id, -1, 'glass'), makeDoor(fx + 1, by + bh - 1, 'h', lobby.id, -1, 'glass')];
  front.forEach(d => { d.front = true; d.exterior = true; });
  L.frontDoor = { x: (fx + 1) * T, y: (by + bh) * T + T / 2 };
  // profundidad BFS
  function bfsDepth(startId, blockFn) {
    const dep = new Array(L.rooms.length).fill(99); dep[startId] = 0; const q = [startId];
    while (q.length) { const r = q.shift(); for (const d of L.rooms[r].doors) { if (blockFn && blockFn(d)) continue; const o = d.rooms[0] === r ? d.rooms[1] : d.rooms[0]; if (o < 0 || dep[o] !== 99) continue; dep[o] = dep[r] + 1; q.push(o); } }
    return dep;
  }
  let dep = bfsDepth(lobby.id); L.rooms.forEach((r, i) => r.depth = dep[i]);
  // puerta trasera
  const backCands = [];
  for (const r of L.rooms) {
    if (r.id === lobby.id) continue;
    if (r.y === by + 1) backCands.push({ r, side: 'top' });
    if (r.x === bx + 1) backCands.push({ r, side: 'left' });
    if (r.x + r.w - 1 === bx + bw - 2) backCands.push({ r, side: 'right' });
  }
  backCands.sort((a, b) => b.r.depth - a.r.depth || R() - 0.5);
  const bc = backCands[Math.min(backCands.length - 1, R.int(0, 1))];
  let backDoor = null;
  if (bc) {
    const r = bc.r;
    if (bc.side === 'top') backDoor = makeDoor(R.int(r.x + 1, r.x + r.w - 2), by, 'h', r.id, -1, 'locked');
    else if (bc.side === 'left') backDoor = makeDoor(bx, R.int(r.y + 1, r.y + r.h - 2), 'v', r.id, -1, 'locked');
    else backDoor = makeDoor(bx + bw - 1, R.int(r.y + 1, r.y + r.h - 2), 'v', r.id, -1, 'locked');
    backDoor.exterior = true; backDoor.back = true; L.backDoor = backDoor;
  }

  // --- roles ---
  lobby.role = tg.publicRole; lobby.pub = true;
  const pubList = [lobby];
  while (pubList.length < tg.publicRooms) {
    let best = null;
    for (const p of pubList) for (const d of p.doors) { const o = d.rooms[0] === p.id ? d.rooms[1] : d.rooms[0]; if (o < 0) continue; const ro = L.rooms[o]; if (ro.pub) continue; if (!best || ro.w * ro.h > best.w * best.h) best = ro; }
    if (!best) break;
    // no convertir en público una habitación de la que dependan muchas otras... da igual
    best.pub = true; best.role = tg.publicRole; pubList.push(best);
  }
  const degree = r => r.doors.filter(d => !d.exterior).length;
  let vault = null;
  if (tg.vault) {
    let cands = L.rooms.filter(r => !r.pub && degree(r) === 1 && !r.doors.some(d => d.exterior) && r.w >= 4 && r.h >= 4);
    if (!cands.length) cands = L.rooms.filter(r => !r.pub && !r.doors.some(d => d.exterior));
    if (!cands.length) cands = L.rooms.filter(r => !r.pub);
    cands.sort((a, b) => b.depth - a.depth || (b.w * b.h - a.w * a.h));
    vault = cands[Math.min(cands.length - 1, R.int(0, 1))];
    if (vault) { vault.role = 'boveda'; for (const d of vault.doors) d.type = d.exterior ? 'locked' : 'vault'; }
  }
  L.vault = vault;
  const rest = L.rooms.filter(r => !r.role);
  R.shuffle(rest);
  rest.sort((a, b) => Math.abs(a.depth - 2) - Math.abs(b.depth - 2));
  const roles = tg.roles.slice();
  let sec = null;
  if (roles.includes('seguridad') && rest.length) { sec = rest.shift(); sec.role = 'seguridad'; roles.splice(roles.indexOf('seguridad'), 1); }
  L.security = sec;
  for (const r of rest) { r.role = roles.length ? roles.splice(R.int(0, roles.length - 1), 1)[0] : R.pick(tg.roles.filter(x => x !== 'seguridad')); }
  for (const r of L.rooms) { r.name = ROLE_NAME[r.role]; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) L.floor[idx(x, y)] = ROLE_FLOOR[r.role] ?? FL.CONCRETE; }
  if (vault) { // paredes de acero
    for (let y = vault.y - 1; y <= vault.y + vault.h; y++) for (let x = vault.x - 1; x <= vault.x + vault.w; x++) if (L.tile[idx(x, y)] === TL.WALL) L.wallStyle[idx(x, y)] = 2;
  }
  // tipos de puerta
  for (const d of L.doors) {
    if (d.exterior || d.type === 'vault') continue;
    const a = L.rooms[d.rooms[0]], b = L.rooms[d.rooms[1]];
    if (a.pub && b.pub) { d.type = 'arch'; d.open = true; }
    else if (a.pub || b.pub) d.type = R.chance(tg.keycardChance) ? 'keycard' : 'locked';
    else if (a.role === 'seguridad' || b.role === 'seguridad') d.type = R.chance(tg.keycardChance) ? 'keycard' : 'locked';
    else d.type = R.chance(0.22) ? 'locked' : 'normal';
  }
  if (night && !tg.alwaysOpen) front.forEach(d => d.type = 'locked'); else front.forEach(d => d.open = true);
  L.hasKeycardDoors = L.doors.some(d => d.type === 'keycard');
  // extra: bucles entre habitaciones (mejor para flanquear)
  const loops = R.int(1, 2 + Math.floor(L.rooms.length / 6));
  for (let k = 0, tries = 0; k < loops && tries < 200; tries++) {
    const x = R.int(bx + 2, bx + bw - 3), y = R.int(by + 2, by + bh - 3), i = idx(x, y);
    if (L.tile[i] !== TL.WALL) continue;
    let ra = -1, rb = -1, axis = null;
    if (L.tile[idx(x - 1, y)] === TL.FLOOR && L.tile[idx(x + 1, y)] === TL.FLOOR && L.tile[idx(x, y - 1)] === TL.WALL && L.tile[idx(x, y + 1)] === TL.WALL) { ra = L.room[idx(x - 1, y)]; rb = L.room[idx(x + 1, y)]; axis = 'v'; }
    else if (L.tile[idx(x, y - 1)] === TL.FLOOR && L.tile[idx(x, y + 1)] === TL.FLOOR && L.tile[idx(x - 1, y)] === TL.WALL && L.tile[idx(x + 1, y)] === TL.WALL) { ra = L.room[idx(x, y - 1)]; rb = L.room[idx(x, y + 1)]; axis = 'h'; }
    if (!axis || ra < 0 || rb < 0 || ra === rb) continue;
    const A = L.rooms[ra], B = L.rooms[rb];
    if (A.role === 'boveda' || B.role === 'boveda') continue;
    if (A.doors.some(d => d.rooms.includes(rb))) continue;
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => L.tile[idx(x + dx, y + dy)] === TL.DOOR);
    if (near) continue;
    const t = (A.pub && B.pub) ? 'arch' : (A.pub || B.pub) ? 'locked' : (R.chance(0.3) ? 'locked' : 'normal');
    const d = makeDoor(x, y, axis, ra, rb, t); if (t === 'arch') d.open = true;
    k++;
  }
  // ventanas
  for (let x = bx + 1; x < bx + bw - 1; x++) {
    const y = by + bh - 1, r = L.room[idx(x, y - 1)];
    if (r < 0 || L.tile[idx(x, y)] !== TL.WALL) continue;
    if (L.tile[idx(x, y - 1)] !== TL.FLOOR) continue;
    const near = L.tile[idx(x - 1, y)] === TL.DOOR || L.tile[idx(x + 1, y)] === TL.DOOR;
    if (L.rooms[r].pub && !near && x % 3 !== 0) L.tile[idx(x, y)] = TL.WIN;
  }
  for (const r of L.rooms) {
    if (r.pub || r.role === 'boveda' || !R.chance(r.role === 'oficina' ? 0.7 : 0.3)) continue;
    const sides = [];
    if (r.y === by + 1) sides.push('t'); if (r.x === bx + 1) sides.push('l'); if (r.x + r.w - 1 === bx + bw - 2) sides.push('r');
    if (!sides.length) continue;
    const s = R.pick(sides);
    if (s === 't') { for (let x = r.x + 1; x < r.x + r.w - 1; x++) if (x % 3 !== 0 && L.tile[idx(x, by)] === TL.WALL) L.tile[idx(x, by)] = TL.WIN; }
    else { const X = s === 'l' ? bx : bx + bw - 1; for (let y = r.y + 1; y < r.y + r.h - 1; y++) if (y % 3 !== 0 && L.tile[idx(X, y)] === TL.WALL) L.tile[idx(X, y)] = TL.WIN; }
  }
  // restringido
  for (let i = 0; i < N; i++) {
    const r = L.room[i];
    if (r >= 0) L.restricted[i] = (!open || !L.rooms[r].pub) ? 1 : 0;
  }
  for (const d of L.doors) { const i = idx(d.tx, d.ty); L.restricted[i] = d.rooms.some(r => r >= 0 && (!open || !L.rooms[r].pub)) ? 1 : 0; }

  // --- mobiliario ---
  const keep = new Uint8Array(N);
  for (const d of L.doors) {
    const pts = d.axis === 'v' ? [[d.tx - 1, d.ty], [d.tx + 1, d.ty]] : [[d.tx, d.ty - 1], [d.tx, d.ty + 1]];
    for (const [x, y] of pts) if (inB(x, y)) keep[idx(x, y)] = 1;
  }
  const isFree = (x, y) => inB(x, y) && L.tile[idx(x, y)] === TL.FLOOR && L.prop[idx(x, y)] < 0;
  function addProp(kind, x, y, w, h, o = {}) {
    const p = { id: L.props.length, kind, tx: x, ty: y, w, h, x0: x * T, y0: y * T, x1: (x + w) * T, y1: (y + h) * T, tall: !!o.tall, low: !o.tall, v: R(), room: o.room ?? -1, rot: o.rot || 0 };
    p.cx = (p.x0 + p.x1) / 2; p.cy = (p.y0 + p.y1) / 2;
    L.props.push(p);
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) L.prop[idx(xx, yy)] = p.id;
    return p;
  }
  function popProp(p) { for (let yy = p.ty; yy < p.ty + p.h; yy++) for (let xx = p.tx; xx < p.tx + p.w; xx++) L.prop[idx(xx, yy)] = -1; L.props.pop(); }
  function roomOk(room) {
    let total = 0, start = -1;
    for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) if (isFree(x, y)) { total++; if (start < 0 || keep[idx(x, y)]) start = idx(x, y); }
    if (start < 0) return false;
    const seen = new Uint8Array(room.w * room.h); const q = [start]; let cnt = 0;
    const li = i => { const x = i % W, y = (i / W) | 0; return (y - room.y) * room.w + (x - room.x); };
    seen[li(start)] = 1;
    while (q.length) {
      const i = q.pop(); cnt++; const x = i % W, y = (i / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < room.x || ny < room.y || nx >= room.x + room.w || ny >= room.y + room.h) continue;
        if (!isFree(nx, ny)) continue; const l = (ny - room.y) * room.w + (nx - room.x); if (seen[l]) continue; seen[l] = 1; q.push(idx(nx, ny));
      }
    }
    return cnt === total;
  }
  function tryAt(room, kind, x, y, w, h, o = {}) {
    if (x < room.x || y < room.y || x + w > room.x + room.w || y + h > room.y + room.h) return null;
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (!isFree(xx, yy) || keep[idx(xx, yy)]) return null;
    if (o.gap) for (let yy = y - 1; yy <= y + h; yy++) for (let xx = x - 1; xx <= x + w; xx++) { if (!inB(xx, yy)) continue; if (L.prop[idx(xx, yy)] >= 0) return null; }
    const p = addProp(kind, x, y, w, h, { ...o, room: room.id });
    if (!roomOk(room)) { popProp(p); return null; }
    if (o.access) {
      const adj = [];
      for (let xx = x; xx < x + w; xx++) { adj.push([xx, y - 1]); adj.push([xx, y + h]); }
      for (let yy = y; yy < y + h; yy++) { adj.push([x - 1, yy]); adj.push([x + w, yy]); }
      const ok = adj.filter(([ax, ay]) => ax >= room.x && ay >= room.y && ax < room.x + room.w && ay < room.y + room.h && isFree(ax, ay));
      if (!ok.length) { popProp(p); return null; }
      ok.sort((a, b) => dist(a[0], a[1], room.x + room.w / 2, room.y + room.h / 2) - dist(b[0], b[1], room.x + room.w / 2, room.y + room.h / 2));
      keep[idx(ok[0][0], ok[0][1])] = 1;
    }
    return p;
  }
  function place(room, kind, w, h, o = {}) {
    for (let a = 0; a < (o.tries || 50); a++) {
      let ww = w, hh = h;
      if (o.rotate && R.chance(0.5)) { ww = h; hh = w; }
      let x, y;
      if (o.wall) {
        const s = R.int(0, 3);
        if (s === 0) { y = room.y; x = R.int(room.x, room.x + room.w - ww); }
        else if (s === 1) { y = room.y + room.h - hh; x = R.int(room.x, room.x + room.w - ww); }
        else if (s === 2) { x = room.x; y = R.int(room.y, room.y + room.h - hh); }
        else { x = room.x + room.w - ww; y = R.int(room.y, room.y + room.h - hh); }
      } else {
        const m = o.margin ?? 1;
        if (room.w - ww - 2 * m < 0 || room.h - hh - 2 * m < 0) return null;
        x = R.int(room.x + m, room.x + room.w - ww - m); y = R.int(room.y + m, room.y + room.h - hh - m);
      }
      const p = tryAt(room, kind, x, y, ww, hh, o);
      if (p) return p;
    }
    return null;
  }
  const V = v => Math.round(v * lootMul / 10) * 10;
  function inter(kind, p, data = {}) { const it = { kind, prop: p, x: p ? p.cx : data.x, y: p ? p.cy : data.y, done: false, ...data }; if (p) { it.x0 = p.x0; it.y0 = p.y0; it.x1 = p.x1; it.y1 = p.y1; p.inter = it; } else { it.x0 = it.x - 10; it.y0 = it.y - 10; it.x1 = it.x + 10; it.y1 = it.y + 10; } L.inter.push(it); return it; }
  function wallSpots(room, every) {
    const out = [];
    for (let y = room.y; y < room.y + room.h; y++) for (let x = room.x; x < room.x + room.w; x++) {
      if (!isFree(x, y) || keep[idx(x, y)]) continue;
      let wd = null;
      if (y === room.y && L.tile[idx(x, y - 1)] === TL.WALL) wd = 'n'; else if (y === room.y + room.h - 1 && L.tile[idx(x, y + 1)] === TL.WALL) wd = 's';
      else if (x === room.x && L.tile[idx(x - 1, y)] === TL.WALL) wd = 'w'; else if (x === room.x + room.w - 1 && L.tile[idx(x + 1, y)] === TL.WALL) wd = 'e';
      if (wd && (x + y) % every === 0) out.push({ x, y, wd });
    }
    return out;
  }
  const searchables = [];
  function searchable(p, label) { const it = inter('search', p, { label, contents: [] }); searchables.push(it); return it; }
  function cashBags(n, type, per) { return { kind: 'pile', loot: type, bags: n, per: V(per) }; }

  const officeRooms = [];
  for (const room of L.rooms) {
    const area = room.w * room.h;
    switch (room.role) {
      case 'tienda': {
        for (let x = room.x + 2; x <= room.x + room.w - 3; x += 3) tryAt(room, 'shelf', x, room.y + 2, 1, Math.max(2, room.h - 5), { tall: true });
        const nReg = room.w >= 9 ? 2 : 1;
        for (let k = 0; k < nReg; k++) { const p = place(room, 'register', 2, 1, { access: true, margin: 1 }) || place(room, 'register', 2, 1, { access: true, margin: 0 }); if (p) inter('pocket', p, { label: 'Vaciar caja registradora', value: V(R.int(250, 450)), time: 1.4, noise: 70, icon: 'reg' }); }
        break;
      }
      case 'exposicion': {
        let n = 0; const max = Math.floor(area / 6);
        for (let y = room.y + 1; y < room.y + room.h - 1; y += 2) for (let x = room.x + 1; x < room.x + room.w - 1; x += 2) {
          if (n >= max || !R.chance(0.75)) continue;
          const p = tryAt(room, 'case', x, y, 1, 1, { access: true }); if (p) { inter('case', p, { value: V(R.int(800, 1100)) }); n++; }
        }
        const c = place(room, 'register', 2, 1, { access: true, wall: true }); if (c) inter('pocket', c, { label: 'Vaciar caja', value: V(300), time: 1.4, noise: 70, icon: 'reg' });
        break;
      }
      case 'vestibulo': {
        const n = Math.max(2, Math.floor(room.w / 4));
        for (let k = 0; k < n; k++) { const p = tryAt(room, 'counter', room.x + 1 + k * 3, room.y + 1, 2, 1, { access: true }); if (p) inter('pocket', p, { label: 'Vaciar ventanilla', value: V(R.int(350, 600)), time: 1.6, noise: 60, icon: 'reg' }); }
        for (let k = 0; k < 2; k++) place(room, 'bench', 2, 1, { margin: 2, gap: true });
        break;
      }
      case 'casino': {
        for (const s of wallSpots(room, 2)) { if (R.chance(0.55)) tryAt(room, 'slot', s.x, s.y, 1, 1, {}); }
        const nt = Math.max(1, Math.floor(area / 30));
        for (let k = 0; k < nt; k++) { const p = place(room, 'table', 2, 2, { access: true, margin: 2, gap: true }); if (p) inter('pocket', p, { label: 'Coger fichas', value: V(R.int(300, 500)), time: 1.2, noise: 40, icon: 'chips' }); }
        break;
      }
      case 'galeria': {
        for (const s of wallSpots(room, 3)) { if (R.chance(0.65)) inter('painting', null, { x: (s.x + 0.5) * T, y: (s.y + 0.5) * T, wd: s.wd, value: V(R.int(4500, 6500)), hue: R.int(0, 360), seed: R.int(0, 9999) }); }
        const ns = R.int(0, 2);
        for (let k = 0; k < ns; k++) { const p = place(room, 'pedestal', 1, 1, { access: true, margin: 2, gap: true }); if (p) { p.statue = true; inter('pile', p, { loot: 'arte', bags: 1, per: V(5000), label: 'Llevarse la escultura' }); } }
        place(room, 'bench', 2, 1, { margin: 2, gap: true });
        break;
      }
      case 'oficina': {
        officeRooms.push(room);
        const nd = clamp(Math.floor(area / 16), 1, 3);
        for (let k = 0; k < nd; k++) { const p = place(room, 'desk', 2, 1, { access: true, margin: 1, rotate: true, gap: true }); if (p) searchable(p, 'Registrar escritorio'); }
        const cab = place(room, 'cabinet', 1, 1, { wall: true, tall: true, access: true }); if (cab) searchable(cab, 'Registrar archivador');
        if (R.chance(0.6)) { const s = place(room, 'safe', 1, 1, { wall: true, access: true }); if (s) inter('safe', s, { locked: true, content: cashBags(R.int(1, 2), 'dinero', 1500) }); }
        place(room, 'plant', 1, 1, { wall: true });
        break;
      }
      case 'archivo': {
        for (let x = room.x + 1; x < room.x + room.w - 1; x += 2) if (R.chance(0.8)) tryAt(room, 'shelf', x, room.y + 1, 1, Math.max(2, room.h - 3), { tall: true });
        const c = place(room, 'cabinet', 1, 1, { wall: true, tall: true, access: true }); if (c) searchable(c, 'Registrar archivador');
        break;
      }
      case 'descanso': {
        const t = place(room, 'table', 2, 2, { margin: 1, gap: true }); if (t) searchable(t, 'Registrar mesa');
        place(room, 'sofa', 2, 1, { wall: true, rotate: true });
        const v = place(room, 'vending', 1, 1, { wall: true, tall: true });
        const f = place(room, 'fridge', 1, 1, { wall: true, tall: true, access: true }); if (f) searchable(f, 'Registrar taquillas');
        break;
      }
      case 'servidores': {
        let first = null;
        for (let x = room.x + 1; x < room.x + room.w - 1; x += 2) { const p = tryAt(room, 'server', x, room.y + 1, 1, Math.min(3, room.h - 3), { tall: true, access: !first }); if (p && !first) first = p; }
        if (first) inter('server', first, { value: V(R.int(1800, 2600)) });
        break;
      }
      case 'almacen': {
        const nc = Math.floor(area / 8);
        for (let k = 0; k < nc; k++) place(room, 'crate', 1, 1, { margin: 0 });
        place(room, 'shelf', 1, 3, { wall: true, tall: true, rotate: true });
        const lk = place(room, 'locker', 1, 1, { wall: true, tall: true, access: true }); if (lk) inter('closet', lk, { cap: 2, hidden: 0 });
        const cr = place(room, 'crate', 1, 1, { access: true }); if (cr) searchable(cr, 'Registrar caja');
        break;
      }
      case 'seguridad': {
        const m = place(room, 'monitors', 2, 1, { wall: true, access: true }) || place(room, 'monitors', 2, 1, { access: true, margin: 0 });
        if (m) { L.terminal = inter('terminal', m, {}); }
        const lk = place(room, 'locker', 1, 1, { wall: true, tall: true, access: true }); if (lk) inter('closet', lk, { cap: 2, hidden: 0 });
        break;
      }
      case 'taller': {
        const n = clamp(Math.floor(area / 18), 1, 3);
        for (let k = 0; k < n; k++) { const p = place(room, 'worktable', 2, 1, { access: true, rotate: true, gap: true }); if (p) inter('pocket', p, { label: 'Coger gemas sueltas', value: V(R.int(500, 900)), time: 1.5, noise: 0, icon: 'gem' }); }
        if (R.chance(0.6)) { const s = place(room, 'safe', 1, 1, { wall: true, access: true }); if (s) inter('safe', s, { locked: true, content: cashBags(1, L.tg.id === 'joyeria' ? 'joyas' : 'dinero', 1800) }); }
        break;
      }
      case 'contaduria': {
        const n = clamp(Math.floor(area / 14), 1, 3);
        for (let k = 0; k < n; k++) { const p = place(room, 'worktable', 2, 1, { access: true, rotate: true, gap: true }); if (p) inter('pile', p, { loot: R.chance(0.5) ? 'fichas' : 'dinero', bags: R.int(1, 2), per: V(1600) }); }
        const lk = place(room, 'locker', 1, 1, { wall: true, tall: true, access: true }); if (lk) inter('closet', lk, { cap: 2, hidden: 0 });
        break;
      }
      case 'boveda': {
        const kind = tg.vaultLoot;
        if (kind === 'museo') {
          const cx = room.x + Math.floor(room.w / 2) - 0, cy = room.y + Math.floor(room.h / 2);
          const p = tryAt(room, 'pedestal', cx, cy, 1, 1, { access: true }) || place(room, 'pedestal', 1, 1, { access: true, margin: 1 });
          if (p) { p.special = true; L.specialInter = inter('special', p, {}); }
          for (let k = 0; k < 3; k++) { const c = place(room, 'artcrate', 2, 1, { wall: true, access: true }); if (c) inter('pile', c, { loot: 'arte', bags: 1, per: V(6000) }); }
        } else {
          const types = kind === 'oro' ? ['oro', 'oro', 'oro', 'dinero'] : kind === 'joyas' ? ['joyas', 'joyas', 'dinero'] : kind === 'casino' ? ['dinero', 'fichas', 'oro'] : ['dinero', 'oro', 'dinero'];
          const n = clamp(Math.floor(area / 9), 2, 6);
          for (let k = 0; k < n; k++) {
            const t = types[k % types.length];
            const p = place(room, t === 'oro' ? 'goldpile' : t === 'joyas' ? 'jewelpile' : t === 'fichas' ? 'chippile' : 'cashpile', 2, 1, { access: true, rotate: true, margin: 1, gap: true }) ||
              place(room, t === 'oro' ? 'goldpile' : 'cashpile', 1, 1, { access: true, margin: 0 });
            if (p) inter('pile', p, { loot: t, bags: R.int(2, 3), per: V(t === 'oro' ? 3200 : t === 'joyas' ? 2400 : 2000) });
          }
          for (const s of wallSpots(room, 2)) if (R.chance(0.45)) inter('depbox', null, { x: (s.x + 0.5) * T, y: (s.y + 0.5) * T, wd: s.wd, value: V(R.int(300, 900)) });
        }
        break;
      }
    }
    if (room.role !== 'boveda' && room.role !== 'servidores' && R.chance(0.6)) place(room, 'plant', 1, 1, { wall: true });
    if (['oficina', 'descanso', 'vestibulo', 'galeria', 'exposicion'].includes(room.role) && R.chance(0.6)) {
      L.decor.push({ kind: 'rug', x: room.cx, y: room.cy, w: Math.min(room.w - 2, 6) * T, h: Math.min(room.h - 2, 4) * T, hue: R.int(0, 360) });
    }
  }
  // botín extra garantizado: caja fuerte en el supermercado
  if (tg.id === 'super' && !L.inter.some(i => i.kind === 'safe')) {
    const r = officeRooms[0] || L.rooms.find(r => !r.pub);
    if (r) { const s = place(r, 'safe', 1, 1, { wall: true, access: true }) || place(r, 'safe', 1, 1, { access: true, margin: 0 }); if (s) inter('safe', s, { locked: true, content: cashBags(2, 'dinero', 1500) }); }
  }

  // --- accesibilidad: tarjeta y código ---
  function reachable(blockKeycard) {
    const start = [lobby.id]; if (backDoor) start.push(backDoor.rooms[0]);
    const ok = new Array(L.rooms.length).fill(false); const q = [...start]; start.forEach(s => ok[s] = true);
    while (q.length) { const r = q.shift(); for (const d of L.rooms[r].doors) { if (d.type === 'vault' || (blockKeycard && d.type === 'keycard')) continue; const o = d.rooms[0] === r ? d.rooms[1] : d.rooms[0]; if (o < 0 || ok[o]) continue; ok[o] = true; q.push(o); } }
    return ok;
  }
  const reach = reachable(true);
  const reachSearch = searchables.filter(s => s.prop && reach[s.prop.room]);
  if (L.hasKeycardDoors) {
    if (reachSearch.length) R.pick(reachSearch).contents.push('keycard');
    else {
      const rr = L.rooms.filter(r => reach[r.id]); const r = R.pick(rr);
      const p = place(r, 'crate', 1, 1, { access: true, margin: 0 }); if (p) searchable(p, 'Registrar caja').contents.push('keycard');
    }
  }
  // la bóveda siempre tiene un código: apuntado en algún sitio, en la cabeza del gerente o en el sistema de seguridad.
  // así siempre existe un camino silencioso (código) además del taladro y la termita.
  if (vault) {
    L.vaultCode = Array.from({ length: 4 }, () => R.int(0, 9)).join('');
    const hasOther = !!L.terminal || (open && tg.staff[1] > 0 && L.hasKeycardDoors);
    if (searchables.length && (R.chance(Math.max(tg.codeChance, 0.5)) || !hasOther)) { const pool = reachSearch.length ? reachSearch : searchables; const s = R.pick(pool); s.contents.push('code'); L.codeNote = s; }
    else if (!hasOther) { const rr = L.rooms.filter(r => reach[r.id] && !r.pub); const r = rr.length ? R.pick(rr) : lobby; const p = place(r, 'crate', 1, 1, { access: true, margin: 0 }); if (p) { const s = searchable(p, 'Registrar caja'); s.contents.push('code'); L.codeNote = s; } }
  }
  for (const s of searchables) { if (R.chance(s.contents.length ? 0.4 : 0.75)) s.contents.push({ cash: V(R.int(60, 260)) }); }
  // objeto especial
  if (tg.special && !L.specialInter) {
    const safes = L.inter.filter(i => i.kind === 'safe');
    if (vault && R.chance(0.6)) { const p = place(vault, 'pedestal', 1, 1, { access: true, margin: 1 }) || place(vault, 'pedestal', 1, 1, { access: true, margin: 0 }); if (p) { p.special = true; L.specialInter = inter('special', p, {}); } }
    if (!L.specialInter && safes.length) { const s = R.pick(safes); s.special = true; L.specialInter = s; }
    if (!L.specialInter && searchables.length) { const s = R.pick(searchables); s.contents.push('special'); L.specialInter = s; }
  }
  if (L.specialInter) L.specialInter.isSpecial = true;

  // --- exterior: coches, árboles, contenedores, farolas, cuadro eléctrico ---
  const extFree = (x, y) => inB(x, y) && L.tile[idx(x, y)] === TL.OUT && L.prop[idx(x, y)] < 0;
  const extPlace = (kind, x, y, w, h, o) => { for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (!extFree(xx, yy) || L.floor[idx(xx, yy)] === FL.SIDEWALK || L.floor[idx(xx, yy)] === FL.ASPHALT) return null; return addProp(kind, x, y, w, h, o || {}); };
  const lotX0 = parkLeft ? 1 : bx + bw + 2, lotX1 = parkLeft ? bx - 3 : W - 2;
  for (let y = by + 1; y + 3 < by + bh - 1; y += 4) {
    for (let x = lotX0; x + 1 <= lotX1; x += 3) if (R.chance(0.55)) { const c = extPlace('car', x, y, 2, 3); if (c) c.hue = R.pick([0, 210, 30, 120, 270, 50, 190]); }
  }
  const treeSideX0 = parkLeft ? bx + bw + 2 : 1, treeSideX1 = parkLeft ? W - 2 : bx - 3;
  for (let k = 0; k < 40; k++) {
    const x = R.int(1, W - 2), y = R.int(1, by - 3 >= 1 ? H - 2 : H - 2);
    if (L.floor[idx(x, y)] !== FL.GRASS) continue;
    const nearSide = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => inB(x + dx, y + dy) && L.floor[idx(x + dx, y + dy)] !== FL.GRASS);
    if (nearSide || (x >= treeSideX0 && x <= treeSideX1 && R.chance(0.3))) continue;
    if (R.chance(0.6)) extPlace('tree', x, y, 1, 1, { tall: true }); else extPlace('bush', x, y, 1, 1);
  }
  // contenedor cerca de la puerta trasera
  if (backDoor) {
    const ox = backDoor.ty === by ? 0 : backDoor.tx === bx ? -1 : 1, oy = backDoor.ty === by ? -1 : 0;
    for (let a = 0; a < 30; a++) {
      const x = backDoor.tx + ox * 3 + R.int(-3, 3), y = backDoor.ty + oy * 3 + R.int(-2, 2);
      const p = (ox ? extPlace('dumpster', x, y, 1, 2) : extPlace('dumpster', x, y, 2, 1));
      if (p) { inter('closet', p, { cap: 4, hidden: 0, dumpster: true }); break; }
    }
  }
  // cuadro eléctrico en una pared lateral exterior
  {
    const side = parkLeft ? 1 : -1; const X = side > 0 ? bx + bw : bx - 1;
    const y = R.int(by + 2, by + bh - 3);
    L.fuse = inter('fuse', null, { x: (X + 0.5) * T, y: (y + 0.5) * T, wd: side > 0 ? 'w' : 'e' });
  }
  // furgoneta
  const vanLeft = R.chance(0.5);
  const vtx = vanLeft ? bx + 1 : bx + bw - 6;
  L.van = { tx: vtx, ty: roadTop, w: 5, h: 2, x0: vtx * T, y0: roadTop * T, x1: (vtx + 5) * T, y1: (roadTop + 2) * T };
  L.vanZone = { x0: L.van.x0 - 8, y0: L.van.y0 - T * 1.2, x1: L.van.x1 + 8, y1: L.van.y1 + 6 };
  L.playerStart = { x: (vtx + 2.5) * T, y: (roadTop - 1) * T + 6 };
  L.policeSpawns = [{ x: 1.6 * T, y: (roadTop + 3.5) * T }, { x: (W - 1.6) * T, y: (roadTop + 3.5) * T }, { x: 1.6 * T, y: (roadTop + 1) * T }, { x: (W - 1.6) * T, y: (roadTop + 1) * T }];
  L.policeSpawnsBack = [{ x: (W / 2) * T, y: 1.6 * T }, { x: 2 * T, y: 2 * T }, { x: (W - 2) * T, y: 2 * T }];

  // --- luces ---
  const lightCol = { boveda: '#bfe0ff', servidores: '#7fd0ff', casino: '#ffcf7a', seguridad: '#bfffd8', galeria: '#ffe6bf', oficina: '#fff0d0' };
  for (const r of L.rooms) {
    const n = Math.max(1, Math.round(r.w * r.h / 28));
    const cols = Math.max(1, Math.round(Math.sqrt(n * r.w / r.h))), rows = Math.max(1, Math.ceil(n / cols));
    const dark = night && !tg.alwaysOpen && r.role !== 'boveda' && R.chance(0.33);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      L.lights.push({ x: (r.x + r.w * (i + 0.5) / cols) * T, y: (r.y + r.h * (j + 0.5) / rows) * T, r: clamp(Math.sqrt(r.w * r.h / n) * T * 1.15, 4.5 * T, 10 * T), i: 0.95, room: r.id, on: !dark, col: lightCol[r.role] || '#fff4e0' });
    }
  }
  for (let x = 3; x < W - 2; x += 7) L.lights.push({ x: x * T, y: (by + bh + 2) * T + 4, r: 6.5 * T, i: 0.85, room: -1, on: true, col: '#ffb766', lamp: true });
  for (let x = 6; x < W - 2; x += 9) L.lights.push({ x: x * T, y: (roadBot + 1) * T + 10, r: 6 * T, i: 0.8, room: -1, on: true, col: '#ffb766', lamp: true });
  for (let y = by + 2; y < by + bh; y += 7) L.lights.push({ x: (parkLeft ? (lotX0 + lotX1) / 2 : (lotX0 + lotX1) / 2) * T, y: y * T, r: 6 * T, i: 0.7, room: -1, on: true, col: '#d8f0ff', lamp: true });
  if (backDoor) L.lights.push({ x: (backDoor.tx + 0.5) * T + (backDoor.axis === 'v' ? (backDoor.tx === bx ? -T : T) : 0), y: (backDoor.ty + 0.5) * T + (backDoor.axis === 'h' ? -T : 0), r: 4 * T, i: 0.75, room: -1, on: true, col: '#ffd27a', lamp: true });

  // --- utilidades de habitaciones ---
  function randFree(room, avoidKeep) {
    for (let a = 0; a < 60; a++) { const x = R.int(room.x, room.x + room.w - 1), y = R.int(room.y, room.y + room.h - 1); if (isFree(x, y) && !(avoidKeep && keep[idx(x, y)])) return { x: (x + 0.5) * T, y: (y + 0.5) * T }; }
    return { x: room.cx, y: room.cy };
  }
  L.randFree = randFree;
  function randOutside() {
    for (let a = 0; a < 100; a++) { const x = R.int(2, W - 3), y = R.int(2, roadTop - 1); const i = idx(x, y); if (L.tile[i] === TL.OUT && L.prop[i] < 0 && (L.floor[i] === FL.SIDEWALK)) return { x: (x + 0.5) * T, y: (y + 0.5) * T }; }
    return { x: T * 3, y: T * 3 };
  }

  // --- conductos de ventilación: atajos para gatear en silencio entre dos salas (sobre todo de una pública a una restringida) ---
  L.vents = [];
  {
    const cands = [];
    for (let y = by + 1; y < by + bh - 1; y++) for (let x = bx + 1; x < bx + bw - 1; x++) {
      const i = idx(x, y); if (L.tile[i] !== TL.WALL || L.wallStyle[i] === 2) continue;
      let a, b, axis;
      if (isFree(x - 1, y) && isFree(x + 1, y) && L.tile[idx(x, y - 1)] === TL.WALL && L.tile[idx(x, y + 1)] === TL.WALL) { a = [x - 1, y]; b = [x + 1, y]; axis = 'v'; }
      else if (isFree(x, y - 1) && isFree(x, y + 1) && L.tile[idx(x - 1, y)] === TL.WALL && L.tile[idx(x + 1, y)] === TL.WALL) { a = [x, y - 1]; b = [x, y + 1]; axis = 'h'; }
      else continue;
      const ra = L.room[idx(a[0], a[1])], rb = L.room[idx(b[0], b[1])]; if (ra < 0 || rb < 0 || ra === rb) continue;
      const A = L.rooms[ra], B = L.rooms[rb]; if (A.role === 'boveda' || B.role === 'boveda') continue;
      if (keep[idx(a[0], a[1])] || keep[idx(b[0], b[1])]) continue;
      cands.push({ x, y, a, b, axis, rooms: [ra, rb], score: (A.pub !== B.pub ? 3 : 0) + (A.role === 'seguridad' || B.role === 'seguridad' ? 1.5 : 0) + R() * 1.5 });
    }
    cands.sort((p, q) => q.score - p.score);
    const nv = Math.min(cands.length, 1 + (L.rooms.length > 7 ? 1 : 0) + (R.chance(0.4) ? 1 : 0));
    for (const c of cands) {
      if (L.vents.length >= nv) break;
      if (L.vents.some(v => Math.abs(v.tx - c.x) + Math.abs(v.ty - c.y) < 6 || (v.rooms.includes(c.rooms[0]) && v.rooms.includes(c.rooms[1])))) continue;
      L.vents.push({ tx: c.x, ty: c.y, axis: c.axis, rooms: c.rooms, x: (c.x + 0.5) * T, y: (c.y + 0.5) * T, a: { x: (c.a[0] + 0.5) * T, y: (c.a[1] + 0.5) * T }, b: { x: (c.b[0] + 0.5) * T, y: (c.b[1] + 0.5) * T } });
      keep[idx(c.a[0], c.a[1])] = keep[idx(c.b[0], c.b[1])] = 1;
    }
  }
  // --- guardias ---
  let ng = R.int(tg.guards[0], tg.guards[1]) + diff.guards + (has('refuerzos') ? 2 : 0) - (contract.assets?.includes('topo') ? 1 : 0);
  ng = Math.max(1, ng);
  const restrictedRooms = L.rooms.filter(r => !r.pub || !open);
  const allRooms = L.rooms;
  if (sec) { const p = L.terminal ? { x: L.terminal.x + (L.terminal.prop.w > 1 ? 0 : 0), y: L.terminal.prop.y1 + 14 } : randFree(sec, true); L.guardSpecs.push({ x: p.x, y: Math.min(p.y, (sec.y + sec.h - 0.5) * T), post: true, operator: true, ang: -Math.PI / 2, route: [] }); ng--; }
  if (vault && ng > 2 && R.chance(0.7)) { const d = vault.doors[0]; if (d) { const o = d.rooms[0] === vault.id ? d.rooms[1] : d.rooms[0]; if (o >= 0) { const r = L.rooms[o]; const p = randFree(r, true); L.guardSpecs.push({ x: p.x, y: p.y, post: true, ang: Math.atan2(d.y - p.y, d.x - p.x), route: [] }); ng--; } } }
  if (night && ng > 1) { // patrulla exterior
    // ronda exterior por la parte trasera y los laterales (la fachada la vigila la cámara)
    const cs = [[bx - 1, by + Math.floor(bh * 0.55)], [bx - 1, by - 1], [bx + Math.floor(bw / 2), by - 1], [bx + bw, by - 1], [bx + bw, by + Math.floor(bh * 0.55)]];
    const route = cs.map(([x, y]) => ({ x: (x + 0.5) * T, y: (y + 0.5) * T, wait: R.range(1.5, 3.5) }));
    if (R.chance(0.5)) route.reverse();
    route.push(...route.slice(1, -1).reverse());
    L.guardSpecs.push({ x: route[0].x, y: route[0].y, route, outside: true }); ng--;
  }
  for (let g = 0; g < ng; g++) {
    const route = []; const n = R.int(3, 5);
    for (let k = 0; k < n; k++) { const r = R.chance(0.75) && restrictedRooms.length ? R.pick(restrictedRooms) : R.pick(allRooms); if (r.role === 'boveda') continue; const p = randFree(r, true); route.push({ x: p.x, y: p.y, wait: R.range(1.5, 4) }); }
    if (route.length < 2) { const p = randFree(lobby, true); route.push({ x: p.x, y: p.y, wait: 2 }); const q = randFree(R.pick(allRooms.filter(r => r.role !== 'boveda')), true); route.push({ x: q.x, y: q.y, wait: 2 }); }
    L.guardSpecs.push({ x: route[0].x, y: route[0].y, route });
  }
  // --- civiles ---
  if (open) {
    const nc = R.int(tg.civs[0], tg.civs[1]);
    for (let c = 0; c < nc; c++) {
      const pts = []; for (let k = 0; k < 4; k++) { const r = R.pick(pubList); pts.push(randFree(r, true)); }
      L.civSpecs.push({ x: pts[0].x, y: pts[0].y, points: pts, staff: false });
    }
    const ns = R.int(tg.staff[0], tg.staff[1]);
    const staffRooms = L.rooms.filter(r => !r.pub && r.role !== 'boveda' && r.role !== 'seguridad');
    for (let c = 0; c < ns && staffRooms.length; c++) {
      const r = R.pick(staffRooms); const pts = [randFree(r, true), randFree(r, true), randFree(R.pick(staffRooms), true)];
      L.civSpecs.push({ x: pts[0].x, y: pts[0].y, points: pts, staff: true, manager: c === 0 && L.hasKeycardDoors });
    }
    // transeúntes por la acera
    for (let c = 0, nP = R.int(1, 2); c < nP; c++) { const pts = [randOutside(), randOutside(), randOutside()]; L.civSpecs.push({ x: pts[0].x, y: pts[0].y, points: pts, staff: false, outside: true }); }
  }
  // --- cámaras ---
  let ncam = R.int(tg.cams[0], tg.cams[1]) + (has('camaras') ? 3 : 0);
  const camRooms = R.shuffle(L.rooms.slice());
  if (vault) { camRooms.splice(camRooms.indexOf(vault), 1); camRooms.unshift(vault); }
  const usedCorners = new Set();
  for (let k = 0; k < camRooms.length * 2 && ncam > 0; k++) {
    const r = camRooms[k % camRooms.length];
    const corners = [[r.x, r.y, 1, 1], [r.x + r.w - 1, r.y, -1, 1], [r.x, r.y + r.h - 1, 1, -1], [r.x + r.w - 1, r.y + r.h - 1, -1, -1]];
    const c = corners[R.int(0, 3)]; const key = c[0] + ',' + c[1]; if (usedCorners.has(key)) continue; usedCorners.add(key);
    const px = (c[0] + (c[2] > 0 ? 0 : 1)) * T + c[2] * 5, py = (c[1] + (c[3] > 0 ? 0 : 1)) * T + c[3] * 5;
    L.camSpecs.push({ x: px, y: py, base: Math.atan2(r.cy - py, r.cx - px), sweep: R.range(0.45, 0.7), speed: R.range(0.35, 0.6), phase: R.range(0, TAU), room: r.id });
    ncam--;
  }
  // cámara exterior en la fachada
  { const leftC = L.van.tx > bx + bw / 2; L.camSpecs.push({ x: (leftC ? bx - 0.15 : bx + bw + 0.15) * T, y: (by + bh + 0.15) * T, base: leftC ? 0.12 : Math.PI - 0.12, sweep: 0.28, speed: 0.3, phase: R.range(0, TAU), room: -1, outside: true, range: 210 }); }
  // --- láseres ---
  let nl = tg.lasers + (has('laseres') ? 2 : 0);
  const laserRooms = [];
  if (vault && nl > 0) laserRooms.push(vault);
  for (const r of L.rooms) if (r.role === 'galeria' || r.role === 'servidores') laserRooms.push(r);
  for (let k = 0; k < laserRooms.length * 3 && nl > 0; k++) {
    const r = laserRooms[k % laserRooms.length];
    if (r.h < 4) continue;
    const row = R.int(r.y + 1, r.y + r.h - 2);
    const mode = R.pick(['blink', 'sweep', 'blink']);
    L.laserSpecs.push({ x0: r.x * T + 3, x1: (r.x + r.w) * T - 3, y: (row + 0.5) * T, mode, period: R.range(2.4, 4), duty: R.range(0.55, 0.7), phase: R.range(0, 10), ymin: (r.y + 0.6) * T, ymax: (r.y + r.h - 0.6) * T, speed: R.range(38, 60), room: r.id });
    nl--;
  }
  // valor total disponible
  let total = 0;
  for (const it of L.inter) {
    if (it.kind === 'pocket' || it.kind === 'depbox' || it.kind === 'server') total += it.value;
    else if (it.kind === 'case') total += it.value;
    else if (it.kind === 'pile') total += it.bags * it.per;
    else if (it.kind === 'safe') total += it.content.bags * it.content.per;
    else if (it.kind === 'painting') total += it.value;
  }
  L.totalValue = total;
  let pocket = 0; const bagVals = [];
  for (const it of L.inter) {
    if (it.kind === 'pocket' || it.kind === 'depbox' || it.kind === 'server') pocket += it.value;
    else if (it.kind === 'pile') for (let b = 0; b < it.bags; b++) bagVals.push(it.per);
    else if (it.kind === 'safe') for (let b = 0; b < it.content.bags; b++) bagVals.push(it.content.per);
    else if (it.kind === 'painting') bagVals.push(it.value);
  }
  const cases = L.inter.filter(i => i.kind === 'case').reduce((a, i) => a + i.value, 0);
  bagVals.sort((a, b) => b - a);
  const top = bagVals.slice(0, tg.stars + 1).reduce((a, b) => a + b, 0);
  L.minTake = Math.max(1500, Math.round((0.35 * pocket + 0.25 * cases + 0.75 * top) / 500) * 500);
  if (tg.special) L.specialValue = Math.round(tg.special.value * lootMul / 100) * 100;
  return L;
}
