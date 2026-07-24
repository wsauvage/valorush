# Serveur — API VALORUSH

## Rôle et URL

L'API collecte les parties jouées sur la borne (ingestion `GameLog`),
sert les classements (équipe/individuel) et les pages de partie
consultées via le QR code en fin de partie. Aucune logique de jeu côté
serveur : c'est un pur dépôt + lecture de ce que le moteur (`game/src/engine`)
a déjà calculé et loggé.

**URL publique : `https://valorush.vocaneo.com`** (API sous `/api/`, le
reste servi par la vitrine statique).

## Qui vit où sur le VPS

Hôte `pixella@46.105.222.83`.

| Chemin | Contenu |
|---|---|
| `/var/www/valorush/server/` | API buildée (`server.js` esbuild, `ecosystem.config.cjs`, `node_modules` natifs) |
| `/var/www/valorush/public/` | Vitrine statique servie par nginx (`index.html` placeholder, remplacé plus tard) |
| `/var/www/valorush/data/` | `valorush.sqlite` + sauvegardes glissantes |
| `/var/www/valorush/data/photos/` | Photos de session (`<sessionId>/p0.jpg`, `p1.jpg`, `team.jpg`), servies en direct par nginx sous `/photos/` (spec photos-emails §3) |
| `/etc/nginx/sites-available/valorush.conf` | Vhost (source versionnée : `server/deploy/nginx-valorush.conf`), inclut la `location /photos/` (alias vers le dossier ci-dessus) |
| pm2 process `valorush-api` | L'API Fastify, port 8090 en local (proxifié par nginx sur `/api/`) |

## Déployer

Depuis le Mac, à la racine du repo :

```bash
bash server/deploy/deploy.sh
```

Ce script (`server/deploy/deploy.sh`) build l'API en local (`npm run build -w server`,
esbuild → `server/dist/server.js`), envoie `server.js`, `package.prod.json`
(→ `package.json`) et `ecosystem.config.cjs` (sans écraser celui déjà en
place sur le serveur — `--ignore-existing`), réinstalle les dépendances
natives (`better-sqlite3`) sur le VPS, puis fait `pm2 startOrReload --update-env`
et vérifie `/api/health` en local sur le serveur.

## Secrets — la clé d'API

La clé (`x-api-key` exigée par `POST /api/games`) vit à deux endroits,
**jamais dans git** :

- Sur le serveur : `API_KEY` dans `/var/www/valorush/server/ecosystem.config.cjs`
  (le fichier versionné dans `server/deploy/ecosystem.config.cjs` ne contient
  qu'un placeholder `CHANGE_ME_SUR_LE_SERVEUR` — la vraie valeur est générée
  une fois sur le serveur et n'est jamais rapatriée dans le repo, `--ignore-existing`
  au déploiement garantit qu'un redéploiement ne l'écrase pas).
- Côté borne : `game/.env` (`VITE_API_KEY=...`), consommé au build du jeu,
  jamais commité.

### Secrets — Brevo (envoi des emails récap)

`BREVO_API_KEY` suit la même règle que `API_KEY` : **jamais dans git**, vraie
valeur sur le VPS uniquement, dans `/var/www/valorush/server/ecosystem.config.cjs`.
Le fichier versionné (`server/deploy/ecosystem.config.cjs`) ne contient qu'un
placeholder `CHANGE_ME_SUR_LE_SERVEUR` — `--ignore-existing` au déploiement
protège la valeur une fois posée sur le serveur (comme pour `API_KEY`).

Particularité par rapport à `API_KEY` : un placeholder oublié n'est **pas**
inoffensif par défaut — `BREVO_API_KEY` pointe vers un vrai service externe. Le
serveur (`server/src/index.ts`) traite explicitement la valeur littérale
`CHANGE_ME_SUR_LE_SERVEUR` comme absente (`brevoKey = null`), donc tant que la
vraie clé n'est pas posée, le job d'envoi (`jobs.ts`) reste un no-op loggé
(« BREVO_API_KEY absent : contacts en attente, aucun envoi ») plutôt que de
tenter des appels voués à l'échec.

À poser sur le VPS avant mise en service :

- `BREVO_API_KEY` : clé API Brevo (compte Vocaneo existant), transactionnelle.
- `BREVO_SENDER_EMAIL` (`no-reply@vocaneo.com`) et `BREVO_SENDER_NAME`
  (`VALORUSH`) : l'expéditeur doit être **validé dans le compte Brevo**
  (domaine ou adresse authentifiée) avant le premier envoi, sinon Brevo rejette
  l'appel (erreur marquée en base via `markContactError`, retentée au tick
  suivant).

