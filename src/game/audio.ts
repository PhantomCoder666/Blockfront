import type { WeaponCategory } from '../shared/types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public volume = 0.7;

  private ensureContext(): AudioContext | null {
    if (this.volume <= 0.01) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const len = this.ctx.sampleRate * 0.6;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  private playNoise(duration: number, filterFreq: number, q: number, gainLevel: number, type: BiquadFilterType = 'bandpass') {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(filterFreq, now);
    filter.Q.setValueAtTime(q, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainLevel * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    gainLevel: number,
    type: OscillatorType = 'triangle',
    delay = 0
  ) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(gainLevel * this.volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playShot(category: WeaponCategory, distant = false, suppressed = false) {
    const distScale = distant ? 0.32 : 1;
    if (suppressed && !distant) {
      this.playNoise(0.065, 2200, 1.4, 0.18, 'bandpass');
      this.playTone(320, 110, 0.055, 0.12, 'sine');
      return;
    }
    switch (category) {
      case 'sniper':
        this.playNoise(0.28, 1200, 0.7, 0.52 * distScale, 'lowpass');
        this.playTone(150, 38, 0.24, 0.45 * distScale, 'sawtooth');
        this.playTone(420, 90, 0.09, 0.16 * distScale, 'square', 0.01);
        break;
      case 'shotgun':
      case 'shorty':
        this.playNoise(0.22, 950, 0.6, 0.55 * distScale, 'lowpass');
        this.playTone(120, 32, 0.18, 0.42 * distScale, 'sawtooth');
        break;
      case 'rpg':
      case 'grenade-launcher':
      case 'flare':
        this.playNoise(0.28, 700, 0.55, 0.52 * distScale, 'lowpass');
        this.playTone(170, 42, 0.24, 0.42 * distScale, 'triangle');
        break;
      case 'bow':
      case 'crossbow':
      case 'slingshot':
        this.playNoise(0.08, 2600, 2.0, 0.18 * distScale, 'bandpass');
        this.playTone(420, 140, 0.1, 0.22 * distScale, 'triangle');
        break;
      case 'flamethrower':
        this.playNoise(0.14, 620, 0.7, 0.24 * distScale, 'lowpass');
        break;
      case 'energy-rifle':
      case 'energy-pistol':
      case 'exogun':
        this.playTone(920, 240, 0.11, 0.22 * distScale, 'sine');
        this.playTone(640, 180, 0.08, 0.14 * distScale, 'triangle');
        break;
      case 'minigun':
        this.playNoise(0.055, 1950, 0.9, 0.28 * distScale, 'bandpass');
        this.playTone(190, 72, 0.045, 0.18 * distScale, 'sawtooth');
        break;
      case 'revolver':
      case 'gunblade':
        this.playNoise(0.18, 1500, 0.8, 0.46 * distScale, 'bandpass');
        this.playTone(230, 52, 0.14, 0.34 * distScale, 'triangle');
        break;
      case 'smg':
      case 'machine-pistol':
        this.playNoise(0.07, 2300, 1.1, 0.28 * distScale, 'bandpass');
        this.playTone(280, 90, 0.06, 0.16 * distScale, 'square');
        break;
      case 'pistol':
      case 'paintball':
        this.playNoise(0.1, 1900, 1.0, 0.3 * distScale, 'bandpass');
        this.playTone(260, 75, 0.08, 0.2 * distScale, 'triangle');
        break;
      case 'blade':
      case 'baton':
      case 'axe':
      case 'fists':
      case 'katana':
      case 'scythe':
      case 'chainsaw':
      case 'maul':
      case 'spear':
      case 'trowel':
      case 'daggers':
        this.playNoise(0.12, 1100, 2.2, 0.22 * distScale, 'bandpass');
        this.playTone(280, 110, 0.09, 0.14 * distScale, 'sine');
        break;
      case 'medkit':
        this.playTone(523, 659, 0.14, 0.2, 'sine');
        this.playTone(659, 880, 0.2, 0.22, 'triangle', 0.12);
        break;
      case 'war-horn':
        this.playTone(196, 220, 0.38, 0.3, 'sawtooth');
        this.playTone(294, 330, 0.38, 0.2, 'triangle', 0.04);
        break;
      default:
        // Assault & burst rifle
        this.playNoise(0.11, 1650, 0.9, 0.36 * distScale, 'bandpass');
        this.playTone(210, 58, 0.09, 0.24 * distScale, 'sawtooth');
        break;
    }
  }

  public playHitmarker(headshot: boolean) {
    if (headshot) {
      this.playTone(1580, 2100, 0.06, 0.28, 'sine');
      this.playTone(2240, 2600, 0.09, 0.24, 'triangle', 0.035);
    } else {
      this.playTone(980, 620, 0.045, 0.2, 'square');
    }
  }

  public playElimination() {
    this.playTone(523, 659, 0.12, 0.2, 'triangle');
    this.playTone(784, 1046, 0.2, 0.24, 'sine', 0.07);
  }

  public playHurt() {
    this.playTone(140, 60, 0.12, 0.26, 'sawtooth');
  }

  public playReload() {
    this.playTone(420, 320, 0.05, 0.14, 'square');
    this.playTone(620, 880, 0.07, 0.14, 'triangle', 0.18);
  }

  public playEmpty() {
    this.playTone(860, 680, 0.03, 0.1, 'square');
  }

  public playSlide() {
    this.playNoise(0.26, 700, 0.9, 0.16, 'bandpass');
  }

  public playFootstep() {
    this.playNoise(0.045, 420, 1.2, 0.07, 'lowpass');
  }

  public playJump() {
    this.playTone(140, 240, 0.08, 0.08, 'sine');
  }

  public playThrow() {
    this.playNoise(0.11, 900, 1.8, 0.14, 'bandpass');
    this.playTone(300, 520, 0.07, 0.1, 'sine');
  }

  public playExplosion(isFlash = false) {
    if (isFlash) {
      this.playNoise(0.2, 3400, 1.4, 0.28, 'highpass');
      this.playTone(2600, 1800, 0.45, 0.14, 'sine');
    } else {
      this.playNoise(0.48, 420, 0.5, 0.58, 'lowpass');
      this.playTone(110, 24, 0.42, 0.48, 'sawtooth');
    }
  }

  public playCountdownTick(final = false) {
    this.playTone(final ? 880 : 440, final ? 980 : 440, final ? 0.22 : 0.09, 0.2, 'triangle');
  }

  public playRoundEnd(won: boolean) {
    if (won) {
      this.playTone(440, 440, 0.14, 0.2, 'triangle');
      this.playTone(554, 554, 0.14, 0.2, 'triangle', 0.12);
      this.playTone(659, 659, 0.34, 0.24, 'sine', 0.24);
    } else {
      this.playTone(330, 311, 0.16, 0.2, 'sawtooth');
      this.playTone(261, 220, 0.36, 0.22, 'sawtooth', 0.14);
    }
  }

  public playUiClick() {
    this.playTone(720, 920, 0.035, 0.09, 'sine');
  }

  public playInspect() {
    this.playTone(340, 520, 0.07, 0.1, 'triangle');
    this.playTone(620, 480, 0.09, 0.08, 'sine', 0.08);
  }

  public playJumpPad() {
    this.playNoise(0.22, 1100, 0.7, 0.22, 'bandpass');
    this.playTone(220, 680, 0.2, 0.24, 'triangle');
    this.playTone(440, 980, 0.16, 0.12, 'sine', 0.06);
  }

  public playKillStreak(streak: number) {
    const base = 520 + Math.min(streak, 6) * 85;
    this.playTone(base, base * 1.25, 0.1, 0.18, 'triangle');
    this.playTone(base * 1.25, base * 1.5, 0.16, 0.22, 'sine', 0.08);
  }

  public playFinisher(style: string) {
    if (style === 'lightning') {
      this.playNoise(0.2, 2600, 1.4, 0.24, 'highpass');
      this.playTone(1200, 180, 0.22, 0.18, 'sawtooth');
    } else if (style === 'implode') {
      this.playTone(420, 65, 0.28, 0.28, 'sine');
      this.playTone(90, 680, 0.14, 0.18, 'triangle', 0.14);
    } else if (style === 'fireworks') {
      this.playNoise(0.32, 1600, 0.8, 0.26, 'bandpass');
      this.playTone(760, 1480, 0.14, 0.18, 'sine', 0.04);
      this.playTone(980, 1780, 0.18, 0.14, 'triangle', 0.12);
    } else {
      this.playTone(680, 1120, 0.12, 0.18, 'triangle');
      this.playNoise(0.14, 2100, 1.0, 0.15, 'highpass');
    }
  }

  public playGrapple() {
    this.playNoise(0.14, 2400, 1.6, 0.2, 'bandpass');
    this.playTone(420, 980, 0.16, 0.16, 'triangle');
  }

  public playWallRunStep() {
    this.playNoise(0.04, 580, 1.4, 0.085, 'bandpass');
    this.playTone(120, 85, 0.04, 0.05, 'sine');
  }

  public playCrateDamage(destroyed: boolean) {
    if (destroyed) {
      this.playNoise(0.24, 520, 0.8, 0.32, 'lowpass');
      this.playTone(140, 48, 0.2, 0.24, 'triangle');
    } else {
      this.playNoise(0.06, 860, 1.3, 0.14, 'bandpass');
    }
  }

  public playUavPing() {
    this.playTone(980, 1320, 0.14, 0.16, 'sine');
    this.playTone(1320, 1680, 0.18, 0.14, 'triangle', 0.12);
  }

  public playTurretShot() {
    this.playNoise(0.05, 1900, 1.1, 0.14, 'bandpass');
    this.playTone(320, 120, 0.05, 0.1, 'square');
  }

  public playOrbitalStrike() {
    this.playTone(880, 160, 0.5, 0.28, 'sawtooth');
    this.playNoise(0.6, 480, 0.6, 0.52, 'lowpass');
  }
}

export const soundEngine = new SoundEngine();
