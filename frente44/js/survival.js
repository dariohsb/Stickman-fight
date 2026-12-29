// Última defensa: la escuadra resiste en la plaza oleadas cada vez mayores. Entre oleadas llegan suministros y relevos.
// Se pierde al agotar las vidas o si el enemigo se queda con la plaza
import * as THREE from 'three';
import { WEAPONS } from './weapons.js';
import { popScore } from './cqui.js';
import { Heroics, barrage } from './heroics.js';
import { CLASSES, classOf } from './classes.js';

const MAX = { baja: 7, media: 9, alta: 12, ultra: 12 }; // enemigos vivos a la vez
const SIDES = [
  { name: 'el este', pts: [[98, -10], [104, -18], [92, 2]] },
  { name: 'el noreste', pts: [[80, -62], [90, -54], [70, -66]] },
  { name: 'el oeste', pts: [[-46, 0], [-52, -8], [-50, 9]] },
  { name: 'el sur', pts: [[72, 24], [62, 32], [78, 34]] }
];
const MATES = ['Sgto. Kowalski', 'Cabo Reyes', 'Soldado Miller'], PAUSE = 18;

export class Survival extends Heroics {
  constructor(game) {
    super(game); const L = game.level, W = game.world;
    this.me = { pts: 0, k: 0 }; this.ui = { medal: (w, n) => popScore(w, n, true) };
    this.zone = { x: L.flak.x, z: L.flak.z + 3, r: 14, owner: 'ally', n: { ally: 0, axis: 0 } };
    this.wave = 0; this.left = 0; this.queue = []; this.breakT = 12; this.fighting = false; this.lives = 2; this.hold = 1; this.respawnT = null; this.waveT = 0; this.supplies = true; this.goT = 0;
    this.max = MAX[game.app.settings.quality] || 9;
    const s = W.nearestWalkable(this.zone.x - 4, this.zone.z + 5, 6) || this.zone; this.start = s;
    game.p.pos.set(s.x, W.heightAt(s.x, s.z), s.z); game.p.yaw = 0;
    this.reinforce();
    this.makeCrate();
    game.interacts = [{ x: this.crate.x, z: this.crate.z, r: 2.6, label: 'Coger suministros', hold: 0.7, ok: () => this.supplies && !game.p.dead, done: () => this.resupply() }];
    game.setObjective('Prepárate', 'Coloca a tu escuadra: el primer ataque está al caer.', this.zone);
    game.radio('Mando', 'La columna no llegará hasta que podáis abrirle paso. Aguantad en la plaza todo lo posible.');
  }
  makeCrate() {
    const g = this.g, c = g.world.nearestWalkable(this.zone.x - 6, this.zone.z + 8, 6) || this.start, y = g.world.heightAt(c.x, c.z); this.crate = { x: c.x, z: c.z };
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b6a3e, roughness: 0.85 }), band = new THREE.MeshStandardMaterial({ color: 0xd9cfa8, roughness: 0.8 });
    const grp = this.mesh = new THREE.Group(), box = (m, w, h, d, x, yy, z, r = 0) => { const q = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); q.position.set(x, yy, z); q.rotation.y = r; q.castShadow = q.receiveShadow = true; grp.add(q); };
    box(wood, 1.1, 0.5, 0.6, 0, 0.25, 0); box(wood, 0.8, 0.36, 0.5, 0.05, 0.68, 0.02, 0.3); box(wood, 0.5, 0.34, 0.4, 0.95, 0.17, 0.25, -0.5);
    box(band, 1.12, 0.09, 0.61, 0, 0.3, 0); box(band, 0.09, 0.51, 0.61, -0.3, 0.26, 0); box(band, 0.09, 0.51, 0.61, 0.3, 0.26, 0);
    grp.position.set(c.x, y, c.z); grp.rotation.y = 0.4; g.scene.add(grp);
  }
  // compañeros que faltan (al empezar y tras cada oleada)
  reinforce() {
    const g = this.g; let n = 0;
    MATES.forEach((name, i) => {
      if (g.bots.some(b => b.alive && b.name === name)) return;
      const a = i * 2.1, w = g.world.nearestWalkable(this.start.x + Math.cos(a) * 3, this.start.z + Math.sin(a) * 3, 4) || this.start;
      g.spawn({ team: 'ally', role: i === 1 ? 'smg' : 'rifle', x: w.x, z: w.z, yaw: 0, name, follow: i - 1 }); n++;
    });
    for (const b of g.bots) if (b.alive && b.team === 'ally') b.hp = b.maxHp;
    return n;
  }
  resupply() {
    const p = this.g.p; this.supplies = false;
    for (const s of p.slots) { s.ammo = WEAPONS[s.key].mag; s.reserve = Math.max(s.reserve, WEAPONS[s.key].reserve || WEAPONS[s.key].mag * 2); }
    p.grenades = Math.max(p.grenades, CLASSES[classOf(this.g.settings.loadout)].grenades); p.hp = 100; p.reloadT = 0; this.g.vm.reloadT = -1;
    this.g.audio.reload('x'); this.g.radio(null, 'Munición, granadas y vendas repuestas.');
  }
  // composición: más gente cada vez y, poco a poco, tiradores y ametralladoras
  startWave() {
    const g = this.g, w = ++this.wave, n = Math.min(40, 5 + Math.round(w * 1.8)), k = w < 3 ? 1 : w < 6 ? 2 : 3;
    const sides = SIDES.slice().sort(() => Math.random() - 0.5).slice(0, k); this.sides = sides; this.queue = [];
    const snipers = w < 3 ? 0 : Math.min(3, 1 + Math.floor((w - 3) / 4)), mgs = w < 4 ? 0 : Math.min(4, 1 + Math.floor((w - 4) / 3)), smg = Math.min(0.55, 0.2 + w * 0.04);
    for (let i = 0; i < n; i++) this.queue.push(i < snipers ? 'sniper' : i < snipers + mgs ? 'mg' : Math.random() < smg ? 'smg' : 'rifle');
    this.queue.sort(() => Math.random() - 0.5);
    this.left = n; this.fighting = true; this.waveT = 0; this.goT = 0;
    const from = sides.map(s => s.name).join(' y ').replace(/ y (?=.* y )/g, ', ');
    g.radio('Sgto. Kowalski', `¡Oleada ${w}! ¡Vienen por ${from}!`, true); g.audio.notes([392, 330]);
    g.setObjective(`Oleada ${w}: defiende la plaza`, `Ataque por ${from}. No dejes que se queden con la plaza.`, this.zone);
    // desde la cuarta oleada, la artillería enemiga castiga a quien no se mueve
    if (w >= 4 && w % 2 === 0) { const hit = () => { if (g.ended || g.p.dead) return; g.radio(null, '¡Artillería enemiga! ¡Muévete!', true); barrage(g, g.p.pos.x, g.p.pos.z, { n: 5 + Math.min(4, w >> 2), r: 13, delay: 3.4, owner: { team: 'axis', role: 'arty' }, spare: 'axis' }); }; g.later(14 + Math.random() * 8, hit); if (w >= 8) g.later(38 + Math.random() * 8, hit); }
  }
  spawnNext() {
    const g = this.g, role = this.queue.pop(), s = this.sides[Math.floor(Math.random() * this.sides.length)], [x, z] = s.pts[Math.floor(Math.random() * s.pts.length)];
    const w = g.world.nearestWalkable(x + (Math.random() - 0.5) * 8, z + (Math.random() - 0.5) * 8, 6) || { x, z };
    const b = g.spawn({ team: 'axis', role, x: w.x, z: w.z, yaw: Math.atan2(this.zone.z - w.z, this.zone.x - w.x) });
    b.cq = true; b.obj = this.zone; b.anchor = { x: this.zone.x, z: this.zone.z, r: 30 };
  }
  endWave() {
    const g = this.g, bonus = 100 + this.wave * 50; this.fighting = false; this.breakT = PAUSE; this.supplies = true;
    if (!g.p.dead) { this.me.pts += bonus; popScore(`Oleada ${this.wave} superada`, bonus, true); }
    const extra = this.wave % 4 === 0 && this.lives < 2; if (extra) this.lives++;
    const n = this.reinforce(); g.audio.notes([523, 659, 784]);
    g.radio('Sgto. Kowalski', 'Se retiran. Hay suministros en la plaza.' + (n ? ' Llegan relevos.' : '') + (extra ? ' Tienes una vida más.' : ''));
    g.setObjective('Reabastécete', 'Coge munición y granadas antes del próximo ataque.', this.crate);
  }
  update(dt) {
    const g = this.g, Z = this.zone; if (this.recon > 0) this.recon -= dt; if (g.p.protT > 0) g.p.protT -= dt;
    for (let i = g.bots.length - 1; i >= 0; i--) { const b = g.bots[i]; if (!b.alive && b.deadT > 9) { b.dispose(); g.bots.splice(i, 1); } }
    if (g.p.dead && this.respawnT != null && (this.respawnT -= dt) <= 0) this.respawn();
    let axis = 0; Z.n.ally = Z.n.axis = 0;
    for (const a of g.actors) { if (!a.alive) continue; if (a.team === 'axis') axis++; if (Math.hypot(a.pos.x - Z.x, a.pos.z - Z.z) < Z.r) Z.n[a.team]++; }
    if (this.fighting) {
      this.waveT += dt; this.left = axis + this.queue.length;
      if (this.queue.length && (this.goT -= dt) <= 0) { this.goT = 0.55; if (axis < this.max) this.spawnNext(); }
      if (this.left <= 3 && this.recon < 1 && this.waveT > 15) this.recon = 1.5; // a los últimos se los ve en la brújula: nada de buscarlos por todo el pueblo
      if (!this.left) this.endWave();
      else if (this.waveT > 150 && !this.queue.length && axis <= 3) this.startWave(); // rezagados que no llegan: no frenan la partida
    } else if ((this.breakT -= dt) <= 0) this.startWave();
    // dominio de la plaza: baja mientras haya más enemigos que defensores dentro
    const d = Z.n.axis - Z.n.ally, was = this.hold;
    if (d > 0) this.hold = Math.max(0, this.hold - dt * 0.022 * Math.min(3, d)); else if (!Z.n.axis) this.hold = Math.min(1, this.hold + dt * 0.03);
    if (was > 0.4 && this.hold <= 0.4) g.radio('Mando', '¡Estáis perdiendo la plaza! ¡Volved a entrar!', true);
    if (this.hold <= 0 && !g.ended) { this.lost = 'plaza'; g.finish(false); }
  }
  onKill(victim, by, zone, how) {
    if (!by || !by.isPlayer || victim.team === 'ally') return;
    this.me.k++; this.me.pts += 100; popScore('Baja', 100); if (zone === 'head') { this.me.pts += 25; popScore('Disparo a la cabeza', 25); }
    this.heroics(victim, null, how);
  }
  get strikeEvery() { return 8; } // aquí hay muchos más enemigos que en la Conquista
  playerDied() {
    const g = this.g; this.streak = 0; this.multi = 0; g.vm.root.visible = false;
    if (this.lives > 0) { this.lives--; this.respawnT = 4; g.radio(null, `Has caído. Vuelves en unos segundos (${this.lives ? (this.lives > 1 ? 'te quedan ' : 'te queda ') + this.lives + ' más' : 'es tu última vida'}).`, true); }
    else { this.lost = 'vidas'; g.radio(null, 'Has caído.', true); g.later(2.2, () => g.finish(false)); }
  }
  respawn() {
    const g = this.g, old = g.p, c = CLASSES[classOf(g.settings.loadout)], s = this.start; this.respawnT = null;
    g.p = new old.constructor(g, s.x, s.z, c.weapons, c.grenades); g.p.stats = old.stats; g.p.yaw = old.yaw; g.p.protT = 3;
    g.vm.root.visible = true; g.vm.reset(); g.vm.set(g.p.weapon.key); g.hurtFlash = 0;
  }
  result() { return { waves: this.fighting ? this.wave - 1 : this.wave, pts: this.me.pts, kills: this.me.k, medals: this.medals, streak: this.bestStreak, lost: this.lost }; }
  dispose() { this.g.scene.remove(this.mesh); const m = new Set(); this.mesh.traverse(o => { if (o.isMesh) { o.geometry.dispose(); m.add(o.material); } }); for (const x of m) x.dispose(); document.querySelector('#pops').innerHTML = ''; }
}
