// Harnais de simulation §12 — rejoue N parties avec des bots archétypaux en
// utilisant EXACTEMENT le moteur du jeu (pas de réimplémentation divergente).
// Oracle de comparaison : sim_v3b_entry_mult.py (multiplicateur sur l'entrée de
// trimestre ; couches v3 non simulées ici — lots 2-4).
//
// Usage : npm run sim [-- N]

import { DEFAULT_CONFIG } from '../src/engine/config';
import { GameEngine } from '../src/engine/engine';

// (enveloppes visées par manche, probabilité de couper ses pertes après une URSSAF).
// La survie ne dépend que du nombre d'ouvertures (Faillite fixe 1/16) : c'est le
// bon invariant comportemental depuis la sémantique « entrée de trimestre ».
const STRATS: Record<string, [number, number]> = {
  prudent: [2, 0.8],
  equilibre: [4, 0.5],
  offensif: [6, 0.25],
  'casse-cou': [9, 0.1],
};

/** Cadence de décision des bots : 1 s par décision (même hypothèse que l'oracle Python). */
const DECISION_MS = 1000;

interface PlayerOutcome {
  alive: boolean;
  deadRound: number | null;
  cause: string | null;
  score: number;
}

function playGame(opensTarget: number, cut: number, seed: number): [PlayerOutcome, PlayerOutcome] {
  const engine = new GameEngine(DEFAULT_CONFIG, seed, ['A', 'B']);
  let t = 0;
  engine.startGame(t);
  const rand = (): number => Math.random();

  // garde-fou : une partie ne dure jamais plus de quelques minutes simulées
  const T_MAX = 10 * 60 * 1000;

  while (engine.state.phase !== 'GAME_OVER' && t < T_MAX) {
    t += DECISION_MS;
    engine.tick(t);
    const s = engine.state;

    if (s.phase === 'ROUND') {
      for (const p of s.players) {
        if (p.status !== 'active') continue;
        // après un revers : couper ses pertes avec probabilité `cut`
        if (p.afterSetback && p.canStop && rand() < cut) {
          engine.stop(p.id, t);
          continue;
        }
        if (p.opensThisRound >= opensTarget && p.canStop) {
          engine.stop(p.id, t);
          continue;
        }
        const idx = p.grid.findIndex((c) => !c.opened);
        if (idx >= 0) engine.openEnvelope(p.id, idx, t);
      }
    } else if (s.phase === 'EVENT') {
      // §9 : tempérament neutre — choix uniforme parmi les trois réponses
      for (const p of s.players) {
        if (p.eventAnswered || !p.eventKey) continue;
        const choice = (['accept', 'negotiate', 'refuse'] as const)[Math.floor(rand() * 3)];
        engine.answerEvent(p.id, choice, t);
      }
    } else if (s.phase === 'ROUND_END') {
      for (const p of s.players) {
        if (p.ready) continue;
        if (p.status !== 'eliminated') {
          // §10 : achat dans ~50 % des cas, item au hasard (comme l'oracle)
          if (rand() < 0.5) {
            const items = ['rolex', 'seminaire', 'assurance', 'garantie'] as const;
            engine.setShopItem(p.id, items[Math.floor(rand() * 4)]);
          }
          // stratégie de banque de l'oracle Python : garder un tampon, banquer le reste
          // (sur le disponible NET de l'achat boutique, sinon l'achat mange le tampon)
          const nextMelt = DEFAULT_CONFIG.MELT_PER_SECOND[s.round + 1] ?? 0;
          const buffer = nextMelt * 12 + DEFAULT_CONFIG.STARTING_CAPITAL * 0.5;
          const toBank = Math.max(0, engine.availableForTransfer(p.id) - buffer);
          if (toBank > 0) engine.adjustPending(p.id, 'bank', toBank);
        }
        engine.setReady(p.id, t);
      }
      t += DEFAULT_CONFIG.COUNTDOWN_SECONDS * 1000 + 100;
      engine.tick(t);
    }
  }

  return engine.state.players.map((p) => ({
    alive: p.status !== 'eliminated',
    deadRound: p.eliminatedRound,
    cause: p.eliminatedCause,
    score: engine.individualScore(p.id),
  })) as [PlayerOutcome, PlayerOutcome];
}

function quantile(sorted: number[], q: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

const N = Number(process.argv[2] ?? 20000);
console.log(`Harnais §12 — moteur réel, ${N} parties/profil (2 bots identiques par partie)\n`);
console.log(
  'profil'.padEnd(11) +
    'survie%'.padStart(9) +
    'mortM1'.padStart(8) +
    'mortM2'.padStart(8) +
    'mortM3'.padStart(8) +
    'mortM4'.padStart(8) +
    '%faillite'.padStart(11) +
    '%fonte'.padStart(9) +
    'sc_med'.padStart(9) +
    'sc_moy'.padStart(9) +
    'sc_p90'.padStart(9),
);

for (const [name, [opensTarget, cut]] of Object.entries(STRATS)) {
  const outcomes: PlayerOutcome[] = [];
  for (let i = 0; i < N; i++) {
    const [a, b] = playGame(opensTarget, cut, (Math.random() * 2 ** 31) | 0);
    outcomes.push(a, b);
  }
  const n = outcomes.length;
  const survivors = outcomes.filter((o) => o.alive).length;
  const deadPerRound = [0, 0, 0, 0];
  let faillites = 0;
  let fontes = 0;
  for (const o of outcomes) {
    if (!o.alive && o.deadRound !== null) {
      deadPerRound[o.deadRound] += 1;
      if (o.cause === 'FAILLITE') faillites += 1;
      else fontes += 1;
    }
  }
  const deaths = faillites + fontes;
  const scores = outcomes.map((o) => o.score).sort((x, y) => x - y);
  const mean = scores.reduce((a, b) => a + b, 0) / n;
  console.log(
    name.padEnd(11) +
      `${((100 * survivors) / n).toFixed(1)}%`.padStart(9) +
      `${((100 * deadPerRound[0]) / n).toFixed(1)}%`.padStart(8) +
      `${((100 * deadPerRound[1]) / n).toFixed(1)}%`.padStart(8) +
      `${((100 * deadPerRound[2]) / n).toFixed(1)}%`.padStart(8) +
      `${((100 * deadPerRound[3]) / n).toFixed(1)}%`.padStart(8) +
      `${deaths ? ((100 * faillites) / deaths).toFixed(0) : '—'}%`.padStart(11) +
      `${deaths ? ((100 * fontes) / deaths).toFixed(0) : '—'}%`.padStart(9) +
      `${quantile(scores, 0.5).toFixed(0)}`.padStart(9) +
      `${mean.toFixed(0)}`.padStart(9) +
      `${quantile(scores, 0.9).toFixed(0)}`.padStart(9),
  );
}

console.log(
  '\nCible oracle v3b K1 mode « full » (sim_v3b_entry_mult.py) : survie ≈ 60 / 36 / 18 / 5 % ; sc_med ≈ 15 k / 39 k / 78 k / 0 (p90 casse-cou ≈ 354 k). Le moteur réel a en plus les bénéfices réels des items (l’oracle les ignore).',
);
