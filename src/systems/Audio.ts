type MusicMode = 'none' | 'menu' | 'battle' | 'boss' | 'victory' | 'defeat';

const NOTE: Record<string, number> = {
  C2: 65.41, D2: 73.42, E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0, B2: 123.47,
  C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880.0,
};

export class AudioSystem {
  ctx: AudioContext | null = null;
  master!: GainNode;
  musicBus!: GainNode;
  sfxBus!: GainNode;
  private noiseBuf: AudioBuffer | null = null;
  private ambGain: GainNode | null = null;
  private ambStarted = false;
  private mode: MusicMode = 'none';
  private nextNoteTime = 0;
  private step = 0;
  private timer: number | null = null;
  private bpm = 128;
  private lastPlay: Record<string, number> = {};
  private concurrent: Record<string, number> = {};
  private volumes = { master: 0.85, music: 0.42, sfx: 0.9 };
  private muted = false;
  private started = false;

  async init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new Ctor({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    this.master.gain.value = this.muted ? 0 : this.volumes.master;
    this.master.connect(this.ctx.destination);

    this.musicBus = this.ctx.createGain();
    this.musicBus.gain.value = this.volumes.music;
    this.musicBus.connect(this.master);

    this.sfxBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.volumes.sfx;
    this.sfxBus.connect(this.master);

    // noise buffer
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;

    if (this.ctx.state === 'suspended') await this.ctx.resume();
    this.started = true;
    this.startAmbience();
  }

  setVolumes(v: { master: number; music: number; sfx: number }) {
    this.volumes = { ...v };
    if (!this.ctx) return;
    this.master.gain.setTargetAtTime(this.muted ? 0 : v.master, this.ctx.currentTime, 0.05);
    this.musicBus.gain.setTargetAtTime(v.music, this.ctx.currentTime, 0.05);
    this.sfxBus.gain.setTargetAtTime(v.sfx, this.ctx.currentTime, 0.05);
  }

  /** 供验收脚本读取运行时状态（AudioContext 是否已解锁、主增益实际值）。 */
  debugInfo(): { state: string; master: number; muted: boolean } {
    return {
      state: this.ctx ? this.ctx.state : 'none',
      master: this.ctx ? Number(this.master.gain.value.toFixed(3)) : -1,
      muted: this.muted,
    };
  }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : this.volumes.master, this.ctx.currentTime, 0.05);
  }

  suspend() {
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend();
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }

  // ------------------------------------------------------------ ambience
  private startAmbience() {
    if (!this.ctx || !this.noiseBuf || this.ambStarted) return;
    this.ambStarted = true;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    lp.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.13;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.09;
    lfo.connect(lfoGain).connect(g.gain);
    src.connect(lp).connect(g).connect(this.master);
    src.start();
    lfo.start();
    this.ambGain = g;

    // wind whistle
    const src2 = ctx.createBufferSource();
    src2.buffer = this.noiseBuf;
    src2.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1500;
    bp.Q.value = 1.4;
    const g2 = ctx.createGain();
    g2.gain.value = 0.022;
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.07;
    const lg2 = ctx.createGain();
    lg2.gain.value = 0.016;
    lfo2.connect(lg2).connect(g2.gain);
    src2.connect(bp).connect(g2).connect(this.master);
    src2.start();
    lfo2.start();
  }

  setAmbience(level: number) {
    if (this.ambGain && this.ctx) this.ambGain.gain.setTargetAtTime(0.16 * level, this.ctx.currentTime, 0.4);
  }

  // ------------------------------------------------------------ sfx core
  private now() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  private throttle(key: string, minGap: number, maxConcurrent: number): boolean {
    const t = this.now();
    const last = this.lastPlay[key] ?? -10;
    if (t - last < minGap) return false;
    if ((this.concurrent[key] ?? 0) >= maxConcurrent) return false;
    this.lastPlay[key] = t;
    return true;
  }

  private track(key: string, dur: number) {
    this.concurrent[key] = (this.concurrent[key] ?? 0) + 1;
    window.setTimeout(() => {
      this.concurrent[key] = Math.max(0, (this.concurrent[key] ?? 1) - 1);
    }, dur * 1000);
  }

  private env(g: GainNode, t0: number, attack: number, dur: number, peak: number) {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }

  private tone(
    freq: number,
    dur: number,
    type: OscillatorType,
    peak: number,
    opts: { sweepTo?: number; delay?: number; detune?: number; bus?: GainNode; filter?: number } = {}
  ) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.sweepTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.sweepTo), t0 + dur);
    if (opts.detune) osc.detune.value = opts.detune;
    const g = ctx.createGain();
    this.env(g, t0, Math.min(0.012, dur * 0.2), dur, peak);
    let node: AudioNode = osc;
    if (opts.filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.filter;
      node.connect(f);
      node = f;
    }
    node.connect(g).connect(opts.bus ?? this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  private noise(
    dur: number,
    peak: number,
    opts: {
      type?: BiquadFilterType;
      freq?: number;
      freqTo?: number;
      q?: number;
      delay?: number;
      bus?: GainNode;
    } = {}
  ) {
    if (!this.ctx || !this.noiseBuf) return;
    const ctx = this.ctx;
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    src.playbackRate.value = 1;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'bandpass';
    f.frequency.setValueAtTime(opts.freq ?? 1200, t0);
    if (opts.freqTo) f.frequency.exponentialRampToValueAtTime(Math.max(40, opts.freqTo), t0 + dur);
    f.Q.value = opts.q ?? 1.0;
    const g = ctx.createGain();
    this.env(g, t0, 0.004, dur, peak);
    src.connect(f).connect(g).connect(opts.bus ?? this.sfxBus);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  // ------------------------------------------------------------ weapons
  sfxGatling() {
    if (!this.throttle('gatling', 0.045, 5)) return;
    const p = 0.85 + Math.random() * 0.3;
    this.noise(0.055, 0.10, { type: 'bandpass', freq: 2100 * p, q: 1.1 });
    this.tone(240 * p, 0.06, 'square', 0.045, { sweepTo: 120 });
    this.track('gatling', 0.08);
  }

  sfxMortar() {
    if (!this.throttle('mortar', 0.08, 3)) return;
    this.tone(150, 0.28, 'sine', 0.16, { sweepTo: 46 });
    this.noise(0.2, 0.09, { type: 'lowpass', freq: 700, freqTo: 200 });
    this.track('mortar', 0.3);
  }

  sfxFrost() {
    if (!this.throttle('frost', 0.07, 3)) return;
    const p = 0.9 + Math.random() * 0.25;
    this.tone(1500 * p, 0.16, 'sine', 0.055, { sweepTo: 2600 * p });
    this.noise(0.12, 0.035, { type: 'highpass', freq: 3800 });
    this.track('frost', 0.18);
  }

  sfxArc() {
    if (!this.throttle('arc', 0.07, 3)) return;
    this.noise(0.13, 0.075, { type: 'highpass', freq: 2600, q: 0.7 });
    this.tone(90 + Math.random() * 60, 0.1, 'sawtooth', 0.05, { sweepTo: 40 });
    this.track('arc', 0.15);
  }

  sfxRailCharge() {
    if (!this.throttle('railcharge', 0.4, 1)) return;
    this.tone(180, 0.45, 'sawtooth', 0.05, { sweepTo: 1100, filter: 2200 });
    this.track('railcharge', 0.5);
  }

  sfxRailFire() {
    if (!this.throttle('rail', 0.1, 2)) return;
    this.noise(0.1, 0.12, { type: 'highpass', freq: 1400, freqTo: 300 });
    this.tone(1300, 0.22, 'sine', 0.10, { sweepTo: 180 });
    this.tone(70, 0.3, 'sine', 0.12, { sweepTo: 38 });
    this.track('rail', 0.32);
  }

  sfxExplosion(big = false) {
    const key = big ? 'explBig' : 'expl';
    if (!this.throttle(key, big ? 0.12 : 0.06, big ? 3 : 4)) return;
    const d = big ? 0.85 : 0.42;
    this.noise(d, big ? 0.26 : 0.16, { type: 'lowpass', freq: big ? 1500 : 1200, freqTo: 90, q: 0.8 });
    this.tone(big ? 90 : 120, d * 0.9, 'sine', big ? 0.24 : 0.15, { sweepTo: 32 });
    if (big) this.noise(0.5, 0.1, { type: 'bandpass', freq: 320, freqTo: 90, delay: 0.06 });
    this.track(key, d);
  }

  sfxHit() {
    if (!this.throttle('hit', 0.035, 4)) return;
    this.noise(0.05, 0.045, { type: 'bandpass', freq: 1500 + Math.random() * 900, q: 1.6 });
  }

  sfxShieldBreak() {
    this.noise(0.3, 0.13, { type: 'highpass', freq: 3000, freqTo: 900 });
    this.tone(880, 0.25, 'triangle', 0.07, { sweepTo: 220 });
  }

  sfxShatter() {
    this.noise(0.22, 0.12, { type: 'highpass', freq: 4200, freqTo: 1400 });
    this.tone(2400, 0.14, 'triangle', 0.05, { sweepTo: 900 });
  }

  sfxBuild() {
    [523, 659, 880].forEach((f, i) => this.tone(f, 0.13, 'triangle', 0.09, { delay: i * 0.055 }));
    this.noise(0.16, 0.05, { type: 'lowpass', freq: 900, delay: 0.02 });
  }

  sfxUpgrade() {
    [523, 698, 880, 1174].forEach((f, i) => this.tone(f, 0.2, 'triangle', 0.075, { delay: i * 0.06 }));
    this.noise(0.4, 0.04, { type: 'highpass', freq: 2400 });
  }

  sfxSell() {
    [660, 520, 400].forEach((f, i) => this.tone(f, 0.12, 'square', 0.05, { delay: i * 0.05 }));
  }

  sfxDeny() {
    this.tone(180, 0.14, 'square', 0.07, { sweepTo: 120 });
  }

  sfxClick() {
    if (!this.throttle('click', 0.02, 2)) return;
    this.tone(880, 0.045, 'triangle', 0.045, { sweepTo: 660 });
  }

  sfxWaveStart() {
    [130, 196, 261].forEach((f, i) => this.tone(f, 0.6, 'sawtooth', 0.055, { delay: i * 0.02, filter: 1400 }));
    this.noise(0.5, 0.05, { type: 'lowpass', freq: 500 });
  }

  sfxWaveClear() {
    [392, 523, 659].forEach((f, i) => this.tone(f, 0.32, 'triangle', 0.08, { delay: i * 0.07 }));
  }

  sfxBaseHit() {
    this.tone(70, 0.5, 'sine', 0.22, { sweepTo: 36 });
    this.noise(0.4, 0.12, { type: 'lowpass', freq: 420, freqTo: 120 });
    this.tone(720, 0.18, 'square', 0.05, { delay: 0.05, sweepTo: 520 });
  }

  sfxSkillAir() {
    this.noise(0.6, 0.09, { type: 'bandpass', freq: 900, freqTo: 2600 });
    this.tone(220, 0.5, 'sawtooth', 0.04, { sweepTo: 660, filter: 1600 });
  }

  sfxSkillFreeze() {
    this.tone(2200, 0.5, 'sine', 0.09, { sweepTo: 420 });
    this.noise(0.5, 0.1, { type: 'highpass', freq: 3000, freqTo: 900 });
  }

  sfxSkillRepair() {
    [392, 494, 587, 784].forEach((f, i) => this.tone(f, 0.4, 'triangle', 0.06, { delay: i * 0.05 }));
  }

  sfxBossRoar() {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(120, t0);
    osc.frequency.exponentialRampToValueAtTime(38, t0 + 1.5);
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      curve[i] = Math.tanh(x * 3.5);
    }
    shaper.curve = curve;
    const g = this.ctx.createGain();
    this.env(g, t0, 0.05, 1.6, 0.3);
    osc.connect(shaper).connect(g).connect(this.sfxBus);
    osc.start(t0);
    osc.stop(t0 + 1.7);
    this.noise(1.4, 0.12, { type: 'lowpass', freq: 380, freqTo: 120 });
  }

  sfxVictory() {
    const seq = [523, 659, 784, 1046, 1318];
    seq.forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.10, { delay: i * 0.13 }));
    [261, 329, 392].forEach((f) => this.tone(f, 1.6, 'sawtooth', 0.04, { filter: 1800 }));
  }

  sfxDefeat() {
    [392, 349, 293, 220].forEach((f, i) => this.tone(f, 0.7, 'sawtooth', 0.08, { delay: i * 0.18, filter: 900 }));
    this.tone(70, 1.8, 'sine', 0.16, { sweepTo: 30 });
  }

  // ------------------------------------------------------------ music
  setMusic(mode: MusicMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.step = 0;
    if (!this.ctx) return;
    this.nextNoteTime = this.ctx.currentTime + 0.08;
    if (mode === 'none') {
      this.stopTimer();
      return;
    }
    this.bpm = mode === 'boss' ? 148 : mode === 'battle' ? 132 : mode === 'menu' ? 78 : 96;
    if (this.timer === null) this.startTimer();
  }

  private startTimer() {
    if (this.timer !== null) return;
    this.timer = window.setInterval(() => this.schedule(), 60);
  }

  private stopTimer() {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private schedule() {
    if (!this.ctx || this.mode === 'none') return;
    const spb = 60 / this.bpm / 4; // 16th note
    while (this.nextNoteTime < this.ctx.currentTime + 0.25) {
      this.playStep(this.step, this.nextNoteTime, spb);
      this.nextNoteTime += spb;
      this.step++;
    }
  }

  private playStep(step: number, time: number, spb: number) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    const at = (fn: () => void) => {
      const delay = Math.max(0, time - ctx.currentTime);
      window.setTimeout(fn, delay * 1000);
    };

    const play = (
      freq: number,
      dur: number,
      type: OscillatorType,
      peak: number,
      opts: { filter?: number; sweepTo?: number; detune?: number } = {}
    ) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, time);
      if (opts.sweepTo) osc.frequency.exponentialRampToValueAtTime(opts.sweepTo, time + dur);
      if (opts.detune) osc.detune.value = opts.detune;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, time);
      g.gain.linearRampToValueAtTime(peak, time + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      let node: AudioNode = osc;
      if (opts.filter) {
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = opts.filter;
        node.connect(f);
        node = f;
      }
      node.connect(g).connect(this.musicBus);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    };

    const drum = (kind: 'kick' | 'snare' | 'hat', peak: number) => {
      if (!this.noiseBuf) return;
      if (kind === 'kick') {
        play(120, 0.22, 'sine', peak, { sweepTo: 42 });
      } else if (kind === 'snare') {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const f = ctx.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.value = 1800;
        f.Q.value = 0.8;
        const g = ctx.createGain();
        g.gain.setValueAtTime(peak, time);
        g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
        src.connect(f).connect(g).connect(this.musicBus);
        src.start(time);
        src.stop(time + 0.16);
      } else {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuf;
        const f = ctx.createBiquadFilter();
        f.type = 'highpass';
        f.frequency.value = 7000;
        const g = ctx.createGain();
        g.gain.setValueAtTime(peak, time);
        g.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
        src.connect(f).connect(g).connect(this.musicBus);
        src.start(time);
        src.stop(time + 0.06);
      }
    };

    if (this.mode === 'menu') {
      // slow ambient pads, one chord per 2 bars
      const chords = [
        [NOTE.C3, NOTE.E3, NOTE.G3, NOTE.B3],
        [NOTE.A2, NOTE.C3, NOTE.E3, NOTE.G3],
        [NOTE.F2, NOTE.A2, NOTE.C3, NOTE.E3],
        [NOTE.G2, NOTE.B2, NOTE.D3, NOTE.F3],
      ];
      if (s === 0 && step % 32 === 0) {
        const ch = chords[Math.floor(step / 32) % chords.length];
        ch.forEach((f, i) =>
          play(f, 3.4, 'triangle', 0.035, { filter: 1400, detune: i * 4 })
        );
      }
      if (s === 8 && Math.random() < 0.5) {
        const notes = [NOTE.C5, NOTE.E5, NOTE.G5, NOTE.A5, NOTE.D5];
        play(notes[Math.floor(Math.random() * notes.length)], 1.4, 'sine', 0.03, {});
      }
      return;
    }

    if (this.mode === 'victory' || this.mode === 'defeat') return;

    const boss = this.mode === 'boss';
    // drums
    if (s === 0 || s === 8 || (boss && s === 11)) drum('kick', boss ? 0.34 : 0.26);
    if (s === 4 || s === 12) drum('snare', boss ? 0.16 : 0.12);
    if (s % 2 === 0) drum('hat', s % 4 === 0 ? 0.05 : 0.032);

    // bass
    const bassRoot = boss ? [NOTE.D2, NOTE.D2, NOTE.F2, NOTE.E2] : [NOTE.A2, NOTE.F2, NOTE.C3, NOTE.G2];
    if (s % 4 === 0) {
      play(bassRoot[bar], 0.24, 'sawtooth', boss ? 0.10 : 0.075, { filter: 420, sweepTo: 180 });
    }
    if (boss && (s === 6 || s === 14)) play(bassRoot[bar] * 2, 0.12, 'square', 0.05, { filter: 700 });

    // arpeggio
    const arpScale = boss
      ? [NOTE.D4, NOTE.F4, NOTE.A4, NOTE.C5]
      : [NOTE.A3, NOTE.C4, NOTE.E4, NOTE.A4];
    if (s % 2 === 1 || (boss && s % 2 === 0)) {
      const idx = (step * 3 + bar) % arpScale.length;
      play(arpScale[idx] * (s % 8 === 7 ? 2 : 1), 0.13, 'triangle', 0.035, { filter: 3200 });
    }

    // lead stabs
    if (s === 0 && bar === 3) {
      play(boss ? NOTE.D3 : NOTE.A3, 0.6, 'sawtooth', 0.05, { filter: 1800 });
      play(boss ? NOTE.A3 : NOTE.E4, 0.6, 'sawtooth', 0.04, { filter: 2000 });
    }
    if (boss && s === 0 && bar === 0) {
      play(NOTE.D3 * 1.5, 0.9, 'sawtooth', 0.035, { filter: 1200, sweepTo: 900 });
    }
    void at;
  }
}

export const audio = new AudioSystem();