Test après mise en service : `ssh pixella@46.105.222.83 "pm2 logs valorush-api"`
doit montrer un tick de `runJobsTick` (tous les 5 min, cf. `TICK_MS` dans
`jobs.ts`) sans erreur Brevo une fois un contact en attente ; en cas d'échec
HTTP, le message loggé porte le statut Brevo (`markContactError`).

## Sauvegardes

Cron sur le VPS, tous les jours à 04:17 :

```
17 4 * * * sqlite3 /var/www/valorush/data/valorush.sqlite ".backup '/var/www/valorush/data/backup-$(date +\%u).sqlite'"
```

`%u` = jour de la semaine (1-7) → **7 sauvegardes glissantes**, une par jour,
écrasée la semaine suivante (pas d'accumulation illimitée).

**Pourquoi `sqlite3 .backup` et pas `cp`** : `server/src/db.ts` active
`journal_mode = WAL` — les écritures récentes peuvent rester dans le fichier
`-wal` sans avoir été checkpointées dans le `.sqlite` principal. Un simple
`cp` du fichier `.sqlite` peut donc rater tout ce contenu et produire une
sauvegarde incomplète ; `sqlite3 .backup` fait un instantané cohérent
(WAL inclus) via l'API de sauvegarde native de SQLite.

## Consulter les logs

```bash
ssh pixella@46.105.222.83 "pm2 logs valorush-api"
```

## Contrat API

Six routes, définies dans `server/src/app.ts`.

### `POST /api/games` — ingestion d'une partie

Protégée par `x-api-key`. Reçoit `{id, token, borneId, eventKey, log}`
(`eventKey` optionnel, envoyé par la borne) où `log` est le `GameLog` produit
par `engine.toLog()`, `version` 1). Réponse `201` (ou `200` si la partie
existait déjà, idempotence sur `id`) avec `{token, url}`.

```bash
curl -s -X POST https://valorush.vocaneo.com/api/games \
  -H 'content-type: application/json' -H "x-api-key: <LA_CLE>" \
  --data @/tmp/fixture.json | python3 -m json.tool
```

### `POST /api/sessions/:id/photos?kind=p0|p1|team` — upload d'une photo

Protégée par `x-api-key`. `:id` est le `sessionId` (UUID généré par la borne
au setup, embarqué dans `POST /api/games`) — rejeté en `400 invalid_session_id`
si ce n'est pas un UUID strict (jamais de chemin client brut comme nom de
dossier). `kind` (query, obligatoire) : `p0`, `p1` ou `team` — sinon
`400 invalid_kind`.

Le **body est le JPEG brut** (pas de multipart, pas de base64) — content-type
`image/jpeg` obligatoire, magic bytes JPEG vérifiés (`FF D8 FF`), sinon
`400 invalid_jpeg` (la clé API, embarquée dans l'APK et donc extractible, ne
doit pas permettre d'héberger n'importe quel contenu sous `/photos/`). Limite
1 Mo (au-delà de la limite globale du body Fastify, 2 Mo). Idempotent : un
nouvel envoi pour le même `(sessionId, kind)` **écrase** le fichier existant
(retry borne sans conséquence). Réponse `201 {url}` avec l'URL publique
(`{PUBLIC_BASE_URL}/photos/<sessionId>/<kind>.jpg`).

```bash
curl -s -X POST 'https://valorush.vocaneo.com/api/sessions/<UUID>/photos?kind=p0' \
  -H "x-api-key: <LA_CLE>" -H 'content-type: image/jpeg' \
  --data-binary @photo.jpg | python3 -m json.tool
```

### `POST /api/sessions/:id/contact` — capture des emails

Protégée par `x-api-key`. `:id` est le même `sessionId` que ci-dessus (rejeté
en `400 invalid_session_id` si pas un UUID strict). Corps JSON :

```json
{
  "referenceToken": "abc12345",
  "photosExpected": 2,
  "emails": [
    { "playerIndex": 0, "email": "alice@example.com" },
    { "playerIndex": 1, "email": "bob@example.com" }
  ]
}
```

- `referenceToken` : le `token` de la partie de référence (celle dont le lien
  sera envoyé par email).
- `photosExpected` : entier 0-3 — nombre de photos que la borne a réellement
  prises pour cette session (skippables) ; sert au job Brevo à savoir si les
  photos sont synchronisées avant d'envoyer (voir § Brevo ci-dessous).
- `emails` : 1 ou 2 entrées, `playerIndex` 0 ou 1 (sans doublon), email valide
  (max 254 car.).

Un envoi déjà **parti** (`status = 'sent'`) n'est jamais réécrit par un nouvel
appel. Réponse `201` (création) ou `200` (déjà enregistré, pas encore envoyé —
mise à jour acceptée) avec `{ok: true}`.

