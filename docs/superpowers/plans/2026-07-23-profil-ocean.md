# Profil entrepreneurial OCEAN — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** À la fin de la session, la borne affiche pour chaque joueur « tu es plutôt un profil X » (10 profils ancrés OCEAN, calculés depuis le GameLog de la partie de référence) plus un verdict de duo.

**Architecture:** Post-traitement pur du GameLog dans le module partagé `game/src/profile/` (aucun import DOM, consommé aussi par le serveur à l'ingestion). Pipeline : extraction de métriques → normalisation par ancres de config → 5 scores OCEAN → affectation par axe dominant + verdict duo. Nouvel écran de reveal dans l'UI, personas bots pour la calibration.

**Tech Stack:** TypeScript, Vitest, Vite, tsx (scripts), fal.ai (assets via MCP). Spec de référence : `docs/superpowers/specs/2026-07-23-profil-ocean-design.md`.

## Global Constraints

- Branche de travail : `v4`. Commits fréquents, messages en français comme l'historique.
- `game/src/profile/` reste **sans import DOM** (module partagé borne/serveur).
- Tout le wording dans `game/src/ui/copy.yaml` (jamais en dur dans le TS), **pas d'emoji, pas de tiret cadratin**. Toujours positif, jamais de verdict (§2.5 du cahier des charges).
- Tous les seuils/ancres/poids de l'algo vivent dans `game/src/profile/tuning.ts` (exportés, modifiables).
- Tests : `npm test -w game` (vitest). Pour les tests serveur (`npm test` racine) : `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"` d'abord (better-sqlite3 sans prebuilt Node 23).
- Serveur de dev pour E2E : à lancer en `nohup ... &` détaché (les tâches de fond du harnais se font tuer).
- L'UI s'automatise au `pointerdown`, pas au `click`.
- Commit : suffixer les messages avec la ligne `Co-Authored-By: Claude Fable 5 <noreply@anthropic.com>`.

## Structure de fichiers (vue d'ensemble)

```
game/src/profile/
  tuning.ts        (créer)   ancres, poids, seuils — la config de l'algo
  metrics.ts       (créer)   extractMetrics(log, player) → RawMetrics
  ocean.ts         (créer)   normalizeMetrics, computeOcean, assignProfile
  duo.ts           (créer)   duoVerdict
  reference.ts     (créer)   selectReferenceGame
  index.ts         (réécrire) API publique : computeProfile (ocean-1), computeSessionReveal
  *.test.ts        (créer/réécrire)
game/src/ui/
  copy.yaml        (modifier) profils, nuances, duos, écran reveal
  copy.ts          (modifier) pont typé pour les nouvelles clés
  reveal.ts        (créer)   renderReveal + PROFILE_ART
game/src/main.ts   (modifier) sessionLogs, uiScreen 'reveal', actions
game/src/style.css (modifier) styles .reveal
game/scripts/
  botGame.ts       (modifier) personas (choix d'événement, boutique, don, mystère, cadence)
  simProfiles.ts   (créer)   harnais de calibration
game/art/jobs-profils.json (créer) 10 illustrations
server/src/read.test.ts    (modifier) styleKey → profileKey
```

---

### Task 1: Tuning — la config de l'algo

**Files:**
- Create: `game/src/profile/tuning.ts`
- Test: `game/src/profile/tuning.test.ts`

**Interfaces:**
- Produces: types `AxisKey`, `MetricKey`, `Anchor`, `ProfileTuning`, constante `DEFAULT_PROFILE_TUNING` — consommés par toutes les tâches suivantes.

- [ ] **Step 1: Écrire le test des invariants (qui échoue)**

```ts
// game/src/profile/tuning.test.ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_TUNING, AXIS_KEYS } from './tuning';

describe('DEFAULT_PROFILE_TUNING', () => {
  it('les poids de chaque axe somment à 1', () => {
    for (const axis of AXIS_KEYS) {
      const sum = DEFAULT_PROFILE_TUNING.axes[axis].reduce((s, m) => s + m.weight, 0);
      expect(sum, `axe ${axis}`).toBeCloseTo(1);
    }
  });
  it('chaque métrique référencée a une ancre', () => {
    for (const axis of AXIS_KEYS) {
      for (const m of DEFAULT_PROFILE_TUNING.axes[axis]) {
        expect(DEFAULT_PROFILE_TUNING.anchors[m.metric], m.metric).toBeDefined();
      }
    }
  });
  it('les seuils duo sont ordonnés (jumeaux < opposés)', () => {
    expect(DEFAULT_PROFILE_TUNING.duo.twinMax).toBeLessThan(DEFAULT_PROFILE_TUNING.duo.oppositeMin);
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test -w game -- run tuning`
Expected: FAIL (module `./tuning` introuvable)

- [ ] **Step 3: Implémenter tuning.ts**

```ts
// game/src/profile/tuning.ts
// Config de l'algo de profil ocean-1 (spec 2026-07-23). TOUT seuil/poids/ancre
// vit ici — jamais de valeur en dur dans metrics/ocean/duo. Les valeurs sont
// le point de départ de la spec, ajustées par le harnais sim:profiles.

export const AXIS_KEYS = ['O', 'C', 'E', 'A', 'N'] as const;
export type AxisKey = (typeof AXIS_KEYS)[number];

export type MetricKey =
  | 'noveltyRatio'    // O : Mystère choisie / occasions
  | 'bankRatio'       // C : banqué / trésoreries disponibles aux panneaux
  | 'latencyMedian'   // C : médiane des latences de décision (ms)
  | 'betConsistency'  // C : écart type des ouvertures par manche (inversé par l'ancre)
  | 'shopSafety'      // C : filet (1) vs bonus (0) vs rien (0.5)
  | 'assertiveness'   // E : négocier 1 / refuser 0.5 / accepter 0
  | 'riskPush'        // E : ouvertures moyennes par manche, corrigées du bonus
  | 'coopInitiative'  // E et A : part des panneaux où le joueur agit en premier
  | 'giveRatio'       // A : don / don égalisateur, plafonné à 1
  | 'shopMirror'      // A : achats pour l'associé (1) vs pour soi (0)
  | 'lossReaction'    // N : CONTINUER après revers / décisions après revers
  | 'pressureDelta'   // N : |ouvertures T3-T4 − ouvertures T1|
  | 'latencyVariance'; // N : coefficient de variation des latences

/** Projection (v − lo) / (hi − lo), clampée 0-1. lo > hi inverse l'échelle. */
export interface Anchor {
  lo: number;
  hi: number;
}

export interface AxisMetric {
  metric: MetricKey;
  weight: number;
}

export interface ProfileTuning {
  anchors: Record<MetricKey, Anchor>;
  axes: Record<AxisKey, AxisMetric[]>;
  /** Écart minimal (fraction du solde du plus riche) pour compter une occasion de don. */
  giveSignificantPct: number;
  /** Poids d'une occasion de réanimation dans la moyenne du giveRatio. */
  reviveWeight: number;
  /** Nb minimal de métriques présentes pour qu'un axe soit fiable. */
  minPresent: Record<AxisKey, number>;
  /** Métrique coeur : si absente, l'axe est « faible confiance » quoi qu'il arrive. */
  core: Partial<Record<AxisKey, MetricKey>>;
  /** Départage des extrémités égales (§3 spec : ordre de fiabilité). */
  tieBreakOrder: AxisKey[];
  duo: {
    twinMax: number;       // distance en dessous → Jumeaux
    oppositeMin: number;   // distance au-dessus → Opposés complémentaires
    initiativeGap: number; // écart de coopInitiative normalisée → Meneur et Pilier
    riskGap: number;       // écart de riskPush normalisée → Accélérateur et Frein
  };
}

export const DEFAULT_PROFILE_TUNING: ProfileTuning = {
  anchors: {
    noveltyRatio: { lo: 0, hi: 0.6 },
    bankRatio: { lo: 0, hi: 0.6 },
    latencyMedian: { lo: 800, hi: 5000 },
    betConsistency: { lo: 3, hi: 0 },
    shopSafety: { lo: 0, hi: 1 },
    assertiveness: { lo: 0, hi: 1 },
    riskPush: { lo: 2, hi: 8 },
    coopInitiative: { lo: 0, hi: 1 },
    giveRatio: { lo: 0, hi: 1 },
    shopMirror: { lo: 0, hi: 1 },
    lossReaction: { lo: 0, hi: 1 },
    pressureDelta: { lo: 0, hi: 4 },
    latencyVariance: { lo: 0.2, hi: 1.2 },
  },
  axes: {
    O: [{ metric: 'noveltyRatio', weight: 1 }],
    C: [
      { metric: 'bankRatio', weight: 0.35 },
      { metric: 'latencyMedian', weight: 0.25 },
      { metric: 'betConsistency', weight: 0.2 },
      { metric: 'shopSafety', weight: 0.2 },
    ],
    E: [
      { metric: 'assertiveness', weight: 0.5 },
      { metric: 'riskPush', weight: 0.35 },
      { metric: 'coopInitiative', weight: 0.15 },
    ],
    A: [
      { metric: 'giveRatio', weight: 0.5 },
      { metric: 'shopMirror', weight: 0.35 },
      { metric: 'coopInitiative', weight: 0.15 },
    ],
    N: [
      { metric: 'lossReaction', weight: 0.6 },
      { metric: 'pressureDelta', weight: 0.25 },
      { metric: 'latencyVariance', weight: 0.15 },
    ],
  },
  giveSignificantPct: 0.05,
  reviveWeight: 2,
  minPresent: { O: 1, C: 2, E: 2, A: 1, N: 2 },
  core: { N: 'lossReaction' },
  tieBreakOrder: ['C', 'A', 'E', 'O', 'N'],
  duo: { twinMax: 0.1, oppositeMin: 0.28, initiativeGap: 0.5, riskGap: 0.35 },
};
```

- [ ] **Step 4: Vérifier le passage**

Run: `npm test -w game -- run tuning`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add game/src/profile/tuning.ts game/src/profile/tuning.test.ts
git commit -m "Profil ocean-1 — config de l'algo (ancres, poids, seuils)"
```

---

### Task 2: Extraction des métriques de décision

**Files:**
- Create: `game/src/profile/metrics.ts`
- Test: `game/src/profile/metrics.test.ts`

**Interfaces:**
- Consumes: `MetricKey` de `./tuning` (Task 1) ; types `GameLog`, `GameEvent`, `PlayerId` de `../engine/types`.
- Produces: `type RawMetrics = Record<MetricKey, number | null>` et `extractMetrics(log: GameLog, player: PlayerId, tuning: ProfileTuning): RawMetrics`. `null` = pas d'occasion de mesurer. Cette tâche implémente les 7 métriques de décision : `noveltyRatio`, `riskPush`, `latencyMedian`, `betConsistency`, `lossReaction`, `pressureDelta`, `latencyVariance`. Les 6 métriques d'allocation retournent `null` pour l'instant (Task 3 les remplit).

**Rappels sur le GameLog** (`game/src/engine/types.ts:84-187`) : événements `open` (avec `latencyMs`, `mysteryAvailableNotChosen`, `afterSetback`, `type: 'CONTRAT' | 'URSSAF' | 'FAILLITE' | 'MYSTERE'`), `stop` (avec `latencyMs`, `forced`, `afterSetback`), `shop_buy` (avec `item`, `beneficiary`), `round_start`, `round_end`. Les manches sont indexées 0-3 (T1 = round 0). `log.config.SHOP_BONUS_PCT` existe.

- [ ] **Step 1: Écrire les tests (qui échouent)**

```ts
// game/src/profile/metrics.test.ts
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
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test -w game -- run metrics`
Expected: FAIL (module `./metrics` introuvable)

- [ ] **Step 3: Implémenter la partie décision de metrics.ts**

```ts
// game/src/profile/metrics.ts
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

  // Métriques d'allocation : implémentées en Task 3.
  void tuning;
  return {
    noveltyRatio,
    riskPush,
    latencyMedian,
    latencyVariance,
    betConsistency,
    lossReaction,
    pressureDelta,
    bankRatio: null,
    giveRatio: null,
    shopSafety: null,
    shopMirror: null,
    assertiveness: null,
    coopInitiative: null,
  };
}
```

- [ ] **Step 4: Vérifier le passage**

Run: `npm test -w game -- run metrics`
Expected: PASS (11 tests)

- [ ] **Step 5: Commit**

```bash
git add game/src/profile/metrics.ts game/src/profile/metrics.test.ts
git commit -m "Profil ocean-1 — métriques de décision (O, risque, latences, N)"
```

---

### Task 3: Extraction des métriques d'allocation

**Files:**
- Modify: `game/src/profile/metrics.ts` (remplacer les `null` d'allocation)
- Test: `game/src/profile/metrics.test.ts` (ajouter un describe)

**Interfaces:**
- Consumes: helpers `makeLog`, `roundStart`, `roundEnd`, `open`, `stop`, `ready` exportés par `metrics.test.ts` (Task 2) ; `extractMetrics` existant.
- Produces: les 6 métriques restantes de `RawMetrics` : `bankRatio`, `giveRatio`, `shopSafety`, `shopMirror`, `assertiveness`, `coopInitiative`.

**Modèle des panneaux d'allocation** (à implémenter dans `extractMetrics`) : un panneau existe pour la manche `r` s'il y a au moins un événement `ready` de manche `r` après le `round_end` de `r`. Reconstruction en balayant les événements dans l'ordre :

- Statut vivant : `[true, true]` au départ ; `eliminated` → mort ; `shop_save` → vivant ; `bank_rescue` → les deux vivants ; `transfer` avec `revives: true` → le destinataire (`1 − player`) redevient vivant.
- Trésorerie au panneau : `round_end.treasuries[p]`, remplacée par `event_choice.treasuryAfter` si un coup dur de la même manche suit (le coup dur §9 se joue entre la fin de manche et le panneau).
- Premier acteur du panneau : le `player` du premier événement `transfer`, `shop_buy` ou `ready` qui suit le `round_end`.
- Dons du panneau : somme des `transfer` `kind: 'give'` du joueur pour cette manche, avec drapeau `revives`.

**Définitions :**
- `assertiveness` : moyenne des `event_choice` du joueur — `negotiate` = 1, `refuse` = 0.5, `accept` = 0 ; null si aucun.
- `shopSafety` : sur les panneaux où le joueur est vivant — achat `assurance`/`garantie` = 1, `rolex`/`seminaire` = 0, aucun achat = 0.5 ; moyenne ; null si aucun panneau vivant.
- `shopMirror` : sur les achats du joueur uniquement — `seminaire`/`garantie` = 1, `rolex`/`assurance` = 0 ; null si aucun achat.
- `coopInitiative` : sur les panneaux où les deux sont vivants — part où le joueur est premier acteur ; null si aucun.
- `bankRatio` : Σ `transfer` `kind: 'bank'` du joueur / Σ trésoreries au panneau (panneaux vivants, trésorerie > 0) ; null si dénominateur 0.
- `giveRatio` (don égalisateur, validé en spec) : occasion = panneau vivant où `myT − partnerT > giveSignificantPct × myT` (un associé mort compte `partnerT = 0` : occasion de réanimation). Référence = `(myT − partnerT) / 2`. Ratio du panneau = `min(1, donné / référence)`. Moyenne pondérée (`reviveWeight` = 2 si le don du panneau a `revives: true` ou si l'associé était à 0) ; null si aucune occasion.

- [ ] **Step 1: Ajouter les tests (qui échouent)**

```ts
// à ajouter dans game/src/profile/metrics.test.ts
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
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test -w game -- run metrics`
Expected: FAIL sur le nouveau describe (les métriques d'allocation valent null)

- [ ] **Step 3: Implémenter la reconstruction des panneaux et les 6 métriques**

Dans `extractMetrics`, remplacer le bloc `// Métriques d'allocation` :

