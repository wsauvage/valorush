// §9 avenant v3 : événements d'assertivité en fin de T1-T3 (phase EVENT).
// Chaque joueur reçoit le sien ; Accepter = perte sûre (la demande),
// Négocier / Refuser = conséquence aléatoire plafonnée, jamais létale.

import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { GameEngine } from './engine';

function cfg(over: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    MELT_PER_SECOND: [0, 0, 0, 0],
    FAILLITE_PER_ROUND: [0, 0, 0, 0],
    URSSAF_PER_ROUND: [0, 0, 0, 0],
    MYSTERY_PER_ROUND: [0, 0, 0, 0],
    ...over,
  };
}

/** Amène la partie à la fin de la manche courante (1 contrat + STOP chacun). */
function finishRound(engine: GameEngine, now: number): void {
  for (const p of engine.state.players) {
    if (p.status === 'eliminated') continue;
    const idx = p.grid.findIndex((c) => !c.opened);
    engine.openEnvelope(p.id, idx, now);
    engine.stop(p.id, now);
  }
}

function started(c: GameConfig, seed = 11): { engine: GameEngine; now: number } {
  const engine = new GameEngine(c, seed, ['A', 'B']);
  engine.startGame(0);
  const now = c.COUNTDOWN_SECONDS * 1000;
  engine.tick(now);
  return { engine, now };
}

describe('événements d’assertivité (§9)', () => {
  test('config : 5 événements au pool, 3 par partie, plafond 20 %', () => {
    expect(DEFAULT_CONFIG.EVENT_POOL).toHaveLength(5);
    expect(DEFAULT_CONFIG.EVENTS_PER_GAME).toBe(3);
    expect(DEFAULT_CONFIG.EVENT_MAX_CONSEQUENCE_PCT).toBe(0.2);
  });

  test('fin de T1 : phase EVENT, chaque joueur a un événement du pool', () => {
    const { engine, now } = started(cfg());
    finishRound(engine, now);
    expect(engine.state.phase).toBe('EVENT');
    const keys = DEFAULT_CONFIG.EVENT_POOL.map((e) => e.key);
    for (const p of engine.state.players) {
      expect(p.eventKey).not.toBeNull();
      expect(keys).toContain(p.eventKey);
      expect(p.eventAnswered).toBe(false);
    }
  });

  test('Accepter coûte exactement la demande, puis passage à l’allocation', () => {
    const { engine, now } = started(cfg());
    finishRound(engine, now);
    const p0 = engine.state.players[0];
    const demand = engine.cfg.EVENT_POOL.find((e) => e.key === p0.eventKey)!.demandPct;
    const before = p0.treasury;
    engine.answerEvent(0, 'accept', now);
    expect(p0.treasury).toBeCloseTo(before * (1 - demand));
    expect(p0.eventAnswered).toBe(true);
    expect(engine.state.phase).toBe('EVENT'); // l'autre n'a pas répondu
    engine.answerEvent(1, 'accept', now);
    expect(engine.state.phase).toBe('ROUND_END');
  });

  test('Négocier et Refuser : perte bornée [0 ; 20 %], jamais létale', () => {
    for (const choice of ['negotiate', 'refuse'] as const) {
      for (let seed = 1; seed <= 30; seed++) {
        const { engine, now } = started(cfg(), seed);
        finishRound(engine, now);
        const p0 = engine.state.players[0];
        const before = p0.treasury;
        engine.answerEvent(0, choice, now);
        const loss = before - p0.treasury;
        expect(loss).toBeGreaterThanOrEqual(0);
        expect(loss).toBeLessThanOrEqual(before * engine.cfg.EVENT_MAX_CONSEQUENCE_PCT + 1e-9);
        expect(p0.treasury).toBeGreaterThan(0);
      }
    }
  });

  test('3 événements distincts par joueur sur la partie', () => {
    const { engine, now } = started(cfg());
    const seen: string[] = [];
    let t = now;
    for (let r = 0; r < 3; r++) {
      finishRound(engine, t);
      expect(engine.state.phase).toBe('EVENT');
      seen.push(engine.state.players[0].eventKey!);
      engine.answerEvent(0, 'accept', t);
      engine.answerEvent(1, 'accept', t);
      engine.setReady(0, t);
      engine.setReady(1, t);
      t += engine.cfg.COUNTDOWN_SECONDS * 1000;
      engine.tick(t);
    }
    expect(new Set(seen).size).toBe(3);
    // fin de T4 : pas d'événement, la partie se termine
    finishRound(engine, t);
    expect(engine.state.phase).toBe('GAME_OVER');
  });

  test('un joueur éliminé ne reçoit pas d’événement (auto-passé)', () => {
    const c = cfg({ FAILLITE_PER_ROUND: [1, 1, 1, 1] });
    const { engine, now } = started(c);
    const p0 = engine.state.players[0];
    engine.openEnvelope(0, p0.grid.findIndex((x) => x.type === 'FAILLITE'), now);
    expect(p0.status).toBe('eliminated');
    const p1 = engine.state.players[1];
    engine.openEnvelope(1, p1.grid.findIndex((x) => x.type === 'CONTRAT'), now);
    engine.stop(1, now);
    expect(engine.state.phase).toBe('EVENT');
    expect(p0.eventKey).toBeNull();
    expect(p0.eventAnswered).toBe(true);
    engine.answerEvent(1, 'refuse', now);
    expect(engine.state.phase).toBe('ROUND_END');
  });

  test('le choix est loggué avec demande, choix et perte', () => {
    const { engine, now } = started(cfg());
    finishRound(engine, now);
    engine.answerEvent(0, 'accept', now);
    const evt = engine.events.find((e) => e.t === 'event_choice');
    expect(evt).toMatchObject({ player: 0, round: 0, choice: 'accept' });
    if (evt?.t === 'event_choice') {
      expect(evt.demandPct).toBeGreaterThan(0);
      expect(evt.lossPct).toBeCloseTo(evt.demandPct);
      expect(evt.treasuryBefore - evt.treasuryAfter).toBeCloseTo(evt.lossPct * evt.treasuryBefore);
    }
  });
});
