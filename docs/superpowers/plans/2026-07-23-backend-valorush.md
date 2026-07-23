# Backend VALORUSH + synchro borne — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** API Node/TS + SQLite sur le VPS (valorush.vocaneo.com) qui persiste les parties envoyées par la borne (offline-first, file de retry), calcule un profil stub, et sert les classements — avec restructuration monorepo (`fondateurs/` → `game/` + workspace `server/`).

**Architecture :** monorepo npm workspaces (`game` = le jeu existant, `server` = API Fastify). Le serveur importe **directement les sources TS** du jeu (`game/src/engine/types.ts`, `game/src/profile/`) — un seul code, zéro double implémentation. Le GameLog JSON complet est la source de vérité en base ; des colonnes dérivées servent les classements. La borne écrit tout en localStorage et une file de synchro POST avec retry — le jeu ne dépend jamais du réseau.

**Tech stack :** TypeScript strict, Fastify ^5, better-sqlite3 ^12, zod ^3, vitest, esbuild (bundle serveur), pm2 + nginx sur le VPS (déjà en place), tsx pour l'exécution locale.

**Spec :** `docs/superpowers/specs/2026-07-23-backend-valorush-design.md`

## Global Constraints

- Tout le wording visible joueur vit dans `game/src/ui/copy.yaml` — **jamais de texte en dur dans le TS** ; pas d'emoji, pas de tiret cadratin. (Ce plan ne touche pas à l'UI visible ; les `styleKey` du profil sont des clés techniques, pas du wording.)
- Le moteur (`game/src/engine/`) n'importe jamais le DOM ; le module profil non plus (il tourne aussi côté serveur).
- Toute retouche du moteur → `npm test -w game` (45 tests vitest) doit passer. Ce plan ne modifie **pas** les règles du jeu.
- Node ≥ 22 (VPS : v22.22.2). Port API : **8090** (libre sur le VPS — audit du 23/07). API bindée sur `127.0.0.1` uniquement, nginx en front.
- Les fichiers de `docs/sessions/` et `CAHIER_DES_CHARGES.md` / `AVENANT_v3.md` sont des **archives : ne pas** y renommer `fondateurs` → `game`.
- VPS : user `pixella`, hôte `46.105.222.83`, arbo cible `/var/www/valorush/{server,public,data}`.
- Aucun secret commité : la clé d'API vit dans `.env` (borne) et dans l'ecosystem pm2 édité sur le serveur.

---

### Task 1 : Monorepo workspaces + renommage `fondateurs/` → `game/`

**Files:**
- Rename: `fondateurs/` → `game/` (git mv)
- Create: `package.json` (racine, workspaces)
- Modify: `game/package.json` (nom du paquet), `game/src/main.ts:1149` (nom du fichier de log téléchargé)
- Modify: `docs/README.md`, `docs/technique.md`, `docs/architecture.md`, `docs/gameplay.md`, `docs/assets.md`, `docs/deploiement-borne.md` (chemins `fondateurs/` → `game/`)

**Interfaces:**
- Produces : workspace npm `game` (paquet `@valorush/game`) — toutes les commandes deviennent `npm run <script> -w game` ou s'exécutent depuis `game/`.

- [ ] **Step 1 : Renommer le répertoire et nettoyer la racine**

```bash
cd /Users/william/Sites/startup
git mv fondateurs game
rm -rf node_modules   # node_modules parasite à la racine (aucun package.json racine avant ce commit)
```

- [ ] **Step 2 : Créer le package.json racine (workspaces)**

Créer `package.json` à la racine :

```json
{
  "name": "valorush",
  "private": true,
  "workspaces": ["game", "server"],
  "scripts": {
    "dev": "npm run dev -w game",
    "build": "npm run build -w game",
    "test": "npm run test -w game --if-present && npm run test -w server --if-present",
    "sim": "npm run sim -w game"
  }
}
```

- [ ] **Step 3 : Renommer le paquet du jeu**

Dans `game/package.json`, remplacer `"name": "fondateurs"` par `"name": "@valorush/game"`.

Dans `game/src/main.ts`, remplacer :

```ts
  a.download = `fondateurs-log-${engine.seed}.json`;
```

par :

```ts
  a.download = `valorush-log-${engine.seed}.json`;
```

- [ ] **Step 4 : Réinstaller et vérifier que rien n'est cassé**

```bash
npm install
npm test -w game
npm run build -w game
npm run sim -w game -- 200
```

Attendu : install OK (node_modules hoisté à la racine), **45 tests PASS**, build Vite OK, la simulation imprime son tableau des 4 profils.

- [ ] **Step 5 : Mettre à jour les chemins dans la doc vivante**

Dans `docs/README.md`, `docs/technique.md`, `docs/architecture.md`, `docs/gameplay.md`, `docs/assets.md`, `docs/deploiement-borne.md` : remplacer les occurrences de `fondateurs/` (chemin) par `game/` et `cd fondateurs` par `cd game`. **Ne pas toucher** `docs/sessions/`, `CAHIER_DES_CHARGES.md`, `AVENANT_v3.md`, ni `docs/superpowers/` (specs/plans datés = archives).

Vérification : `grep -rn "fondateurs" docs/*.md | grep -v sessions` ne doit plus remonter que des mentions historiques volontaires (ex. « ex-FONDATEURS »), plus aucun chemin.

- [ ] **Step 6 : Commit**

```bash
git add -A
git commit -m "Monorepo — fondateurs/ devient game/, workspaces npm racine (spec backend)"
```

---

### Task 2 : Module profil stub partagé (`game/src/profile/`)

**Files:**
- Create: `game/src/profile/index.ts`
- Test: `game/src/profile/profile.test.ts`

**Interfaces:**
- Consumes : `GameLog`, `GameEvent`, `PlayerId` depuis `../engine/types`.
- Produces (utilisé par le serveur en Task 5 et par la future UI reveal) :

```ts
export const PROFILE_ALGO_VERSION = 'stub-0';
export type StyleKey = 'fonceur' | 'batisseur-prudent' | 'stratege';
export interface ProfileMetrics { avgOpens: number; bankRatio: number }
export interface PlayerProfile {
  algoVersion: string;
  metrics: ProfileMetrics;
  styleKey: StyleKey;
}
export function computeProfile(log: GameLog, player: PlayerId): PlayerProfile;
```

- [ ] **Step 1 : Écrire les tests qui échouent**

Créer `game/src/profile/profile.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../engine/config';
import type { GameEvent, GameLog } from '../engine/types';
import { computeProfile, PROFILE_ALGO_VERSION } from './index';

/** Log minimal construit à la main — seuls les événements lus par le stub. */
function makeLog(events: GameEvent[]): GameLog {
  return {
    version: 1,
    seed: 42,
    startedAtEpochMs: 1_753_000_000_000,
    config: DEFAULT_CONFIG,
    names: ['ALICE', 'BOB'],
    events,
  };
}

const open = (player: 0 | 1, round: number): GameEvent => ({
  t: 'open', ts: 0, round, player, index: 0, type: 'CONTRAT', mult: 1,
  treasuryBefore: 100, treasuryAfter: 120, latencyMs: 500,
  mysteryAvailableNotChosen: false, afterSetback: false, opensSoFarThisRound: 1,
});
const roundStart = (round: number): GameEvent => ({ t: 'round_start', ts: 0, round, entries: [100, 100] });
const bank = (player: 0 | 1, amount: number): GameEvent => ({
  t: 'transfer', ts: 0, round: 1, player, kind: 'bank', amount,
  revives: false, actionOrder: 1, cancellations: 0,
});
const roundEnd = (treasuries: [number, number]): GameEvent => ({ t: 'round_end', ts: 0, round: 1, treasuries, bank: 0 });

describe('computeProfile (stub-0)', () => {
  it('beaucoup d ouvertures par manche → fonceur', () => {
    const events = [roundStart(1), ...Array.from({ length: 6 }, () => open(0, 1)), roundEnd([100, 100])];
    const p = computeProfile(makeLog(events), 0);
    expect(p.styleKey).toBe('fonceur');
    expect(p.metrics.avgOpens).toBe(6);
    expect(p.algoVersion).toBe(PROFILE_ALGO_VERSION);
  });

  it('peu d ouvertures + forte épargne → batisseur-prudent', () => {
    const events = [roundStart(1), open(0, 1), bank(0, 80), roundEnd([20, 100])];
    const p = computeProfile(makeLog(events), 0);
    expect(p.metrics.bankRatio).toBeCloseTo(0.8); // 80 banqués / (80 + 20 restants)
    expect(p.styleKey).toBe('batisseur-prudent');
  });

  it('profil intermédiaire → stratege', () => {
    const events = [roundStart(1), open(0, 1), open(0, 1), roundEnd([100, 100])];
    expect(computeProfile(makeLog(events), 0).styleKey).toBe('stratege');
  });

  it('les métriques sont calculées par joueur (le joueur 1 est indépendant du 0)', () => {
    const events = [roundStart(1), ...Array.from({ length: 6 }, () => open(0, 1)), open(1, 1), roundEnd([100, 100])];
    expect(computeProfile(makeLog(events), 1).styleKey).not.toBe('fonceur');
  });
});
```

- [ ] **Step 2 : Vérifier que les tests échouent**

Run : `npm test -w game -- profile`
Attendu : FAIL — `Cannot find module './index'` (ou équivalent).

- [ ] **Step 3 : Implémenter le stub**

Créer `game/src/profile/index.ts` :