```ts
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
```

Et mettre à jour le `return` (supprimer `void tuning;`) :

```ts
  return {
    noveltyRatio, riskPush, latencyMedian, latencyVariance, betConsistency,
    lossReaction, pressureDelta,
    bankRatio, giveRatio, shopSafety, shopMirror, assertiveness, coopInitiative,
  };
```

- [ ] **Step 4: Vérifier le passage (les deux describe)**

Run: `npm test -w game -- run metrics`
Expected: PASS (21 tests)

- [ ] **Step 5: Commit**

```bash
git add game/src/profile/metrics.ts game/src/profile/metrics.test.ts
git commit -m "Profil ocean-1 — métriques d'allocation (don égalisateur, boutique, assertivité)"
```

---

### Task 4: Normalisation et scores OCEAN

**Files:**
- Create: `game/src/profile/ocean.ts`
- Test: `game/src/profile/ocean.test.ts`

**Interfaces:**
- Consumes: `RawMetrics` (Task 2/3), `ProfileTuning`, `AxisKey`, `MetricKey`, `AXIS_KEYS`, `DEFAULT_PROFILE_TUNING` (Task 1).
- Produces:
  - `normalizeMetrics(raw: RawMetrics, tuning: ProfileTuning): Record<MetricKey, number | null>`
  - `interface AxisScore { score: number; present: number; lowConfidence: boolean }`
  - `type OceanScores = Record<AxisKey, AxisScore>`
  - `computeOcean(raw: RawMetrics, tuning: ProfileTuning): { scores: OceanScores; normalized: Record<MetricKey, number | null> }`

- [ ] **Step 1: Écrire les tests (qui échouent)**

