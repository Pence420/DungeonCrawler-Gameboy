import { BiomeId, MusicTrackId } from './types';

// Authentic Game Boy APU-inspired Web Audio Synthesizer
class ChiptuneAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicTimer: number | null = null;
  private ambienceTimer: number | null = null;
  private step = 0;
  private muted = false;
  private ambienceEnabled = true;
  private volume = 0.65;
  private trackOverride: MusicTrackId = 'auto';
  private isPlayingMusic = false;
  private bossMode = false;
  private bossPhase = 1;
  private floorLevel = 1;
  private biome: BiomeId = 'moss';

  private mtof(midi: number): number {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      const target = this.muted ? 0 : this.volume * 0.34;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setAmbienceEnabled(enabled: boolean): void {
    this.ambienceEnabled = enabled;
  }

  public setTrackOverride(track: MusicTrackId): void {
    this.trackOverride = track;
    if (track === 'silent') {
      // stays silent during music step
    } else if (this.ctx && !this.isPlayingMusic) {
      this.startMusic();
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.volume * 0.34, this.ctx.currentTime, 0.02);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume * 0.34;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  public setMusicMood(floor: number, boss: boolean, biome: BiomeId = 'moss', bossPhase = 1): void {
    this.floorLevel = floor;
    this.bossMode = boss;
    this.biome = biome;
    this.bossPhase = bossPhase >= 2 ? 2 : 1;
  }

  public startMusic(): void {
    if (this.isPlayingMusic) return;
    this.isPlayingMusic = true;
    this.step = 0;
    const tick = () => {
      if (!this.isPlayingMusic) return;
      const effectiveBoss =
        this.trackOverride === 'boss' || (this.trackOverride === 'auto' && this.bossMode);
      const effectiveBiome: BiomeId =
        this.trackOverride === 'crypt'
          ? 'moss'
          : this.trackOverride === 'cistern'
            ? 'cistern'
            : this.trackOverride === 'ash'
              ? 'ash'
              : this.biome;
      const tempoMs = effectiveBoss
        ? this.bossPhase === 2 ? 106 : 126
        : effectiveBiome === 'cistern' || effectiveBiome === 'frost'
          ? 182
          : effectiveBiome === 'ash' || effectiveBiome === 'storm'
            ? 142
            : effectiveBiome === 'clock'
              ? 150
              : effectiveBiome === 'void'
                ? 136
                : 164;
      this.playMusicStep();
      this.step = (this.step + 1) % 32;
      this.musicTimer = window.setTimeout(tick, tempoMs);
    };
    tick();
    this.startAmbienceLoop();
  }

  private startAmbienceLoop(): void {
    if (this.ambienceTimer !== null) return;
    const pulse = () => {
      if (!this.isPlayingMusic) {
        this.ambienceTimer = null;
        return;
      }
      if (this.ambienceEnabled && this.ctx && this.ctx.state === 'running' && !this.muted) {
        this.playBiomeAmbience();
      }
      const nextMs =
        this.biome === 'clock'
          ? 740
          : this.biome === 'storm'
            ? 1400 + Math.random() * 1400
            : this.biome === 'cistern'
              ? 1250 + Math.random() * 1100
              : 1700 + Math.random() * 1500;
      this.ambienceTimer = window.setTimeout(pulse, nextMs);
    };
    this.ambienceTimer = window.setTimeout(pulse, 900);
  }

  private playBiomeAmbience(): void {
    const b = this.biome;
    if (b === 'cistern') {
      // Soft cave water drop
      this.tone('sine', 1320 + Math.random() * 260, 560, 0.08, 0.045);
    } else if (b === 'frost') {
      // Shimmering crystal whisper
      this.tone('triangle', 1560 + Math.random() * 320, 1420, 0.24, 0.025);
      this.noise(0.18, 0.018, 3200);
    } else if (b === 'ash') {
      // Distant ember crackle & low rumble
      this.noise(0.11, 0.03, 1800);
      if (Math.random() < 0.45) this.tone('triangle', 68, 52, 0.35, 0.04);
    } else if (b === 'storm') {
      // Wind gust & occasional distant thunder
      this.noise(0.45, 0.028, 700);
      if (Math.random() < 0.35) this.tone('sawtooth', 58, 36, 0.42, 0.045);
    } else if (b === 'clock') {
      // Faint escapement tick
      this.noise(0.025, 0.035, 2400);
      this.tone('square', 1120, 740, 0.02, 0.02);
    } else if (b === 'fungal') {
      // Soft hollow spore pop
      this.tone('sine', 240 + Math.random() * 90, 420, 0.14, 0.035);
    } else if (b === 'void' || b === 'ossuary') {
      // Deep eerie sub-drone breath
      this.tone('triangle', b === 'void' ? 55 : 62, b === 'void' ? 48 : 58, 0.55, 0.048);
    } else {
      // Moss & bone cavern breath + occasional drip
      this.noise(0.28, 0.016, 950);
      if (Math.random() < 0.35) this.tone('sine', 1180, 620, 0.06, 0.025, 0.15);
    }
  }

  public stopMusic(): void {
    this.isPlayingMusic = false;
    if (this.musicTimer !== null) {
      window.clearTimeout(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ambienceTimer !== null) {
      window.clearTimeout(this.ambienceTimer);
      this.ambienceTimer = null;
    }
  }

  private tone(
    type: OscillatorType,
    freqStart: number,
    freqEnd: number | null,
    dur: number,
    vol = 0.25,
    delay = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freqStart), now);
    if (freqEnd !== null && freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
    }
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  private noise(dur: number, vol = 0.2, highpass = 600, delay = 0): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime + delay;
    const length = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    let hold = 0;
    for (let i = 0; i < length; i++) {
      if (i % 3 === 0) hold = Math.random() * 2 - 1;
      data[i] = hold;
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.setValueAtTime(highpass, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
  }

  private playMusicStep(): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.muted) return;
    if (this.trackOverride === 'silent') return;

    const effectiveBoss =
      this.trackOverride === 'boss' || (this.trackOverride === 'auto' && this.bossMode);
    const effectiveBiome: BiomeId =
      this.trackOverride === 'crypt'
        ? 'moss'
        : this.trackOverride === 'cistern'
          ? 'cistern'
          : this.trackOverride === 'ash'
            ? 'ash'
            : this.biome;

    const s = this.step;
    const shiftMap: Record<BiomeId, number> = {
      moss: 0,
      bone: -1,
      cistern: 2,
      ash: -3,
      ossuary: -2,
      frost: 4,
      fungal: 1,
      clock: 3,
      storm: -4,
      void: -5,
    };
    const rootShift = shiftMap[effectiveBiome] ?? (this.floorLevel >= 4 ? -2 : 0);

    if (effectiveBoss) {
      const p2 = this.bossPhase === 2;
      const bass = p2
        ? [
            45, 45, 52, 45, 48, 45, 51, 45, 41, 41, 48, 41, 43, 43, 47, 44,
            45, 45, 52, 55, 48, 52, 51, 48, 44, 44, 52, 44, 47, 50, 52, 44,
          ]
        : [
            45, 0, 45, 52, 45, 0, 48, 0, 41, 0, 41, 48, 43, 0, 43, 47,
            45, 0, 45, 52, 45, 55, 52, 48, 44, 0, 44, 52, 47, 50, 47, 44,
          ];
      const lead = [
        69, 0, 72, 71, 69, 0, 64, 67, 65, 0, 69, 67, 64, 0, 62, 60,
        69, 72, 76, 72, 74, 72, 71, 69, 68, 0, 71, 74, 76, 0, 71, 68,
      ];
      const harmony = [
        64, 0, 69, 0, 64, 0, 60, 0, 60, 0, 65, 0, 59, 0, 56, 0,
        64, 0, 72, 0, 68, 0, 64, 0, 62, 0, 68, 0, 71, 0, 68, 0,
      ];
      if (bass[s] > 0) this.tone(p2 ? 'sawtooth' : 'triangle', this.mtof(bass[s]), null, p2 ? 0.08 : 0.11, p2 ? 0.13 : 0.22);
      if (lead[s] > 0) this.tone('square', this.mtof(lead[s] + (p2 ? 12 : 0)), null, p2 ? 0.085 : 0.1, p2 ? 0.065 : 0.085);
      if (p2 && harmony[s] > 0) this.tone('triangle', this.mtof(harmony[s]), null, 0.09, 0.1);
      if (s % 4 === 0) {
        this.tone('triangle', 120, 44, 0.07, p2 ? 0.2 : 0.13);
        this.noise(0.06, p2 ? 0.1 : 0.08, 1200);
      } else if (p2 && s % 4 === 2) {
        this.noise(0.055, 0.07, 1900);
      } else if (s % 2 === 1) {
        this.noise(0.025, p2 ? 0.048 : 0.035, 3200);
      }
      return;
    }

    const bass = [
      38, 0, 0, 0, 45, 0, 0, 0, 41, 0, 0, 0, 43, 0, 45, 0,
      38, 0, 0, 0, 43, 0, 0, 0, 40, 0, 0, 0, 37, 0, 38, 0,
    ];
    const airyArp = effectiveBiome === 'cistern' || effectiveBiome === 'frost' || effectiveBiome === 'fungal';
    const arp = airyArp
      ? [62, 0, 69, 0, 67, 0, 74, 0, 60, 0, 67, 0, 64, 0, 71, 0, 58, 0, 65, 0, 62, 0, 69, 0, 57, 0, 64, 0, 69, 0, 0, 0]
      : [62, 65, 69, 0, 65, 69, 72, 0, 60, 64, 67, 0, 62, 65, 69, 0, 58, 62, 65, 0, 60, 64, 67, 0, 57, 61, 64, 0, 61, 0, 64, 0];
    const lead = [
      0, 0, 0, 0, 74, 0, 72, 69, 0, 0, 67, 69, 70, 0, 69, 0,
      0, 0, 0, 0, 76, 0, 74, 72, 0, 0, 69, 67, 65, 0, 64, 0,
    ];
    const counter = [
      57, 0, 0, 62, 0, 0, 60, 0, 55, 0, 0, 60, 0, 0, 57, 0,
      53, 0, 0, 58, 0, 0, 55, 0, 52, 0, 0, 57, 0, 0, 55, 0,
    ];

    if (bass[s] > 0) this.tone('triangle', this.mtof(bass[s] + rootShift), null, 0.24, 0.16);
    else if (s % 4 === 2 && bass[s - 2] > 0) this.tone('triangle', this.mtof(bass[s - 2] + rootShift + 12), null, 0.09, 0.075);
    if (arp[s] > 0) this.tone(airyArp ? 'triangle' : 'square', this.mtof(arp[s] + rootShift), null, 0.09, 0.045);
    if (lead[s] > 0) this.tone('square', this.mtof(lead[s] + rootShift), null, 0.22, 0.055);
    if (s >= 16 && counter[s] > 0) this.tone('triangle', this.mtof(counter[s] + rootShift), null, 0.18, 0.07);
    if (s % 8 === 0) this.noise(0.05, 0.03, 1800);
    if (s % 8 === 4) this.noise(0.03, 0.02, 3500);
  }

  public sfxBell(): void {
    this.tone('sine', 185, 181, 1.3, 0.13);
    this.tone('sine', 451, 448, 0.85, 0.08);
    this.tone('triangle', 1131, 1112, 0.27, 0.035);
  }

  public sfxStep(): void {
    const b = this.biome;
    if (b === 'cistern') {
      this.noise(0.055, 0.12, 950);
      this.tone('sine', 340 + Math.random() * 80, 140, 0.05, 0.09);
    } else if (b === 'frost') {
      this.noise(0.04, 0.12, 2200);
      this.tone('triangle', 760, 420, 0.035, 0.06);
    } else if (b === 'clock') {
      this.noise(0.03, 0.1, 1500);
      this.tone('square', 190, 95, 0.035, 0.07);
    } else {
      this.noise(0.045, 0.11, b === 'ash' ? 520 : 350);
      this.tone('triangle', 92 + Math.random() * 14, 56, 0.045, 0.11);
    }
  }

  public sfxTurn(): void {
    this.noise(0.028, 0.04, 1800);
  }

  public sfxBump(): void {
    this.tone('square', 92, 46, 0.08, 0.14);
    this.noise(0.05, 0.08, 250);
  }

  public sfxSlash(combo = 0): void {
    const pitch = 680 + combo * 110;
    this.noise(0.09, 0.16, 1200);
    this.tone('sawtooth', pitch, 180, 0.09, 0.14);
  }

  public sfxChargeReady(): void {
    this.tone('triangle', 660, 1320, 0.09, 0.16);
    this.tone('square', 1320, 1760, 0.11, 0.12, 0.05);
  }

  public sfxHeavySlash(): void {
    this.noise(0.18, 0.24, 650);
    this.tone('sawtooth', 920, 95, 0.18, 0.22);
    this.tone('square', 480, 72, 0.2, 0.18, 0.02);
  }

  public sfxWallCrack(): void {
    this.noise(0.14, 0.2, 480);
    this.tone('triangle', 150, 62, 0.12, 0.22);
  }

  public sfxWallBreak(): void {
    this.noise(0.28, 0.28, 320);
    this.tone('sawtooth', 140, 46, 0.24, 0.24);
    this.tone('square', 520, 780, 0.09, 0.12, 0.08);
  }

  public sfxHit(crit = false): void {
    if (crit) {
      this.tone('square', 520, 120, 0.12, 0.28);
      this.tone('square', 1040, 260, 0.14, 0.22, 0.02);
      this.noise(0.13, 0.24, 900);
    } else {
      this.tone('square', 280, 88, 0.09, 0.22);
      this.noise(0.07, 0.16, 600);
    }
  }

  public sfxParry(): void {
    this.tone('square', 1180, 1560, 0.08, 0.24);
    this.tone('square', 1760, 1320, 0.18, 0.18, 0.02);
    this.tone('triangle', 880, 880, 0.22, 0.18, 0.02);
  }

  public sfxBlock(): void {
    this.tone('triangle', 260, 120, 0.09, 0.2);
    this.noise(0.05, 0.12, 1000);
  }

  public sfxPlayerHurt(): void {
    this.tone('sawtooth', 190, 55, 0.16, 0.26);
    this.noise(0.12, 0.2, 400);
  }

  public sfxEnemyDie(): void {
    this.tone('square', 320, 65, 0.18, 0.2);
    this.noise(0.16, 0.18, 700, 0.03);
  }

  public sfxSecret(): void {
    [67, 71, 74, 79, 83].forEach((n, i) => {
      this.tone('square', this.mtof(n), null, 0.11, 0.17, i * 0.065);
    });
    this.noise(0.2, 0.18, 300);
  }

  public sfxPickup(): void {
    this.tone('square', 784, null, 0.06, 0.16);
    this.tone('square', 1046, null, 0.12, 0.18, 0.055);
  }

  public sfxBuy(): void {
    this.tone('square', 988, null, 0.05, 0.16);
    this.tone('square', 1318, null, 0.14, 0.18, 0.05);
  }

  public sfxMerchant(): void {
    this.tone('triangle', 440, 520, 0.08, 0.18);
    this.tone('triangle', 554, 659, 0.12, 0.16, 0.07);
  }

  public sfxKey(): void {
    this.tone('square', 880, null, 0.07, 0.18);
    this.tone('square', 1175, null, 0.07, 0.18, 0.06);
    this.tone('square', 1568, null, 0.16, 0.2, 0.12);
  }

  public sfxDoor(): void {
    this.tone('sawtooth', 140, 75, 0.14, 0.16);
    this.noise(0.16, 0.14, 420);
  }

  public sfxChest(): void {
    [60, 64, 67, 72, 76].forEach((n, i) => {
      this.tone('square', this.mtof(n), null, 0.12, 0.17, i * 0.055);
    });
  }

  public sfxMimic(): void {
    this.tone('sawtooth', 220, 70, 0.14, 0.26);
    this.tone('square', 440, 110, 0.18, 0.24, 0.03);
    this.noise(0.18, 0.22, 500);
  }

  public sfxHeal(): void {
    [65, 69, 72, 77].forEach((n, i) => {
      this.tone('triangle', this.mtof(n), null, 0.14, 0.22, i * 0.06);
    });
  }

  public sfxFireball(): void {
    this.tone('sawtooth', 520, 160, 0.16, 0.2);
    this.noise(0.15, 0.16, 1100);
  }

  public sfxSpellFrost(): void {
    this.tone('triangle', 1200, 420, 0.22, 0.22);
    this.tone('square', 1650, 880, 0.16, 0.14, 0.04);
    this.noise(0.2, 0.12, 2600);
  }

  public sfxSpellThunder(): void {
    this.noise(0.22, 0.26, 900);
    this.tone('sawtooth', 880, 95, 0.24, 0.24);
    this.tone('square', 1320, 140, 0.18, 0.16, 0.03);
  }

  public sfxAchievement(): void {
    [72, 76, 79, 84].forEach((n, i) => {
      this.tone('square', this.mtof(n), null, 0.1, 0.15, i * 0.055);
    });
  }

  public sfxStairs(): void {
    [62, 59, 55, 50].forEach((n, i) => {
      this.tone('square', this.mtof(n), null, 0.11, 0.18, i * 0.075);
    });
  }

  public sfxClick(): void {
    this.tone('square', 920, 600, 0.03, 0.09);
  }

  public sfxUrn(): void {
    this.noise(0.11, 0.22, 950);
    this.tone('triangle', 420, 120, 0.09, 0.16);
  }

  public sfxTick(): void {
    this.tone('sawtooth', 160, 90, 0.06, 0.11);
  }

  public sfxLever(): void {
    this.tone('square', 220, 140, 0.06, 0.2);
    this.tone('square', 440, 620, 0.09, 0.16, 0.055);
  }

  public sfxPlate(): void {
    this.tone('triangle', 320, 180, 0.05, 0.18);
    this.tone('square', 660, 880, 0.08, 0.12, 0.04);
  }

  public sfxGate(): void {
    this.noise(0.28, 0.18, 280);
    this.tone('sawtooth', 110, 68, 0.28, 0.18);
  }

  public sfxQuest(): void {
    [65, 69, 72, 77, 81].forEach((n, i) => {
      this.tone('square', this.mtof(n), null, 0.11, 0.16, i * 0.06);
    });
  }

  public sfxCombo(kind: 'steam' | 'shatter' | 'overload' | 'conduct'): void {
    if (kind === 'shatter') {
      this.noise(0.22, 0.28, 2200);
      this.tone('square', 1560, 620, 0.12, 0.22);
      this.tone('triangle', 2080, 320, 0.22, 0.2, 0.03);
    } else if (kind === 'steam') {
      this.noise(0.32, 0.24, 1400);
      this.tone('sawtooth', 420, 120, 0.26, 0.14);
    } else if (kind === 'overload') {
      this.noise(0.28, 0.3, 600);
      this.tone('sawtooth', 620, 65, 0.28, 0.26);
      this.tone('square', 980, 110, 0.2, 0.2, 0.04);
    } else {
      this.tone('square', 1320, 1760, 0.08, 0.18);
      this.tone('triangle', 980, 1520, 0.16, 0.16, 0.05);
      this.noise(0.14, 0.14, 2400);
    }
  }

  public sfxHeartbeat(): void {
    if (!this.ambienceEnabled) return;
    this.tone('sine', 97, 36, 0.18, 0.17);
    this.tone('sine', 80, 32, 0.14, 0.11, 0.19);
  }

  public sfxStalk(): void {
    if (!this.ambienceEnabled) return;
    this.noise(0.27, 0.09, 620);
    this.tone('sine', 115, 38, 0.24, 0.15);
  }

  public sfxTelegraph(): void {
    this.tone('sawtooth', 260, 390, 0.12, 0.16);
    this.tone('square', 520, 480, 0.08, 0.1, 0.09);
  }

  public sfxAltar(): void {
    [52, 55, 58, 63].forEach((n, i) => {
      this.tone('sawtooth', this.mtof(n), this.mtof(n - 1), 0.22, 0.14, i * 0.07);
    });
  }

  public sfxLore(): void {
    [60, 67, 72, 74].forEach((n, i) => {
      this.tone('triangle', this.mtof(n), null, 0.18, 0.15, i * 0.07);
    });
  }

  public sfxCoin(win: boolean): void {
    if (win) {
      this.tone('square', 988, null, 0.06, 0.18);
      this.tone('square', 1318, null, 0.12, 0.2, 0.055);
      this.tone('square', 1760, null, 0.16, 0.18, 0.11);
    } else {
      this.tone('sawtooth', 240, 110, 0.2, 0.2);
    }
  }

  public sfxVictory(): void {
    [60, 64, 67, 72, 67, 72, 76, 79].forEach((n, i) => {
      this.tone('square', this.mtof(n), null, 0.16, 0.2, i * 0.095);
    });
  }

  public sfxGameOver(): void {
    [62, 60, 58, 57, 55, 50].forEach((n, i) => {
      this.tone('square', this.mtof(n), null, 0.22, 0.2, i * 0.14);
    });
  }
}

export const audio = new ChiptuneAudio();
