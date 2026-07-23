# Backend VALORUSH + synchro borne — design

**Date :** 2026-07-23 · **Statut :** validé en brainstorm, en attente de relecture
**Périmètre :** backend API sur `valorush.vocaneo.com`, persistance des parties,
classements, synchro offline-first depuis la borne, restructuration monorepo.
**Hors périmètre (specs séparées) :** l'algo de profil complet OCEAN (§9/§10 du
cahier des charges), la vitrine web (pages, marketing, partage), la capture
d'email.

## Contexte et décisions de cadrage

- La borne (KTC MegaPad, Android, app Capacitor) produit déjà un `GameLog`
  JSON complet par partie — seule sortie du module jeu.
- Le cahier des charges **§13 impose l'offline-first** (« wifi de festival non
  fiable → le jeu fonctionne 100 % hors-ligne ; synchro/export différés »).
  Décision : **offline-first léger** — la borne écrit tout en local et une
  file de synchro envoie au serveur avec retry. Le jeu ne dépend jamais du
  réseau.
- La vitrine (`valorush.vocaneo.com`) est une **plateforme pérenne** : elle
  vivra après le Delta Festival (autres salons, éventuelle version en ligne
  du jeu). Le modèle de données prévoit donc un scope par événement.
- **Stack retenue : Node 22 / TypeScript / Fastify + SQLite, lancé par pm2,
  derrière le nginx du VPS.** Justification : le moteur et le `GameLog` sont
  en TS ; un backend Node partage tel quel les types et le futur module de
  profil (zéro double implémentation de la règle métier centrale). Le VPS
  (audit du 23/07) a déjà Node 22 et pm2 6 installés (pm2 vide), nginx en
  front de ~15 vhosts, aucune base hôte. SQLite suffit largement (quelques
  milliers de parties par festival) et se sauvegarde par copie de fichier.
  Alternatives écartées : stack Docker+Postgres (pattern vocapro/geoditor —
  plus de pièces mobiles sans besoin), PHP/Symfony (algo de profil à
  réimplémenter en double, risque de divergence).

## 1. Vue d'ensemble

```
BORNE (jeu TS, offline-first)                 VPS (valorush.vocaneo.com)
┌─────────────────────────────┐               ┌──────────────────────────────┐
│ moteur → GameLog (existant) │               │ nginx                        │
│ + stockage local des logs   │   POST /api/  │   /api/* → 127.0.0.1:8090    │
│ + file de synchro (retry)   │──────────────▶│   /      → vitrine statique  │
│ + classement du jour local  │               │ API Fastify TS (pm2)         │
│ + profil calculé sur place  │               │   → SQLite (fichier)         │
└─────────────────────────────┘               └──────────────────────────────┘
         └──── module partagé : types GameLog + algo profil (un seul code TS) ────┘
```

### Monorepo (npm workspaces)