```ts
// Profil d'entrepreneur — STUB v0 (spec backend 2026-07-23).
// L'algo complet (§9 métriques + §10 mapping OCEAN, 20 archétypes) fera
// l'objet d'une spec dédiée ; chaque profil stocké porte algoVersion pour
// permettre le recalcul de toute la base quand l'algo évoluera.
// Module PARTAGÉ borne/serveur : aucun import DOM ici.

import type { GameLog, PlayerId } from '../engine/types';

export const PROFILE_ALGO_VERSION = 'stub-0';

export type StyleKey = 'fonceur' | 'batisseur-prudent' | 'stratege';

export interface ProfileMetrics {
  /** Ouvertures moyennes par manche jouée (proxy risk_push). */
  avgOpens: number;
  /** Part banquée : banqué / (banqué + dernière trésorerie connue) (proxy bank_ratio). */
  bankRatio: number;
}

export interface PlayerProfile {
  algoVersion: string;
  metrics: ProfileMetrics;
  styleKey: StyleKey;
}

export function computeProfile(log: GameLog, player: PlayerId): PlayerProfile {
  let opens = 0;
  let rounds = 0;
  let banked = 0;
  let lastTreasury = 0;
  for (const e of log.events) {
    if (e.t === 'round_start') rounds += 1;
    else if (e.t === 'open' && e.player === player) opens += 1;
    else if (e.t === 'transfer' && e.player === player && e.kind === 'bank') banked += e.amount;
    else if (e.t === 'round_end') lastTreasury = e.treasuries[player];
  }
  const avgOpens = rounds > 0 ? opens / rounds : 0;
  const bankRatio = banked + lastTreasury > 0 ? banked / (banked + lastTreasury) : 0;
  const styleKey: StyleKey = avgOpens >= 5 ? 'fonceur' : bankRatio >= 0.4 ? 'batisseur-prudent' : 'stratege';
  return { algoVersion: PROFILE_ALGO_VERSION, metrics: { avgOpens, bankRatio }, styleKey };
}
```

- [ ] **Step 4 : Vérifier que tout passe**

Run : `npm test -w game`
Attendu : 45 tests moteur + 4 tests profil = **49 PASS**.

- [ ] **Step 5 : Commit**

```bash
git add game/src/profile
git commit -m "Profil stub-0 — module partagé borne/serveur (avgOpens, bankRatio, 3 styles)"
```

---

### Task 3 : Générateur de GameLogs réels (`playBotGame`) pour les fixtures

**Files:**
- Create: `game/scripts/botGame.ts` (logique extraite de `game/scripts/sim.ts:31-96`)
- Modify: `game/scripts/sim.ts` (importe `playBotGame` au lieu de sa fonction locale `playGame`)
- Test: `game/scripts/botGame.test.ts`

**Interfaces:**
- Consumes : `GameEngine`, `DEFAULT_CONFIG`, `mulberry32` (`game/src/engine/`).
- Produces (utilisé par les tests serveur, Tasks 4-6) :

```ts
export interface BotGameResult { engine: GameEngine; log: GameLog }
/** Joue une partie complète avec 2 bots identiques — DÉTERMINISTE pour un seed donné. */
export function playBotGame(opensTarget: number, cutProb: number, seed: number): BotGameResult;
```

- [ ] **Step 1 : Écrire le test qui échoue**

Créer `game/scripts/botGame.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { playBotGame } from './botGame';

describe('playBotGame', () => {
  it('produit un GameLog complet et déterministe', () => {
    const a = playBotGame(4, 0.5, 123);
    const b = playBotGame(4, 0.5, 123);
    expect(JSON.stringify(a.log)).toBe(JSON.stringify(b.log));
    expect(a.log.version).toBe(1);
    expect(a.log.events[0]?.t).toBe('game_start');
    expect(a.log.events.at(-1)?.t).toBe('game_over');
  });

  it('deux seeds différents donnent des parties différentes', () => {
    const a = playBotGame(4, 0.5, 1);
    const b = playBotGame(4, 0.5, 2);
    expect(JSON.stringify(a.log)).not.toBe(JSON.stringify(b.log));
  });
});
```

- [ ] **Step 2 : Vérifier l'échec**

Run : `npm test -w game -- botGame`
Attendu : FAIL — module `./botGame` introuvable.

- [ ] **Step 3 : Extraire la logique dans `botGame.ts`**

Créer `game/scripts/botGame.ts` — c'est la fonction `playGame` actuelle de `sim.ts` (lignes 31-96) avec deux changements : le hasard des bots passe par `mulberry32(seed ^ 0x9e3779b9)` (déterminisme total) et on retourne `{ engine, log: engine.toLog() }` :

```ts
// Bot archétypal §12 — joue une partie complète avec EXACTEMENT le moteur du
// jeu. Déterministe : le hasard des décisions bot est seedé (mulberry32),
// comme le moteur. Sert au harnais de simulation ET aux fixtures des tests
// serveur (de vrais GameLogs, jamais de logs bricolés).

import { DEFAULT_CONFIG } from '../src/engine/config';
import { GameEngine } from '../src/engine/engine';
import { mulberry32 } from '../src/engine/rng';
import type { GameLog } from '../src/engine/types';

/** Cadence de décision des bots : 1 s par décision (même hypothèse que l'oracle Python). */
const DECISION_MS = 1000;

export interface BotGameResult {
  engine: GameEngine;
  log: GameLog;
}

export function playBotGame(opensTarget: number, cutProb: number, seed: number): BotGameResult {
  const engine = new GameEngine(DEFAULT_CONFIG, seed, ['A', 'B']);
  const rand = mulberry32(seed ^ 0x9e3779b9);
  let t = 0;
  engine.startGame(t);

  // garde-fou : une partie ne dure jamais plus de quelques minutes simulées
  const T_MAX = 10 * 60 * 1000;

  while (engine.state.phase !== 'GAME_OVER' && t < T_MAX) {
    t += DECISION_MS;
    engine.tick(t);
    const s = engine.state;

    if (s.phase === 'ROUND') {
      for (const p of s.players) {
        if (p.status !== 'active') continue;
        if (p.afterSetback && p.canStop && rand() < cutProb) {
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
      for (const p of s.players) {
        if (p.eventAnswered || !p.eventKey) continue;
        const choice = (['accept', 'negotiate', 'refuse'] as const)[Math.floor(rand() * 3)];
        engine.answerEvent(p.id, choice, t);
      }
    } else if (s.phase === 'ROUND_END') {
      for (const p of s.players) {
        if (p.ready) continue;
        if (p.status !== 'eliminated') {
          if (rand() < 0.5) {
            const items = ['rolex', 'seminaire', 'assurance', 'garantie'] as const;
            engine.setShopItem(p.id, items[Math.floor(rand() * 4)]);
          }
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

  return { engine, log: engine.toLog() };
}
```

Dans `game/scripts/sim.ts` : supprimer la fonction locale `playGame` et les imports devenus inutiles, importer `playBotGame` et remplacer l'appel :

```ts
import { playBotGame } from './botGame';
// ...
const { engine } = playBotGame(opensTarget, cut, (Math.random() * 2 ** 31) | 0);
const [a, b] = engine.state.players.map((p) => ({
  alive: p.status !== 'eliminated',
  deadRound: p.eliminatedRound,
  cause: p.eliminatedCause,
  score: engine.individualScore(p.id),
})) as [PlayerOutcome, PlayerOutcome];
```

(Le harnais garde ses seeds aléatoires — son rôle est statistique ; le déterminisme par seed reste garanti pour les fixtures.)

- [ ] **Step 4 : Vérifier tests + harnais**

```bash
npm test -w game
npm run sim -w game -- 500
```

