import {CustomEqSettings, SoundEffectId} from '../types/music';

export interface SoundEffectPreset {
  id: SoundEffectId;
  name: string;
  shortName: string;
  description: string;
  /** 6-band EQ gains in dB: [60Hz, 170Hz, 500Hz, 1.5kHz, 4.5kHz, 10kHz] */
  gains: [number, number, number, number, number, number];
  /** Spatial reverb wet ratio (0 = completely dry, 0..0.55) */
  reverbWet: number;
  /** Impulse response decay duration in seconds */
  reverbDecay: number;
  /** Gentle output makeup gain to keep perceived loudness balanced */
  outputGain: number;
}

export const EQ_BAND_FREQUENCIES = [60, 170, 500, 1500, 4500, 10000] as const;
export const EQ_BAND_LABELS = ['60Hz', '170Hz', '500Hz', '1.5k', '4.5k', '10k'] as const;

export const DEFAULT_CUSTOM_EQ: CustomEqSettings = {
  gains: [0, 0, 0, 0, 0, 0],
  reverbWet: 0,
};

export const SOUND_EFFECT_PRESETS: SoundEffectPreset[] = [
  {
    id: 'flat',
    name: '原声直出',
    shortName: '音效',
    description: '关闭染色，忠实还原原始母带频响',
    gains: [0, 0, 0, 0, 0, 0],
    reverbWet: 0,
    reverbDecay: 1.0,
    outputGain: 1.0,
  },
  {
    id: 'heavy-metal',
    name: '重金属',
    shortName: '重金属',
    description: '低音强劲轰击，强化失真吉他 Riff 颗粒感',
    gains: [7.0, 4.5, -2.0, 2.0, 5.0, 4.5],
    reverbWet: 0.06,
    reverbDecay: 0.8,
    outputGain: 0.9,
  },
  {
    id: 'industrial-metal',
    name: '工业金属',
    shortName: '工业金属',
    description: '紧致机械低频脉冲，冷峻金属高频切割感',
    gains: [6.5, 2.0, -3.0, 3.5, 5.5, 5.0],
    reverbWet: 0.14,
    reverbDecay: 0.9,
    outputGain: 0.9,
  },
  {
    id: 'pop',
    name: '流行音乐',
    shortName: '流行',
    description: '饱满低音与清晰通透人声，耐听均衡',
    gains: [3.0, 1.5, 0.5, 3.0, 2.5, 2.0],
    reverbWet: 0.05,
    reverbDecay: 1.0,
    outputGain: 0.95,
  },
  {
    id: 'classical',
    name: '古典音乐',
    shortName: '古典',
    description: '细腻弦乐泛音与宽广厅堂自然空气感',
    gains: [1.5, 0.5, 1.0, 1.5, 2.5, 4.0],
    reverbWet: 0.18,
    reverbDecay: 1.8,
    outputGain: 0.96,
  },
  {
    id: 'concert',
    name: '音乐会现场',
    shortName: '音乐会',
    description: '模拟 Live 演出现场声场与充沛现场氛围',
    gains: [4.5, 2.0, -1.0, 2.5, 3.5, 3.0],
    reverbWet: 0.34,
    reverbDecay: 2.2,
    outputGain: 0.9,
  },
  {
    id: 'reverb-space',
    name: '混响空间',
    shortName: '空间混响',
    description: '沉浸式立体声大空间回响，营造环绕感',
    gains: [1.5, 0.0, -1.5, 1.0, 2.0, 3.5],
    reverbWet: 0.48,
    reverbDecay: 3.0,
    outputGain: 0.88,
  },
  {
    id: 'bass-boost',
    name: '超重低音',
    shortName: '重低音',
    description: '深度强化 60Hz–170Hz 下潜与鼓点冲击力',
    gains: [8.5, 5.5, -1.0, 0.0, 1.0, 1.0],
    reverbWet: 0,
    reverbDecay: 1.0,
    outputGain: 0.86,
  },
  {
    id: 'vocal',
    name: '人声清透',
    shortName: '人声',
    description: '收紧低频浑浊，聚焦突出中高频人声细节',
    gains: [-2.5, -1.5, 2.0, 4.5, 3.5, 1.5],
    reverbWet: 0.06,
    reverbDecay: 1.0,
    outputGain: 0.96,
  },
  {
    id: 'electronic',
    name: '电子舞曲',
    shortName: '电子',
    description: '深沉 Sub-Bass 节奏与明亮合成器高频延展',
    gains: [6.5, 3.0, -2.0, 1.5, 4.5, 5.0],
    reverbWet: 0.15,
    reverbDecay: 1.4,
    outputGain: 0.88,
  },
  {
    id: 'custom',
    name: '自定义 EQ',
    shortName: '自定义',
    description: '手动微调 6 段均衡与空间混响，适配个人耳机',
    gains: [0, 0, 0, 0, 0, 0],
    reverbWet: 0,
    reverbDecay: 1.8,
    outputGain: 0.92,
  },
];

