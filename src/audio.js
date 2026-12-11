// Sonido 100% sintetizado con WebAudio (sin archivos): disparos con cola de reverberación, golpes, pasos, recarga.
export class Sfx {
  constructor() { this.ctx = null; this.ok = false; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0.8;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 6;
    this.master.connect(comp); comp.connect(c.destination);
    // reverb: ruido con caída exponencial (bosque abierto)
    const len = Math.floor(c.sampleRate * 1.8), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * (i < 800 ? i / 800 : 1); }
    this.verb = c.createConvolver(); this.verb.buffer = ir;
    this.vg = c.createGain(); this.vg.gain.value = 0.45; this.verb.connect(this.vg); this.vg.connect(this.master);
    // ruido blanco reutilizable
    const nl = c.sampleRate * 2, nb = c.createBuffer(1, nl, c.sampleRate), nd = nb.getChannelData(0);
    for (let i = 0; i < nl; i++) nd[i] = Math.random() * 2 - 1;
    this.nb = nb; this.ok = true;
    this.wind();
  }
  noise(t, dur, type, f0, f1, g, q = 1, wet = 0) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const v = c.createGain(); v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g, t + 0.004); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(v); v.connect(this.master); if (wet) { const w = c.createGain(); w.gain.value = wet; v.connect(w); w.connect(this.verb); }
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(t, dur, f0, f1, g, type = 'sine', wet = 0) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const v = c.createGain(); v.gain.setValueAtTime(g, t); v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(v); v.connect(this.master); if (wet) { const w = c.createGain(); w.gain.value = wet; v.connect(w); w.connect(this.verb); }
    o.start(t); o.stop(t + dur + 0.05);
  }
  now() { return this.ctx.currentTime + 0.005; }
  shot(kind) {
    if (!this.ok) return; const t = this.now();
    if (kind === 'rifle') {
      this.noise(t, 0.09, 'lowpass', 9000, 900, 1.0, 0.7, 0.9); this.noise(t, 0.55, 'bandpass', 1400, 220, 0.55, 0.6, 1.0);
      this.tone(t, 0.28, 120, 34, 1.1, 'sine', 0.6); this.tone(t, 0.06, 2600, 500, 0.25, 'square');
    } else {
      this.noise(t, 0.06, 'highpass', 5000, 1800, 0.7, 0.8, 0.8); this.noise(t, 0.38, 'bandpass', 1800, 300, 0.45, 0.7, 0.9);
      this.tone(t, 0.18, 170, 48, 0.85, 'sine', 0.5); this.tone(t, 0.04, 3000, 700, 0.2, 'square');
    }
    this.noise(t + 0.09, 0.25, 'highpass', 3000, 800, 0.06, 0.5, 1); // eco lejano
  }
  dry() { if (!this.ok) return; const t = this.now(); this.tone(t, 0.03, 1800, 900, 0.25, 'square'); this.noise(t, 0.03, 'highpass', 4000, 3000, 0.25); }
  click(a = 1, f = 2200) { if (!this.ok) return; const t = this.now(); this.noise(t, 0.035, 'bandpass', f, f * 0.6, 0.35 * a, 4); this.tone(t, 0.05, f * 0.5, f * 0.25, 0.14 * a, 'triangle'); }
  magout() { if (!this.ok) return; const t = this.now(); this.click(1.1, 1500); this.noise(t + 0.03, 0.12, 'bandpass', 700, 300, 0.25, 2); }
  magin() { if (!this.ok) return; const t = this.now(); this.noise(t, 0.05, 'lowpass', 1800, 500, 0.6, 1); this.click(1.4, 1100); this.tone(t, 0.08, 220, 110, 0.3, 'triangle'); }
  rack() { if (!this.ok) return; const t = this.now(); this.noise(t, 0.06, 'bandpass', 2600, 1200, 0.5, 3); this.noise(t + 0.09, 0.05, 'bandpass', 3400, 1500, 0.55, 3); this.tone(t + 0.09, 0.05, 900, 400, 0.15, 'square'); }
  bolt(n) { if (!this.ok) return; const t = this.now(); this.noise(t, 0.07, 'bandpass', n === 1 ? 1800 : 1300, 600, 0.5, 3); this.tone(t, 0.06, n === 1 ? 700 : 450, 200, 0.18, 'square'); }
  swing() { if (!this.ok) return; const t = this.now(); this.noise(t, 0.28, 'bandpass', 500, 2200, 0.28, 1.2); }
  whoosh() { if (!this.ok) return; const t = this.now(); this.noise(t, 0.16, 'bandpass', 700, 1800, 0.16, 1); }
  thud(kind) {
    if (!this.ok) return; const t = this.now();
    if (kind === 'tree' || kind === 'house') { this.noise(t, 0.12, 'lowpass', 900, 200, 0.9, 1); this.tone(t, 0.15, 140, 60, 0.7, 'sine'); this.noise(t, 0.03, 'highpass', 3000, 2000, 0.3); }
    else if (kind === 'rock') { this.noise(t, 0.06, 'highpass', 2500, 1500, 0.5); this.tone(t, 0.12, 400, 160, 0.3, 'triangle'); }
    else { this.noise(t, 0.12, 'lowpass', 600, 150, 0.7); this.tone(t, 0.1, 90, 50, 0.5, 'sine'); }
  }
  ricochet() { if (!this.ok) return; const t = this.now() + 0.03; this.tone(t, 0.35, 2800, 900, 0.07, 'sine', 0.3); }
  punch() { if (!this.ok) return; const t = this.now(); this.noise(t, 0.09, 'lowpass', 1200, 200, 0.8); this.tone(t, 0.1, 110, 50, 0.7, 'sine'); }
  step(run, crouch) {
    if (!this.ok) return; const t = this.now(), g = (0.1 + run * 0.14) * (1 - crouch * 0.55);
    this.noise(t, 0.09, 'lowpass', 1100 + Math.random() * 500, 250, g, 1);
    this.noise(t, 0.05, 'highpass', 3500, 2500, g * 0.35);
    if (run > 0.5) this.tone(t, 0.05, 90, 55, g * 0.7, 'sine');
  }
  jump() { if (!this.ok) return; const t = this.now(); this.noise(t, 0.2, 'bandpass', 600, 1500, 0.18, 0.8); this.noise(t, 0.12, 'lowpass', 900, 300, 0.2, 1); this.tone(t, 0.1, 160, 90, 0.12, 'sine'); }
  land(k = 0.6) { if (!this.ok) return; const t = this.now(), g = 0.35 + 0.5 * k; this.noise(t, 0.16, 'lowpass', 1200, 200, g, 1); this.noise(t, 0.08, 'highpass', 3000, 1800, g * 0.3); this.tone(t, 0.16, 110, 45, g * 0.9, 'sine'); this.noise(t + 0.06, 0.12, 'bandpass', 500, 300, 0.12 * k, 1); }
  wind() {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.nb; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 380; f.Q.value = 0.6;
    const g = c.createGain(); g.gain.value = 0.05;
    const lfo = c.createOscillator(); lfo.frequency.value = 0.13; const lg = c.createGain(); lg.gain.value = 0.035; lfo.connect(lg); lg.connect(g.gain); lfo.start();
    s.connect(f); f.connect(g); g.connect(this.master); s.start();
  }
}
