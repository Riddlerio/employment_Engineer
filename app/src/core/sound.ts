// Web Audio API synthesizer with lazy-init inside try/catch (safe on iOS/Android/Web)

const MUTE_KEY = 'hotfix_tycoon_muted_v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = false;

  constructor() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        this.muted = window.localStorage.getItem(MUTE_KEY) === '1';
      }
    } catch {
      this.muted = false;
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'sine',
    gainPeak = 0.08,
    delaySec = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delaySec;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec + 0.02);
    } catch {
      // Never crash gameplay on audio error
    }
  }

  isMuted(): boolean {
    return this.muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(MUTE_KEY, this.muted ? '1' : '0');
      }
    } catch {
      // ignore
    }
    return this.muted;
  }

  tap() {
    this.playTone(620, 0.045, 'triangle', 0.05);
  }

  success() {
    this.playTone(523.25, 0.09, 'triangle', 0.08, 0);
    this.playTone(659.25, 0.09, 'triangle', 0.08, 0.07);
    this.playTone(783.99, 0.16, 'triangle', 0.09, 0.14);
  }

  clutch() {
    this.playTone(587.33, 0.08, 'sawtooth', 0.07, 0);
    this.playTone(880, 0.18, 'triangle', 0.1, 0.07);
  }

  error() {
    this.playTone(190, 0.12, 'sawtooth', 0.09, 0);
    this.playTone(140, 0.18, 'sawtooth', 0.09, 0.09);
  }

  tick(critical = false) {
    this.playTone(critical ? 980 : 740, 0.04, 'square', critical ? 0.06 : 0.035);
  }
}

export const sound = new SoundEngine();
