// Harnais de simulation §12 — rejoue N parties avec des bots archétypaux en
// utilisant EXACTEMENT le moteur du jeu (pas de réimplémentation divergente).
// Oracle de comparaison : sim_v3b_entry_mult.py (multiplicateur sur l'entrée de
// trimestre ; couches v3 non simulées ici — lots 2-4).
//
// Usage : npm run sim [-- N]

import { playBotGame } from './botGame';

// (enveloppes visées par manche, probabilité de couper ses pertes après une URSSAF).
// La survie ne dépend que du nombre d'ouvertures (Faillite fixe 1/16) : c'est le
// bon invariant comportemental depuis la sémantique « entrée de trimestre ».
const STRATS: Record<string, [number, number]> = {
  prudent: [2, 0.8],
  equilibre: [4, 0.5],
  offensif: [6, 0.25],
  'casse-cou': [9, 0.1],
};

interface PlayerOutcome {
  alive: boolean;
  deadRound: number | null;
  cause: string | null;
  score: number;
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
    const { engine } = playBotGame(opensTarget, cut, (Math.random() * 2 ** 31) | 0);
    const [a, b] = engine.state.players.map((p) => ({
      alive: p.status !== 'eliminated',
      deadRound: p.eliminatedRound,
      cause: p.eliminatedCause,
      score: engine.individualScore(p.id),
    })) as [PlayerOutcome, PlayerOutcome];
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
