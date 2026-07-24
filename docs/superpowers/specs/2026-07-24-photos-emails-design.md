# Photos, classements et capture d'emails — design

**Date :** 2026-07-24 · **Statut :** validé en brainstorm, en attente de relecture
**Périmètre :** tunnel de capture d'emails complet — prise de 3 photos au début
de session, avatars dans toute l'UX, écran de classements serveur après le
reveal, écran récap + saisie des emails, synchro photos/emails vers le serveur,
job d'envoi Brevo, page publique `/p/:token`.
**Hors périmètre :** campagne marketing post-festival (l'usage des emails
collectés), impression physique des photos, partage réseaux sociaux.

## Objectif et principe

Capturer les emails des participants en leur donnant une incentive réelle :
leurs photos + le récap de leur partie (profils OCEAN, verdict duo, scores,
rang). Les photos prises en début de session créent l'investissement
émotionnel (avatars visibles pendant toute la partie) et deviennent la
monnaie d'échange finale contre les emails.

## Décisions de cadrage (validées avec William, 24/07)

- **Envoi différé** : la borne capture emails + photos et les synchronise ;
  l'email récap part en différé depuis un job serveur. Jamais d'envoi
  temps réel dépendant du Wi-Fi du stand.
- **RGPD minimal assumé** : une seule phrase claire sur l'écran de saisie
  (« En saisissant votre email, vous acceptez de recevoir vos photos et le
  récap de votre partie. »), pas de case à cocher. Hygiène compensatoire :
  purge serveur des photos des sessions sans email après 7 jours.
- **Classements : source serveur** (`GET /api/leaderboard`), avec un état
  d'erreur non bloquant « Classement indisponible — réseau inaccessible » +
  bouton Réessayer. Le bouton Continuer reste toujours actif.
