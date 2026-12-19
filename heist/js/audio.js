'use strict';
// ===== Audio sintetizado con Web Audio: efectos posicionales y música adaptativa =====
const Sound = (() => {
  let ctx = null, master, sfxBus, musBus, comp, noiseBuf, muffleF;
  const st = { sfx: 0.8, music: 0.45, muted: false };
  let lx = 0, ly = 0;
  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.connect(ctx.destination);
    master = ctx.createGain(); muffleF = ctx.createBiquadFilter(); muffleF.type = 'lowpass'; muffleF.frequency.value = 22000; muffleF.Q.value = 0.5; master.connect(muffleF); muffleF.connect(comp);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    musBus = ctx.createGain(); musBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    apply();
  }
  function apply() { if (!ctx) return; master.gain.value = st.muted ? 0 : 1; sfxBus.gain.value = st.sfx; musBus.gain.value = st.music * 0.55; }
  const now = () => ctx.currentTime;
  function noise(t, dur, o = {}) {
    const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter(); f.type = o.type || 'lowpass'; f.frequency.setValueAtTime(o.freq || 1200, t); f.Q.value = o.q || 0.8;
    if (o.sweep) f.frequency.exponentialRampToValueAtTime(o.sweep, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol || 0.4), t + (o.att || 0.003)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(o.bus || sfxBus); src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  }
  function tone(t, freq, dur, o = {}) {
    const os = ctx.createOscillator(); os.type = o.type || 'sine'; os.frequency.setValueAtTime(freq, t);
    if (o.slide) os.frequency.exponentialRampToValueAtTime(o.slide, t + dur);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol || 0.2), t + (o.att || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = os;
    if (o.filter) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = o.filter; os.connect(f); node = f; }
    node.connect(g); g.connect(o.bus || sfxBus); os.start(t); os.stop(t + dur + 0.05);
  }
  const S = {
    shot(v) { const t = now(); noise(t, 0.22, { freq: 2600, sweep: 280, vol: 0.9 * v }); tone(t, 140, 0.14, { type: 'triangle', slide: 45, vol: 0.7 * v }); noise(t + 0.02, 0.4, { freq: 500, vol: 0.18 * v, type: 'lowpass' }); },
    smg(v) { const t = now(); noise(t, 0.12, { freq: 2400, sweep: 400, vol: 0.7 * v }); tone(t, 120, 0.08, { type: 'triangle', slide: 50, vol: 0.5 * v }); },
    flashbang(v) { const t = now(); noise(t, 0.5, { freq: 3200, sweep: 200, vol: 1.1 * v }); tone(t, 70, 0.4, { type: 'triangle', slide: 30, vol: 0.9 * v }); tone(t + 0.1, 3700, 2.6, { type: 'sine', vol: 0.1 * v }); },
    bark(v) { const t = now(); for (let k = 0; k < 2; k++) { const t0 = t + k * 0.16; tone(t0, 420 + Math.random() * 60, 0.09, { type: 'sawtooth', slide: 240, vol: 0.32 * v, filter: 1500 }); noise(t0, 0.07, { type: 'bandpass', freq: 900, q: 2, vol: 0.3 * v }); } },
    growl(v) { const t = now(); tone(t, 85, 0.7, { type: 'sawtooth', slide: 70, vol: 0.16 * v, filter: 420, att: 0.12 }); noise(t, 0.7, { type: 'bandpass', freq: 220, q: 3, vol: 0.12 * v, att: 0.15 }); },
    yelp(v) { const t = now(); tone(t, 900, 0.25, { type: 'sawtooth', slide: 1500, vol: 0.25 * v, filter: 2400 }); tone(t + 0.25, 1300, 0.3, { type: 'sawtooth', slide: 700, vol: 0.2 * v, filter: 2400 }); },
    bite(v) { const t = now(); noise(t, 0.08, { type: 'bandpass', freq: 1400, q: 1.5, vol: 0.5 * v }); tone(t, 300, 0.12, { type: 'sawtooth', slide: 160, vol: 0.2 * v, filter: 1200 }); },
    shieldHit(v) { const t = now(); tone(t, 1700 + Math.random() * 500, 0.18, { type: 'triangle', slide: 900, vol: 0.25 * v }); noise(t, 0.1, { type: 'highpass', freq: 3000, vol: 0.3 * v }); },
    pin(v) { const t = now(); tone(t, 3100, 0.04, { type: 'square', vol: 0.06 * v }); tone(t + 0.07, 2300, 0.05, { type: 'square', vol: 0.05 * v }); },
    vent(v) { const t = now(); for (let k = 0; k < 4; k++) noise(t + k * 0.22, 0.12, { freq: 900, vol: 0.22 * v }); tone(t, 220, 0.3, { type: 'square', slide: 180, vol: 0.04 * v }); },
    shotgun(v) { const t = now(); noise(t, 0.4, { freq: 1800, sweep: 160, vol: 1 * v }); tone(t, 90, 0.25, { type: 'triangle', slide: 35, vol: 0.9 * v }); noise(t + 0.05, 0.6, { freq: 400, vol: 0.25 * v }); },
    rifle(v) { const t = now(); noise(t, 0.2, { freq: 3200, sweep: 300, vol: 0.85 * v }); tone(t, 180, 0.1, { type: 'square', slide: 60, vol: 0.35 * v, filter: 900 }); noise(t + 0.03, 0.5, { freq: 600, vol: 0.2 * v }); },
    silenced(v) { const t = now(); noise(t, 0.08, { type: 'bandpass', freq: 1100, q: 1.5, vol: 0.5 * v }); tone(t, 240, 0.05, { type: 'triangle', slide: 120, vol: 0.25 * v }); noise(t + 0.03, 0.05, { type: 'highpass', freq: 4000, vol: 0.15 * v }); },
    enemyShot(v) { const t = now(); noise(t, 0.2, { freq: 2000, sweep: 250, vol: 0.7 * v }); tone(t, 110, 0.1, { type: 'triangle', slide: 40, vol: 0.45 * v }); },
    step(v) { noise(now(), 0.05, { type: 'bandpass', freq: 380 + Math.random() * 120, q: 2, vol: 0.13 * v }); },
    glass(v) { const t = now(); noise(t, 0.45, { type: 'highpass', freq: 2800, vol: 0.6 * v }); for (let k = 0; k < 6; k++) tone(t + Math.random() * 0.25, 2200 + Math.random() * 3800, 0.12, { type: 'sine', vol: 0.12 * v }); },
    click(v) { tone(now(), 2600, 0.025, { type: 'square', vol: 0.08 * v }); },
    pin(v) { const t = now(); tone(t, 1300, 0.05, { type: 'square', vol: 0.1 * v, filter: 3000 }); tone(t + 0.04, 1900, 0.08, { type: 'triangle', vol: 0.12 * v }); },
    fail(v) { const t = now(); tone(t, 220, 0.18, { type: 'sawtooth', slide: 120, vol: 0.16 * v, filter: 1200 }); },
    cash(v) { const t = now(); [988, 1319, 1760].forEach((f, k) => tone(t + k * 0.05, f, 0.18, { type: 'triangle', vol: 0.15 * v })); },
    secure(v) { const t = now(); [523, 659, 784, 1047].forEach((f, k) => tone(t + k * 0.07, f, 0.35, { type: 'triangle', vol: 0.18 * v })); noise(t, 0.3, { type: 'highpass', freq: 5000, vol: 0.1 * v }); },
    radio(v) { const t = now(); noise(t, 0.35, { type: 'bandpass', freq: 1700, q: 3, vol: 0.35 * v }); tone(t + 0.05, 1200, 0.08, { type: 'square', vol: 0.06 * v }); tone(t + 0.25, 900, 0.08, { type: 'square', vol: 0.06 * v }); },
    takedown(v) { const t = now(); noise(t, 0.18, { freq: 380, vol: 0.6 * v }); tone(t, 85, 0.16, { type: 'sine', slide: 45, vol: 0.5 * v }); },
    hit(v) { const t = now(); tone(t, 180, 0.05, { type: 'square', vol: 0.12 * v, filter: 1500 }); noise(t, 0.06, { freq: 900, vol: 0.2 * v }); },
    hurt(v) { const t = now(); noise(t, 0.2, { freq: 700, vol: 0.4 * v }); tone(t, 140, 0.18, { type: 'sawtooth', slide: 70, vol: 0.12 * v, filter: 800 }); },
    door(v) { const t = now(); noise(t, 0.14, { freq: 520, vol: 0.3 * v }); tone(t, 170, 0.09, { type: 'triangle', vol: 0.12 * v }); },
    vault(v) { const t = now(); noise(t, 1.6, { freq: 220, vol: 0.6 * v, att: 0.2 }); tone(t, 55, 1.5, { type: 'sawtooth', vol: 0.18 * v, filter: 300, att: 0.2 }); tone(t + 1.3, 880, 0.3, { type: 'triangle', vol: 0.15 * v }); },
    beep(v) { tone(now(), 1050, 0.08, { type: 'square', vol: 0.07 * v }); },
    pager(v) { const t = now(); for (let k = 0; k < 3; k++) tone(t + k * 0.14, 1450, 0.08, { type: 'square', vol: 0.1 * v }); },
    done(v) { const t = now(); tone(t, 1175, 0.15, { type: 'triangle', vol: 0.18 * v }); tone(t + 0.1, 1568, 0.3, { type: 'triangle', vol: 0.18 * v }); },
    shout(v) { const t = now(); noise(t, 0.35, { type: 'bandpass', freq: 650, q: 1.4, vol: 0.6 * v }); tone(t, 210, 0.3, { type: 'sawtooth', slide: 160, vol: 0.1 * v, filter: 900 }); },
    coin(v) { const t = now(); tone(t, 3100, 0.07, { type: 'sine', vol: 0.15 * v }); tone(t + 0.09, 4100, 0.12, { type: 'sine', vol: 0.12 * v }); tone(t + 0.2, 3600, 0.08, { type: 'sine', vol: 0.08 * v }); },
    throw(v) { noise(now(), 0.25, { type: 'bandpass', freq: 600, sweep: 1600, q: 1, vol: 0.25 * v }); },
    thud(v) { const t = now(); noise(t, 0.15, { freq: 300, vol: 0.45 * v }); tone(t, 70, 0.12, { vol: 0.3 * v }); },
    reload(v) { const t = now(); tone(t, 900, 0.03, { type: 'square', vol: 0.08 * v }); noise(t + 0.25, 0.06, { type: 'bandpass', freq: 2000, vol: 0.2 * v }); tone(t + 0.5, 1300, 0.04, { type: 'square', vol: 0.1 * v }); },
    empty(v) { tone(now(), 1800, 0.03, { type: 'square', vol: 0.08 * v }); },
    smoke(v) { noise(now(), 2.2, { type: 'highpass', freq: 1800, vol: 0.3 * v, att: 0.05 }); },
    thermite(v) { const t = now(); for (let k = 0; k < 8; k++) noise(t + k * 0.06, 0.1, { type: 'highpass', freq: 2500 + Math.random() * 2000, vol: 0.25 * v }); },
    mask(v) { const t = now(); noise(t, 0.3, { type: 'bandpass', freq: 900, sweep: 300, vol: 0.3 * v }); tone(t + 0.1, 110, 0.5, { type: 'sawtooth', vol: 0.12 * v, filter: 500 }); tone(t + 0.1, 165, 0.5, { type: 'sawtooth', vol: 0.08 * v, filter: 500 }); },
    alarm(v) { const t = now(); for (let k = 0; k < 4; k++) tone(t + k * 0.3, k % 2 ? 660 : 880, 0.28, { type: 'square', vol: 0.12 * v, filter: 2500 }); },
    ui(v) { tone(now(), 880, 0.05, { type: 'triangle', vol: 0.1 * v }); },
    uiok(v) { const t = now(); tone(t, 660, 0.06, { type: 'triangle', vol: 0.12 * v }); tone(t + 0.06, 990, 0.1, { type: 'triangle', vol: 0.12 * v }); },
    spotted(v) { const t = now(); tone(t, 520, 0.12, { type: 'sawtooth', vol: 0.12 * v, filter: 2000 }); tone(t + 0.1, 780, 0.2, { type: 'sawtooth', vol: 0.14 * v, filter: 2000 }); },
    susp(v) { tone(now(), 440 + Math.random() * 40, 0.06, { type: 'sine', vol: 0.06 * v }); },
    drillJam(v) { const t = now(); tone(t, 200, 0.4, { type: 'sawtooth', slide: 60, vol: 0.2 * v, filter: 900 }); noise(t, 0.3, { freq: 800, vol: 0.3 * v }); },
    lose(v) { const t = now(); [392, 330, 262, 196].forEach((f, k) => tone(t + k * 0.22, f, 0.4, { type: 'triangle', vol: 0.18 * v })); },
    win(v) { const t = now(); [523, 659, 784, 1047, 1319].forEach((f, k) => tone(t + k * 0.1, f, 0.45, { type: 'triangle', vol: 0.17 * v })); }
  };
  function play(name, vol = 1) { if (!ctx || st.muted) return; try { S[name] && S[name](vol); } catch (e) { } }
  function at(name, x, y, range = 700, vol = 1) { const d = Math.hypot(x - lx, y - ly); if (d > range) return; play(name, vol * Math.pow(1 - d / range, 1.4)); }
  function listener(x, y) { lx = x; ly = y; }
  // aturdimiento: todo se oye apagado y queda un pitido en los oídos que se desvanece
  function muffle(k, dur) {
    if (!ctx || !muffleF) return; const t = now();
    muffleF.frequency.cancelScheduledValues(t); muffleF.frequency.setValueAtTime(lerpF(22000, 380, k), t); muffleF.frequency.exponentialRampToValueAtTime(22000, t + dur);
    const os = ctx.createOscillator(), g = ctx.createGain(); os.frequency.value = 3600 + Math.random() * 300; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.06 * k * st.sfx + 0.0002, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    os.connect(g); g.connect(comp); os.start(t); os.stop(t + dur + 0.1);
  }
  const lerpF = (a, b, k) => a + (b - a) * Math.max(0, Math.min(1, k));

  // bucles continuos
  function loop(kind) {
    if (!ctx) return { set() { }, stop() { } };
    const g = ctx.createGain(); g.gain.value = 0; g.connect(sfxBus);
    const nodes = [];
    if (kind === 'drill') {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 118;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2;
      const lfo = ctx.createOscillator(); lfo.frequency.value = 13; const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg); lg.connect(o.frequency);
      o.connect(f); f.connect(g); o.start(); lfo.start(); nodes.push(o, lfo);
      const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const nf = ctx.createBiquadFilter(); nf.type = 'highpass'; nf.frequency.value = 3000; const ng = ctx.createGain(); ng.gain.value = 0.25; n.connect(nf); nf.connect(ng); ng.connect(g); n.start(); nodes.push(n);
    } else if (kind === 'alarm') {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 760;
      const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 2.2; const lg = ctx.createGain(); lg.gain.value = 140; lfo.connect(lg); lg.connect(o.frequency);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2200; o.connect(f); f.connect(g); o.start(); lfo.start(); nodes.push(o, lfo);
    } else if (kind === 'siren') {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 900;
      const lfo = ctx.createOscillator(); lfo.type = 'triangle'; lfo.frequency.value = 0.35; const lg = ctx.createGain(); lg.gain.value = 320; lfo.connect(lg); lg.connect(o.frequency);
      o.connect(g); o.start(); lfo.start(); nodes.push(o, lfo);
    } else if (kind === 'rain') {
      const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2500; f.Q.value = 0.4; n.connect(f); f.connect(g); n.start(); nodes.push(n);
    } else if (kind === 'thermite') {
      const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true; n.playbackRate.value = 0.7; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 1500; n.connect(f); f.connect(g); n.start(); nodes.push(n);
    }
    let cur = 0;
    return {
      set(v) { v = Math.max(0, v); if (Math.abs(v - cur) > 0.01) { g.gain.setTargetAtTime(v, ctx.currentTime, 0.08); cur = v; } },
      stop() { try { g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); nodes.forEach(n => n.stop(ctx.currentTime + 0.3)); } catch (e) { } }
    };
  }

  // música adaptativa: 0 calma, 1 tensión, 2 acción
  const mus = { on: false, step: 0, next: 0, intensity: 0, timer: null, target: 0 };
  const prog = [[57, 60, 64], [53, 57, 60], [50, 53, 57], [52, 56, 59]];
  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  function schedStep(t) {
    const s = mus.step % 16, bar = Math.floor(mus.step / 16), ch = prog[Math.floor(bar / 2) % 4], I = mus.intensity;
    const B = musBus;
    if (I >= 2) {
      if (s % 4 === 0) { tone(t, 120, 0.18, { slide: 42, vol: 0.55, bus: B }); }
      if (s === 4 || s === 12) noise(t, 0.16, { type: 'bandpass', freq: 1800, q: 0.7, vol: 0.32, bus: B });
      noise(t, 0.03, { type: 'highpass', freq: 7000, vol: s % 2 ? 0.05 : 0.09, bus: B });
      if (s % 2 === 0) tone(t, mtof(ch[0] - 24), 0.14, { type: 'sawtooth', vol: 0.16, filter: 700, bus: B });
      if (s === 0 || s === 6 || s === 10) tone(t, mtof(ch[(s / 2) % 3] + 12), 0.12, { type: 'square', vol: 0.05, filter: 2400, bus: B });
    } else {
      if (s === 0 || s === 3) tone(t, mtof(ch[0] - 24), 0.35, { type: 'sine', vol: 0.32, bus: B });
      if (s === 0 && bar % 2 === 0) ch.forEach(n => tone(t, mtof(n - 12), 3.2, { type: 'triangle', vol: 0.04, att: 0.6, filter: 900, bus: B }));
      if (I >= 1) { if (s % 2 === 0) noise(t, 0.03, { type: 'highpass', freq: 8000, vol: 0.05, bus: B }); if (s % 4 === 2) tone(t, mtof(ch[(s >> 2) % 3] + 12), 0.18, { type: 'triangle', vol: 0.06, bus: B }); }
      else if (s === 8 && Math.random() < 0.5) tone(t, mtof(ch[2] + 12), 0.6, { type: 'sine', vol: 0.05, bus: B });
    }
    mus.step++;
  }
  function musicTick() {
    if (!ctx || !mus.on) return;
    const spb = 60 / (mus.intensity >= 2 ? 132 : 100) / 4;
    while (mus.next < ctx.currentTime + 0.12) { if (mus.step % 16 === 0) mus.intensity = mus.target; schedStep(mus.next); mus.next += spb; }
  }
  return {
    init, play, at, listener, loop, apply, st, muffle, get ready() { return !!ctx; },
    music: {
      start() { if (!ctx) return; mus.on = true; mus.next = ctx.currentTime + 0.1; mus.step = 0; if (!mus.timer) mus.timer = setInterval(musicTick, 30); },
      stop() { mus.on = false; },
      set(i) { mus.target = i; if (i >= 2 && mus.intensity < 2) { mus.intensity = 2; } }
    }
  };
})();
