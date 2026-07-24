# Architecture

## Vue d'ensemble

Deux modules + un moteur pur, **un seul déploiement** (une web-app kiosque,
100 % offline). La séparation est logique, pas physique : sur un stand de
festival, chaque couture entre applications est un point de fragilité.

```
                     UNE SEULE APP (plein écran, offline)
┌──────────────────────────────┐      ┌──────────────────────────────┐
│  MODULE « APP WEB » (à venir) │      │  MODULE « JEU » (fait)        │
│  Avant : profils, pseudos,    │ ───▶ │  reçoit { joueurs, config,    │
│  photo (caméra du device)     │ JSON │  seed } — rien d'autre        │
│  Après : log → métriques →    │ ◀─── │  émet le GameLog (événements  │
│  OCEAN → style + compat,      │ JSON │  §9). Ne sait pas qu'OCEAN    │
│  classements, QR, email/RGPD, │      │  existe.                      │
│  export journée               │      │                               │
└──────────────────────────────┘      └──────────────────────────────┘
                    └── MOTEUR DE RÈGLES pur (partagé avec le
                        harnais de simulation §12, headless) ──┘
```

## Module serveur (backend)

Un troisième module, physiquement séparé cette fois (package `@valorush/server`,
process indépendant sur le VPS) : un pur dépôt + lecture de ce que le moteur a
déjà calculé et loggé, aucune logique de jeu côté serveur. Détail complet du
contrat API, du déploiement et des secrets : [serveur.md](serveur.md).

## Module profil (ocean-1)

`game/src/profile/` — post-traitement pur du GameLog, sans import DOM, partagé
borne/serveur (le serveur l'importe tel quel à l'ingestion). Pipeline :

```
GameLog ─▶ metrics.ts        13 métriques §9.2 (novelty, risk_push, latences,
        │                    don égalisateur, boutique, assertivité, revers...)
        ▶ ocean.ts           projection sur les ancres de tuning.ts (0-1),
        │                    report de poids des métriques sans occasion,
        │                    5 scores OCEAN + confiance par axe
        ▶ ocean.ts           assignProfile : axe le plus extrême → 1 des 10
        │                    profils (un par pôle), axe secondaire = nuance
        ▶ duo.ts             verdict duo (cascade sur la distance des vecteurs)
        ▶ reference.ts       partie de référence de la session (§8)
        ▶ index.ts           computeProfile / computeSessionReveal, algoVersion
```

Tout seuil/ancre/poids vit dans `tuning.ts` (philosophie de calibration
documentée en tête de fichier) ; calibration rejouable par
`npm run sim:profiles` (personas bots humanisés sur le vrai moteur). Le reveal
de fin de session (`game/src/ui/reveal.ts`) affiche 2 cartes profil + verdict
duo ; wording dans `copy.yaml`, illustrations `profil-*.png` (pipeline
assets.md). Chaque profil stocké porte `algoVersion` (`ocean-1`) pour pouvoir
recalculer toute la base quand l'algo évoluera.

## Module photo (`game/src/photo/`)

Trois fichiers, même philosophie découplée/testable que `sync/` :

- **`capture.ts`** — caméra (`getUserMedia`) et recadrage à la prise :
  géométrie pure (`captureSpec`), individuelles carré 512×512, équipe
  1280 px de large, JPEG 0.8.
- **`photoStore.ts`** — persistance IndexedDB des photos de session
  (`pending`/`synced`/`rejected` ; localStorage exclu, quota trop faible
  pour un blob JPEG).
- **`photoQueue.ts`** — file d'envoi offline-first, clone du pattern de
  `syncQueue.ts` (backoff 30 s → 5 min, mêmes règles de statuts HTTP).

`sessionId` (UUID) : généré côté borne à la validation du setup, rattache
les photos d'une session et les parties qui y sont jouées. Il voyage dans
l'enveloppe de `POST /api/games` (`game/src/sync/syncQueue.ts`) comme champ
**optionnel**, ignoré sans erreur par le serveur actuel (aucune colonne
`session_id` côté `games` pour l'instant) — exploité au plan 2 (schéma
`sessions`/`session_photos`, cf. `docs/superpowers/specs/2026-07-24-photos-emails-design.md`).

La synchro des photos elle-même vise `POST /api/sessions/:id/photos` —
**cet endpoint n'existe pas encore côté serveur** (livrable du plan 2 de la
même spec) : `photoQueue.ts` retente en boucle jusqu'à sa mise en service,
sans bloquer le jeu.

Parcours d'entrée mis à jour : `attract → setup → photos → onboarding`
(`uiScreen` dans `main.ts`) — écran photos entre le setup et l'onboarding,
3 étapes séquentielles (joueur 1, joueur 2, équipe), sautable sans bloquer
la partie (caméra refusée/absente → fallback initiale colorée en avatar).

Flux de bout en bout, borne → serveur :

