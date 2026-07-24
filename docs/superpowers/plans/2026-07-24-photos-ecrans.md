# Plan 3/3 — Écrans classements + récap/emails, page publique, bout en bout local

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development. Mode accéléré (festival demain) : tâches plus grosses, une passe de revue par tâche, E2E local complet par le contrôleur.

**Goal:** Le tunnel complet fonctionne en local : reveal → classements serveur illustrés → récap + saisie d'emails → contact envoyé au serveur → page publique `/p/:token` consultable.

**Architecture:** Deux nouveaux écrans dans le parcours borne (`uiScreen: 'ranking' | 'recap'` après `reveal`), un renderer par écran (`ui/leaderboard.ts`, `ui/recap.ts`), une file `contactQueue` (clone du pattern syncQueue, localStorage). Côté serveur : page statique `/p/` + service des fichiers `/photos/` et `/p/` par Fastify (nginx les shadowe en prod — le local devient équivalent prod sans nginx). `GET /api/games/:token` gagne le verdict duo si `computeDuo` du module partagé le permet.

**Tech Stack:** existant (TS/Vite borne, Fastify serveur, vitest). Aucune dépendance nouvelle.

**Spec :** sections 1c, 1d, 1e de `docs/superpowers/specs/2026-07-24-photos-emails-design.md`. Décisions : classements = serveur avec erreur non bloquante + Réessayer ; deux champs email optionnels (un seul suffit) ; phrase RGPD unique ; confirmation seulement si ≥1 email.

## Global Constraints

- Wording 100 % copy.yaml/copy.ts ; tutoiement joueur, vouvoiement duo, pas d'emoji.
- Offline-first : `VITE_API_URL` absent OU réseau mort → jamais bloquant (classements = message + Réessayer + Continuer ; contact = file locale avec retry).
- **Design niveau page reveal** (exigence William) : hiérarchie forte, espacements généreux, DA papier/kraft, polaroids pour les photos, pas de blur lourd.
- Node 22 (`export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`), better-sqlite3 = ABI Node 22, ne pas recompiler.
- Tests borne `npm test -w game`, serveur `npm test -w server` ; commits français sans trailer.

---

### Task 1 (borne) : écran classements

**Files:** Create `game/src/ui/leaderboard.ts` ; Modify `game/src/main.ts`, `game/src/ui/copy.yaml`, `game/src/ui/copy.ts`, `game/src/style.css`.

