// IA de soldados (enemigos y compañeros): percepción, coberturas, asomarse a disparar, flanquear, granadas
import * as THREE from 'three';
import { Soldier } from './soldier.js';
import { WEAPONS } from './weapons.js';

const TAU = Math.PI * 2;
const angD = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
let SEQ = 0;
export class Bot {
  constructor(game, o) {
    this.g = game; this.id = SEQ++; this.team = o.team; this.role = o.role || 'rifle';
    this.weapon = o.weapon || (this.team === 'axis' ? (this.role === 'smg' ? 'mp40' : this.role === 'mg' ? 'mg42' : 'kar98') : (this.role === 'smg' ? 'thompson' : 'garand'));
    this.def = WEAPONS[this.weapon];
    this.pos = new THREE.Vector3(o.x, o.y ?? game.world.heightAt(o.x, o.z), o.z);
    this.vel = new THREE.Vector3(); this.yaw = o.yaw ?? 0; this.pitch = 0; this.hp = this.maxHp = o.hp || 100; this.alive = true;
    this.model = new Soldier(game.scene, { team: this.team, weapon: this.weapon, seed: this.id * 7 + 3 });
    this.ammo = this.def.mag; this.reloadT = 0; this.fireT = Math.random(); this.burst = 0;
    this.state = o.state || 'idle'; this.anchor = o.anchor ? { ...o.anchor } : { x: o.x, z: o.z, r: o.r || 14 };
    this.static = !!o.static; this.crouch = !!o.crouch; this.aware = 0; this.target = null; this.last = null; this.lastSeenT = -99;
    this.cover = null; this.path = null; this.pi = 0; this.repathT = 0; this.phaseT = 0; this.exposed = true; this.aimT = 0;
    this.sense = Math.random() * 0.25; this.suppress = 0; this.name = o.name; this.idleYaw = this.yaw; this.peek = null;
    this.alertLevel = o.alert ? 1 : 0; this.speedMul = 1; this.hitT = 0; this.deadT = 0; this.grenT = 6 + Math.random() * 6;
    this.say = o.say; this.spotted = false; this.follow = o.follow;
    // marca sobre la cabeza de los compañeros: en plena batalla se distingue enseguida quién es de los tuyos
    if (this.team === 'ally') { this.tag = { position: new THREE.Vector3(), visible: false, opacity: 0.85 }; tagLayer(game.scene).list.add(this.tag); }
  }
  get pos3() { return this.pos; }
  eye(out) { return out.set(this.pos.x, this.pos.y + (this.crouchK() > 0.5 ? 1.05 : 1.6), this.pos.z); }
  crouchK() { return this.model.crouchK; }
  aimPoint(out) { return out.set(this.pos.x, this.pos.y + (this.crouchK() > 0.5 ? 0.85 : 1.25), this.pos.z); }
  // ---------- percepción ----------
  enemies() { return this.g.actors.filter(a => a.alive && a.team !== this.team); }
  canSee(a, far) {
    const g = this.g, e = this.eye(_e);
    const tp = a.aimPoint(_t), d = e.distanceTo(tp); if (d > far) return false;
    return g.world.los(e, tp) || g.world.los(e, a.eye(_t2));
  }
  perceive(dt) {
    this.sense -= dt; if (this.sense > 0) return; this.sense = this.state === 'combat' ? 0.2 : 0.3;
    const g = this.g, far = (this.role === 'sniper' ? 200 : 115) * (g.diff.sight || 1);
    let best = null, bd = 1e9;
    for (const a of this.enemies()) {
      const dx = a.pos.x - this.pos.x, dz = a.pos.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d > far) continue;
      const inFov = Math.abs(angD(this.yaw, Math.atan2(dz, dx))) < (this.state === 'combat' ? 1.6 : 1.1) || d < 6;
      if (!inFov) continue;
      if (!this.canSee(a, far)) continue;
      // visibilidad: distancia, postura y movimiento del objetivo
      let vis = 1 / (0.35 + d / 30); if (a.isPlayer) { if (a.p.crouch) vis *= 0.6; if (Math.hypot(a.p.vel.x, a.p.vel.z) > 3) vis *= 1.5; if (g.lastShotT > g.time - 1) vis *= 2; }
      if (this.state === 'combat') vis *= 3;
      a._vis = vis;
      if (d < bd) { bd = d; best = a; }
    }
    if (best) {
      this.aware = Math.min(1.5, this.aware + best._vis * 0.6 * (g.diff.react || 1));
      if (this.aware >= 1) { this.setTarget(best); this.lastSeenT = g.time; this.last = best.pos.clone(); this.seeing = true; }
      else if (this.state === 'idle' && this.aware > 0.3) { this.state = 'suspicious'; this.lookAt = best.pos.clone(); }
    } else { this.seeing = false; this.aware = Math.max(0, this.aware - 0.1); }
  }
  setTarget(a) {
    if (this.state !== 'combat') { this.state = 'combat'; this.phaseT = 0.6 + Math.random(); this.g.alertNear(this.pos, this.team, 30, a.pos); if (this.team === 'axis' && !this.spotted) { this.spotted = true; } }
    if (this.target !== a) this.aimT = 0;
    this.target = a;
  }
  // oír disparos y explosiones
  hear(p, r, src) {
    if (!this.alive) return; const d = this.pos.distanceTo(p); if (d > r) return;
    if (this.state !== 'combat') { this.state = 'combat'; this.last = src ? src.clone() : p.clone(); this.lastSeenT = this.g.time - 2; this.phaseT = 0.5; this.aware = Math.max(this.aware, 0.6); }
    else if (!this.seeing && src) this.last = src.clone();
  }
  // ---------- coberturas ----------
  findCover(threat, maxR = 16, prefer) {
    const w = this.g.world, cands = w.coversNear(this.pos.x, this.pos.z, maxR).filter(c => !c.taken || c.taken === this);
    const center = prefer || this.pos;
    cands.sort((a, b) => Math.hypot(a.x - center.x, a.z - center.z) - Math.hypot(b.x - center.x, b.z - center.z));
    const te = _t.set(threat.x, threat.y + 1.5, threat.z);
    let n = 0;
    for (const c of cands) {
      if (n++ > 10) break;
      // la cobertura debe mirar hacia la amenaza y taparnos agachados
      const tx = threat.x - c.x, tz = threat.z - c.z, td = Math.hypot(tx, tz); if (td < 5) continue;
      if ((tx * -c.nx + tz * -c.nz) / td < 0.35) continue;
      if (this.team === 'axis' && !this.cq && Math.hypot(c.x - this.anchor.x, c.z - this.anchor.z) > this.anchor.r + 10) continue;
      if (this.team === 'ally' && prefer && Math.hypot(c.x - prefer.x, c.z - prefer.z) > 16) continue; // la escuadra no se aleja del jugador
      if (w.los(te, _c.set(c.x, c.y + 0.9, c.z))) continue;
      // ¿se puede disparar desde aquí? (de pie en coberturas bajas, o asomándose a un lado)
      let peek = null;
      if (c.low && w.los(te, _c.set(c.x, c.y + 1.55, c.z))) peek = { x: c.x, z: c.z, stand: true };
      else for (const s of [-1, 1]) { const px = c.x + -c.nz * s * 1.1, pz = c.z + c.nx * s * 1.1; if (w.walkable(px, pz) && w.los(te, _c.set(px, c.y + 1.5, pz))) { peek = { x: px, z: pz, stand: true }; break; } }
      if (!peek) continue;
      return { c, peek };
    }
    return null;
  }
  takeCover(found) { if (this.cover) this.cover.taken = null; this.cover = found.c; this.peek = found.peek; found.c.taken = this; this.goTo(found.c.x, found.c.z); }
  goTo(x, z) { const p = this.g.world.path(this.pos.x, this.pos.z, x, z); this.path = p; this.pi = 1; this.dest = { x, z }; return !!p; }
  // estado que se pasa al modelo: el mismo objeto cada fotograma (antes uno nuevo por soldado y fotograma)
  mstate(dead, crouch, aim, alert) {
    const s = this._ms || (this._ms = {}); s.x = this.pos.x; s.y = this.pos.y; s.z = this.pos.z; s.yaw = this.yaw; s.t = this.g.time;
    if (dead) { s.dead = true; s.hitDir = this.hitDir; s.pitch = s.vx = s.vz = s.crouch = s.aim = s.reload = s.alert = undefined; }
    else { s.dead = undefined; s.hitDir = undefined; s.pitch = this.pitch; s.vx = this.vel.x; s.vz = this.vel.z; s.crouch = crouch; s.aim = aim; s.reload = this.reloadT > 0; s.alert = alert; }
    return s;
  }
  // ---------- actualización ----------
  update(dt) {
    const g = this.g, m = this.model;
    if (this.tag) { const td = Math.hypot(this.pos.x - g.p.pos.x, this.pos.z - g.p.pos.z); this.tag.visible = this.alive && td > 5 && td < 150; if (this.tag.visible) { this.tag.position.set(this.pos.x, this.pos.y + (this.crouchK() > 0.5 ? 1.45 : 2.0) + td * 0.004, this.pos.z); this.tag.opacity = Math.min(0.85, (td - 5) / 8); } }
    if (!this.alive) { this.deadT += dt; m.update(dt, this.mstate(true, undefined, false, false)); return; }
    if (this.follow != null && this.hitT < -8 && this.hp < this.maxHp) this.hp = Math.min(this.maxHp, this.hp + dt * 6);
    this.hitT -= dt; this.suppress = Math.max(0, this.suppress - dt * 0.4); this.grenT -= dt;
    this.perceive(dt);
    const T = this.target;
    if (T && !T.alive) { this.target = null; this.seeing = false; if (!this.enemies().length) this.state = 'idle'; }
    // salir del combate: sin ver a nadie durante un rato, o (aliados) si el jugador se ha alejado
    if (this.state === 'combat' && !this.seeing) {
      const away = this.follow != null && g.player && Math.hypot(g.player.pos.x - this.pos.x, g.player.pos.z - this.pos.z) > 28;
      // en el campo de batalla, a los 8 s sin ver a nadie se vuelve a por el objetivo (si no, el frente se estanca)
      if (away || g.time - (this.lastSeenT || 0) > (this.cq ? 8 : this.team === 'ally' ? 10 : 20)) { this.state = 'idle'; this.target = null; this.path = null; if (this.cover) { this.cover.taken = null; this.cover = null; } }
    }
    let moveSpeed = 0, wantCrouch = this.crouch, aim = false, lookYaw = null, lookPitch = 0;
    if (this.state === 'combat') {
      const th = T && T.alive ? T.pos : this.last;
      if (th) {
        const dx = th.x - this.pos.x, dz = th.z - this.pos.z, dist = Math.hypot(dx, dz);
        lookYaw = Math.atan2(dz, dx);
        if (this.static) { wantCrouch = this.role === 'mg'; aim = true; this.exposed = true; }
        else {
          // elegir/renovar cobertura
          this.repathT -= dt;
          // campo de batalla: cada pocos segundos, avanzar hacia el punto de cobertura en cobertura (sin esto el frente
          // se estanca: los dos bandos se quedan disparándose de lejos y nadie entra en las zonas)
          if (this.cq && this.obj) {
            this.pushT = (this.pushT ?? 3 + Math.random() * 4) - dt;
            const o = this.obj, od = Math.hypot(o.x - this.pos.x, o.z - this.pos.z);
            if (this.pushT <= 0 && od > o.r * 0.6) {
              this.pushT = 5 + Math.random() * 6 + this.suppress * 4;
              const k = Math.min(1, 14 / od), mx = this.pos.x + (o.x - this.pos.x) * k, mz = this.pos.z + (o.z - this.pos.z) * k;
              const f = this.findCover(th, 22, { x: mx, z: mz });
              if (f && Math.hypot(f.c.x - o.x, f.c.z - o.z) < od - 4) this.takeCover(f);
              else { if (this.cover) { this.cover.taken = null; this.cover = null; } if (!this.goTo(mx + (Math.random() - 0.5) * 4, mz + (Math.random() - 0.5) * 4)) this.pushT = 1; }
              this.repathT = 3;
            }
          }
          if ((!this.cover || this.coverBad) && this.repathT <= 0) {
            this.repathT = 1.5 + Math.random();
            const f = this.findCover(th, this.team === 'axis' ? 18 : 22, this.follow != null && this.team === 'ally' ? g.player.pos : null);
            if (f) { this.takeCover(f); this.coverBad = false; } else { this.cover = null; }
          }
          // flanquear si lleva rato sin ver al objetivo
          if (!this.seeing && g.time - this.lastSeenT > 7 + Math.random() * 3 && this.repathT <= 0 && this.last) {
            this.repathT = 4;
            const f = this.findCover(this.last, 26, { x: (this.pos.x + this.last.x) / 2, z: (this.pos.z + this.last.z) / 2 });
            if (f && Math.hypot(f.c.x - this.last.x, f.c.z - this.last.z) < dist - 3) this.takeCover(f);
            else if (this.team === 'ally' && this.follow != null && g.player) {
              // avanzar hacia el enemigo, pero sin separarse más de 12 m del jugador
              const P = g.player.pos, lx = this.last.x - P.x, lz = this.last.z - P.z, ll = Math.hypot(lx, lz) || 1, k = Math.min(1, 12 / ll);
              this.goTo(P.x + lx * k + (Math.random() - 0.5) * 5, P.z + lz * k + (Math.random() - 0.5) * 5);
            }
            else if (this.team === 'ally' || this.cq || Math.hypot(this.last.x - this.anchor.x, this.last.z - this.anchor.z) < this.anchor.r + 15) this.goTo(this.last.x + (Math.random() - 0.5) * 6, this.last.z + (Math.random() - 0.5) * 6);
          }
          if (this.path && this.pi < this.path.length) { moveSpeed = this.suppress > 0.5 ? 3.2 : 4.4; wantCrouch = false; aim = this.seeing && dist < 30; }
          else if (this.cover) {
            // ciclo: escondido / asomado
            this.phaseT -= dt;
            if (this.phaseT <= 0) {
              this.exposed = !this.exposed;
              this.phaseT = this.exposed ? 1.6 + Math.random() * 2.2 : (1.2 + Math.random() * 1.8) * (1 + this.suppress * 2);
              if (!this.exposed && this.peek && (this.peek.x !== this.cover.x || this.peek.z !== this.cover.z)) this.goToLocal(this.cover.x, this.cover.z);
              if (this.exposed && this.peek && (this.peek.x !== this.cover.x || this.peek.z !== this.cover.z)) this.goToLocal(this.peek.x, this.peek.z);
            }
            if (this.localT) { moveSpeed = 2.4; }
            wantCrouch = !this.exposed || (this.cover.low && this.suppress > 0.8);
            aim = this.exposed;
            // cobertura comprometida: el objetivo nos ve agachados
            if (T && this.seeing && !this.exposed && g.world.los(T.eye(_t), _c.set(this.pos.x, this.pos.y + 0.9, this.pos.z))) { this.coverBad = true; }
          } else { wantCrouch = dist > 25; aim = true; }
          // granada
          if (this.grenT <= 0 && this.last && !this.seeing && g.time - this.lastSeenT > 2.5 && dist > 9 && dist < 30 && g.grenadeOk(this.team)) { this.grenT = 14 + Math.random() * 10; this.throwAt(this.last); }
        }
        // disparar
        if (aim && T && this.seeing) {
          this.aimT += dt;
          const tp = T.aimPoint(_t), e = this.eye(_e);
          lookPitch = Math.atan2(tp.y - e.y, Math.hypot(tp.x - e.x, tp.z - e.z));
          this.shoot(dt, T, dist);
        } else this.aimT = Math.max(0, this.aimT - dt);
      }
      if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.ammo = this.def.mag; }
    } else if (this.state === 'suspicious') {
      if (this.lookAt) lookYaw = Math.atan2(this.lookAt.z - this.pos.z, this.lookAt.x - this.pos.x);
      this.aware = Math.max(0, this.aware - dt * 0.05); if (this.aware < 0.1) this.state = 'idle';
    } else {
      // reposo / patrulla / seguir al jugador
      if (this.team === 'ally' && this.follow != null && g.player && !g.player.dead) {
        const P = g.player.pos, d = Math.hypot(P.x - this.pos.x, P.z - this.pos.z);
        this.repathT -= dt;
        if (d > 7 && this.repathT <= 0) { this.repathT = 1; const a = g.player.yaw + Math.PI + this.follow * 0.7; this.goTo(P.x + Math.cos(a) * 4, P.z + Math.sin(a) * 4); }
        if (this.path && this.pi < this.path.length) moveSpeed = d > 14 ? 5 : 3.4; else lookYaw = g.player.yaw + this.follow * 0.5;
        wantCrouch = g.player.p && g.player.p.crouch;
      } else if (this.cq && this.obj) {
        // campo de batalla: ir al punto asignado y, al llegar, vigilarlo moviéndose entre posiciones dentro de la zona
        const o = this.obj, d = Math.hypot(o.x - this.pos.x, o.z - this.pos.z);
        this.repathT -= dt;
        const idle = !this.path || this.pi >= this.path.length;
        if (d > o.r * 0.7) {
          if (idle && this.repathT <= 0) {
            this.repathT = 1 + Math.random();
            const a = Math.random() * TAU, r = Math.random() * o.r * 0.5, tx = o.x + Math.cos(a) * r, tz = o.z + Math.sin(a) * r;
            // trayectos largos: por etapas (la búsqueda de ruta tiene un límite)
            if (!this.goTo(tx, tz)) this.goTo(this.pos.x + (tx - this.pos.x) * 0.45 + (Math.random() - 0.5) * 6, this.pos.z + (tz - this.pos.z) * 0.45 + (Math.random() - 0.5) * 6);
          }
          if (this.path && this.pi < this.path.length) moveSpeed = 4.6;
        } else {
          this.holdT = (this.holdT || 0) - dt;
          if (idle && this.holdT <= 0) { this.holdT = 4 + Math.random() * 6; const a = Math.random() * TAU, r = Math.random() * o.r * 0.7, w = g.world.nearestWalkable(o.x + Math.cos(a) * r, o.z + Math.sin(a) * r, 3); if (w) this.goTo(w.x, w.z); this.guardYaw = Math.random() * TAU; }
          if (this.path && this.pi < this.path.length) moveSpeed = 2.2; else { lookYaw = this.guardYaw ?? this.yaw; wantCrouch = (this.id & 1) === 1; }
        }
      } else if (this.patrol) {
        if (!this.path || this.pi >= this.path.length) { this.waitT = (this.waitT || 0) - dt; if (this.waitT <= 0) { this.patrolI = ((this.patrolI || 0) + 1) % this.patrol.length; const p = this.patrol[this.patrolI]; this.goTo(p.x, p.z); this.waitT = 2 + Math.random() * 4; } }
        else moveSpeed = 1.5;
      } else { lookYaw = this.idleYaw + Math.sin(g.time * 0.2 + this.id) * 0.6; }
    }
    // seguir la ruta
    if (moveSpeed > 0 && this.path && this.pi < this.path.length) {
      const p = this.path[this.pi], dx = p.x - this.pos.x, dz = p.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.45) { this.pi++; if (this.pi >= this.path.length) { this.path = null; this.localT = 0; } }
      else {
        const sp = moveSpeed * this.speedMul * (wantCrouch ? 0.6 : 1);
        this.vel.x = dx / d * sp; this.vel.z = dz / d * sp;
        if (lookYaw === null || !aim) lookYaw = Math.atan2(dz, dx);
      }
    } else { this.vel.x *= 0.8; this.vel.z *= 0.8; this.localT = 0; }
    // separación entre soldados
    for (const o of g.bots) if (o !== this && o.alive) { const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d2 = dx * dx + dz * dz; if (d2 < 0.64 && d2 > 1e-4) { const d = Math.sqrt(d2); this.pos.x += dx / d * (0.8 - d) * 0.5; this.pos.z += dz / d * (0.8 - d) * 0.5; } }
    if (!this.static) {
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      g.world.collideCircle(this.pos, 0.3, this.pos.y + 0.45, this.pos.y + 1.7);
      this.pos.y = g.world.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.3, 0.5, 0.3);
      if (Math.hypot(this.vel.x, this.vel.z) > 2.2) { this.stepAcc = (this.stepAcc || 0) + dt; if (this.stepAcc > 0.36) { this.stepAcc = 0; g.audio.step('dirt', false, this.pos.x, this.pos.y, this.pos.z, true); } }
    }
    if (lookYaw !== null) { const k = 1 - Math.exp(-dt * (aim ? 10 : 5)); this.yaw += angD(this.yaw, lookYaw) * k; }
    this.pitch += (lookPitch - this.pitch) * Math.min(1, dt * 8);
    this.crouchNow = wantCrouch;
    m.update(dt, this.mstate(false, wantCrouch, aim || this.state === 'combat', this.state !== 'idle'));
    m.setHit(Math.max(0, this.hitT) * 6);
  }
  goToLocal(x, z) { this.path = [{ x: this.pos.x, z: this.pos.z }, { x, z }]; this.pi = 1; this.localT = 1; }
  shoot(dt, T, dist) {
    const g = this.g, d = this.def;
    this.fireT -= dt; if (this.reloadT > 0 || this.fireT > 0) return;
    if (this.aimT < (this.role === 'sniper' ? 1.2 : 0.35) * (g.diff.reactDelay || 1)) return;
    if (this.ammo <= 0) { this.reloadT = d.reload * 1.2; if (this.team === 'ally' && Math.random() < 0.3) g.radio(this.name, '¡Recargando!'); return; }
    // cadencia según el arma: fusil (tiros espaciados), subfusil y ametralladora (ráfagas)
    if (d.mode === 'auto') {
      if (this.burst <= 0) { this.burst = this.role === 'mg' ? 8 + Math.floor(Math.random() * 14) : 3 + Math.floor(Math.random() * 4); }
      this.burst--; this.fireT = 60 / d.rpm; if (this.burst <= 0) this.fireT = this.role === 'mg' ? 0.9 + Math.random() * 0.8 : 0.5 + Math.random() * 0.7;
    } else this.fireT = this.role === 'sniper' ? 3 + Math.random() * 2 : 1.4 + Math.random() * 1.6;
    this.ammo--;
    // precisión: dificultad, tiempo apuntando, supresión, distancia y movimiento del objetivo
    let spr = (g.diff.aiSpread || 0.045) * (this.role === 'sniper' ? 0.25 : this.role === 'mg' ? 1.5 : d.mode === 'auto' ? 1.3 : 1);
    spr *= 1 + 1.5 * Math.max(0, 1 - this.aimT / 1.5); spr *= 1 + this.suppress * 1.2;
    if (T.isPlayer && Math.hypot(T.p.vel.x, T.p.vel.z) > 3) spr *= 1.35;
    if (!T.isPlayer) spr *= 1.8; // los duelos entre soldados de la IA duran más: el jugador decide los combates
    const e = this.model.muzzle(_e); const tp = T.aimPoint(_t);
    tp.y += (Math.random() - 0.5) * 0.35;
    const dir = _c.subVectors(tp, e).normalize();
    dir.x += (Math.random() - 0.5) * spr * 2; dir.y += (Math.random() - 0.5) * spr * 1.4; dir.z += (Math.random() - 0.5) * spr * 2; dir.normalize();
    this.model.fire();
    g.fireBullet(this, e, dir, d, { tracer: this.role === 'mg' ? (Math.random() < 0.35) : Math.random() < 0.08 });
  }
  throwAt(p) {
    const g = this.g; this.model.throwT = 0;
    if (this.team === 'axis') g.radio(null, '¡Granada!', true); else g.radio(this.name, '¡Granada fuera!');
    g.later(0.55, () => { if (this.alive) g.throwGrenade(this, this.team === 'axis' ? 'stick' : 'mk2', p); });
  }
  damage(n, from, dirx, dirz) {
    if (!this.alive) return false;
    if (this.follow != null) n *= 0.35; // la escuadra de la campaña aguanta más: acompaña al jugador toda la misión
    this.hp -= n; this.hitT = 0.12; this.aware = 1.5; this.suppress = Math.min(1.5, this.suppress + 0.5);
    if (from && from.pos) { this.last = from.pos.clone(); this.lastSeenT = this.g.time; if (this.state !== 'combat') { this.state = 'combat'; this.phaseT = 0.3; } if (!this.target) this.target = from; }
    this.model.recoil = 1.5;
    if (this.hp <= 0) {
      this.alive = false; if (this.cover) this.cover.taken = null;
      // cae hacia atrás si le dan de frente
      const fwd = Math.cos(this.yaw) * dirx + Math.sin(this.yaw) * dirz; this.hitDir = fwd < 0 ? 1 : -1;
      return true;
    }
    return false;
  }
  dispose() { if (this.tag) { tagLayer(this.g.scene).list.delete(this.tag); this.tag = null; } this.model.dispose(this.g.scene); if (this.cover) this.cover.taken = null; }
}
const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _t2 = new THREE.Vector3(), _c = new THREE.Vector3();
// marca de compañero: rombo azul con borde oscuro, siempre del mismo tamaño en pantalla y visible tras las paredes
// marcas de aliados: todas en una sola llamada de dibujo (antes un sprite y un material por soldado).
// Reproduce el sprite sin atenuación: tamaño fijo en pantalla, sin profundidad, de lejos a cerca
const TAGS = new WeakMap(), TAG_MAX = 48, _tv = new THREE.Vector3();
function tagLayer(scene) {
  let L = TAGS.get(scene); if (L) return L;
  const g = new THREE.InstancedBufferGeometry(); const q = new THREE.PlaneGeometry(1, 1);
  g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
  const ip = new THREE.InstancedBufferAttribute(new Float32Array(TAG_MAX * 3), 3), ia = new THREE.InstancedBufferAttribute(new Float32Array(TAG_MAX), 1);
  ip.setUsage(THREE.DynamicDrawUsage); ia.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iPos', ip); g.setAttribute('iA', ia); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tagMat().map }, size: { value: 0.03 } },
    vertexShader: `attribute vec3 iPos; attribute float iA; uniform float size; varying vec2 vUv; varying float vA;
      void main() { vUv = uv; vA = iA; vec4 mv = viewMatrix * vec4(iPos, 1.0); mv.xy += position.xy * size * -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vA;
      void main() { vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb, c.a * vA); }`,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 5;
  L = { list: new Set(), mesh }; TAGS.set(scene, L); scene.add(mesh);
  // se rellena justo antes de cada dibujo de la escena (ya con la cámara colocada)
  const sorted = [];
  const prev = scene.onBeforeRender;
  scene.onBeforeRender = function (r, sc, cam, ...rest) {
    prev.call(this, r, sc, cam, ...rest);
    sorted.length = 0; for (const t of L.list) if (t.visible && sorted.length < TAG_MAX) { t._d = _tv.copy(t.position).sub(cam.position).lengthSq(); sorted.push(t); }
    sorted.sort((a, b) => b._d - a._d);
    sorted.forEach((t, i) => { ip.setXYZ(i, t.position.x, t.position.y, t.position.z); ia.setX(i, t.opacity); });
    g.instanceCount = sorted.length; mesh.visible = sorted.length > 0 || !!scene.userData.warming;
    if (sorted.length) { ip.needsUpdate = true; ia.needsUpdate = true; }
  };
  return L;
}
let _tag = null;
function tagMat() {
  if (_tag) return _tag;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.beginPath(); x.moveTo(32, 6); x.lineTo(56, 30); x.lineTo(32, 58); x.lineTo(8, 30); x.closePath();
  x.fillStyle = '#6aa0ea'; x.fill(); x.lineWidth = 6; x.strokeStyle = 'rgba(10,20,35,0.85)'; x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return (_tag = new THREE.SpriteMaterial({ map: t, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, opacity: 0.85, toneMapped: false, fog: false }));
}
