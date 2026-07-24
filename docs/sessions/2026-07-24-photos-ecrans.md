# Session 24/07/2026 (soir) — écrans classements/récap, page publique, E2E local

Branche : `v4`. Mode accéléré (festival J-1) : implémenteurs en parallèle sur
fichiers disjoints, une passe de revue par tâche, E2E local complet par le
contrôleur. 211 tests (139 game + 72 server). Brique 3/3 du chantier
« tunnel de capture d'emails » — plan :
`docs/superpowers/plans/2026-07-24-photos-ecrans.md`.

## Livré

- **Écran classements** (après le reveal, bouton renommé « VOIR LE
  CLASSEMENT ») : podium des startups illustré des photos d'équipe
  (polaroids serveur), top des fondateurs avec avatars, rang réel même hors
  liste (« Vous êtes 2e sur 2 », « Tu es 4e sur 4 »), erreur réseau non
  bloquante (Réessayer + CONTINUER), écran sauté si pas d'API configurée.
- **Écran récap + emails** : photo d'équipe en grand polaroid, mini-cartes
  profil + verdict duo, deux champs aux prénoms, clavier étendu
  (chiffres, `@ . - _`, `.COM`/`.FR`), emails minuscules, phrase RGPD unique,
  TERMINER jamais bloquant, confirmation « Vos photos arrivent ! » seulement
  si ≥ 1 email. `contactQueue` offline-first (localStorage, clone syncQueue,
  404 transitoire).
- **Page publique `/p/:token`** : mobile-first, DA papier « dossier
  fondateur » — polaroid scotché, cartes joueur complètes (profil + tagline
  + desc + nuance), verdict duo (calculé par l'API via le module partagé),
  score + rang. Servie par Fastify en local (`/photos/` et `/p/`) et par
  nginx en prod — local = prod sans nginx.

## Revues — attrapé et corrigé

- **XSS Critical à l'écran classements** : noms d'équipes/joueurs venant du
  serveur interpolés bruts dans innerHTML (clé API extractible de l'APK →
  défiguration possible de toutes les bornes). Échappement systématique.
- Page publique : échappement vérifié ligne à ligne (sain d'origine),
  nuance du profil ajoutée (parité avec le reveal).
- Contact perdu silencieusement si le token de référence manquait (écran
  « merci » mensonger) → repli sur n'importe quel token de la session, et
  jamais de « merci » sans enqueue possible.
- Course `photosExpected` (préchargement IndexedDB) → compteur synchrone
  `photosTaken`.

## E2E local complet (validé sur captures)

Serveur réel local (`tsx server/src/index.ts`, DB/photos temporaires) +
borne dev : photos → partie → reveal → classements illustrés → saisie de
deux emails → contacts `pending` en base (bons emails minuscules,
`photosExpected` 3, bon token) → 3 photos sur disque → page publique mobile
parfaite + état « Partie introuvable ». Constaté en live : la file offline
de la borne a drainé automatiquement d'anciennes parties en attente dès que
le serveur est apparu. Captures `.playwright-mcp/e2e-01..08`.

## Reste pour demain (jour J)

1. **Mise en service VPS avec William** (checklist `docs/serveur.md`) :
   mkdir photos, vhost nginx (+ `/p/` + `/photos/`), `deploy.sh`, clé Brevo
   réelle + `pm2 --update-env`, smoke test, email réellement reçu.
2. **Rebuild APK borne** (`npm run borne`) — le build embarque
   `game/.env` : vérifier `VITE_API_URL=https://valorush.vocaneo.com` +
   la vraie `VITE_API_KEY` avant.
3. Test complet sur la borne réelle (photos vraies caméra → email reçu →
   page publique sur téléphone).
4. Assumés/roadmap : scénario serveur-down rejoué en réel (le code des
   états d'erreur est revu + testé, pas rejoué en live), rétention emails
   `sent`, JSON corrompu `vr:contacts` → file vidée (pattern existant).

## Mise en service prod (25/07, 0h30-1h)

Déroulée avec William via `server/deploy/install-vps.sh` (3 correctifs en
live : détection certificat par handshake SSL, création arborescence avec
droits pixella, vhost certbot préservé). Point notable : **l expéditeur
Brevo doit être validé dans le compte** — `no-reply@vocaneo.com` refusé,
basculé sur `infos@app.vocaneo.fr` (validé) + reset du contact en pending.
Email réellement reçu, chaîne complète validée en prod.
