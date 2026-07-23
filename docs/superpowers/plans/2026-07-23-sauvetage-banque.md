# Sauvetage par la banque commune — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La double faillite ne termine la partie que si la banque commune est vide (ou au dernier trimestre) ; sinon la banque est partagée 50/50 sur les comptes courants et la partie continue, avec un écran de sauvetage dédié qui enseigne la règle.

**Architecture:** Le moteur fait tout dans `checkRoundOver` (partage, réanimation en `stopped`, log `bank_rescue`, passage direct en `ROUND_END` — coup dur §9 sauté). L'UI réutilise le pattern « hold » du verdict des coups durs : tant que `rescueHold[p]` est vrai en `ROUND_END`, la moitié d'écran affiche l'écran de sauvetage jusqu'au tap CONTINUER, puis le panneau normal.

**Tech Stack:** TypeScript strict, Vite, vitest (`npm test` dans `fondateurs/`), UI vanilla DOM (`main.ts`), wording dans `copy.yaml` + pont typé `copy.ts`.

**Spec:** `docs/superpowers/specs/2026-07-23-sauvetage-banque-design.md`

## Global Constraints

- Tout le wording joueur est en français, dans `fondateurs/src/ui/copy.yaml` (jamais en dur dans `main.ts`), avec le pont typé déclaré dans `copy.ts`.
- Partage **50/50 strict** ; les deux `bankContribution` repassent à 0 (sinon double comptage dans `individualScore = bankContribution + treasury`).
- Double faillite au **dernier trimestre** (`round >= ROUNDS - 1`) : pas de sauvetage, `GAME_OVER` raison `double_elimination`, banque intacte.
- Le **coup dur (§9) est sauté** après sauvetage : `beginRoundEnd()` direct, jamais `beginEventPhase()`.
- Le **tutoriel ne change pas** : la pédagogie de la règle vit dans l'écran de sauvetage (banque commune = filet ; banque vide = plus de filet).
- Répertoire de travail des commandes : `/Users/william/Sites/startup/fondateurs`.
- Validation visuelle obligatoire des écrans (mémoire projet) : relire réellement les captures — contraste, lisibilité, montants — un test DOM ne suffit pas.

---

### Task 1: Moteur — sauvetage dans `checkRoundOver`

**Files:**
- Modify: `fondateurs/src/engine/types.ts` (union `GameEvent`)
- Modify: `fondateurs/src/engine/engine.ts` (`checkRoundOver` + nouvelle méthode `bankRescue`)
- Test: `fondateurs/src/engine/bank-rescue.test.ts` (nouveau)

**Interfaces:**
- Consumes: mécanique existante — `PlayerState.status = 'stopped'` réactivé par `startRound`, `beginRoundEnd()`, `individualScore()`.
- Produces: nouvel événement de log `{ t: 'bank_rescue'; ts: number; round: number; bankBefore: number; amountEach: number }` — c'est le contrat que l'UI (Task 2) consommera.

- [ ] **Step 1: Déclarer l'événement `bank_rescue` dans le contrat de log**

Dans `fondateurs/src/engine/types.ts`, juste après le membre `bank_yield` de l'union `GameEvent` :

```ts
  /** §11 : rendement de la banque commune appliqué au passage de trimestre. */
  | { t: 'bank_yield'; ts: number; round: number; rate: number; bankBefore: number; bankAfter: number }
  /** v4 : double faillite mais banque commune non vide → partage 50/50, la partie continue. */
  | { t: 'bank_rescue'; ts: number; round: number; bankBefore: number; amountEach: number }
```

