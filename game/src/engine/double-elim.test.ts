// Repro du bug rapporté au playtest (21/07) : T3, le 2ᵉ fondateur fait faillite
// alors que le 1ᵉʳ était déjà éliminé → la partie doit s'arrêter (double élimination).

import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { GameEngine } from './engine';

function cfg(over: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    MELT_PER_SECOND: [0, 0, 0, 0],
    URSSAF_PER_ROUND: [0, 0, 0, 0],
    MYSTERY_PER_ROUND: [0, 0, 0, 0],
    FAILLITE_PER_ROUND: [1, 1, 1, 1],
    ...over,
  };
}

function started(c: GameConfig, seed = 21): { engine: GameEngine; now: number } {
  const engine = new GameEngine(c, seed, ['A', 'B']);
  engine.startGame(0);
  const now = c.COUNTDOWN_SECONDS * 1000;
  engine.tick(now);
  return { engine, now };
}

function openType(engine: GameEngine, id: 0 | 1, type: string, now: number): void {
  const p = engine.state.players[id];
  const idx = p.grid.findIndex((c) => !c.opened && c.type === type);
  expect(idx).toBeGreaterThanOrEqual(0);
  engine.openEnvelope(id, idx, now);
}

/** Fait avancer la fin de trimestre (événement éventuel + allocation) sans transferts. */
function passInterlude(engine: GameEngine, now: number): number {
  if (engine.state.phase === 'EVENT') {
    for (const p of engine.state.players) {
      if (!p.eventAnswered && p.eventKey) engine.answerEvent(p.id, 'accept', now);
    }
  }
  expect(engine.state.phase).toBe('ROUND_END');
  engine.setReady(0, now);
  engine.setReady(1, now);
  const t = now + engine.cfg.COUNTDOWN_SECONDS * 1000;
  engine.tick(t);
  return t;
}

describe('double élimination avec un mort plus ancien', () => {
  test('J1 éliminé en T1, J2 fait faillite en T3 → GAME_OVER immédiat', () => {
    const { engine, now } = started(cfg());
    // T1 : J1 explose, J2 joue un contrat et stoppe
    openType(engine, 0, 'FAILLITE', now);
    openType(engine, 1, 'CONTRAT', now);
    engine.stop(1, now);
    const t2 = passInterlude(engine, now);
    expect(engine.state.round).toBe(1);
    // T2 : J2 joue et stoppe (J1 spectateur)
    openType(engine, 1, 'CONTRAT', t2);
    engine.stop(1, t2);
    const t3 = passInterlude(engine, t2);
    expect(engine.state.round).toBe(2);
    // T3 : J2 fait faillite → les deux sont morts → fin de partie
    openType(engine, 1, 'FAILLITE', t3);
    expect(engine.state.players[1].status).toBe('eliminated');
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.endReason).toBe('double_elimination');
  });

  test('les deux meurent dans la même manche (T3) → GAME_OVER', () => {
    const { engine, now } = started(cfg());
    for (const r of [0, 1]) {
      openType(engine, 0, 'CONTRAT', now + r);
      engine.stop(0, now + r);
      openType(engine, 1, 'CONTRAT', now + r);
      engine.stop(1, now + r);
      passInterlude(engine, now + r);
    }
    const t3 = now + engine.cfg.COUNTDOWN_SECONDS * 2000 + 10;
    engine.tick(t3);
    expect(engine.state.round).toBe(2);
    openType(engine, 0, 'FAILLITE', t3);
    openType(engine, 1, 'FAILLITE', t3);
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.endReason).toBe('double_elimination');
  });
});