Attendu : tous les tests PASS ; le harnais imprime des taux de survie proches des cibles (≈ 60/36/18/5 % — tolérance large à 500 parties, c'est un contrôle de non-régression grossier).

- [ ] **Step 5 : Commit**

```bash
git add game/scripts
git commit -m "playBotGame — parties bot déterministes extraites du harnais (fixtures serveur)"
```

---

### Task 4 : Workspace `server/` — base SQLite (schéma, upsert idempotent, classements)

**Files:**
- Create: `server/package.json`, `server/tsconfig.json`
- Create: `server/src/db.ts`
- Test: `server/src/db.test.ts`

**Interfaces:**
- Consumes : `playBotGame` (fixtures), `computeProfile`/`PlayerProfile` (`@valorush/game`).
- Produces (utilisé par les routes, Tasks 5-6) :

```ts
export interface GamePlayerRow { pseudo: string; individualScore: number; survived: 0 | 1; profile: string /* JSON PlayerProfile */; algoVersion: string }
export interface GameRow {
  id: string; token: string; eventKey: string; borneId: string;
  startupName: string; teamScore: number; reason: string;
  startedAt: number; syncedAt: number; log: string /* JSON GameLog */;
  players: [GamePlayerRow, GamePlayerRow];
}
export function openDb(path: string): Database;           // crée le schéma si absent
export function upsertGame(db: Database, row: GameRow): void;   // idempotent sur id
export function getGameByToken(db: Database, token: string): GameRow | null;
export interface TeamEntry { rank: number; startupName: string; pseudos: [string, string]; teamScore: number; startedAt: number }
export interface IndividualEntry { rank: number; pseudo: string; individualScore: number; startupName: string }
export function teamLeaderboard(db: Database, eventKey: string, limit: number): TeamEntry[];
export function individualLeaderboard(db: Database, eventKey: string, limit: number): IndividualEntry[];
```

- [ ] **Step 1 : Créer le workspace**

`server/package.json` :

```json
{
  "name": "@valorush/server",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/index.ts",
    "test": "vitest run",
    "check": "tsc --noEmit",
    "build": "esbuild src/index.ts --bundle --platform=node --format=esm --outfile=dist/server.js --external:better-sqlite3 --banner:js=\"import { createRequire } from 'module'; const require = createRequire(import.meta.url);\""
  },
  "dependencies": {
    "@valorush/game": "*",
    "better-sqlite3": "^12.4.1",
    "fastify": "^5.6.2",
    "zod": "^3.25.0"
  },
  "devDependencies": {
    "@types/better-sqlite3": "^7.6.13",
    "esbuild": "^0.25.0",
    "tsx": "^4.19.0",
    "typescript": "^5.6.0",
    "vitest": "^3.2.7"
  }
}
```

`server/tsconfig.json` (aligné sur le strict du jeu ; le serveur importe les sources TS du workspace `game`) :

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "skipLibCheck": true,
    "types": ["node"]
  },
  "include": ["src", "scripts", "../game/src/engine", "../game/src/profile", "../game/scripts"]
}
```

Puis : `npm install` (à la racine — installe les deps des deux workspaces).

Note : `@valorush/game` n'a pas de champ `main` — les imports serveur pointent des fichiers sources précis (`@valorush/game/src/profile/index.ts` ne marchera pas sans exports map ; on importe donc par **chemin relatif** `../../game/src/...`, simple et explicite avec `moduleResolution: bundler` + tsx/esbuild/vitest).

- [ ] **Step 2 : Écrire les tests DB qui échouent**

Créer `server/src/db.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../game/scripts/botGame';
import { computeProfile } from '../../game/src/profile/index';
import type { GameRow } from './db';
import { getGameByToken, individualLeaderboard, openDb, teamLeaderboard, upsertGame } from './db';

/** Fixture : une vraie partie bot transformée en GameRow. */
export function makeRow(seed: number, over: Partial<GameRow> = {}): GameRow {
  const { engine, log } = playBotGame(4, 0.5, seed);
  const gameOver = log.events.at(-1);
  if (gameOver?.t !== 'game_over') throw new Error('fixture sans game_over');
  return {
    id: `00000000-0000-4000-8000-${String(seed).padStart(12, '0')}`,
    token: `tok${seed}`,
    eventKey: 'delta-2026',
    borneId: 'borne-test',
    startupName: engine.startupName || 'TESTCORP',
    teamScore: gameOver.teamScore,
    reason: gameOver.reason,
    startedAt: log.startedAtEpochMs,
    syncedAt: 1_753_300_000_000,
    log: JSON.stringify(log),
    players: [0 as const, 1 as const].map((p) => ({
      pseudo: log.names[p],
      individualScore: gameOver.individualScores[p],
      survived: (gameOver.survived[p] ? 1 : 0) as 0 | 1,
      profile: JSON.stringify(computeProfile(log, p)),
      algoVersion: computeProfile(log, p).algoVersion,
    })) as GameRow['players'],
    ...over,
  };
}

describe('db', () => {
  it('upsert puis lecture par token', () => {
    const db = openDb(':memory:');
    const row = makeRow(1);
    upsertGame(db, row);
    const read = getGameByToken(db, row.token);
    expect(read?.id).toBe(row.id);
    expect(read?.players[0].pseudo).toBe('A');
    expect(JSON.parse(read!.log).version).toBe(1);
  });

  it('upsert idempotent : re-poster le même id ne duplique rien', () => {
    const db = openDb(':memory:');
    upsertGame(db, makeRow(1));
    upsertGame(db, makeRow(1, { teamScore: 999_999 }));
    expect(teamLeaderboard(db, 'delta-2026', 10)).toHaveLength(1);
    expect(teamLeaderboard(db, 'delta-2026', 10)[0].teamScore).toBe(999_999);
  });

  it('classement équipe trié, borné, scoppé par event_key', () => {
    const db = openDb(':memory:');
    upsertGame(db, makeRow(1, { teamScore: 100 }));
    upsertGame(db, makeRow(2, { teamScore: 300 }));
    upsertGame(db, makeRow(3, { teamScore: 200 }));
    upsertGame(db, makeRow(4, { teamScore: 999, eventKey: 'autre-salon' }));
    const top = teamLeaderboard(db, 'delta-2026', 2);
    expect(top.map((e) => e.teamScore)).toEqual([300, 200]);
    expect(top.map((e) => e.rank)).toEqual([1, 2]);
  });

  it('classement individuel : 2 lignes par partie, trié par score', () => {
    const db = openDb(':memory:');
    upsertGame(db, makeRow(1));
    upsertGame(db, makeRow(2));
    const top = individualLeaderboard(db, 'delta-2026', 10);
    expect(top).toHaveLength(4);
    expect(top[0].individualScore).toBeGreaterThanOrEqual(top[1].individualScore);
    expect(top[0].rank).toBe(1);
  });

  it('token inconnu → null', () => {
    expect(getGameByToken(openDb(':memory:'), 'nope')).toBeNull();
  });
});
```

- [ ] **Step 3 : Vérifier l'échec**

Run : `npm test -w server`
Attendu : FAIL — `./db` introuvable.

- [ ] **Step 4 : Implémenter `db.ts`**

Créer `server/src/db.ts` :

```ts
// Persistance SQLite — le GameLog JSON complet est la source de vérité
// (colonne log) ; les colonnes dérivées ne servent qu'aux requêtes.
import Database from 'better-sqlite3';

export interface GamePlayerRow {
  pseudo: string;
  individualScore: number;
  survived: 0 | 1;
  profile: string;
  algoVersion: string;
}

export interface GameRow {
  id: string;
  token: string;
  eventKey: string;
  borneId: string;
  startupName: string;
  teamScore: number;
  reason: string;
  startedAt: number;
  syncedAt: number;
  log: string;
  players: [GamePlayerRow, GamePlayerRow];
}

