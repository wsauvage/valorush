// §11 avenant v3 : la banque commune rapporte +10 % à chaque passage de trimestre.
// Le rendement est réparti au pro-rata sur les contributions individuelles pour
// conserver l'identité « somme des scores individuels = score d'équipe ».

import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { GameEngine } from './engine';

function cfg(): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    MELT_PER_SECOND: [0, 0, 0, 0],
    FAILLITE_PER_ROUND: [0, 0, 0, 0],
    URSSAF_PER_ROUND: [0, 0, 0, 0],
    MYSTERY_PER_ROUND: [0, 0, 0, 0],
    EVENTS_PER_GAME: 0, // le rendement s'observe sans la couche §9
  };
}

/** Amène une partie au panneau de fin de T1 (chacun a ouvert 1 contrat puis stoppé). */
function atFirstPanel(): { engine: GameEngine; now: number } {
  const engine = new GameEngine(cfg(), 7, ['A', 'B']);
  engine.startGame(0);
  const now = engine.cfg.COUNTDOWN_SECONDS * 1000;
  engine.tick(now);
  for (const p of engine.state.players) {
    const idx = p.grid.findIndex((c) => !c.opened);
    engine.openEnvelope(p.id, idx, now);
    engine.stop(p.id, now);
  }
  expect(engine.state.phase).toBe('ROUND_END');
  return { engine, now };
}

describe('rendement bancaire (§11)', () => {
  test('config : BANK_YIELD_PCT = 10 %', () => {
    expect(DEFAULT_CONFIG.BANK_YIELD_PCT).toBe(0.1);
  });

  test('au passage de trimestre, la banque et les contributions prennent +10 %', () => {
    const { engine, now } = atFirstPanel();
    engine.adjustPending(0, 'bank', 5000);
    engine.setReady(0, now);
    engine.setReady(1, now);
    expect(engine.state.round).toBe(1);
    expect(engine.state.bank).toBeCloseTo(5500);
    expect(engine.state.players[0].bankContribution).toBeCloseTo(5500);
    // identité : somme des scores individuels = score d'équipe
    expect(engine.individualScore(0) + engine.individualScore(1)).toBeCloseTo(engine.teamScore());
  });

  test("l'événement bank_yield est loggué (et pas quand la banque est vide)", () => {
    const { engine, now } = atFirstPanel();
    engine.adjustPending(1, 'bank', 2000);
    engine.setReady(0, now);
    engine.setReady(1, now);
    const yields = engine.events.filter((e) => e.t === 'bank_yield');
    expect(yields).toHaveLength(1);
    expect(yields[0]).toMatchObject({ round: 0, rate: 0.1, bankBefore: 2000, bankAfter: 2200 });
  });

  test('banque vide → aucun événement de rendement', () => {
    const { engine, now } = atFirstPanel();
    engine.setReady(0, now);
    engine.setReady(1, now);
    expect(engine.events.some((e) => e.t === 'bank_yield')).toBe(false);
  });

  test('le rendement compose sur les trimestres suivants', () => {
    const { engine, now } = atFirstPanel();
    engine.adjustPending(0, 'bank', 1000);
    engine.setReady(0, now);
    engine.setReady(1, now);
    // T2 : personne ne banque, on passe simplement
    const t2 = now + engine.cfg.COUNTDOWN_SECONDS * 1000;
    engine.tick(t2);
    for (const p of engine.state.players) {
      const idx = p.grid.findIndex((c) => !c.opened);
      engine.openEnvelope(p.id, idx, t2);
      engine.stop(p.id, t2);
    }
    engine.setReady(0, t2);
    engine.setReady(1, t2);
    expect(engine.state.round).toBe(2);
    expect(engine.state.bank).toBeCloseTo(1000 * 1.1 * 1.1);
  });
});
