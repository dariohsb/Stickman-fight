// Rachas de bajas, condecoraciones y artillería: lo comparten la Conquista y la Última defensa
import * as THREE from 'three';
import { STREAK } from './classes.js';

// condecoraciones: puntos extra por hazañas
const MEDALS = { doble: ['Doble baja', 50], triple: ['Triple baja', 100], lejos: ['Tiro lejano', 50], culata: ['Culatazo', 50], venganza: ['Venganza', 25], racha: ['Imparable', 100] };

// salva de artillería sobre un punto: silbido y explosión, repartidas en el tiempo
export function barrage(g, x, z, o) {
  for (let i = 0; i < o.n; i++) {
    const a = Math.random() * 6.283, r = i ? Math.sqrt(Math.random()) * o.r : 0, sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r, t = o.delay + i * 0.5 + Math.random() * 0.25, y = g.world.groundAt(sx, sz, 50);
    g.later(t - 1, () => { if (!g.ended) g.audio.whistle(sx, y, sz, 1); });
    g.later(t, () => { if (!g.ended) g.explode(new THREE.Vector3(sx, y + 0.15, sz), 1.15, o.owner, { how: 'arty', spare: o.spare }); });
  }
}
// quien hereda aporta: this.me (con pts) y this.ui (con medal)
export class Heroics {
  constructor(game) { this.g = game; this.streak = 0; this.bestStreak = 0; this.strike = false; this.recon = 0; this.medals = 0; this.multi = 0; this.lastKillT = -9; this.nemesis = null; }
  medal(k) { const [name, n] = MEDALS[k]; this.medals++; this.me.pts += n; this.ui.medal(name, n); }
  heroics(victim, vs, how) {
    const g = this.g, P = g.p.pos;
    this.multi = g.time - this.lastKillT < 4 ? this.multi + 1 : 1; this.lastKillT = g.time;
    if (this.multi === 2) this.medal('doble'); else if (this.multi === 3) this.medal('triple');
    if (how === 'melee') this.medal('culata');
    if (!how && Math.hypot(victim.pos.x - P.x, victim.pos.z - P.z) > 70) this.medal('lejos');
    if (vs && this.nemesis === vs) { this.medal('venganza'); this.nemesis = null; }
    // las bajas de la artillería no alimentan la racha: si no, una llamaría a la siguiente
    if (how === 'arty' || g.p.dead) return;
    this.streak++; this.bestStreak = Math.max(this.bestStreak, this.streak);
    if (this.streak === STREAK.recon) { this.recon = 25; g.radio('Mando', 'Buena racha. Reconocimiento: te marcamos al enemigo en la brújula.'); g.audio.notes([660, 880]); }
    if (this.streak % this.strikeEvery === 0 && !this.strike) { this.strike = true; g.radio('Mando', 'Artillería a tu disposición. Apunta al objetivo y pídela.'); g.audio.notes([660, 880, 1100]); }
    if (this.streak === 10) this.medal('racha');
  }
  get strikeEvery() { return STREAK.strike; }
  // artillería sobre el punto al que se mira
  callStrike() {
    const g = this.g, p = g.p; if (!this.strike || p.dead || g.ended) return;
    const e = p.eyePos(new THREE.Vector3()), f = p.forward(new THREE.Vector3()), h = g.world.raycast(e, f, 160);
    let x, z; if (h) { x = h.point.x; z = h.point.z; } else { const l = Math.hypot(f.x, f.z) || 1; x = e.x + f.x / l * 90; z = e.z + f.z / l * 90; }
    if (Math.hypot(x - p.pos.x, z - p.pos.z) < 16) { g.radio('Mando', 'Demasiado cerca de tu posición. Apunta más lejos.', true); return; }
    this.strike = false; g.radio('Tú', '¡Fuego de artillería sobre mi marca!'); g.audio.click(0, 0.3, 1500);
    barrage(g, x, z, { n: 8, r: 9, delay: 2.6, owner: g.player, spare: 'ally' });
  }
}
