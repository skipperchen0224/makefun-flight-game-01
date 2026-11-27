// All sound is synthesised with Web Audio: engine drone, wind, stall horn,
// ring chime, touchdown thud, crash. No audio files, no network.

export class SoundBank {
  constructor() {
    this.ctx = null; this.master = null; this.muted = false;
    this.engineOsc = null; this.engineOsc2 = null; this.engineGain = null;
    this.windSrc = null; this.windGain = null; this.windFilter = null;
    this.stallTimer = 0;
  }

  // Must be called from a user gesture at least once; safe to call repeatedly.
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      // Engine: two detuned saws through a lowpass.
      this.engineGain = this.ctx.createGain(); this.engineGain.gain.value = 0;
      const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
      this.engineOsc = this.ctx.createOscillator(); this.engineOsc.type = 'sawtooth'; this.engineOsc.frequency.value = 70;
      this.engineOsc2 = this.ctx.createOscillator(); this.engineOsc2.type = 'sawtooth'; this.engineOsc2.frequency.value = 71.5;
      this.engineOsc.connect(lp); this.engineOsc2.connect(lp);
      lp.connect(this.engineGain); this.engineGain.connect(this.master);
      this.engineOsc.start(); this.engineOsc2.start();
      // Wind: looped noise buffer through a bandpass.
      const len = this.ctx.sampleRate * 2;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      this.windSrc = this.ctx.createBufferSource(); this.windSrc.buffer = buf; this.windSrc.loop = true;
      this.windFilter = this.ctx.createBiquadFilter(); this.windFilter.type = 'bandpass';
      this.windFilter.frequency.value = 500; this.windFilter.Q.value = 0.6;
      this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0;
      this.windSrc.connect(this.windFilter); this.windFilter.connect(this.windGain);
      this.windGain.connect(this.master); this.windSrc.start();
    } catch { this.ctx = null; }
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  // Called every frame while flying: throttle 0..1, speed m/s, stalled bool.
  update(throttle, speed, stalled, dt) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 55 + throttle * 75 + speed * 0.25;
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(rpm * 1.015 + 1.5, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.05 + throttle * 0.11, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.22, speed * 0.0016), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(320 + speed * 9, t, 0.2);
    if (stalled) {
      this.stallTimer -= dt;
      if (this.stallTimer <= 0) { this.stallTimer = 0.45; this.horn(); }
    }
  }

  engineOff() {
    if (!this.ctx) return;
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
  }

  blip(freq, dur, type, vol, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  horn() { this.blip(620, 0.32, 'square', 0.16); this.blip(466, 0.32, 'square', 0.12, 0.02); }
  chime() { this.blip(880, 0.25, 'sine', 0.22); this.blip(1318, 0.4, 'sine', 0.18, 0.07); }
  bullseye() { this.blip(1046, 0.2, 'sine', 0.22); this.blip(1568, 0.35, 'sine', 0.2, 0.06); this.blip(2093, 0.4, 'sine', 0.14, 0.12); }
  thud() { this.blip(90, 0.25, 'sine', 0.4); this.blip(55, 0.3, 'triangle', 0.3, 0.02); }
  click() { this.blip(700, 0.06, 'sine', 0.12); }
  crash() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const len = this.ctx.sampleRate * 0.7;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const lp = this.ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const g = this.ctx.createGain(); g.gain.value = 0.5;
    src.connect(lp); lp.connect(g); g.connect(this.master); src.start(t);
    this.blip(70, 0.6, 'sawtooth', 0.3);
  }
}