```ts
// game/src/profile/ocean.test.ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_TUNING, type MetricKey } from './tuning';
import type { RawMetrics } from './metrics';
import { computeOcean, normalizeMetrics } from './ocean';

const T = DEFAULT_PROFILE_TUNING;

/** RawMetrics tout à null, surchargé au besoin. */
function raw(o: Partial<Record<MetricKey, number | null>> = {}): RawMetrics {
  const keys: MetricKey[] = [
    'noveltyRatio', 'bankRatio', 'latencyMedian', 'betConsistency', 'shopSafety',
    'assertiveness', 'riskPush', 'coopInitiative', 'giveRatio', 'shopMirror',
    'lossReaction', 'pressureDelta', 'latencyVariance',
  ];
  return Object.fromEntries(keys.map((k) => [k, o[k] ?? null])) as RawMetrics;
}

describe('normalizeMetrics', () => {
  it('projette entre les ancres et clampe', () => {
    const n = normalizeMetrics(raw({ riskPush: 5, noveltyRatio: 0.9, latencyMedian: 100 }), T);
    expect(n.riskPush).toBeCloseTo(0.5);      // (5−2)/(8−2)
    expect(n.noveltyRatio).toBe(1);           // 0.9 > ancre haute 0.6 → clamp
    expect(n.latencyMedian).toBe(0);          // 100 < ancre basse 800 → clamp
    expect(n.giveRatio).toBeNull();
  });
  it('une ancre inversée (lo > hi) inverse l échelle', () => {
    const n = normalizeMetrics(raw({ betConsistency: 0 }), T);
    expect(n.betConsistency).toBe(1);         // σ 0 = parfaitement régulier
  });
});

describe('computeOcean', () => {
  it('score d axe = moyenne pondérée des métriques normalisées', () => {
    // C complet : bankRatio 0.3→0.5, latencyMedian 2900→0.5, betConsistency 1.5→0.5, shopSafety 0.5
    const { scores } = computeOcean(
      raw({ bankRatio: 0.3, latencyMedian: 2900, betConsistency: 1.5, shopSafety: 0.5 }),
      T,
    );
    expect(scores.C.score).toBeCloseTo(0.5);
    expect(scores.C.present).toBe(4);
    expect(scores.C.lowConfidence).toBe(false);
  });
  it('métrique absente : le poids se reporte sur les présentes', () => {
    // E avec riskPush seul à 1 → score 1 (pas dilué par les absentes)
    const { scores } = computeOcean(raw({ riskPush: 8 }), T);
    expect(scores.E.score).toBeCloseTo(1);
    expect(scores.E.present).toBe(1);
    expect(scores.E.lowConfidence).toBe(true); // minPresent E = 2
  });
  it('axe sans aucune métrique → 0.5, faible confiance', () => {
    const { scores } = computeOcean(raw(), T);
    expect(scores.O.score).toBe(0.5);
    expect(scores.O.lowConfidence).toBe(true);
  });
  it('N sans lossReaction (coeur) → faible confiance même si le reste est présent', () => {
    const { scores } = computeOcean(raw({ pressureDelta: 2, latencyVariance: 0.7 }), T);
    expect(scores.N.lowConfidence).toBe(true);
    const withCore = computeOcean(raw({ lossReaction: 0.8, pressureDelta: 2 }), T);
    expect(withCore.scores.N.lowConfidence).toBe(false);
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test -w game -- run ocean`
Expected: FAIL (module `./ocean` introuvable)

- [ ] **Step 3: Implémenter ocean.ts**

```ts
// game/src/profile/ocean.ts
// Normalisation par ancres + scores OCEAN (spec ocean-1 §2). Échelles ancrées
// par design : pas de statistique de population, la référence est en config.

import { AXIS_KEYS, type AxisKey, type MetricKey, type ProfileTuning } from './tuning';
import type { RawMetrics } from './metrics';

export function normalizeMetrics(
  raw: RawMetrics,
  tuning: ProfileTuning,
): Record<MetricKey, number | null> {
  const out = {} as Record<MetricKey, number | null>;
  for (const key of Object.keys(raw) as MetricKey[]) {
    const v = raw[key];
    if (v === null) {
      out[key] = null;
      continue;
    }
    const { lo, hi } = tuning.anchors[key];
    out[key] = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  }
  return out;
}

export interface AxisScore {
  score: number;
  present: number;
  lowConfidence: boolean;
}

export type OceanScores = Record<AxisKey, AxisScore>;

export function computeOcean(
  raw: RawMetrics,
  tuning: ProfileTuning,
): { scores: OceanScores; normalized: Record<MetricKey, number | null> } {
  const normalized = normalizeMetrics(raw, tuning);
  const scores = {} as OceanScores;
  for (const axis of AXIS_KEYS) {
    const present = tuning.axes[axis].filter((m) => normalized[m.metric] !== null);
    const weightSum = present.reduce((a, m) => a + m.weight, 0);
    const score =
      weightSum > 0
        ? present.reduce((a, m) => a + (normalized[m.metric] as number) * (m.weight / weightSum), 0)
        : 0.5;
    const core = tuning.core[axis];
    const lowConfidence =
      present.length < tuning.minPresent[axis] || (core !== undefined && normalized[core] === null);
    scores[axis] = { score, present: present.length, lowConfidence };
  }
  return { scores, normalized };
}
```

- [ ] **Step 4: Vérifier le passage**

Run: `npm test -w game -- run ocean`
Expected: PASS (6 tests)

- [ ] **Step 5: Commit**

```bash
git add game/src/profile/ocean.ts game/src/profile/ocean.test.ts
git commit -m "Profil ocean-1 — normalisation par ancres et scores OCEAN"
```

---

### Task 5: Affectation du profil (axe dominant)

**Files:**
- Modify: `game/src/profile/ocean.ts` (ajouter `assignProfile`)
- Test: `game/src/profile/ocean.test.ts` (ajouter un describe)

**Interfaces:**
- Consumes: `OceanScores`, `ProfileTuning` (Task 4/1).
- Produces:
  - `type PoleKey = 'O+' | 'O-' | 'C+' | 'C-' | 'E+' | 'E-' | 'A+' | 'A-' | 'N+' | 'N-'`
  - `interface Assignment { primary: PoleKey; secondary: PoleKey }`
  - `assignProfile(scores: OceanScores, tuning: ProfileTuning): Assignment`

**Règles (spec §3) :** extrémité = |score − 0,5|. Primaire = extrémité max parmi les axes **fiables** (si tous sont en faible confiance, tous redeviennent éligibles). Pôle : score ≥ 0,5 → `+`. Égalité d'extrémité : l'axe le mieux placé dans `tieBreakOrder` gagne. Secondaire = extrémité suivante **tous axes confondus** sauf le primaire (un axe faible confiance peut nuancer, jamais titrer).

- [ ] **Step 1: Ajouter les tests (qui échouent)**

```ts
// à ajouter dans game/src/profile/ocean.test.ts
import { assignProfile, type OceanScores } from './ocean';

function scores(o: Partial<Record<'O' | 'C' | 'E' | 'A' | 'N', Partial<OceanScores['O']>>>): OceanScores {
  const base = { score: 0.5, present: 3, lowConfidence: false };
  return {
    O: { ...base, ...o.O }, C: { ...base, ...o.C }, E: { ...base, ...o.E },
    A: { ...base, ...o.A }, N: { ...base, ...o.N },
  };
}

describe('assignProfile', () => {
  it('axe le plus extrême, pôle par rapport à 0.5', () => {
    const a = assignProfile(scores({ O: { score: 0.9 }, C: { score: 0.3 } }), T);
    expect(a.primary).toBe('O+');   // |0.4| > |0.2|
    expect(a.secondary).toBe('C-');
  });
  it('un axe faible confiance ne peut pas titrer mais peut nuancer', () => {
    const a = assignProfile(
      scores({ N: { score: 0.95, lowConfidence: true }, A: { score: 0.7 } }),
      T,
    );
    expect(a.primary).toBe('A+');
    expect(a.secondary).toBe('N+');
  });
  it('joueur plat : départage par ordre de fiabilité C > A > E > O > N', () => {
    const a = assignProfile(scores({}), T);
    expect(a.primary).toBe('C+');   // tout à 0.5 → extrémités nulles → tieBreakOrder
    expect(a.secondary).toBe('A+');
  });
  it('tous les axes en faible confiance : ils redeviennent éligibles', () => {
    const low = { lowConfidence: true };
    const a = assignProfile(
      scores({ O: { score: 0.8, ...low }, C: low, E: low, A: low, N: low }),
      T,
    );
    expect(a.primary).toBe('O+');
  });
  it('déterministe : deux appels identiques, même résultat', () => {
    const s = scores({ E: { score: 0.2 }, A: { score: 0.8 } });
    expect(assignProfile(s, T)).toEqual(assignProfile(s, T));
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test -w game -- run ocean`
Expected: FAIL (`assignProfile` non exporté)

- [ ] **Step 3: Implémenter assignProfile dans ocean.ts**

```ts
// à ajouter à game/src/profile/ocean.ts
export type PoleKey = `${AxisKey}${'+' | '-'}`;

export interface Assignment {
  primary: PoleKey;
  secondary: PoleKey;
}

function pole(axis: AxisKey, s: AxisScore): PoleKey {
  return `${axis}${s.score >= 0.5 ? '+' : '-'}` as PoleKey;
}

/** Trie par extrémité décroissante, départage par tieBreakOrder. Déterministe. */
function ranked(scores: OceanScores, tuning: ProfileTuning): AxisKey[] {
  return [...AXIS_KEYS].sort((a, b) => {
    const ea = Math.abs(scores[a].score - 0.5);
    const eb = Math.abs(scores[b].score - 0.5);
    if (ea !== eb) return eb - ea;
    return tuning.tieBreakOrder.indexOf(a) - tuning.tieBreakOrder.indexOf(b);
  });
}

export function assignProfile(scores: OceanScores, tuning: ProfileTuning): Assignment {
  const order = ranked(scores, tuning);
  const reliable = order.filter((a) => !scores[a].lowConfidence);
  const eligible = reliable.length > 0 ? reliable : order;
  const primaryAxis = eligible[0];
  const secondaryAxis = order.filter((a) => a !== primaryAxis)[0];
  return {
    primary: pole(primaryAxis, scores[primaryAxis]),
    secondary: pole(secondaryAxis, scores[secondaryAxis]),
  };
}
```