export function getSoundEffectPreset(
  id: SoundEffectId,
  customEq?: CustomEqSettings
): SoundEffectPreset {
  if (id === 'custom') {
    const base = SOUND_EFFECT_PRESETS[SOUND_EFFECT_PRESETS.length - 1];
    if (!customEq) return base;
    const maxBoost = Math.max(0, ...customEq.gains);
    const outputGain = maxBoost > 5 ? Math.max(0.82, 1 - maxBoost * 0.015) : 0.96;
    return {
      ...base,
      gains: [...customEq.gains] as [number, number, number, number, number, number],
      reverbWet: Math.max(0, Math.min(0.55, customEq.reverbWet)),
      outputGain,
    };
  }
  return SOUND_EFFECT_PRESETS.find((p) => p.id === id) ?? SOUND_EFFECT_PRESETS[0];
}

function createImpulseResponse(
  ctx: AudioContext,
  durationSec: number,
  decayPower = 2.6
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const impulse = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    const damping = ch === 0 ? 0.55 : 0.48;
    for (let i = 0; i < length; i++) {
      const t = i / length;
      const env = Math.pow(1 - t, decayPower);
      const white = Math.random() * 2 - 1;
      lp = lp + damping * (white - lp);
      const fadeIn = Math.min(1, i / (sampleRate * 0.014));
      data[i] = lp * env * fadeIn * 0.65;
    }
  }
  return impulse;
}

/**
 * Real-time Web Audio API 6-band EQ + Stereo Convolver Reverb + Limiter + FFT Analyser engine.
 */
export class AudioEffectsEngine {
  private ctx: AudioContext | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private reverbHighpass: BiquadFilterNode | null = null;
  private convolver: ConvolverNode | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private userVolumeGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private irCache = new Map<string, AudioBuffer>();
  private currentPresetId: SoundEffectId = 'flat';
  private customEq: CustomEqSettings = {...DEFAULT_CUSTOM_EQ, gains: [...DEFAULT_CUSTOM_EQ.gains]};
  private userVolume = 0.85;
  private userMuted = false;
  private boundAudioEl: HTMLAudioElement | null = null;

  public isConnected(): boolean {
    return Boolean(this.ctx && this.userVolumeGain);
  }

