# Parcours d'entrée VALORUSH — Plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** Remplacer l'entrée en jeu par ATTRACT (commun) → SETUP (pseudos + nom de startup, clavier custom) → onboarding 5 étapes par joueur, et renommer partout la métaphore bancaire (Compte courant / Compte épargne / Épargner).

**Architecture :** L'engine garde sa machine à états (le pré-jeu reste sa phase `LOBBY`) ; un état UI `uiScreen` dans `main.ts` remplace `rulesOpen`/`lobbyReady`. ATTRACT et SETUP se rendent dans l'`overlay` plein écran existant, l'onboarding dans les demi-écrans. Tous les textes vont dans `copy.yaml` (pont typé `copy.ts`).

**Tech Stack :** TypeScript + Vite, vitest (engine), YAML (via @rollup/plugin-yaml), Playwright MCP pour la validation de parcours. Spec de référence : `docs/superpowers/specs/2026-07-22-entry-flow-onboarding-design.md`.

## Global Constraints

- Tout texte affiché vit dans `fondateurs/src/ui/copy.yaml` : pas de chaîne française en dur dans le TS. Pas d'emoji décoratif (seul `✓` autorisé), pas de tiret cadratin.
- Renommage (spec §2) : « COMPTE COURANT » (compteur individuel), « COMPTE ÉPARGNE » (banque commune), « ÉPARGNER » (action), « épargné » (contribution HUD).
- Saisie SETUP : 12 caractères max, A-Z + espace + tiret, majuscules. Défauts : `FONDATEUR 1`, `FONDATEUR 2`, `VOTRE BOÎTE`.
- Interactions tactiles : `pointerdown` via `data-action` (pattern existant, délégation sur `#app`).
- La démo d'enveloppe de l'onboarding n'appelle JAMAIS l'engine.
- Toutes les commandes s'exécutent depuis `fondateurs/`.
- Après chaque tâche : `npm run build` (tsc + vite) doit passer.

---

### Task 1 : Renommage bancaire dans copy.yaml

**Files:**
- Modify: `fondateurs/src/ui/copy.yaml`

**Interfaces:**
- Produces : les clés existantes gardent leurs noms (pas de changement dans `copy.ts` ni `main.ts`), seules les VALEURS changent.

- [ ] **Step 1 : Appliquer les remplacements de valeurs**

Dans `copy.yaml`, remplacer :

| Clé | Nouvelle valeur |
|---|---|
| `hud.indiv` | `"COMPTE COURANT"` |
| `hud.bankContrib` | `"épargné"` |
| `spine.bank` | `"COMPTE ÉPARGNE"` |
| `panel.bankLabel` | `"ÉPARGNER"` |
| `panel.bankHint` | `"(à l'abri, +{pct} % par trimestre)"` |
| `panel.summary` | `"Compte courant : {treasury} ({delta} sur le trimestre)"` |
| `countdown.yield` | `"votre épargne a rapporté +{amount}"` |
| `veil.securedSub` | `"Ton compte courant est figé : il compte déjà dans votre valorisation."` |
| `veil.deadByMelt` | `"Les charges ont vidé ton compte courant…"` |
| `veil.deadByHit` | `"Le coup de trop : compte courant à zéro."` |
| `rules.bank` | `"Entre les trimestres, l'argent épargné rapporte +{pct} % et fait grimper votre valorisation."` (section supprimée en Task 4, cohérence en attendant) |

