import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_TUNING, type MetricKey } from './tuning';
import type { RawMetrics } from './metrics';
import { assignProfile, computeOcean, normalizeMetrics, type OceanScores } from './ocean';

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
    expect(n.latencyMedian).toBe(0);          // 100 < ancre basse 500 → clamp
    expect(n.giveRatio).toBeNull();
  });
  it('une ancre inversée (lo > hi) inverse l echelle', () => {
    const n = normalizeMetrics(raw({ betConsistency: 0 }), T);
    expect(n.betConsistency).toBe(1);         // σ 0 = parfaitement régulier
  });
});

describe('computeOcean', () => {
  it('score d axe = moyenne pondérée des métriques normalisées', () => {
    // C (4 métriques, cf. tuning.ts) : bankRatio 0.3→0.5 (ancre [0,0.6]),
    // latencyMedian 2400→0.5 (ancre [800,4000]), betConsistency 1.25→0.5
    // (ancre inversée [2.5,0]), shopSafety 0.5→0.5.
    const { scores } = computeOcean(
      raw({ bankRatio: 0.3, latencyMedian: 2400, betConsistency: 1.25, shopSafety: 0.5 }),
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

function scores(o: Partial<Record<'O' | 'C' | 'E' | 'A' | 'N', Partial<OceanScores['O']>>>): OceanScores {
  const base = { score: 0.5, present: 3, lowConfidence: false };
  return {
    O: { ...base, ...o.O }, C: { ...base, ...o.C }, E: { ...base, ...o.E },
    A: { ...base, ...o.A }, N: { ...base, ...o.N },
  };
}

describe('assignProfile', () => {
  it('axe le plus extrême, pôle par rapport à 0.5', () => {
    const a = assignProfile(scores({ O: { score: 0.9 }, C: { score: 0.3 } }), T);
    expect(a.primary).toBe('O+');   // |0.4| > |0.2|
    expect(a.secondary).toBe('C-');
  });
  it('un axe faible confiance ne peut pas titrer mais peut nuancer', () => {
    const a = assignProfile(
      scores({ N: { score: 0.95, lowConfidence: true }, A: { score: 0.7 } }),
      T,
    );
    expect(a.primary).toBe('A+');
    expect(a.secondary).toBe('N+');
  });
  it('joueur plat : départage par ordre de fiabilité C > A > E > O > N', () => {
    const a = assignProfile(scores({}), T);
    expect(a.primary).toBe('C+');   // tout à 0.5 → extrémités nulles → tieBreakOrder
    expect(a.secondary).toBe('A+');
  });
  it('tous les axes en faible confiance : ils redeviennent éligibles', () => {
    const low = { lowConfidence: true };
    const a = assignProfile(
      scores({ O: { score: 0.8, ...low }, C: low, E: low, A: low, N: low }),
      T,
    );
    expect(a.primary).toBe('O+');
  });
  it('déterministe : deux appels identiques, même résultat', () => {
    const s = scores({ E: { score: 0.2 }, A: { score: 0.8 } });
    expect(assignProfile(s, T)).toEqual(assignProfile(s, T));
  });
});
