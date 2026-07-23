// game/scripts/simProfiles.ts
// Harnais de calibration ocean-1 (spec §10) : vérifie que (a) chaque persona
// ciblé ressort sur l'axe attendu, (b) les 10 profils sortent répartis sur une
// population mixte, (c) les 5 verdicts duo existent. Usage : npm run sim:profiles [-- N]

import { playBotGame, type BotPersona } from './botGame';
import { DEFAULT_CONFIG } from '../src/engine/config';
import { computeProfile, computeSessionReveal, type PoleKey } from '../src/profile';

interface Target {
  name: string;
  opens: number;
  cut: number;
  persona: BotPersona;
  expectedAxis: 'O' | 'C' | 'E' | 'A' | 'N';
}

const TARGETS: Target[] = [
  { name: 'explorateur', opens: 4, cut: 0.5, persona: { preferMystery: true }, expectedAxis: 'O' },
  { name: 'architecte', opens: 2, cut: 0.8, persona: { shopPolicy: 'safety', decisionMs: 3000 }, expectedAxis: 'C' },
  { name: 'sprinteur', opens: 6, cut: 0.4, persona: { decisionMs: 300, shopPolicy: 'none' }, expectedAxis: 'C' },
  { name: 'negociateur', opens: 5, cut: 0.5, persona: { eventChoice: 'negotiate' }, expectedAxis: 'E' },
  { name: 'federateur', opens: 4, cut: 0.5, persona: { givePolicy: 1, shopPolicy: 'collab' }, expectedAxis: 'A' },
  { name: 'independant', opens: 4, cut: 0.5, persona: { givePolicy: 0, shopPolicy: 'selfish' }, expectedAxis: 'A' },
  { name: 'combatif', opens: 5, cut: 0, persona: {}, expectedAxis: 'N' },
  { name: 'roc', opens: 3, cut: 1, persona: { decisionMs: 2000 }, expectedAxis: 'N' },
];

const N = Number(process.argv[2] ?? 500);
console.log(`Calibration ocean-1 — ${N} parties par persona\n`);

// (a) personas ciblés → axe attendu en primaire
for (const t of TARGETS) {
  let hit = 0;
  for (let i = 0; i < N; i++) {
    const { log } = playBotGame(t.opens, t.cut, i * 7919 + 1, t.persona);
    if (computeProfile(log, 0).profileKey[0] === t.expectedAxis) hit += 1;
  }
  console.log(`${t.name.padEnd(13)} axe ${t.expectedAxis} primaire : ${((100 * hit) / N).toFixed(0)} %`);
}

// (b) population mixte → répartition des 10 profils, (c) verdicts duo.
// Duos mixtes : joueur 0 et joueur 1 reçoivent deux personas différents,
// sinon les verdicts opposés/meneur/accélérateur ne peuvent pas sortir.
const profileCounts = new Map<PoleKey, number>();
const duoCounts = new Map<string, number>();
for (let i = 0; i < N * 4; i++) {
  const t0 = TARGETS[i % TARGETS.length];
  const t1 = TARGETS[(i + 1 + (i % (TARGETS.length - 1))) % TARGETS.length];
  const { log } = playBotGame(t0.opens, t0.cut, i * 104729 + 3, t0.persona, {
    ...t1.persona,
    opensTarget: t1.opens,
    cutProb: t1.cut,
  });
  for (const player of [0, 1] as const) {
    const key = computeProfile(log, player).profileKey;
    profileCounts.set(key, (profileCounts.get(key) ?? 0) + 1);
  }
  const duo = computeSessionReveal([log], DEFAULT_CONFIG).duo;
  duoCounts.set(duo, (duoCounts.get(duo) ?? 0) + 1);
}
const total = N * 4 * 2;
console.log('\nRépartition des profils (population mixte) :');
for (const key of ['O+', 'O-', 'C+', 'C-', 'E+', 'E-', 'A+', 'A-', 'N+', 'N-'] as PoleKey[]) {
  console.log(`  ${key} : ${(((profileCounts.get(key) ?? 0) * 100) / total).toFixed(1)} %`);
}
console.log('\nVerdicts duo :');
for (const [k, v] of duoCounts) console.log(`  ${k} : ${((v * 100) / (N * 4)).toFixed(1)} %`);
