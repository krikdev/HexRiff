import {describe, expect, it} from 'vitest';
import {
  DEFAULT_CUSTOM_EQ,
  EQ_BAND_FREQUENCIES,
  getSoundEffectPreset,
  SOUND_EFFECT_PRESETS,
} from '../audioEffects';

describe('audioEffects presets', () => {
  it('defines 6-band EQ gains and valid wet/outputGain bounds for every preset', () => {
    expect(EQ_BAND_FREQUENCIES).toHaveLength(6);
    expect(SOUND_EFFECT_PRESETS.length).toBeGreaterThanOrEqual(11);
    const ids = new Set<string>();
    for (const preset of SOUND_EFFECT_PRESETS) {
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      expect(preset.gains).toHaveLength(6);
      expect(preset.reverbWet).toBeGreaterThanOrEqual(0);
      expect(preset.reverbWet).toBeLessThanOrEqual(0.55);
      expect(preset.outputGain).toBeGreaterThan(0);
      expect(preset.outputGain).toBeLessThanOrEqual(1);
    }
  });

  it('applies custom EQ gains, clamps reverbWet, and scales outputGain headroom when boosted', () => {
    const gentle = getSoundEffectPreset('custom', {
      gains: [2, 1, 0, 1, 2, 1],
      reverbWet: 0.25,
    });
    expect(gentle.gains).toEqual([2, 1, 0, 1, 2, 1]);
    expect(gentle.reverbWet).toBe(0.25);
    expect(gentle.outputGain).toBe(0.96);

    const heavyBoost = getSoundEffectPreset('custom', {
      gains: [12, 8, 0, 0, 6, 4],
      reverbWet: 0.99, // exceeds 0.55 cap
    });
    expect(heavyBoost.reverbWet).toBe(0.55);
    expect(heavyBoost.outputGain).toBeCloseTo(0.82, 4);

    const negativeReverb = getSoundEffectPreset('custom', {
      ...DEFAULT_CUSTOM_EQ,
      reverbWet: -0.5,
    });
    expect(negativeReverb.reverbWet).toBe(0);
  });

  it('falls back to flat preset for unknown ids', () => {
    const fallback = getSoundEffectPreset('unknown' as never);
    expect(fallback.id).toBe('flat');
    expect(fallback.gains).toEqual([0, 0, 0, 0, 0, 0]);
  });
});