(La première ligne `bank_yield` est l'ancre existante ; on insère la ligne `bank_rescue` et son commentaire dessous.)

- [ ] **Step 2: Écrire les tests qui échouent**

Créer `fondateurs/src/engine/bank-rescue.test.ts` :

```ts
// v4 (spec 23/07) : double faillite avec banque commune non vide → la banque
// sauve les associés (partage 50/50 strict) et la partie continue. La partie ne
// s'arrête vraiment que si la banque est vide, ou au dernier trimestre.

import { describe, expect, test } from 'vitest';
import { DEFAULT_CONFIG, type GameConfig } from './config';
import { GameEngine } from './engine';
import type { GameEvent } from './types';

function cfg(over: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    MELT_PER_SECOND: [0, 0, 0, 0],
    URSSAF_PER_ROUND: [0, 0, 0, 0],
    MYSTERY_PER_ROUND: [0, 0, 0, 0],
    FAILLITE_PER_ROUND: [1, 1, 1, 1],
    BANK_YIELD_PCT: 0, // montants exacts dans les assertions
    ...over,
  };
}

function started(c: GameConfig, seed = 23): { engine: GameEngine; now: number } {
  const engine = new GameEngine(c, seed, ['A', 'B']);
  engine.startGame(0);
  const now = c.COUNTDOWN_SECONDS * 1000;
  engine.tick(now);
  return { engine, now };
}

function openType(engine: GameEngine, id: 0 | 1, type: string, now: number): void {
  const p = engine.state.players[id];
  const idx = p.grid.findIndex((c) => !c.opened && c.type === type);
  expect(idx).toBeGreaterThanOrEqual(0);
  engine.openEnvelope(id, idx, now);
}

/** Répond aux coups durs éventuels puis valide le panneau, avec dépôts en banque optionnels. */
function passInterlude(engine: GameEngine, now: number, bankDeposits: [number, number] = [0, 0]): number {
  if (engine.state.phase === 'EVENT') {
    for (const p of engine.state.players) {
      if (!p.eventAnswered && p.eventKey) engine.answerEvent(p.id, 'accept', now);
    }
  }
  expect(engine.state.phase).toBe('ROUND_END');
  for (const p of engine.state.players) {
    if (bankDeposits[p.id] > 0) engine.adjustPending(p.id, 'bank', bankDeposits[p.id]);
  }
  engine.setReady(0, now);
  engine.setReady(1, now);
  const t = now + engine.cfg.COUNTDOWN_SECONDS * 1000;
  engine.tick(t);
  return t;
}

function findRescue(engine: GameEngine): Extract<GameEvent, { t: 'bank_rescue' }> | undefined {
  return engine.events.find((e): e is Extract<GameEvent, { t: 'bank_rescue' }> => e.t === 'bank_rescue');
}

describe('sauvetage par la banque commune (v4)', () => {
  test('double faillite + banque pleine → partage 50/50, coup dur sauté, la partie continue', () => {
    const { engine, now } = started(cfg());
    // T1 : chacun ouvre un contrat, stoppe, puis met 3 000 € en banque.
    openType(engine, 0, 'CONTRAT', now);
    engine.stop(0, now);
    openType(engine, 1, 'CONTRAT', now);
    engine.stop(1, now);
    const t2 = passInterlude(engine, now, [3000, 3000]);
    expect(engine.state.bank).toBe(6000);
    expect(engine.state.round).toBe(1);
    // T2 : double faillite → sauvetage.
    openType(engine, 0, 'FAILLITE', t2);
    openType(engine, 1, 'FAILLITE', t2);
    const s = engine.state;
    // Ni GAME_OVER, ni EVENT (round 1 < EVENTS_PER_GAME : le flux normal serait EVENT → preuve que le coup dur est sauté).
    expect(s.phase).toBe('ROUND_END');
    expect(s.bank).toBe(0);
    for (const p of s.players) {
      expect(p.treasury).toBeCloseTo(3000);
      expect(p.bankContribution).toBe(0);
      expect(p.status).toBe('stopped');
      expect(p.eliminatedCause).toBeNull();
      expect(p.eliminatedRound).toBeNull();
    }
    expect(findRescue(engine)).toMatchObject({ round: 1, bankBefore: 6000, amountEach: 3000 });
    // Le trimestre suivant démarre et les deux sont actifs.
    engine.setReady(0, t2);
    engine.setReady(1, t2);
    engine.tick(t2 + engine.cfg.COUNTDOWN_SECONDS * 1000);
    expect(engine.state.round).toBe(2);
    for (const p of engine.state.players) expect(p.status).toBe('active');
  });

  test('double faillite + banque vide → GAME_OVER (comportement actuel conservé)', () => {
    const { engine, now } = started(cfg());
    openType(engine, 0, 'FAILLITE', now);
    openType(engine, 1, 'FAILLITE', now);
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.endReason).toBe('double_elimination');
    expect(findRescue(engine)).toBeUndefined();
  });

  test('double faillite au dernier trimestre → pas de sauvetage, banque intacte', () => {
    const { engine, now } = started(cfg());
    openType(engine, 0, 'CONTRAT', now);
    engine.stop(0, now);
    openType(engine, 1, 'CONTRAT', now);
    engine.stop(1, now);
    let t = passInterlude(engine, now, [3000, 3000]);
    for (let r = 0; r < 2; r += 1) {
      openType(engine, 0, 'CONTRAT', t);
      engine.stop(0, t);
      openType(engine, 1, 'CONTRAT', t);
      engine.stop(1, t);
      t = passInterlude(engine, t);
    }
    expect(engine.state.round).toBe(3); // dernier trimestre (ROUNDS = 4)
    openType(engine, 0, 'FAILLITE', t);
    openType(engine, 1, 'FAILLITE', t);
    expect(engine.state.phase).toBe('GAME_OVER');
    expect(engine.state.endReason).toBe('double_elimination');
    expect(engine.state.bank).toBe(6000); // reste en banque → scores au pro-rata inchangés
    expect(findRescue(engine)).toBeUndefined();
  });

  test('tout banquer à deux → double FONTE au départ de manche → sauvetage immédiat', () => {
    const { engine, now } = started(cfg());
    openType(engine, 0, 'CONTRAT', now);
    engine.stop(0, now);
    openType(engine, 1, 'CONTRAT', now);
    engine.stop(1, now);
    // Chacun met TOUT en banque (adjustPending plafonne au disponible).
    passInterlude(engine, now, [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]);
    // Entrés à 0 → éliminés par la fonte au départ de T2 → la banque les sauve aussitôt.
    const rescue = findRescue(engine);
    expect(rescue).toBeDefined();
    expect(rescue!.round).toBe(1);
    expect(rescue!.bankBefore).toBeGreaterThan(0);
    expect(engine.state.phase).toBe('ROUND_END');
    expect(engine.state.round).toBe(1);
    expect(engine.state.bank).toBe(0);
    expect(engine.state.players[0].treasury).toBeCloseTo(rescue!.amountEach);
    expect(engine.state.players[1].treasury).toBeCloseTo(rescue!.amountEach);
  });
});
```

- [ ] **Step 3: Vérifier que les tests échouent**

Run: `cd /Users/william/Sites/startup/fondateurs && npx vitest run src/engine/bank-rescue.test.ts`
Expected: FAIL — les tests 1 et 4 échouent sur `expect(s.phase).toBe('ROUND_END')` (reçu : `'GAME_OVER'`). Les tests 2 et 3 passent déjà (comportement actuel).

- [ ] **Step 4: Implémenter le sauvetage dans le moteur**

Dans `fondateurs/src/engine/engine.ts`, remplacer dans `checkRoundOver` :

```ts
    const bothDead = s.players.every((p) => p.status === 'eliminated');
    const lastRound = s.round >= this.cfg.ROUNDS - 1;
    if (bothDead) {
      this.endGame(now, 'double_elimination');
    } else if (lastRound) {
```

par :

```ts
    const bothDead = s.players.every((p) => p.status === 'eliminated');
    const lastRound = s.round >= this.cfg.ROUNDS - 1;
    if (bothDead && (s.bank <= 0 || lastRound)) {
      // Vraie fin sur double faillite : plus de filet (banque vide), ou dernier
      // trimestre (rien à continuer — la banque compte au pro-rata dans les scores).
      this.endGame(now, 'double_elimination');
    } else if (bothDead) {
      this.bankRescue(now);
    } else if (lastRound) {
```

Puis ajouter la méthode juste après `checkRoundOver` (avant le commentaire `// --- événements d'assertivité §9`) :

```ts
  /** v4 : les deux associés ruinés mais la banque commune n'est pas vide →
   *  partage 50/50 sur les comptes courants, réanimation, la partie continue.
   *  Le coup dur §9 est sauté : sauvetage → panneau directement (spec 23/07). */
  private bankRescue(now: number): void {
    const s = this.state;
    const bankBefore = s.bank;
    const amountEach = bankBefore / 2;
    for (const p of s.players) {
      p.treasury += amountEach;
      p.bankContribution = 0; // l'argent est sur les comptes courants — sans remise à zéro il compterait double au score
      p.status = 'stopped'; // même mécanisme que la réanimation par don : redevient actif au trimestre suivant
      p.eliminatedCause = null;
      p.eliminatedRound = null;
    }
    s.bank = 0;
    this.log({ t: 'bank_rescue', ts: this.rel(now), round: s.round, bankBefore, amountEach });
    this.beginRoundEnd();
  }
```

- [ ] **Step 5: Vérifier que tous les tests passent**

Run: `cd /Users/william/Sites/startup/fondateurs && npx vitest run src/engine/bank-rescue.test.ts && npm test`
Expected: PASS sur le nouveau fichier ET sur toute la suite (notamment `double-elim.test.ts`, dont les scénarios se jouent banque vide et doivent rester verts).

- [ ] **Step 6: Commit**

```bash
cd /Users/william/Sites/startup && git add fondateurs/src/engine/types.ts fondateurs/src/engine/engine.ts fondateurs/src/engine/bank-rescue.test.ts && git commit -m "Moteur v4 — sauvetage par la banque commune sur double faillite (partage 50/50)"
```

---

### Task 2: UI — écran de sauvetage dédié

**Files:**
- Modify: `fondateurs/src/ui/copy.yaml` (nouvelle section `rescue:`)
- Modify: `fondateurs/src/ui/copy.ts` (pont typé)
- Modify: `fondateurs/src/main.ts` (état `rescueHold`, `consumeEvents`, `signature`, rendu `ROUND_END`, `renderRescue`, action `rescue-continue`)
- Modify: `fondateurs/src/style.css` (styles `.rescue-card`)

**Interfaces:**
- Consumes: l'événement de log `{ t: 'bank_rescue'; round; bankBefore; amountEach }` produit en Task 1 ; les helpers existants de `main.ts` : `euros()`, `sfx.revive()`, `sfx.tap()`, pattern `eventHold`/`ev-continue`.
- Produces: rien pour les tasks suivantes (l'écran est terminal côté UI).

- [ ] **Step 1: Ajouter le wording dans `copy.yaml`**

Dans `fondateurs/src/ui/copy.yaml`, juste avant la section `spine:` :

```yaml
# v4 : sauvetage par la banque commune (spec 23/07). Cet écran porte SEUL la
# pédagogie de la règle (le tutoriel n'en parle pas) : la banque est le filet
# des associés ; une fois vide, la prochaine faillite générale est fatale.
rescue:
  tag: "FAILLITE GÉNÉRALE"
  title: "LA BANQUE VOUS SAUVE"
  lead: "Les deux associés sont ruinés… mais votre COMPTE ÉPARGNE n'est pas vide. Il est partagé en deux : chacun repart avec {amount}."
  warning: "Le compte épargne est maintenant À ZÉRO. Prochaine faillite générale sans épargne : la boîte coule pour de bon."
  continue: "CONTINUER"
```

- [ ] **Step 2: Déclarer le pont typé dans `copy.ts`**

Dans `fondateurs/src/ui/copy.ts`, juste après le bloc `shopSave:` :

```ts
  shopSave: {
    fromFaillite: (amount: string) => t(raw.shopSave.fromFaillite, { amount }),
    fromMelt: (amount: string) => t(raw.shopSave.fromMelt, { amount }),
  },

  rescue: {
    tag: raw.rescue.tag as string,
    title: raw.rescue.title as string,
    lead: (amount: string) => t(raw.rescue.lead, { amount }),
    warning: raw.rescue.warning as string,
    continue: raw.rescue.continue as string,
  },
```

(Le bloc `shopSave` est l'ancre existante ; on ajoute le bloc `rescue` dessous.)

- [ ] **Step 3: État UI `rescueHold` dans `main.ts`**

Juste après la déclaration existante de `eventHold` :

```ts
let eventHold: [boolean, boolean] = [false, false];
const eventHoldActive = (id: PlayerId): boolean =>
  eventHold[id] && lastEventOutcome[id] !== null;
```

ajouter :

```ts
/** v4 : double faillite sauvée par la banque — l'écran reste affiché en ROUND_END
 *  jusqu'au tap CONTINUER de chaque joueur (même pattern que le hold des coups durs). */
let rescueHold: [boolean, boolean] = [false, false];
let lastRescueAmount = 0;
```

- [ ] **Step 4: Consommer l'événement `bank_rescue` et réinitialiser au `round_start`**

Dans `consumeEvents()` de `main.ts` :

a) dans le `case 'round_start':`, après `savedNote = [null, null];`, ajouter :

```ts
        rescueHold = [false, false];
```

b) après le `case 'shop_save': { … }` existant, ajouter :

```ts
      case 'bank_rescue': {
        sfx.revive();
        lastRescueAmount = e.amountEach;
        rescueHold = [true, true];
        break;
      }
```

- [ ] **Step 5: Intégrer le hold dans la signature de rendu et le dispatch `ROUND_END`**

a) Dans `signature()`, remplacer :