```bash
curl -s -X POST https://valorush.vocaneo.com/api/sessions/<UUID>/contact \
  -H 'content-type: application/json' -H "x-api-key: <LA_CLE>" \
  --data '{"referenceToken":"abc12345","photosExpected":0,"emails":[{"playerIndex":0,"email":"test@example.com"}]}' \
  | python3 -m json.tool
```

### `GET /api/health` — santé

```bash
curl -s https://valorush.vocaneo.com/api/health
# → {"ok":true}
```

### `GET /api/leaderboard` — classements

`scope=team|individual` (défaut `team`), `event` (défaut l'event key du
serveur), `limit` (défaut 20, max 100), `token` (optionnel — le `token` d'une
partie, pour se resituer dans le classement).

Chaque entrée porte désormais `photoUrl` (`null` si aucune photo synchronisée
pour cette partie — URL absolue sinon, ex. `.../photos/<sessionId>/team.jpg`
en `scope=team`, `p0`/`p1` en `scope=individual`). Si `token` est fourni et
correspond à une partie connue, la réponse porte en plus `you` :
`{teamRank, teamCount, individual: [{playerIndex, rank}, ...]}` — les rangs de
cette partie dans **son propre** `eventKey` (indépendant du `event` de la
requête), calculés même si la partie n'apparaît pas dans les `limit` premières
`entries`.

```bash
curl -s 'https://valorush.vocaneo.com/api/leaderboard?scope=individual' | python3 -m json.tool
curl -s 'https://valorush.vocaneo.com/api/leaderboard?scope=team&token=abc12345' | python3 -m json.tool
```

### `GET /api/games/:token` — page de partie

Publique (pas de clé, jamais les emails), consultée via le QR code en fin de
partie. Porte désormais `photos: {p0, p1, team}` — URL absolue ou `null` par
emplacement, résolue depuis le chemin réellement stocké en base (pas
reconstruit par convention).

```bash
curl -s "https://valorush.vocaneo.com/api/games/$(python3 -c "import json;print(json.load(open('/tmp/fixture.json'))['token'])")" | python3 -m json.tool
```

Pour fabriquer un fixture de test (une vraie partie bot, jamais un log
bricolé à la main) :

```bash
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
npx tsx server/scripts/make-fixture.ts > /tmp/fixture.json
```

## Première mise en service

Checklist à dérouler dans l'ordre, en présence de William si un mot de passe
sudo est requis. Tant que cette première mise en service n'a pas été
déroulée intégralement, l'API n'est pas joignable (pas de DNS, pas de
process pm2 démarré côté VPS).

1. **DNS** — chez le registrar de `vocaneo.com` : `A valorush → 46.105.222.83`
   (TTL 300 s). Vérifier :
   ```bash
   dig +short valorush.vocaneo.com
   # → 46.105.222.83
   ```

2. **Upload du vhost et du placeholder** :
   ```bash
   rsync -avz server/deploy/public/index.html pixella@46.105.222.83:/var/www/valorush/public/index.html
   rsync -avz server/deploy/nginx-valorush.conf pixella@46.105.222.83:/tmp/valorush.conf
   ssh -t pixella@46.105.222.83 "sudo mv /tmp/valorush.conf /etc/nginx/sites-available/valorush.conf \
     && sudo ln -sf /etc/nginx/sites-available/valorush.conf /etc/nginx/sites-enabled/valorush.conf \
     && sudo nginx -t && sudo systemctl reload nginx"
   ```

3. **Certificat SSL** — retrouver le certbot des autres vhosts d'abord :
   ```bash
   ssh -t pixella@46.105.222.83 "snap list 2>/dev/null | grep -i certbot; ls -la /snap/bin/certbot /usr/local/bin/certbot 2>/dev/null; sudo which certbot"
   ```
   Puis (chemin adapté) : `sudo certbot --nginx -d valorush.vocaneo.com`.
   Si certbot est absent, regarder `systemctl list-timers | grep -i cert` et
   réutiliser la méthode de `vocapro.vocaneo.com`, ne pas en introduire une
   nouvelle. Vérifier :
   ```bash
   curl -sI https://valorush.vocaneo.com | head -1
   # → HTTP/1.1 200 (ou HTTP/2)
   ```

4. **Premier déploiement + clé d'API** :
   ```bash
   bash server/deploy/deploy.sh
   ssh pixella@46.105.222.83 "cd /var/www/valorush/server \
     && sed -i \"s/CHANGE_ME_SUR_LE_SERVEUR/\$(openssl rand -hex 24)/\" ecosystem.config.cjs \
     && pm2 startOrReload ecosystem.config.cjs --update-env && pm2 save && grep API_KEY ecosystem.config.cjs"
   ```
   Le `--update-env` est indispensable : sans lui, pm2 recharge le process
   avec l'environnement qu'il avait déjà en mémoire (donc `CHANGE_ME_SUR_LE_SERVEUR`)
   et toute la synchro borne → API échoue en 401 silencieux malgré la clé
   corrigée dans le fichier.
   Noter la clé affichée → `game/.env` (`VITE_API_KEY=...`) pour le prochain
   build borne.