(Utiliser l'apostrophe typographique `’` comme dans le reste du fichier.)

- [ ] **Step 2 : Vérifier le build et l'absence d'oublis**

Run : `npm run build && grep -cE "COFFRE|TA PART|au coffre" src/ui/copy.yaml`
Expected : build ✓, grep retourne `0` (aucune occurrence restante).

- [ ] **Step 3 : Commit**

```bash
git add src/ui/copy.yaml
git commit -m "Renommage bancaire — Compte courant / Compte épargne / Épargner partout"
```

---

### Task 2 : Engine — nom de startup dans le log

**Files:**
- Modify: `fondateurs/src/engine/types.ts` (variante `game_start` du type LogEvent, ligne ~85)
- Modify: `fondateurs/src/engine/engine.ts` (constructeur ligne ~37, log `game_start` ligne ~100)
- Create: `fondateurs/src/engine/startup-name.test.ts`

**Interfaces:**
- Produces : `new GameEngine(cfg, seed, names, startupName?)` (4ᵉ paramètre optionnel, défaut `''`) ; propriété publique `engine.startupName: string` ; le log `game_start` porte `startupName`.

- [ ] **Step 1 : Écrire le test qui échoue**

```ts
// fondateurs/src/engine/startup-name.test.ts
// Le nom de la startup (saisi à l'écran SETUP) doit se retrouver dans le log
// pour l'analyse des sessions.

import { expect, test } from 'vitest';
import { DEFAULT_CONFIG } from './config';
import { GameEngine } from './engine';

test('le nom de startup est exposé et loggé dans game_start', () => {
  const engine = new GameEngine(DEFAULT_CONFIG, 7, ['A', 'B'], 'PIXELCORP');
  expect(engine.startupName).toBe('PIXELCORP');
  const start = engine.events.find((e) => e.t === 'game_start');
  expect(start && 'startupName' in start ? start.startupName : undefined).toBe('PIXELCORP');
});

test('sans nom fourni, startupName est vide', () => {
  const engine = new GameEngine(DEFAULT_CONFIG, 7, ['A', 'B']);
  expect(engine.startupName).toBe('');
});
```

- [ ] **Step 2 : Vérifier l'échec**

Run : `npx vitest run src/engine/startup-name.test.ts`
Expected : FAIL (« Expected 4 arguments » côté tsc ou `startupName` undefined).

- [ ] **Step 3 : Implémenter**

Dans `types.ts`, variante `game_start` :

```ts
| { t: 'game_start'; ts: number; seed: number; names: [string, string]; startupName: string }
```

Dans `engine.ts` :

```ts
readonly startupName: string;

constructor(cfg: GameConfig, seed: number, names: [string, string], startupName = '') {
  // … corps existant inchangé …
  this.startupName = startupName;
}
```

et dans le log du constructeur (ligne ~100) ajouter `startupName: this.startupName` :

```ts
this.log({ t: 'game_start', ts: 0, seed: this.seed, names: [this.state.players[0].name, this.state.players[1].name], startupName: this.startupName });
```

- [ ] **Step 4 : Vérifier**

Run : `npm test`
Expected : 40 tests passent (38 existants + 2 nouveaux).

- [ ] **Step 5 : Commit**

```bash
git add src/engine/types.ts src/engine/engine.ts src/engine/startup-name.test.ts
git commit -m "Engine — startupName optionnel, exposé et loggé dans game_start"
```

---

### Task 3 : copy.yaml + copy.ts — sections attract, setup, onboarding

**Files:**
- Modify: `fondateurs/src/ui/copy.yaml` (ajouter `attract`, `setup`, `onboarding` ; supprimer `lobby` et `rules` ; `gameOver.titleCompleted/titleSunk` deviennent des gabarits `{startup}`)
- Modify: `fondateurs/src/ui/copy.ts` (pont typé correspondant)

**Interfaces:**
- Produces (utilisé par Tasks 4-7) :
  - `COPY.attract = { titleA, titleB, tagline, hook, cta: string }`
  - `COPY.setup = { title, fieldP1, fieldP2, fieldStartup, defaultStartup, go: string }`
  - `COPY.onboarding = { skip, next, ready, demoHint, demoCard: string; waiting(name: string): string; step1|step2|step5: { title, body }, step3: { title, items: [string,string,string][], stop }, step4: { title, epargner(pct), investir(pct) } }`
  - `COPY.gameOver.titleCompleted(startup: string)` et `titleSunk(startup: string)`
- Consumes : renommages de Task 1.

- [ ] **Step 1 : Remplacer `lobby`/`rules` par les nouvelles sections dans copy.yaml**

```yaml
# Écran d'attraction : plein écran commun, vitrine du stand.
attract:
  titleA: "VALO"
  titleB: "RUSH"
  tagline: "Montez une startup à deux. Faites grimper sa valorisation. Découvrez quels entrepreneurs vous êtes."
  hook: "10 000 € en caisse, 4 trimestres, tous les choix comptent."
  cta: "ON MONTE LA BOÎTE"

# Paramétrage de la partie : écran commun, clavier tactile custom.
setup:
  title: "PARAMÉTREZ VOTRE PARTIE"
  fieldP1: "FONDATEUR 1"
  fieldP2: "FONDATEUR 2"
  fieldStartup: "NOM DE VOTRE STARTUP"
  defaultStartup: "VOTRE BOÎTE"
  go: "C'EST PARTI"

# Tutoriel : 5 étapes, chaque joueur avance seul sur son demi-écran.
onboarding:
  skip: "Passer le tutoriel"
  next: "SUIVANT"
  ready: "PRÊT À JOUER"
  waiting: "✓ Prêt ! On attend {name}…"
  demoHint: "Essaie : tape sur l'enveloppe"
  demoCard: "CONTRAT SIGNÉ !"
  step1:
    title: "TON COMPTE COURANT"
    body: "Chaque associé a un compte courant : vous démarrez avec 10 000 €, la moitié chacun. Les charges (loyer, salaires…) le font fondre en continu."
  step2:
    title: "GAGNE DE L'ARGENT"
    body: "Ouvre ton courrier et décroche des contrats. Chaque contrat rapporte un pourcentage de ton compte courant : ×1,5 puis ×2, ×3… Plus ton compte est rempli, plus chaque contrat rapporte gros."
  step3:
    title: "MÉFIE-TOI"
    items:
      - ["rubber-stamp-tool", "URSSAF", "ton compte courant est divisé par 2."]
      - ["explosion-cartoon", "FAILLITE", "compte courant à zéro. Ton associé pourra te réanimer."]
      - ["envelope-mystery", "MYSTÈRE", "une surprise."]
    stop: "À tout moment, tape STOP : ton compte est figé jusqu'à la fin du trimestre."
  step4:
    title: "À LA FIN DE CHAQUE TRIMESTRE, CHOISIS"
    epargner: "ÉPARGNER : à l'abri sur le compte épargne commun, +{pct} % par trimestre."
    investir: "INVESTIR : +{pct} % sur tes contrats, valable uniquement au prochain trimestre."
  step5:
    title: "LA VALORISATION"
    body: "La valorisation de votre startup = ton compte courant + celui de ton associé + votre compte épargne. Tout compte."
    goal: "Le but : finir l'année avec la meilleure valorisation, à deux."
```

et dans `gameOver` :

```yaml
  titleCompleted: "{startup} A TENU L'ANNÉE"
  titleSunk: "{startup} A COULÉ"
```

(Apostrophes typographiques `’` partout comme le reste du fichier. Les sections `lobby:` et `rules:` sont supprimées.)

- [ ] **Step 2 : Mettre à jour le pont `copy.ts`**

Supprimer les blocs `lobby` et `rules`, ajouter :

```ts
attract: {
  titleA: raw.attract.titleA as string,
  titleB: raw.attract.titleB as string,
  tagline: raw.attract.tagline as string,
  hook: raw.attract.hook as string,
  cta: raw.attract.cta as string,
},

setup: {
  title: raw.setup.title as string,
  fieldP1: raw.setup.fieldP1 as string,
  fieldP2: raw.setup.fieldP2 as string,
  fieldStartup: raw.setup.fieldStartup as string,
  defaultStartup: raw.setup.defaultStartup as string,
  go: raw.setup.go as string,
},

onboarding: {
  skip: raw.onboarding.skip as string,
  next: raw.onboarding.next as string,
  ready: raw.onboarding.ready as string,
  demoHint: raw.onboarding.demoHint as string,
  demoCard: raw.onboarding.demoCard as string,
  waiting: (name: string) => t(raw.onboarding.waiting, { name }),
  step1: { title: raw.onboarding.step1.title as string, body: raw.onboarding.step1.body as string },
  step2: { title: raw.onboarding.step2.title as string, body: raw.onboarding.step2.body as string },
  step3: {
    title: raw.onboarding.step3.title as string,
    items: raw.onboarding.step3.items as [string, string, string][],
    stop: raw.onboarding.step3.stop as string,
  },
  step4: {
    title: raw.onboarding.step4.title as string,
    epargner: (pct: string) => t(raw.onboarding.step4.epargner, { pct }),
    investir: (pct: string) => t(raw.onboarding.step4.investir, { pct }),
  },
  step5: { title: raw.onboarding.step5.title as string, body: raw.onboarding.step5.body as string, goal: raw.onboarding.step5.goal as string },
},
```

et dans le bloc `gameOver` :

```ts
titleCompleted: (startup: string) => t(raw.gameOver.titleCompleted, { startup }),
titleSunk: (startup: string) => t(raw.gameOver.titleSunk, { startup }),
```

- [ ] **Step 3 : Constater la casse attendue puis NE PAS la corriger ici**

Run : `npm run build`
Expected : FAIL — `main.ts` référence encore `COPY.lobby`, `COPY.rules`, `COPY.gameOver.titleCompleted` (non appelé). C'est normal : Task 4 réécrit ces usages. **Ne pas committer build cassé : Tasks 3 et 4 se committent ensemble à la fin de Task 4.**

---

### Task 4 : État UI + écran ATTRACT (et dépose de lobby/règles)

**Files:**
- Modify: `fondateurs/src/main.ts`
- Modify: `fondateurs/src/style.css`

**Interfaces:**
- Consumes : `COPY.attract` (Task 3).
- Produces (Tasks 5-6) : état module `uiScreen: 'attract' | 'setup' | 'onboarding' | 'game'`, `setupValues`, `setupFocus`, `startupName`, `onbStep`, `onbReady`, `onboardingSeen` ; actions `attract-go` ; `signature()` intègre tout cet état.

- [ ] **Step 1 : Remplacer l'état lobby/règles par l'état parcours**

Supprimer les déclarations `lobbyReady` (ligne ~82), `rulesOpen` (~86), `rulesSeen` (~87) et ajouter à la place :

```ts
// ------------------------------------------------------------- parcours d'entrée
type UiScreen = 'attract' | 'setup' | 'onboarding' | 'game';
type SetupField = 'p0' | 'p1' | 'startup';
let uiScreen: UiScreen = 'attract';
let setupFocus: SetupField = 'p0';
let setupValues: Record<SetupField, string> = { p0: '', p1: '', startup: '' };
let startupName = '';
/** Étape courante (1-5) et état prêt de chaque joueur dans le tutoriel. */
let onbStep: [number, number] = [1, 1];
let onbReady: [boolean, boolean] = [false, false];
/** Enveloppe démo (étape 2) : timestamp d'ouverture, avance auto ensuite. */
let onbDemoOpenedAt: [number, number] = [0, 0];
let onboardingSeen = false;
```

- [ ] **Step 2 : Mettre à jour `signature()` et `rebuild()`**

`signature()` (remplace les mentions `lobbyReady`/`rulesOpen`) :

```ts
function signature(): string {
  const s = engine.state;
  const ps = s.players
    .map((p) => `${p.status}:${p.ready}:${p.eventAnswered}:${eventHoldActive(p.id)}`)
    .join('|');
  const entry = `${uiScreen}|${setupFocus}|${Object.values(setupValues).join('')}|${onbStep.join()}|${onbReady.join()}|${onbDemoOpenedAt.map((t0) => t0 > 0).join()}`;
  return `${s.phase}|${s.round}|${ps}|${entry}|${gamesPlayed}`;
}
```

`rebuild()` — le `case 'LOBBY'` devient :

```ts
case 'LOBBY':
  half.innerHTML = uiScreen === 'onboarding' ? renderOnboarding(p.id) : `<div class="lobby"></div>`;
  break;
```

et la gestion de l'overlay en bas de `rebuild()` (remplace le bloc `rulesOpen`) :

```ts
const entryOverlay = s.phase === 'LOBBY' && (uiScreen === 'attract' || uiScreen === 'setup');
overlay.hidden = !(entryOverlay || s.phase === 'COUNTDOWN' || s.phase === 'GAME_OVER');
if (entryOverlay) {
  overlay.innerHTML = uiScreen === 'attract' ? renderAttract() : renderSetup();
  return;
}
```

Supprimer `renderLobby()` et `renderRules()` en entier. Ajouter un `renderOnboarding` provisoire (remplacé en Task 6) :

```ts
function renderOnboarding(_id: PlayerId): string {
  return `<div class="panel"></div>`;
}
```

- [ ] **Step 3 : Écrire `renderAttract()` et son action**

```ts
function renderAttract(): string {
  return `
    <div class="attract">
      <img class="attract-hero" src="${ART('valorush-emblem')}" alt="" draggable="false">
      <div class="logo attract-logo">${COPY.attract.titleA}<em>${COPY.attract.titleB}</em></div>
      <p class="attract-tagline">${COPY.attract.tagline}</p>
      <p class="attract-hook">${COPY.attract.hook}</p>
      <button class="cta attract-cta" data-action="attract-go">${COPY.attract.cta}</button>
    </div>`;
}
```

Dans le `switch (action)` : supprimer les cases `lobby` et `rules-go`, ajouter :

```ts
case 'attract-go':
  sfx.tap();
  uiScreen = 'setup';
  break;
```

- [ ] **Step 4 : CSS de l'attract**

Ajouter dans `style.css` (après le bloc `.cd` du countdown) :

```css
/* ---------- parcours d'entrée : attract plein écran ---------- */
.attract {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.6rem;
  text-align: center;
  height: 100%;
  padding: 3rem;
}

.attract-hero {
  width: 220px;
  filter: drop-shadow(0 10px 14px rgba(43, 30, 14, 0.35));
}

.attract-logo {
  font-size: 6.5rem;
}

.attract-tagline {
  font-family: var(--font-hand);
  font-size: 2.4rem;
  font-weight: 700;
  color: var(--pencil);
  max-width: 34ch;
  line-height: 1.25;
}

.attract-hook {
  font-size: 1.5rem;
  color: var(--muted);
  letter-spacing: 0.03em;
}

.attract-cta {
  font-size: 2.4rem;
  padding: 1.7rem 3.4rem;
  background: var(--money);
}
```

- [ ] **Step 5 : Réécrire les usages cassés restants**

- `renderGameOver()` ligne ~504 : `${sunk ? COPY.gameOver.titleSunk(startupName) : COPY.gameOver.titleCompleted(startupName)}`
- Toute référence restante à `COPY.lobby`/`COPY.rules`/`lobbyReady`/`rulesOpen`/`rulesSeen` : `grep -n "COPY.lobby\|COPY.rules\|lobbyReady\|rulesOpen\|rulesSeen" src/main.ts` doit sortir vide (le stub de Task 6 gère l'onboarding).
- `case 'replay'` et `case 'newsession'` : voir Task 7 (laisser tels quels ici, ils compilent).

- [ ] **Step 6 : Vérifier build + rendu**

Run : `npm run build`
Expected : ✓ (la casse de Task 3 est résorbée).
Vérif manuelle : http://localhost:5173 affiche l'attract plein écran ; taper le CTA montre un overlay vide (setup arrive en Task 5).

- [ ] **Step 7 : Commit (Tasks 3+4 ensemble)**

```bash
git add src/ui/copy.yaml src/ui/copy.ts src/main.ts src/style.css
git commit -m "Parcours d'entrée — écran ATTRACT plein écran, dépose du lobby splitté et des règles"
```

---

### Task 5 : Écran SETUP + clavier AZERTY custom

**Files:**
- Modify: `fondateurs/src/main.ts`
- Modify: `fondateurs/src/style.css`

**Interfaces:**
- Consumes : `COPY.setup` (Task 3), état Task 4, `new GameEngine(cfg, seed, names, startupName)` (Task 2).
- Produces : actions `setup-focus`, `kb` (data-k), `setup-go` ; à la sortie, `engine` reconstruit avec les vrais noms et `uiScreen === 'onboarding'`.

- [ ] **Step 1 : Écrire `renderSetup()`**

```ts
const KB_ROWS = ['AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN-'];

function renderSetup(): string {
  const field = (key: SetupField, label: string, cls: string): string => `
    <button class="setup-field ${cls}${setupFocus === key ? ' focused' : ''}" data-action="setup-focus" data-field="${key}">
      <small>${label}</small>
      <span>${setupValues[key] || '&nbsp;'}</span>
    </button>`;
  const keys = KB_ROWS.map(
    (row) => `<div class="kb-row">${[...row].map((k) => `<button class="kb-key" data-action="kb" data-k="${k}">${k}</button>`).join('')}</div>`,
  ).join('');
  return `
    <div class="setup">
      <h2>${COPY.setup.title}</h2>
      <div class="setup-fields">
        ${field('p0', COPY.setup.fieldP1, 'f-p1')}
        ${field('p1', COPY.setup.fieldP2, 'f-p2')}
        ${field('startup', COPY.setup.fieldStartup, 'f-startup')}
      </div>
      <div class="kb">
        ${keys}
        <div class="kb-row">
          <button class="kb-key kb-wide" data-action="kb" data-k="space">␣</button>
          <button class="kb-key kb-wide" data-action="kb" data-k="back">⌫</button>
          <button class="kb-key kb-wide kb-ok" data-action="kb" data-k="ok">OK</button>
        </div>
      </div>
      <button class="cta setup-go" data-action="setup-go">${COPY.setup.go}</button>
    </div>`;
}
```

- [ ] **Step 2 : Les actions dans le `switch`**

```ts
case 'setup-focus':
  sfx.tap();
  setupFocus = target.dataset.field as SetupField;
  break;
case 'kb': {
  sfx.tap();
  const k = target.dataset.k!;
  const cur = setupValues[setupFocus];
  if (k === 'back') setupValues[setupFocus] = cur.slice(0, -1);
  else if (k === 'ok') setupFocus = setupFocus === 'p0' ? 'p1' : 'startup';
  else if (cur.length < 12) setupValues[setupFocus] = cur + (k === 'space' ? ' ' : k);
  break;
}
case 'setup-go': {
  sfx.tap();
  const n0 = setupValues.p0.trim() || COPY.defaultNames[0];
  const n1 = setupValues.p1.trim() || COPY.defaultNames[1];
  startupName = setupValues.startup.trim() || COPY.setup.defaultStartup;
  engine = new GameEngine(CFG, newSeed(), [n0, n1], startupName);
  eventCursor = 0;
  cellResults = [new Map(), new Map()];
  uiScreen = 'onboarding';
  break;
}
```

- [ ] **Step 3 : CSS setup + clavier**

```css
/* ---------- setup : saisie collaborative + clavier custom ---------- */
.setup {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.4rem;
  height: 100%;
  padding: 2rem;
}

.setup h2 {
  font-family: var(--font-display);
  font-size: 2.6rem;
  letter-spacing: 0.04em;
  color: var(--ink);
}

.setup-fields {
  display: flex;
  gap: 1rem;
}

.setup-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 240px;
  padding: 0.8rem 1.1rem;
  border-radius: 0.8rem;
  border: 3px solid rgba(44, 38, 29, 0.35);
  background: var(--paper-card);
  color: var(--ink);
  text-align: left;
}

.setup-field small {
  font-size: 0.95rem;
  letter-spacing: 0.06em;
  color: var(--muted);
}

.setup-field span {
  font-family: var(--font-display);
  font-size: 1.7rem;
  min-height: 2rem;
}

.setup-field.f-p1.focused { border-color: var(--p1); }
.setup-field.f-p2.focused { border-color: var(--p2); }
.setup-field.f-startup.focused { border-color: var(--gold); }

.kb {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  align-items: center;
}

.kb-row {
  display: flex;
  gap: 0.45rem;
}

.kb-key {
  width: 3.6rem;
  height: 3.6rem;
  border-radius: 0.55rem;
  border: 2px solid rgba(44, 38, 29, 0.4);
  background: var(--paper-card);
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 1.4rem;
}

.kb-key:active {
  transform: translateY(2px);
  background: color-mix(in srgb, var(--gold) 18%, var(--paper-card));
}

.kb-wide { width: 7.6rem; }
.kb-ok { background: color-mix(in srgb, var(--money) 18%, var(--paper-card)); }

.setup-go { font-size: 1.9rem; padding: 1.2rem 2.6rem; background: var(--money); }
```

- [ ] **Step 4 : Vérifier build + parcours Playwright partiel**

Run : `npm run build` — Expected : ✓.
Playwright (`browser_evaluate` sur http://localhost:5173) : taper `attract-go`, puis les touches `L`,`É`?→ non, lettres A-Z seulement : `L`,`E`,`A` ; `data-k="ok"` ; vérifier `setupValues` via le DOM (`.setup-field.f-p1 span` contient `LEA`, focus passé à `f-p2`).

- [ ] **Step 5 : Commit**

```bash
git add src/main.ts src/style.css
git commit -m "Parcours d'entrée — écran SETUP commun avec clavier AZERTY custom"
```

---

### Task 6 : Onboarding 5 étapes par joueur

**Files:**
- Modify: `fondateurs/src/main.ts` (remplacer le stub `renderOnboarding`, actions, démarrage)
- Modify: `fondateurs/src/style.css`

**Interfaces:**
- Consumes : `COPY.onboarding` (Task 3), état Task 4, `CFG.BANK_YIELD_PCT`, `CFG.SHOP_BONUS_PCT`.
- Produces : actions `onb-next`, `onb-demo`, `onb-skip`, `onb-ready` ; quand `onbReady[0] && onbReady[1]` → `engine.startGame`, `uiScreen = 'game'`, `onboardingSeen = true`.

- [ ] **Step 1 : Écrire `renderOnboarding` complet (remplace le stub)**

```ts
function renderOnboarding(id: PlayerId): string {
  const other = engine.state.players[(1 - id) as PlayerId];
  if (onbReady[id]) {
    return `
      <div class="panel onb">
        <div class="waiting">${COPY.onboarding.waiting(other.name)}</div>
      </div>`;
  }
  const step = onbStep[id];
  const dots = [1, 2, 3, 4, 5]
    .map((n) => `<span class="onb-dot${n === step ? ' on' : ''}"></span>`)
    .join('');
  const skip = `<button class="onb-skip" data-action="onb-skip" data-p="${id}">${COPY.onboarding.skip}</button>`;
  const next = `<button class="ready-btn" data-action="onb-next" data-p="${id}">${COPY.onboarding.next}</button>`;
  const o = COPY.onboarding;
  let body = '';
  if (step === 1) {
    body = `<h2>${o.step1.title}</h2><p class="onb-body">${o.step1.body}</p>${next}`;
  } else if (step === 2) {
    const opened = onbDemoOpenedAt[id] > 0;
    body = `
      <h2>${o.step2.title}</h2>
      <p class="onb-body">${o.step2.body}</p>
      ${
        opened
          ? `<div class="onb-demo-card">${o.demoCard} <b>×1,5</b></div>`
          : `<button class="onb-demo" data-action="onb-demo" data-p="${id}">
               <img src="${ART('envelope-kraft-closed')}" alt="" draggable="false">
             </button>
             <p class="onb-hint">${o.demoHint}</p>`
      }`;
  } else if (step === 3) {
    const rows = o.step3.items
      .map(
        ([sprite, name, desc]) =>
          `<div class="rule"><img class="r-icon" src="${ART(sprite)}" alt="" draggable="false"><b>${name}</b><span>${desc}</span></div>`,
      )
      .join('');
    body = `<h2>${o.step3.title}</h2><div class="onb-rules">${rows}</div><p class="onb-body">${o.step3.stop}</p>${next}`;
  } else if (step === 4) {
    body = `
      <h2>${o.step4.title}</h2>
      <p class="onb-body">${o.step4.epargner(nf.format(CFG.BANK_YIELD_PCT * 100))}</p>
      <p class="onb-body">${o.step4.investir(nf.format(CFG.SHOP_BONUS_PCT * 100))}</p>
      ${next}`;
  } else {
    body = `
      <h2>${o.step5.title}</h2>
      <p class="onb-body">${o.step5.body}</p>
      <p class="onb-body onb-goal">${o.step5.goal}</p>
      <button class="ready-btn" data-action="onb-ready" data-p="${id}">${o.ready}</button>`;
  }
  return `<div class="panel onb"><div class="onb-dots">${dots}</div>${body}${skip}</div>`;
}
```

- [ ] **Step 2 : Les actions + l'avance auto de la démo + le départ**

Dans le `switch` :

```ts
case 'onb-next':
  sfx.tap();
  onbStep[p] = Math.min(5, onbStep[p] + 1);
  break;
case 'onb-demo':
  sfx.kaChing();
  onbDemoOpenedAt[p] = now;
  break;
case 'onb-skip':
case 'onb-ready':
  sfx.tap();
  onbReady[p] = true;
  break;
```

(`sfx.kaChing()` est le son de gain existant dans `src/ui/audio.ts` — celui du vrai contrat.)

Dans `frame()` (avant le calcul de signature) :

```ts
// Démo d'enveloppe (étape 2) : l'ouverture montre le gain puis avance seule.
for (const id of [0, 1] as PlayerId[]) {
  if (uiScreen === 'onboarding' && onbStep[id] === 2 && onbDemoOpenedAt[id] > 0 && performance.now() > onbDemoOpenedAt[id] + 1800) {
    onbStep[id] = 3;
    onbDemoOpenedAt[id] = 0;
  }
}
// Les deux prêts → la partie démarre.
if (uiScreen === 'onboarding' && onbReady[0] && onbReady[1]) {
  uiScreen = 'game';
  onboardingSeen = true;
  engine.startGame(performance.now());
}
```

- [ ] **Step 3 : CSS onboarding**

```css
/* ---------- onboarding : 5 étapes par demi-écran ---------- */
.onb { text-align: center; align-items: center; }

.onb-dots { display: flex; gap: 0.55rem; justify-content: center; }

.onb-dot {
  width: 0.85rem;
  height: 0.85rem;
  border-radius: 50%;
  background: rgba(44, 38, 29, 0.25);
}

.onb-dot.on { background: var(--gold); }

.onb-body {
  font-size: 1.45rem;
  line-height: 1.45;
  max-width: 44ch;
  margin: 0 auto;
}

.onb-goal { font-weight: 700; }

.onb-rules { display: flex; flex-direction: column; gap: 0.8rem; text-align: left; }

.onb-demo { background: none; border: none; animation: onb-pulse 1.2s ease-in-out infinite; }

.onb-demo img { width: 150px; }

@keyframes onb-pulse {
  0%, 100% { transform: scale(1); }
  50% { transform: scale(1.07); }
}

.onb-demo-card {
  font-family: var(--font-display);
  font-size: 2rem;
  color: var(--money);
  padding: 1.2rem 2rem;
  border: 3px solid var(--money);
  border-radius: 0.9rem;
  background: var(--paper-card);
}

.onb-hint { font-family: var(--font-hand); font-size: 1.6rem; color: var(--pencil); font-weight: 700; }

.onb-skip {
  background: none;
  border: none;
  color: var(--muted);
  font-size: 1.1rem;
  text-decoration: underline;
}

.onb .waiting { font-size: 1.6rem; }
```

(`.rule`/`.r-icon` existent déjà — réutilisés tels quels.)

- [ ] **Step 4 : Vérifier build + parcours**

Run : `npm run build` — Expected ✓.
Playwright : dérouler attract → setup → `setup-go` → chaque demi-écran affiche l'étape 1 ; `onb-next` x1 → étape 2 avec enveloppe qui pulse ; `onb-demo` → carte CONTRAT SIGNÉ puis étape 3 après ~2 s ; `onb-skip` côté J2 → « ✓ Prêt ! » ; finir J1 jusqu'à `onb-ready` → countdown démarre.

- [ ] **Step 5 : Commit**

```bash
git add src/main.ts src/style.css
git commit -m "Parcours d'entrée — onboarding 5 étapes par joueur, démo d'enveloppe, skip"
```

---

### Task 7 : Nom de startup en jeu + REJOUER / NOUVELLE SESSION

**Files:**
- Modify: `fondateurs/src/main.ts` (`resetGame` ~l.108, `updateLive` spine ~l.605, cases `replay`/`newsession`)

**Interfaces:**
- Consumes : `startupName`, `engine.startupName` (Task 2), état Task 4.

- [ ] **Step 1 : `resetGame` conserve noms + startup**

```ts
function resetGame(): void {
  const names: [string, string] = [engine.state.players[0].name, engine.state.players[1].name];
  engine = new GameEngine(CFG, newSeed(), names, startupName);
  eventCursor = 0;
  cellResults = [new Map(), new Map()];
}
```

- [ ] **Step 2 : Post-it central = nom de la startup pendant la partie**

Dans `updateLive()` :

```ts
spineBest.textContent =
  s.phase !== 'LOBBY' && startupName
    ? startupName
    : bestValuation > 0
      ? COPY.spine.best(euros(bestValuation))
      : COPY.spine.idle;
```

- [ ] **Step 3 : `newsession` repart de l'ATTRACT**

```ts
case 'newsession':
  sfx.tap();
  gamesPlayed = 0;
  bestValuation = 0;
  bestValuationGame = 0;
  uiScreen = 'attract';
  setupFocus = 'p0';
  setupValues = { p0: '', p1: '', startup: '' };
  startupName = '';
  onbStep = [1, 1];
  onbReady = [false, false];
  onbDemoOpenedAt = [0, 0];
  onboardingSeen = false;
  engine = new GameEngine(CFG, newSeed(), [...COPY.defaultNames]);
  eventCursor = 0;
  cellResults = [new Map(), new Map()];
  break;
```

(`case 'replay'` reste `resetGame(); engine.startGame(now);` — grâce au Step 1 il conserve noms et startup, sans repasser par l'onboarding. `onboardingSeen` documente l'intention et reste disponible si on veut un jour re-proposer le tuto.)

- [ ] **Step 4 : Vérifier**

Run : `npm run build && npm test` — Expected : ✓ et 40 tests.
Playwright : finir une partie (ou forcer double faillite en n'ouvrant rien), vérifier le titre « {STARTUP} A COULÉ », taper REJOUER → countdown direct avec mêmes noms ; NOUVELLE SESSION → retour ATTRACT.

- [ ] **Step 5 : Commit**

```bash
git add src/main.ts
git commit -m "Startup nommée dans la colonne et au game over ; REJOUER conserve, NOUVELLE SESSION repart de l'attract"
```

---

### Task 8 : Validation de bout en bout + captures

**Files:**
- Aucun changement de code attendu (correctifs éventuels seulement).

- [ ] **Step 1 : Parcours Playwright complet**

Sur http://localhost:5173 (recharger d'abord) : ATTRACT (capture) → CTA → SETUP : saisir `LEA` (OK) `SAM` (OK) `PIXELCORP` (capture) → C'EST PARTI → onboarding : J1 déroule les 5 étapes dont la démo (captures étapes 2 et 5), J2 skip → countdown → en manche vérifier : HUD « COMPTE COURANT », colonne « COMPTE ÉPARGNE » + post-it « PIXELCORP » ; fin de trimestre : bouton « ÉPARGNER » (capture).

- [ ] **Step 2 : Vérifications texte automatiques**

Run : `grep -rn "COFFRE\|TA PART" src/ | grep -v test` — Expected : aucune occurrence.
Run : `npm test && npm run build` — Expected : 40 tests ✓, build ✓.

- [ ] **Step 3 : Envoyer les captures à William pour validation visuelle, puis commit final éventuel des retouches.**
