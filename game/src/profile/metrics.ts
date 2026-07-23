// Extraction des métriques comportementales §9.2 depuis le GameLog (spec
// ocean-1, 2026-07-23). Post-traitement pur : aucune dépendance moteur/DOM.
// null = « pas d'occasion de mesurer » (le poids se reporte, cf. ocean.ts).

import type { GameEvent, GameLog, PlayerId } from '../engine/types';
import type { MetricKey, ProfileTuning } from './tuning';

export type RawMetrics = Record<MetricKey, number | null>;

type Open = Extract<GameEvent, { t: 'open' }>;
type Stop = Extract<GameEvent, { t: 'stop' }>;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function stddev(xs: number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
}

export function extractMetrics(log: GameLog, player: PlayerId, tuning: ProfileTuning): RawMetrics {
  const opens = log.events.filter((e): e is Open => e.t === 'open' && e.player === player);
  const stops = log.events.filter((e): e is Stop => e.t === 'stop' && e.player === player);

  // --- O : noveltyRatio -----------------------------------------------------
  const noveltyOccasions = opens.filter((e) => e.type === 'MYSTERE' || e.mysteryAvailableNotChosen);
  const noveltyRatio = noveltyOccasions.length
    ? noveltyOccasions.filter((e) => e.type === 'MYSTERE').length / noveltyOccasions.length
    : null;

  // --- manches jouées et ouvertures par manche -----------------------------
  const playedRounds = [...new Set([...opens, ...stops].map((e) => e.round))].sort();
  const opensByRound = new Map<number, number>(
    playedRounds.map((r) => [r, opens.filter((e) => e.round === r).length]),
  );

  // Manches sous bonus Contrats : shop_buy Rolex/Séminaire en manche r au
  // bénéfice du joueur → effet en manche r+1 (avenant §10, note de scoring).
  const bonusRounds = new Set(
    log.events
      .filter(
        (e): e is Extract<GameEvent, { t: 'shop_buy' }> =>
          e.t === 'shop_buy' &&
          e.beneficiary === player &&
          (e.item === 'rolex' || e.item === 'seminaire'),
      )
      .map((e) => e.round + 1),
  );
  const bonusFactor = 1 + log.config.SHOP_BONUS_PCT;
  const adjustedOpens = playedRounds.map((r) => {
    const n = opensByRound.get(r) ?? 0;
    return bonusRounds.has(r) ? n * bonusFactor : n;
  });
  const riskPush = playedRounds.length
    ? adjustedOpens.reduce((a, b) => a + b, 0) / playedRounds.length
    : null;

  // --- C : latences et régularité ------------------------------------------
  const latencies = [...opens, ...stops].map((e) => e.latencyMs);
  const latencyMedian = latencies.length ? median(latencies) : null;
  const latencyVariance =
    latencies.length >= 4 && median(latencies) > 0 ? stddev(latencies) / median(latencies) : null;
  const rawOpensPerRound = playedRounds.map((r) => opensByRound.get(r) ?? 0);
  const betConsistency = playedRounds.length >= 2 ? stddev(rawOpensPerRound) : null;

  // --- N : réaction au revers, tenue sous pression --------------------------
  const chases = opens.filter((e) => e.afterSetback).length;
  const cuts = stops.filter((e) => e.afterSetback && !e.forced).length;
  const lossReaction = chases + cuts > 0 ? chases / (chases + cuts) : null;

  const calm = opensByRound.get(0);
  const lateRounds = [2, 3].filter((r) => opensByRound.has(r));
  const pressureDelta =
    calm !== undefined && lateRounds.length
      ? Math.abs(
          lateRounds.reduce((a, r) => a + (opensByRound.get(r) ?? 0), 0) / lateRounds.length - calm,
        )
      : null;

  // Métriques d'allocation : implémentées en Task 3.
  void tuning;
  return {
    noveltyRatio,
    riskPush,
    latencyMedian,
    latencyVariance,
    betConsistency,
    lossReaction,
    pressureDelta,
    bankRatio: null,
    giveRatio: null,
    shopSafety: null,
    shopMirror: null,
    assertiveness: null,
    coopInitiative: null,
  };
}
