import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../engine/config';
import type { GameEvent, GameLog } from '../engine/types';
import { selectReferenceGame } from './reference';

function log(rounds: number, decisionsP0: number): GameLog {
  const events: GameEvent[] = [];
  for (let r = 0; r < rounds; r++) events.push({ t: 'round_start', ts: 0, round: r, entries: [10000, 10000] });
  for (let i = 0; i < decisionsP0; i++)
    events.push({
      t: 'open', ts: 0, round: 0, player: 0, index: i, type: 'CONTRAT', mult: 1,
      treasuryBefore: 10000, treasuryAfter: 12000, latencyMs: 1000,
      mysteryAvailableNotChosen: false, afterSetback: false, opensSoFarThisRound: i + 1,
    });
  return { version: 1, seed: 1, startedAtEpochMs: 0, config: DEFAULT_CONFIG, names: ['A', 'B'], events };
}

describe('selectReferenceGame', () => {
  it('partie 1 par défaut quand elle est éligible', () => {
    expect(selectReferenceGame([log(4, 10), log(4, 10)], DEFAULT_CONFIG)).toBe(0);
  });
  it('repli : première partie éligible suivante', () => {
    expect(selectReferenceGame([log(1, 2), log(4, 10)], DEFAULT_CONFIG)).toBe(1); // partie 1 trop courte
    expect(selectReferenceGame([log(4, 3), log(4, 10)], DEFAULT_CONFIG)).toBe(1); // pas assez de décisions
  });
  it('aucune éligible : la plus complète', () => {
    expect(selectReferenceGame([log(1, 2), log(2, 3), log(1, 1)], DEFAULT_CONFIG)).toBe(1);
  });
  it('liste vide : erreur', () => {
    expect(() => selectReferenceGame([], DEFAULT_CONFIG)).toThrow();
  });
});
