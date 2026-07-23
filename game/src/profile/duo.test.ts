import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_TUNING, type MetricKey } from './tuning';
import type { OceanScores } from './ocean';
import { duoVerdict } from './duo';

const T = DEFAULT_PROFILE_TUNING;

function scores(vals: [number, number, number, number, number]): OceanScores {
  const [O, C, E, A, N] = vals;
  const mk = (score: number) => ({ score, present: 3, lowConfidence: false });
  return { O: mk(O), C: mk(C), E: mk(E), A: mk(A), N: mk(N) };
}
function norm(o: Partial<Record<MetricKey, number>> = {}): Record<MetricKey, number | null> {
  const keys: MetricKey[] = [
    'noveltyRatio', 'bankRatio', 'latencyMedian', 'betConsistency', 'shopSafety',
    'assertiveness', 'riskPush', 'coopInitiative', 'giveRatio', 'shopMirror',
    'lossReaction', 'pressureDelta', 'latencyVariance',
  ];
  return Object.fromEntries(keys.map((k) => [k, o[k] ?? null])) as Record<MetricKey, number | null>;
}

describe('duoVerdict', () => {
  it('vecteurs proches → jumeaux', () => {
    expect(duoVerdict(scores([0.5, 0.6, 0.5, 0.5, 0.5]), scores([0.5, 0.55, 0.5, 0.5, 0.5]), norm(), norm(), T)).toBe('jumeaux');
  });
  it('vecteurs éloignés → opposés', () => {
    expect(duoVerdict(scores([0.9, 0.9, 0.9, 0.9, 0.9]), scores([0.1, 0.1, 0.1, 0.1, 0.1]), norm(), norm(), T)).toBe('opposes');
  });
  // Distance intermédiaire pour les 3 branches suivantes : |0.4|+|0.2|+|0.1| / 5 = 0.14,
  // entre twinMax (0.1) et oppositeMin (0.28) — la cascade atteint bien les branches 3-5.
  const mid = (): [OceanScores, OceanScores] => [
    scores([0.9, 0.7, 0.5, 0.5, 0.5]),
    scores([0.5, 0.5, 0.6, 0.5, 0.5]),
  ];
  it('écart d initiative marqué → meneur', () => {
    const [a, b] = mid();
    expect(duoVerdict(a, b, norm({ coopInitiative: 0.9 }), norm({ coopInitiative: 0.1 }), T)).toBe('meneur');
  });
  it('écart de risque marqué → accélérateur', () => {
    const [a, b] = mid();
    expect(duoVerdict(a, b, norm({ riskPush: 0.9 }), norm({ riskPush: 0.2 }), T)).toBe('accelerateur');
  });
  it('sinon → équipage (y compris métriques absentes)', () => {
    const [a, b] = mid();
    expect(duoVerdict(a, b, norm(), norm(), T)).toBe('equipage');
  });
});