```ts
    .map((p) => `${p.status}:${p.ready}:${p.eventAnswered}:${eventHoldActive(p.id)}`)
```

par :

```ts
    .map((p) => `${p.status}:${p.ready}:${p.eventAnswered}:${eventHoldActive(p.id)}:${rescueHold[p.id]}`)
```

b) Dans le rendu par phase, remplacer :

```ts
      case 'ROUND_END':
        half.innerHTML =
          renderHud(p) + (eventHoldActive(p.id) ? renderEventHold(p) : renderPanel(p));
```

par :

```ts
      case 'ROUND_END':
        half.innerHTML =
          renderHud(p) +
          (rescueHold[p.id] ? renderRescue(p) : eventHoldActive(p.id) ? renderEventHold(p) : renderPanel(p));
```

c) Remplacer le toggle de classe :

```ts
  half.classList.toggle('bilan', s.phase === 'ROUND_END' && !eventHoldActive(p.id));
```

par :

```ts
  half.classList.toggle('bilan', s.phase === 'ROUND_END' && !eventHoldActive(p.id) && !rescueHold[p.id]);
```

- [ ] **Step 6: Écrire `renderRescue` et le handler du bouton**

a) Juste après la fonction `renderEventHold` de `main.ts`, ajouter :

```ts
/** v4 : double faillite sauvée par la banque commune. L'écran enseigne la règle :
 *  la banque est le filet des associés ; vide, la prochaine faillite est fatale. */
function renderRescue(p: PlayerState): string {
  return `
    <div class="panel event-card rescue-card">
      <div class="ev-tag">${COPY.rescue.tag}</div>
      <h2>${COPY.rescue.title}</h2>
      <p class="summary">${COPY.rescue.lead(`<b class="rescue-amount">${euros(lastRescueAmount)}</b>`)}</p>
      <p class="rescue-warning">${COPY.rescue.warning}</p>
      <button class="ready-btn" data-action="rescue-continue" data-p="${p.id}">${COPY.rescue.continue}</button>
    </div>`;
}
```

