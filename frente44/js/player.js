// Jugador: movimiento con inercia, agacharse, asomarse, saltar obstáculos, salud con recuperación y armas
import * as THREE from 'three';
import { Input } from './input.js';
import { WEAPONS } from './weapons.js';

// fuerza de la ayuda al apuntar en táctil (true/false: ajustes guardados de versiones anteriores)
const AID = { off: 0, suave: 0.6, normal: 1, fuerte: 1.5, true: 1, false: 0 };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp01 = (v) => Math.max(0, Math.min(1, v));
const ACTIVE = () => Input.move.x || Input.move.y || Input.mdx || Input.mdy || Input.gx || Input.gy;
// franja del cuerpo (de la cadera a la cabeza) en la que la ayuda no corrige la altura: apuntar a la cabeza es cosa del jugador
const BAND_UP = 0.44, BAND_DN = 0.28;
const band = (as) => { const u = BAND_UP / as.dist, d = BAND_DN / as.dist; as.dv = as.dp < -u ? as.dp + u : as.dp > d ? as.dp - d : 0; as.ang = Math.hypot(as.dy, as.dv); };
const EYE = 1.62, EYE_C = 1.06, R = 0.32;
export class Player {
  constructor(game, x, z, loadout, grenades = 4) {
    this.g = game; const w = game.world;
    this.pos = new THREE.Vector3(x, w.heightAt(x, z), z); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0; this.eye = EYE; this.crouch = false; this.lean = 0; this.onGround = true;
    this.hp = 100; this.regenT = 0; this.stamina = 1; this.dead = false;
    this.slots = loadout.map(k => ({ key: k, ammo: WEAPONS[k].mag, reserve: WEAPONS[k].reserve }));
    this.cur = 0; this.fireT = 0; this.reloadT = 0; this.grenades = grenades; this.meleeT = 0; this.bolt = 0;
    this.walk = 0; this.bobAmp = 0; this.landDip = 0; this.recoilP = 0; this.recoilY = 0; this.spreadK = 0;
    this.stepAcc = 0; this.ads = false; this.sprint = false; this.vaultT = -1;
    this.stats = { shots: 0, hits: 0, kills: 0, heads: 0 };
    this.suppress = 0;
  }
  get weapon() { return this.slots[this.cur]; }
  get def() { return WEAPONS[this.weapon.key]; }
  eyePos(out) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); return out.set(this.pos.x - s * this.lean * 0.38, this.pos.y + this.eye - Math.abs(this.lean) * 0.08, this.pos.z + c * this.lean * 0.38); }
  forward(out) { const cp = Math.cos(this.pitch); return out.set(Math.cos(this.yaw) * cp, Math.sin(this.pitch), Math.sin(this.yaw) * cp); }
  update(dt) {
    const g = this.g, w = g.world, S = g.settings;
    if (this.dead) return;
    // mirar
    this.fireMode(dt);
    // ratón: apuntar manteniendo el botón o, si se prefiere, con un clic para subir la mira y otro para bajarla
    if (S.adsToggle && Input.mhit[2]) Input.aimOn = !Input.aimOn; if (!S.adsToggle || Input.hit('ShiftLeft') || Input.hit('ShiftRight')) Input.aimOn = false;
    const aimM = this.aimM = S.adsToggle ? !!Input.aimOn : Input.mouse[2];
    const wantAim = aimM || Input.down('Aim') || this.fAim > 0, wantFire = Input.mouse[0] || Input.down('Fire');
    let sens = (Input.touch ? (S.touchSens || 1) * 0.0042 : (S.sens || 1) * 0.0022) * (this.ads ? (Input.touch ? (this.def.scope ? S.touchScope : S.touchAds) ?? 0.85 : S.adsSens || 1) / this.def.zoom : 1);
    const A = this.aid = Input.touch ? AID[S.aimAssist] ?? 1 : 0, as = Input.touch && (A || S.autoFire) ? this.assist(dt) : null;
    if (as && A) {
      sens *= 1 - Math.min(0.6, 0.45 * A) * clamp01(1 - (as.ang - as.size) / 0.09); // frena la mirada cerca de un enemigo
      // y la mira lo acompaña en parte cuando él, o tú, os movéis de lado
      if (as.track && as.ang < as.size * 3 + 0.02 && (ACTIVE() || wantFire || this.ads)) { const k = Math.min(0.85, 0.5 * A); this.yaw += as.wy * k; this.pitch += as.wp * k; as.dy -= as.wy * k; as.dp -= as.wp * k; band(as); }
    }
    this.yaw += Input.mdx * sens; this.pitch -= Input.mdy * sens * (Input.touch ? 0.85 : 1) * (S.invert ? -1 : 1);
    if (as) { as.dy -= Input.mdx * sens; as.dp += Input.mdy * sens * 0.85 * (S.invert ? -1 : 1); }
    // giroscopio: gira la vista como si el móvil fuera una ventana (con la mira, reducido según el aumento)
    if ((Input.gx || Input.gy) && (S.gyro === 'siempre' || (S.gyro === 'mira' && this.ads))) {
      const k = 1.5 * (S.gyroSens || 1) / (this.ads ? this.def.zoom : 1), gx = Input.gx * k, gy = Input.gy * k;
      this.yaw += gx; this.pitch += gy; if (as) { as.dy -= gx; as.dp -= gy; }
    }
    if (as) band(as);
    // el retroceso sube el arma en unas centésimas, no de golpe
    const rk = Math.min(1, dt * 28), rp = this.recoilP * rk, ry = this.recoilY * rk;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + rp)); this.yaw += ry;
    this.recoilP -= rp; this.recoilY -= ry;
    // movimiento relativo a la mirada
    let mx = 0, mz = 0;
    if (Input.down('KeyW')) mz += 1; if (Input.down('KeyS')) mz -= 1; if (Input.down('KeyA')) mx -= 1; if (Input.down('KeyD')) mx += 1;
    if (Input.touch) { mx += Input.move.x; mz += Input.move.y; }
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    if (Input.hit('KeyC') || Input.hit('ControlLeft')) this.crouch = !this.crouch;
    if (S.crouchHold && !Input.touch) this.crouch = Input.down('KeyC') || Input.down('ControlLeft');
    const moving = ml > 0.1;
    this.sprint = (Input.down('ShiftLeft') || Input.down('ShiftRight')) && mz > 0.3 && !wantAim && !wantFire && this.fireT < 0.25 && !this.tired && this.reloadT <= 0; // apuntar o disparar corta la carrera al instante
    if (this.sprint && this.crouch) this.crouch = false;
    if (this.stamina < 0.03) this.tired = true; else if (this.stamina > 0.25) this.tired = false;
    if (this.sprint) this.stamina = Math.max(0, this.stamina - dt * 0.16); else this.stamina = Math.min(1, this.stamina + dt * 0.12);
    let speed = this.crouch ? 1.75 : this.sprint ? 6.4 : 3.6;
    if (this.ads) speed *= 0.55;
    if (mz < 0) speed *= 0.8;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const tx = (cy * mz - sy * mx) * speed, tz = (sy * mz + cy * mx) * speed;
    const acc = this.onGround ? (moving ? 10 : 13) : 1.5;
    this.vel.x += (tx - this.vel.x) * Math.min(1, dt * acc); this.vel.z += (tz - this.vel.z) * Math.min(1, dt * acc);
    // asomarse (Q/E)
    const tl = Input.down('KeyQ') ? -1 : Input.down('KeyE') ? 1 : 0;
    this.lean += (tl - this.lean) * Math.min(1, dt * 9);
    if (this.lean) { const e = this.eyePos(_v); const side = _v2.set(-sy * Math.sign(this.lean), 0, cy * Math.sign(this.lean)); if (w.raycast(_v3.set(this.pos.x, e.y, this.pos.z), side, Math.abs(this.lean) * 0.38 + 0.15)) this.lean *= 0.5; }
    // salto / saltar por encima de obstáculos bajos
    // (en táctil, corriendo contra un obstáculo bajo se salta solo)
    const auto = Input.touch && S.autoVault !== false && this.sprint && this.vaultT < 0 && mz > 0.7;
    if ((Input.hit('Space') || auto) && this.onGround) {
      let top = -1;
      for (const b of w.boxesNear(this.pos.x + cy * 0.8, this.pos.z + sy * 0.8, 0.5)) { const px = this.pos.x + cy * 0.75, pz = this.pos.z + sy * 0.75; if (px > b.min.x - 0.3 && px < b.max.x + 0.3 && pz > b.min.z - 0.3 && pz < b.max.z + 0.3 && b.max.y - this.pos.y < 1.25 && b.max.y - this.pos.y > 0.4) top = Math.max(top, b.max.y); }
      if (top > 0) { this.vaultT = 0; this.vaultFrom = this.pos.clone(); this.vaultTo = new THREE.Vector3(this.pos.x + cy * 1.6, top, this.pos.z + sy * 1.6); this.vel.set(0, 0, 0); g.audio.step('dirt', true); }
      else if (!auto) { this.vel.y = 4.2; this.onGround = false; }
      if (this.crouch) this.crouch = false;
    }
    const ox = this.pos.x, oz = this.pos.z;
    if (this.vaultT >= 0) {
      this.vaultT += dt / 0.45; const t = Math.min(1, this.vaultT);
      this.pos.lerpVectors(this.vaultFrom, this.vaultTo, t); this.pos.y += Math.sin(t * Math.PI) * 0.45 + (this.vaultTo.y - this.vaultFrom.y) * 0 ;
      if (t >= 1) { this.vaultT = -1; this.pos.y = w.groundAt(this.pos.x, this.pos.z, this.pos.y + 0.2); }
    } else {
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
      const h = this.crouch ? 1.2 : 1.8;
      w.collideCircle(this.pos, R, this.pos.y + 0.42, this.pos.y + h);
      // gravedad y suelo (sube escalones pequeños)
      const gy = w.groundAt(this.pos.x, this.pos.z, this.pos.y, 0.45, R);
      this.vel.y -= 14 * dt; this.pos.y += this.vel.y * dt;
      if (this.pos.y <= gy) { if (!this.onGround && this.vel.y < -3) { this.landDip = Math.min(0.15, -this.vel.y * 0.02); g.audio.step(this.surface(), true, 0, 0, 0, true); } this.pos.y = gy; this.vel.y = 0; this.onGround = true; }
      else if (this.pos.y - gy > 0.08) this.onGround = false;
    }
    // altura de los ojos
    this.eye += ((this.crouch ? EYE_C : EYE) - this.eye) * Math.min(1, dt * 10);
    // balanceo al andar y pasos
    const moved = Math.hypot(this.pos.x - ox, this.pos.z - oz);
    this.walk += moved * 1.9; const hs = moved / Math.max(dt, 1e-4);
    this.bobAmp += ((this.onGround && hs > 0.5 ? Math.min(1.4, hs / 3.6) : 0) - this.bobAmp) * Math.min(1, dt * 8);
    this.stepAcc += moved; const stride = this.sprint ? 2.0 : this.crouch ? 1.1 : 1.55;
    if (this.stepAcc > stride && this.onGround) { this.stepAcc = 0; g.audio.step(this.surface(), true, 0, 0, 0, this.sprint); if (!this.crouch) g.noise(this.pos, this.sprint ? 22 : 10); }
    this.landDip *= Math.exp(-dt * 8);
    // salud: se recupera tras unos segundos sin recibir daño
    this.regenT -= dt; if (this.regenT <= 0 && this.hp < 100) this.hp = Math.min(100, this.hp + dt * 22);
    this.suppress = Math.max(0, this.suppress - dt * 0.5);
    this.weaponLogic(dt);
  }
  surface() { const w = this.g.world; for (const b of w.boxesNear(this.pos.x, this.pos.z, 0.3)) if (Math.abs(b.max.y - this.pos.y) < 0.05 && this.pos.x > b.min.x && this.pos.x < b.max.x && this.pos.z > b.min.z && this.pos.z < b.max.z) return b.mat; const r = Math.abs(this.pos.z - this.g.level.roadZ(this.pos.x)); return r < 3.5 && this.pos.x > -49 && this.pos.x < 57 ? 'stone' : 'dirt'; }
  // enemigo más cercano a la mira (en ángulo) y visible: se elige cada 80 ms, pero sus ángulos se calculan en cada
  // fotograma (con ángulos atrasados la ayuda daba tironcitos)
  assist(dt) {
    const g = this.g, e = this.eyePos(_v); this.assistCD = (this.assistCD || 0) - dt;
    if (this.assistCD <= 0) {
      this.assistCD = 0.08; const old = this.assistT && this.assistT.b; let best = null, ba = 0.15;
      for (const b of g.bots) {
        if (!b.alive || b.team === 'ally') continue;
        const tp = b.aimPoint(_v2), dx = tp.x - e.x, dz = tp.z - e.z, dist = Math.hypot(dx, dz); if (dist > (this.def.scope ? 150 : 90) || dist < 1) continue;
        const size = 0.36 / dist, ang = Math.hypot(wrap(Math.atan2(dz, dx) - this.yaw), offBand(Math.atan2(tp.y - e.y, dist) - this.pitch, dist)) - size - (b === old ? 0.02 : 0); if (ang >= ba) continue;
        if (!g.world.los(e, tp)) continue;
        ba = ang; best = b;
      }
      this.focus = best;
      if (!best) this.assistT = null; else if (best !== old) this.assistT = { b: best };
    }
    const as = this.assistT; if (!as) return null; if (!as.b.alive) return (this.assistT = this.focus = null);
    const tp = as.b.aimPoint(_v2), dx = tp.x - e.x, dz = tp.z - e.z, dist = Math.hypot(dx, dz), by = Math.atan2(dz, dx), bp = Math.atan2(tp.y - e.y, dist);
    as.track = as.by !== undefined; if (as.track) { as.wy = wrap(by - as.by); as.wp = bp - as.bp; if (Math.abs(as.wy) > 0.1) as.wy = as.wp = 0; }
    as.by = by; as.bp = bp; as.dist = dist; as.size = 0.36 / dist; as.dy = wrap(by - this.yaw); as.dp = bp - this.pitch; band(as);
    return as;
  }
  // botón de fuego táctil. «Apuntar al disparar»: levanta la mira mientras se dispara. Con mira telescópica, mantener
  // apunta y soltar dispara (un toque rápido también: el tiro sale en cuanto la mira está arriba)
  fireMode(dt) {
    const S = this.g.settings, held = Input.touch && Input.down('Fire'), aim = Input.down('Aim'), sc = !!this.def.scope && S.scopeHold !== false;
    this.fAim = (this.fAim || 0) - dt; this.shotQ = (this.shotQ || 0) - dt;
    if (this.reloadT > 0 || this.weapon.ammo <= 0) { this.scopeHeld = false; if (this.reloadT > 0) this.fAim = 0; return; }
    if (Input.touch && sc && !aim && (Input.hit('Fire') || this.scopeHeld)) {
      if (held) { this.scopeHeld = true; this.fAim = 0.5; } else { this.scopeHeld = false; this.shotQ = 1.2; this.fAim = 1; }
    } else { this.scopeHeld = false; if (held && S.fireAim && !aim) this.fAim = 0.45; }
  }
  weaponLogic(dt) {
    const g = this.g, wp = this.weapon, d = this.def;
    this.fireT -= dt; this.bolt -= dt; this.meleeT -= dt; this.shotAge = (this.shotAge ?? 9) + dt;
    const wasAds = this.ads;
    this.ads = (this.aimM || Input.down('Aim') || this.fAim > 0) && !this.sprint && this.reloadT <= 0 && this.meleeT <= 0 && this.g.vm.throwT < 0;
    // asistencia táctil: al empezar a apuntar, la mira se centra en el enemigo cercano; luego lo sigue suavemente
    const as = this.assistT;
    if (this.ads && !wasAds) this.snapT = 0.16; else this.snapT = (this.snapT || 0) - dt;
    if (as && this.aid) {
      // al apuntar se centra en un par de décimas (no de golpe); disparando sin apuntar tira muy poco
      let k = this.ads ? (this.snapT > 0 ? dt * 13 : dt * 2.2) * this.aid : Input.down('Fire') && as.ang < 0.08 ? dt * 1.3 * this.aid : 0;
      if (Input.mdx * as.dy < 0 && Math.abs(Input.mdx) > 2) k *= 0.15; // el jugador se está yendo a otro sitio: no se le pelea
      k = Math.min(0.8, k); this.yaw += as.dy * k; this.pitch += as.dv * k; as.dy *= 1 - k; as.dp -= as.dv * k; band(as);
    }
    // culatazo: interrumpe la recarga y siempre está disponible
    if ((Input.hit('KeyV') || Input.hit('Melee')) && this.meleeT <= 0 && g.vm.throwT < 0) { this.meleeT = 0.62; this.fireT = Math.max(this.fireT, 0.55); this.reloadT = 0; g.vm.reloadT = -1; g.vm.meleeT = 0; g.audio.swing(); g.later(0.13, () => { if (!this.dead && !g.ended) g.melee(this); }); return; }
    if (Input.hit('KeyT') || Input.hit('Strike')) g.bf && g.bf.callStrike();
    // cambio de arma
    let sw = -1; if (Input.hit('Digit1')) sw = 0; if (Input.hit('Digit2')) sw = 1; if (Input.wheel || Input.hit('Swap')) sw = (this.cur + 1) % this.slots.length;
    if (sw >= 0 && sw !== this.cur && sw < this.slots.length) this.swap(sw);
    // recarga
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { const need = d.mag - wp.ammo, take = Math.min(need, wp.reserve); wp.ammo += take; wp.reserve -= take; } return; }
    if ((Input.hit('KeyR') || Input.hit('Reload')) && wp.ammo < d.mag && wp.reserve > 0) { this.grenAim = -1; return this.startReload(); }
    // granada
    if ((Input.hit('KeyG') || Input.hit('Grenade')) && this.grenades > 0 && g.vm.throwT < 0) { this.grenAim = 0; this.sprint = false; }
    // mantener pulsado enseña dónde caerá; se lanza al soltar (cambiar de arma o recargar la guarda)
    if (this.grenAim >= 0) { this.grenAim += dt; if (Input.down('KeyG') || Input.down('Grenade')) return; }
    if (this.grenAim >= 0) { this.grenAim = -1; this.grenades--; g.vm.throwT = 0; this.fireT = 0.7; g.later(0.26, () => { if (!this.dead) g.throwGrenade(this, 'player'); }); return; }
    const viaScope = this.scopeHeld, press = viaScope ? false : Input.mhit[0] || Input.hit('Fire') || this.shotQ > 0; let trig = Input.mouse[0] || (!viaScope && Input.down('Fire'));
    const raising = this.fAim > 0 && g.vm.ads < (d.scope ? 0.85 : 0.55); // subiendo el arma: el tiro espera a tener la mira
    // un toque que llega un instante antes de poder disparar no se pierde
    this.bufT = press ? (this.fAim > 0 ? 0.4 : 0.16) : (this.bufT || 0) - dt; const trigHit = press || (this.bufT > 0 && wp.ammo > 0);
    // disparo automático (opcional): con la mira sobre un enemigo a tiro
    const on = as && Input.touch && g.settings.autoFire && as.dv === 0 && Math.abs(as.dy) < (as.dp < -0.24 / as.dist ? 0.13 / as.dist : as.size * 0.8) && as.dist < (this.ads ? d.scope ? 130 : 75 : d.mode === 'auto' ? 32 : 24);
    this.autoT = on ? (this.autoT || 0) + dt : 0; const autoF = this.autoT > 0.12 && !this.sprint && wp.ammo > 0; if (autoF) trig = true;
    // en táctil, mantener pulsado repite también con las armas semiautomáticas, a ritmo cómodo
    const rep = Input.touch && trig && this.shotAge > (this.ads ? 0.36 : 0.3);
    const want = d.mode === 'auto' ? trig : trigHit || rep;
    if (want && !raising && this.fireT <= 0 && !this.sprint && g.vm.throwT < 0) {
      if (wp.ammo <= 0) { if (press) { g.audio.click(0, 0.3, 2500); if (wp.reserve > 0) this.startReload(); else { const o = this.slots.findIndex(s => s.ammo + s.reserve > 0); if (o >= 0) this.swap(o); } } return; } // sin balas: se saca la otra arma
      wp.ammo--; this.bufT = 0; this.shotQ = 0; this.shotAge = 0; this.fireT = 60 / d.rpm; if (d.mode === 'bolt') this.fireT = Math.max(this.fireT, 1.0);
      this.stats.shots++;
      g.playerFire(this, d);
      this.recoilP += d.rec[0] * (this.crouch ? 0.7 : 1) * (this.ads ? 0.8 : 1) * (0.8 + Math.random() * 0.4);
      this.recoilY += (Math.random() - 0.4) * d.rec[1];
      this.spreadK = Math.min(1, this.spreadK + (d.mode === 'auto' ? 0.12 : 0.45));
      g.vm.fire(d);
      if (wp.ammo === 0 && wp.key === 'garand') g.audio.ping();
      if (wp.ammo === 0 && wp.reserve > 0) g.later(0.35, () => { if (!this.dead && this.weapon === wp && wp.ammo === 0 && this.reloadT <= 0 && !(this.grenAim >= 0)) this.startReload(); });
    }
    this.spreadK = Math.max(0, this.spreadK - dt * 2.2);
  }
  swap(i) { this.cur = i; this.reloadT = 0; this.fireT = 0.45; this.grenAim = -1; this.fAim = this.shotQ = 0; this.g.vm.set(this.weapon.key); this.g.audio.click(0, 0.2, 900); }
  // al pausar se suelta lo que estaba a medias: si no, la granada o el tiro salían solos al volver
  letGo() { Input.aimOn = false; this.grenAim = -1; this.scopeHeld = false; this.fAim = this.shotQ = this.bufT = 0; }
  startReload() { const d = this.def; this.reloadT = d.reload; this.g.vm.reload(d.reload); this.g.audio.reload(this.weapon.key); }
  // mirando por la mira telescópica (el arma no se dibuja: se ve el visor)
  get scoped() { return !!(this.ads && this.def.scope && !this.dead && this.g.vm.ads > 0.82); }
  // dispersión actual (radianes)
  spread() { const d = this.def; let s = this.ads ? d.ads : d.hip; const mv = Math.hypot(this.vel.x, this.vel.z); s *= 1 + mv * (this.ads ? 0.25 : 0.12) + (this.onGround ? 0 : 2); if (this.crouch) s *= 0.75; return s + this.spreadK * (this.ads ? d.ads * 2 + 0.004 : 0.02); }
  damage(n, from) {
    if (this.dead || this.g.god || this.protT > 0) return; // (protT: protección breve al reaparecer en el campo de batalla)
    this.hp -= n * (this.g.diff.dmgTaken || 1); this.regenT = 5; this.g.audio.hurt(); this.g.hurtFlash = Math.min(1, this.g.hurtFlash + n / 60);
    if (from) this.g.hud.damageDir(from);
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.g.playerDied(); }
  }
}
const offBand = (dp, dist) => dp < -BAND_UP / dist ? dp + BAND_UP / dist : dp > BAND_DN / dist ? dp - BAND_DN / dist : 0;
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
