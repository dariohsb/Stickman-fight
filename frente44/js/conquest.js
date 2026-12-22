// Campo de batalla — Conquista: dos bandos, cinco puntos de captura, refuerzos (tickets) y reaparición.
// Hoy los demás combatientes son bots; el estado de la partida (puntos, tickets, bajas) está separado de la IA
// para poder sincronizarlo por red más adelante.
import * as THREE from 'three';

export const TEAM_COLOR = { ally: '#5b8fd6', axis: '#c8503e', none: '#d9d2c0' };
const C3 = { ally: new THREE.Color(0x3d6fc0), axis: new THREE.Color(0xb03a2a), none: new THREE.Color(0xd8d0bc) };
// tamaño de cada bando (jugador incluido) según la calidad: en móvil modesto, menos soldados a la vez
const SIZE = { baja: 7, media: 9, alta: 12, ultra: 12 };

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
    for (const p of this.points) { const w = game.world.nearestWalkable(p.x, p.z, 6) || p; p.x = w.x; p.z = w.z; p.y = game.world.heightAt(p.x, p.z); p.prog = 0; p.owner = null; p.contested = false; p.n = { ally: 0, axis: 0 }; }
    // bases a la misma distancia de la plaza (C), que es el punto central
    this.bases = { ally: { x: -104, z: rz(-104) + 2, yaw: 0 }, axis: { x: 128, z: rz(128) - 2, yaw: Math.PI } };
    this.tickets = { ally: 120, axis: 120 }; this.maxTickets = 120;
    this.bleedT = 0; this.objT = 0; this.respawnT = 0; this.captured = 0; this.deaths = 0;
    this.size = SIZE[game.app.settings.quality] || 9;
    this.makeFlags();
    // bandos: el jugador va con los aliados
    for (let i = 0; i < this.size - 1; i++) this.spawnBot('ally', true);
    for (let i = 0; i < this.size; i++) this.spawnBot('axis', true);
    const b = this.bases.ally; game.p.pos.set(b.x, game.world.heightAt(b.x, b.z), b.z); game.p.yaw = b.yaw;
    this.updateObjective(true);
    game.radio('Mando', 'Conquista: toma y defiende los puntos A–E. Cada punto que controles más que el enemigo le resta refuerzos.');
  }
  // ---------- banderas en los puntos ----------
  makeFlags() {
    const s = this.g.scene; this.flagGroup = new THREE.Group(); s.add(this.flagGroup);
    const poleG = new THREE.CylinderGeometry(0.05, 0.06, 7, 8).translate(0, 3.5, 0), poleM = new THREE.MeshStandardMaterial({ color: 0x5a5148, roughness: 0.6, metalness: 0.4 });
    const flagG = new THREE.PlaneGeometry(1.5, 0.95, 6, 1).translate(0.77, 0, 0);
    // anillo en el suelo que marca la zona (se ve de cerca, sin ocupar pantalla)
    for (const p of this.points) {
      const pole = new THREE.Mesh(poleG, poleM); pole.position.set(p.x, p.y, p.z); pole.castShadow = true;
      const fm = new THREE.MeshStandardMaterial({ color: C3.none.clone(), roughness: 0.9, side: THREE.DoubleSide });
      const flag = new THREE.Mesh(flagG, fm); flag.castShadow = true; pole.add(flag);
      const ring = new THREE.Mesh(new THREE.RingGeometry(p.r - 0.25, p.r, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C3.none.clone(), transparent: true, opacity: 0.35, depthWrite: false }));
      ring.position.set(p.x, p.y + 0.06, p.z); ring.renderOrder = 3;
      this.flagGroup.add(pole, ring); p.flag = flag; p.fm = fm; p.ring = ring;
    }
  }
  // ---------- refuerzos ----------
  spawnPoint(team) {
    // en el punto propio más adelantado (el más cercano a uno que no es nuestro) o, si no hay, en la base
    const own = this.points.filter(p => p.owner === team && !p.contested), other = this.points.filter(p => p.owner !== team);
    let best = null, bd = 1e9;
    for (const p of own) { const d = Math.min(...other.map(o => Math.hypot(o.x - p.x, o.z - p.z)), 1e9); if (d < bd) { bd = d; best = p; } }
    const W = this.g.world;
    if (best) for (let k = 0; k < 12; k++) {
      const a = Math.random() * Math.PI * 2, r = 4 + Math.random() * 6, x = best.x + Math.cos(a) * r, z = best.z + Math.sin(a) * r;
      if (W.walkable(x, z)) return { x, z, yaw: Math.atan2(best.z - z, best.x - x) };
    }
    const b = this.bases[team]; return { x: b.x + (Math.random() - 0.5) * 8, z: b.z + (Math.random() - 0.5) * 8, yaw: b.yaw };
  }
  spawnBot(team, initial) {
    const s = initial ? (() => { const b = this.bases[team]; return { x: b.x + (Math.random() - 0.5) * 12, z: b.z + (Math.random() - 0.5) * 14, yaw: b.yaw }; })() : this.spawnPoint(team);
    const w = this.g.world.nearestWalkable(s.x, s.z, 5) || s;
    const bot = this.g.spawn({ team, role: Math.random() < 0.32 ? 'smg' : 'rifle', x: w.x, z: w.z, yaw: s.yaw });
    bot.cq = true; this.pickObjective(bot);
    return bot;
  }
  // ---------- objetivos de la IA ----------
  pickObjective(b) {
    const team = b.team, enemy = team === 'ally' ? 'axis' : 'ally';
    // puntos que interesan: los que no son nuestros y los nuestros en disputa; peso por cercanía
    const cand = this.points.map(p => {
      const d = Math.hypot(p.x - b.pos.x, p.z - b.pos.z);
      let w = p.owner === team ? (p.contested || p.n[enemy] > 0 ? 2.2 : 0.25) : p.owner === enemy ? 1 : 1.4;
      return { p, w: w / (1 + d / 40) };
    });
    let tot = cand.reduce((s, c) => s + c.w, 0), r = Math.random() * tot, pick = cand[0].p;
    for (const c of cand) { r -= c.w; if (r <= 0) { pick = c.p; break; } }
    b.obj = pick; b.objT = 12 + Math.random() * 10; b.anchor = { x: pick.x, z: pick.z, r: pick.r + 8 }; b.objPath = 0;
  }
  // ---------- bucle ----------
  update(dt) {
    const g = this.g;
    // presencia en cada punto y avance de la captura
    for (const p of this.points) { p.n.ally = 0; p.n.axis = 0; }
    for (const a of g.actors) {
      if (!a.alive) continue;
      for (const p of this.points) if (Math.abs(a.pos.y - p.y) < 5 && Math.hypot(a.pos.x - p.x, a.pos.z - p.z) < p.r) p.n[a.team]++;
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
      p.fm.color.copy(C3.none).lerp(C3[side], k); p.flag.position.y = 1.6 + k * 4.9;
      p.flag.rotation.y = Math.sin(g.time * 1.3 + p.x) * 0.25; p.ring.material.color.copy(p.fm.color);
    }
    // sangría de refuerzos: quien tiene más puntos desgasta al otro
    const own = { ally: 0, axis: 0 }; for (const p of this.points) if (p.owner) own[p.owner]++;
    const lead = own.ally - own.axis;
    if (lead !== 0) { this.bleedT += dt * Math.abs(lead); if (this.bleedT >= 6) { this.bleedT -= 6; this.lose(lead > 0 ? 'axis' : 'ally', 1); } } else this.bleedT = 0;
    // bots: objetivo, reaparición y retirada de caídos
    const alive = { ally: 0, axis: 0 };
    for (const b of g.bots) {
      if (b.alive) { alive[b.team]++; b.objT -= dt; if (b.objT <= 0 || (b.obj && b.obj.owner === b.team && !b.obj.contested && b.obj.n[b.team === 'ally' ? 'axis' : 'ally'] === 0 && Math.random() < dt * 0.15)) this.pickObjective(b); }
    }
    for (let i = g.bots.length - 1; i >= 0; i--) { const b = g.bots[i]; if (!b.alive && b.deadT > 9) { b.dispose(); g.bots.splice(i, 1); } }
    this.respawnT -= dt;
    if (this.respawnT <= 0) {
      this.respawnT = 2.5;
      for (const t of ['ally', 'axis']) { const want = this.size - (t === 'ally' ? 1 : 0); if (alive[t] < want && this.tickets[t] > 0) this.spawnBot(t, false); }
    }
    // jugador caído: cuenta atrás
    if (g.p.dead && this.playerRespawn != null) { this.playerRespawn -= dt; if (this.playerRespawn <= 0 && this.tickets.ally > 0) this.respawnPlayer(); }
    this.objT -= dt; if (this.objT <= 0) this.updateObjective();
    if (this.tickets.ally <= 0 || this.tickets.axis <= 0) g.finish(this.tickets.ally > 0);
  }
  lose(team, n) { this.tickets[team] = Math.max(0, this.tickets[team] - n); }
  onFlip(p, before) {
    const g = this.g, near = Math.hypot(g.p.pos.x - p.x, g.p.pos.z - p.z) < p.r && !g.p.dead;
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
  // ---------- jugador ----------
  playerDied() {
    const g = this.g; this.deaths++; this.lose('ally', 1);
    this.playerRespawn = 6; g.vm.root.visible = false;
    g.radio(null, this.tickets.ally > 0 ? 'Has caído. Reapareces en unos segundos.' : 'Has caído. Sin refuerzos.', true);
  }
  respawnPlayer() {
    const g = this.g, s = this.spawnPoint('ally'), w = g.world.nearestWalkable(s.x, s.z, 5) || s;
    const old = g.p; g.p = new g.p.constructor(g, w.x, w.z, old.slots.map(x => x.key)); g.p.stats = old.stats; g.p.yaw = s.yaw;
    g.vm.root.visible = true; g.vm.set(g.p.weapon.key); g.hurtFlash = 0; this.playerRespawn = null; this.lose('ally', 0);
    this.updateObjective(true);
  }
  onKill(b) { if (b.cq) this.lose(b.team, 1); }
  result() { return { tickets: { ...this.tickets }, deaths: this.deaths, captured: this.captured, own: this.points.filter(p => p.owner === 'ally').length }; }
  dispose() { this.g.scene.remove(this.flagGroup); this.flagGroup.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }); }
}