- [ ] **Step 4: Vérifier le passage**

Run: `npm test -w game -- run ocean`
Expected: PASS (11 tests)

- [ ] **Step 5: Commit**

```bash
git add game/src/profile/ocean.ts game/src/profile/ocean.test.ts
git commit -m "Profil ocean-1 — affectation par axe dominant (faible confiance, départage)"
```

---

### Task 6: Verdict duo

**Files:**
- Create: `game/src/profile/duo.ts`
- Test: `game/src/profile/duo.test.ts`

**Interfaces:**
- Consumes: `OceanScores` (Task 4), `ProfileTuning`, `MetricKey`, `AXIS_KEYS` (Task 1).
- Produces:
  - `type DuoKey = 'jumeaux' | 'opposes' | 'meneur' | 'accelerateur' | 'equipage'`
  - `duoVerdict(a: OceanScores, b: OceanScores, normA: Record<MetricKey, number | null>, normB: Record<MetricKey, number | null>, tuning: ProfileTuning): DuoKey`

**Cascade (spec §5) :** distance = moyenne des |écarts| des 5 scores. 1) distance < `duo.twinMax` → `jumeaux` ; 2) distance > `duo.oppositeMin` → `opposes` ; 3) |coopInitiative A − B| ≥ `duo.initiativeGap` (si les deux présents) → `meneur` ; 4) |riskPush A − B| ≥ `duo.riskGap` (normalisés, si présents) → `accelerateur` ; 5) sinon `equipage`.

- [ ] **Step 1: Écrire les tests (qui échouent)**

```ts
// game/src/profile/duo.test.ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_PROFILE_TUNING, type MetricKey } from './tuning';
import type { OceanScores } from './ocean';
import { duoVerdict } from './duo';

const T = DEFAULT_PROFILE_TUNING;

function scores(vals: [number, number, number, number, number]): OceanScores {
  const [O, C, E, A, N] = vals;
  const mk = (score: number) => ({ score, present: 3, lowConfidence: false });
  return { O: mk(O), C: mk(C), E: mk(E), A: mk(A), N: mk(N) };
}
function norm(o: Partial<Record<MetricKey, number>> = {}): Record<MetricKey, number | null> {
  const keys: MetricKey[] = [
    'noveltyRatio', 'bankRatio', 'latencyMedian', 'betConsistency', 'shopSafety',
    'assertiveness', 'riskPush', 'coopInitiative', 'giveRatio', 'shopMirror',
    'lossReaction', 'pressureDelta', 'latencyVariance',
  ];
  return Object.fromEntries(keys.map((k) => [k, o[k] ?? null])) as Record<MetricKey, number | null>;
}

describe('duoVerdict', () => {
  it('vecteurs proches → jumeaux', () => {
    expect(duoVerdict(scores([0.5, 0.6, 0.5, 0.5, 0.5]), scores([0.5, 0.55, 0.5, 0.5, 0.5]), norm(), norm(), T)).toBe('jumeaux');
  });
  it('vecteurs éloignés → opposés', () => {
    expect(duoVerdict(scores([0.9, 0.9, 0.9, 0.9, 0.9]), scores([0.1, 0.1, 0.1, 0.1, 0.1]), norm(), norm(), T)).toBe('opposes');
  });
  // Distance intermédiaire pour les 3 branches suivantes : |0.4|+|0.2|+|0.1| / 5 = 0.14,
  // entre twinMax (0.1) et oppositeMin (0.28) — la cascade atteint bien les branches 3-5.
  const mid = (): [OceanScores, OceanScores] => [
    scores([0.9, 0.7, 0.5, 0.5, 0.5]),
    scores([0.5, 0.5, 0.6, 0.5, 0.5]),
  ];
  it('écart d initiative marqué → meneur', () => {
    const [a, b] = mid();
    expect(duoVerdict(a, b, norm({ coopInitiative: 0.9 }), norm({ coopInitiative: 0.1 }), T)).toBe('meneur');
  });
  it('écart de risque marqué → accélérateur', () => {
    const [a, b] = mid();
    expect(duoVerdict(a, b, norm({ riskPush: 0.9 }), norm({ riskPush: 0.2 }), T)).toBe('accelerateur');
  });
  it('sinon → équipage (y compris métriques absentes)', () => {
    const [a, b] = mid();
    expect(duoVerdict(a, b, norm(), norm(), T)).toBe('equipage');
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test -w game -- run duo`
Expected: FAIL (module `./duo` introuvable)

- [ ] **Step 3: Implémenter duo.ts**

```ts
// game/src/profile/duo.ts
// Verdict de duo (spec ocean-1 §5) : cascade déterministe sur la distance
// entre vecteurs OCEAN, calculés sur la MÊME partie de référence (§8).

import { AXIS_KEYS, type MetricKey, type ProfileTuning } from './tuning';
import type { OceanScores } from './ocean';

export type DuoKey = 'jumeaux' | 'opposes' | 'meneur' | 'accelerateur' | 'equipage';

export function duoVerdict(
  a: OceanScores,
  b: OceanScores,
  normA: Record<MetricKey, number | null>,
  normB: Record<MetricKey, number | null>,
  tuning: ProfileTuning,
): DuoKey {
  const distance =
    AXIS_KEYS.reduce((s, axis) => s + Math.abs(a[axis].score - b[axis].score), 0) / AXIS_KEYS.length;
  if (distance < tuning.duo.twinMax) return 'jumeaux';
  if (distance > tuning.duo.oppositeMin) return 'opposes';

  const gap = (key: MetricKey): number | null =>
    normA[key] !== null && normB[key] !== null
      ? Math.abs((normA[key] as number) - (normB[key] as number))
      : null;
  const initiative = gap('coopInitiative');
  if (initiative !== null && initiative >= tuning.duo.initiativeGap) return 'meneur';
  const risk = gap('riskPush');
  if (risk !== null && risk >= tuning.duo.riskGap) return 'accelerateur';
  return 'equipage';
}
```

- [ ] **Step 4: Vérifier le passage**

Run: `npm test -w game -- run duo`
Expected: PASS (5 tests)

- [ ] **Step 5: Commit**

```bash
git add game/src/profile/duo.ts game/src/profile/duo.test.ts
git commit -m "Profil ocean-1 — verdict duo (cascade jumeaux/opposés/meneur/accélérateur/équipage)"
```

---

### Task 7: Sélection de la partie de référence

**Files:**
- Create: `game/src/profile/reference.ts`
- Test: `game/src/profile/reference.test.ts`

**Interfaces:**
- Consumes: `GameLog`, `GameConfig` (`PROFILE_FROM_GAME` = 1, `PROFILE_MIN_ROUNDS` = 2, `PROFILE_MIN_DECISIONS` = 4 existent dans `game/src/engine/config.ts:128-130`).
- Produces: `selectReferenceGame(logs: GameLog[], cfg: GameConfig): number` (index dans `logs`, jamais −1 si `logs` non vide ; lever `Error` si vide).

**Règles (§8, ambiguïté tranchée en spec) :** une partie est éligible si `nb de round_start ≥ PROFILE_MIN_ROUNDS` **et** `max(décisions J0, décisions J1) ≥ PROFILE_MIN_DECISIONS` (au moins un joueur a assez de matière : « si un joueur a peu joué cette partie-là, on calcule quand même dessus »). Décisions d'un joueur = ses événements `open` + `stop` non forcés + `event_choice` + `transfer`. Sélection : partie d'index `PROFILE_FROM_GAME − 1` si éligible ; sinon la première éligible qui suit ; sinon la plus complète (max de round_start, départagé par le total de décisions, puis le plus petit index).

- [ ] **Step 1: Écrire les tests (qui échouent)**

