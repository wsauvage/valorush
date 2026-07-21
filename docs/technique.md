# Documentation technique

## Stack

| Rôle | Choix | Version |
|---|---|---|
| Langage | TypeScript strict (`noUnusedLocals`, etc.) | ^5.6 |
| Build / dev server | Vite (`--host` : accessible sur le réseau local) | ^6 |
| UI du jeu | Vanilla TS + DOM/CSS (pas de framework) | — |
| Polices (embarquées, offline) | @fontsource : Alfa Slab One (display), Archivo 500/700 (UI), Caveat 700 (manuscrit), Courier Prime 400/700 (montants, chiffres tabulaires) | ^5 |
| Traitement d'images (pipeline art) | sharp | dev |
| Exécution scripts TS | tsx (`npm run sim`) | dev |
| Sons | Web Audio synthétisé (`src/ui/audio.ts`) — zéro asset | — |

## Arborescence

```
startup/
├── CAHIER_DES_CHARGES.md        ← référence produit (ne pas dériver sans décision)
├── sim_entrepreneur_F.py        ← oracle Python (composition F validée)
├── docs/                        ← cette documentation
└── fondateurs/                  ← l'application
    ├── index.html
    ├── art/                     ← pipeline assets (voir docs/assets.md)
    │   ├── STYLE.md             ← guide de style (à citer dans chaque prompt)
    │   ├── MANIFEST.md          ← liste canonique des sprites
    │   ├── jobs.json            ← jobs fal de la 1ʳᵉ fournée (rejouable)
    │   ├── raw/                 ← générations brutes archivées (ancre)
    │   └── cutouts/             ← sorties détourées avant post-traitement
    ├── public/art/              ← sprites finaux (PNG transparents ≤512px) + LICENSES.md
    ├── scripts/
    │   ├── sim.ts               ← harnais de simulation §12
    │   └── fetch-art.mjs        ← poll fal → détourage → trim/resize
    └── src/
        ├── engine/              ← MOTEUR PUR (aucun import DOM, temps injecté)
        │   ├── config.ts        ← TOUS les paramètres §6 (+ COUNTDOWN, TRANSFER_STEP)
        │   ├── types.ts         ← état, événements, GameLog (le contrat JSON)
        │   ├── rng.ts           ← mulberry32 seedable, shuffle, pick
        │   └── engine.ts        ← classe GameEngine (les règles §5)
        ├── ui/
        │   ├── audio.ts         ← sfx synthétisés (ka-ching, tampon, explosion…)
        │   └── copy.ts          ← TOUT le wording (ton : tutoiement Vocaneo)
        ├── main.ts              ← boucle rAF, rendu par phase, entrées tactiles
        └── style.css            ← toute la DA « Bureau du fondateur »
```

## Commandes

```bash
npm run dev          # dev server HMR, http://localhost:5173 (+ IP réseau)
npm run build        # tsc --noEmit puis vite build → dist/ (statique, offline)
npm run preview      # sert dist/ pour vérification
npm run sim          # simulation 20 000 parties/profil (arg : npm run sim -- 60000)
node scripts/fetch-art.mjs art/jobs.json   # pipeline assets (docs/assets.md)
```

## API du moteur (`GameEngine`)

```ts
const engine = new GameEngine(config, seed, [name1, name2]);

engine.startGame(now)                    // LOBBY → COUNTDOWN (log game_start)
engine.tick(now)                         // fonte + transitions ; à appeler en continu
engine.openEnvelope(p, index, now)       // taper une enveloppe → OpenOutcome | null
engine.stop(p, now, forced?)             // STOP (autorisé après ≥1 ouverture non fatale)
engine.adjustPending(p, 'bank'|'give', delta)  // panneau : montants en attente (annulables)
engine.availableForTransfer(p)           // trésorerie − montants en attente
engine.setReady(p, now)                  // Prêt ; quand les 2 : commit transferts → manche+1
engine.individualScore(p)                // contribution banque + trésorerie vivante (§5.2)
engine.teamScore()                       // banque + les deux trésoreries (valorisation)
engine.state                             // GameState (lecture directe par l'UI)
engine.events                            // GameEvent[] (append-only, consommé par curseur)
engine.toLog()                           // → GameLog (le contrat JSON de sortie)
```

