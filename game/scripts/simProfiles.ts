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

// Personas « humanisés » : chaque bot a un tempo plausible (decisionMs +
// latencyJitterMs) et une disposition à donner (givePolicy) — sans quoi les
// artefacts du bot (cadence fixe, zéro don spontané, tout-banquer) saturent
// les métriques et polluent tous les axes (reprise calibration Task 11).
const TARGETS: Target[] = [
  { name: 'explorateur', opens: 4, cut: 0.5, expectedAxis: 'O',
    persona: { preferMystery: true, givePolicy: 0.3, decisionMs: 900, latencyJitterMs: 1800 } },
  { name: 'architecte', opens: 2, cut: 0.55, expectedAxis: 'C',
    persona: { shopPolicy: 'safety', givePolicy: 0.3, decisionMs: 3200, latencyJitterMs: 1200, bankPolicy: 3 } },
  { name: 'sprinteur', opens: 6, cut: 0.4, expectedAxis: 'C',
    persona: { shopPolicy: 'none', givePolicy: 0.45, decisionMs: 400, latencyJitterMs: 400, bankPolicy: 0.15 } },
  { name: 'negociateur', opens: 8, cut: 0.5, expectedAxis: 'E',
    persona: { eventChoice: 'negotiate', givePolicy: 0.25, decisionMs: 1200, latencyJitterMs: 2000 } },
  { name: 'federateur', opens: 4, cut: 0.5, expectedAxis: 'A',
    persona: { givePolicy: 1, shopPolicy: 'collab', decisionMs: 1100, latencyJitterMs: 2000 } },
  { name: 'independant', opens: 4, cut: 0.5, expectedAxis: 'A',
    persona: { givePolicy: 0, shopPolicy: 'selfish', decisionMs: 1100, latencyJitterMs: 2000 } },
  { name: 'combatif', opens: 9, cut: 0, expectedAxis: 'N',
    persona: { eventChoice: 'refuse', givePolicy: 0.3, decisionMs: 800, latencyJitterMs: 4500, bankPolicy: 1.6 } },
  { name: 'roc', opens: 3, cut: 1, expectedAxis: 'N',
    persona: { eventChoice: 'refuse', givePolicy: 0.3, decisionMs: 2000, latencyJitterMs: 300 } },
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