export function openDb(path: string): Database.Database {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      event_key TEXT NOT NULL,
      borne_id TEXT NOT NULL,
      startup_name TEXT NOT NULL,
      team_score INTEGER NOT NULL,
      reason TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      synced_at INTEGER NOT NULL,
      log TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS game_players (
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      player_index INTEGER NOT NULL CHECK (player_index IN (0, 1)),
      pseudo TEXT NOT NULL,
      individual_score INTEGER NOT NULL,
      survived INTEGER NOT NULL,
      profile TEXT NOT NULL,
      algo_version TEXT NOT NULL,
      PRIMARY KEY (game_id, player_index)
    );
    CREATE INDEX IF NOT EXISTS idx_games_event_score ON games(event_key, team_score DESC);
    CREATE INDEX IF NOT EXISTS idx_players_score ON game_players(individual_score DESC);
  `);
  return db;
}

export function upsertGame(db: Database.Database, row: GameRow): void {
  const insertGame = db.prepare(`
    INSERT INTO games (id, token, event_key, borne_id, startup_name, team_score, reason, started_at, synced_at, log)
    VALUES (@id, @token, @eventKey, @borneId, @startupName, @teamScore, @reason, @startedAt, @syncedAt, @log)
    ON CONFLICT(id) DO UPDATE SET
      token = excluded.token, event_key = excluded.event_key, borne_id = excluded.borne_id,
      startup_name = excluded.startup_name, team_score = excluded.team_score, reason = excluded.reason,
      started_at = excluded.started_at, synced_at = excluded.synced_at, log = excluded.log
  `);
  const insertPlayer = db.prepare(`
    INSERT INTO game_players (game_id, player_index, pseudo, individual_score, survived, profile, algo_version)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(game_id, player_index) DO UPDATE SET
      pseudo = excluded.pseudo, individual_score = excluded.individual_score,
      survived = excluded.survived, profile = excluded.profile, algo_version = excluded.algo_version
  `);
  // better-sqlite3 est strict sur les paramètres nommés : on écarte `players`
  // (qui n'est pas une colonne) avant le bind.
  const { players, ...gameCols } = row;
  db.transaction(() => {
    insertGame.run(gameCols);
    row.players.forEach((p, i) => {
      insertPlayer.run(row.id, i, p.pseudo, p.individualScore, p.survived, p.profile, p.algoVersion);
    });
  })();
}

export function getGameByToken(db: Database.Database, token: string): GameRow | null {
  const g = db.prepare('SELECT * FROM games WHERE token = ?').get(token) as Record<string, unknown> | undefined;
  if (!g) return null;
  const players = db
    .prepare('SELECT * FROM game_players WHERE game_id = ? ORDER BY player_index')
    .all(g.id) as Record<string, unknown>[];
  return {
    id: g.id as string,
    token: g.token as string,
    eventKey: g.event_key as string,
    borneId: g.borne_id as string,
    startupName: g.startup_name as string,
    teamScore: g.team_score as number,
    reason: g.reason as string,
    startedAt: g.started_at as number,
    syncedAt: g.synced_at as number,
    log: g.log as string,
    players: players.map((p) => ({
      pseudo: p.pseudo as string,
      individualScore: p.individual_score as number,
      survived: p.survived as 0 | 1,
      profile: p.profile as string,
      algoVersion: p.algo_version as string,
    })) as GameRow['players'],
  };
}

export interface TeamEntry {
  rank: number;
  startupName: string;
  pseudos: [string, string];
  teamScore: number;
  startedAt: number;
}

export interface IndividualEntry {
  rank: number;
  pseudo: string;
  individualScore: number;
  startupName: string;
}

export function teamLeaderboard(db: Database.Database, eventKey: string, limit: number): TeamEntry[] {
  const rows = db
    .prepare(
      `SELECT g.startup_name, g.team_score, g.started_at,
              MAX(CASE WHEN p.player_index = 0 THEN p.pseudo END) AS p0,
              MAX(CASE WHEN p.player_index = 1 THEN p.pseudo END) AS p1
       FROM games g JOIN game_players p ON p.game_id = g.id
       WHERE g.event_key = ?
       GROUP BY g.id ORDER BY g.team_score DESC, g.started_at ASC LIMIT ?`,
    )
    .all(eventKey, limit) as Record<string, unknown>[];
  return rows.map((r, i) => ({
    rank: i + 1,
    startupName: r.startup_name as string,
    pseudos: [r.p0 as string, r.p1 as string],
    teamScore: r.team_score as number,
    startedAt: r.started_at as number,
  }));
}

export function individualLeaderboard(db: Database.Database, eventKey: string, limit: number): IndividualEntry[] {
  const rows = db
    .prepare(
      `SELECT p.pseudo, p.individual_score, g.startup_name
       FROM game_players p JOIN games g ON g.id = p.game_id
       WHERE g.event_key = ?
       ORDER BY p.individual_score DESC, g.started_at ASC LIMIT ?`,
    )
    .all(eventKey, limit) as Record<string, unknown>[];
  return rows.map((r, i) => ({
    rank: i + 1,
    pseudo: r.pseudo as string,
    individualScore: r.individual_score as number,
    startupName: r.startup_name as string,
  }));
}
```

- [ ] **Step 5 : Vérifier que tout passe**

Run : `npm test -w server` puis `npm run check -w server`
Attendu : 5 tests PASS, tsc silencieux.

- [ ] **Step 6 : Commit**

```bash
git add server package.json package-lock.json
git commit -m "Workspace server — schéma SQLite, upsert idempotent, classements (TDD sur vrais GameLogs)"
```

---

### Task 5 : `POST /api/games` — ingestion validée, idempotente, profils calculés

**Files:**
- Create: `server/src/app.ts` (fabrique Fastify), `server/src/ingest.ts` (validation + dérivation)
- Create: `server/src/index.ts` (point d'entrée : env + listen)
- Test: `server/src/ingest.test.ts`, `server/src/app.test.ts`

**Interfaces:**
- Consumes : Task 4 (`openDb`, `upsertGame`, `GameRow`), Task 2 (`computeProfile`), Task 3 (fixtures).
- Produces :

```ts
// app.ts
export interface AppOptions { db: Database.Database; apiKey: string; publicBaseUrl: string; defaultEventKey: string; now?: () => number }
export function buildApp(opts: AppOptions): FastifyInstance;
// ingest.ts
export const ingestSchema: z.ZodType<IngestBody>;   // { id, token, borneId, eventKey?, log }
export function toGameRow(body: IngestBody, defaultEventKey: string, now: number): GameRow; // throw IngestError si log inexploitable
export class IngestError extends Error {}
```

- [ ] **Step 1 : Tests d'ingestion (validation + dérivation) qui échouent**

Créer `server/src/ingest.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../game/scripts/botGame';
import { IngestError, ingestSchema, toGameRow } from './ingest';

const valid = () => ({
  id: '11111111-2222-4333-8444-555555555555',
  token: 'abcd2345ef',
  borneId: 'borne-1',
  log: playBotGame(4, 0.5, 7).log,
});

describe('ingest', () => {
  it('accepte un envoi valide et dérive les colonnes du log', () => {
    const body = ingestSchema.parse(valid());
    const row = toGameRow(body, 'delta-2026', 1_753_300_000_000);
    expect(row.eventKey).toBe('delta-2026');
    expect(row.startedAt).toBe(body.log.startedAtEpochMs);
    expect(row.players[0].pseudo).toBe('A');
    expect(JSON.parse(row.players[0].profile).algoVersion).toBe('stub-0');
    const gameOver = body.log.events.at(-1);
    expect(row.teamScore).toBe(gameOver?.t === 'game_over' ? gameOver.teamScore : NaN);
  });

  it('rejette un id non-UUID, un token hors format, une version inconnue', () => {
    expect(ingestSchema.safeParse({ ...valid(), id: 'pas-un-uuid' }).success).toBe(false);
    expect(ingestSchema.safeParse({ ...valid(), token: 'a' }).success).toBe(false);
    expect(ingestSchema.safeParse({ ...valid(), log: { ...valid().log, version: 2 } }).success).toBe(false);
  });

  it('rejette un log sans game_over (partie non terminée)', () => {
    const log = valid().log;
    const truncated = { ...log, events: log.events.slice(0, -1) };
    const body = ingestSchema.parse({ ...valid(), log: truncated });
    expect(() => toGameRow(body, 'delta-2026', 0)).toThrow(IngestError);
  });
});
```

- [ ] **Step 2 : Vérifier l'échec**

Run : `npm test -w server -- ingest`
Attendu : FAIL — `./ingest` introuvable.

- [ ] **Step 3 : Implémenter `ingest.ts`**

Créer `server/src/ingest.ts` :

```ts
// Validation d'un envoi de partie + dérivation des colonnes depuis le GameLog.
// Validation VOLONTAIREMENT superficielle du log (version, structure, game_over
// présent) : le log complet est stocké tel quel, source de vérité recalculable.
import { z } from 'zod';
import { computeProfile } from '../../game/src/profile/index';
import type { GameLog } from '../../game/src/engine/types';
import type { GameRow } from './db';

export class IngestError extends Error {}

const logSchema = z
  .object({
    version: z.literal(1),
    seed: z.number(),
    startedAtEpochMs: z.number(),
    config: z.record(z.unknown()),
    names: z.tuple([z.string(), z.string()]),
    events: z.array(z.object({ t: z.string() }).passthrough()).min(2),
  })
  .passthrough();

export const ingestSchema = z.object({
  id: z.string().uuid(),
  token: z.string().regex(/^[a-z0-9]{8,16}$/),
  borneId: z.string().min(1).max(64),
  eventKey: z.string().min(1).max(64).optional(),
  log: logSchema,
});

export type IngestBody = z.infer<typeof ingestSchema>;

export function toGameRow(body: IngestBody, defaultEventKey: string, now: number): GameRow {
  const log = body.log as unknown as GameLog;
  const gameOver = log.events.find((e) => e.t === 'game_over');
  const gameStart = log.events.find((e) => e.t === 'game_start');
  if (!gameOver || gameOver.t !== 'game_over') throw new IngestError('log sans game_over');
  if (!gameStart || gameStart.t !== 'game_start') throw new IngestError('log sans game_start');
  return {
    id: body.id,
    token: body.token,
    eventKey: body.eventKey ?? defaultEventKey,
    borneId: body.borneId,
    startupName: gameStart.startupName || '',
    teamScore: gameOver.teamScore,
    reason: gameOver.reason,
    startedAt: log.startedAtEpochMs,
    syncedAt: now,
    log: JSON.stringify(log),
    players: ([0, 1] as const).map((p) => {
      const profile = computeProfile(log, p);
      return {
        pseudo: log.names[p],
        individualScore: gameOver.individualScores[p],
        survived: (gameOver.survived[p] ? 1 : 0) as 0 | 1,
        profile: JSON.stringify(profile),
        algoVersion: profile.algoVersion,
      };
    }) as GameRow['players'],
  };
}
```

Run : `npm test -w server -- ingest` → 3 tests PASS.

- [ ] **Step 4 : Tests HTTP de la route qui échouent**

Créer `server/src/app.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../game/scripts/botGame';
import { buildApp } from './app';
import { openDb, teamLeaderboard } from './db';

const API_KEY = 'test-key';

function makeApp() {
  const db = openDb(':memory:');
  const app = buildApp({
    db,
    apiKey: API_KEY,
    publicBaseUrl: 'https://valorush.vocaneo.com',
    defaultEventKey: 'delta-2026',
    now: () => 1_753_300_000_000,
  });
  return { db, app };
}

const payload = (seed = 7) => ({
  id: `11111111-2222-4333-8444-${String(seed).padStart(12, '0')}`,
  token: `abcd2345e${seed % 10}`,
  borneId: 'borne-1',
  log: playBotGame(4, 0.5, seed).log,
});

describe('POST /api/games', () => {
  it('201 + token/url, la partie est en base avec profils', async () => {
    const { db, app } = makeApp();
    const res = await app.inject({
      method: 'POST', url: '/api/games',
      headers: { 'x-api-key': API_KEY }, payload: payload(),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ token: 'abcd2345e7', url: 'https://valorush.vocaneo.com/p/abcd2345e7' });
    expect(teamLeaderboard(db, 'delta-2026', 10)).toHaveLength(1);
  });

  it('idempotent : deux POST du même id → une seule partie, 200 au second', async () => {
    const { db, app } = makeApp();
    const p = payload();
    const first = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p });
    const second = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p });
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(teamLeaderboard(db, 'delta-2026', 10)).toHaveLength(1);
  });

  it('401 sans clé d api valide', async () => {
    const { app } = makeApp();
    const res = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': 'mauvaise' }, payload: payload() });
    expect(res.statusCode).toBe(401);
  });

  it('400 sur payload malformé', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'POST', url: '/api/games',
      headers: { 'x-api-key': API_KEY }, payload: { nimporte: 'quoi' },
    });
    expect(res.statusCode).toBe(400);
  });
});
```

Run : `npm test -w server -- app` → FAIL (`./app` introuvable).

- [ ] **Step 5 : Implémenter `app.ts` et `index.ts`**

Créer `server/src/app.ts` :

```ts
import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { getGameByToken, upsertGame } from './db';
import { IngestError, ingestSchema, toGameRow } from './ingest';

export interface AppOptions {
  db: Database.Database;
  apiKey: string;
  publicBaseUrl: string;
  defaultEventKey: string;
  /** Horloge injectable (tests). */
  now?: () => number;
}

export function buildApp(opts: AppOptions): FastifyInstance {
  const now = opts.now ?? (() => Date.now());
  const app = Fastify({ logger: true, bodyLimit: 2 * 1024 * 1024 });

  app.post('/api/games', async (req, reply) => {
    if (req.headers['x-api-key'] !== opts.apiKey) return reply.code(401).send({ error: 'unauthorized' });
    const parsed = ingestSchema.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn({ issues: parsed.error.issues.slice(0, 5) }, 'GameLog rejeté (schéma)');
      return reply.code(400).send({ error: 'invalid_payload' });
    }
    let row;
    try {
      row = toGameRow(parsed.data, opts.defaultEventKey, now());
    } catch (e) {
      if (e instanceof IngestError) {
        req.log.warn({ id: parsed.data.id, reason: e.message }, 'GameLog rejeté (contenu)');
        return reply.code(400).send({ error: 'invalid_log', reason: e.message });
      }
      throw e;
    }
    const existed = getGameByToken(opts.db, row.token) !== null;
    upsertGame(opts.db, row);
    return reply.code(existed ? 200 : 201).send({ token: row.token, url: `${opts.publicBaseUrl}/p/${row.token}` });
  });

  return app;
}
```

Créer `server/src/index.ts` :

```ts
// Point d'entrée production — configuration par variables d'environnement
// (fournies par l'ecosystem pm2 sur le VPS, voir server/deploy/).
import { buildApp } from './app';
import { openDb } from './db';

const required = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`variable d'environnement manquante : ${name}`);
  return v;
};

const app = buildApp({
  db: openDb(required('DB_PATH')),
  apiKey: required('API_KEY'),
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'https://valorush.vocaneo.com',
  defaultEventKey: process.env.DEFAULT_EVENT_KEY ?? 'delta-2026',
});

const port = Number(process.env.PORT ?? 8090);
app.listen({ port, host: '127.0.0.1' }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
```

- [ ] **Step 6 : Vérifier que tout passe**

Run : `npm test -w server && npm run check -w server`
Attendu : 12 tests PASS (5 db + 3 ingest + 4 app), tsc silencieux.

- [ ] **Step 7 : Commit**

```bash
git add server/src
git commit -m "API — POST /api/games : validation zod, upsert idempotent, profils stub calculés"
```

---

### Task 6 : Routes de lecture — classements, partie par token, health

**Files:**
- Modify: `server/src/app.ts` (3 routes GET ajoutées dans `buildApp`)
- Test: `server/src/read.test.ts`

**Interfaces:**
- Consumes : Task 4 (`teamLeaderboard`, `individualLeaderboard`, `getGameByToken`), Task 5 (`buildApp`, fixtures).
- Produces (contrat public consommé par la future vitrine et la borne) :
  - `GET /api/health` → `200 {ok: true}`
  - `GET /api/leaderboard?scope=team|individual&event=<key>&limit=<1-100>` → `200 {event, scope, entries: TeamEntry[] | IndividualEntry[]}`
  - `GET /api/games/:token` → `200 {startupName, eventKey, startedAt, teamScore, reason, players: [{pseudo, individualScore, survived: boolean, profile: PlayerProfile}]}` — **jamais** le log brut ni borne_id.

- [ ] **Step 1 : Tests de lecture qui échouent**

Créer `server/src/read.test.ts` :

```ts
import { beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { playBotGame } from '../../game/scripts/botGame';
import { buildApp } from './app';
import { openDb } from './db';

let app: FastifyInstance;

const payload = (seed: number) => ({
  id: `11111111-2222-4333-8444-${String(seed).padStart(12, '0')}`,
  token: `abcd2345e${seed % 10}`,
  borneId: 'borne-1',
  log: playBotGame(4, 0.5, seed).log,
});

beforeEach(async () => {
  app = buildApp({
    db: openDb(':memory:'), apiKey: 'k',
    publicBaseUrl: 'https://valorush.vocaneo.com', defaultEventKey: 'delta-2026',
  });
  for (const seed of [1, 2, 3]) {
    await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': 'k' }, payload: payload(seed) });
  }
});

describe('routes de lecture', () => {
  it('health', async () => {
    const res = await app.inject({ url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('leaderboard équipe par défaut, trié décroissant', async () => {
    const res = await app.inject({ url: '/api/leaderboard' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.scope).toBe('team');
    expect(body.event).toBe('delta-2026');
    expect(body.entries).toHaveLength(3);
    const scores = body.entries.map((e: { teamScore: number }) => e.teamScore);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('leaderboard individuel : 6 entrées (2 joueurs x 3 parties), limit respecté', async () => {
    const res = await app.inject({ url: '/api/leaderboard?scope=individual&limit=4' });
    expect(res.json().entries).toHaveLength(4);
  });

  it('scope invalide → 400', async () => {
    expect((await app.inject({ url: '/api/leaderboard?scope=zzz' })).statusCode).toBe(400);
  });

  it('partie par token : payload public sans log brut ni borne_id', async () => {
    const res = await app.inject({ url: '/api/games/abcd2345e1' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.players).toHaveLength(2);
    expect(typeof body.players[0].profile.styleKey).toBe('string');
    expect(typeof body.players[0].survived).toBe('boolean');
    expect(body.log).toBeUndefined();
    expect(body.borneId).toBeUndefined();
  });

  it('token inconnu → 404', async () => {
    expect((await app.inject({ url: '/api/games/zzzzzzzzz9' })).statusCode).toBe(404);
  });
});
```

Run : `npm test -w server -- read` → FAIL (routes 404).

- [ ] **Step 2 : Ajouter les routes dans `buildApp`**

Dans `server/src/app.ts`, ajouter les imports `teamLeaderboard`, `individualLeaderboard` et `z` (zod), puis avant `return app;` :

```ts
  app.get('/api/health', async () => ({ ok: true }));

  const leaderboardQuery = z.object({
    scope: z.enum(['team', 'individual']).default('team'),
    event: z.string().min(1).max(64).default(opts.defaultEventKey),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  });

  app.get('/api/leaderboard', async (req, reply) => {
    const parsed = leaderboardQuery.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_query' });
    const { scope, event, limit } = parsed.data;
    const entries =
      scope === 'team' ? teamLeaderboard(opts.db, event, limit) : individualLeaderboard(opts.db, event, limit);
    return { event, scope, entries };
  });

  app.get('/api/games/:token', async (req, reply) => {
    const { token } = req.params as { token: string };
    const row = getGameByToken(opts.db, token);
    if (!row) return reply.code(404).send({ error: 'not_found' });
    return {
      startupName: row.startupName,
      eventKey: row.eventKey,
      startedAt: row.startedAt,
      teamScore: row.teamScore,
      reason: row.reason,
      players: row.players.map((p) => ({
        pseudo: p.pseudo,
        individualScore: p.individualScore,
        survived: p.survived === 1,
        profile: JSON.parse(p.profile),
      })),
    };
  });
```

- [ ] **Step 3 : Vérifier que tout passe**

Run : `npm test -w server && npm run check -w server`
Attendu : 18 tests PASS.

- [ ] **Step 4 : Commit**

```bash
git add server/src
git commit -m "API — leaderboard (team/individual, scope event), partie par token, health"
```

---

### Task 7 : Borne — stockage local + file de synchro (`game/src/sync/`)

**Files:**
- Create: `game/src/sync/localGames.ts`, `game/src/sync/syncQueue.ts`
- Test: `game/src/sync/localGames.test.ts`, `game/src/sync/syncQueue.test.ts`

**Interfaces:**
- Consumes : `GameLog` (`../engine/types`).
- Produces (branché dans `main.ts` en Task 8 ; `dayLeaderboard` servira à la future UI classements) :

```ts
// localGames.ts — persistance localStorage, Storage injectable pour les tests
export interface GameSummary { startupName: string; names: [string, string]; teamScore: number; individualScores: [number, number]; survived: [boolean, boolean]; startedAtEpochMs: number }
export interface StoredGame { id: string; token: string; status: 'pending' | 'synced' | 'rejected'; summary: GameSummary; log?: GameLog }
export function recordGame(log: GameLog, store?: Storage): StoredGame;  // génère id (UUID) + token, statut pending
export function allGames(store?: Storage): StoredGame[];
export function pendingGames(store?: Storage): StoredGame[];
export function markSynced(id: string, store?: Storage): void;   // supprime le log complet, garde le résumé
export function markRejected(id: string, store?: Storage): void;
export function dayLeaderboard(dayStartEpochMs: number, store?: Storage): GameSummary[]; // parties du jour, triées teamScore desc

// syncQueue.ts
export interface SyncConfig { apiUrl: string; apiKey: string; borneId: string; eventKey: string }
export function createSyncQueue(cfg: SyncConfig, store?: Storage, fetchImpl?: typeof fetch):
  { flush(): Promise<void>; start(): void; stop(): void };
```

- [ ] **Step 1 : Tests du stockage local qui échouent**

Créer `game/src/sync/localGames.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../scripts/botGame';
import { allGames, dayLeaderboard, markRejected, markSynced, pendingGames, recordGame } from './localGames';

/** Fake Storage en mémoire (l'environnement de test vitest est node, sans localStorage). */
function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

describe('localGames', () => {
  it('recordGame stocke en pending avec id UUID et token conforme', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, store);
    expect(g.status).toBe('pending');
    expect(g.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(g.token).toMatch(/^[a-z0-9]{10}$/);
    expect(pendingGames(store)).toHaveLength(1);
    expect(pendingGames(store)[0].log).toBeDefined();
  });

  it('markSynced garde le résumé mais libère le log complet (quota localStorage)', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, store);
    markSynced(g.id, store);
    expect(pendingGames(store)).toHaveLength(0);
    const all = allGames(store);
    expect(all).toHaveLength(1);
    expect(all[0].status).toBe('synced');
    expect(all[0].log).toBeUndefined();
    expect(all[0].summary.teamScore).toBe(g.summary.teamScore);
  });

  it('markRejected sort la partie de la file sans la perdre', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, store);
    markRejected(g.id, store);
    expect(pendingGames(store)).toHaveLength(0);
    expect(allGames(store)[0].status).toBe('rejected');
  });

  it('dayLeaderboard : parties du jour uniquement, triées par teamScore décroissant', () => {
    const store = fakeStorage();
    const g1 = recordGame(playBotGame(2, 0.8, 1).log, store);
    const g2 = recordGame(playBotGame(6, 0.25, 2).log, store);
    const top = dayLeaderboard(0, store); // dayStart = epoch 0 → tout est "du jour"
    expect(top).toHaveLength(2);
    expect(top[0].teamScore).toBeGreaterThanOrEqual(top[1].teamScore);
    const future = dayLeaderboard(Date.now() + 86_400_000, store);
    expect(future).toHaveLength(0);
    void g1; void g2;
  });
});
```

Run : `npm test -w game -- localGames` → FAIL.

- [ ] **Step 2 : Implémenter `localGames.ts`**

Créer `game/src/sync/localGames.ts` :

```ts
// Persistance locale des parties (§13 offline-first) — la borne écrit ici à
// chaque game_over, la file de synchro (syncQueue) envoie au serveur quand le
// réseau le permet. Après synchro on ne garde que le résumé (quota localStorage).
// Storage injectable : les tests tournent en node, sans localStorage.

import type { GameLog } from '../engine/types';

const INDEX_KEY = 'vr:games';
const gameKey = (id: string): string => `vr:game:${id}`;

export interface GameSummary {
  startupName: string;
  names: [string, string];
  teamScore: number;
  individualScores: [number, number];
  survived: [boolean, boolean];
  startedAtEpochMs: number;
}

export interface StoredGame {
  id: string;
  token: string;
  status: 'pending' | 'synced' | 'rejected';
  summary: GameSummary;
  log?: GameLog;
}

const defaultStore = (): Storage => window.localStorage;

/** Token public : 10 caractères sans ambigus (pas de 0/o, 1/l/i). */
function makeToken(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

function summarize(log: GameLog): GameSummary {
  const gameStart = log.events.find((e) => e.t === 'game_start');
  const gameOver = log.events.find((e) => e.t === 'game_over');
  if (gameStart?.t !== 'game_start' || gameOver?.t !== 'game_over') {
    throw new Error('GameLog incomplet (game_start/game_over manquant)');
  }
  return {
    startupName: gameStart.startupName,
    names: log.names,
    teamScore: gameOver.teamScore,
    individualScores: gameOver.individualScores,
    survived: gameOver.survived,
    startedAtEpochMs: log.startedAtEpochMs,
  };
}

function readIndex(store: Storage): string[] {
  try {
    return JSON.parse(store.getItem(INDEX_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function write(store: Storage, game: StoredGame): void {
  store.setItem(gameKey(game.id), JSON.stringify(game));
  const index = readIndex(store);
  if (!index.includes(game.id)) store.setItem(INDEX_KEY, JSON.stringify([...index, game.id]));
}

export function recordGame(log: GameLog, store: Storage = defaultStore()): StoredGame {
  const game: StoredGame = {
    id: crypto.randomUUID(),
    token: makeToken(),
    status: 'pending',
    summary: summarize(log),
    log,
  };
  write(store, game);
  return game;
}

export function allGames(store: Storage = defaultStore()): StoredGame[] {
  return readIndex(store)
    .map((id) => {
      try {
        return JSON.parse(store.getItem(gameKey(id)) ?? 'null') as StoredGame | null;
      } catch {
        return null;
      }
    })
    .filter((g): g is StoredGame => g !== null);
}

export function pendingGames(store: Storage = defaultStore()): StoredGame[] {
  return allGames(store).filter((g) => g.status === 'pending');
}

function setStatus(id: string, status: StoredGame['status'], store: Storage): void {
  const raw = store.getItem(gameKey(id));
  if (!raw) return;
  const game = JSON.parse(raw) as StoredGame;
  game.status = status;
  if (status === 'synced') delete game.log;
  store.setItem(gameKey(id), JSON.stringify(game));
}

export function markSynced(id: string, store: Storage = defaultStore()): void {
  setStatus(id, 'synced', store);
}

export function markRejected(id: string, store: Storage = defaultStore()): void {
  setStatus(id, 'rejected', store);
}

export function dayLeaderboard(dayStartEpochMs: number, store: Storage = defaultStore()): GameSummary[] {
  return allGames(store)
    .map((g) => g.summary)
    .filter((s) => s.startedAtEpochMs >= dayStartEpochMs)
    .sort((a, b) => b.teamScore - a.teamScore);
}
```

Run : `npm test -w game -- localGames` → 4 tests PASS.

- [ ] **Step 3 : Tests de la file de synchro qui échouent**

Créer `game/src/sync/syncQueue.test.ts` :

```ts
import { describe, expect, it, vi } from 'vitest';
import { playBotGame } from '../../scripts/botGame';
import { pendingGames, recordGame } from './localGames';
import { createSyncQueue } from './syncQueue';

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const CFG = { apiUrl: 'https://valorush.vocaneo.com', apiKey: 'k', borneId: 'borne-1', eventKey: 'delta-2026' };
const ok = () => Promise.resolve(new Response('{}', { status: 201 }));
const badRequest = () => Promise.resolve(new Response('{}', { status: 400 }));
const netFail = () => Promise.reject(new TypeError('fetch failed'));

describe('syncQueue', () => {
  it('flush envoie chaque pending avec la clé d api et marque synced', async () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, store);
    const fetchSpy = vi.fn(ok);
    await createSyncQueue(CFG, store, fetchSpy as unknown as typeof fetch).flush();
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://valorush.vocaneo.com/api/games');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('k');
    const body = JSON.parse(init.body as string);
    expect(body.id).toBe(g.id);
    expect(body.token).toBe(g.token);
    expect(body.eventKey).toBe('delta-2026');
    expect(body.log.version).toBe(1);
    expect(pendingGames(store)).toHaveLength(0);
  });

  it('panne réseau : la partie reste pending (retry plus tard), sans throw', async () => {
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, store);
    await createSyncQueue(CFG, store, netFail as unknown as typeof fetch).flush();
    expect(pendingGames(store)).toHaveLength(1);
  });

  it('400 serveur : marquée rejected, plus jamais retentée', async () => {
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, store);
    const fetchSpy = vi.fn(badRequest);
    const q = createSyncQueue(CFG, store, fetchSpy as unknown as typeof fetch);
    await q.flush();
    await q.flush();
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(pendingGames(store)).toHaveLength(0);
  });

  it('401 (clé mal configurée) : la partie RESTE pending — réparable, jamais perdue', async () => {
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, store);
    const unauthorized = () => Promise.resolve(new Response('{}', { status: 401 }));
    await createSyncQueue(CFG, store, unauthorized as unknown as typeof fetch).flush();
    expect(pendingGames(store)).toHaveLength(1);
  });

  it('backoff : après un échec réseau, flush n appelle pas fetch avant le délai', async () => {
    vi.useFakeTimers();
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, store);
    const fetchSpy = vi.fn(netFail);
    const q = createSyncQueue(CFG, store, fetchSpy as unknown as typeof fetch);
    await q.flush();
    await q.flush(); // immédiat → doit être sauté (backoff)
    expect(fetchSpy).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(31_000); // > premier backoff (30 s)
    await q.flush();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
```

Run : `npm test -w game -- syncQueue` → FAIL.

- [ ] **Step 4 : Implémenter `syncQueue.ts`**

Créer `game/src/sync/syncQueue.ts` :

```ts
// File d'envoi des parties au serveur — offline-first §13 : le jeu n'attend
// JAMAIS le réseau. flush() est appelé au game_over et périodiquement ;
// backoff 30 s doublé jusqu'à 5 min après échec réseau, remis à zéro au succès.

import { markRejected, markSynced, pendingGames } from './localGames';

export interface SyncConfig {
  apiUrl: string;
  apiKey: string;
  borneId: string;
  eventKey: string;
}

const BACKOFF_START_MS = 30_000;
const BACKOFF_MAX_MS = 5 * 60_000;
const TICK_MS = 30_000;

export function createSyncQueue(
  cfg: SyncConfig,
  store?: Storage,
  fetchImpl: typeof fetch = fetch,
): { flush(): Promise<void>; start(): void; stop(): void } {
  let backoffMs = 0;
  let nextAttemptAt = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  async function flush(): Promise<void> {
    if (running || Date.now() < nextAttemptAt) return;
    running = true;
    try {
      for (const game of pendingGames(store)) {
        if (!game.log) {
          markRejected(game.id, store);
          continue;
        }
        try {
          const res = await fetchImpl(`${cfg.apiUrl}/api/games`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey },
            body: JSON.stringify({
              id: game.id,
              token: game.token,
              borneId: cfg.borneId,
              eventKey: cfg.eventKey,
              log: game.log,
            }),
          });
          if (res.ok) {
            markSynced(game.id, store);
            backoffMs = 0;
          } else if (res.status === 400) {
            // Rejet définitif (payload invalide) : réessayer ne changera rien.
            // Un 401 (clé mal configurée) reste PENDING : c'est réparable côté
            // config, les parties ne doivent pas être perdues pour autant.
            markRejected(game.id, store);
          } else {
            throw new Error(`HTTP ${res.status}`);
          }
        } catch {
          backoffMs = backoffMs === 0 ? BACKOFF_START_MS : Math.min(backoffMs * 2, BACKOFF_MAX_MS);
          nextAttemptAt = Date.now() + backoffMs;
          return; // le réseau est down : inutile d'essayer les suivantes
        }
      }
    } finally {
      running = false;
    }
  }

  return {
    flush,
    start(): void {
      if (timer) return;
      timer = setInterval(() => void flush(), TICK_MS);
      void flush();
    },
    stop(): void {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
```

Note test backoff : `Date.now()` est pilotée par `vi.useFakeTimers()` — cohérent avec `advanceTimersByTimeAsync`.

- [ ] **Step 5 : Vérifier que tout passe**

Run : `npm test -w game`
Attendu : 45 moteur + 4 profil + 2 botGame + 4 localGames + 5 syncQueue = **60 PASS**.

- [ ] **Step 6 : Commit**

```bash
git add game/src/sync
git commit -m "Synchro borne — stockage localStorage + file d'envoi avec backoff (offline-first §13)"
```

---

### Task 8 : Branchement dans `main.ts` + configuration d'environnement

**Files:**
- Modify: `game/src/main.ts` (autour de la ligne 973 : `case 'game_over'` dans le traitement des événements ; + init module en haut de fichier)
- Create: `game/.env.example`
- Modify: `.gitignore` (racine ou game/) — ignorer `game/.env`

**Interfaces:**
- Consumes : Task 7 (`recordGame`, `createSyncQueue`).
- Produces : à chaque `game_over` réel sur la borne, la partie est persistée localement puis synchronisée. Variables Vite : `VITE_API_URL`, `VITE_API_KEY`, `VITE_BORNE_ID`, `VITE_EVENT_KEY`.

- [ ] **Step 1 : Créer la config d'environnement**

`game/.env.example` :

```bash
# Synchro serveur (laisser VITE_API_URL vide pour désactiver l'envoi — le
# stockage local fonctionne toujours). Copier en .env pour le build borne.
VITE_API_URL=https://valorush.vocaneo.com
VITE_API_KEY=change-me
VITE_BORNE_ID=borne-1
VITE_EVENT_KEY=delta-2026
```

Ajouter `game/.env` au `.gitignore`.

- [ ] **Step 2 : Brancher la persistance au game_over**

Dans `game/src/main.ts`, ajouter aux imports :

```ts
import { recordGame } from './sync/localGames';
import { createSyncQueue } from './sync/syncQueue';
```

Près du haut du fichier (après la création de `engine`, zone des singletons) :

```ts
// Synchro serveur (spec backend 2026-07-23) — no-op si VITE_API_URL absent.
const syncQueue = import.meta.env.VITE_API_URL
  ? createSyncQueue({
      apiUrl: import.meta.env.VITE_API_URL,
      apiKey: import.meta.env.VITE_API_KEY ?? '',
      borneId: import.meta.env.VITE_BORNE_ID ?? 'borne-1',
      eventKey: import.meta.env.VITE_EVENT_KEY ?? 'delta-2026',
    })
  : null;
syncQueue?.start();
```

Dans le `switch` de traitement des événements moteur, `case 'game_over'` (~ligne 973), ajouter à la fin du bloc existant (avant le `break`) :

```ts
        try {
          recordGame(engine.toLog());
        } catch (err) {
          console.error('persistance locale de la partie impossible', err);
        }
        void syncQueue?.flush();
```

(`recordGame` sous try : un log théoriquement incomplet ne doit jamais casser l'écran de fin devant les joueurs.)

- [ ] **Step 3 : Vérifier build + types**

Run : `npm run build -w game`
Attendu : tsc + vite OK. (`import.meta.env` typé par `vite/client` — si tsc râle sur `VITE_API_URL`, créer `game/src/env.d.ts` :

```ts
/// <reference types="vite/client" />
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_API_KEY?: string;
  readonly VITE_BORNE_ID?: string;
  readonly VITE_EVENT_KEY?: string;
}
```

)

- [ ] **Step 4 : Vérification manuelle de bout en bout (local)**

```bash
# Terminal 1 — API locale
DB_PATH=/tmp/valorush-dev.sqlite API_KEY=devkey PORT=8090 PUBLIC_BASE_URL=http://localhost:8090 npm run dev -w server
# Terminal 2 — jeu pointé sur l'API locale (nohup détaché, cf. mémoire projet)
cd game && printf 'VITE_API_URL=http://localhost:8090\nVITE_API_KEY=devkey\nVITE_BORNE_ID=dev\nVITE_EVENT_KEY=delta-2026\n' > .env
nohup npm run dev > /tmp/valorush-vite.log 2>&1 &
```

Dans le navigateur (http://localhost:5173) : jouer une partie rapide (ou la forcer via le hook console `__engine()`), puis vérifier :

1. Console : pas d'erreur ; `Object.keys(localStorage).filter(k => k.startsWith('vr:'))` montre l'index + la partie.
2. `curl -s http://localhost:8090/api/leaderboard | python3 -m json.tool` → la partie apparaît.
3. Couper l'API (Ctrl-C terminal 1), jouer une partie → elle reste `pending` sans aucune erreur visible dans le jeu ; relancer l'API → au prochain tick (≤ 30 s) elle passe `synced`.

- [ ] **Step 5 : Commit**

```bash
git add game/src/main.ts game/src/env.d.ts game/.env.example .gitignore
git commit -m "Borne — persistance locale + synchro au game_over (env Vite, no-op sans VITE_API_URL)"
```

---

### Task 9 : Bundle serveur, pm2, script de déploiement

**Files:**
- Create: `server/deploy/ecosystem.config.cjs`, `server/deploy/package.prod.json`, `server/deploy/deploy.sh`

**Interfaces:**
- Consumes : `npm run build -w server` (défini Task 4) → `server/dist/server.js` autonome (seul `better-sqlite3` externe).
- Produces : `bash server/deploy/deploy.sh` livre et (re)démarre l'API sur le VPS.

- [ ] **Step 1 : Vérifier que le bundle tourne**

```bash
npm run build -w server
DB_PATH=/tmp/valorush-bundle.sqlite API_KEY=k PORT=8091 node server/dist/server.js &
sleep 1 && curl -s http://127.0.0.1:8091/api/health && kill %1
```

Attendu : `{"ok":true}`.

- [ ] **Step 2 : Fichiers de déploiement**

`server/deploy/ecosystem.config.cjs` (uploadé une fois, **puis édité sur le serveur** — la vraie clé n'est jamais commitée) :

```js
module.exports = {
  apps: [
    {
      name: 'valorush-api',
      script: '/var/www/valorush/server/server.js',
      env: {
        PORT: 8090,
        DB_PATH: '/var/www/valorush/data/valorush.sqlite',
        API_KEY: 'CHANGE_ME_SUR_LE_SERVEUR',
        PUBLIC_BASE_URL: 'https://valorush.vocaneo.com',
        DEFAULT_EVENT_KEY: 'delta-2026',
      },
    },
  ],
};
```

`server/deploy/package.prod.json` (installé sur le serveur — uniquement la dépendance native non bundlable) :

```json
{
  "name": "valorush-server",
  "private": true,
  "type": "module",
  "dependencies": {
    "better-sqlite3": "^12.4.1"
  }
}
```

`server/deploy/deploy.sh` :

```bash
#!/usr/bin/env bash
# Déploie l'API sur le VPS : build local → rsync → npm install → pm2 reload.
# Usage : bash server/deploy/deploy.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

HOST=pixella@46.105.222.83
DEST=/var/www/valorush/server

echo "▶ Build…"
npm run build -w server

echo "▶ Envoi…"
ssh "$HOST" "mkdir -p $DEST /var/www/valorush/data /var/www/valorush/public"
rsync -avz server/dist/server.js "$HOST:$DEST/server.js"
rsync -avz server/deploy/package.prod.json "$HOST:$DEST/package.json"
rsync -avz --ignore-existing server/deploy/ecosystem.config.cjs "$HOST:$DEST/ecosystem.config.cjs"

echo "▶ Dépendances natives + (re)démarrage pm2…"
ssh "$HOST" "cd $DEST && npm install --omit=dev --no-audit --no-fund \
  && pm2 startOrReload ecosystem.config.cjs && pm2 save"

echo "▶ Santé…"
sleep 1
ssh "$HOST" "curl -sf http://127.0.0.1:8090/api/health"
echo
echo "✅ API déployée."
```

`--ignore-existing` sur l'ecosystem : la clé d'API éditée sur le serveur n'est jamais écrasée par un redéploiement.

- [ ] **Step 3 : Commit**

```bash
git add server/deploy
git commit -m "Déploiement API — bundle esbuild, ecosystem pm2, deploy.sh rsync"
```

---

### Task 10 : Mise en prod VPS — DNS, nginx, SSL, premier déploiement, smoke test

Étapes côté VPS (ssh `pixella@46.105.222.83`) + une action DNS chez le registrar. À dérouler avec William si un mot de passe sudo est requis.

**Files:**
- Create: `server/deploy/nginx-valorush.conf` (versionné, copié sur le VPS)
- Create: `server/deploy/public/index.html` (placeholder vitrine, copié dans `/var/www/valorush/public/`)
- Create: `server/scripts/make-fixture.ts` (générateur d'envoi de test)
- Create: `docs/serveur.md` (runbook)

**Interfaces:**
- Consumes : Task 9 (`deploy.sh`).
- Produces : `https://valorush.vocaneo.com/api/health` répond en HTTPS public ; la racine sert le placeholder.

- [ ] **Step 1 : DNS**

Chez le registrar de `vocaneo.com` : créer l'enregistrement `A valorush → 46.105.222.83` (TTL court, 300 s, le temps de la mise en place). Vérifier : `dig +short valorush.vocaneo.com` → `46.105.222.83`.

- [ ] **Step 2 : Placeholder vitrine**

`server/deploy/public/index.html` :

```html
<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>VALORUSH</title>
  <style>
    body { margin: 0; min-height: 100vh; display: grid; place-items: center;
           background: #1a1208; color: #f5e9d4; font-family: Georgia, serif; text-align: center; }
    h1 { font-size: 3rem; letter-spacing: 0.08em; margin: 0 0 0.5rem; }
    p { opacity: 0.75; }
  </style>
</head>
<body>
  <main>
    <h1>VALORUSH</h1>
    <p>Le jeu Vocaneo arrive au Delta Festival. La plateforme ouvre bientot.</p>
  </main>
</body>
</html>
```

(Placeholder neutre — la vraie vitrine a sa propre spec ; pas d'accents pour esquiver tout souci d'encodage serveur, il sera remplacé.)

- [ ] **Step 3 : Vhost nginx**

`server/deploy/nginx-valorush.conf` (HTTP simple — certbot ajoutera le bloc SSL) :

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name valorush.vocaneo.com;

    root /var/www/valorush/public;
    index index.html;

    location /api/ {
        proxy_pass http://127.0.0.1:8090;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    # Futures pages partie (/p/<token>) : la vitrine (SPA) les prendra en charge.
    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Installation :

```bash
rsync -avz server/deploy/public/index.html pixella@46.105.222.83:/var/www/valorush/public/index.html
rsync -avz server/deploy/nginx-valorush.conf pixella@46.105.222.83:/tmp/valorush.conf
ssh -t pixella@46.105.222.83 "sudo mv /tmp/valorush.conf /etc/nginx/sites-available/valorush.conf \
  && sudo ln -sf /etc/nginx/sites-available/valorush.conf /etc/nginx/sites-enabled/valorush.conf \
  && sudo nginx -t && sudo systemctl reload nginx"
```

- [ ] **Step 4 : Certificat SSL**

Sur le VPS : retrouver le certbot des autres vhosts (l'audit ne le voit pas dans le PATH) :

```bash
ssh -t pixella@46.105.222.83 "snap list 2>/dev/null | grep -i certbot; ls -la /snap/bin/certbot /usr/local/bin/certbot 2>/dev/null; sudo which certbot"
```

Puis (en adaptant le chemin trouvé) : `sudo certbot --nginx -d valorush.vocaneo.com`. Vérifier : `curl -sI https://valorush.vocaneo.com | head -1` → `HTTP/1.1 200` (ou HTTP/2).

Si certbot est réellement absent : les certificats existants sont peut-être renouvelés par un autre mécanisme (cron/systemd timer — `systemctl list-timers | grep -i cert`) ; utiliser la même méthode que pour `vocapro.vocaneo.com`, ne pas en introduire une nouvelle.

- [ ] **Step 5 : Premier déploiement + clé d'API**

```bash
bash server/deploy/deploy.sh
ssh pixella@46.105.222.83 "cd /var/www/valorush/server \
  && sed -i \"s/CHANGE_ME_SUR_LE_SERVEUR/\$(openssl rand -hex 24)/\" ecosystem.config.cjs \
  && pm2 startOrReload ecosystem.config.cjs && pm2 save && grep API_KEY ecosystem.config.cjs"
```

Noter la clé affichée → la mettre dans `game/.env` (`VITE_API_KEY=...`) pour le prochain build borne. Configurer le démarrage au boot si pas déjà fait : `ssh -t pixella@46.105.222.83 "pm2 startup systemd -u pixella --hp /home/pixella"` (exécuter la commande sudo qu'il imprime), puis `pm2 save`.

- [ ] **Step 6 : Smoke test de bout en bout depuis le Mac**

Créer `server/scripts/make-fixture.ts` (outil versionné — resservira pour tout test manuel de l'API) :

```ts
// Génère un envoi POST /api/games réel (vraie partie bot) sur stdout.
// Usage : npx tsx server/scripts/make-fixture.ts > /tmp/fixture.json
import { playBotGame } from '../../game/scripts/botGame';

const { log } = playBotGame(4, 0.5, 20260723);
process.stdout.write(
  JSON.stringify({
    id: crypto.randomUUID(),
    token: `smoke${Math.random().toString(36).slice(2, 7)}`,
    borneId: 'smoke-test',
    log,
  }),
);
```

```bash
npx tsx server/scripts/make-fixture.ts > /tmp/fixture.json
curl -s -X POST https://valorush.vocaneo.com/api/games \
  -H 'content-type: application/json' -H "x-api-key: <LA_CLE>" \
  --data @/tmp/fixture.json | python3 -m json.tool
curl -s 'https://valorush.vocaneo.com/api/leaderboard?scope=individual' | python3 -m json.tool
curl -s "https://valorush.vocaneo.com/api/games/$(python3 -c "import json;print(json.load(open('/tmp/fixture.json'))['token'])")" | python3 -m json.tool
```

Attendu : `{token, url}` en 201, la partie dans les deux classements, la page partie complète avec profils `stub-0`.

- [ ] **Step 7 : Sauvegarde quotidienne de la base**

```bash
ssh pixella@46.105.222.83 "crontab -l 2>/dev/null | { cat; echo '17 4 * * * cp /var/www/valorush/data/valorush.sqlite /var/www/valorush/data/backup-\$(date +\%u).sqlite'; } | crontab -"
```

(7 sauvegardes glissantes, une par jour de semaine.)

- [ ] **Step 8 : Runbook `docs/serveur.md`**

Rédiger `docs/serveur.md` : URL et rôle de l'API, où vit quoi sur le VPS (`/var/www/valorush/{server,public,data}`, vhost `valorush.conf`, process pm2 `valorush-api`), comment déployer (`bash server/deploy/deploy.sh`), où est la clé d'API (ecosystem sur le serveur + `game/.env` côté borne), sauvegardes (cron 04:17, `backup-<jour>.sqlite`), consulter les logs (`ssh … pm2 logs valorush-api`), et le contrat API (les 4 routes avec exemples curl du Step 6).

- [ ] **Step 9 : Commit**

```bash
git add server/deploy server/scripts docs/serveur.md
git commit -m "Mise en prod valorush.vocaneo.com — vhost nginx, placeholder, runbook serveur"
```

---

### Task 11 : Documentation finale + récap de session

**Files:**
- Modify: `docs/technique.md` (section monorepo/workspaces + stack serveur + commandes), `docs/architecture.md` (module serveur + synchro dans le schéma des modules), `docs/README.md` (index : ajouter serveur.md ; état du projet), `docs/roadmap.md` (cocher backend/persistance)
- Create: `docs/sessions/2026-07-23-backend-sync.md`

- [ ] **Step 1 : Mettre à jour la doc vivante**

- `docs/technique.md` : tableau stack — ajouter les lignes serveur (Fastify, better-sqlite3, zod, esbuild, pm2) ; arborescence — refléter `game/` + `server/` + racine workspaces ; commandes — `npm test -w server`, `npm run dev -w server`, `bash server/deploy/deploy.sh`.
- `docs/architecture.md` : ajouter le module « serveur » et le flux borne → localStorage → syncQueue → API → SQLite, avec renvoi vers la spec et `docs/serveur.md`.
- `docs/README.md` : ligne `serveur.md` dans le tableau des documents ; bloc « État du projet » complété (backend + synchro livrés).
- `docs/roadmap.md` : marquer la persistance/backend faite ; noter les deux specs restantes (algo profil complet, vitrine).

- [ ] **Step 2 : Récap de session**

Créer `docs/sessions/2026-07-23-backend-sync.md` sur le modèle des récaps existants : décisions (stack, offline-first léger, renommage `game/`, découpage en 3 specs), ce qui est livré, la clé d'API et où elle vit, ce qui reste (algo profil, vitrine, capture email).

- [ ] **Step 3 : Vérification finale complète**

```bash
npm test            # game + server, tout vert
npm run build -w game
npm run build -w server
curl -sf https://valorush.vocaneo.com/api/health
```

- [ ] **Step 4 : Commit**

```bash
git add docs
git commit -m "Docs — monorepo game/+server/, runbook serveur, récap session backend"
```