```ts
// game/src/profile/reference.test.ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../engine/config';
import type { GameEvent, GameLog } from '../engine/types';
import { selectReferenceGame } from './reference';

function log(rounds: number, decisionsP0: number): GameLog {
  const events: GameEvent[] = [];
  for (let r = 0; r < rounds; r++) events.push({ t: 'round_start', ts: 0, round: r, entries: [10000, 10000] });
  for (let i = 0; i < decisionsP0; i++)
    events.push({
      t: 'open', ts: 0, round: 0, player: 0, index: i, type: 'CONTRAT', mult: 1,
      treasuryBefore: 10000, treasuryAfter: 12000, latencyMs: 1000,
      mysteryAvailableNotChosen: false, afterSetback: false, opensSoFarThisRound: i + 1,
    });
  return { version: 1, seed: 1, startedAtEpochMs: 0, config: DEFAULT_CONFIG, names: ['A', 'B'], events };
}

describe('selectReferenceGame', () => {
  it('partie 1 par défaut quand elle est éligible', () => {
    expect(selectReferenceGame([log(4, 10), log(4, 10)], DEFAULT_CONFIG)).toBe(0);
  });
  it('repli : première partie éligible suivante', () => {
    expect(selectReferenceGame([log(1, 2), log(4, 10)], DEFAULT_CONFIG)).toBe(1); // partie 1 trop courte
    expect(selectReferenceGame([log(4, 3), log(4, 10)], DEFAULT_CONFIG)).toBe(1); // pas assez de décisions
  });
  it('aucune éligible : la plus complète', () => {
    expect(selectReferenceGame([log(1, 2), log(2, 3), log(1, 1)], DEFAULT_CONFIG)).toBe(1);
  });
  it('liste vide : erreur', () => {
    expect(() => selectReferenceGame([], DEFAULT_CONFIG)).toThrow();
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test -w game -- run reference`
Expected: FAIL (module `./reference` introuvable)

- [ ] **Step 3: Implémenter reference.ts**

```ts
// game/src/profile/reference.ts
// Sélection de la partie de référence (§8) : partie 1 = réaction à l'instinct,
// repli si elle manque de matière. La même partie sert aux DEUX joueurs.

import type { GameConfig } from '../engine/config';
import type { GameLog, PlayerId } from '../engine/types';

function roundsReached(log: GameLog): number {
  return log.events.filter((e) => e.t === 'round_start').length;
}

function decisions(log: GameLog, player: PlayerId): number {
  return log.events.filter(
    (e) =>
      ('player' in e && e.player === player) &&
      (e.t === 'open' || (e.t === 'stop' && !e.forced) || e.t === 'event_choice' || e.t === 'transfer'),
  ).length;
}

function eligible(log: GameLog, cfg: GameConfig): boolean {
  return (
    roundsReached(log) >= cfg.PROFILE_MIN_ROUNDS &&
    Math.max(decisions(log, 0), decisions(log, 1)) >= cfg.PROFILE_MIN_DECISIONS
  );
}

export function selectReferenceGame(logs: GameLog[], cfg: GameConfig): number {
  if (logs.length === 0) throw new Error('selectReferenceGame: aucune partie');
  const start = Math.max(0, cfg.PROFILE_FROM_GAME - 1);
  for (let i = start; i < logs.length; i++) if (eligible(logs[i], cfg)) return i;
  let best = 0;
  const completeness = (i: number): [number, number] => [
    roundsReached(logs[i]),
    decisions(logs[i], 0) + decisions(logs[i], 1),
  ];
  for (let i = 1; i < logs.length; i++) {
    const [br, bd] = completeness(best);
    const [r, d] = completeness(i);
    if (r > br || (r === br && d > bd)) best = i;
  }
  return best;
}
```

- [ ] **Step 4: Vérifier le passage**

Run: `npm test -w game -- run reference`
Expected: PASS (4 tests)

- [ ] **Step 5: Commit**

```bash
git add game/src/profile/reference.ts game/src/profile/reference.test.ts
git commit -m "Profil ocean-1 — sélection de la partie de référence (§8)"
```

---

### Task 8: API publique ocean-1 (index.ts) et compatibilité serveur

**Files:**
- Modify: `game/src/profile/index.ts` (réécrire — le stub disparaît)
- Modify: `game/src/profile/profile.test.ts` (réécrire — testait le stub)
- Modify: `server/src/read.test.ts:58` (`styleKey` → `profileKey`)

**Interfaces:**
- Consumes: tout ce qui précède (Tasks 1-7).
- Produces (contrat consommé par le serveur `server/src/ingest.ts:50`, la Task 10 et la Task 11) :

```ts
export const PROFILE_ALGO_VERSION = 'ocean-1';
export interface PlayerProfile {
  algoVersion: string;
  profileKey: PoleKey;                        // ex. 'O+'
  secondaryKey: PoleKey;
  ocean: Record<AxisKey, number>;             // scores 0-1, 3 décimales
  lowConfidence: AxisKey[];
  metrics: Record<MetricKey, number | null>;  // normalisées 0-1, 3 décimales
}
export function computeProfile(log: GameLog, player: PlayerId): PlayerProfile;
export interface SessionReveal {
  referenceIndex: number;
  names: [string, string];
  profiles: [PlayerProfile, PlayerProfile];
  duo: DuoKey;
}
export function computeSessionReveal(logs: GameLog[], cfg: GameConfig): SessionReveal;
```

