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
- **Tests** : 64 tests game + 24 tests server, tout vert (`npm test` à la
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

## Revue finale de branche et corrections

Chaque tâche a eu sa revue (implémenteur + relecteur, boucle de fix), puis
une revue finale sur l'ensemble du chantier a relevé trois problèmes
importants, corrigés dans `7c183cd` :

- **Sauvegarde SQLite compatible WAL** : la base est en `journal_mode = WAL`,
  un simple `cp` du `.sqlite` pouvait rater toute la journée encore dans le
  `-wal`. Le cron du runbook utilise maintenant `sqlite3 ".backup ..."`.
- **`pm2 --update-env`** : sans ce flag, l'édition de la clé d'API sur le
  serveur n'était pas prise en compte au reload — toute la synchro aurait
  répondu 401 en silence le jour J. Corrigé dans `deploy.sh` et le runbook.
- **File de synchro et 4xx** : seul un 400 marquait une partie rejetée ; tout
  autre 4xx (413, 409...) la faisait retenter pour toujours en bloquant la
  file. Désormais tout 4xx → rejeté (la partie reste en localStorage), sauf
  401/408/429 qui restent en attente. Et `client_max_body_size 2m` ajouté au
  vhost (le défaut nginx d'1 Mo aurait produit exactement ce 413).

Plus une série de petits durcissements : `game/package-lock.json` vestigial
supprimé (le lock racine gouverne les workspaces), `game/src/env.d.ts` (typage
des `VITE_*`), doc du POST complétée (`eventKey`), env obligatoires de
`npm run dev -w server` documentées.

## Validation de bout en bout

- **E2E automatisé (navigateur piloté)** : partie jouée → stockée en local
  `pending` → synchronisée `synced` (log purgé, résumé conservé) → visible
  dans les classements et sur la page par token. **Scénario panne** : API
  coupée → la partie reste `pending` sans aucune erreur visible côté joueur →
  API relancée → resynchronisation automatique au tick suivant. C'est le
  scénario wifi de festival, il est couvert.
- **Test manuel (William, 23/07)** : vraie partie jouée au clavier/souris sur
  le build dev, API locale sur port 8090 — partie arrivée en base avec
  classement équipe/individuel corrects et profils stub calculés
  (`stratege`, métriques `avgOpens`/`bankRatio` cohérentes). Concluant.
- Attention : `game/.env` contient actuellement la config de test locale
  (`http://localhost:8090` / `devkey`) — à remplacer par l'URL et la clé de
  production avant tout build d'APK pour la borne.

## Décision de branche

`v4` est **prête à merger** (revue finale confirmée) mais reste ouverte pour
l'instant, le temps de dérouler la mise en service VPS et un playtest borne.
Elle contient aussi les deux chantiers précédents validés (identité VALORUSH
+ parcours, sauvetage banque).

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