```
GameEngine.toLog()  (game_over)
        │
        ▼
game/src/sync/localGames.ts   ← écrit d'abord en localStorage (index-first),
        │                        purge au-delà de MAX_SETTLED=200, dégradation
        │                        propre si le quota localStorage est atteint
        ▼
game/src/sync/syncQueue.ts    ← tente l'envoi ; 400 → rejected définitif,
        │                        401/5xx/réseau → pending + retry (backoff
        │                        30 s → 5 min) ; no-op complet si
        │                        VITE_API_URL absent (mode borne offline pur)
        ▼
POST /api/games (x-api-key)   ← idempotent sur id (rejoue sans doublon),
        │                        409 si collision d'id avec un autre token,
        │                        payload invalide → 400 journalisé
        ▼
server/src/ingest.ts          ← validation zod, calcul du profil (même code
        │                        que game/src/profile, importé tel quel)
        ▼
SQLite (data/valorush.sqlite) ← une ligne par partie, token public distinct
                                  de l'id interne
```

Lecture ensuite via `GET /api/leaderboard` (classements équipe/individuel) et
`GET /api/games/:token` (page de partie publique, consultée via le QR code —
payload public, jamais le log brut). CORS activé côté serveur : la borne
tourne dans une WebView Capacitor, origine non nginx-front classique.

## Le contrat JSON

L'interface entre les deux modules est le type `GameLog`
(`game/src/engine/types.ts`) :

- **Entrée du jeu** : `{ config (§6), seed, names[2] }`.
- **Sortie du jeu** : `GameLog = { version, seed, startedAtEpochMs, config,
  names, events[] }` — la liste exhaustive des événements horodatés (ms) :
  `game_start`, `round_start`, `open` (avec type, multiplicateur, latence de
  décision, « une Mystère était disponible et non choisie », « après un
  revers »), `stop` (forcé ?, après revers ?), `eliminated` (cause),
  `round_end`, `transfer` (bank/give, réanimation ?, ordre d'action,
  annulations), `ready` (ordre), `game_over`.

C'est ce fichier qui alimente le futur profiler OCEAN **et** l'export de fin de
journée pour la calibration (§12). Bouton « ⬇ LOG JSON » sur l'écran de bilan.

## Décisions structurantes (et pourquoi)

1. **Web-app kiosque plutôt qu'app native / moteur de jeu** — itération
   immédiate (Vite HMR), déboguable dans Chrome desktop, multitouch et caméra
   natifs, offline trivial (fichiers statiques). Godot/APK rejeté : cycle
   d'itération trop lent pour le délai.
2. **Moteur pur, temps injecté** — `GameEngine` ne connaît ni le DOM ni
   l'horloge : chaque action/tick reçoit `now` en ms. Le même code tourne en
   temps réel (UI, `performance.now()`) et en temps simulé (harnais, †×1000).
   Corollaire du §12 : « exactement la même logique que le jeu ».
3. **RNG seedable** (mulberry32) — une partie est rejouable à l'identique à
   partir de son seed (débogage, tests, futur replay).
4. **UI vanilla TS, zéro framework dans la boucle chaude** — un tap = un
   handler Pointer Events direct. React est réservé au futur module app web
   (formulaires, listes) s'il s'avère utile.
5. **Scène fixe 1920×1080 mise à l'échelle** (`--stage-scale`) — le layout est
   conçu une seule fois pour la borne ; sur tout autre écran, letterbox. Aucun
   media query à maintenir.
6. **Wording et config extraits du code** — `src/ui/copy.ts` (tous les textes)
   et `src/engine/config.ts` (tous les paramètres §6). On itère sans toucher à
   la logique.
7. **Pas de timeout d'auto-prêt** (§5.5) ; le seul reset automatique prévu est
   l'inactivité de session (`SESSION_IDLE_TIMEOUT_SECONDS`, pas encore câblé).

## Machine à états implémentée

```
LOBBY ──(attract ▸ setup ▸ photos ▸ onboarding ×2, côté UI)──▶ COUNTDOWN(3s) ──▶ ROUND ──▶ ROUND_END ─┐
  ▲                          ▲   (les 2 joueurs finis)          │ (2× Prêt,
  │                          └──────────────────────────────────┘  transferts
  │                                                                commités)
  └── GAME_OVER ◀── (manche 3 finie OU double élimination) ◀── ROUND
       │  [Rejouer ×3 max] → nouveau GameEngine (nouveau seed)
       └─ (à venir : REVEAL → SHARE_AND_CAPTURE → ATTRACT, cf. §7)
```

États par joueur pendant ROUND : `active` (fonte en cours) → `stopped` (fonte
gelée) ou `eliminated` (spectateur, réanimable en fin de manche).

## Flux de rendu (module jeu)

Boucle rAF : `engine.tick(now)` → consommation des **nouveaux événements**
(curseur sur `engine.events` → sons + animations ciblées) → si la **signature**
d'état change (phase, manche, statuts, ready) → reconstruction du DOM de la
phase ; sinon → mise à jour des seuls éléments « live » (`data-live=…` :
trésoreries, scores, jauges, montants en attente).