**Interfaces produites :**
- `UiScreen` gagne `'ranking'` ; `reveal-end` → `'ranking'` (au lieu d'`endSession()`) ; nouveau bouton `data-action="ranking-continue"` → `'recap'` (Task 2 — en attendant, `endSession()` provisoire commenté `// Task 2 branchera 'recap'`).
- État module : `sessionTokens: string[]` (push du `token` retourné par `recordGame` au `game_over` ; reset dans `endSession`) ; `referenceToken(): string | null` = `revealData ? sessionTokens[revealData.referenceIndex] ?? null : null`.
- `rankingState: { status: 'idle' | 'loading' | 'ok' | 'error'; team?: LeaderboardPayload; individual?: LeaderboardPayload }` — deux fetchs (`scope=team&limit=10&token=...` puis `scope=individual&limit=10&token=...`), AbortController + timeout 5 s, relancés par `data-action="ranking-retry"`. Types :

```ts
export interface LbEntry { rank: number; startupName: string; pseudos?: [string, string]; pseudo?: string;
  teamScore?: number; individualScore?: number; photoUrl: string | null }
export interface LeaderboardPayload { entries: LbEntry[]; you?: { teamRank: number; teamCount: number;
  individual: { playerIndex: 0 | 1; rank: number }[] } }
export function renderRanking(state: RankingState, ctx: RankingCtx): string
// RankingCtx : { names: [string, string]; startupName: string; avatarUrls: [string|null, string|null]; teamScore: number }
```

- Rendu : page entry papier. Volet équipes : podium top 3 illustré (photos d'équipe en polaroid, fallback emblème), lignes 4-10 compactes ; la ligne de MON équipe surlignée (match sur `you.teamRank`), et si `teamRank > 10`, ligne « Vous êtes 14e sur 27 » ajoutée sous la liste. Volet individuel : top 10 avec avatars ronds (photoUrl serveur, fallback initiale), mes joueurs surlignés/ajoutés pareil via `you.individual`. Erreur : `COPY.ranking.error` + boutons Réessayer / Continuer. `VITE_API_URL` absent : écran sauté direct (→ suite du parcours).
- copy.yaml (section `ranking`) : `kicker`, `title` (« LE CLASSEMENT »), `teamTab`/`indivTab` ou titres de volets, `you` (« Vous êtes {rank}e sur {total} »), `error` (« Classement indisponible — réseau inaccessible »), `retry` (« Réessayer »), `continue` (« CONTINUER »).
- Tests : la logique pure extraite `buildRankingView(payloadTeam, payloadIndividual, ctx)` (fusion entries + you + fallbacks) testée dans `leaderboard.test.ts` (3-4 cas : nominal avec photos, you hors top, payload sans you, photoUrl null). Le fetch lui-même n'est pas testé unitairement (E2E contrôleur).

Steps : wording → types+builder testé (TDD) → renderer+CSS → wiring main.ts (fetch au passage sur l'écran, signature() enrichie de `rankingState.status`) → `npm test -w game` + `npm run build -w game` → commit `Photos — écran classements serveur (podium illustré, rang réel, erreur non bloquante)`.

---

### Task 2 (borne) : écran récap + emails, contactQueue

**Files:** Create `game/src/ui/recap.ts`, `game/src/sync/contactQueue.ts` ; Modify `game/src/main.ts`, `game/src/ui/copy.yaml`, `game/src/ui/copy.ts`, `game/src/style.css` ; Test `game/src/sync/contactQueue.test.ts`.

**Interfaces :**
- `UiScreen` gagne `'recap'` ; `ranking-continue` → `'recap'` ; `data-action="recap-done"` → si ≥1 email valide : enqueue + écran confirmation (`'thanks'`, 3 s via setTimeout puis `endSession()`) ; sinon `endSession()` direct.
- `contactQueue.ts` — clone exact du pattern syncQueue sur localStorage clé `vr:contacts` :

```ts
export interface PendingContact { sessionId: string; referenceToken: string; photosExpected: number;
  emails: { playerIndex: 0 | 1; email: string }[] }
export function enqueueContact(c: PendingContact, store?: Storage): void
export function createContactQueue(cfg: { apiUrl: string; apiKey: string }, store?: Storage,
  fetchImpl?: typeof fetch): { flush(): Promise<void>; start(): void; stop(): void }
// POST {apiUrl}/api/sessions/{sessionId}/contact, JSON, x-api-key. 2xx → retiré de la file.
// 4xx sauf 401/404/408/429 → retiré aussi (rejet définitif, loggé). Sinon backoff 30s→5min.
```

  Tests (fake Storage + fetch mock, comme syncQueue.test.ts) : envoi nominal + retrait, erreur réseau → reste + backoff, 400 → retiré, 404 → reste.
- Écran récap (renderer `renderRecap(ctx)`) : en haut la récompense — photo d'équipe en grand polaroid (blob depuis `photoStore.sessionPhotos(sessionId)`, object URL, fallback : les 2 avatars), les deux mini-cartes profil (avatar + `COPY.profiles[key].title` + tagline) et le verdict duo (`COPY.duos[duo].title`). En dessous : `COPY.recap.pitch` (« Pour recevoir vos photos et le récap de votre partie, saisissez vos emails »), DEUX champs étiquetés aux prénoms, clavier de saisie réutilisé du setup ÉTENDU pour l'email : ligne chiffres `1234567890`, ligne spéciale `@ . - _` + touches larges `.COM` `.FR`, lettres stockées en minuscules à la validation. Validation minimale : `/^[^@\s]+@[^@\s]+\.[^@\s]+$/` sinon champ marqué invalide (bord rouge + `COPY.recap.invalid`), jamais bloquant (on peut vider le champ). Phrase RGPD `COPY.recap.rgpd` en petit sous les champs (« En saisissant votre email, vous acceptez de recevoir vos photos et le récap de votre partie. »). CTA `COPY.recap.done` (« TERMINER ») toujours actif.
- Écran confirmation (`'thanks'`) : plein écran court — `COPY.recap.thanks` (« Vos photos arrivent dans votre boîte ! ») + retour attract auto.
- `photosExpected` = `(await photoStore.sessionPhotos(sessionId)).length` calculé au submit (précharger au montage de l'écran dans une variable, l'action reste synchrone).
- `endSession()` : reset `sessionTokens`, états ranking/recap, revoke des object URLs du récap.
- `main.ts` : instancier `contactQueue` sous la même garde `VITE_API_URL` que les autres files ; `start()` au boot (les contacts d'une session précédente repartent après un reboot).

Steps : wording → contactQueue TDD → renderer+CSS → wiring → tests+build → commit `Photos — écran récap + saisie d'emails (contactQueue offline-first, RGPD une phrase)`.

---

### Task 3 (serveur + web) : page publique `/p/:token`, service statique local, duo

**Files:** Create `server/deploy/public/p/index.html` ; Modify `server/src/app.ts`, `server/src/read.test.ts`, `server/deploy/nginx-valorush.conf`, `server/src/db.ts` si besoin.

1. **Duo sur l'API** : lire `game/src/profile/duo.ts` — si une fonction publique permet de calculer le verdict duo à partir des deux `PlayerProfile` (ou du log), l'appeler dans `GET /api/games/:token` et ajouter `duo: DuoKey` à la réponse (+ test read.test.ts). Si l'API du module l'exige autrement (log complet), utiliser la colonne `log` déjà stockée. Si vraiment impraticable en < 30 min : omettre `duo` et le documenter (la page masque le bloc).
2. **Service statique par Fastify** (local = prod sans nginx ; en prod nginx intercepte avant le proxy) :
   - `GET /photos/:sid/:file` : validation UUID + nom `p0|p1|team` + `.jpg`, stream du fichier depuis `photosDir`, 404 sinon. (Pas de `@fastify/static` — 15 lignes à la main, `createReadStream`.)
   - `GET /p/:token` : renvoie le HTML de la page (chemin d'un fichier `publicDir` optionnel dans `AppOptions`, sinon 404 ; `index.ts` le pointe sur `server/deploy/public` via `PUBLIC_DIR`, défaut `/var/www/valorush/public`).
   - Tests : photo servie octet à octet, 404 hors whitelist, page HTML servie.
3. **La page** `server/deploy/public/p/index.html` : autonome (CSS inline, aucun asset externe — les sprites profil ne sont PAS dispo sur la vitrine : utiliser photos + typographie, pas les illustrations), mobile-first, DA papier (fond crème #f5efdc, encre #2b2118, Georgia/serif + cursive système pour les kickers). JS vanilla : token = dernier segment du path ; `fetch('/api/games/'+token)` + `fetch('/api/leaderboard?token='+token)` ; affiche : header VALORUSH, polaroid photo d'équipe (photos.team, masqué si null), nom startup + score équipe + « Xe sur N » (you.teamRank/teamCount), deux cartes joueur (avatar photos.p0/p1 ou initiale, pseudo, profil : titre + tagline + desc, score individuel, rang), bloc duo si `duo` présent. Wording des 10 profils + 5 duos recopié depuis `game/src/ui/copy.yaml` (commentaire en tête : « source copy.yaml — resynchroniser à la main si le wording change »). État erreur : « Partie introuvable ».
4. **nginx** : ajouter `location ^~ /p/ { try_files /p/index.html =404; }` (la page gère tout token) — le `location /` existant continue de servir la vitrine.

Steps : duo API (TDD si faisable) → routes statiques (TDD) → page HTML → nginx → `npm test -w server` + build → commit `Serveur — page publique /p/:token, service /photos/ et /p/ par Fastify, duo sur l'API`.

---

### Task 4 (contrôleur) : E2E local complet + captures

Serveur local : `DB_PATH=/tmp/vr-e2e.sqlite API_KEY=test-key PHOTOS_DIR=/tmp/vr-e2e-photos PUBLIC_DIR=server/deploy/public PUBLIC_BASE_URL=http://localhost:8090 PORT=8090 npx tsx server/src/index.ts` (Node 22). Borne : `game/.env.local` temporaire (`VITE_API_URL=http://localhost:8090`, `VITE_API_KEY=test-key`) + `npm run dev`. Parcours Playwright caméra factice : setup → 3 photos → partie → reveal → **classements** (photos serveur visibles, « Vous êtes 1er sur 1 ») → récap → saisie email → TERMINER → confirmation → attract. Vérifier : photos sur disque `/tmp/vr-e2e-photos`, contact `pending` en base (Brevo no-op loggé), `/p/<token>` rendue dans le navigateur (photos affichées, profils, rang). Captures relues (règle projet). Session sans email + session réseau coupé (serveur éteint : classements → erreur + Réessayer + Continuer, contact en file locale, repart au redémarrage serveur). Docs : session recap + checklist jour J.