- **Avatars partout dès la V1** : en jeu, au reveal, aux classements, au récap.
- **Infra email : Brevo** (compte Vocaneo existant, clé API transactionnelle).
- **Email léger** : pas de pièces jointes — prénom, teaser, bouton
  « Revivez votre partie » vers la page publique `/p/:token` (à construire,
  elle n'existe pas encore — la vitrine est un placeholder).
- **Architecture retenue (approche A)** : une notion de **session** relie
  photos, parties et emails. Alternatives écartées : tout accrocher à la
  partie de référence (photos uploadées au pire moment, classement illustré
  incomplet, orphelins) ; upload direct sans file (casse l'offline-first).

## 1. Parcours utilisateur

```
attract → setup → 📸 PHOTOS → onboarding → partie(s) → reveal
       → 🏆 CLASSEMENTS → ✉️ RÉCAP + EMAILS → attract
```

### 1a. Écran photos (nouveau, après le setup)

Trois étapes séquentielles : Joueur 1 → Joueur 2 → L'équipe. Pour chaque
étape :

- Aperçu caméra plein écran **en miroir**, guide de cadrage superposé :
  cercle pour les individuelles (futur avatar rond), cadre large pour l'équipe.
- « Prendre la photo » → compte à rebours 3-2-1 → flash blanc → aperçu figé.
- Sur l'aperçu : « Reprendre » (illimité) ou « C'est bon ! ».
- « Passer » discret à chaque étape.
- Permission caméra refusée ou caméra indisponible → écran sauté
  automatiquement, sans erreur visible.

**Fallback sans photo** : rond de la couleur du joueur avec l'initiale du
prénom, partout où un avatar est attendu. Le jeu reste 100 % fonctionnel
sans photos.

### 1b. Avatars en jeu

Avatar rond (photo ou initiale) à côté du prénom dans le bandeau de chaque
moitié pendant la partie, sur les cartes profil du reveal, et sur le récap.

### 1c. Écran classements (nouveau, après le reveal)

Le bouton de fin du reveal mène ici. Un seul écran, deux volets :
classement **équipes** (podium illustré des photos d'équipe + top 10) et
classement **individuel** (top 10 avec avatars). La ligne de l'équipe et des
joueurs de la session est mise en évidence, avec le rang réel même hors
top 10 (« Vous êtes 14e sur 27 ! »). Erreur réseau : message + Réessayer,
Continuer toujours actif.

### 1d. Écran récap + emails (nouveau, dernier écran)

Les 3 photos + les deux mini-cartes profil + le verdict duo. En dessous :
« Pour recevoir vos photos et le récap de votre partie, saisissez vos
emails » + deux champs étiquetés aux prénoms, clavier à l'écran du setup
complété des touches email (`@`, `.`, `.com`, `.fr`). Les deux champs sont
optionnels — un seul email suffit, « Terminer » toujours actif (vide =
l'équipe repart sans email). Phrase RGPD unique sous les champs. Après
validation : confirmation courte (« Vos photos arrivent dans votre
boîte ! ») puis retour à l'attract — si aucun email n'a été saisi, retour
direct à l'attract sans message.

### 1e. Page publique `/p/:token` (à construire)

Destination de l'email et du QR code : page statique mobile-first
(HTML/CSS/JS vanilla, même DA que le jeu) servie par nginx, qui appelle
`GET /api/games/:token` et affiche photos, profils complets, verdict duo,
scores, rang au classement.

## 2. Côté borne — module `game/src/photo/`

Trois fichiers, même philosophie que `sync/` (découplés, testables hors
navigateur) :

- **`capture.ts`** — wrapper `getUserMedia` : ouverture/fermeture propre du
  flux, prise de vue sur canvas avec redimensionnement à la capture —
  individuelles recadrées **carré 512×512**, équipe **1280 px de large**,
  JPEG qualité 80 % → ~100-250 Ko par photo.
- **`photoStore.ts`** — persistance **IndexedDB** (localStorage exclu :
  quota ~5-10 Mo, texte seulement) : entrées
  `{sessionId, kind: 'p0'|'p1'|'team', blob, status: pending|synced}`.
  Purge : photo supprimée une fois synchronisée **et** session terminée ;
  garde-fou en nombre de sessions conservées.
- **`photoQueue.ts`** — clone du pattern `syncQueue` (tick 30 s, backoff
  30 s → 5 min, 4xx définitifs sauf 401/408/429, jamais bloquant) qui envoie
  les photos `pending`. Les photos partent **dès la prise** : l'onboarding
  et la partie laissent 15-20 min au réseau.

**Session** : `sessionId` (UUID) généré à la validation du setup, remis à
zéro par `endSession()`. Les photos y sont rattachées ; chaque partie
envoyée l'embarque (champ **optionnel** de l'enveloppe `POST /api/games`,
serveur tolérant) ; les emails y sont rattachés en fin de session
(eux aussi via une entrée de file offline-first — payload minuscule).
Avatars en jeu : object URLs créés depuis les blobs, libérés en fin de
session.

**Capacitor** : permission `CAMERA` au manifest + grant runtime câblé dans
`MainActivity` pour `getUserMedia` dans la WebView (point déjà listé dans
`docs/deploiement-borne.md`). En dev sur Mac : caméra du navigateur, même
chemin de code.

## 3. Côté serveur — schéma, endpoints, enrichissements

**Schéma** (extension de `openDb`) :

- `sessions` (id, event_key, borne_id, created_at) — créée à la première
  photo ou à la première partie portant ce sessionId ;
- `session_photos` (session_id, kind, path, created_at) ;
- `session_contacts` (session_id, player_index, email, status
  pending|sent|error, sent_at, error, reference_token) ;
- colonne `games.session_id` (nullable — compat avec les parties déjà en
  base et les bornes non mises à jour).

Fichiers photo sur disque : `/var/www/valorush/data/photos/<sessionId>/<kind>.jpg`,
servis publiquement sous `/photos/…` (UUID indevinable).

**Nouveaux endpoints** (protégés `x-api-key`) :

- `POST /api/sessions/:id/photos` — upload d'une photo (limite ~1 Mo),
  idempotent sur (session, kind) : un re-envoi écrase.
- `POST /api/sessions/:id/contact` — emails saisis + token de la partie de
  référence. Idempotent : un re-envoi remplace tant que rien n'est parti.

**Enrichissements** :

- `GET /api/leaderboard` : chaque entrée gagne l'URL de sa photo d'équipe /
  avatars (jointure games → sessions → session_photos) ; paramètre `token`
  optionnel → renvoie le rang réel de cette partie (« 14 sur 27 »).
- `GET /api/games/:token` : ajoute les URLs des photos de la session.

## 4. Job d'envoi Brevo

Timer **dans le process API existant** (toutes les 5 min — pas de cron ni
de nouvelle infra) :

- sélectionne les contacts `pending` dont la session a sa partie de
  référence ingérée **et** ses photos synchronisées ;
- **filet** : 1 h après la saisie, envoie même si les photos manquent
  (la page montre ce qui est là) ;
- envoie via l'API transactionnelle Brevo : prénom, teaser, bouton
  « Revivez votre partie » → `https://valorush.vocaneo.com/p/<token>` ;
- marque `sent`/`error` ; les `error` sont retentés au tick suivant.

`BREVO_API_KEY` dans `ecosystem.config.cjs` sur le VPS, jamais dans git —
même circuit que `API_KEY`.

## 5. Cas limites

- **Session abandonnée** (photos sans partie, ou sans email) : purge serveur
  des sessions sans contact après 7 jours (photos disque + lignes).
- **Upload photo rejeté (4xx)** : marqué rejeté comme les parties, avatars
  locaux intacts, session jamais bloquée.
- **Caméra refusée / réseau mort / emails vides** : chaque brique dégrade
  sans bloquer le jeu (skip silencieux, message + retry, fin de session
  normale).
- **Email invalide** : validation de forme minimale côté borne (présence
  `@` + domaine avec point) ; les bounces sont l'affaire de Brevo.

## 6. Tests

- **Unitaires** : `photoStore`/`photoQueue` avec `fake-indexeddb` ;
  endpoints serveur avec SQLite temporaire injecté (pattern existant) ;
  job Brevo avec fetch mocké (cas prêt / filet 1 h / erreur → retry).
- **E2E visuel dev** : caméra factice de Playwright (flux synthétique) pour
  dérouler le parcours complet sans personne devant la caméra ; relecture
  des captures (règle projet : un test DOM ne suffit pas).
- **Borne (manuel)** : permission caméra accordée une fois, parcours
  complet, photo visible au classement, email réellement reçu — à ajouter
  à la checklist jour J de `docs/deploiement-borne.md`.

## 7. Livrables découplés (ordre de livraison naturel)

1. Module photo borne (capture + store + queue) + écran photos + avatars —
   jouable sans serveur.
2. Serveur : migration + endpoints photos/contact + enrichissements
   leaderboard/games.
3. Écran classements + écran récap/emails sur la borne.
4. Page publique `/p/:token`.
5. Job Brevo + purge 7 jours.
6. Câblage Capacitor caméra + validation sur borne.