- [ ] **Step 1: Réécrire profile.test.ts (échoue d'abord)**

```ts
// game/src/profile/profile.test.ts — remplace intégralement le test du stub
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../engine/config';
import { playBotGame } from '../../scripts/botGame';
import { computeProfile, computeSessionReveal, PROFILE_ALGO_VERSION } from './index';

describe('computeProfile (ocean-1)', () => {
  it('produit un profil complet et déterministe sur une vraie partie bot', () => {
    const { log } = playBotGame(4, 0.5, 12345);
    const p1 = computeProfile(log, 0);
    const p2 = computeProfile(log, 0);
    expect(p1.algoVersion).toBe(PROFILE_ALGO_VERSION);
    expect(p1).toEqual(p2);
    expect(p1.profileKey).toMatch(/^[OCEAN][+-]$/);
    expect(p1.secondaryKey).toMatch(/^[OCEAN][+-]$/);
    expect(p1.profileKey[0]).not.toBe(p1.secondaryKey[0]);
    for (const axis of ['O', 'C', 'E', 'A', 'N'] as const) {
      expect(p1.ocean[axis]).toBeGreaterThanOrEqual(0);
      expect(p1.ocean[axis]).toBeLessThanOrEqual(1);
    }
  });
  it('les deux joueurs sont profilés indépendamment', () => {
    const { log } = playBotGame(4, 0.5, 999);
    expect(() => computeProfile(log, 1)).not.toThrow();
  });
});

describe('computeSessionReveal', () => {
  it('assemble référence, deux profils et verdict duo', () => {
    const logs = [playBotGame(3, 0.5, 1).log, playBotGame(6, 0.2, 2).log];
    const r = computeSessionReveal(logs, DEFAULT_CONFIG);
    expect(r.referenceIndex).toBe(0);
    expect(r.names).toEqual(['A', 'B']);
    expect(r.profiles).toHaveLength(2);
    expect(['jumeaux', 'opposes', 'meneur', 'accelerateur', 'equipage']).toContain(r.duo);
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `npm test -w game -- run profile`
Expected: FAIL (`computeSessionReveal` non exporté, ancien stub)

- [ ] **Step 3: Réécrire index.ts**

```ts
// game/src/profile/index.ts
// Profil d'entrepreneur ocean-1 (spec 2026-07-23) — API publique du module.
// Module PARTAGÉ borne/serveur : aucun import DOM ici. algoVersion est stocké
// avec chaque profil pour permettre le recalcul de la base à chaque évolution.

import type { GameConfig } from '../engine/config';
import type { GameLog, PlayerId } from '../engine/types';
import { extractMetrics } from './metrics';
import { assignProfile, computeOcean, type PoleKey } from './ocean';
import { duoVerdict, type DuoKey } from './duo';
import { selectReferenceGame } from './reference';
import { AXIS_KEYS, DEFAULT_PROFILE_TUNING, type AxisKey, type MetricKey } from './tuning';

export const PROFILE_ALGO_VERSION = 'ocean-1';
export type { PoleKey } from './ocean';
export type { DuoKey } from './duo';
export type { AxisKey, MetricKey } from './tuning';

export interface PlayerProfile {
  algoVersion: string;
  profileKey: PoleKey;
  secondaryKey: PoleKey;
  ocean: Record<AxisKey, number>;
  lowConfidence: AxisKey[];
  metrics: Record<MetricKey, number | null>;
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

function profileFrom(log: GameLog, player: PlayerId): {
  profile: PlayerProfile;
  scores: ReturnType<typeof computeOcean>['scores'];
  normalized: ReturnType<typeof computeOcean>['normalized'];
} {
  const tuning = DEFAULT_PROFILE_TUNING;
  const raw = extractMetrics(log, player, tuning);
  const { scores, normalized } = computeOcean(raw, tuning);
  const { primary, secondary } = assignProfile(scores, tuning);
  const ocean = {} as Record<AxisKey, number>;
  for (const axis of AXIS_KEYS) ocean[axis] = round3(scores[axis].score);
  const metrics = {} as Record<MetricKey, number | null>;
  for (const key of Object.keys(normalized) as MetricKey[]) {
    const v = normalized[key];
    metrics[key] = v === null ? null : round3(v);
  }
  return {
    profile: {
      algoVersion: PROFILE_ALGO_VERSION,
      profileKey: primary,
      secondaryKey: secondary,
      ocean,
      lowConfidence: AXIS_KEYS.filter((a) => scores[a].lowConfidence),
      metrics,
    },
    scores,
    normalized,
  };
}

export function computeProfile(log: GameLog, player: PlayerId): PlayerProfile {
  return profileFrom(log, player).profile;
}

export interface SessionReveal {
  referenceIndex: number;
  names: [string, string];
  profiles: [PlayerProfile, PlayerProfile];
  duo: DuoKey;
}

export function computeSessionReveal(logs: GameLog[], cfg: GameConfig): SessionReveal {
  const referenceIndex = selectReferenceGame(logs, cfg);
  const log = logs[referenceIndex];
  const a = profileFrom(log, 0);
  const b = profileFrom(log, 1);
  return {
    referenceIndex,
    names: log.names,
    profiles: [a.profile, b.profile],
    duo: duoVerdict(a.scores, b.scores, a.normalized, b.normalized, DEFAULT_PROFILE_TUNING),
  };
}
```

- [ ] **Step 4: Corriger le test serveur**

Dans `server/src/read.test.ts` ligne 58, remplacer :

```ts
    expect(typeof body.players[0].profile.styleKey).toBe('string');
```

par :

```ts
    expect(typeof body.players[0].profile.profileKey).toBe('string');
    expect(body.players[0].profile.algoVersion).toBe('ocean-1');
```

- [ ] **Step 5: Vérifier qu'aucune autre référence au stub ne subsiste**

Run: `grep -rn "styleKey\|stub-0\|avgOpens" game/src server/src --include="*.ts"`
Expected: aucune occurrence hors commentaires. S'il en reste (imports de `StyleKey`, etc.), les corriger.

- [ ] **Step 6: Lancer tous les tests (game + serveur)**

Run: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH" && npm test`
Expected: PASS partout (les tests serveur utilisent `computeProfile` en boîte noire via `db.test.ts:27`, ils suivent).

- [ ] **Step 7: Commit**

```bash
git add game/src/profile/ server/src/read.test.ts
git commit -m "Profil ocean-1 — API publique, fin du stub, compat serveur"
```

---

### Task 9: Wording — profils, nuances, duos, écran reveal

**Files:**
- Modify: `game/src/ui/copy.yaml`
- Modify: `game/src/ui/copy.ts`

**Interfaces:**
- Consumes: types `PoleKey`, `DuoKey` de `../profile` (Task 8).
- Produces: `COPY.reveal` (title, playerIs(name), refNote, duoTitle, end), `COPY.profiles: Record<PoleKey, { title: string; tagline: string; desc: string }>`, `COPY.nuances: Record<PoleKey, string>`, `COPY.duos: Record<DuoKey, { title: string; text: string }>`, `COPY.gameOver.reveal`. Consommés par la Task 10.

**Règles :** pas d'emoji, pas de tiret cadratin, toujours positif (§2.5).

- [ ] **Step 1: Ajouter les blocs au copy.yaml**

Dans `game/src/ui/copy.yaml`, ajouter dans le bloc `gameOver:` sous la ligne `newSession: "NOUVELLE SESSION"` (qui reste pour l'instant — la Task 10 la retire en recâblant main.ts, chaque commit doit builder) :

```yaml
  reveal: "DÉCOUVRIR VOS PROFILS"
```

et ajouter en fin de fichier :

```yaml
revealScreen:
  title: "QUEL ENTREPRENEUR ES-TU ?"
  playerIs: "{name}, tu es plutôt un profil"
  refNote: "Profils calculés sur votre première partie. L'instinct ne ment pas."
  duoTitle: "VOTRE DUO"
  end: "TERMINER"

profiles:
  "O+":
    title: "L'EXPLORATEUR"
    tagline: "Tu vas vers l'inconnu quand les autres restent en terrain connu."
    desc: "Quand une enveloppe mystère te tendait les bras, tu l'as choisie. Les entrepreneurs comme toi découvrent des marchés que personne n'a encore vus."
  "O-":
    title: "L'ARTISAN"
    tagline: "Tu creuses ton sillon, et tu le creuses bien."
    desc: "Tu as préféré les valeurs sûres aux paris obscurs. Les entrepreneurs comme toi bâtissent des maisons solides en maîtrisant leur métier à fond."
  "C+":
    title: "L'ARCHITECTE"
    tagline: "Tu construis pour durer."
    desc: "Tu as sécurisé, planifié, épargné au bon moment. Les entrepreneurs comme toi transforment une idée en entreprise qui tient la distance."
  "C-":
    title: "LE SPRINTEUR"
    tagline: "Tu décides en mouvement."
    desc: "Tu as joué vite, saisi l'instant, improvisé sans trembler. Les entrepreneurs comme toi attrapent les opportunités avant qu'elles ne refroidissent."
  "E+":
    title: "LE NÉGOCIATEUR"
    tagline: "Tu tiens ta position sans te coucher ni tout casser."
    desc: "Face aux demandes abusives, tu as négocié plutôt que subir. Les entrepreneurs comme toi obtiennent ce que les autres n'osent pas demander."
  "E-":
    title: "LE STRATÈGE DISCRET"
    tagline: "Tu avances sans bruit et tu choisis tes batailles."
    desc: "Tu as laissé le tumulte aux autres et joué tes coups au bon moment. Les entrepreneurs comme toi gagnent des guerres sans faire de fracas."
  "A+":
    title: "LE FÉDÉRATEUR"
    tagline: "Tu mises sur ton équipe autant que sur toi."
    desc: "Tu as partagé, renfloué, joué collectif. Les entrepreneurs comme toi construisent des équipes qui déplacent des montagnes."
  "A-":
    title: "L'INDÉPENDANT"
    tagline: "Tu traces ta route."
    desc: "Tu as compté d'abord sur tes propres forces. Les entrepreneurs comme toi avancent vite parce qu'ils savent tout faire par eux-mêmes."
  "N+":
    title: "LE COMBATIF"
    tagline: "Tu encaisses et tu repars aussitôt."
    desc: "Après chaque coup dur, tu es reparti au combat. Les entrepreneurs comme toi ne restent jamais longtemps au tapis."
  "N-":
    title: "LE ROC"
    tagline: "Rien ne te fait dévier de ton cap."
    desc: "Les coups durs ne t'ont pas fait changer de jeu. Les entrepreneurs comme toi gardent la tête froide quand tout le monde panique."

nuances:
  "O+": "Avec en plus un vrai goût pour l'inconnu."
  "O-": "Avec en plus le souci de maîtriser ton terrain."
  "C+": "Avec en plus un solide sens de la construction."
  "C-": "Avec en plus une belle vitesse d'exécution."
  "E+": "Avec en plus du répondant dans la négociation."
  "E-": "Avec en plus l'art de choisir tes batailles."
  "A+": "Avec en plus l'esprit d'équipe chevillé au corps."
  "A-": "Avec en plus une vraie autonomie."
  "N+": "Avec en plus une sacrée capacité de rebond."
  "N-": "Avec en plus un calme à toute épreuve."

duos:
  jumeaux:
    title: "LES JUMEAUX"
    text: "Même instinct, même tempo. Vous n'avez pas besoin de vous parler pour vous comprendre."
  opposes:
    title: "LES OPPOSÉS COMPLÉMENTAIRES"
    text: "L'un voit ce que l'autre ne regarde pas. À deux, vous couvrez tout le terrain."
  meneur:
    title: "LE MENEUR ET LE PILIER"
    text: "L'un ouvre la voie, l'autre la consolide. Les grandes équipes se construisent comme ça."
  accelerateur:
    title: "L'ACCÉLÉRATEUR ET LE FREIN"
    text: "L'un pousse, l'autre dose. C'est exactement comme ça qu'on tient une course."
  equipage:
    title: "L'ÉQUIPAGE ÉQUILIBRÉ"
    text: "Ni jumeaux ni opposés : vous vous ajustez l'un à l'autre. C'est la marque des duos qui durent."
```

- [ ] **Step 2: Étendre copy.ts**

Dans `game/src/ui/copy.ts` : ajouter dans le bloc `gameOver`, sous la ligne `newSession: raw.gameOver.newSession as string,` (qui reste jusqu'à la Task 10), la ligne `reveal: raw.gameOver.reveal as string,` et ajouter à la fin de l'objet `COPY` :

```ts
  reveal: {
    title: raw.revealScreen.title as string,
    playerIs: (name: string) => t(raw.revealScreen.playerIs, { name }),
    refNote: raw.revealScreen.refNote as string,
    duoTitle: raw.revealScreen.duoTitle as string,
    end: raw.revealScreen.end as string,
  },
  profiles: raw.profiles as Record<string, { title: string; tagline: string; desc: string }>,
  nuances: raw.nuances as Record<string, string>,
  duos: raw.duos as Record<string, { title: string; text: string }>,
```

- [ ] **Step 3: Vérifier build et tests (tout doit rester vert — main.ts utilise encore newSession jusqu'à la Task 10)**

Run: `npm run build -w game && npm test -w game`
Expected: build OK, tests PASS.

- [ ] **Step 4: Commit**

```bash
git add game/src/ui/copy.yaml game/src/ui/copy.ts
git commit -m "Wording reveal — 10 profils, 10 nuances, 5 verdicts duo"
```

---

### Task 10: Écran de reveal et intégration session

**Files:**
- Create: `game/src/ui/reveal.ts`
- Modify: `game/src/main.ts`
- Modify: `game/src/style.css`

**Interfaces:**
- Consumes: `computeSessionReveal`, `SessionReveal`, `PoleKey` (`../profile`, Task 8), `COPY.reveal`/`profiles`/`nuances`/`duos`/`gameOver.reveal` (Task 9).
- Produces: `renderReveal(r: SessionReveal): string` et `PROFILE_ART: Record<PoleKey, string>` (noms de fichiers utilisés par la Task 12).

**Contexte main.ts :** l'état de session vit vers `main.ts:80-99` ; le `game_over` est traité au `case 'game_over'` (`main.ts:986-1001`) ; le dispatch des écrans dans `rebuild()` (`main.ts:204-252`, le game over : `if (s.phase === 'GAME_OVER') overlay.innerHTML = renderGameOver()`) ; les actions tactiles au `pointerdown` (`main.ts:1020-1149`, cases `replay` et `newsession`) ; `signature()` (`main.ts:195`) inclut déjà `uiScreen`, donc changer `uiScreen` déclenche le re-render.

- [ ] **Step 1: Créer ui/reveal.ts**

```ts
// game/src/ui/reveal.ts
// Écran de reveal de fin de session (spec ocean-1 §6) : deux cartes profil
// côte à côte + carte duo. Le wording vient de copy.yaml, jamais d'ici.

import type { PoleKey, SessionReveal } from '../profile';
import { COPY } from './copy';

export const PROFILE_ART: Record<PoleKey, string> = {
  'O+': 'profil-explorateur',
  'O-': 'profil-artisan',
  'C+': 'profil-architecte',
  'C-': 'profil-sprinteur',
  'E+': 'profil-negociateur',
  'E-': 'profil-stratege',
  'A+': 'profil-federateur',
  'A-': 'profil-independant',
  'N+': 'profil-combatif',
  'N-': 'profil-roc',
};

const ART = (name: string): string => `/art/${name}.png`;

export function renderReveal(r: SessionReveal): string {
  const cards = ([0, 1] as const)
    .map((i) => {
      const p = r.profiles[i];
      const c = COPY.profiles[p.profileKey];
      return `
        <div class="rv-card">
          <img class="rv-img" src="${ART(PROFILE_ART[p.profileKey])}" alt="" draggable="false">
          <div class="rv-who" style="color:${i === 0 ? 'var(--p1)' : 'var(--p2)'}">${COPY.reveal.playerIs(r.names[i])}</div>
          <h2 class="rv-title">${c.title}</h2>
          <div class="rv-tagline">${c.tagline}</div>
          <p class="rv-desc">${c.desc} ${COPY.nuances[p.secondaryKey]}</p>
        </div>`;
    })
    .join('');
  const duo = COPY.duos[r.duo];
  return `
    <div class="reveal">
      <h1 class="rv-h1">${COPY.reveal.title}</h1>
      <div class="rv-cards">${cards}</div>
      <div class="rv-duo">
        <div class="rv-duo-label">${COPY.reveal.duoTitle}</div>
        <div class="rv-duo-title">${duo.title}</div>
        <p class="rv-duo-text">${duo.text}</p>
      </div>
      <button class="primary" data-action="reveal-end">${COPY.reveal.end}</button>
      <div class="rv-note">${COPY.reveal.refNote}</div>
    </div>`;
}
```

- [ ] **Step 2: Câbler main.ts**

Cinq modifications :

a) Imports (en tête, à côté des imports existants) :

```ts
import { computeSessionReveal, type SessionReveal } from './profile';
import { renderReveal } from './ui/reveal';
```

b) État de session (vers `main.ts:84`, sous `let gamesPlayed = 0;`) :

```ts
let sessionLogs: GameLog[] = [];
let revealData: SessionReveal | null = null;
```

(ajouter `GameLog` à l'import de types moteur existant si absent)

c) Type d'écran (`main.ts:102`) :

```ts
type UiScreen = 'attract' | 'setup' | 'onboarding' | 'game' | 'reveal';
```

d) Dans le `case 'game_over':` (`main.ts:994-998`), mutualiser le log :

```ts
        try {
          const log = engine.toLog();
          sessionLogs.push(log);
          recordGame(log);
        } catch (err) {
          console.error('persistance locale de la partie impossible', err);
        }
```

e) Dans `renderGameOver()` (`main.ts:739`), remplacer le bouton newsession :

```ts
        <button class="secondary" data-action="reveal">${COPY.gameOver.reveal}</button>
```

puis retirer la clé `newSession` devenue morte : la ligne `newSession: "NOUVELLE SESSION"` de `copy.yaml` et la ligne `newSession: raw.gameOver.newSession as string,` de `copy.ts` (gardées vivantes par la Task 9 pour que chaque commit builde).

f) Dans `rebuild()` (`main.ts:252`) :

