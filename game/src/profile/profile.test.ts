import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../engine/config';
import { playBotGame } from '../../scripts/botGame';
import { computeProfile, computeSessionReveal, PROFILE_ALGO_VERSION } from './index';

describe('computeProfile (ocean-1)', () => {
  it('produit un profil complet et déterministe sur une vraie partie bot', () => {
    const { log } = playBotGame(4, 0.5, 12345);
    const p1 = computeProfile(log, 0);
    const p2 = computeProfile(log, 0);
    expect(p1.algoVersion).toBe(PROFILE_ALGO_VERSION);
    expect(p1).toEqual(p2);
    expect(p1.profileKey).toMatch(/^[OCEAN][+-]$/);
    expect(p1.secondaryKey).toMatch(/^[OCEAN][+-]$/);
    expect(p1.profileKey[0]).not.toBe(p1.secondaryKey[0]);
    for (const axis of ['O', 'C', 'E', 'A', 'N'] as const) {
      expect(p1.ocean[axis]).toBeGreaterThanOrEqual(0);
      expect(p1.ocean[axis]).toBeLessThanOrEqual(1);
    }
  });
  it('les deux joueurs sont profilés indépendamment', () => {
    const { log } = playBotGame(4, 0.5, 999);
    expect(() => computeProfile(log, 1)).not.toThrow();
  });
});

describe('computeSessionReveal', () => {
  it('assemble référence, deux profils et verdict duo', () => {
    const logs = [playBotGame(3, 0.5, 1).log, playBotGame(6, 0.2, 2).log];
    const r = computeSessionReveal(logs, DEFAULT_CONFIG);
    expect(r.referenceIndex).toBe(0);
    expect(r.names).toEqual(['A', 'B']);
    expect(r.profiles).toHaveLength(2);
    expect(['jumeaux', 'opposes', 'meneur', 'accelerateur', 'equipage']).toContain(r.duo);
  });
});
