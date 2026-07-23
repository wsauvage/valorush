// §8 avenant v3 : l'enveloppe Mystère tire un ÉVÉNEMENT NOMMÉ (concours, presse,
// prud'hommes…). Distribution calée : moyenne ~×1,5, faillite rare (~ une carte normale).

import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { GameEngine } from './engine';

function allMysteryConfig(): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    MELT_PER_SECOND: [0, 0, 0, 0],
    FAILLITE_PER_ROUND: [0, 0, 0, 0],
    URSSAF_PER_ROUND: [0, 0, 0, 0],
    MYSTERY_PER_ROUND: [16, 16, 16, 16],
    EVENTS_PER_GAME: 0,
  };
}

describe('événements Mystère nommés (§8)', () => {
  test('distribution : probabilités sommant à 1, moyenne ~×1,4-1,5, faillite rare', () => {
    const evs = DEFAULT_CONFIG.MYSTERY_EVENTS;
    const total = evs.reduce((a, e) => a + e.p, 0);
    expect(total).toBeCloseTo(1, 5);
    const mean = evs.reduce((a, e) => a + e.p * e.mult, 0);
    expect(mean).toBeGreaterThan(1.3);
    expect(mean).toBeLessThan(1.6);
    const fatal = evs.filter((e) => e.fatal);
    expect(fatal.length).toBeGreaterThan(0);
    const fatalP = fatal.reduce((a, e) => a + e.p, 0);
    expect(fatalP).toBeGreaterThan(0);
    expect(fatalP).toBeLessThanOrEqual(0.06); // ≈ une carte normale (1 Faillite / 16)
  });

  test('le tirage porte le nom de l’événement et applique son effet', () => {
    const keys = new Set(DEFAULT_CONFIG.MYSTERY_EVENTS.map((e) => e.key));
    const seen = new Set<string>();
    for (let seed = 1; seed <= 120; seed++) {
      const engine = new GameEngine(allMysteryConfig(), seed, ['A', 'B']);
      engine.startGame(0);
      const now = engine.cfg.COUNTDOWN_SECONDS * 1000;
      engine.tick(now);
      const p = engine.state.players[0];
      const before = p.treasury;
      engine.openEnvelope(0, 0, now);
      const open = engine.events.find((e) => e.t === 'open' && e.player === 0);
      if (open?.t !== 'open') throw new Error('open manquant');
      expect(open.mysteryKey).toBeDefined();
      expect(keys).toContain(open.mysteryKey!);
      seen.add(open.mysteryKey!);
      const ev = DEFAULT_CONFIG.MYSTERY_EVENTS.find((e) => e.key === open.mysteryKey)!;
      if (ev.fatal) {
        expect(p.status).toBe('eliminated');
        expect(p.treasury).toBe(0);
      } else {
        expect(p.treasury).toBeCloseTo(before * ev.mult);
        expect(p.afterSetback).toBe(!!ev.setback);
      }
    }
    expect(seen.size).toBeGreaterThan(3); // la variété sort réellement
  });

  test('un Contrat n’a pas de mysteryKey', () => {
    const cfg = { ...allMysteryConfig(), MYSTERY_PER_ROUND: [0, 0, 0, 0] };
    const engine = new GameEngine(cfg, 3, ['A', 'B']);
    engine.startGame(0);
    const now = engine.cfg.COUNTDOWN_SECONDS * 1000;
    engine.tick(now);
    engine.openEnvelope(0, 0, now);
    const open = engine.events.find((e) => e.t === 'open');
    if (open?.t !== 'open') throw new Error('open manquant');
    expect(open.mysteryKey).toBeUndefined();
  });
});
