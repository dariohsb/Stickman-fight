// Consejos para quien empieza: aparecen de uno en uno, cuando vienen a cuento, y cada uno deja de salir cuando ya se ha hecho
const KEY = 'frente44.consejos';
const K = (k) => `<kbd>${k}</kbd>`;
// when: cuándo mostrarlo; done: el jugador ya lo ha hecho; pc / tac: texto con teclado y en móvil; urgent: pasa delante
const TIPS = {
  granada: { urgent: true, max: 5, when: (g) => g.grenades.some(q => q.owner !== g.player && q.pos.distanceTo(g.p.pos) < 8), done: (g) => !g.grenades.some(q => q.owner !== g.player && q.pos.distanceTo(g.p.pos) < 9), pc: '¡Granada! Aléjate en dirección contraria a la flecha', tac: '¡Granada! Aléjate en dirección contraria a la flecha' },
  salud: { urgent: true, max: 8, when: (g) => g.p.hp < 65, done: (g) => g.p.hp > 92, pc: `Estás herido: ponte a cubierto (${K('C')} para agacharte). La salud vuelve sola a los 5 segundos`, tac: 'Estás herido: ponte a cubierto y agáchate. La salud vuelve sola a los 5 segundos' },
  mover: { when: (g) => g.time > 1.2, done: (g, s) => g.p.pos.distanceTo(s.pos) > 3, pc: `Muévete con ${K('W')} ${K('A')} ${K('S')} ${K('D')} y mira con el ratón`, tac: 'Arrastra a la izquierda para moverte y a la derecha para mirar' },
  correr: { need: 'mover', when: (g) => g.time > 5, done: (g) => g.p.sprint, pc: `Mantén ${K('Mayús')} para correr`, tac: 'Empuja el joystick hasta el borde para correr' },
  mira: { need: 'mover', when: (g) => g.bots.some(b => b.alive && b.team === 'axis' && b.pos.distanceTo(g.p.pos) < 70), done: (g) => g.p.ads, pc: 'Mantén el clic derecho para mirar por el arma: aciertas mucho más', tac: 'Toca el botón de la mira para apuntar: aciertas mucho más' },
  agachar: { need: 'mira', when: (g) => g.p.suppress > 0.2, done: (g) => g.p.crouch, pc: `Te disparan. ${K('C')} te agacha: detrás de muros y sacos no te alcanzan`, tac: 'Te disparan. Agáchate: detrás de muros y sacos no te alcanzan' },
  lanzar: { need: 'mira', when: (g) => g.time > 45 && g.p.grenades > 0 && g.bots.some(b => b.alive && b.team === 'axis' && b.pos.distanceTo(g.p.pos) < 32), done: (g, s) => g.p.grenades < s.gren, pc: `Mantén ${K('G')} para ver dónde caerá la granada y suelta para lanzarla`, tac: 'Mantén el botón de granada para ver dónde caerá y suelta para lanzarla' }
};
export class Tips {
  constructor(g) { this.g = g; this.el = document.querySelector('#tip'); this.el.hidden = true; this.cur = null; this.gap = 0; this.t = 0; this.chk = 0; this.seen = new Set(); try { for (const k of JSON.parse(localStorage.getItem(KEY) || '[]')) this.seen.add(k); } catch (e) { } }
  static reset() { try { localStorage.removeItem(KEY); } catch (e) { } }
  close(k) { this.seen.add(k); try { localStorage.setItem(KEY, JSON.stringify([...this.seen])); } catch (e) { } this.cur = null; this.gap = 1.5; this.el.hidden = true; }
  update(dt) {
    const g = this.g, on = g.settings.tips !== false && !g.p.dead && !g.ended;
    if (!on) { if (this.cur) { this.cur = null; this.el.hidden = true; } return; }
    this.gap -= dt; this.t += dt; if ((this.chk -= dt) > 0) return; this.chk = 0.15;
    if (this.cur) { const T = TIPS[this.cur]; if ((this.t > 1.2 && T.done(g, this.snap)) || this.t > (T.max || 12)) this.close(this.cur); }
    if (this.seen.size >= Object.keys(TIPS).length) return;
    for (const k in TIPS) {
      const T = TIPS[k]; if (this.seen.has(k) || k === this.cur || (this.cur && !(T.urgent && !TIPS[this.cur].urgent)) || (!T.urgent && this.gap > 0) || (T.need && !this.seen.has(T.need)) || !T.when(g)) continue;
      this.cur = k; this.t = 0; this.snap = { pos: g.p.pos.clone(), gren: g.p.grenades }; this.el.innerHTML = document.body.classList.contains('touch') ? T.tac : T.pc; this.el.classList.toggle('urgent', !!T.urgent); this.el.hidden = false; break;
    }
  }
  dispose() { this.el.hidden = true; }
}
