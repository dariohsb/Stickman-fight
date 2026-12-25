// Sonido sintetizado: disparos con eco, explosiones, chasquidos de bala, pasos y ambiente de batalla lejana
export class Audio {
  constructor() { this.ok = false; this.vol = 0.8; this.listener = { x: 0, y: 0, z: 0, yaw: 0 }; }
  init() {
    if (this.ok) return; const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = this.c = new C();
    this.master = c.createGain(); this.master.gain.value = this.vol;
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 4;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 20000;
    this.master.connect(this.lp); this.lp.connect(this.comp); this.comp.connect(c.destination);
    // reverberación exterior: rebotes en fachadas
    this.verb = c.createConvolver(); this.verb.buffer = this.impulse(2.4, 2.6); this.verbG = c.createGain(); this.verbG.gain.value = 0.32; this.verb.connect(this.verbG); this.verbG.connect(this.master);
    this.noise = this.noiseBuf(2);
    this.ok = true; this.startAmbience();
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  impulse(dur, decay) { const c = this.c, n = c.sampleRate * dur, b = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < n; i++) { const t = i / n; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < c.sampleRate * 0.03 ? 0.2 : 1) * (1 + (Math.random() < 0.002 ? 4 : 0)); } } return b; }
  noiseBuf(dur) { const c = this.c, n = c.sampleRate * dur, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; d[i] = w; } return b; }
  // cuenta de voces activas: devuelve false si ya hay max sonando (max 0 = siempre suena)
  busy(max, end) {
    const now = this.c.currentTime, V = this.voices || (this.voices = []); let w = 0;
    for (let i = 0; i < V.length; i++) if (V[i] > now) V[w++] = V[i]; V.length = w;
    if (max && w >= max) return false; V.push(end); return true;
  }
  // panorama y atenuación según la posición relativa al oyente
  spatial(x, y, z) {
    const L = this.listener, dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz, (y - L.y) * 0.5);
    const a = Math.atan2(dz, dx) - L.yaw, pan = Math.sin(a) * Math.min(1, d / 3);
    return { d, pan, att: 1 / (1 + d * 0.06), far: d };
  }
  out(gain, pan, dist, wet = 1) {
    const c = this.c, g = c.createGain(); g.gain.value = gain;
    const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan || 0));
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(600, 18000 / (1 + (dist || 0) * 0.025));
    g.connect(f); f.connect(p); p.connect(this.master);
    const sg = c.createGain(); sg.gain.value = wet * Math.min(1.4, 0.4 + (dist || 0) * 0.012); p.connect(sg); sg.connect(this.verb);
    return g;
  }
  burst(dst, t, dur, f0, f1, q, vol, type = 'bandpass') {
    const c = this.c, s = c.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const bf = c.createBiquadFilter(); bf.type = type; bf.frequency.setValueAtTime(f0, t); bf.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + dur); bf.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(bf); bf.connect(g); g.connect(dst); s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.05);
  }
  thump(dst, t, f, dur, vol) { const c = this.c, o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.35, t + dur); const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(dst); o.start(t); o.stop(t + dur + 0.02); }
  // disparo: k = tipo de arma; own = disparado por el jugador
  shot(k, x, y, z, own) {
    if (!this.ok) return; const c = this.c, t = c.currentTime + 0.001;
    const sp = own ? { pan: 0, att: 1, d: 0 } : this.spatial(x, y, z);
    if (!own && sp.d > 600) return;
    const delay = own ? 0 : sp.d / 343 * 0.35;
    const big = k === 'garand' || k === 'kar98', mg = k === 'mg42', smg = k === 'thompson' || k === 'mp40', pistol = k === 'colt';
    // límite de voces: con varias ametralladoras a la vez, los disparos lejanos quedan tapados por los demás;
    // no se crean (cada uno son ~15 nodos de audio y en móvil el hilo de audio acababa entrecortándose)
    if (!this.busy(own ? 0 : sp.d > 25 ? 12 : 20, t + delay + (big ? 0.5 : 0.35) + (sp.d > 120 ? 0.95 : 0))) return;
    const v = (own ? 0.9 : 1.2 * sp.att) * (big ? 1.1 : mg ? 1 : smg ? 0.75 : 0.65);
    const o = this.out(1, sp.pan, sp.d, own ? 0.9 : 1.3);
    const tt = t + delay;
    this.burst(o, tt, big ? 0.22 : 0.14, big ? 2600 : 3200, 500, 0.7, v * 0.9);
    this.burst(o, tt, big ? 0.5 : 0.3, 900, 120, 0.5, v * 0.7, 'lowpass');
    this.thump(o, tt, big ? 120 : 150, big ? 0.35 : 0.22, v * (big ? 1.1 : 0.8));
    if (own) this.burst(o, tt, 0.05, 6000, 3000, 1, v * 0.35, 'highpass');
    if (sp.d > 120) this.burst(o, tt + 0.05, 0.9, 400, 80, 0.4, v * 0.4, 'lowpass');
    if (own && k === 'kar98') { this.click(t + 0.45, 0.25, 1400); this.click(t + 0.62, 0.25, 900); }
  }
  // el "ping" del peine del M1
  ping() { if (!this.ok) return; const c = this.c, t = c.currentTime + 0.12; for (const [f, v] of [[2650, 0.12], [3980, 0.06], [5310, 0.03]]) { const o = c.createOscillator(); o.frequency.value = f; const g = c.createGain(); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.7); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.75); } }
  click(t, v = 0.2, f = 2000) { if (!this.ok) return; const c = this.c; t = t || c.currentTime; this.burst(this.master, t, 0.03, f, f * 0.6, 4, v); }
  reload(kind) { if (!this.ok) return; const t = this.c.currentTime; this.click(t + 0.15, 0.18, 1200); this.click(t + 0.55, 0.22, 1800); this.click(t + (kind === 'garand' ? 1.5 : 1.0), 0.3, 900); }
  // chasquido supersónico y silbido cuando una bala pasa cerca
  crack(side) {
    if (!this.ok) return; const c = this.c, t = c.currentTime, o = this.out(1, side, 0, 0.3);
    this.burst(o, t, 0.03, 5000, 2500, 2, 0.5, 'highpass'); this.burst(o, t + 0.01, 0.15, 1800, 600, 3, 0.18);
  }
  impact(mat, x, y, z) {
    if (!this.ok) return; const sp = this.spatial(x, y, z); if (sp.d > 60) return; if (!this.busy(sp.d > 15 ? 14 : 22, this.c.currentTime + 0.15)) return; const t = this.c.currentTime, o = this.out(sp.att * 0.8, sp.pan, sp.d, 0.4);
    if (mat === 'metal') { this.burst(o, t, 0.12, 4200, 2500, 6, 0.35); const os = this.c.createOscillator(); os.frequency.value = 1800 + Math.random() * 900; const g = this.c.createGain(); g.gain.setValueAtTime(0.08 * sp.att, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3); os.connect(g); g.connect(o); os.start(t); os.stop(t + 0.32); }
    else if (mat === 'flesh') this.burst(o, t, 0.08, 700, 300, 1, 0.5);
    else if (mat === 'wood') this.burst(o, t, 0.08, 1500, 600, 2, 0.4);
    else this.burst(o, t, 0.1, 2200, 800, 1, 0.35);
  }
  explosion(x, y, z, big = 1) {
    if (!this.ok) return; const sp = this.spatial(x, y, z), c = this.c, t = c.currentTime + sp.d / 343 * 0.4;
    const o = this.out(Math.min(1.6, 2.2 * sp.att) * big, sp.pan, sp.d * 0.5, 1.6);
    this.burst(o, t, 1.6, 1200, 60, 0.4, 1.0, 'lowpass'); this.thump(o, t, 70, 1.2, 1.3); this.burst(o, t, 0.3, 3000, 500, 0.6, 0.6);
    for (let k = 0; k < 6; k++) this.burst(o, t + 0.3 + Math.random() * 1.2, 0.08, 2500, 1500, 2, 0.08);
  }
  step(surface, own, x, y, z, run) {
    if (!this.ok) return; const c = this.c, t = c.currentTime;
    let o; if (own) o = this.out(1, 0, 0, 0.1); else { const sp = this.spatial(x, y, z); if (sp.d > 30) return; o = this.out(sp.att, sp.pan, sp.d, 0.2); }
    const v = (run ? 0.16 : 0.09) * (own ? 1 : 0.8);
    if (surface === 'wood') { this.burst(o, t, 0.07, 500, 200, 2, v * 1.2); }
    else if (surface === 'stone') this.burst(o, t, 0.06, 2400, 1000, 1.5, v);
    else { this.burst(o, t, 0.09, 900, 400, 0.8, v); this.burst(o, t + 0.03, 0.07, 3000, 1500, 1, v * 0.35); }
  }
  swing() { if (!this.ok) return; this.burst(this.master, this.c.currentTime, 0.2, 500, 1400, 1.2, 0.22); }
  thud() { if (!this.ok) return; const t = this.c.currentTime; this.burst(this.master, t, 0.12, 900, 200, 1, 0.6); this.thump(this.master, t, 130, 0.16, 0.7); }
  // proyectil de artillería que cae: silbido descendente
  whistle(x, y, z, dur = 1) {
    if (!this.ok) return; const sp = this.spatial(x, y, z), c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'sine';
    o.frequency.setValueAtTime(1900, t); o.frequency.exponentialRampToValueAtTime(520, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.out(Math.min(1, sp.att * 1.6), sp.pan, sp.d * 0.4, 0.8)); o.start(t); o.stop(t + dur + 0.02);
  }
  // aviso de racha o ascenso: notas ascendentes
  notes(f) { if (!this.ok) return; const c = this.c, t = c.currentTime; f.forEach((q, i) => { const o = c.createOscillator(), g = c.createGain(), a = t + i * 0.11; o.type = 'triangle'; o.frequency.value = q; g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(0.12, a + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, a + 0.35); o.connect(g); g.connect(this.master); o.start(a); o.stop(a + 0.4); }); }
  hurt() { if (!this.ok) return; const t = this.c.currentTime; this.burst(this.master, t, 0.18, 500, 150, 1, 0.6, 'lowpass'); this.thump(this.master, t, 90, 0.25, 0.5); }
  // baja confirmada: golpe seco y nota grave, distinto del simple acierto
  killmark() { if (!this.ok) return; const t = this.c.currentTime + 0.05; this.thump(this.master, t, 210, 0.13, 0.4); this.burst(this.master, t, 0.07, 2600, 1500, 3, 0.16); }
  // latido con poca salud
  heart() { if (!this.ok) return; const t = this.c.currentTime; this.thump(this.master, t, 74, 0.14, 0.42); this.thump(this.master, t + 0.19, 62, 0.16, 0.3); }
  hitmark(head) { if (!this.ok) return; const c = this.c, t = c.currentTime, o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = head ? 1900 : 1300; const g = c.createGain(); g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.07); o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.08); }
  // pitido tras una explosión cercana (amortigua todo lo demás)
  deafen(k) {
    if (!this.ok || k <= 0) return; const c = this.c, t = c.currentTime;
    this.lp.frequency.cancelScheduledValues(t); this.lp.frequency.setValueAtTime(400 + (1 - k) * 2000, t); this.lp.frequency.exponentialRampToValueAtTime(20000, t + 1.5 + k * 3);
    const o = c.createOscillator(); o.frequency.value = 3600; const g = c.createGain(); g.gain.setValueAtTime(0.05 * k, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 2 + k * 3); o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 5.2);
  }
  // ambiente: viento, pájaros y batalla lejana
  startAmbience() {
    const c = this.c;
    const wind = c.createBufferSource(); wind.buffer = this.noise; wind.loop = true;
    const wf = c.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 380; const wg = c.createGain(); wg.gain.value = 0.05;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.07; const lg = c.createGain(); lg.gain.value = 0.03; lfo.connect(lg); lg.connect(wg.gain); lfo.start();
    wind.connect(wf); wf.connect(wg); wg.connect(this.master); wind.start();
    this.ambT = 0;
  }
  tickAmbience(dt, intensity) {
    if (!this.ok) return; this.ambT -= dt; if (this.ambT > 0) return;
    this.ambT = 1.5 + Math.random() * 5 / (0.5 + intensity);
    const c = this.c, t = c.currentTime, pan = Math.random() * 2 - 1, r = Math.random();
    if (r < 0.35) { // artillería lejana
      const o = this.out(0.5 + Math.random() * 0.4, pan, 400, 2); this.burst(o, t, 2.2, 260, 40, 0.5, 0.8, 'lowpass'); this.thump(o, t, 45, 1.6, 0.6);
    } else if (r < 0.7) { // ráfaga de ametralladora lejana
      const o = this.out(0.25, pan, 300, 2), n = 5 + Math.floor(Math.random() * 12);
      for (let k = 0; k < n; k++) { this.burst(o, t + k * 0.05, 0.12, 700, 150, 0.6, 0.5, 'lowpass'); }
    } else if (r < 0.85) { // disparos sueltos
      const o = this.out(0.3, pan, 250, 2); for (let k = 0; k < 1 + Math.random() * 3; k++) this.burst(o, t + k * (0.3 + Math.random()), 0.3, 900, 100, 0.5, 0.6, 'lowpass');
    } else if (intensity < 0.5) { // pájaro
      const o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); p.pan.value = pan; o.type = 'sine';
      const f = 2400 + Math.random() * 1600; for (let k = 0; k < 4; k++) { o.frequency.setValueAtTime(f, t + k * 0.13); o.frequency.exponentialRampToValueAtTime(f * 1.4, t + k * 0.13 + 0.08); }
      g.gain.setValueAtTime(0.0001, t); for (let k = 0; k < 4; k++) { g.gain.setValueAtTime(0.015, t + k * 0.13); g.gain.exponentialRampToValueAtTime(0.0001, t + k * 0.13 + 0.1); }
      o.connect(g); g.connect(p); p.connect(this.master); o.start(t); o.stop(t + 0.6);
    }
  }
}
