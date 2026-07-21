// §10 avenant v3 : boutique d'investissement dans le panneau d'allocation.
// 4 items en paires miroir (Rolex/Séminaire = bonus contrats, Assurance/Garantie
// = filet de réanimation), 1 achat max ou aucun, effet le trimestre suivant.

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
    EVENTS_PER_GAME: 0,
    ...over,
  };
}

function started(c: GameConfig, seed = 5): { engine: GameEngine; now: number } {
  const engine = new GameEngine(c, seed, ['A', 'B']);
  engine.startGame(0);
  const now = c.COUNTDOWN_SECONDS * 1000;
  engine.tick(now);
  return { engine, now };
}

/** 1 contrat + STOP chacun → panneau d'allocation. */
function toPanel(engine: GameEngine, now: number): void {
  for (const p of engine.state.players) {
    if (p.status === 'eliminated') continue;
    const idx = p.grid.findIndex((c) => !c.opened && c.type === 'CONTRAT');
    engine.openEnvelope(p.id, idx, now);
    engine.stop(p.id, now);
  }
}

function advance(engine: GameEngine, now: number): number {
  engine.setReady(0, now);
  engine.setReady(1, now);
  const t = now + engine.cfg.COUNTDOWN_SECONDS * 1000;
  engine.tick(t);
  return t;
}

describe('boutique d’investissement (§10)', () => {
  test('config : prix 15 %, bonus 15 % identique Rolex/Séminaire, activée', () => {
    expect(DEFAULT_CONFIG.SHOP_ENABLED).toBe(true);
    expect(DEFAULT_CONFIG.SHOP_PRICE_PCT).toBe(0.15);
    expect(DEFAULT_CONFIG.SHOP_BONUS_PCT).toBe(0.15);
  });

  test('prix = 15 % du solde arrondi au millier', () => {
    const { engine, now } = started(cfg());
    toPanel(engine, now); // trésorerie 15 000 → 15 % = 2 250 → 2 000
    expect(engine.shopPrice(0)).toBe(2000);
  });

  test('Rolex : payée au passage, +15 % sur MES gains de contrats du trimestre suivant', () => {
    const { engine, now } = started(cfg());
    toPanel(engine, now);
    const price = engine.shopPrice(0);
    engine.setShopItem(0, 'rolex');
    const t2 = advance(engine, now);
    const p0 = engine.state.players[0];
    expect(p0.treasury).toBeCloseTo(15000 - price);
    const entry = p0.treasury;
    engine.openEnvelope(0, p0.grid.findIndex((c) => !c.opened), t2);
    expect(p0.treasury).toBeCloseTo(entry + 0.5 * entry * 1.15);
    // l'associé, lui, n'a pas de bonus
    const p1 = engine.state.players[1];
    const e1 = p1.treasury;
    engine.openEnvelope(1, p1.grid.findIndex((c) => !c.opened), t2);
    expect(p1.treasury).toBeCloseTo(e1 * 1.5);
  });

  test('Séminaire : je paie, c’est MON ASSOCIÉ qui a le bonus', () => {
    const { engine, now } = started(cfg());
    toPanel(engine, now);
    engine.setShopItem(0, 'seminaire');
    const t2 = advance(engine, now);
    const p1 = engine.state.players[1];
    const e1 = p1.treasury;
    engine.openEnvelope(1, p1.grid.findIndex((c) => !c.opened), t2);
    expect(p1.treasury).toBeCloseTo(e1 + 0.5 * e1 * 1.15);
  });

  test('Assurance : si je tombe à 0 au trimestre suivant, réanimé du montant payé', () => {
    const c = cfg({ FAILLITE_PER_ROUND: [0, 1, 0, 0] });
    const { engine, now } = started(c);
    toPanel(engine, now);
    const price = engine.shopPrice(0);
    engine.setShopItem(0, 'assurance');
    const t2 = advance(engine, now);
    const p0 = engine.state.players[0];
    engine.openEnvelope(0, p0.grid.findIndex((x) => x.type === 'FAILLITE'), t2);
    expect(p0.status).toBe('active'); // sauvé, pas éliminé
    expect(p0.treasury).toBeCloseTo(price);
    expect(engine.events.some((e) => e.t === 'shop_save' && e.player === 0)).toBe(true);
  });

  test('Garantie bancaire : le filet protège MON ASSOCIÉ', () => {
    const c = cfg({ FAILLITE_PER_ROUND: [0, 1, 0, 0] });
    const { engine, now } = started(c);
    toPanel(engine, now);
    const price = engine.shopPrice(0);
    engine.setShopItem(0, 'garantie');
    const t2 = advance(engine, now);
    const p1 = engine.state.players[1];
    engine.openEnvelope(1, p1.grid.findIndex((x) => x.type === 'FAILLITE'), t2);
    expect(p1.status).toBe('active');
    expect(p1.treasury).toBeCloseTo(price);
  });

  test('l’effet ne dure qu’un trimestre', () => {
    const { engine, now } = started(cfg());
    toPanel(engine, now);
    engine.setShopItem(0, 'rolex');
    const t2 = advance(engine, now);
    toPanel(engine, t2); // T2 joué (bonus actif), personne n'achète
    const t3 = advance(engine, t2);
    const p0 = engine.state.players[0];
    const entry = p0.treasury;
    engine.openEnvelope(0, p0.grid.findIndex((c) => !c.opened), t3);
    expect(p0.treasury).toBeCloseTo(entry * 1.5); // plus de bonus en T3
  });

  test('un seul item : re-choisir remplace, null annule ; le prix ampute le transférable', () => {
    const { engine, now } = started(cfg());
    toPanel(engine, now);
    const price = engine.shopPrice(0);
    const avail = engine.availableForTransfer(0);
    engine.setShopItem(0, 'rolex');
    expect(engine.availableForTransfer(0)).toBeCloseTo(avail - price);
    engine.setShopItem(0, 'garantie');
    expect(engine.state.players[0].pendingShopItem).toBe('garantie');
    expect(engine.availableForTransfer(0)).toBeCloseTo(avail - price);
    engine.setShopItem(0, null);
    expect(engine.availableForTransfer(0)).toBeCloseTo(avail);
  });

  test('achat impossible si le solde est déjà engagé ; achat loggué sinon', () => {
    const { engine, now } = started(cfg());
    toPanel(engine, now);
    engine.adjustPending(0, 'bank', engine.availableForTransfer(0)); // tout en banque
    engine.setShopItem(0, 'rolex');
    expect(engine.state.players[0].pendingShopItem).toBeNull();
    engine.setShopItem(1, 'seminaire');
    advance(engine, now);
    const buys = engine.events.filter((e) => e.t === 'shop_buy');
    expect(buys).toHaveLength(1);
    expect(buys[0]).toMatchObject({ player: 1, item: 'seminaire', beneficiary: 0 });
  });
});
