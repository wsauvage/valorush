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
