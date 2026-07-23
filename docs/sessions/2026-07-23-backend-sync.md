# Session 23/07/2026 — backend + synchro (monorepo game/ + server/)

Branche : `v4` (suite de la session sauvetage banque, même journée). Dernière
tranche du chantier backend : API + synchro borne, doc, vérification finale.

## Décisions (cadrage du chantier)

- **Stack serveur : Node/TS + SQLite + pm2, sur le VPS existant** — pas de
  nouvelle infra à monter, on branche sur ce qui héberge déjà les autres
  sites Vocaneo (mêmes outils que `vocapro.vocaneo.com`). Fastify (léger,
  rapide à tester) + `better-sqlite3` (synchrone, un seul fichier, pas de
  serveur de base à gérer) + zod (validation des payloads d'ingestion) +
  esbuild (bundle unique déployé) + pm2 (process manager déjà en place).
- **Offline-first léger maintenu (§13 du cahier des charges)** : la borne ne
  dépend jamais du réseau pour jouer. La synchro est un ajout par-dessus,
  jamais un prérequis — `VITE_API_URL` absent = no-op complet, la partie se
  joue et se stocke en local exactement comme avant le chantier.
- **Renommage `game/`** : le dossier applicatif (ex-racine du repo côté jeu)
  devient un workspace parmi d'autres, à côté de `server/`. Le moteur reste
  la seule brique partagée, importée telle quelle par le serveur pour
  recalculer les profils à l'ingestion (jamais deux implémentations qui
  pourraient diverger).
- **Découpage en 3 specs restantes**, sciemment mises de côté pour ne pas
  faire déborder ce chantier : l'algo de profil complet (OCEAN, §9/§10 — la
  version courante est un stub `avgOpens`/`bankRatio` → `styleKey`), la
  vitrine (page publique nginx, actuellement un placeholder), la capture
  email (opt-in + RGPD, §14). Chacune mérite son propre cadrage plutôt que
  d'être improvisée en fin de chantier backend.

## Livré

- **Monorepo npm workspaces** : racine `package.json` (`workspaces: ["game",
  "server"]`), scripts `dev`/`build`/`test`/`sim` délégués aux workspaces.
- **API** (`server/`, Fastify + better-sqlite3 + zod, port 8090 en local,
  nginx en front) : `POST /api/games` (clé `x-api-key`, idempotent sur `id`,
  token préservé au rejeu, 409 sur collision d'id, profils calculés à
  l'ingestion, payload invalide → 400 journalisé), `GET /api/leaderboard`
  (scope équipe/individuel, event, limit), `GET /api/games/:token` (page de
  partie publique, jamais le log brut), `GET /api/health`. CORS activé pour
  la WebView Capacitor.
- **Synchro borne** (`game/src/sync/`) : `localGames` (file locale
  localStorage, écriture index-d'abord, purge au-delà de `MAX_SETTLED=200`,
  sauvetage propre en cas de quota dépassé) + `syncQueue` (backoff 30 s →
  5 min, `400` → rejeté définitivement, `401`/5xx/erreur réseau → en attente
  et retenté). Branchée dans `main.ts` au `game_over`.
- **Profil stub** (`game/src/profile/`) : `avgOpens` + `bankRatio` →
  `styleKey` (fonceur / bâtisseur-prudent / stratège), `algoVersion` stocké
  pour pouvoir recalculer proprement quand l'algo OCEAN complet arrivera.
- **Parties bot déterministes** (`game/scripts/botGame.ts`) : utilisées à la
  fois pour fabriquer les fixtures de test serveur et pour le harnais de
  simulation — une seule source de vérité pour « à quoi ressemble une vraie
  partie ».
- **Déploiement** (`server/deploy/`) : `deploy.sh` (rsync + build + pm2
  reload), `ecosystem.config.cjs`, `package.prod.json`, vhost nginx,
  placeholder de vitrine.
- **Tests** : 63 tests game + 24 tests server, tout vert (`npm test` à la
  racine).
- **Doc** : `docs/serveur.md` (contrat API, déploiement, secrets, checklist
  de mise en service — créé la session précédente), mise à jour de
  `technique.md`/`architecture.md`/`README.md`/`roadmap.md` cette session.

## La clé d'API — où elle vit

Jamais dans git. Deux emplacements :

- Serveur : `API_KEY` dans `/var/www/valorush/server/ecosystem.config.cjs`
  (le fichier versionné ne contient qu'un placeholder
  `CHANGE_ME_SUR_LE_SERVEUR` ; la vraie valeur est générée une fois sur le
  VPS et n'est jamais rapatriée dans le repo — `deploy.sh` utilise
  `--ignore-existing` pour ne jamais l'écraser au redéploiement).
- Borne : `game/.env` (`VITE_API_KEY=...`), consommé au build du jeu, jamais
  commité (`game/.env.example` documente les variables attendues).

## Découvertes notables

- **CORS pour la WebView** : la borne charge le jeu dans une WebView
  Capacitor, pas un navigateur nginx classique — sans `@fastify/cors`
  explicite, les requêtes de synchro échouaient silencieusement en
  préflight.
- **Quota localStorage borné** : sans purge, la file locale des parties
  grossit indéfiniment sur une journée de festival. `MAX_SETTLED=200` +
  écriture index-d'abord évite qu'un quota dépassé en cours de journée ne
  fasse perdre la partie en train de se jouer.
- **Idempotence par `id`** : la borne peut retenter un envoi déjà accepté
  (coupure réseau juste après un 201, par exemple) sans jamais dupliquer la
  partie côté serveur ni changer son `token` public.
- **Node local** : les commandes npm du workspace `server` exigent Node 22
  (`better-sqlite3` n'a pas de binaire prébuilt pour le Node 23 du poste) —
  documenté dans `technique.md`.

## Reste à faire

- **Checklist « Première mise en service »** dans `docs/serveur.md` : DNS,
  vhost + certbot, premier `deploy.sh` + génération de la clé d'API, pm2 au
  démarrage, cron de sauvegarde, smoke test de bout en bout — à dérouler par
  William (accès DNS registrar + SSH requis, non disponibles dans cette
  session).
- **Algo de profil complet (OCEAN, §9/§10)** : remplace le stub
  `avgOpens`/`bankRatio` par le vrai calcul de traits, nécessite son propre
  cadrage (métriques, priors, mapping vers les 20 archétypes Vocaneo).
- **Vitrine** : la page publique nginx est aujourd'hui un placeholder —
  contenu et design restent à définir.
- **Capture email** : opt-in non bloquant + écran de consentement RGPD
  (§14), pseudonymisation des logs tant que pas de consentement.