Règles de conception du moteur :

- **Aucune valeur en dur** : tout vient de `config.ts`.
- **Le temps est un paramètre** : jamais de `Date.now()`/`performance.now()`
  dans `engine/` (seul `startedAtEpochMs` est capturé une fois pour le log).
- **Toute mutation d'état loggée** : si un futur comportement joueur a un sens
  psychométrique (§9), il DOIT produire un événement — le profiler ne voit que
  le log.
- Transferts en fin de manche : **en attente** (`pendingBank`/`pendingGive`),
  commités seulement quand les deux joueurs ont tapé Prêt → annulables et
  « recommençables » comme exigé par §5.5.

## Conventions UI (`main.ts`)

- **Rendu par phase** : `rebuild()` régénère le DOM d'une moitié quand la
  *signature* (`phase|round|statuts|ready|lobby|gamesPlayed`) change.
- **Valeurs vivantes** : éléments marqués `data-live="…"` mis à jour chaque
  frame sans reconstruire (trésorerie, scores, jauge de fonte, compte à
  rebours, montants du panneau).
- **Effets** : les événements du moteur (curseur `eventCursor`) déclenchent
  sons + animations (remplacement ciblé de la cellule ouverte, shake, flash).
- **Entrées** : un seul listener `pointerdown` délégué sur `#app`
  (`data-action` + `data-p`/`data-idx`) ; répétition auto sur appui maintenu
  pour les steppers ; `contextmenu` désactivé ; `touch-action: none`.
- **Scène** : `#app` fait 1920×1080 fixes, centré via
  `translate(-50%,-50%) scale(var(--stage-scale))` ; `fitStage()` recalcule au
  resize. Ne jamais utiliser d'unités viewport (vh/vw) dans `style.css` : tout
  est en rem/px, la scène s'occupe de l'échelle.
- **Sons** : `unlockAudio()` au premier geste (politique autoplay), tout est
  synthétisé dans `audio.ts`.

## Harnais de simulation (`npm run sim`)

Rejoue N parties avec 4 bots archétypaux (seuil de confort + probabilité de
couper ses pertes après URSSAF, mêmes définitions que l'oracle Python),
cadence de décision 1 s, **avec le vrai `GameEngine`**. Résultats de référence
(N=20 000, à ±0,5 pt) vs oracle §6 :

| Profil | Survie moteur TS | Cible oracle |
|---|---|---|
| prudent | 66 % | ≈68 % |
| équilibré | 41 % | ≈42 % |
| offensif | 21 % | ≈21 % |
| casse-cou | 8 % | ≈8 % |

~90-98 % des morts par Faillite (l'écart léger chez le prudent vient de la
fonte continue au ms vs pas de 1 s de l'oracle — assumé, plus réaliste).
**Après tout changement de règle ou de config, relancer la sim et comparer.**

## Pièges connus

- `fal.run` / `queue.fal.run` : REST auth = `Authorization: Key <clé>` ;
  le MCP, lui, utilise `Bearer`. Limite **10 requêtes concurrentes** (pool à 4
  dans `fetch-art.mjs`).
- Vite sert `public/` à la racine : les sprites se référencent `/art/x.png`.
- Les URLs CDN fal **expirent** : ne jamais compter dessus à long terme — les
  fichiers qui comptent sont archivés dans `art/raw/` et `art/cutouts/`.
- Playwright + fenêtre redimensionnée : les screenshots peuvent paraître
  décadrés (crop) alors que le rendu réel est correct — vérifier via
  `getBoundingClientRect` avant de « corriger » le centrage.
