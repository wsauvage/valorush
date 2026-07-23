// Normalisation par ancres + scores OCEAN (spec ocean-1 §2). Échelles ancrées
// par design : pas de statistique de population, la référence est en config.

import { AXIS_KEYS, type AxisKey, type MetricKey, type ProfileTuning } from './tuning';
import type { RawMetrics } from './metrics';

export function normalizeMetrics(
  raw: RawMetrics,
  tuning: ProfileTuning,
): Record<MetricKey, number | null> {
  const out = {} as Record<MetricKey, number | null>;
  for (const key of Object.keys(raw) as MetricKey[]) {
    const v = raw[key];
    if (v === null) {
      out[key] = null;
      continue;
    }
    const { lo, hi } = tuning.anchors[key];
    out[key] = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  }
  return out;
}

export interface AxisScore {
  score: number;
  present: number;
  lowConfidence: boolean;
}

export type OceanScores = Record<AxisKey, AxisScore>;

export type PoleKey = `${AxisKey}${'+' | '-'}`;

export interface Assignment {
  primary: PoleKey;
  secondary: PoleKey;
}

export function computeOcean(
  raw: RawMetrics,
  tuning: ProfileTuning,
): { scores: OceanScores; normalized: Record<MetricKey, number | null> } {
  const normalized = normalizeMetrics(raw, tuning);
  const scores = {} as OceanScores;
  for (const axis of AXIS_KEYS) {
    const present = tuning.axes[axis].filter((m) => normalized[m.metric] !== null);
    const weightSum = present.reduce((a, m) => a + m.weight, 0);
    const score =
      weightSum > 0
        ? present.reduce((a, m) => a + (normalized[m.metric] as number) * (m.weight / weightSum), 0)
        : 0.5;
    const core = tuning.core[axis];
    const lowConfidence =
      present.length < tuning.minPresent[axis] || (core !== undefined && normalized[core] === null);
    scores[axis] = { score, present: present.length, lowConfidence };
  }
  return { scores, normalized };
}

function pole(axis: AxisKey, s: AxisScore): PoleKey {
  return `${axis}${s.score >= 0.5 ? '+' : '-'}` as PoleKey;
}

/** Trie par extrémité décroissante, départage par tieBreakOrder. Déterministe. */
function ranked(scores: OceanScores, tuning: ProfileTuning): AxisKey[] {
  return [...AXIS_KEYS].sort((a, b) => {
    const ea = Math.abs(scores[a].score - 0.5);
    const eb = Math.abs(scores[b].score - 0.5);
    if (ea !== eb) return eb - ea;
    return tuning.tieBreakOrder.indexOf(a) - tuning.tieBreakOrder.indexOf(b);
  });
}

export function assignProfile(scores: OceanScores, tuning: ProfileTuning): Assignment {
  const order = ranked(scores, tuning);
  const reliable = order.filter((a) => !scores[a].lowConfidence);
  const eligible = reliable.length > 0 ? reliable : order;
  const primaryAxis = eligible[0];
  const secondaryAxis = order.filter((a) => a !== primaryAxis)[0];
  return {
    primary: pole(primaryAxis, scores[primaryAxis]),
    secondary: pole(secondaryAxis, scores[secondaryAxis]),
  };
}
