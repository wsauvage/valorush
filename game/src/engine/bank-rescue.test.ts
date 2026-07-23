// v4 (spec 23/07) : double faillite avec banque commune non vide → la banque
// sauve les associés (partage 50/50 strict) et la partie continue. La partie ne
// s'arrête vraiment que si la banque est vide, ou au dernier trimestre.

import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { GameEngine } from './engine';
import type { GameEvent } from './types';

function cfg(over: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    MELT_PER_SECOND: [0, 0, 0, 0],
    URSSAF_PER_ROUND: [0, 0, 0, 0],
    MYSTERY_PER_ROUND: [0, 0, 0, 0],
    FAILLITE_PER_ROUND: [1, 1, 1, 1],
    BANK_YIELD_PCT: 0, // montants exacts dans les assertions
    ...over,
  };
}

function started(c: GameConfig, seed = 23): { engine: GameEngine; now: number } {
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

/** Répond aux coups durs éventuels puis valide le panneau, avec dépôts en banque optionnels. */
function passInterlude(engine: GameEngine, now: number, bankDeposits: [number, number] = [0, 0]): number {
  if (engine.state.phase === 'EVENT') {
    for (const p of engine.state.players) {
      if (!p.eventAnswered && p.eventKey) engine.answerEvent(p.id, 'accept', now);
    }
  }
  expect(engine.state.phase).toBe('ROUND_END');
  for (const p of engine.state.players) {
    if (bankDeposits[p.id] > 0) engine.adjustPending(p.id, 'bank', bankDeposits[p.id]);
  }
  engine.setReady(0, now);
  engine.setReady(1, now);
  const t = now + engine.cfg.COUNTDOWN_SECONDS * 1000;
  engine.tick(t);
  return t;
}

function findRescue(engine: GameEngine): Extract<GameEvent, { t: 'bank_rescue' }> | undefined {
  return engine.events.find((e): e is Extract<GameEvent, { t: 'bank_rescue' }> => e.t === 'bank_rescue');
}

describe('sauvetage par la banque commune (v4)', () => {
  test('double faillite + banque pleine → partage 50/50, coup dur sauté, la partie continue', () => {
    const { engine, now } = started(cfg());
    // T1 : chacun ouvre un contrat, stoppe, puis met 3 000 € en banque.
    openType(engine, 0, 'CONTRAT', now);
    engine.stop(0, now);
    openType(engine, 1, 'CONTRAT', now);
    engine.stop(1, now);
    const t2 = passInterlude(engine, now, [3000, 3000]);
    expect(engine.state.bank).toBe(6000);
    expect(engine.state.round).toBe(1);
    // T2 : double faillite → sauvetage.
    openType(engine, 0, 'FAILLITE', t2);
    openType(engine, 1, 'FAILLITE', t2);
    const s = engine.state;
    // Ni GAME_OVER, ni EVENT (round 1 < EVENTS_PER_GAME : le flux normal serait EVENT → preuve que le coup dur est sauté).
    expect(s.phase).toBe('ROUND_END');
    expect(s.bank).toBe(0);
    for (const p of s.players) {
      expect(p.treasury).toBeCloseTo(3000);
      expect(p.bankContribution).toBe(0);
      expect(p.status).toBe('stopped');
      expect(p.eliminatedCause).toBeNull();
      expect(p.eliminatedRound).toBeNull();
    }
    expect(findRescue(engine)).toMatchObject({ round: 1, bankBefore: 6000, amountEach: 3000 });
    // Le trimestre suivant démarre et les deux sont actifs.
    engine.setReady(0, t2);
    engine.setReady(1, t2);
    engine.tick(t2 + engine.cfg.COUNTDOWN_SECONDS * 1000);
    expect(engine.state.round).toBe(2);
    for (const p of engine.state.players) expect(p.status).toBe('active');
  });

  test('double faillite + banque vide → GAME_OVER (comportement actuel conservé)', () => {
    const { engine, now } = started(cfg());
    openType(engine, 0, 'FAILLITE', now);
    openType(engine, 1, 'FAILLITE', now);
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.endReason).toBe('double_elimination');
    expect(findRescue(engine)).toBeUndefined();
  });

  test('double faillite au dernier trimestre → pas de sauvetage, banque intacte', () => {
    const { engine, now } = started(cfg());
    openType(engine, 0, 'CONTRAT', now);
    engine.stop(0, now);
    openType(engine, 1, 'CONTRAT', now);
    engine.stop(1, now);
    let t = passInterlude(engine, now, [3000, 3000]);
    for (let r = 0; r < 2; r += 1) {
      openType(engine, 0, 'CONTRAT', t);
      engine.stop(0, t);
      openType(engine, 1, 'CONTRAT', t);
      engine.stop(1, t);
      t = passInterlude(engine, t);
    }
    expect(engine.state.round).toBe(3); // dernier trimestre (ROUNDS = 4)
    openType(engine, 0, 'FAILLITE', t);
    openType(engine, 1, 'FAILLITE', t);
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.endReason).toBe('double_elimination');
    expect(engine.state.bank).toBe(6000); // reste en banque → scores au pro-rata inchangés
    expect(findRescue(engine)).toBeUndefined();
  });

  test('tout banquer à deux → double FONTE au départ de manche → sauvetage immédiat', () => {
    const { engine, now } = started(cfg());
    openType(engine, 0, 'CONTRAT', now);
    engine.stop(0, now);
    openType(engine, 1, 'CONTRAT', now);
    engine.stop(1, now);
    // Chacun met TOUT en banque (adjustPending plafonne au disponible).
    passInterlude(engine, now, [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]);
    // Entrés à 0 → éliminés par la fonte au départ de T2 → la banque les sauve aussitôt.
    const rescue = findRescue(engine);
    expect(rescue).toBeDefined();
    expect(rescue!.round).toBe(1);
    expect(rescue!.bankBefore).toBeGreaterThan(0);
    expect(engine.state.phase).toBe('ROUND_END');
    expect(engine.state.round).toBe(1);
    expect(engine.state.bank).toBe(0);
    expect(engine.state.players[0].treasury).toBeCloseTo(rescue!.amountEach);
    expect(engine.state.players[1].treasury).toBeCloseTo(rescue!.amountEach);
  });

  test('après un sauvetage, une nouvelle faillite générale sans épargne termine la partie', () => {
    const { engine, now } = started(cfg());

    // T1 (round 0) : chacun ouvre un contrat, stoppe, puis met 3 000 € en banque.
    openType(engine, 0, 'CONTRAT', now);
    engine.stop(0, now);
    openType(engine, 1, 'CONTRAT', now);
    engine.stop(1, now);
    let t = passInterlude(engine, now, [3000, 3000]);
    expect(engine.state.bank).toBe(6000);
    expect(engine.state.round).toBe(1);

    // T2 (round 1) : double faillite → sauvetage.
    openType(engine, 0, 'FAILLITE', t);
    openType(engine, 1, 'FAILLITE', t);
    expect(engine.state.phase).toBe('ROUND_END');
    expect(engine.state.bank).toBe(0);
    expect(findRescue(engine)).toMatchObject({ round: 1, bankBefore: 6000, amountEach: 3000 });

    // Valider le panneau et passer au trimestre suivant.
    engine.setReady(0, t);
    engine.setReady(1, t);
    t = t + engine.cfg.COUNTDOWN_SECONDS * 1000;
    engine.tick(t);
    expect(engine.state.round).toBe(2); // T3 (round 2)

    // T3 (round 2) : nouvelles faillites sans épargne en banque.
    openType(engine, 0, 'FAILLITE', t);
    openType(engine, 1, 'FAILLITE', t);

    // Fin de partie sans sauvetage cette fois.
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.endReason).toBe('double_elimination');
    expect(engine.events.filter((e) => e.t === 'bank_rescue')).toHaveLength(1);
  });
});
