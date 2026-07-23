import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_TUNING, AXIS_KEYS } from './tuning';

describe('DEFAULT_PROFILE_TUNING', () => {
  it('les poids de chaque axe somment à 1', () => {
    for (const axis of AXIS_KEYS) {
      const sum = DEFAULT_PROFILE_TUNING.axes[axis].reduce((s, m) => s + m.weight, 0);
      expect(sum, `axe ${axis}`).toBeCloseTo(1);
    }
  });
  it('chaque métrique référencée a une ancre', () => {
    for (const axis of AXIS_KEYS) {
      for (const m of DEFAULT_PROFILE_TUNING.axes[axis]) {
        expect(DEFAULT_PROFILE_TUNING.anchors[m.metric], m.metric).toBeDefined();
      }
    }
  });
  it('les seuils duo sont ordonnés (jumeaux < opposés)', () => {
    expect(DEFAULT_PROFILE_TUNING.duo.twinMax).toBeLessThan(DEFAULT_PROFILE_TUNING.duo.oppositeMin);
  });
});
