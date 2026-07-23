import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../engine/config';
import type { GameEvent, GameLog } from '../engine/types';
import { computeProfile, PROFILE_ALGO_VERSION } from './index';

/** Log minimal construit à la main — seuls les événements lus par le stub. */
function makeLog(events: GameEvent[]): GameLog {
  return {
    version: 1,
    seed: 42,
    startedAtEpochMs: 1_753_000_000_000,
    config: DEFAULT_CONFIG,
    names: ['ALICE', 'BOB'],
    events,
  };
}

const open = (player: 0 | 1, round: number): GameEvent => ({
  t: 'open', ts: 0, round, player, index: 0, type: 'CONTRAT', mult: 1,
  treasuryBefore: 100, treasuryAfter: 120, latencyMs: 500,
  mysteryAvailableNotChosen: false, afterSetback: false, opensSoFarThisRound: 1,
});
const roundStart = (round: number): GameEvent => ({ t: 'round_start', ts: 0, round, entries: [100, 100] });
const bank = (player: 0 | 1, amount: number): GameEvent => ({
  t: 'transfer', ts: 0, round: 1, player, kind: 'bank', amount,
  revives: false, actionOrder: 1, cancellations: 0,
});
const roundEnd = (treasuries: [number, number]): GameEvent => ({ t: 'round_end', ts: 0, round: 1, treasuries, bank: 0 });

describe('computeProfile (stub-0)', () => {
  it('beaucoup d ouvertures par manche → fonceur', () => {
    const events = [roundStart(1), ...Array.from({ length: 6 }, () => open(0, 1)), roundEnd([100, 100])];
    const p = computeProfile(makeLog(events), 0);
    expect(p.styleKey).toBe('fonceur');
    expect(p.metrics.avgOpens).toBe(6);
    expect(p.algoVersion).toBe(PROFILE_ALGO_VERSION);
  });

  it('peu d ouvertures + forte épargne → batisseur-prudent', () => {
    const events = [roundStart(1), open(0, 1), bank(0, 80), roundEnd([20, 100])];
    const p = computeProfile(makeLog(events), 0);
    expect(p.metrics.bankRatio).toBeCloseTo(0.8); // 80 banqués / (80 + 20 restants)
    expect(p.styleKey).toBe('batisseur-prudent');
  });

  it('profil intermédiaire → stratege', () => {
    const events = [roundStart(1), open(0, 1), open(0, 1), roundEnd([100, 100])];
    expect(computeProfile(makeLog(events), 0).styleKey).toBe('stratege');
  });

  it('les métriques sont calculées par joueur (le joueur 1 est indépendant du 0)', () => {
    const events = [roundStart(1), ...Array.from({ length: 6 }, () => open(0, 1)), open(1, 1), roundEnd([100, 100])];
    expect(computeProfile(makeLog(events), 1).styleKey).not.toBe('fonceur');
  });
});
