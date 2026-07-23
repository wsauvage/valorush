// Verdict de duo (spec ocean-1 §5) : cascade déterministe sur la distance
// entre vecteurs OCEAN, calculés sur la MÊME partie de référence (§8).

import { AXIS_KEYS, type MetricKey, type ProfileTuning } from './tuning';
import type { OceanScores } from './ocean';

export type DuoKey = 'jumeaux' | 'opposes' | 'meneur' | 'accelerateur' | 'equipage';

export function duoVerdict(
  a: OceanScores,
  b: OceanScores,
  normA: Record<MetricKey, number | null>,
  normB: Record<MetricKey, number | null>,
  tuning: ProfileTuning,
): DuoKey {
  const distance =
    AXIS_KEYS.reduce((s, axis) => s + Math.abs(a[axis].score - b[axis].score), 0) / AXIS_KEYS.length;
  if (distance < tuning.duo.twinMax) return 'jumeaux';
  if (distance > tuning.duo.oppositeMin) return 'opposes';

  const gap = (key: MetricKey): number | null =>
    normA[key] !== null && normB[key] !== null
      ? Math.abs((normA[key] as number) - (normB[key] as number))
      : null;
  const initiative = gap('coopInitiative');
  if (initiative !== null && initiative >= tuning.duo.initiativeGap) return 'meneur';
  const risk = gap('riskPush');
  if (risk !== null && risk >= tuning.duo.riskGap) return 'accelerateur';
  return 'equipage';
}
