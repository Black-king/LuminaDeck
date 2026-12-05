/**
 * Minimal, realistic tactile cardstock foley synthesizer via Web Audio API.
 * Uses peak-normalized warm pink noise and micro-impulses (zero cheesy synth glides).
 */

const SOUND_STORAGE_KEY = 'lumina-deck:sound-enabled:v1';

class LuminaSoundEngine {
  private ctx: AudioContext | null = null;
  private masterOut: AudioNode | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private unlockBound = false;

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        const stored = window.localStorage.getItem(SOUND_STORAGE_KEY);
        if (stored !== null) {
          this.enabled = stored === 'true';
        }
      } catch {
        this.enabled = true;
      }
      this.bindGlobalUnlock();
    }
  }

  /** Unlock browser AudioContext automatically on the user's first trusted gesture */
  private bindGlobalUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;

    const unlock = () => {
      if (!this.enabled) return;
      const audio = this.ensureAudioNodes();
      if (!audio) return;
      if (audio.ctx.state === 'suspended') {
        void audio.ctx
          .resume()
          .then(() => {
            if (audio.ctx.state === 'running') {
              cleanup();
            }
          })
          .catch(() => {});
      } else if (audio.ctx.state === 'running') {
        cleanup();
      }
    };

    const cleanup = () => {
      window.removeEventListener('click', unlock, true);
      window.removeEventListener('pointerdown', unlock, true);
      window.removeEventListener('keydown', unlock, true);
      window.removeEventListener('touchstart', unlock, true);
    };

    window.addEventListener('click', unlock, { capture: true, passive: true });
    window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
    window.addEventListener('keydown', unlock, { capture: true, passive: true });
    window.addEventListener('touchstart', unlock, { capture: true, passive: true });
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    try {
      window.localStorage.setItem(SOUND_STORAGE_KEY, String(next));
    } catch {
      // Ignore storage errors
    }
    if (next) {
      this.playTick();
    }
  }

  private ensureAudioNodes(): { ctx: AudioContext; out: AudioNode } | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      const compressor = this.ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-10, this.ctx.currentTime);
      compressor.knee.setValueAtTime(14, this.ctx.currentTime);
      compressor.ratio.setValueAtTime(4, this.ctx.currentTime);
      compressor.attack.setValueAtTime(0.002, this.ctx.currentTime);
      compressor.release.setValueAtTime(0.1, this.ctx.currentTime);

      const masterGain = this.ctx.createGain();
      masterGain.gain.setValueAtTime(1.0, this.ctx.currentTime);

      compressor.connect(masterGain).connect(this.ctx.destination);
      this.masterOut = compressor;
    }

    return { ctx: this.ctx, out: this.masterOut! };
  }

  /** Run synthesis once AudioContext is running (prevents dropped first clicks) */
  private withReadyAudio(play: (ctx: AudioContext, out: AudioNode) => void): void {
    const audio = this.ensureAudioNodes();
    if (!audio) return;
    if (audio.ctx.state === 'running') {
      play(audio.ctx, audio.out);
      return;
    }
    void audio.ctx
      .resume()
      .then(() => {
        if (this.enabled && audio.ctx.state === 'running') {
          play(audio.ctx, audio.out);
        }
      })
      .catch(() => {});
  }

  /**
   * Peak-normalized warm pink noise buffer — sounds clearly audible and organic
   * like heavy matte cardstock instead of whisper-quiet or harsh static.
   */
  private getPinkNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.pinkNoiseBuffer && this.pinkNoiseBuffer.sampleRate === ctx.sampleRate) {
      return this.pinkNoiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 0.5);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const output = buffer.getChannelData(0);

    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    let peak = 0;

    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      output[i] = sample;
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
    }

    // Normalize peak to 0.92 so matte cardstock foley is crisp and clearly audible
    const scale = peak > 0 ? 0.92 / peak : 1;
    for (let i = 0; i < length; i += 1) {
      output[i] *= scale;
    }

    this.pinkNoiseBuffer = buffer;
    return buffer;
  }

  /** Internal helper: a single crisp physical cardstock flick */
  private triggerCardFlick(
    ctx: AudioContext,
    out: AudioNode,
    startTime: number,
    pan: number,
    volume: number,
    brightness = 1
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = this.getPinkNoiseBuffer(ctx);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(2800 * brightness, startTime);
    lp.frequency.exponentialRampToValueAtTime(720, startTime + 0.105);

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(200, startTime);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, startTime);
    env.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.115);

    const panner =
      typeof ctx.createStereoPanner === 'function' ? ctx.createStereoPanner() : null;
    if (panner) {
      panner.pan.setValueAtTime(pan, startTime);
      src.connect(hp).connect(lp).connect(env).connect(panner).connect(out);
    } else {
      src.connect(hp).connect(lp).connect(env).connect(out);
    }

    const offset = Math.random() * 0.28;
    src.start(startTime, offset, 0.13);

    // Crisp 18ms card-edge snap
    const snap = ctx.createBufferSource();
    snap.buffer = this.getPinkNoiseBuffer(ctx);

    const snapBp = ctx.createBiquadFilter();
    snapBp.type = 'bandpass';
    snapBp.frequency.setValueAtTime(1750 * brightness, startTime);
    snapBp.Q.setValueAtTime(1.3, startTime);

    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(0.0001, startTime);
    snapGain.gain.linearRampToValueAtTime(volume * 0.72, startTime + 0.002);
    snapGain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.02);

    snap.connect(snapBp).connect(snapGain).connect(out);
    snap.start(startTime, Math.random() * 0.25, 0.026);
  }

  /** Clean matte cardstock flick + soft felt-table settle */
  public playCardFling(direction: -1 | 1 = 1): void {
    this.withReadyAudio((ctx, out) => {
      const now = ctx.currentTime;

      // 1. Matte card release flick panned slightly toward fling direction
      this.triggerCardFlick(ctx, out, now, direction * 0.34, 0.78, 1.08);

      // 2. Muted felt-table settle 95ms later
      const settleSrc = ctx.createBufferSource();
      settleSrc.buffer = this.getPinkNoiseBuffer(ctx);

      const feltLp = ctx.createBiquadFilter();
      feltLp.type = 'lowpass';
      feltLp.frequency.setValueAtTime(460, now + 0.095);

      const feltGain = ctx.createGain();
      feltGain.gain.setValueAtTime(0.0001, now + 0.095);
      feltGain.gain.linearRampToValueAtTime(0.48, now + 0.105);
      feltGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

      settleSrc.connect(feltLp).connect(feltGain).connect(out);
      settleSrc.start(now + 0.095, Math.random() * 0.2, 0.1);
    });
  }

  /** Realistic rapid 7-card deck riffle shuffle across stereo field */
  public playShuffleBurst(): void {
    this.withReadyAudio((ctx, out) => {
      const now = ctx.currentTime;

      const offsets = [0, 0.036, 0.068, 0.096, 0.122, 0.146, 0.17];
      offsets.forEach((delay, idx) => {
        const progress = idx / (offsets.length - 1);
        const pan = -0.45 + progress * 0.9;
        const brightness = 0.9 + progress * 0.32;
        this.triggerCardFlick(ctx, out, now + delay, pan, 0.62, brightness);
      });

      const tapTime = now + 0.23;
      const tap = ctx.createBufferSource();
      tap.buffer = this.getPinkNoiseBuffer(ctx);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(580, tapTime);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, tapTime);
      g.gain.linearRampToValueAtTime(0.62, tapTime + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, tapTime + 0.085);

      tap.connect(lp).connect(g).connect(out);
      tap.start(tapTime, Math.random() * 0.2, 0.1);
    });
  }

  /** Minimal single soft glass tap for favorites */
  public playFavorite(added: boolean): void {
    this.withReadyAudio((ctx, out) => {
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(added ? 987.77 : 523.25, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(added ? 0.18 : 0.12, now + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

      osc.connect(g).connect(out);
      osc.start(now);
      osc.stop(now + 0.18);
    });
  }

  /** Subtle matte shutter breath on lightbox open */
  public playLightboxOpen(): void {
    this.withReadyAudio((ctx, out) => {
      this.triggerCardFlick(ctx, out, ctx.currentTime, 0, 0.42, 0.8);
    });
  }

  private playTick(): void {
    this.withReadyAudio((ctx, out) => {
      this.triggerCardFlick(ctx, out, ctx.currentTime, 0, 0.52, 1.15);
    });
  }
}

export const soundEngine = new LuminaSoundEngine();
