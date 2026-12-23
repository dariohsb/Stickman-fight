// Campo de batalla — Conquista: dos bandos, cinco puntos de captura, refuerzos (tickets) y reaparición.
// El estado de la partida (plantilla de jugadores, puntos, refuerzos, marcador) está separado de la IA y del DOM:
// cada «plaza» de la plantilla la ocupa hoy un bot o el jugador; para jugar en línea bastaría con que otras plazas
// las ocupen personas.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WEAPONS } from './weapons.js';
import { BattleUI } from './cqui.js';
import { CLASSES, STREAK, classOf } from './classes.js';

const C3 = { ally: new THREE.Color(0x3d6fc0), axis: new THREE.Color(0xb03a2a), none: new THREE.Color(0xd8d0bc) };
// tamaño de cada bando (jugador incluido) según la calidad: en móvil modesto, menos soldados a la vez
const SIZE = { baja: 7, media: 9, alta: 12, ultra: 12 };
const NAMES = {
  ally: ['Miller', 'Kowalski', "O'Brien", 'Russo', 'Jackson', 'Walker', 'Hayes', 'Novak', 'Brooks', 'Carter', 'Reyes', 'Doyle', 'Parker', 'Sullivan'],
  axis: ['Becker', 'Krause', 'Vogel', 'Hartmann', 'Lehmann', 'Brandt', 'Winter', 'Seidel', 'Kraus', 'Lang', 'Roth', 'Engel', 'Kuhn', 'Busch']
};
// puntuación
const PTS = { kill: 100, head: 25, capture: 150, neutral: 50, defend: 30 };
// condecoraciones: puntos extra por hazañas
const MEDALS = { doble: ['Doble baja', 50], triple: ['Triple baja', 100], lejos: ['Tiro lejano', 50], culata: ['Culatazo', 50], venganza: ['Venganza', 25], racha: ['Imparable', 100] };
const other = (t) => t === 'ally' ? 'axis' : 'ally';

