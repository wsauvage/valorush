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
| `/etc/nginx/sites-available/valorush.conf` | Vhost (source versionnée : `server/deploy/nginx-valorush.conf`) |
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

Quatre routes, définies dans `server/src/app.ts`.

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

### `GET /api/health` — santé

```bash
curl -s https://valorush.vocaneo.com/api/health
# → {"ok":true}
```

### `GET /api/leaderboard` — classements

`scope=team|individual` (défaut `team`), `event` (défaut l'event key du
serveur), `limit` (défaut 20, max 100).

```bash
curl -s 'https://valorush.vocaneo.com/api/leaderboard?scope=individual' | python3 -m json.tool
```

### `GET /api/games/:token` — page de partie

Publique (pas de clé), consultée via le QR code en fin de partie.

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