- Le répertoire **`fondateurs/` est renommé `game/`** (le nom de travail
  FONDATEURS n'a plus cours depuis le passage à VALORUSH). Toutes les
  références sont mises à jour : docs, scripts npm, config Capacitor,
  pipeline assets, harnais de simulation.
- Nouveau workspace **`server/`** (l'API). Il importe directement
  `game/src/engine/types.ts` et le module profil — un seul code TS partagé,
  jamais deux implémentations.
- L'**algo de profil** est ici une **interface + stub v0** dans
  `game/src/profile/` : type d'entrepreneur simple dérivé de 2-3 métriques
  déjà loggées (ex. `risk_push`, `bank_ratio`). L'algo complet OCEAN fera
  l'objet de la spec suivante. Chaque profil stocké porte un `algoVersion`
  pour permettre le recalcul de toute la base quand l'algo évoluera.

## 2. Modèle de données (SQLite)

Principes : le **GameLog JSON complet est la source de vérité** (stocké tel
quel — tout est recalculable plus tard) ; des **colonnes dérivées** servent
les requêtes de classement ; un **`event_key`** (ex. `delta-2026`) scope
chaque partie par salon.

**`games`**

| Colonne | Rôle |
|---|---|
| `id` (UUID) | Généré **par la borne** — clé d'idempotence des retries |
| `token` (court) | Identifiant public pour l'URL `/p/<token>` — généré **par la borne** en même temps que l'UUID (sinon le QR ne serait pas affichable avant synchro) |
| `event_key` | Salon/événement (défaut `delta-2026`, en config) |
| `startup_name`, `team_score`, `reason`, `started_at` | Colonnes dérivées du log |
| `borne_id` | Quelle borne a envoyé la partie |
| `synced_at` | Réception serveur |
| `log` (JSON) | Le GameLog complet, intact |

**`game_players`** : `game_id`, `player_index` (0/1), `pseudo`,
`individual_score`, `survived`, `profile` (JSON), `algo_version`.

Classements = requêtes SQL indexées (équipe par `team_score`, individuel par
`individual_score`), filtrées par `event_key`. Sauvegarde = copie du fichier
`.sqlite` par cron quotidien.

## 3. API (Fastify, port 8090)

| Route | Rôle |
|---|---|
| `POST /api/games` | Ingestion d'un GameLog. Validation du schéma, **upsert idempotent** sur l'UUID (les retries ne dupliquent jamais). Calcule et stocke les profils via le module partagé. Répond `{token, url}`. Protégée par une clé d'API en header (secret partagé avec la borne). |
| `GET /api/leaderboard?event=&scope=team\|individual&limit=` | Classements pour la vitrine (et la borne pour un futur « toutes bornes »). Public. |
| `GET /api/games/:token` | Consultation publique d'une partie : pseudos, startup, scores, profils. **Pas** le log brut ni de données perso. Future page « retrouve ton profil ». |
| `GET /api/health` | Supervision. |

## 4. Synchro côté borne (offline-first léger)

- À `game_over`, le jeu écrit le GameLog en **localStorage** avec un UUID
  généré sur place, statut `pending`.
- Une boucle de fond tente le `POST` (backoff exponentiel, reprise au
  redémarrage de l'app) → statut `synced`. Le jeu ne dépend **jamais** de la
  réponse réseau pour continuer.
- Le **classement affiché sur la borne** = les parties locales du jour
  (localStorage). Le serveur sert la vitrine. Pas de fusion multi-bornes en
  v1 (une seule borne au Delta).
- L'UUID **et le token** étant générés côté borne, le **QR « retrouve ta partie »**
  (`valorush.vocaneo.com/p/<token>`) est affichable immédiatement, même
  avant synchro — la page affichera « en cours de synchronisation » si le
  POST n'est pas encore passé.

## 5. Déploiement (VPS Ubuntu 24.04 existant)

- DNS : enregistrement A `valorush.vocaneo.com → 46.105.222.83` ; certificat
  via la méthode certbot habituelle du serveur (vérifier l'installation snap
  — `command -v certbot` ne le trouve pas alors que les vhosts sont
  « managed by Certbot »).
- nginx : nouveau vhost sur le modèle de `vocapro.conf` — `/api` proxifié
  vers `127.0.0.1:8090`, `/` servant une page statique placeholder (la vraie
  vitrine viendra avec sa spec). Le port 8090 est libre (audit : 8080/8082/
  8084, 5432-5434, 6333, 6379-6381 pris).
- Process : pm2 (déjà installé, vide) + `pm2 save` / `pm2 startup` pour
  survivre aux reboots. Base SQLite dans `/var/www/valorush/data/`.
- Livraison : script `deploy.sh` (build local → rsync) — pas de clone du
  repo sur le serveur.

## 6. Tests & gestion d'erreurs

- Tests vitest côté serveur : ingestion (fixtures = GameLogs produits par le
  harnais de simulation existant, donc de **vrais logs**), idempotence des
  retries, requêtes de classement, rejet des payloads malformés.
- Tests de la file de synchro (fetch mocké : panne réseau, réponse lente,
  double envoi).
- Un GameLog invalide est rejeté en 400 mais **journalisé côté serveur**
  pour diagnostic — on ne perd jamais silencieusement une partie.
