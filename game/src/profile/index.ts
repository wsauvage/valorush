// Profil d'entrepreneur ocean-1 (spec 2026-07-23) — API publique du module.
// Module PARTAGÉ borne/serveur : aucun import DOM ici. algoVersion est stocké
// avec chaque profil pour permettre le recalcul de la base à chaque évolution.

import type { GameConfig } from '../engine/config';
import type { GameLog, PlayerId } from '../engine/types';
import { extractMetrics } from './metrics';
import { assignProfile, computeOcean, type PoleKey } from './ocean';
import { duoVerdict, type DuoKey } from './duo';
import { selectReferenceGame } from './reference';
import { AXIS_KEYS, DEFAULT_PROFILE_TUNING, type AxisKey, type MetricKey } from './tuning';

export const PROFILE_ALGO_VERSION = 'ocean-1';
export type { PoleKey } from './ocean';
export type { DuoKey } from './duo';
export type { AxisKey, MetricKey } from './tuning';

export interface PlayerProfile {
  algoVersion: string;
  profileKey: PoleKey;
  secondaryKey: PoleKey;
  ocean: Record<AxisKey, number>;
  lowConfidence: AxisKey[];
  metrics: Record<MetricKey, number | null>;
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

function profileFrom(log: GameLog, player: PlayerId): {
  profile: PlayerProfile;
  scores: ReturnType<typeof computeOcean>['scores'];
  normalized: ReturnType<typeof computeOcean>['normalized'];
} {
  const tuning = DEFAULT_PROFILE_TUNING;
  const raw = extractMetrics(log, player, tuning);
  const { scores, normalized } = computeOcean(raw, tuning);
  const { primary, secondary } = assignProfile(scores, tuning);
  const ocean = {} as Record<AxisKey, number>;
  for (const axis of AXIS_KEYS) ocean[axis] = round3(scores[axis].score);
  const metrics = {} as Record<MetricKey, number | null>;
  for (const key of Object.keys(normalized) as MetricKey[]) {
    const v = normalized[key];
    metrics[key] = v === null ? null : round3(v);
  }
  return {
    profile: {
      algoVersion: PROFILE_ALGO_VERSION,
      profileKey: primary,
      secondaryKey: secondary,
      ocean,
      lowConfidence: AXIS_KEYS.filter((a) => scores[a].lowConfidence),
      metrics,
    },
    scores,
    normalized,
  };
}

export function computeProfile(log: GameLog, player: PlayerId): PlayerProfile {
  return profileFrom(log, player).profile;
}

export interface SessionReveal {
  referenceIndex: number;
  names: [string, string];
  profiles: [PlayerProfile, PlayerProfile];
  duo: DuoKey;
}

export function computeSessionReveal(logs: GameLog[], cfg: GameConfig): SessionReveal {
  const referenceIndex = selectReferenceGame(logs, cfg);
  const log = logs[referenceIndex];
  const a = profileFrom(log, 0);
  const b = profileFrom(log, 1);
  return {
    referenceIndex,
    names: log.names,
    profiles: [a.profile, b.profile],
    duo: duoVerdict(a.scores, b.scores, a.normalized, b.normalized, DEFAULT_PROFILE_TUNING),
  };
}
