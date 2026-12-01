// Procedural sound: every effect and the music loop are synthesised with
// WebAudio, so the game ships no audio files and plays offline.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.musicTimer = null;
    this.musicStep = 0;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      this.ctx = new AC();
      return true;
    } catch {
      return false;
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  tone(freq, dur, type, vol, slideTo) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur);
  }

  noise(dur, vol, filterFreq) {
    if (this.muted || !this.ensure()) return;
    const t0 = this.ctx.currentTime;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t0);
  }

  shoot() { this.tone(880, 0.07, 'square', 0.05, 440); }
  enemyShoot() { this.tone(220, 0.12, 'sawtooth', 0.04, 110); }
  explosion(big) {
    this.noise(big ? 0.5 : 0.25, big ? 0.3 : 0.16, big ? 900 : 1400);
    this.tone(big ? 120 : 180, big ? 0.4 : 0.2, 'sine', 0.2, 40);
  }
  pickup() { this.tone(660, 0.08, 'sine', 0.1, 990); this.tone(990, 0.1, 'sine', 0.08, 1320); }
  powerup() {
    this.tone(523, 0.1, 'triangle', 0.12, 523);
    this.tone(659, 0.1, 'triangle', 0.12, 659);
    this.tone(784, 0.16, 'triangle', 0.12, 784);
  }
  dash() { this.noise(0.14, 0.12, 2600); }
  bomb() {
    this.noise(0.7, 0.3, 700);
    this.tone(90, 0.6, 'sine', 0.25, 30);
  }
  hit() { this.tone(160, 0.25, 'sawtooth', 0.2, 60); this.noise(0.2, 0.2, 800); }
  nearMiss() { this.tone(1400, 0.05, 'sine', 0.05, 1800); }
  waveClear() {
    [523, 659, 784, 1046].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.14, 'triangle', 0.1, f), i * 90);
    });
  }
  bossAlarm() {
    this.tone(110, 0.3, 'sawtooth', 0.16, 110);
    setTimeout(() => this.tone(110, 0.3, 'sawtooth', 0.16, 110), 320);
  }
  gameOver() {
    [392, 311, 233, 175].forEach((f, i) => {
      setTimeout(() => this.tone(f, 0.3, 'triangle', 0.12, f), i * 180);
    });
  }

  // A quiet 8-step bassline + hat tick, scheduled on an interval. Music is
  // flavour, never required: it starts on the first user gesture.
  startMusic() {
    if (this.musicTimer || !this.ensure()) return;
    const bass = [55, 0, 65.41, 0, 49, 0, 58.27, 73.42];
    this.musicTimer = setInterval(() => {
      if (this.muted) return;
      const note = bass[this.musicStep % bass.length];
      if (note) this.tone(note, 0.22, 'triangle', 0.05, note);
      if (this.musicStep % 2 === 0) this.tone(6000, 0.02, 'square', 0.012, 6000);
      this.musicStep += 1;
    }, 210);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}
