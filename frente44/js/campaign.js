// Puntos de control de la campaña: se guardan al completar cada objetivo (también entre visitas) y desde ellos se continúa
import { WEAPONS } from './weapons.js';
const KEY = 'frente44.campana';
// fase → dónde se retoma: índice del disparador que la arranca, posición, orientación y nombre
export const CHECKPOINTS = {
  1: { t: 0, x: -76, z: 5, yaw: 0, name: 'La entrada del pueblo' },
  2: { t: 1, x: -26, z: 0, yaw: 0, name: 'El cañón antiaéreo' },
  5: { t: 2, x: 14, z: -10, yaw: 1, name: 'El puesto de mando' },
  7: { t: 3, x: 24, z: -3, yaw: -1.2, name: 'El contraataque' },
  8: { t: 4, x: 34, z: 0, yaw: 0, name: 'La extracción' }
};
const num = (v, d = 0) => Number.isFinite(v) && v >= 0 ? v : d;
export const Campaign = {
  load() {
    try {
      const o = JSON.parse(localStorage.getItem(KEY) || 'null'); if (!o || !Object.hasOwn(CHECKPOINTS, o.n) || !Array.isArray(o.slots)) return null;
      const slots = o.slots.filter(s => s && Object.hasOwn(WEAPONS, s.key)).slice(0, 2).map(s => ({ key: s.key, ammo: Math.min(WEAPONS[s.key].mag, num(s.ammo)), reserve: Math.min(999, num(s.reserve)) })); if (!slots.length) return null;
      const st = o.stats || {}; return { n: +o.n, slots, grenades: Math.min(6, num(o.grenades)), time: num(o.time), stats: { shots: num(st.shots), hits: num(st.hits), kills: num(st.kills), heads: num(st.heads) }, allies: Array.isArray(o.allies) ? o.allies.map(String).slice(0, 3) : [] };
    } catch (e) { return null; }
  },
  save(o) { this.mem = o; try { localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { } },
  // (la copia en memoria sirve si el navegador no deja guardar)
  get() { return this.load() || this.mem || null; },
  clear() { this.mem = null; try { localStorage.removeItem(KEY); } catch (e) { } }
};
