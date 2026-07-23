// Extraction des métriques comportementales §9.2 depuis le GameLog (spec
// ocean-1, 2026-07-23). Post-traitement pur : aucune dépendance moteur/DOM.
// null = « pas d'occasion de mesurer » (le poids se reporte, cf. ocean.ts).

import type { GameEvent, GameLog, PlayerId } from '../engine/types';
import type { MetricKey, ProfileTuning } from './tuning';

export type RawMetrics = Record<MetricKey, number | null>;

type Open = Extract<GameEvent, { t: 'open' }>;
type Stop = Extract<GameEvent, { t: 'stop' }>;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function stddev(xs: number[]): number {
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
}

export function extractMetrics(log: GameLog, player: PlayerId, tuning: ProfileTuning): RawMetrics {
  const opens = log.events.filter((e): e is Open => e.t === 'open' && e.player === player);
  const stops = log.events.filter((e): e is Stop => e.t === 'stop' && e.player === player);

  // --- O : noveltyRatio -----------------------------------------------------
  const noveltyOccasions = opens.filter((e) => e.type === 'MYSTERE' || e.mysteryAvailableNotChosen);
  const noveltyRatio = noveltyOccasions.length
    ? noveltyOccasions.filter((e) => e.type === 'MYSTERE').length / noveltyOccasions.length
    : null;

  // --- manches jouées et ouvertures par manche -----------------------------
  const playedRounds = [...new Set([...opens, ...stops].map((e) => e.round))].sort();
  const opensByRound = new Map<number, number>(
    playedRounds.map((r) => [r, opens.filter((e) => e.round === r).length]),
  );

  // Manches sous bonus Contrats : shop_buy Rolex/Séminaire en manche r au
  // bénéfice du joueur → effet en manche r+1 (avenant §10, note de scoring).
  const bonusRounds = new Set(
    log.events
      .filter(
        (e): e is Extract<GameEvent, { t: 'shop_buy' }> =>
          e.t === 'shop_buy' &&
          e.beneficiary === player &&
          (e.item === 'rolex' || e.item === 'seminaire'),
      )
      .map((e) => e.round + 1),
  );
  const bonusFactor = 1 + log.config.SHOP_BONUS_PCT;
  const adjustedOpens = playedRounds.map((r) => {
    const n = opensByRound.get(r) ?? 0;
    return bonusRounds.has(r) ? n * bonusFactor : n;
  });
  const riskPush = playedRounds.length
    ? adjustedOpens.reduce((a, b) => a + b, 0) / playedRounds.length
    : null;

  // --- C : latences et régularité ------------------------------------------
  const latencies = [...opens, ...stops].map((e) => e.latencyMs);
  const latencyMedian = latencies.length ? median(latencies) : null;
  const latencyVariance =
    latencies.length >= 4 && median(latencies) > 0 ? stddev(latencies) / median(latencies) : null;
  const rawOpensPerRound = playedRounds.map((r) => opensByRound.get(r) ?? 0);
  const betConsistency = playedRounds.length >= 2 ? stddev(rawOpensPerRound) : null;

  // --- N : réaction au revers, tenue sous pression --------------------------
  const chases = opens.filter((e) => e.afterSetback).length;
  const cuts = stops.filter((e) => e.afterSetback && !e.forced).length;
  const lossReaction = chases + cuts > 0 ? chases / (chases + cuts) : null;

  const calm = opensByRound.get(0);
  const lateRounds = [2, 3].filter((r) => opensByRound.has(r));
  const pressureDelta =
    calm !== undefined && lateRounds.length
      ? Math.abs(
          lateRounds.reduce((a, r) => a + (opensByRound.get(r) ?? 0), 0) / lateRounds.length - calm,
        )
      : null;

  // --- reconstruction des panneaux d'allocation ----------------------------
  interface Panel {
    round: number;
    alive: [boolean, boolean];
    treasuries: [number, number];
    given: number;          // dons du joueur étudié
    gaveRevive: boolean;
    firstMover: PlayerId | null;
    shopItem: Extract<GameEvent, { t: 'shop_buy' }>['item'] | null;
  }
  const panels: Panel[] = [];
  const alive: [boolean, boolean] = [true, true];
  let current: Panel | null = null;
  let currentValid = false;

  const closeCurrent = (): void => {
    if (current && currentValid) panels.push(current);
    current = null;
    currentValid = false;
  };

  for (const e of log.events) {
    switch (e.t) {
      case 'eliminated':
        alive[e.player] = false;
        break;
      case 'shop_save':
        alive[e.player] = true;
        break;
      case 'bank_rescue':
        alive[0] = true;
        alive[1] = true;
        // Le moteur émet round_end AVANT bank_rescue : le panneau déjà
        // ouvert a snapshoté deux joueurs morts à 0 — on le corrige, sinon
        // l'argent du sauvetage banqué au panneau gonfle bankRatio.
        if (current && e.round === current.round) {
          current.alive = [true, true];
          current.treasuries = [e.amountEach, e.amountEach];
        }
        break;
      case 'round_end':
        closeCurrent();
        current = {
          round: e.round,
          alive: [alive[0], alive[1]],
          treasuries: [e.treasuries[0], e.treasuries[1]],
          given: 0,
          gaveRevive: false,
          firstMover: null,
          shopItem: null,
        };
        break;
      case 'event_choice':
        if (current && e.round === current.round) current.treasuries[e.player] = e.treasuryAfter;
        break;
      case 'transfer':
        if (current && e.round === current.round) {
          currentValid = true;
          if (current.firstMover === null) current.firstMover = e.player;
          if (e.player === player && e.kind === 'give') {
            current.given += e.amount;
            if (e.revives) current.gaveRevive = true;
          }
          if (e.revives) alive[(1 - e.player) as PlayerId] = true;
        }
        break;
      case 'shop_buy':
        if (current && e.round === current.round) {
          currentValid = true;
          if (current.firstMover === null) current.firstMover = e.player;
          if (e.player === player) current.shopItem = e.item;
        }
        break;
      case 'ready':
        if (current && e.round === current.round) {
          currentValid = true;
          if (current.firstMover === null) current.firstMover = e.player;
        }
        break;
      default:
        break;
    }
  }
  closeCurrent();

  const partner = (1 - player) as PlayerId;
  const alivePanels = panels.filter((p) => p.alive[player]);
  const bothAlive = panels.filter((p) => p.alive[0] && p.alive[1]);

  // --- E : assertivité et initiative ---------------------------------------
  const choices = log.events.filter(
    (e): e is Extract<GameEvent, { t: 'event_choice' }> => e.t === 'event_choice' && e.player === player,
  );
  const CHOICE_SCORE = { negotiate: 1, refuse: 0.5, accept: 0 } as const;
  const assertiveness = choices.length
    ? choices.reduce((a, e) => a + CHOICE_SCORE[e.choice], 0) / choices.length
    : null;

  const coopInitiative = bothAlive.length
    ? bothAlive.filter((p) => p.firstMover === player).length / bothAlive.length
    : null;

  // --- C : épargne et boutique ---------------------------------------------
  const bankTotal = log.events
    .filter(
      (e): e is Extract<GameEvent, { t: 'transfer' }> =>
        e.t === 'transfer' && e.player === player && e.kind === 'bank',
    )
    .reduce((a, e) => a + e.amount, 0);
  const availTotal = alivePanels.reduce((a, p) => a + Math.max(0, p.treasuries[player]), 0);
  const bankRatio = availTotal > 0 ? bankTotal / availTotal : null;

  const shopSafety = alivePanels.length
    ? alivePanels.reduce((a, p) => {
        if (p.shopItem === null) return a + 0.5;
        return a + (p.shopItem === 'assurance' || p.shopItem === 'garantie' ? 1 : 0);
      }, 0) / alivePanels.length
    : null;

  const purchases = alivePanels.filter((p) => p.shopItem !== null);
  const shopMirror = purchases.length
    ? purchases.reduce(
        (a, p) => a + (p.shopItem === 'seminaire' || p.shopItem === 'garantie' ? 1 : 0),
        0,
      ) / purchases.length
    : null;

  // --- A : don égalisateur --------------------------------------------------
  let giveWeighted = 0;
  let giveWeightSum = 0;
  for (const p of alivePanels) {
    const myT = p.treasuries[player];
    const partnerT = p.alive[partner] ? p.treasuries[partner] : 0;
    const gap = myT - partnerT;
    if (myT <= 0 || gap <= tuning.giveSignificantPct * myT) continue;
    const reference = gap / 2;
    const ratio = Math.min(1, p.given / reference);
    const weight = p.gaveRevive || partnerT === 0 ? tuning.reviveWeight : 1;
    giveWeighted += ratio * weight;
    giveWeightSum += weight;
  }
  const giveRatio = giveWeightSum > 0 ? giveWeighted / giveWeightSum : null;

  return {
    noveltyRatio,
    riskPush,
    latencyMedian,
    latencyVariance,
    betConsistency,
    lossReaction,
    pressureDelta,
    bankRatio,
    giveRatio,
    shopSafety,
    shopMirror,
    assertiveness,
    coopInitiative,
  };
}