export class Conquest {
  constructor(game) {
    this.g = game; const L = game.level, rz = L.roadZ;
    this.points = [
      { id: 'A', name: 'Puesto avanzado', x: -62, z: 0, r: 10 },
      { id: 'B', name: 'Calle mayor', x: -22, z: 1, r: 9 },
      { id: 'C', name: 'La plaza', x: L.flak.x, z: L.flak.z + 3, r: 11 },
      { id: 'D', name: 'El huerto', x: 72, z: 24, r: 11 },
      { id: 'E', name: 'Cruce del este', x: 98, z: -10, r: 11 }
    ];
    for (const p of this.points) { const w = game.world.nearestWalkable(p.x, p.z, 6) || p; p.x = w.x; p.z = w.z; p.y = game.world.heightAt(p.x, p.z); p.prog = 0; p.owner = null; p.contested = false; p.n = { ally: 0, axis: 0 }; p.who = []; }
    // bases a la misma distancia de la plaza (C), que es el punto central
    this.bases = { ally: { x: -104, z: rz(-104) + 2, yaw: 0 }, axis: { x: 128, z: rz(128) - 2, yaw: Math.PI } };
    this.tickets = { ally: 120, axis: 120 }; this.maxTickets = 120;
    this.bleedT = 0; this.objT = 0; this.captured = 0; this.streak = 0; this.bestStreak = 0; this.strike = false; this.recon = 0; this.medals = 0; this.multi = 0; this.lastKillT = -9; this.nemesis = null; this.warned = {};
    this.size = SIZE[game.app.settings.quality] || 9;
    // plantilla: una plaza por soldado; la primera aliada es el jugador
    this.roster = [];
    for (const team of ['ally', 'axis']) {
      const names = NAMES[team].slice().sort(() => Math.random() - 0.5);
      for (let i = 0; i < this.size; i++) this.roster.push({ team, name: names[i % names.length], k: 0, d: 0, pts: 0, bot: null, wait: 0 });
    }
    this.me = this.roster[0]; this.me.name = 'Tú'; this.me.isMe = true;
    this.makeFlags();
    for (const s of this.roster) if (!s.isMe) this.spawnBot(s, true);
    const b = this.bases.ally; game.p.pos.set(b.x, game.world.heightAt(b.x, b.z), b.z); game.p.yaw = b.yaw;
    this.ui = new BattleUI(this);
    this.updateObjective(true);
    game.radio('Mando', 'Conquista: toma y defiende los puntos A–E. Cada punto que controles más que el enemigo le resta refuerzos.');
  }
  // ---------- banderas en los puntos ----------
  makeFlags() {
    const s = this.g.scene; this.flagGroup = new THREE.Group(); s.add(this.flagGroup);
    const poleG = new THREE.CylinderGeometry(0.05, 0.06, 7, 8).translate(0, 3.5, 0), poleM = new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: 0.6, metalness: 0.4 });
    const flagG = new THREE.PlaneGeometry(1.5, 0.95, 6, 1).translate(0.77, 0, 0);
    // las 5 banderas se dibujan juntas: mástiles en una sola malla, telas como instancias (color por bandera)
    // y anillos en una malla con color por vértice: 3 llamadas de dibujo en vez de 15 (y 2 de sombra en vez de 10)
    const pts = this.points, rings = [];
    const poles = new THREE.Mesh(mergeGeometries(pts.map(p => poleG.clone().translate(p.x, p.y, p.z))), poleM); poles.castShadow = true;  poleG.dispose();
    const flags = this.flags = new THREE.InstancedMesh(flagG, new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide }), pts.length);
    flags.castShadow = true; flags.intersectsFrustum = (f) => f.phase !== 1;
    pts.forEach((p, i) => {
      p.col = C3.none.clone(); p.fi = i; flags.setColorAt(i, p.col);
      // anillo en el suelo que marca la zona (se ve de cerca, sin ocupar pantalla)
      rings.push(new THREE.RingGeometry(p.r - 0.25, p.r, 48).rotateX(-Math.PI / 2).translate(p.x, p.y + 0.06, p.z));
    });
    const rg = mergeGeometries(rings); rings.forEach(r => r.dispose());
    rg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(rg.attributes.position.count * 3), 3));
    let o = 0; for (const p of pts) { p.rv = [o, rings[p.fi].attributes.position.count]; o += p.rv[1]; }
    const ring = this.rings = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35, depthWrite: false })); ring.renderOrder = 3;
    this.flagGroup.add(poles, flags, ring);
    this._fo = new THREE.Object3D();
    for (const p of pts) this.setFlag(p, 0, 0);
  }
  // altura (0-1), giro y color de la bandera de un punto
  setFlag(p, k, rot) {
    const o = this._fo; o.position.set(p.x, p.y + 1.6 + k * 4.9, p.z); o.rotation.set(0, rot, 0); o.updateMatrix();
    this.flags.setMatrixAt(p.fi, o.matrix); this.flags.instanceMatrix.needsUpdate = true;
    this.flags.setColorAt(p.fi, p.col); this.flags.instanceColor.needsUpdate = true;
    const ca = this.rings.geometry.attributes.color, a = p.rv[0], n = p.rv[1];
    if (ca.getX(a) !== p.col.r || ca.getY(a) !== p.col.g || ca.getZ(a) !== p.col.b) { for (let i = a; i < a + n; i++) ca.setXYZ(i, p.col.r, p.col.g, p.col.b); ca.needsUpdate = true; }
  }
  // ---------- refuerzos ----------
  // puntos donde puede reaparecer un bando: los suyos sin enemigos dentro
  spawnable(team) { return this.points.filter(p => p.owner === team && !p.contested && p.n[other(team)] === 0); }
  spawnAt(team, where) {
    const W = this.g.world, p = where && where !== 'base' ? this.points.find(q => q.id === where) : null;
    if (p) for (let k = 0; k < 14; k++) {
      const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 6, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
      if (W.walkable(x, z)) return { x, z, yaw: this.yawToFront(team, x, z) };
    }
    const b = this.bases[team], x = b.x + (Math.random() - 0.5) * 10, z = b.z + (Math.random() - 0.5) * 12, w = W.nearestWalkable(x, z, 5) || { x, z };
    return { x: w.x, z: w.z, yaw: b.yaw };
  }
  // al reaparecer se mira hacia el punto ajeno más cercano
  yawToFront(team, x, z) {
    let best = null, bd = 1e9; for (const p of this.points) if (p.owner !== team) { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
    return best ? Math.atan2(best.z - z, best.x - x) : this.bases[team].yaw;
  }
  // la IA reaparece en el punto propio más adelantado (el más cercano a uno que no es suyo)
  frontPoint(team) {
    const own = this.spawnable(team), rest = this.points.filter(p => p.owner !== team);
    let best = null, bd = 1e9;
    for (const p of own) { const d = Math.min(1e9, ...rest.map(o => Math.hypot(o.x - p.x, o.z - p.z))); if (d < bd) { bd = d; best = p; } }
    return best ? best.id : 'base';
  }
  spawnBot(slot, initial) {
    const s = this.spawnAt(slot.team, initial ? 'base' : this.frontPoint(slot.team));
    const bot = this.g.spawn({ team: slot.team, role: Math.random() < 0.32 ? 'smg' : 'rifle', x: s.x, z: s.z, yaw: s.yaw });
    bot.cq = true; bot.slot = slot; slot.bot = bot; this.pickObjective(bot);
    return bot;
  }
  // ---------- objetivos de la IA ----------
  pickObjective(b) {
    const team = b.team, enemy = other(team);
    // puntos que interesan: los que no son nuestros y los nuestros atacados; peso por cercanía
    const cand = this.points.map(p => {
      const d = Math.hypot(p.x - b.pos.x, p.z - b.pos.z);
      const w = p.owner === team ? (p.contested || p.n[enemy] > 0 ? 2.2 : 0.25) : p.owner === enemy ? 1 : 1.4;
      // reparto: no todos al mismo punto, y algo más de ayuda donde está el jugador
      let n = 0; for (const o of this.g.bots) if (o !== b && o.alive && o.team === team && o.obj === p) n++;
      const help = team === 'ally' && Math.hypot(p.x - this.g.p.pos.x, p.z - this.g.p.pos.z) < p.r + 12 ? 1.5 : 1;
      return { p, w: w * help / (1 + d / 40) / (1 + n * 0.35) };
    });
    let r = Math.random() * cand.reduce((s, c) => s + c.w, 0), pick = cand[0].p;
    for (const c of cand) { r -= c.w; if (r <= 0) { pick = c.p; break; } }
    b.obj = pick; b.objT = 12 + Math.random() * 10; b.anchor = { x: pick.x, z: pick.z, r: pick.r + 8 };
  }
  // ---------- bucle ----------
  update(dt) {
    const g = this.g;
    // presencia en cada punto y avance de la captura
    for (const p of this.points) { p.n.ally = 0; p.n.axis = 0; p.who.length = 0; }
    for (const a of g.actors) {
      if (!a.alive) continue;
      for (const p of this.points) if (Math.abs(a.pos.y - p.y) < 5 && Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < p.r) { p.n[a.team]++; p.who.push(a.isPlayer ? this.me : a.slot); }
    }
    for (const p of this.points) {
      const d = Math.max(-3, Math.min(3, p.n.ally - p.n.axis)); p.contested = p.n.ally > 0 && p.n.axis > 0;
      const before = p.owner;
      if (d !== 0) p.prog = Math.max(-1, Math.min(1, p.prog + d * 0.11 * dt));
      else if (!p.contested && p.owner && p.n[p.owner] > 0) p.prog += ((p.owner === 'ally' ? 1 : -1) - p.prog) * Math.min(1, dt * 0.5); // los dueños restauran
      if (p.owner === 'ally' && p.prog <= 0) p.owner = null; if (p.owner === 'axis' && p.prog >= 0) p.owner = null;
      if (!p.owner && p.prog >= 1) p.owner = 'ally'; if (!p.owner && p.prog <= -1) p.owner = 'axis';
      if (p.owner !== before) this.onFlip(p, before);
      // bandera: sube con el avance y toma el color de quien la tiene
      const k = Math.abs(p.prog), side = p.prog > 0 ? 'ally' : 'axis';
      p.col.copy(C3.none).lerp(C3[side], k); this.setFlag(p, k, Math.sin(g.time * 1.3 + p.x) * 0.25);
    }
    // sangría de refuerzos: quien tiene más puntos desgasta al otro
    const own = { ally: 0, axis: 0 }; for (const p of this.points) if (p.owner) own[p.owner]++;
    const lead = own.ally - own.axis;
    if (lead !== 0) { this.bleedT += dt * Math.abs(lead); if (this.bleedT >= 8) { this.bleedT -= 8; this.lose(lead > 0 ? 'axis' : 'ally', 1); } } else this.bleedT = 0;
    // bots: objetivo
    for (const b of g.bots) if (b.alive) { b.objT -= dt; if (b.objT <= 0 || (b.obj && b.obj.owner === b.team && !b.obj.contested && b.obj.n[other(b.team)] === 0 && Math.random() < dt * 0.15)) this.pickObjective(b); }
    // retirada de caídos (el cuerpo se queda un rato)
    for (let i = g.bots.length - 1; i >= 0; i--) { const b = g.bots[i]; if (!b.alive && b.deadT > 9) { b.dispose(); g.bots.splice(i, 1); } }
    // reaparición de cada plaza ocupada por un bot
    for (const s of this.roster) {
      if (s.isMe || (s.bot && s.bot.alive)) continue;
      s.wait -= dt; if (s.wait <= 0 && this.tickets[s.team] > 0) this.spawnBot(s, false);
    }
    // jugador caído / recién reaparecido
    const P = g.p;
    if (P.dead && this.playerRespawn != null) this.playerRespawn -= dt;
    if (P.protT > 0) P.protT -= dt; if (this.recon > 0) this.recon -= dt;
    this.objT -= dt; if (this.objT <= 0) this.updateObjective();
    // avisos de pocos refuerzos
    for (const t of ['ally', 'axis']) if (this.tickets[t] <= 30 && !this.warned[t]) { this.warned[t] = true; g.radio('Mando', t === 'ally' ? '¡Nos quedan pocos refuerzos! Hay que recuperar puntos.' : 'El enemigo está casi sin refuerzos. ¡Un último empujón!', t === 'ally'); }
    this.ui.update(dt);
    if (!g.ended && (this.tickets.ally <= 0 || this.tickets.axis <= 0)) { this.ui.closeSpawn(); g.finish(this.tickets.ally > 0); }
  }
  lose(team, n) { this.tickets[team] = Math.max(0, this.tickets[team] - n); }
  award(slot, n, why) { if (!slot) return; slot.pts += n; if (slot.isMe) this.ui.score(why, n); }
  onFlip(p, before) {
    const g = this.g, P = g.p.pos, near = !g.p.dead && Math.hypot(P.x - p.x, P.z - p.z) < p.r;
    if (p.owner) { for (const s of p.who) if (s && s.team === p.owner) this.award(s, PTS.capture, 'Punto ' + p.id + ' capturado'); }
    else if (before) { for (const s of p.who) if (s && s.team !== before) this.award(s, PTS.neutral, 'Punto ' + p.id + ' neutralizado'); }
    if (p.owner === 'ally') { g.radio('Mando', `Punto ${p.id} — ${p.name} capturado.`); if (near) this.captured++; g.audio.click(0, 0.25, 980); }
    else if (p.owner === 'axis') g.radio('Mando', `Hemos perdido el punto ${p.id} — ${p.name}.`, true);
    else if (before === 'ally') g.radio('Mando', `¡El enemigo está tomando ${p.id}!`, true);
    for (const b of g.bots) if (b.alive && b.obj === p && Math.random() < 0.5) this.pickObjective(b);
    this.updateObjective(true);
  }
  // el marcador del jugador apunta al punto que conviene: el más cercano que no es nuestro (o uno nuestro atacado)
  updateObjective(force) {
    const g = this.g; this.objT = 1.5; const P = g.p.pos;
    let best = null, bd = 1e9;
    for (const p of this.points) { const want = p.owner !== 'ally' || p.contested; if (!want) continue; const d = Math.hypot(p.x - P.x, p.z - P.z) * (p.contested ? 0.6 : 1); if (d < bd) { bd = d; best = p; } }
    if (!best) best = this.points[2];
    if (force || !g.objective || g.objective.cq !== best) {
      const verb = best.owner === 'ally' ? 'Defiende' : best.owner === 'axis' ? 'Captura' : 'Toma';
      g.setObjective(`${verb} ${best.id} — ${best.name}`, 'Quédate en la zona para capturarla. Cada punto de más resta refuerzos al enemigo.', { x: best.x, z: best.z });
      g.objective.cq = best;
    }
  }
  // ---------- bajas ----------
  slotOf(a) { return !a ? null : a.isPlayer ? this.me : a.slot || null; }
  onKill(victim, by, zone, how) {
    const vs = this.slotOf(victim), ks = this.slotOf(by);
    this.lose(victim.team, 1);
    if (vs) { vs.d++; vs.wait = 5 + Math.random() * 4; }
    if (ks && ks !== vs && by.team !== victim.team) {
      ks.k++; this.award(ks, PTS.kill, 'Baja');
      if (zone === 'head') this.award(ks, PTS.head, 'Disparo a la cabeza');
      // matar a quien ataca un punto propio (o desde dentro de uno) cuenta como defensa
      const vp = victim.pos, kp = by.pos;
      for (const p of this.points) if (p.owner === by.team && (Math.hypot(vp.x - p.x, vp.z - p.z) < p.r + 6 || Math.hypot(kp.x - p.x, kp.z - p.z) < p.r)) { this.award(ks, PTS.defend, 'Defensa de ' + p.id); break; }
    }
    if (ks && ks.isMe && vs && vs !== ks && by.team !== victim.team) this.heroics(victim, vs, how);
    const wk = how === 'arty' ? 'Artillería' : how === 'melee' ? 'Culatazo' : how === 'grenade' ? 'Granada' : !by ? '' : by.isPlayer ? WEAPONS[this.g.p.weapon.key].short : by.weapon && WEAPONS[by.weapon] ? WEAPONS[by.weapon].short : '';
    this.ui.feed(ks, wk || '—', vs, zone === 'head');
  }
  // ---------- rachas y condecoraciones del jugador ----------
  medal(k) { const [name, n] = MEDALS[k]; this.medals++; this.me.pts += n; this.ui.medal(name, n); }
  heroics(victim, vs, how) {
    const g = this.g, P = g.p.pos;
    this.multi = g.time - this.lastKillT < 4 ? this.multi + 1 : 1; this.lastKillT = g.time;
    if (this.multi === 2) this.medal('doble'); else if (this.multi === 3) this.medal('triple');
    if (how === 'melee') this.medal('culata');
    if (!how && Math.hypot(victim.pos.x - P.x, victim.pos.z - P.z) > 70) this.medal('lejos');
    if (this.nemesis === vs) { this.medal('venganza'); this.nemesis = null; }
    // las bajas de la artillería no alimentan la racha: si no, una llamaría a la siguiente
    if (how === 'arty' || g.p.dead) return;
    this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak);
    if (this.streak === STREAK.recon) { this.recon = 25; g.radio('Mando', 'Buena racha. Reconocimiento: te marcamos al enemigo en la brújula.'); g.audio.notes([660, 880]); }
    if (this.streak % STREAK.strike === 0) { this.strike = true; g.radio('Mando', 'Artillería a tu disposición. Apunta al objetivo y pídela.'); g.audio.notes([660, 880, 1100]); }
    if (this.streak === 10) this.medal('racha');
  }
  // artillería sobre el punto al que se mira
  callStrike() {
    const g = this.g, p = g.p; if (!this.strike || p.dead || g.ended) return;
    const e = p.eyePos(new THREE.Vector3()), f = p.forward(new THREE.Vector3()), h = g.world.raycast(e, f, 160);
    let x, z; if (h) { x = h.point.x; z = h.point.z; } else { const l = Math.hypot(f.x, f.z) || 1; x = e.x + f.x / l * 90; z = e.z + f.z / l * 90; }
    if (Math.hypot(x - p.pos.x, z - p.pos.z) < 16) { g.radio('Mando', 'Demasiado cerca de tu posición. Apunta más lejos.', true); return; }
    this.strike = false; g.radio('Tú', '¡Fuego de artillería sobre mi marca!'); g.audio.click(0, 0.3, 1500);
    for (let i = 0; i < 8; i++) {
      const a = Math.random() * 6.283, r = i ? Math.sqrt(Math.random()) * 9 : 0, sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r, t = 2.6 + i * 0.5 + Math.random() * 0.25, y = g.world.groundAt(sx, sz, 50);
      g.later(t - 1, () => { if (!g.ended) g.audio.whistle(sx, y, sz, 1); });
      g.later(t, () => { if (!g.ended) g.explode(new THREE.Vector3(sx, y + 0.15, sz), 1.15, g.player, { how: 'arty', spare: 'ally' }); });
    }
  }
  // ---------- jugador ----------
  playerDied() {
    const g = this.g, by = g.p.lastHit || null;
    this.onKill(g.player, by, g.p.lastZone, g.p.lastHow);
    this.streak = 0; this.multi = 0; if (by && by.slot) this.nemesis = by.slot;
    this.playerRespawn = 5; g.vm.root.visible = false;
    this.killer = by && by.slot ? { name: by.slot.name, weapon: by.weapon && WEAPONS[by.weapon] ? WEAPONS[by.weapon].short : '', how: g.p.lastHow } : null;
    if (this.tickets.ally <= 0) return;
    // el jugador ve su caída un momento antes de que se abra la pantalla de reaparición
    g.later(1.4, () => { if (g.p.dead && !g.ended) this.ui.openSpawn(); });
  }
  respawnPlayer(where, cls) {
    const g = this.g;
    if (where !== 'base' && !this.spawnable('ally').some(p => p.id === where)) where = 'base';
    const s = this.spawnAt('ally', where), lo = CLASSES[classOf(cls)];
    const old = g.p; g.p = new old.constructor(g, s.x, s.z, lo.weapons, lo.grenades); g.p.stats = old.stats; g.p.yaw = s.yaw; g.p.protT = 2.5;
    g.vm.root.visible = true; g.vm.set(g.p.weapon.key); g.hurtFlash = 0; this.playerRespawn = null;
    this.updateObjective(true);
  }
  board() {
    const by = (t) => this.roster.filter(s => s.team === t).sort((a, b) => b.pts - a.pts || b.k - a.k);
    return { ally: by('ally'), axis: by('axis') };
  }
  result() {
    const b = this.board(), all = [...b.ally, ...b.axis].sort((a, c) => c.pts - a.pts);
    return { tickets: { ...this.tickets }, deaths: this.me.d, kills: this.me.k, pts: this.me.pts, captured: this.captured, medals: this.medals, streak: this.bestStreak, rank: b.ally.indexOf(this.me) + 1, of: b.ally.length, best: all[0], board: b };
  }
  dispose() { this.ui.dispose(); this.g.scene.remove(this.flagGroup); this.flagGroup.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
}
