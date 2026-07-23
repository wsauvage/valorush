import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../engine/config';
import type { GameEvent, GameLog, PlayerId } from '../engine/types';
import { DEFAULT_PROFILE_TUNING } from './tuning';
import { extractMetrics } from './metrics';

export function makeLog(events: GameEvent[]): GameLog {
  return {
    version: 1,
    seed: 42,
    startedAtEpochMs: 1_753_000_000_000,
    config: DEFAULT_CONFIG,
    names: ['ALICE', 'BOB'],
    events,
  };
}

export const roundStart = (round: number): GameEvent => ({
  t: 'round_start', ts: 0, round, entries: [10000, 10000],
});
export const roundEnd = (round: number, treasuries: [number, number]): GameEvent => ({
  t: 'round_end', ts: 0, round, treasuries, bank: 0,
});
export const open = (
  player: PlayerId, round: number,
  o: Partial<Extract<GameEvent, { t: 'open' }>> = {},
): GameEvent => ({
  t: 'open', ts: 0, round, player, index: 0, type: 'CONTRAT', mult: 1,
  treasuryBefore: 10000, treasuryAfter: 12000, latencyMs: 1000,
  mysteryAvailableNotChosen: false, afterSetback: false, opensSoFarThisRound: 1,
  ...o,
});
export const stop = (
  player: PlayerId, round: number,
  o: Partial<Extract<GameEvent, { t: 'stop' }>> = {},
): GameEvent => ({
  t: 'stop', ts: 0, round, player, opens: 3, treasury: 10000,
  latencyMs: 1000, forced: false, afterSetback: false, ...o,
});
export const ready = (player: PlayerId, round: number, order: 1 | 2 = 1): GameEvent => ({
  t: 'ready', ts: 0, round, player, order,
});

const T = DEFAULT_PROFILE_TUNING;

describe('extractMetrics — décision', () => {
  it('noveltyRatio = Mystères choisies / occasions', () => {
    const events = [
      roundStart(0),
      open(0, 0, { type: 'MYSTERE' }),                          // occasion, choisie
      open(0, 0, { mysteryAvailableNotChosen: true }),          // occasion, pas choisie
      open(0, 0),                                                // pas d'occasion
      roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).noveltyRatio).toBeCloseTo(0.5);
  });

  it('noveltyRatio est null sans occasion', () => {
    const events = [roundStart(0), open(0, 0), roundEnd(0, [10000, 10000])];
    expect(extractMetrics(makeLog(events), 0, T).noveltyRatio).toBeNull();
  });

  it('riskPush = ouvertures moyennes par manche jouée', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
      roundStart(1), open(0, 1), open(0, 1), open(0, 1), open(0, 1), stop(0, 1),
      roundEnd(1, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).riskPush).toBeCloseTo(3); // (2+4)/2
  });

  it('riskPush corrige les manches sous bonus Rolex/Séminaire (× 1+SHOP_BONUS_PCT)', () => {
    const shopBuy: GameEvent = {
      t: 'shop_buy', ts: 0, round: 0, player: 1, item: 'seminaire', price: 1000, beneficiary: 0,
    };
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]), shopBuy,
      roundStart(1), open(0, 1), open(0, 1), stop(0, 1), roundEnd(1, [10000, 10000]),
    ];
    // manche 0 : 2 ; manche 1 sous bonus : 2 × 1.15 = 2.3 → moyenne 2.15
    expect(extractMetrics(makeLog(events), 0, T).riskPush).toBeCloseTo(2.15);
  });

  it('latencyMedian et latencyVariance depuis les latences open/stop', () => {
    const events = [
      roundStart(0),
      open(0, 0, { latencyMs: 1000 }), open(0, 0, { latencyMs: 2000 }),
      open(0, 0, { latencyMs: 2000 }), open(0, 0, { latencyMs: 3000 }),
      stop(0, 0, { latencyMs: 2000 }),
      roundEnd(0, [10000, 10000]),
    ];
    const m = extractMetrics(makeLog(events), 0, T);
    expect(m.latencyMedian).toBe(2000);
    expect(m.latencyVariance).toBeCloseTo(Math.sqrt(400000) / 2000); // σ/médiane
  });

  it('latencyVariance est null sous 4 latences', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).latencyVariance).toBeNull();
  });

  it('lossReaction = part de CONTINUER parmi les décisions après revers', () => {
    const events = [
      roundStart(0),
      open(0, 0, { afterSetback: true }),   // a chassé
      open(0, 0, { afterSetback: true }),   // a chassé
      stop(0, 0, { afterSetback: true }),   // a coupé
      roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).lossReaction).toBeCloseTo(2 / 3);
  });

  it('lossReaction est null sans revers, un stop forcé ne compte pas', () => {
    const events = [
      roundStart(0), open(0, 0), stop(0, 0, { afterSetback: true, forced: true }),
      roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).lossReaction).toBeNull();
  });

  it('pressureDelta = |moyenne T3-T4 − T1|', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
      roundStart(1), open(0, 1), stop(0, 1), roundEnd(1, [10000, 10000]),
      roundStart(2), ...Array.from({ length: 5 }, () => open(0, 2)), stop(0, 2),
      roundEnd(2, [10000, 10000]),
      roundStart(3), ...Array.from({ length: 7 }, () => open(0, 3)), stop(0, 3),
      roundEnd(3, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).pressureDelta).toBeCloseTo(4); // |6 − 2|
  });

  it('pressureDelta est null si T1 ou T3-T4 non jouées', () => {
    const events = [
      roundStart(0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
      roundStart(1), open(0, 1), stop(0, 1), roundEnd(1, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).pressureDelta).toBeNull();
  });

  it('betConsistency = écart type des ouvertures par manche (null sous 2 manches)', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000]),
      roundStart(1), ...Array.from({ length: 4 }, () => open(0, 1)), stop(0, 1),
      roundEnd(1, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).betConsistency).toBeCloseTo(1); // σ de [2,4]
    const one = [roundStart(0), open(0, 0), stop(0, 0), roundEnd(0, [10000, 10000])];
    expect(extractMetrics(makeLog(one), 0, T).betConsistency).toBeNull();
  });

  it('les métriques sont par joueur', () => {
    const events = [
      roundStart(0), open(0, 0), open(0, 0), open(1, 0), stop(0, 0), stop(1, 0),
      roundEnd(0, [10000, 10000]),
    ];
    expect(extractMetrics(makeLog(events), 1, T).riskPush).toBeCloseTo(1);
  });
});

