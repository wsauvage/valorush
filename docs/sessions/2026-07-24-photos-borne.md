# Session 24/07/2026 — photos borne : photomaton, avatars, sessionId

Branche : `v4` (pas de merge). 12 commits, 130 tests game + 24 server,
validation visuelle Playwright avec caméra factice (captures relues),
E2E complet photos → partie → reveal → attract.

Brique 1/3 du chantier « tunnel de capture d'emails » — spec complète :
`docs/superpowers/specs/2026-07-24-photos-emails-design.md`, plan exécuté :
`docs/superpowers/plans/2026-07-24-photos-borne.md` (subagent-driven,
implémenteur + revue par task, revue finale de branche).

## Décisions de cadrage (toutes de William)

- **Objectif final** : capturer les emails contre une incentive — les photos
  + le récap de partie. Envoi **différé** via Brevo (compte Vocaneo existant),
  jamais dépendant du Wi-Fi du stand.
- **RGPD minimal assumé** : une seule phrase claire sur l'écran email, pas de
  case à cocher ; purge serveur à 7 jours des sessions sans contact (plan 2).
- **Classements : source serveur** avec erreur non bloquante + Réessayer.
- **Email léger** : bouton vers la page publique `/p/:token` (à construire,
  plan 3) — pas de pièces jointes.
- **Avatars partout dès la V1** — c'est l'attachement émotionnel qui porte
  l'incentive.
- **Architecture session (approche A)** : un `sessionId` UUID relie photos,
  parties et emails ; les photos partent vers le serveur **dès la prise**
  (pendant l'onboarding/partie), pas au moment de l'email.

## Livré (borne uniquement — jouable sans serveur)

- **`game/src/photo/`** : `photoStore.ts` (IndexedDB, pending/synced/rejected,
  purge + garde-fou 20 sessions), `photoQueue.ts` (clone du pattern syncQueue —
  tick 30 s, backoff, 4xx définitifs SAUF 401/**404**/408/429 ; le 404 est
  transitoire tant que `POST /api/sessions/:id/photos` n'est pas déployé),
  `capture.ts` (recadrage à la prise : 512×512 individuel, 1280 px équipe,
  JPEG 0.8 ; aperçu miroir, photo dans le vrai sens).
- **Écran photomaton** (setup → photos → onboarding) : concept « photomaton du
  dossier fondateur » — hublot kraft rond (cercle-guide pointillé) / cadre
  large équipe, compte à rebours 3-2-1 géant (halo + liseré pour le contraste),
  aperçu **polaroid** (bordure blanche, rotation, flash-développement),
  Reprendre/C'est bon/Passer, sprite `camera-cartoon.png` généré via fal.ai.
  Caméra refusée → skip silencieux, fallback initiales partout.
- **Avatars** : HUD en jeu (photo ronde bordure couleur joueur, ou initiale)
  et cartes du reveal (photo d'identité agrafée à l'onglet prénom).
- **`sessionId`** : généré au setup, rattache les photos, embarqué dans
  l'enveloppe de `POST /api/games` (champ optionnel — le serveur actuel
  l'ignore, le plan 2 l'exploitera).

## Revues — points notables

- 4 vrais problèmes attrapés par les revues : garde-fou purge non tenu quand
  la session active est la plus ancienne (Critical, fixé + test) ; `takePhoto`
  sur flux 0×0 → NaN (garde explicite) ; **timer du compte à rebours qui
  fuyait à travers « Passer »** (capture surprise à l'étape suivante — fixé
  par `cancelPhotoCountdown()`) ; **404 = rejet définitif** qui perdait les
  photos si l'APK est déployé avant le serveur du plan 2 (fixé, transitoire).
- Leçon E2E : le watcher Vite d'une instance dev restée ouverte pendant les
  commits des subagents s'était gelé → fausse alerte « sessionId absent ».
  Toujours redémarrer le serveur dev avant un verdict E2E.
- Re-confirmation finale interrompue par la limite d'usage hebdo ; les deux
  diffs de fix ont été vérifiés ligne à ligne par le contrôleur (conformes aux
  prescriptions du relecteur), suite + build re-exécutés verts à HEAD.

## Minors assumés post-merge

Commentaires condensés photoQueue ; throw `takePhoto` non testé unitairement ;
`facingMode` souple ; jeton de session sur `openCamera` lent ; troncature
`.rv-tab` sans avatar ; pas de test unitaire `avatarHtml` ; `flush()` sans
catch si IndexedDB indisponible (bruit console) ; caméra jamais coupée si
borne abandonnée sur l'écran photos (à rattacher au futur idle-timeout).

## Prochaines étapes

1. **Plan 2 (serveur)** : table sessions, `POST /api/sessions/:id/photos` +
   `/contact`, enrichissement leaderboard (photos + rang), job Brevo différé,
   purge 7 jours.
2. **Plan 3 (borne + web)** : écrans classements et récap/emails, page
   publique `/p/:token`, permission CAMERA dans le manifest Capacitor +
   validation caméra sur la borne réelle (`npm run borne`).
3. Jour J : ajouter le parcours photos à la checklist de
   `docs/deploiement-borne.md`.