  public ensureConnected(audioEl: HTMLAudioElement): boolean {
    if (this.ctx && this.boundAudioEl === audioEl) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return true;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(audioEl);

      const filters = EQ_BAND_FREQUENCIES.map((freq, idx) => {
        const filter = ctx.createBiquadFilter();
        if (idx === 0) {
          filter.type = 'lowshelf';
        } else if (idx === EQ_BAND_FREQUENCIES.length - 1) {
          filter.type = 'highshelf';
        } else {
          filter.type = 'peaking';
          filter.Q.value = 1.15;
        }
        filter.frequency.value = freq;
        filter.gain.value = 0;
        return filter;
      });

      const dryGain = ctx.createGain();
      dryGain.gain.value = 1;

      const reverbHighpass = ctx.createBiquadFilter();
      reverbHighpass.type = 'highpass';
      reverbHighpass.frequency.value = 180;

      const convolver = ctx.createConvolver();
      convolver.normalize = true;

      const wetGain = ctx.createGain();
      wetGain.gain.value = 0;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 1;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -6;
      compressor.knee.value = 14;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.005;
      compressor.release.value = 0.14;

      const userVolumeGain = ctx.createGain();
      userVolumeGain.gain.value = this.userMuted ? 0 : this.userVolume;

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;

      let tail: AudioNode = source;
      for (const f of filters) {
        tail.connect(f);
        tail = f;
      }

      tail.connect(dryGain);
      dryGain.connect(masterGain);

      tail.connect(reverbHighpass);
      reverbHighpass.connect(convolver);
      convolver.connect(wetGain);
      wetGain.connect(masterGain);

      masterGain.connect(compressor);
      compressor.connect(userVolumeGain);
      userVolumeGain.connect(analyser);
      analyser.connect(ctx.destination);

      // Hand over volume & mute control solely to userVolumeGain so WebKit/WKWebView works
      // reliably and Chromium does not double-attenuate (volume * volume).
      audioEl.volume = 1;
      audioEl.muted = false;

      this.ctx = ctx;
      this.source = source;
      this.filters = filters;
      this.dryGain = dryGain;
      this.reverbHighpass = reverbHighpass;
      this.convolver = convolver;
      this.wetGain = wetGain;
      this.masterGain = masterGain;
      this.compressor = compressor;
      this.userVolumeGain = userVolumeGain;
      this.analyser = analyser;
      this.boundAudioEl = audioEl;

      this.applyPresetNodes(this.currentPresetId);
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      return true;
    } catch {
      return false;
    }
  }

  public setVolume(volume: number, muted: boolean): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(volume) ? volume : 0.85));
    this.userVolume = clamped;
    this.userMuted = muted;

    if (this.ctx && this.userVolumeGain) {
      const target = muted ? 0 : clamped;
      const now = this.ctx.currentTime;
      this.userVolumeGain.gain.cancelScheduledValues(now);
      this.userVolumeGain.gain.setTargetAtTime(target, now, 0.015);
      if (this.boundAudioEl) {
        this.boundAudioEl.volume = 1;
        this.boundAudioEl.muted = false;
      }
    }
  }

  public resumeIfNeeded(): void {
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setCustomEq(customEq: CustomEqSettings, audioEl?: HTMLAudioElement | null): void {
    this.customEq = {
      gains: [...customEq.gains] as [number, number, number, number, number, number],
      reverbWet: Math.max(0, Math.min(0.55, customEq.reverbWet)),
    };
    if (this.currentPresetId === 'custom') {
      if (audioEl) this.ensureConnected(audioEl);
      if (this.ctx) {
        this.applyPresetNodes('custom');
        this.resumeIfNeeded();
      }
    }
  }

  public setPreset(presetId: SoundEffectId, audioEl?: HTMLAudioElement | null): void {
    this.currentPresetId = presetId;
    if (presetId !== 'flat' && audioEl) {
      this.ensureConnected(audioEl);
    }
    if (this.ctx) {
      this.applyPresetNodes(presetId);
      this.resumeIfNeeded();
    }
  }

  public getFrequencyData(target: Uint8Array<ArrayBuffer>): boolean {
    if (!this.analyser || !this.ctx || this.ctx.state !== 'running') return false;
    this.analyser.getByteFrequencyData(target);
    return true;
  }

  public getFrequencyBinCount(): number {
    return this.analyser ? this.analyser.frequencyBinCount : 64;
  }

  private applyPresetNodes(presetId: SoundEffectId): void {
    if (!this.ctx || !this.dryGain || !this.wetGain || !this.masterGain || !this.convolver) return;

    const preset = getSoundEffectPreset(presetId, this.customEq);
    const now = this.ctx.currentTime;
    const ramp = 0.05;

    this.filters.forEach((filter, idx) => {
      const targetGain = preset.gains[idx] ?? 0;
      filter.gain.cancelScheduledValues(now);
      filter.gain.setTargetAtTime(targetGain, now, ramp);
    });

    if (preset.reverbWet > 0) {
      const irKey = `${preset.reverbDecay.toFixed(1)}`;
      let ir = this.irCache.get(irKey);
      if (!ir) {
        ir = createImpulseResponse(this.ctx, preset.reverbDecay);
        this.irCache.set(irKey, ir);
      }
      if (this.convolver.buffer !== ir) {
        this.convolver.buffer = ir;
      }
    }

    const dryLevel = Math.max(0.55, 1 - preset.reverbWet * 0.45);
    this.dryGain.gain.cancelScheduledValues(now);
    this.dryGain.gain.setTargetAtTime(dryLevel, now, ramp);

    this.wetGain.gain.cancelScheduledValues(now);
    this.wetGain.gain.setTargetAtTime(preset.reverbWet, now, ramp);

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(preset.outputGain, now, ramp);
  }

  public dispose(): void {
    try {
      this.source?.disconnect();
      this.filters.forEach((f) => f.disconnect());
      this.dryGain?.disconnect();
      this.reverbHighpass?.disconnect();
      this.convolver?.disconnect();
      this.wetGain?.disconnect();
      this.masterGain?.disconnect();
      this.compressor?.disconnect();
      this.userVolumeGain?.disconnect();
      this.analyser?.disconnect();
      if (this.ctx && this.ctx.state !== 'closed') {
        void this.ctx.close();
      }
    } catch {
      // ignore teardown errors
    }
    this.ctx = null;
    this.source = null;
    this.filters = [];
    this.dryGain = null;
    this.wetGain = null;
    this.reverbHighpass = null;
    this.convolver = null;
    this.masterGain = null;
    this.compressor = null;
    this.userVolumeGain = null;
    this.analyser = null;
    this.irCache.clear();
    this.boundAudioEl = null;
  }
}
