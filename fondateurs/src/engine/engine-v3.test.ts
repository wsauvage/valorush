// Tests moteur — avenant v3, lot 1 : structure 4 trimestres, grille 16, MULT_CURVE.
// Sémantique du multiplicateur : le rang n'avance que sur les Contrats (conforme à
// l'oracle sim_v3_full.py qui a validé l'équilibrage — pas au sens large du §3).

import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { GameEngine } from './engine';

/** Démarre une partie et amène le moteur au début de la manche 0 (t = fin du countdown). */
function startedEngine(cfg: GameConfig, seed = 42): { engine: GameEngine; now: number } {
  const engine = new GameEngine(cfg, seed, ['A', 'B']);
  engine.startGame(0);
  const now = cfg.COUNTDOWN_SECONDS * 1000;
  engine.tick(now);
  return { engine, now };
}

/** Ouvre la prochaine enveloppe du type demandé (les taps au même `now` → fonte nulle). */
function openNext(engine: GameEngine, type: string, now: number): void {
  const p = engine.state.players[0];
  const idx = p.grid.findIndex((c) => !c.opened && c.type === type);
  expect(idx).toBeGreaterThanOrEqual(0);
  engine.openEnvelope(0, idx, now);
}

/** Config de test : que des Contrats, pas de fonte — pour isoler la courbe de gain. */
function allContractsConfig(over: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    MELT_PER_SECOND: [0, 0, 0, 0],
    FAILLITE_PER_ROUND: [0, 0, 0, 0],
    URSSAF_PER_ROUND: [0, 0, 0, 0],
    MYSTERY_PER_ROUND: [0, 0, 0, 0],
    ...over,
  };
}

describe('config v3 (§13)', () => {
  test('structure : 4 trimestres, 16 enveloppes en 4×4', () => {
    expect(DEFAULT_CONFIG.ROUNDS).toBe(4);
    expect(DEFAULT_CONFIG.ENVELOPES).toBe(16);
    expect(DEFAULT_CONFIG.GRID_ROWS).toBe(4);
    expect(DEFAULT_CONFIG.GRID_COLS).toBe(4);
    expect(DEFAULT_CONFIG.MELT_PER_SECOND).toEqual([250, 400, 550, 700]);
    expect(DEFAULT_CONFIG.FAILLITE_PER_ROUND).toEqual([1, 1, 1, 1]);
    expect(DEFAULT_CONFIG.URSSAF_PER_ROUND).toEqual([1, 2, 2, 3]);
    expect(DEFAULT_CONFIG.MYSTERY_PER_ROUND).toEqual([1, 1, 1, 1]);
  });

  test('courbe de multiplicateurs du §13, 16 valeurs', () => {
    expect(DEFAULT_CONFIG.MULT_CURVE).toEqual([
      1.5, 2, 3, 5, 8, 12, 20, 30, 50, 80, 120, 200, 300, 500, 800, 1200,
    ]);
  });
});

describe('grille (§2)', () => {
  test('composition manche 1 : 1 Faillite, 1 URSSAF, 1 Mystère, 13 Contrats', () => {
    const { engine } = startedEngine(DEFAULT_CONFIG);
    const grid = engine.state.players[0].grid;
    expect(grid).toHaveLength(16);
    const count = (t: string) => grid.filter((c) => c.type === t).length;
    expect(count('FAILLITE')).toBe(1);
    expect(count('URSSAF')).toBe(1);
    expect(count('MYSTERE')).toBe(1);
    expect(count('CONTRAT')).toBe(13);
  });

  test('composition manche 4 : 3 URSSAF (densité croissante §13)', () => {
    const cfg = allContractsConfig({
      FAILLITE_PER_ROUND: DEFAULT_CONFIG.FAILLITE_PER_ROUND,
      URSSAF_PER_ROUND: DEFAULT_CONFIG.URSSAF_PER_ROUND,
      MYSTERY_PER_ROUND: DEFAULT_CONFIG.MYSTERY_PER_ROUND,
    });
    const { engine, now } = startedEngine(cfg);
    // Traverse les manches 1→3 : chacun stoppe après une ouverture, personne ne meurt.
    for (let r = 0; r < 3; r++) {
      for (const p of engine.state.players) {
        const idx = p.grid.findIndex((c) => !c.opened && c.type === 'CONTRAT');
        engine.openEnvelope(p.id, idx, now);
        engine.stop(p.id, now);
      }
      engine.setReady(0, now);
      engine.setReady(1, now);
      engine.tick(now + (r + 1) * cfg.COUNTDOWN_SECONDS * 1000);
    }
    expect(engine.state.round).toBe(3);
    const grid = engine.state.players[0].grid;
    expect(grid.filter((c) => c.type === 'URSSAF')).toHaveLength(3);
  });
});