```ts
  if (s.phase === 'GAME_OVER')
    overlay.innerHTML = uiScreen === 'reveal' && revealData ? renderReveal(revealData) : renderGameOver();
```

g) Dans le `pointerdown` (`main.ts:1128`), remplacer le `case 'newsession':` par :

```ts
    case 'reveal':
      sfx.tap();
      try {
        revealData = computeSessionReveal(sessionLogs, CFG);
        uiScreen = 'reveal';
      } catch (err) {
        console.error('reveal impossible', err);
      }
      break;
    case 'reveal-end':
      sfx.tap();
      gamesPlayed = 0;
      bestValuation = 0;
      bestValuationGame = 0;
      sessionLogs = [];
      revealData = null;
      uiScreen = 'attract';
      setupFocus = 'p0';
      setupValues = { p0: '', p1: '', startup: '' };
      startupName = '';
      onbStep = [1, 1];
      onbReady = [false, false];
      onbDemoOpened = [false, false];
      onboardingSeen = false;
      engine = new GameEngine(CFG, newSeed(), [...COPY.defaultNames]);
      eventCursor = 0;
      cellResults = [new Map(), new Map()];
      break;
```

h) `signature()` (`main.ts:195-201`) inclut déjà `uiScreen` — vérifier, rien à faire.

- [ ] **Step 3: Styles**

Ajouter à la fin de `game/src/style.css` (réutiliser les variables existantes `--p1`, `--p2`, la carte `.go-card` sert de référence visuelle) :

```css
/* ---- Reveal de fin de session (profils OCEAN) ---- */
.reveal {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 18px;
  max-width: 1400px;
  margin: 0 auto;
  padding: 24px;
  text-align: center;
}
.rv-h1 { font-family: 'Alfa Slab One', serif; font-size: 44px; margin: 0; }
.rv-cards { display: flex; gap: 24px; width: 100%; justify-content: center; }
.rv-card {
  flex: 1;
  max-width: 560px;
  background: var(--paper, #f5edda);
  border-radius: 16px;
  padding: 20px;
  box-shadow: 0 6px 0 rgba(0, 0, 0, 0.18);
}
.rv-img { width: 160px; height: 160px; object-fit: contain; }
.rv-who { font-size: 20px; font-weight: 700; }
.rv-title { font-family: 'Alfa Slab One', serif; font-size: 34px; margin: 4px 0; }
.rv-tagline { font-style: italic; font-size: 18px; }
.rv-desc { font-size: 17px; line-height: 1.35; }
.rv-duo {
  background: rgba(0, 0, 0, 0.06);
  border-radius: 12px;
  padding: 14px 22px;
  max-width: 760px;
}
.rv-duo-label { font-size: 14px; letter-spacing: 2px; opacity: 0.7; }
.rv-duo-title { font-family: 'Alfa Slab One', serif; font-size: 24px; }
.rv-duo-text { font-size: 16px; margin: 6px 0 0; }
.rv-note { font-size: 13px; opacity: 0.65; }
```

- [ ] **Step 4: Vérifier build + tests**