5. **pm2 au démarrage** (si pas déjà fait) :
   ```bash
   ssh -t pixella@46.105.222.83 "pm2 startup systemd -u pixella --hp /home/pixella"
   ```
   Exécuter la commande sudo qu'il imprime, puis `pm2 save`.

6. **Cron de sauvegarde** — vérifier d'abord que `sqlite3` est installé sur
   le VPS (nécessaire pour une sauvegarde cohérente d'une base en WAL) :
   ```bash
   ssh pixella@46.105.222.83 "command -v sqlite3 || sudo apt install -y sqlite3"
   ssh pixella@46.105.222.83 "crontab -l 2>/dev/null | { cat; echo '17 4 * * * sqlite3 /var/www/valorush/data/valorush.sqlite \".backup '\\''/var/www/valorush/data/backup-\$(date +\%u).sqlite'\\''\"'; } | crontab -"
   ```

7. **Smoke test de bout en bout depuis le Mac** :
   ```bash
   export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
   npx tsx server/scripts/make-fixture.ts > /tmp/fixture.json
   curl -s -X POST https://valorush.vocaneo.com/api/games \
     -H 'content-type: application/json' -H "x-api-key: <LA_CLE>" \
     --data @/tmp/fixture.json | python3 -m json.tool
   curl -s 'https://valorush.vocaneo.com/api/leaderboard?scope=individual' | python3 -m json.tool
   curl -s "https://valorush.vocaneo.com/api/games/$(python3 -c "import json;print(json.load(open('/tmp/fixture.json'))['token'])")" | python3 -m json.tool
   ```
   Attendu : `{token, url}` en 201, la partie dans les deux classements, la
   page partie complète avec profils `ocean-1` (`profileKey` = un des 10
   pôles OCEAN, `ocean` = 5 scores 0-1, `metrics` normalisées — calculés à
   l'ingestion par le module partagé `game/src/profile`).

8. **Photos + Brevo** (chantier photos-emails, §3/§4 de la spec) — à dérouler
   après le premier déploiement (étapes 1-7 ci-dessus déjà faites) :
   ```bash
   # a. Dossier photos (droits de l'utilisateur pixella, même process que l'API)
   ssh pixella@46.105.222.83 "mkdir -p /var/www/valorush/data/photos"

   # b. Vhost nginx mis à jour (ajoute la location /photos/)
   rsync -avz server/deploy/nginx-valorush.conf pixella@46.105.222.83:/tmp/valorush.conf
   ssh -t pixella@46.105.222.83 "sudo mv /tmp/valorush.conf /etc/nginx/sites-available/valorush.conf \
     && sudo nginx -t && sudo systemctl reload nginx"

   # c. Déploiement API (embarque jobs.ts, le placeholder BREVO_API_KEY protégé par --ignore-existing)
   bash server/deploy/deploy.sh

   # d. Clé Brevo (William colle la vraie clé), puis reload avec l'environnement à jour
   ssh pixella@46.105.222.83   # éditer /var/www/valorush/server/ecosystem.config.cjs : BREVO_API_KEY
   ssh pixella@46.105.222.83 "pm2 startOrReload /var/www/valorush/server/ecosystem.config.cjs --update-env && pm2 save"

   # e. Smoke test photo — upload direct, puis vérifier photoUrl au leaderboard
   curl -s -X POST 'https://valorush.vocaneo.com/api/sessions/<UUID>/photos?kind=team' \
     -H "x-api-key: <LA_CLE>" -H 'content-type: image/jpeg' --data-binary @photo.jpg
   curl -s 'https://valorush.vocaneo.com/api/leaderboard?scope=team' | python3 -m json.tool   # photoUrl présent

   # f. Vérifier l'email réellement reçu (adresse de William) après le tick suivant (≤ 5 min)
   ```
   Comme pour `API_KEY`, `--update-env` est indispensable, sinon pm2 recharge
   avec `CHANGE_ME_SUR_LE_SERVEUR` en mémoire malgré la clé corrigée dans le
   fichier. Tant que cette étape n'est pas déroulée, la borne reçoit des `404`
   sur les photos — **transitoires** (le contrat borne les traite comme
   `pending`, jamais comme un rejet définitif) : rien n'est perdu, tout part
   au premier tick après la mise en service.