describe('multiplicateur croissant (§3)', () => {
  test('les Contrats successifs appliquent la courbe : ×1,5 puis ×2 puis ×3', () => {
    const { engine, now } = startedEngine(allContractsConfig());
    const p = engine.state.players[0];
    const start = p.treasury;
    openNext(engine, 'CONTRAT', now);
    expect(p.treasury).toBeCloseTo(start * 1.5);
    openNext(engine, 'CONTRAT', now);
    expect(p.treasury).toBeCloseTo(start * 1.5 * 2);
    openNext(engine, 'CONTRAT', now);
    expect(p.treasury).toBeCloseTo(start * 1.5 * 2 * 3);
  });

  test('une URSSAF ne fait pas avancer le rang (sémantique oracle)', () => {
    const cfg = allContractsConfig({ URSSAF_PER_ROUND: [1, 1, 1, 1] });
    const { engine, now } = startedEngine(cfg);
    const p = engine.state.players[0];
    const start = p.treasury;
    openNext(engine, 'CONTRAT', now); // rang 1 : ×1,5
    openNext(engine, 'URSSAF', now); // ×0,5 — rang inchangé
    openNext(engine, 'CONTRAT', now); // rang 2 : ×2
    expect(p.treasury).toBeCloseTo(start * 1.5 * 0.5 * 2);
  });

  test('au-delà de la courbe : clamp sur la dernière valeur', () => {
    const cfg = allContractsConfig({ MULT_CURVE: [1.5, 2] });
    const { engine, now } = startedEngine(cfg);
    const p = engine.state.players[0];
    const start = p.treasury;
    openNext(engine, 'CONTRAT', now);
    openNext(engine, 'CONTRAT', now);
    openNext(engine, 'CONTRAT', now); // courbe épuisée → reste ×2
    expect(p.treasury).toBeCloseTo(start * 1.5 * 2 * 2);
  });

  test('le rang repart à 1 à chaque manche', () => {
    const { engine, now } = startedEngine(allContractsConfig());
    for (const p of engine.state.players) {
      const idx = p.grid.findIndex((c) => !c.opened && c.type === 'CONTRAT');
      engine.openEnvelope(p.id, idx, now);
      engine.stop(p.id, now);
    }
    engine.setReady(0, now);
    engine.setReady(1, now);
    const t2 = now + engine.cfg.COUNTDOWN_SECONDS * 1000;
    engine.tick(t2);
    expect(engine.state.round).toBe(1);
    const p = engine.state.players[0];
    const entry = p.treasury;
    openNext(engine, 'CONTRAT', t2);
    expect(p.treasury).toBeCloseTo(entry * 1.5); // et non ×2
  });

  test("l'événement open loggue le multiplicateur appliqué", () => {
    const { engine, now } = startedEngine(allContractsConfig());
    openNext(engine, 'CONTRAT', now);
    openNext(engine, 'CONTRAT', now);
    const opens = engine.events.filter((e) => e.t === 'open');
    expect(opens.map((e) => (e.t === 'open' ? e.mult : 0))).toEqual([1.5, 2]);
  });
});

describe('structure 4 trimestres (§1)', () => {
  test('3 phases d’allocation puis GAME_OVER après la 4ᵉ manche', () => {
    const { engine, now } = startedEngine(allContractsConfig());
    let allocations = 0;
    let t = now;
    for (let r = 0; r < 4; r++) {
      for (const p of engine.state.players) {
        const idx = p.grid.findIndex((c) => !c.opened);
        engine.openEnvelope(p.id, idx, t);
        engine.stop(p.id, t);
      }
      if (engine.state.phase === 'ROUND_END') {
        allocations += 1;
        engine.setReady(0, t);
        engine.setReady(1, t);
        t += engine.cfg.COUNTDOWN_SECONDS * 1000;
        engine.tick(t);
      }
    }
    expect(allocations).toBe(3);
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.endReason).toBe('completed');
  });
});
