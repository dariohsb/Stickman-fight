// Táctica de escuadra: lo que ve uno lo saben los de alrededor, se reparten los papeles (unos fijan al enemigo con
// fuego y otro lo rodea) y se limita cuántos tiran a dar al jugador a la vez
export class Squad {
  constructor(game) { this.g = game; this.t = 0; this.warnT = 0; this.stats = { flanks: 0, sup: 0, retreats: 0, flee: 0 }; }
  update(dt) {
    this.warnT -= dt; this.t -= dt; if (this.t > 0) return; this.t = 0.5;
    const g = this.g, now = g.time;
    for (const a of g.actors) a._tg = 0;
    for (const b of g.bots) if (b.alive && b.target && b.seeing) b.target._tg = (b.target._tg || 0) + 1;
    // turnos para tirar a dar al jugador: los más cercanos; el resto dispara para mantenerlo a cubierto
    const on = this.on || (this.on = []); on.length = 0;
    for (const b of g.bots) { b.hot = true; if (b.alive && b.seeing && b.target && b.target.isPlayer) on.push(b); }
    const max = g.diff.tokens || 3;
    if (on.length > max) { on.sort((a, b) => rank(a, g.p) - rank(b, g.p)); for (let i = max; i < on.length; i++) on[i].hot = false; }
    for (const team of ['ally', 'axis']) {
      const mates = g.bots.filter(b => b.alive && b.team === team && b.state === 'combat');
      // avisos: quien no ve a nadie recibe la posición que canta un compañero cercano
      for (const b of mates) {
        if (b.seeing) continue;
        let src = null, bd = 32;
        for (const o of mates) if (o !== b && o.seeing && o.target && o.target.alive) { const d = Math.hypot(o.pos.x - b.pos.x, o.pos.z - b.pos.z); if (d < bd) { bd = d; src = o; } }
        if (src && src.last) { if (b.last) b.last.copy(src.last); else b.last = src.last.clone(); b.intelT = now; if (!b.target || !b.target.alive) b.target = src.target; }
      }
      this.assignFlank(mates, team, now);
    }
  }
  // de cada grupo de tres o más contra el mismo enemigo, uno lo rodea mientras los demás lo fijan
  assignFlank(mates, team, now) {
    const groups = new Map();
    for (const b of mates) if (b.target && b.target.alive && b.last) { let a = groups.get(b.target); if (!a) groups.set(b.target, a = []); a.push(b); }
    for (const [T, a] of groups) {
      if (a.length < 3 || a.some(b => b.flank)) continue;
      if (!a.some(b => b.seeing || now - (b.intelT || -99) < 4 || now - b.lastSeenT < 4)) continue;
      if (now < (T._flankT || 0)) continue;
      let best = null, bs = 1e9;
      for (const b of a) {
        if (b.static || b.follow != null || b.hp < b.maxHp * 0.5 || b.suppress > 0.9 || b.fleeT > 0 || b.retreatT > 0) continue;
        const d = Math.hypot(T.pos.x - b.pos.x, T.pos.z - b.pos.z); if (d < 10 || d > 55) continue;
        const s = d * (b.role === 'smg' ? 0.6 : 1) * (b.seeing ? 1.3 : 1); if (s < bs) { bs = s; best = b; }
      }
      T._flankT = now + (best ? 14 : 3) + Math.random() * 5;
      if (!best || !best.startFlank(a)) continue;
      this.stats.flanks++;
      // tus compañeros avisan de por dónde vienen
      const g = this.g, P = g.p;
      if (T.isPlayer && !g.cq && this.warnT <= 0) {
        const who = g.bots.find(b => b.alive && b.follow != null && b.name);
        if (who) { this.warnT = 25; const f = best.flank, side = -(f.x - P.pos.x) * Math.sin(P.yaw) + (f.z - P.pos.z) * Math.cos(P.yaw); g.radio(who.name, side > 0 ? '¡Nos rodean por la derecha!' : '¡Nos rodean por la izquierda!'); }
      }
    }
  }
}
const rank = (b, p) => Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z) - (b.hotWas ? 6 : 0) - (b.role === 'sniper' ? 40 : 0);