b) Dans le gestionnaire d'actions (délégation de clics), après le `case 'ev-continue':` existant, ajouter :

```ts
    case 'rescue-continue':
      sfx.tap();
      rescueHold[p] = false;
      break;
```

- [ ] **Step 7: Styles**

À la fin de `fondateurs/src/style.css` :

```css
/* v4 : écran de sauvetage par la banque commune (double faillite). */
.rescue-card h2,
.rescue-card .summary {
  text-align: center;
}
.rescue-card .rescue-amount {
  white-space: nowrap;
}
.rescue-card .rescue-warning {
  font-size: 1.05rem;
  font-weight: 700;
  text-align: center;
  color: var(--stamp-red);
}
```

- [ ] **Step 8: Vérifier la compilation**

Run: `cd /Users/william/Sites/startup/fondateurs && npm run build && npm test`
Expected: build OK sans erreur TypeScript (le nouveau membre d'union et les clés `raw.rescue.*` sont bien déclarés des deux côtés), tests verts.

- [ ] **Step 9: Commit**

```bash
cd /Users/william/Sites/startup && git add fondateurs/src/ui/copy.yaml fondateurs/src/ui/copy.ts fondateurs/src/main.ts fondateurs/src/style.css && git commit -m "UI v4 — écran de sauvetage par la banque (pattern hold, pédagogie de la règle)"
```

---

### Task 3: Vérification visuelle sur la borne (dev)

**Files:**
- Modify: `fondateurs/src/main.ts` (hook console dev-only `__engine`)

**Interfaces:**
- Consumes: tout le rendu de Task 2 ; `state` public de `GameEngine`.
- Produces: hook de playtest `window.__engine(): GameEngine` (dev uniquement) + captures validées.

- [ ] **Step 1: Ajouter le hook console dev-only**

Dans `fondateurs/src/main.ts`, juste après la fonction `resetGame` :

```ts
// Pilotage des scénarios de playtest depuis la console (forcer une grille, etc.).
// Dev uniquement : jamais présent dans le build borne.
if (import.meta.env.DEV) {
  (window as unknown as { __engine: () => GameEngine }).__engine = () => engine;
}
```

- [ ] **Step 2: Lancer le jeu et forcer un sauvetage**

1. `cd /Users/william/Sites/startup/fondateurs && npm run dev` (en arrière-plan ; noter l'URL, Vite affiche par défaut `http://localhost:5173`).
2. Ouvrir l'URL avec les outils navigateur (Playwright MCP), viewport portrait borne (1080×1920).
3. Passer l'attract + saisie des noms + onboarding (boutons PASSER).
4. T1 — dans la console de la page : `for (const p of __engine().state.players) p.grid.forEach((c) => { c.type = 'CONTRAT'; })` puis chaque joueur ouvre 1 enveloppe et tape STOP.
5. Répondre aux coups durs (n'importe quel choix), CONTINUER, puis dans le panneau : chaque joueur met quelques milliers d'euros en banque (boutons +), les deux tapent PRÊT.
6. T2 — dans la console : `for (const p of __engine().state.players) p.grid.forEach((c) => { c.type = 'FAILLITE'; })` puis chaque joueur ouvre 1 enveloppe → l'écran de sauvetage doit apparaître sur les deux moitiés.

- [ ] **Step 3: Captures et validation visuelle**

Prendre et **relire réellement** (contraste, lisibilité, cadrage, montants — un test DOM ne suffit pas) :

1. Capture de l'écran de sauvetage (les deux moitiés) : tag « FAILLITE GÉNÉRALE », titre, montant = moitié de la banque affichée dans la colonne centrale avant faillite, avertissement lisible, bouton CONTINUER.
2. Taper CONTINUER côté joueur 1 seulement → capture : moitié 1 sur le panneau normal, moitié 2 toujours sur l'écran de sauvetage.
3. Les deux PRÊT → capture du trimestre suivant en cours (la partie continue, soldes = montant du sauvetage, compte épargne central à 0 €).

Si un problème visuel apparaît (texte tronqué, contraste faible, montant illisible), corriger `style.css`/`copy.yaml` et reprendre les captures.

- [ ] **Step 4: Arrêter le serveur dev et committer**

```bash
cd /Users/william/Sites/startup && git add fondateurs/src/main.ts && git commit -m "Dev v4 — hook console __engine pour piloter les scénarios de playtest"
```
