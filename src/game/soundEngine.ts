export class RaceSoundEngine {
  private ctx: AudioContext | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
  private boostGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  public init() {
    if (this.initialized) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      // Engine harmonic synth
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.value = 65;
      osc2.frequency.value = 130;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 320;
      filter.Q.value = 3.2;

      const gain = ctx.createGain();
      gain.gain.value = 0;

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);

      osc1.start();
      osc2.start();

      this.engineOsc1 = osc1;
      this.engineOsc2 = osc2;
      this.engineFilter = filter;
      this.engineGain = gain;

      // Noise buffer for tire drift screech & nitro air rush
      const bufferSize = ctx.sampleRate * 2;
      const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }

      const driftSource = ctx.createBufferSource();
      driftSource.buffer = noiseBuffer;
      driftSource.loop = true;

      const driftFilter = ctx.createBiquadFilter();
      driftFilter.type = 'bandpass';
      driftFilter.frequency.value = 1350;
      driftFilter.Q.value = 4.5;

      const driftGain = ctx.createGain();
      driftGain.gain.value = 0;

      driftSource.connect(driftFilter);
      driftFilter.connect(driftGain);
      driftGain.connect(ctx.destination);
      driftSource.start();
      this.driftGain = driftGain;

      const boostSource = ctx.createBufferSource();
      boostSource.buffer = noiseBuffer;
      boostSource.loop = true;

      const boostFilter = ctx.createBiquadFilter();
      boostFilter.type = 'bandpass';
      boostFilter.frequency.value = 650;
      boostFilter.Q.value = 1.4;

      const boostGain = ctx.createGain();
      boostGain.gain.value = 0;

      boostSource.connect(boostFilter);
      boostFilter.connect(boostGain);
      boostGain.connect(ctx.destination);
      boostSource.start();
      this.boostGain = boostGain;

      this.initialized = true;
    } catch {
      // Ignore audio initialization errors if blocked
    }
  }

  public resume() {
    if (!this.initialized) this.init();
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMuted(muted: boolean) {
    this.muted = muted;
    if (muted) {
      this.silenceContinuous();
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public silenceContinuous() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
    this.driftGain?.gain.setTargetAtTime(0, now, 0.05);
    this.boostGain?.gain.setTargetAtTime(0, now, 0.05);
  }

  public updateDrivingAudio(params: {
    speedRatio: number; // 0..1.2
    throttle: boolean;
    drifting: boolean;
    boosting: boolean;
    active: boolean;
  }) {
    if (!this.ctx || !this.initialized) return;
    const now = this.ctx.currentTime;
    if (this.muted || !params.active) {
      this.silenceContinuous();
      return;
    }

    const r = Math.max(0, Math.min(1.25, params.speedRatio));
    // Simulate gear sawtooth pitch steps across 6 gears
    const gearFloat = r * 5.2;
    const gearFrac = gearFloat - Math.floor(gearFloat);
    const baseFreq = 52 + r * 68 + gearFrac * 62 + (params.boosting ? 22 : 0);

    this.engineOsc1?.frequency.setTargetAtTime(baseFreq, now, 0.04);
    this.engineOsc2?.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.04);
    this.engineFilter?.frequency.setTargetAtTime(
      260 + r * 900 + (params.throttle ? 240 : 0),
      now,
      0.05
    );
    const targetVol = 0.032 + (params.throttle ? 0.025 : 0) + r * 0.015;
    this.engineGain?.gain.setTargetAtTime(targetVol, now, 0.05);

    this.driftGain?.gain.setTargetAtTime(
      params.drifting && r > 0.18 ? 0.04 : 0,
      now,
      0.04
    );
    this.boostGain?.gain.setTargetAtTime(
      params.boosting ? 0.055 : 0,
      now,
      0.04
    );
  }

  public playTone(freq: number, duration = 0.14, type: OscillatorType = 'triangle', volume = 0.09) {
    if (this.muted) return;
    this.resume();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playCountdownBeep(isGo: boolean) {
    if (isGo) {
      this.playTone(880, 0.35, 'sawtooth', 0.11);
    } else {
      this.playTone(440, 0.18, 'triangle', 0.09);
    }
  }

  public playLapChime(isFinish: boolean) {
    if (isFinish) {
      this.playTone(523.25, 0.15, 'triangle', 0.1);
      setTimeout(() => this.playTone(659.25, 0.15, 'triangle', 0.1), 110);
      setTimeout(() => this.playTone(783.99, 0.35, 'triangle', 0.11), 220);
    } else {
      this.playTone(659.25, 0.12, 'triangle', 0.08);
      setTimeout(() => this.playTone(880, 0.2, 'triangle', 0.09), 90);
    }
  }

  public playUpgradeClick() {
    this.playTone(587.33, 0.08, 'sine', 0.07);
    setTimeout(() => this.playTone(880, 0.12, 'triangle', 0.08), 55);
  }

  public playPickup(kind: 'coin' | 'diamond') {
    if (kind === 'coin') {
      this.playTone(987.77, 0.08, 'sine', 0.08);
      setTimeout(() => this.playTone(1318.51, 0.14, 'triangle', 0.08), 45);
    } else {
      this.playTone(880, 0.1, 'sine', 0.09);
      setTimeout(() => this.playTone(1174.66, 0.12, 'triangle', 0.09), 50);
      setTimeout(() => this.playTone(1760, 0.22, 'sine', 0.1), 105);
    }
  }

  public dispose() {
    try {
      this.silenceContinuous();
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