Run: `npm run build -w game && npm test -w game`
Expected: build OK (plus d'erreur `newSession`), tests PASS.

- [ ] **Step 5: Vérification manuelle rapide**

Run: `nohup npm run dev -w game > /tmp/valorush-dev.log 2>&1 &` puis jouer une partie au navigateur (automatisation `pointerdown`) jusqu'au game over → taper « DÉCOUVRIR VOS PROFILS » → l'écran s'affiche (les images 404 tant que la Task 12 n'est pas passée, c'est attendu) → « TERMINER » → retour attract.

- [ ] **Step 6: Commit**

```bash
git add game/src/ui/reveal.ts game/src/main.ts game/src/style.css
git commit -m "Écran de reveal fin de session — profils OCEAN + verdict duo"
```

---

### Task 11: Personas bots et harnais de calibration sim:profiles

**Files:**
- Modify: `game/scripts/botGame.ts` (paramètre persona, rétro-compatible)
- Create: `game/scripts/simProfiles.ts`
- Modify: `game/package.json` (script `sim:profiles`), `package.json` racine (délégation)
- Modify (si la calibration l'exige): `game/src/profile/tuning.ts`

**Interfaces:**
- Consumes: `playBotGame(opensTarget, cutProb, seed)` existant (`game/scripts/botGame.ts:20`), `computeProfile`/`computeSessionReveal` (Task 8).
- Produces: `playBotGame(opensTarget: number, cutProb: number, seed: number, persona?: BotPersona, persona1?: BotPersona)` — `persona` pilote le joueur 0, `persona1` le joueur 1 (défaut : même persona que le joueur 0). Nécessaire pour les duos mixtes (verdicts opposés/meneur/accélérateur) :

```ts
export interface BotPersona {
  /** Surcharges par joueur des deux paramètres historiques (défaut : les arguments partagés). */
  opensTarget?: number;
  cutProb?: number;
  eventChoice?: 'accept' | 'negotiate' | 'refuse'; // défaut : aléatoire
  shopPolicy?: 'collab' | 'selfish' | 'safety' | 'none' | 'random'; // défaut random
  /** Fraction du don égalisateur versée quand le bot est le plus riche (0 = jamais). */
  givePolicy?: number;
  /** Ouvre la Mystère en priorité quand elle est disponible. */
  preferMystery?: boolean;
  /** Cadence de décision en ms (défaut 1000). */
  decisionMs?: number;
}
```

**Modifications de botGame.ts :** résoudre en tête de boucle `const P = (id: PlayerId) => (id === 0 ? persona : persona1 ?? persona) ?? {}` puis, pour chaque joueur, `opensTarget`/`cutProb` effectifs = surcharge du persona ?? arguments partagés. La cadence `t += DECISION_MS` devient `t += min des decisionMs des deux personas ?? 1000` (le pas de temps est global ; la latence par joueur vient du fait qu'un bot lent ne décide que quand `t` a avancé d'au moins son `decisionMs` depuis sa dernière décision — tenir un `lastDecision: [number, number]`). Dans la phase `ROUND`, si `P(p.id).preferMystery`, chercher d'abord une cellule Mystère non ouverte (`p.grid.findIndex((c) => !c.opened && c.type === 'MYSTERE')`, repli sur la première libre). Dans la phase `EVENT`, `P(p.id).eventChoice` remplace le tirage. Dans `ROUND_END` : `shopPolicy` — `collab` → `seminaire`, `selfish` → `rolex`, `safety` → `assurance`, `none` → rien, `random`/absent → comportement actuel ; puis si `givePolicy` > 0 et que le bot est plus riche que l'associé, `engine.adjustPending(p.id, 'give', givePolicy × (écart / 2))` avant le banking actuel.

- [ ] **Step 1: Test de non-régression + personas (échoue d'abord)**

Ajouter à `game/scripts/botGame.test.ts` :

```ts
import { computeProfile } from '../src/profile';

describe('personas', () => {
  it('la signature historique reste valide', () => {
    const { log } = playBotGame(4, 0.5, 42);
    expect(log.events.at(-1)?.t).toBe('game_over');
  });
  it('un persona négociateur ne répond que negotiate', () => {
    const { log } = playBotGame(4, 0.5, 42, { eventChoice: 'negotiate' });
    const choices = log.events.filter((e) => e.t === 'event_choice');
    expect(choices.length).toBeGreaterThan(0);
    expect(choices.every((e) => e.t === 'event_choice' && e.choice === 'negotiate')).toBe(true);
  });
  it('un persona fédérateur donne quand il est le plus riche', () => {
    const { log } = playBotGame(4, 0.5, 42, { givePolicy: 1, shopPolicy: 'collab' });
    const p = computeProfile(log, 0);
    expect(p.metrics.shopMirror).toBe(1);
  });
});
```

- [ ] **Step 2: Vérifier l'échec, implémenter, vérifier le passage**

Run: `npm test -w game -- run botGame`
Expected: FAIL puis, après implémentation des modifications décrites ci-dessus, PASS.

- [ ] **Step 3: Écrire simProfiles.ts**

```ts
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
```

- [ ] **Step 4: Ajouter les scripts npm**

`game/package.json`, bloc scripts, après `"sim"` :

```json
    "sim:profiles": "tsx scripts/simProfiles.ts"
```

`package.json` racine, après `"sim"` :

```json
    "sim:profiles": "npm run sim:profiles -w game"
```

- [ ] **Step 5: Lancer la calibration et ajuster tuning.ts**

Run: `npm run sim:profiles`
Critères d'acceptation (spec §10) :
- chaque persona ciblé sort son axe attendu en primaire dans **≥ 50 %** des parties ;
- population mixte : chaque profil entre **2 % et 30 %** (aucun mort, aucun hégémonique) ;
- les **5 verdicts duo** apparaissent.

Si un critère échoue : ajuster les **ancres/poids/seuils dans `tuning.ts`** (jamais le code de calcul), relancer, itérer. Consigner les valeurs finales retenues. Relancer ensuite `npm test -w game` (les tests d'ancres chiffrés des Tasks 2-6 utilisent `DEFAULT_PROFILE_TUNING` : si une ancre testée en dur a bougé, mettre à jour la valeur attendue du test).

- [ ] **Step 6: Commit**

```bash
git add game/scripts/botGame.ts game/scripts/botGame.test.ts game/scripts/simProfiles.ts game/package.json package.json game/src/profile/tuning.ts
git commit -m "Calibration ocean-1 — personas bots et harnais sim:profiles"
```

---

### Task 12: Assets — 10 illustrations de profil

**Files:**
- Create: `game/art/jobs-profils.json`
- Modify: `game/art/MANIFEST.md`, `game/public/art/LICENSES.md`
- Create: `game/public/art/profil-*.png` (10 fichiers)

**Interfaces:**
- Consumes: noms de fichiers de `PROFILE_ART` (Task 10) : `profil-explorateur`, `profil-artisan`, `profil-architecte`, `profil-sprinteur`, `profil-negociateur`, `profil-stratege`, `profil-federateur`, `profil-independant`, `profil-combatif`, `profil-roc`.

**Méthode obligatoire : lire `docs/assets.md` et `game/art/STYLE.md` avant toute génération.** Un sprite = un objet, aucun texte dans l'image, fond blanc, édition référencée sur l'ancre `envelope-kraft-closed` via `fal-ai/nano-banana-pro/edit` (MCP fal), aspect 1:1, détourage + trim ≤ 512 px via le post-traitement documenté, job rejouable dans `jobs-profils.json` (suivre le format de `game/art/jobs-v4.json`).

- [ ] **Step 1: Ajouter les 10 lignes au MANIFEST.md**

Objets retenus (un objet-allégorie par profil, style kraft) :

| Fichier | Objet |
|---|---|
| `profil-explorateur` | longue-vue en laiton |
| `profil-artisan` | rabot de menuisier en bois |
| `profil-architecte` | compas de dessin sur plan roulé |
| `profil-sprinteur` | chronomètre mécanique |
| `profil-negociateur` | stylo plume posé sur un contrat |
| `profil-stratege` | cavalier d'échecs en bois |
| `profil-federateur` | corde solidement nouée |
| `profil-independant` | boussole de poche |
| `profil-combatif` | gants de boxe en cuir |
| `profil-roc` | phare en pierre |

- [ ] **Step 2: Générer les 10 sprites** (MCP fal, méthode `docs/assets.md`), consigner chaque job dans `jobs-profils.json`, télécharger via `game/scripts/fetch-art.mjs`, post-traiter (détourage, trim alpha, ≤ 512 px), compléter `LICENSES.md`.

- [ ] **Step 3: Validation visuelle**

Relancer le dev server, aller jusqu'à l'écran de reveal, **prendre une capture d'écran et la relire réellement** (contraste, lisibilité, cohérence de style kraft — un test DOM ne suffit pas). Refaire les sprites ratés.

- [ ] **Step 4: Commit**

```bash
git add game/art/jobs-profils.json game/art/MANIFEST.md game/public/art/
git commit -m "Assets — 10 illustrations de profil OCEAN (pipeline fal.ai)"
```

---

### Task 13: Validation finale et documentation

**Files:**
- Modify: `docs/roadmap.md`, `docs/architecture.md`, `docs/gameplay.md` (section reveal si pertinente)

- [ ] **Step 1: Suite complète**

Run: `export PATH="/opt/homebrew/opt/node@22/bin:$PATH" && npm test && npm run build -w game && npm run sim:profiles`
Expected: tests PASS (game + server), build OK, critères de calibration tenus.

- [ ] **Step 2: E2E navigateur (spec §10.3)**

Serveur dev en `nohup`, automatisation au `pointerdown` : partie complète → game over → « DÉCOUVRIR VOS PROFILS » → vérifier : 2 cartes profil avec illustrations chargées (pas de 404), titres issus de copy.yaml, carte duo, bouton « TERMINER » → retour attract avec session remise à zéro (nouvelle partie possible). Capture d'écran du reveal relue visuellement.

- [ ] **Step 3: Documentation**

- `docs/roadmap.md` : passer « algo OCEAN » en fait, il reste vitrine + capture email + mise en service VPS.
- `docs/architecture.md` : décrire le pipeline `profile/` (metrics → ocean → assign/duo, tuning, référence §8) et l'écran reveal.
- Rappel serveur : rien à changer, mais noter dans `docs/serveur.md` (section contrat API) que `profile` est désormais au format ocean-1 (`profileKey`, `ocean`, `metrics`).

- [ ] **Step 4: Commit final**

```bash
git add docs/
git commit -m "Docs — profil ocean-1 (pipeline, reveal, roadmap)"
```
