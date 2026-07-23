import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_TUNING, type MetricKey } from './tuning';
import type { RawMetrics } from './metrics';
import { computeOcean, normalizeMetrics } from './ocean';

const T = DEFAULT_PROFILE_TUNING;

/** RawMetrics tout à null, surchargé au besoin. */
function raw(o: Partial<Record<MetricKey, number | null>> = {}): RawMetrics {
  const keys: MetricKey[] = [
    'noveltyRatio', 'bankRatio', 'latencyMedian', 'betConsistency', 'shopSafety',
    'assertiveness', 'riskPush', 'coopInitiative', 'giveRatio', 'shopMirror',
    'lossReaction', 'pressureDelta', 'latencyVariance',
  ];
  return Object.fromEntries(keys.map((k) => [k, o[k] ?? null])) as RawMetrics;
}

describe('normalizeMetrics', () => {
  it('projette entre les ancres et clampe', () => {
    const n = normalizeMetrics(raw({ riskPush: 5, noveltyRatio: 0.9, latencyMedian: 100 }), T);
    expect(n.riskPush).toBeCloseTo(0.5);      // (5−2)/(8−2)
    expect(n.noveltyRatio).toBe(1);           // 0.9 > ancre haute 0.6 → clamp
    expect(n.latencyMedian).toBe(0);          // 100 < ancre basse 800 → clamp
    expect(n.giveRatio).toBeNull();
  });
  it('une ancre inversée (lo > hi) inverse l echelle', () => {
    const n = normalizeMetrics(raw({ betConsistency: 0 }), T);
    expect(n.betConsistency).toBe(1);         // σ 0 = parfaitement régulier
  });
});

describe('computeOcean', () => {
  it('score d axe = moyenne pondérée des métriques normalisées', () => {
    // C complet : bankRatio 0.3→0.5, latencyMedian 2900→0.5, betConsistency 1.5→0.5, shopSafety 0.5
    const { scores } = computeOcean(
      raw({ bankRatio: 0.3, latencyMedian: 2900, betConsistency: 1.5, shopSafety: 0.5 }),
      T,
    );
    expect(scores.C.score).toBeCloseTo(0.5);
    expect(scores.C.present).toBe(4);
    expect(scores.C.lowConfidence).toBe(false);
  });
  it('métrique absente : le poids se reporte sur les présentes', () => {
    // E avec riskPush seul à 1 → score 1 (pas dilué par les absentes)
    const { scores } = computeOcean(raw({ riskPush: 8 }), T);
    expect(scores.E.score).toBeCloseTo(1);
    expect(scores.E.present).toBe(1);
    expect(scores.E.lowConfidence).toBe(true); // minPresent E = 2
  });
  it('axe sans aucune métrique → 0.5, faible confiance', () => {
    const { scores } = computeOcean(raw(), T);
    expect(scores.O.score).toBe(0.5);
    expect(scores.O.lowConfidence).toBe(true);
  });
  it('N sans lossReaction (coeur) → faible confiance même si le reste est présent', () => {
    const { scores } = computeOcean(raw({ pressureDelta: 2, latencyVariance: 0.7 }), T);
    expect(scores.N.lowConfidence).toBe(true);
    const withCore = computeOcean(raw({ lossReaction: 0.8, pressureDelta: 2 }), T);
    expect(withCore.scores.N.lowConfidence).toBe(false);
  });
});
