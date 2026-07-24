# Documentation technique

## Stack

Monorepo npm workspaces (racine `startup/package.json`, `workspaces: ["game", "server"]`) :
deux packages, `@valorush/game` (le jeu, borne) et `@valorush/server` (l'API), plus
le moteur de règles partagé entre les deux (`game/src/engine`, importé tel quel
par le serveur pour recalculer les profils à l'ingestion).

| Rôle | Choix | Version |
|---|---|---|
| Langage | TypeScript strict (`noUnusedLocals`, etc.) | ^5.6 |
| Build / dev server (jeu) | Vite (`--host` : accessible sur le réseau local) | ^6 |
| UI du jeu | Vanilla TS + DOM/CSS (pas de framework) | — |
| Polices (embarquées, offline) | @fontsource : Alfa Slab One (display), Archivo 500/700 (UI), Caveat 700 (manuscrit), Courier Prime 400/700 (montants, chiffres tabulaires) | ^5 |
| Traitement d'images (pipeline art) | sharp | dev |
| Wording en YAML | @rollup/plugin-yaml (import de `copy.yaml` via `game/vite.config.ts`) | dev |
| Exécution scripts TS | tsx (`npm run sim`, `npm run dev -w server`) | dev |
| Sons | Web Audio synthétisé (`src/ui/audio.ts`) — zéro asset | — |
| API serveur | Fastify (routes, CORS via `@fastify/cors` pour la WebView Capacitor) | ^5.6 |
| Validation des payloads serveur | zod | ^3.25 |
| Persistance serveur | better-sqlite3 (fichier `data/valorush.sqlite`, synchrone) | ^12.4 |
| Bundle de prod serveur | esbuild (bundle unique `dist/server.js`, `better-sqlite3` en `--external`) | ^0.25 |
| Process manager VPS | pm2 (`ecosystem.config.cjs`, process `valorush-api`) | — |

Détail du contrat API, du déploiement et de la checklist de mise en service :
[serveur.md](serveur.md).

## Arborescence

```
startup/
├── package.json                  ← racine workspaces (npm workspaces : game, server)
├── CAHIER_DES_CHARGES.md          ← référence produit (ne pas dériver sans décision)
├── sim_entrepreneur_F.py          ← oracle Python V1 (historique)
├── sim_v3_full.py                 ← oracle avenant v3 (courbe composée, obsolète)
├── sim_v3b_entry_mult.py          ← ORACLE COURANT (× sur l'entrée de trimestre, 4 modes)
├── docs/                         ← cette documentation
├── game/                         ← l'application (borne), package @valorush/game
│   ├── index.html
│   ├── .env / .env.example       ← VITE_API_URL/KEY/BORNE_ID/EVENT_KEY (synchro serveur)
│   ├── art/                     ← pipeline assets (voir docs/assets.md)
│   │   ├── STYLE.md             ← guide de style (à citer dans chaque prompt)
│   │   ├── MANIFEST.md          ← liste canonique des sprites
│   │   ├── jobs.json            ← jobs fal de la 1ʳᵉ fournée (rejouable)
│   │   ├── jobs-v3.json         ← jobs fal des 14 sprites v3 (rejouable)
│   │   ├── raw/                 ← générations brutes archivées (ancre)
│   │   └── cutouts/             ← sorties détourées avant post-traitement
│   ├── public/art/              ← sprites finaux (PNG transparents ≤512px) + LICENSES.md
│   ├── scripts/
│   │   ├── sim.ts               ← harnais de simulation §12
│   │   ├── botGame.ts           ← parties bot déterministes (fixtures serveur + harnais sim)
│   │   ├── deploy-borne.sh      ← build + push APK Capacitor
│   │   └── fetch-art.mjs        ← poll fal → détourage → trim/resize
│   └── src/
│       ├── engine/              ← MOTEUR PUR (aucun import DOM, temps injecté)
│       │   ├── config.ts        ← TOUS les paramètres §6 + avenant v3 (MULT_CURVE, EVENT_*, SHOP_*, …)
│       │   ├── *.test.ts        ← tests moteur (vitest, npm test)
│       │   ├── types.ts         ← état, événements, GameLog (le contrat JSON)
│       │   ├── rng.ts           ← mulberry32 seedable, shuffle, pick
│       │   └── engine.ts        ← classe GameEngine (les règles §5)
│       ├── profile/             ← profil stub-0 partagé borne/serveur (voir architecture.md)
│       │   └── index.ts         ← GameLog → avgOpens/bankRatio → styleKey, algoVersion
│       ├── sync/                ← synchro borne → API (voir architecture.md)
│       │   ├── localGames.ts    ← file locale (localStorage), purge MAX_SETTLED=200
│       │   └── syncQueue.ts     ← envoi avec backoff, statuts pending/rejected
│       ├── photo/               ← module photo (voir architecture.md)
│       │   ├── capture.ts       ← caméra + recadrage à la prise (canvas)
│       │   ├── photoStore.ts    ← persistance IndexedDB pending/synced
│       │   └── photoQueue.ts    ← file d'envoi offline-first, clone de syncQueue
│       ├── ui/
│       │   ├── audio.ts         ← sfx synthétisés (ka-ching, tampon, explosion…)
│       │   ├── copy.yaml        ← TOUT le wording (relecture/traduction ici)
│       │   └── copy.ts          ← pont typé vers copy.yaml (mêmes clés, interpolation {var})
│       ├── main.ts              ← boucle rAF, rendu par phase, entrées tactiles,
│       │                          parcours d'entrée (uiScreen : attract/setup/photos/onboarding),
│       │                          appelle la synchro au game_over
│       ├── yaml.d.ts            ← déclaration du module *.yaml
│       └── style.css            ← toute la DA « Bureau du fondateur »
└── server/                       ← l'API, package @valorush/server (voir docs/serveur.md)
    ├── src/
    │   ├── index.ts             ← point d'entrée (écoute 127.0.0.1:8090)
    │   ├── app.ts               ← routes Fastify (POST /api/games, GET /api/leaderboard,
    │   │                          GET /api/games/:token, GET /api/health) + CORS
    │   ├── db.ts                ← ouverture SQLite, migrations, requêtes
    │   ├── ingest.ts            ← validation zod + calcul des profils à l'ingestion
    │   └── *.test.ts            ← tests serveur (vitest)
    ├── scripts/make-fixture.ts   ← fabrique un fixture via une vraie partie bot
    └── deploy/                   ← deploy.sh (rsync), ecosystem.config.cjs (pm2),
                                     package.prod.json, nginx-valorush.conf, public/ (placeholder)
```

## Commandes

Commandes du jeu (depuis `game/`, ou en délégué `-w game` depuis la racine) :

```bash
npm run dev          # dev server HMR, http://localhost:5173 (+ IP réseau)
npm run build        # tsc --noEmit puis vite build → dist/ (statique, offline)
npm run preview      # sert dist/ pour vérification
npm run sim          # simulation 20 000 parties/profil (arg : npm run sim -- 60000)
npm test             # tests moteur + profil + sync (vitest)
python3 ../sim_v3b_entry_mult.py   # oracle Python (depuis la racine du repo)
node scripts/fetch-art.mjs art/jobs.json   # pipeline assets (docs/assets.md)
```

Commandes racine (workspaces, orchestrent les deux packages) :

```bash
npm run dev          # délègue à game (dev server)
npm run build        # délègue à game
npm run test         # game puis server (64 tests game + 24 tests server)
npm run sim          # délègue à game
```

Commandes serveur (depuis la racine, `-w server`) :

```bash
DB_PATH=/tmp/valorush-dev.sqlite API_KEY=devkey npm run dev -w server
                                  # tsx watch, API sur 127.0.0.1:8090
                                  # DB_PATH et API_KEY sont obligatoires (pas de
                                  # défaut en dev) : sans eux le process ne démarre pas
npm test -w server               # 24 tests (vitest)
npm run build -w server          # esbuild → server/dist/server.js
bash server/deploy/deploy.sh     # build + rsync + pm2 reload sur le VPS (voir serveur.md)
```

**Piège Node local (important) : `better-sqlite3` n'a pas de binaire prébuilt
pour le Node 23 du poste** — toute commande npm touchant au workspace `server`
(dev, test, build, ou `npm test`/`npm run build` à la racine) doit tourner sous
Node 22 :

```bash
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"   # brew install node@22 (keg-only)
node --version   # → v22.x
```

Sans ce `PATH`, `npm install`/`vitest` échouent sur `server` avec une erreur de
binding natif (module compilé pour une ABI différente).

## API du moteur (`GameEngine`)

```ts
const engine = new GameEngine(config, seed, [name1, name2], startupName?);
// startupName (optionnel) : saisi à l'écran SETUP, exposé en propriété
// publique et loggé dans l'événement game_start.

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
  *signature* (`phase|round|statuts|ready|parcours d'entrée|gamesPlayed`)
  change. Le parcours d'entrée (attract → setup → onboarding) est un état UI
  (`uiScreen` + saisies + étapes/prêts d'onboarding) au-dessus de la phase
  `LOBBY` du moteur ; ATTRACT et SETUP se rendent dans l'overlay plein écran
  (`.overlay.entry`, fond papier opaque), l'onboarding dans les demi-écrans.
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

Rejoue N parties avec 4 bots archétypaux (**enveloppes visées par manche** +
probabilité de couper ses pertes après URSSAF — mêmes définitions que l'oracle
`sim_v3b_entry_mult.py`, la survie ne dépendant que du nombre d'ouvertures),
cadence de décision 1 s, **avec le vrai `GameEngine`** (événements §9 répondus
au hasard, boutique achetée dans ~50 % des cas). Résultats de référence
full-system v3 (N=15 000) vs oracle mode « full » :

| Profil (ouvertures/manche) | Survie moteur TS | Cible oracle |
|---|---|---|
| prudent (2) | ≈58 % | ≈60 % |
| équilibré (4) | ≈37 % | ≈36 % |
| offensif (6) | ≈21 % | ≈18 % |
| casse-cou (9) | ≈6 % | ≈5 % |

Les profils risqués font légèrement mieux que l'oracle : il ignore les
bénéfices réels des items de boutique (les filets sauvent des vies).
**Après tout changement de règle ou de config : `npm test`, puis relancer
l'oracle ET la sim, et comparer.**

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