const transfer = (
  player: PlayerId, round: number, kind: 'bank' | 'give', amount: number,
  o: Partial<Extract<GameEvent, { t: 'transfer' }>> = {},
): GameEvent => ({
  t: 'transfer', ts: 0, round, player, kind, amount,
  revives: false, actionOrder: 1, cancellations: 0, ...o,
});
const eventChoice = (
  player: PlayerId, round: number, choice: 'accept' | 'negotiate' | 'refuse',
  treasuryAfter = 10000,
): GameEvent => ({
  t: 'event_choice', ts: 0, round, player, eventKey: 'tva', demandPct: 0.12,
  choice, lossPct: 0, treasuryBefore: 10000, treasuryAfter, latencyMs: 1000,
});
const shopBuy = (
  player: PlayerId, round: number,
  item: 'rolex' | 'seminaire' | 'assurance' | 'garantie',
): GameEvent => ({
  t: 'shop_buy', ts: 0, round, player, item, price: 1000,
  beneficiary: item === 'seminaire' || item === 'garantie' ? ((1 - player) as PlayerId) : player,
});

describe('extractMetrics — allocation', () => {
  const panel = (round: number, treasuries: [number, number], between: GameEvent[]): GameEvent[] => [
    roundStart(round), open(0, round), stop(0, round), stop(1, round),
    roundEnd(round, treasuries), ...between, ready(0, round, 1), ready(1, round, 2),
  ];

  it('assertiveness : négocier 1, refuser 0.5, accepter 0', () => {
    const events = [
      ...panel(0, [10000, 10000], [eventChoice(0, 0, 'negotiate')]),
      ...panel(1, [10000, 10000], [eventChoice(0, 1, 'accept')]),
      ...panel(2, [10000, 10000], [eventChoice(0, 2, 'refuse')]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).assertiveness).toBeCloseTo(0.5);
  });

  it('giveRatio : don rapporté au don égalisateur, plafonné', () => {
    // moi 20000, lui 10000 → référence 5000 ; je donne 2500 → 0.5
    const events = panel(0, [20000, 10000], [transfer(0, 0, 'give', 2500)]);
    expect(extractMetrics(makeLog(events), 0, T).giveRatio).toBeCloseTo(0.5);
    // je donne 8000 (> référence) → plafonné à 1
    const cap = panel(0, [20000, 10000], [transfer(0, 0, 'give', 8000)]);
    expect(extractMetrics(makeLog(cap), 0, T).giveRatio).toBeCloseTo(1);
  });

  it('giveRatio : la réanimation pèse double', () => {
    const events = [
      // panneau 1 : associé à 0 (réanimation), je donne la référence entière → 1, poids 2
      ...panel(0, [20000, 0], [transfer(0, 0, 'give', 10000, { revives: true })]),
      // panneau 2 : occasion normale, je ne donne rien → 0, poids 1
      ...panel(1, [20000, 10000], []),
    ];
    expect(extractMetrics(makeLog(events), 0, T).giveRatio).toBeCloseTo(2 / 3);
  });

  it('giveRatio : null sans occasion (jamais le plus riche)', () => {
    const events = panel(0, [10000, 20000], []);
    expect(extractMetrics(makeLog(events), 0, T).giveRatio).toBeNull();
  });

  it('bankRatio : banqué / trésoreries disponibles aux panneaux', () => {
    const events = [
      ...panel(0, [10000, 10000], [transfer(0, 0, 'bank', 4000)]),
      ...panel(1, [20000, 10000], [transfer(0, 1, 'bank', 5000)]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).bankRatio).toBeCloseTo(9000 / 30000);
  });

  it('la trésorerie au panneau tient compte de la perte du coup dur', () => {
    const events = panel(0, [10000, 10000], [
      eventChoice(0, 0, 'accept', 8000),
      transfer(0, 0, 'bank', 4000),
    ]);
    expect(extractMetrics(makeLog(events), 0, T).bankRatio).toBeCloseTo(4000 / 8000);
  });

  it('shopSafety : filet 1, bonus 0, rien 0.5 ; shopMirror sur les achats seuls', () => {
    const events = [
      ...panel(0, [10000, 10000], [shopBuy(0, 0, 'garantie')]),
      ...panel(1, [10000, 10000], [shopBuy(0, 1, 'rolex')]),
      ...panel(2, [10000, 10000], []),
    ];
    const m = extractMetrics(makeLog(events), 0, T);
    expect(m.shopSafety).toBeCloseTo((1 + 0 + 0.5) / 3);
    expect(m.shopMirror).toBeCloseTo(0.5); // garantie 1, rolex 0
  });

  it('shopMirror : null sans achat', () => {
    const events = panel(0, [10000, 10000], []);
    expect(extractMetrics(makeLog(events), 0, T).shopMirror).toBeNull();
  });

  it('coopInitiative : part des panneaux où le joueur agit en premier', () => {
    const events = [
      ...panel(0, [10000, 10000], [transfer(0, 0, 'bank', 1000), transfer(1, 0, 'bank', 1000, { actionOrder: 2 })]),
      ...panel(1, [10000, 10000], [transfer(1, 1, 'bank', 1000), transfer(0, 1, 'bank', 1000, { actionOrder: 2 })]),
    ];
    expect(extractMetrics(makeLog(events), 0, T).coopInitiative).toBeCloseTo(0.5);
  });

  it('un joueur éliminé sans réanimation ne compte plus dans les panneaux', () => {
    const eliminated: GameEvent = { t: 'eliminated', ts: 0, round: 0, player: 0, cause: 'FAILLITE' };
    const events = [
      roundStart(0), open(0, 0), eliminated, stop(1, 0),
      roundEnd(0, [0, 10000]), ready(0, 0, 2), ready(1, 0, 1),
    ];
    const m = extractMetrics(makeLog(events), 0, T);
    expect(m.shopSafety).toBeNull();
    expect(m.bankRatio).toBeNull();
    expect(m.coopInitiative).toBeNull();
  });

  it('le panneau après un sauvetage banque compte (joueurs réanimés, trésoreries partagées)', () => {
    // Le moteur émet round_end PUIS bank_rescue : le snapshot du panneau doit
    // être corrigé (vivants, trésorerie = amountEach), sinon l argent du
    // sauvetage banqué gonfle bankRatio (numérateur sans dénominateur).
    const elim = (player: PlayerId): GameEvent => ({ t: 'eliminated', ts: 0, round: 1, player, cause: 'FAILLITE' });
    const rescue: GameEvent = { t: 'bank_rescue', ts: 0, round: 1, bankBefore: 10000, amountEach: 5000 };
    const events = [
      // panneau normal : 10000 disponibles, 4000 banqués
      roundStart(0), open(0, 0), stop(0, 0), stop(1, 0),
      roundEnd(0, [10000, 10000]), transfer(0, 0, 'bank', 4000), ready(0, 0, 1), ready(1, 0, 2),
      // panneau de sauvetage : les deux morts, banque partagée, 2500 rebanqués
      roundStart(1), open(0, 1), elim(0), elim(1),
      roundEnd(1, [0, 0]), rescue, transfer(0, 1, 'bank', 2500), ready(0, 1, 1), ready(1, 1, 2),
    ];
    const m = extractMetrics(makeLog(events), 0, T);
    expect(m.bankRatio).toBeCloseTo((4000 + 2500) / (10000 + 5000));
    expect(m.shopSafety).toBeCloseTo(0.5); // les 2 panneaux comptent, sans achat
  });
});
