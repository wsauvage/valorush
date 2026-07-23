import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../engine/config';
import type { GameEvent, GameLog, PlayerId } from '../engine/types';
import { DEFAULT_PROFILE_TUNING } from './tuning';
import { extractMetrics } from './metrics';

export function makeLog(events: GameEvent[]): GameLog {
  return {
    version: 1,
    seed: 42,
    startedAtEpochMs: 1_753_000_000_000,
    config: DEFAULT_CONFIG,
    names: ['ALICE', 'BOB'],
    events,
  };
}

export const roundStart = (round: number): GameEvent => ({
  t: 'round_start', ts: 0, round, entries: [10000, 10000],
});
export const roundEnd = (round: number, treasuries: [number, number]): GameEvent => ({
  t: 'round_end', ts: 0, round, treasuries, bank: 0,
});
export const open = (
  player: PlayerId, round: number,
  o: Partial<Extract<GameEvent, { t: 'open' }>> = {},
): GameEvent => ({
  t: 'open', ts: 0, round, player, index: 0, type: 'CONTRAT', mult: 1,
  treasuryBefore: 10000, treasuryAfter: 12000, latencyMs: 1000,
  mysteryAvailableNotChosen: false, afterSetback: false, opensSoFarThisRound: 1,
  ...o,
});
export const stop = (
  player: PlayerId, round: number,
  o: Partial<Extract<GameEvent, { t: 'stop' }>> = {},
): GameEvent => ({
  t: 'stop', ts: 0, round, player, opens: 3, treasury: 10000,
  latencyMs: 1000, forced: false, afterSetback: false, ...o,
});
export const ready = (player: PlayerId, round: number, order: 1 | 2 = 1): GameEvent => ({
  t: 'ready', ts: 0, round, player, order,
});

const T = DEFAULT_PROFILE_TUNING;

describe('extractMetrics — décision', () => {
  it('noveltyRatio = Mystères choisies / occasions', () => {
    const events = [
      roundStart(0),
      open(0, 0, { type: 'MYSTERE' }),                          // occasion, choisie
      open(0, 0, { mysteryAvailableNotChosen: true }),          // occasion, pas choisie
      open(0, 0),                                                // pas d'occasion
      roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).noveltyRatio).toBeCloseTo(0.5);
  });

  it('noveltyRatio est null sans occasion', () => {
    const events = [roundStart(0), open(0, 0), roundEnd(0, [10000, 10000])];
    expect(extractMetrics(makeLog(events), 0, T).noveltyRatio).toBeNull();
  });

  it('riskPush = ouvertures moyennes par manche jouée', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
      roundStart(1), open(0, 1), open(0, 1), open(0, 1), open(0, 1), stop(0, 1),
      roundEnd(1, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).riskPush).toBeCloseTo(3); // (2+4)/2
  });

  it('riskPush corrige les manches sous bonus Rolex/Séminaire (× 1+SHOP_BONUS_PCT)', () => {
    const shopBuy: GameEvent = {
      t: 'shop_buy', ts: 0, round: 0, player: 1, item: 'seminaire', price: 1000, beneficiary: 0,
    };
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]), shopBuy,
      roundStart(1), open(0, 1), open(0, 1), stop(0, 1), roundEnd(1, [10000, 10000]),
    ];
    // manche 0 : 2 ; manche 1 sous bonus : 2 × 1.15 = 2.3 → moyenne 2.15
    expect(extractMetrics(makeLog(events), 0, T).riskPush).toBeCloseTo(2.15);
  });

  it('latencyMedian et latencyVariance depuis les latences open/stop', () => {
    const events = [
      roundStart(0),
      open(0, 0, { latencyMs: 1000 }), open(0, 0, { latencyMs: 2000 }),
      open(0, 0, { latencyMs: 2000 }), open(0, 0, { latencyMs: 3000 }),
      stop(0, 0, { latencyMs: 2000 }),
      roundEnd(0, [10000, 10000]),
    ];
    const m = extractMetrics(makeLog(events), 0, T);
    expect(m.latencyMedian).toBe(2000);
    expect(m.latencyVariance).toBeCloseTo(Math.sqrt(400000) / 2000); // σ/médiane
  });

  it('latencyVariance est null sous 4 latences', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).latencyVariance).toBeNull();
  });

  it('lossReaction = part de CONTINUER parmi les décisions après revers', () => {
    const events = [
      roundStart(0),
      open(0, 0, { afterSetback: true }),   // a chassé
      open(0, 0, { afterSetback: true }),   // a chassé
      stop(0, 0, { afterSetback: true }),   // a coupé
      roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).lossReaction).toBeCloseTo(2 / 3);
  });

  it('lossReaction est null sans revers, un stop forcé ne compte pas', () => {
    const events = [
      roundStart(0), open(0, 0), stop(0, 0, { afterSetback: true, forced: true }),
      roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).lossReaction).toBeNull();
  });

  it('pressureDelta = |moyenne T3-T4 − T1|', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
      roundStart(1), open(0, 1), stop(0, 1), roundEnd(1, [10000, 10000]),
      roundStart(2), ...Array.from({ length: 5 }, () => open(0, 2)), stop(0, 2),
      roundEnd(2, [10000, 10000]),
      roundStart(3), ...Array.from({ length: 7 }, () => open(0, 3)), stop(0, 3),
      roundEnd(3, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).pressureDelta).toBeCloseTo(4); // |6 − 2|
  });

  it('pressureDelta est null si T1 ou T3-T4 non jouées', () => {
    const events = [
      roundStart(0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
      roundStart(1), open(0, 1), stop(0, 1), roundEnd(1, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).pressureDelta).toBeNull();
  });

  it('betConsistency = écart type des ouvertures par manche (null sous 2 manches)', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
      roundStart(1), ...Array.from({ length: 4 }, () => open(0, 1)), stop(0, 1),
      roundEnd(1, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).betConsistency).toBeCloseTo(1); // σ de [2,4]
    const one = [roundStart(0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000])];
    expect(extractMetrics(makeLog(one), 0, T).betConsistency).toBeNull();
  });

  it('les métriques sont par joueur', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), open(1, 0), stop(0, 0), stop(1, 0),
      roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 1, T).riskPush).toBeCloseTo(1);
  });
});
