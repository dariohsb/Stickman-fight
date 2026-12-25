// Clases del jugador, rachas de bajas, condecoraciones y hoja de servicio (rango y totales que se conservan entre partidas)
export const CLASSES = {
  fusilero: { name: 'Fusilero', gun: 'M1 Garand', weapons: ['garand', 'colt'], grenades: 4 },
  asalto: { name: 'Asalto', gun: 'Thompson', weapons: ['thompson', 'colt'], grenades: 4 },
  tirador: { name: 'Tirador', gun: 'Springfield', weapons: ['spring', 'colt'], grenades: 2 },
  apoyo: { name: 'Apoyo', gun: 'BAR', weapons: ['bar', 'colt'], grenades: 3 }
};
export const classOf = (k) => Object.hasOwn(CLASSES, k) ? k : 'fusilero';

// rachas: bajas seguidas sin caer
export const STREAK = { recon: 3, strike: 5 };
export const RANKS = [['Recluta', 0], ['Soldado', 1000], ['Soldado de primera', 3000], ['Cabo', 6500], ['Sargento', 12000], ['Sargento primero', 20000], ['Sargento mayor', 31000], ['Alférez', 45000], ['Teniente', 62000], ['Capitán', 84000], ['Comandante', 112000], ['Coronel', 150000]];
export function rankOf(xp) {
  let i = 0; while (i + 1 < RANKS.length && xp >= RANKS[i + 1][1]) i++;
  const lo = RANKS[i][1], next = RANKS[i + 1];
  return { i, name: RANKS[i][0], next: next ? next[0] : null, left: next ? next[1] - xp : 0, k: next ? (xp - lo) / (next[1] - lo) : 1 };
}
const KEY = 'frente44.servicio', ZERO = { xp: 0, games: 0, wins: 0, kills: 0, best: 0, streak: 0, wave: 0 };
export const Record = {
  load() { const r = { ...ZERO }; try { const o = JSON.parse(localStorage.getItem(KEY) || '{}'); for (const k in ZERO) if (Number.isFinite(o[k]) && o[k] >= 0) r[k] = o[k]; } catch (e) { } return r; },
  // suma una partida y devuelve lo que ha cambiado
  add(g) {
    const r = this.load(), before = rankOf(r.xp), best = r.best, wave = r.wave;
    r.xp += g.xp; r.kills += g.kills; r.streak = Math.max(r.streak, g.streak || 0);
    if (!g.left) { r.games++; if (g.win) r.wins++; } // (una partida abandonada suma experiencia, pero no cuenta como jugada)
    if (g.waves) r.wave = Math.max(r.wave, g.waves);
    if (g.battle) r.best = Math.max(r.best, g.pts);
    try { localStorage.setItem(KEY, JSON.stringify(r)); } catch (e) { }
    const now = rankOf(r.xp); return { xp: g.xp, rank: now, up: now.i > before.i, record: (!!g.battle && g.pts > best && best > 0) || (g.waves > wave && wave > 0) };
  }
};
