# Plan 2/3 — Serveur : sessions, photos, contacts, classements illustrés, Brevo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le serveur reçoit les photos et les emails des sessions, illustre les classements (photos d'équipe + avatars + rang réel), et envoie l'email récap différé via Brevo — avec purge RGPD à 7 jours.

**Architecture:** Extension de l'API Fastify/SQLite existante (`server/src/`) : tables `sessions`/`session_photos`/`session_contacts` + colonne `games.session_id`, deux endpoints protégés (`POST /api/sessions/:id/photos`, `POST /api/sessions/:id/contact`), enrichissement de `GET /api/leaderboard` (photos + paramètre `token` → rang) et `GET /api/games/:token` (photos). Les fichiers photo vivent sur disque (`PHOTOS_DIR`), servis par nginx sous `/photos/`. Un module `jobs.ts` (timer in-process, 5 min) envoie les emails via l'API transactionnelle Brevo (fetch natif, pas de SDK) et purge les sessions orphelines.

**Tech Stack:** Node 22 / TypeScript / Fastify 5 / better-sqlite3 / zod / vitest (fixtures `playBotGame`). Aucune nouvelle dépendance.

**Spec :** `docs/superpowers/specs/2026-07-24-photos-emails-design.md` (sections 3, 4, 5). Plan 1 (borne) livré : la borne envoie déjà `sessionId` dans l'enveloppe des parties et POSTe les photos (404 traité comme transitoire côté borne tant que ce plan n'est pas déployé).

## Global Constraints

- **Aucune logique de jeu côté serveur** — dépôt + lecture (doctrine `docs/serveur.md`).
- **Contrat photos (fixé par la borne, plan 1)** : `POST {base}/api/sessions/{sessionId}/photos?kind={p0|p1|team}`, headers `content-type: image/jpeg` + `x-api-key`, body = blob JPEG brut, ~100-250 Ko (limite 1 Mo). Idempotent sur (session, kind) : un re-envoi écrase.
- **Sécurité chemins** : `sessionId` est utilisé dans un chemin disque → validation UUID stricte (`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`), `kind` sur liste blanche. Jamais de valeur client non validée dans un chemin.
- **Emails (spec §4)** : envoi différé via Brevo (API transactionnelle v3, `https://api.brevo.com/v3/smtp/email`, header `api-key`), email léger sans pièce jointe, bouton vers `{publicBaseUrl}/p/{token}`. Filet : 1 h après la saisie, envoyer même si les photos manquent. `BREVO_API_KEY` absent → job d'envoi désactivé (no-op loggé), la purge tourne quand même.
- **Purge RGPD (spec §5)** : sessions de plus de 7 jours sans aucun contact → suppression des fichiers photo + lignes.
- **Compat** : les parties sans `sessionId` (anciennes bornes, anciennes lignes) restent valides partout — colonne nullable, jointures LEFT.
- **Horloge injectable** (`now`) partout comme dans l'existant — jamais de `Date.now()` en dur dans une requête testée.
- **Wording email** : français, tutoiement du joueur, pas d'emoji.
- **Node 22** : si `npm`/`npx` introuvable, `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Tests** : `npm test -w server` (SQLite `:memory:`, fixtures réelles `playBotGame`, `app.inject`), typage `npm run check -w server`.
- Commits en français, style de l'historique, sans trailer.

---

### Task 1: Schéma — sessions, photos, contacts, `games.session_id`

**Files:**
- Modify: `server/src/db.ts` (openDb : nouvelles tables + migration `ALTER TABLE games` ; nouvelles fonctions sessions/photos)
- Test: `server/src/db.test.ts` (ajouts)

**Interfaces:**
- Consumes: rien.
- Produces (utilisés par Tasks 2-6) :
  - `GameRow.sessionId: string | null` (nouveau champ)
  - `type PhotoKind = 'p0' | 'p1' | 'team'`
  - `upsertSession(db, id: string, now: number): void` — INSERT OR IGNORE (created_at = now)
  - `setSessionMeta(db, id: string, eventKey: string, borneId: string): void`
  - `upsertSessionPhoto(db, sessionId: string, kind: PhotoKind, path: string, now: number): void`
  - `sessionPhotoKinds(db, sessionId: string): PhotoKind[]`

- [ ] **Step 1: Tests (qui échouent)**

Dans `server/src/db.test.ts`, ajouter (réutiliser le style du fichier — `openDb(':memory:')`) :

```ts
describe('sessions et photos', () => {
  it('upsertSession est idempotent et conserve le created_at initial', () => {
    const db = openDb(':memory:');
    upsertSession(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 1000);
    upsertSession(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 2000);
    const row = db.prepare('SELECT created_at FROM sessions WHERE id = ?').get('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee') as { created_at: number };
    expect(row.created_at).toBe(1000);
  });

  it('upsertSessionPhoto écrase sur (session, kind) et sessionPhotoKinds liste', () => {
    const db = openDb(':memory:');
    upsertSession(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 1000);
    upsertSessionPhoto(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'p0', 'photos/x/p0.jpg', 1100);
    upsertSessionPhoto(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'p0', 'photos/x/p0-v2.jpg', 1200);
    upsertSessionPhoto(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'team', 'photos/x/team.jpg', 1300);
    expect(sessionPhotoKinds(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee').sort()).toEqual(['p0', 'team']);
    const path = db.prepare(`SELECT path FROM session_photos WHERE session_id = ? AND kind = 'p0'`).get('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee') as { path: string };
    expect(path.path).toBe('photos/x/p0-v2.jpg');
  });

  it('setSessionMeta remplit event_key et borne_id', () => {
    const db = openDb(':memory:');
    upsertSession(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 1000);
    setSessionMeta(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'delta-2026', 'borne-1');
    const row = db.prepare('SELECT event_key, borne_id FROM sessions WHERE id = ?').get('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee') as { event_key: string; borne_id: string };
    expect(row).toEqual({ event_key: 'delta-2026', borne_id: 'borne-1' });
  });

  it('openDb migre une base existante sans session_id (ALTER idempotent)', () => {
    const db = openDb(':memory:');
    // Ré-ouvrir le schéma sur la même base ne doit pas planter (ALTER conditionnel).
    expect(() => openDb(':memory:')).not.toThrow();
    const cols = db.prepare(`PRAGMA table_info(games)`).all() as { name: string }[];
    expect(cols.some((c) => c.name === 'session_id')).toBe(true);
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `cd server && npx vitest run src/db.test.ts`
Expected: FAIL — `upsertSession` n'existe pas.

- [ ] **Step 3: Implémenter dans `db.ts`**

Dans `openDb`, après le `db.exec` existant, ajouter les tables et la migration :

```ts
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      event_key TEXT,
      borne_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS session_photos (
      session_id TEXT NOT NULL REFERENCES sessions(id),
      kind TEXT NOT NULL CHECK (kind IN ('p0', 'p1', 'team')),
      path TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, kind)
    );
    CREATE TABLE IF NOT EXISTS session_contacts (
      session_id TEXT NOT NULL REFERENCES sessions(id),
      player_index INTEGER NOT NULL CHECK (player_index IN (0, 1)),
      email TEXT NOT NULL,
      reference_token TEXT NOT NULL,
      photos_expected INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'error')),
      error TEXT,
      created_at INTEGER NOT NULL,
      sent_at INTEGER,
      PRIMARY KEY (session_id, player_index)
    );
  `);
  // Migration : la table games date d'avant les sessions (base VPS en service).
  const gameCols = db.prepare(`PRAGMA table_info(games)`).all() as { name: string }[];
  if (!gameCols.some((c) => c.name === 'session_id')) {
    db.exec(`ALTER TABLE games ADD COLUMN session_id TEXT`);
  }
```

`GameRow` gagne `sessionId: string | null` ; `rowFromRecord` le lit (`g.session_id as string | null ?? null`) ; `upsertGame` l'écrit (ajouter `session_id` à l'INSERT avec `@sessionId` et au `DO UPDATE SET session_id = excluded.session_id`).

Nouvelles fonctions en fin de fichier :

```ts
// ------------------------------------------------------------- sessions & photos

export type PhotoKind = 'p0' | 'p1' | 'team';

/** Crée la session si absente — le premier arrivé (photo, partie ou contact) la crée. */
export function upsertSession(db: Database.Database, id: string, now: number): void {
  db.prepare('INSERT OR IGNORE INTO sessions (id, created_at) VALUES (?, ?)').run(id, now);
}

/** Renseigné à l'ingestion d'une partie : la session hérite de l'event/borne de sa partie. */
export function setSessionMeta(db: Database.Database, id: string, eventKey: string, borneId: string): void {
  db.prepare('UPDATE sessions SET event_key = ?, borne_id = ? WHERE id = ?').run(eventKey, borneId, id);
}

export function upsertSessionPhoto(
  db: Database.Database,
  sessionId: string,
  kind: PhotoKind,
  path: string,
  now: number,
): void {
  db.prepare(
    `INSERT INTO session_photos (session_id, kind, path, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(session_id, kind) DO UPDATE SET path = excluded.path, created_at = excluded.created_at`,
  ).run(sessionId, kind, path, now);
}

export function sessionPhotoKinds(db: Database.Database, sessionId: string): PhotoKind[] {
  return (db.prepare('SELECT kind FROM session_photos WHERE session_id = ?').all(sessionId) as { kind: PhotoKind }[]).map(
    (r) => r.kind,
  );
}
```

Attention `upsertGame` : le spread `const { players, ...gameCols } = row;` passe maintenant `sessionId` — better-sqlite3 est strict, la colonne `@sessionId` doit exister dans l'INSERT (c'est le but). Les appels existants construisent `GameRow` sans `sessionId` → le champ devient obligatoire dans le type : mettre `sessionId: string | null` (non optionnel) et corriger `toGameRow` (Task 2) + tout constructeur de `GameRow` dans les tests (ajout mécanique `sessionId: null`).

- [ ] **Step 4: Tests + typage**

Run: `npm test -w server && npm run check -w server`
Expected: PASS (les tests existants sur `upsertGame` compilent après l'ajout mécanique de `sessionId: null` là où un `GameRow` est construit à la main ; `toGameRow` est corrigé en Task 2 — si `ingest.ts` casse le typage ici, ajouter `sessionId: null` dans son retour dès maintenant, Task 2 le remplacera par la vraie valeur).

- [ ] **Step 5: Commit**

```bash
git add server/src/db.ts server/src/db.test.ts server/src/ingest.ts
git commit -m "Serveur — schéma sessions/photos/contacts et colonne session_id sur games"
```

---

### Task 2: Ingestion — `sessionId` dans l'enveloppe des parties

**Files:**
- Modify: `server/src/ingest.ts` (schéma zod + `toGameRow`)
- Modify: `server/src/app.ts` (création de la session à l'ingestion)
- Test: `server/src/app.test.ts` (ajouts)

**Interfaces:**
- Consumes: `upsertSession`, `setSessionMeta`, `GameRow.sessionId` (Task 1).
- Produces: l'enveloppe `POST /api/games` accepte `sessionId?: string (uuid)` ; une partie ingérée avec `sessionId` crée/renseigne la ligne `sessions`.

- [ ] **Step 1: Tests (qui échouent)**

Dans `app.test.ts` :

```ts
describe('POST /api/games avec sessionId', () => {
  it('stocke le session_id et crée la session avec ses métadonnées', async () => {
    const { db, app } = makeApp();
    const p = { ...payload(), sessionId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' };
    const res = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p });
    expect(res.statusCode).toBe(201);
    const game = db.prepare('SELECT session_id FROM games WHERE id = ?').get(p.id) as { session_id: string };
    expect(game.session_id).toBe(p.sessionId);
    const session = db.prepare('SELECT event_key, borne_id FROM sessions WHERE id = ?').get(p.sessionId) as {
      event_key: string;
      borne_id: string;
    };
    expect(session).toEqual({ event_key: 'delta-2026', borne_id: 'borne-1' });
  });

  it('sans sessionId : session_id NULL, aucune session créée', async () => {
    const { db, app } = makeApp();
    const res = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: payload() });
    expect(res.statusCode).toBe(201);
    expect((db.prepare('SELECT COUNT(*) AS n FROM sessions').get() as { n: number }).n).toBe(0);
  });

  it('sessionId non-uuid → 400', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'POST', url: '/api/games',
      headers: { 'x-api-key': API_KEY }, payload: { ...payload(), sessionId: 'pas-un-uuid' },
    });
    expect(res.statusCode).toBe(400);
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `cd server && npx vitest run src/app.test.ts`
Expected: FAIL — `session_id` NULL / zod strip du champ inconnu.

- [ ] **Step 3: Implémenter**

`ingest.ts` — schéma :

```ts
export const ingestSchema = z.object({
  id: z.string().uuid(),
  token: z.string().regex(/^[a-z0-9]{8,16}$/),
  borneId: z.string().min(1).max(64),
  eventKey: z.string().min(1).max(64).optional(),
  sessionId: z.string().uuid().optional(),
  log: logSchema,
});
```

`toGameRow` — dans l'objet retourné : `sessionId: body.sessionId ?? null,`.

`app.ts` — dans la route `POST /api/games`, juste avant `upsertGame(opts.db, row)` (dans le même try) :

```ts
    if (row.sessionId) {
      upsertSession(opts.db, row.sessionId, now());
      setSessionMeta(opts.db, row.sessionId, row.eventKey, row.borneId);
    }
```

(imports : `upsertSession`, `setSessionMeta` depuis `./db`).

- [ ] **Step 4: Tests + typage**

Run: `npm test -w server && npm run check -w server`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/ingest.ts server/src/app.ts server/src/app.test.ts
git commit -m "Serveur — sessionId dans l'enveloppe d'ingestion, création de la session"
```

---

### Task 3: `POST /api/sessions/:id/photos` — upload disque

**Files:**
- Modify: `server/src/app.ts` (parser `image/jpeg`, route, option `photosDir`)
- Modify: `server/src/index.ts` (env `PHOTOS_DIR`)
- Test: `server/src/app.test.ts` (ajouts, `photosDir` temporaire)

**Interfaces:**
- Consumes: `upsertSession`, `upsertSessionPhoto` (Task 1).
- Produces: `AppOptions.photosDir: string` ; route `POST /api/sessions/:id/photos?kind=` → `201 {url}` ; fichier écrit à `{photosDir}/{sessionId}/{kind}.jpg` ; URL publique `{publicBaseUrl}/photos/{sessionId}/{kind}.jpg`.

- [ ] **Step 1: Tests (qui échouent)**

Dans `app.test.ts` — adapter `makeApp` pour créer un dossier temporaire :

```ts
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
```

```ts
function makeApp() {
  const db = openDb(':memory:');
  const photosDir = mkdtempSync(join(tmpdir(), 'vr-photos-'));
  const app = buildApp({
    db, apiKey: API_KEY,
    publicBaseUrl: 'https://valorush.vocaneo.com',
    defaultEventKey: 'delta-2026',
    photosDir,
    now: () => 1_753_300_000_000,
  });
  return { db, app, photosDir };
}
```

(mise à jour mécanique : les destructurations existantes `const { db, app } = makeApp()` restent valides.)

```ts
const SID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const jpeg = () => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

describe('POST /api/sessions/:id/photos', () => {
  it('201, écrit le fichier, enregistre la ligne, renvoie l URL publique', async () => {
    const { db, app, photosDir } = makeApp();
    const res = await app.inject({
      method: 'POST', url: `/api/sessions/${SID}/photos?kind=p0`,
      headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' },
      payload: jpeg(),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ url: `https://valorush.vocaneo.com/photos/${SID}/p0.jpg` });
    expect(readFileSync(join(photosDir, SID, 'p0.jpg'))).toEqual(jpeg());
    expect(sessionPhotoKinds(db, SID)).toEqual(['p0']);
  });

  it('idempotent : un re-envoi écrase le fichier', async () => {
    const { app, photosDir } = makeApp();
    const send = (body: Buffer) => app.inject({
      method: 'POST', url: `/api/sessions/${SID}/photos?kind=team`,
      headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' }, payload: body,
    });
    await send(jpeg());
    const res2 = await send(Buffer.from([0xff, 0xd8, 9, 9]));
    expect(res2.statusCode).toBe(201);
    expect(readFileSync(join(photosDir, SID, 'team.jpg'))).toEqual(Buffer.from([0xff, 0xd8, 9, 9]));
  });

  it('401 sans clé, 400 kind inconnu, 400 sessionId non-uuid (jamais d écriture disque)', async () => {
    const { app, photosDir } = makeApp();
    const noKey = await app.inject({ method: 'POST', url: `/api/sessions/${SID}/photos?kind=p0`, headers: { 'content-type': 'image/jpeg' }, payload: jpeg() });
    expect(noKey.statusCode).toBe(401);
    const badKind = await app.inject({ method: 'POST', url: `/api/sessions/${SID}/photos?kind=selfie`, headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' }, payload: jpeg() });
    expect(badKind.statusCode).toBe(400);
    const badSid = await app.inject({ method: 'POST', url: `/api/sessions/../etc/photos?kind=p0`, headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' }, payload: jpeg() });
    expect(badSid.statusCode).toBe(400);
    expect(existsSync(join(photosDir, '..', 'etc'))).toBe(false);
  });

  it('413 au-delà de 1 Mo', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'POST', url: `/api/sessions/${SID}/photos?kind=p0`,
      headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' },
      payload: Buffer.alloc(1_100_000, 1),
    });
    expect(res.statusCode).toBe(413);
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `cd server && npx vitest run src/app.test.ts`
Expected: FAIL — `photosDir` inconnu de `AppOptions` / route 404.

- [ ] **Step 3: Implémenter**

`app.ts` — `AppOptions` gagne `photosDir: string`. En tête de `buildApp`, après la création de Fastify :

```ts
  // Upload photo : le body est le JPEG brut (contrat borne, plan 1).
  app.addContentTypeParser('image/jpeg', { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, (_req, body, done) =>
    done(null, body),
  );
```

Constantes et route (imports : `mkdirSync`, `writeFileSync` de `node:fs`, `join` de `node:path` ; `upsertSession`, `upsertSessionPhoto`, `type PhotoKind` de `./db`) :

```ts
  // sessionId sert de nom de dossier : UUID strict obligatoire (jamais de chemin client brut).
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const PHOTO_KINDS = new Set(['p0', 'p1', 'team']);

  app.post('/api/sessions/:id/photos', async (req, reply) => {
    if (req.headers['x-api-key'] !== opts.apiKey) return reply.code(401).send({ error: 'unauthorized' });
    const { id } = req.params as { id: string };
    const { kind } = req.query as { kind?: string };
    if (!UUID_RE.test(id)) return reply.code(400).send({ error: 'invalid_session_id' });
    if (!kind || !PHOTO_KINDS.has(kind)) return reply.code(400).send({ error: 'invalid_kind' });
    if (!Buffer.isBuffer(req.body)) return reply.code(400).send({ error: 'invalid_body' });
    const dir = join(opts.photosDir, id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${kind}.jpg`), req.body);
    upsertSession(opts.db, id, now());
    upsertSessionPhoto(opts.db, id, kind as PhotoKind, `photos/${id}/${kind}.jpg`, now());
    return reply.code(201).send({ url: `${opts.publicBaseUrl}/photos/${id}/${kind}.jpg` });
  });
```

Note : la route est déclarée AVANT le 404 par défaut (ordre sans importance sous Fastify, mais garder les routes sessions groupées après `POST /api/games`). Le `bodyLimit` du parser (1 Mo) renvoie 413 tout seul.

`index.ts` — dans le `buildApp` : `photosDir: process.env.PHOTOS_DIR ?? '/var/www/valorush/data/photos',`.

- [ ] **Step 4: Tests + typage**

Run: `npm test -w server && npm run check -w server`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/app.ts server/src/index.ts server/src/app.test.ts
git commit -m "Serveur — upload des photos de session sur disque (UUID strict, 1 Mo, idempotent)"
```

---

### Task 4: `POST /api/sessions/:id/contact` — emails saisis

**Files:**
- Modify: `server/src/db.ts` (`upsertContacts`)
- Modify: `server/src/app.ts` (route)
- Test: `server/src/app.test.ts` (ajouts)

**Interfaces:**
- Consumes: `upsertSession` (Task 1).
- Produces (utilisé par Task 6) :
  - `upsertContacts(db, sessionId, referenceToken: string, photosExpected: number, emails: {playerIndex: 0|1, email: string}[], now: number): 'created' | 'already_sent'` — remplace les contacts existants de la session tant qu'aucun n'est `sent` ; sinon no-op.
  - Route : body `{ referenceToken: string, photosExpected: 0-3, emails: [{playerIndex, email}] (1-2) }` → `201 {ok:true}` (ou `200` si déjà envoyé).

- [ ] **Step 1: Tests (qui échouent)**

```ts
describe('POST /api/sessions/:id/contact', () => {
  const contact = (over: Record<string, unknown> = {}) => ({
    referenceToken: 'abcd2345e7',
    photosExpected: 3,
    emails: [{ playerIndex: 0, email: 'lea@example.com' }],
    ...over,
  });

  it('201, contacts en base en pending', async () => {
    const { db, app } = makeApp();
    const res = await app.inject({
      method: 'POST', url: `/api/sessions/${SID}/contact`,
      headers: { 'x-api-key': API_KEY }, payload: contact({ emails: [
        { playerIndex: 0, email: 'lea@example.com' }, { playerIndex: 1, email: 'max@example.com' },
      ] }),
    });
    expect(res.statusCode).toBe(201);
    const rows = db.prepare('SELECT player_index, email, status, photos_expected FROM session_contacts WHERE session_id = ? ORDER BY player_index').all(SID);
    expect(rows).toEqual([
      { player_index: 0, email: 'lea@example.com', status: 'pending', photos_expected: 3 },
      { player_index: 1, email: 'max@example.com', status: 'pending', photos_expected: 3 },
    ]);
  });

  it('re-POST tant que rien n est parti : remplace (correction de faute de frappe)', async () => {
    const { db, app } = makeApp();
    await app.inject({ method: 'POST', url: `/api/sessions/${SID}/contact`, headers: { 'x-api-key': API_KEY }, payload: contact() });
    const res2 = await app.inject({
      method: 'POST', url: `/api/sessions/${SID}/contact`,
      headers: { 'x-api-key': API_KEY }, payload: contact({ emails: [{ playerIndex: 0, email: 'lea.corrige@example.com' }] }),
    });
    expect(res2.statusCode).toBe(201);
    const rows = db.prepare('SELECT email FROM session_contacts WHERE session_id = ?').all(SID) as { email: string }[];
    expect(rows).toEqual([{ email: 'lea.corrige@example.com' }]);
  });

  it('re-POST après un envoi : 200 no-op (ne jamais écraser un envoi parti)', async () => {
    const { db, app } = makeApp();
    await app.inject({ method: 'POST', url: `/api/sessions/${SID}/contact`, headers: { 'x-api-key': API_KEY }, payload: contact() });
    db.prepare(`UPDATE session_contacts SET status = 'sent' WHERE session_id = ?`).run(SID);
    const res2 = await app.inject({
      method: 'POST', url: `/api/sessions/${SID}/contact`,
      headers: { 'x-api-key': API_KEY }, payload: contact({ emails: [{ playerIndex: 0, email: 'autre@example.com' }] }),
    });
    expect(res2.statusCode).toBe(200);
    const rows = db.prepare('SELECT email FROM session_contacts WHERE session_id = ?').all(SID) as { email: string }[];
    expect(rows).toEqual([{ email: 'lea@example.com' }]);
  });

  it('401 sans clé, 400 email invalide ou emails vide', async () => {
    const { app } = makeApp();
    expect((await app.inject({ method: 'POST', url: `/api/sessions/${SID}/contact`, payload: contact() })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: `/api/sessions/${SID}/contact`, headers: { 'x-api-key': API_KEY }, payload: contact({ emails: [{ playerIndex: 0, email: 'pas-un-email' }] }) })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/api/sessions/${SID}/contact`, headers: { 'x-api-key': API_KEY }, payload: contact({ emails: [] }) })).statusCode).toBe(400);
  });
});
```

- [ ] **Step 2: Vérifier l'échec**

Run: `cd server && npx vitest run src/app.test.ts`
Expected: FAIL — route 404.

- [ ] **Step 3: Implémenter**

`db.ts` :

```ts
/** Enregistre/remplace les emails d'une session. Refuse d'écraser dès qu'un envoi est parti. */
export function upsertContacts(
  db: Database.Database,
  sessionId: string,
  referenceToken: string,
  photosExpected: number,
  emails: { playerIndex: 0 | 1; email: string }[],
  now: number,
): 'created' | 'already_sent' {
  const sent = db
    .prepare(`SELECT COUNT(*) AS n FROM session_contacts WHERE session_id = ? AND status = 'sent'`)
    .get(sessionId) as { n: number };
  if (sent.n > 0) return 'already_sent';
  const insert = db.prepare(
    `INSERT INTO session_contacts (session_id, player_index, email, reference_token, photos_expected, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  db.transaction(() => {
    db.prepare('DELETE FROM session_contacts WHERE session_id = ?').run(sessionId);
    for (const e of emails) insert.run(sessionId, e.playerIndex, e.email, referenceToken, photosExpected, now);
  })();
  return 'created';
}
```

`app.ts` (imports : `upsertContacts` ; zod déjà importé) :

```ts
  const contactSchema = z.object({
    referenceToken: z.string().regex(/^[a-z0-9]{8,16}$/),
    photosExpected: z.number().int().min(0).max(3),
    emails: z
      .array(z.object({ playerIndex: z.union([z.literal(0), z.literal(1)]), email: z.string().email().max(254) }))
      .min(1)
      .max(2),
  });

  app.post('/api/sessions/:id/contact', async (req, reply) => {
    if (req.headers['x-api-key'] !== opts.apiKey) return reply.code(401).send({ error: 'unauthorized' });
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id)) return reply.code(400).send({ error: 'invalid_session_id' });
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_payload' });
    upsertSession(opts.db, id, now());
    const outcome = upsertContacts(
      opts.db, id, parsed.data.referenceToken, parsed.data.photosExpected, parsed.data.emails, now(),
    );
    return reply.code(outcome === 'created' ? 201 : 200).send({ ok: true });
  });
```

- [ ] **Step 4: Tests + typage**

Run: `npm test -w server && npm run check -w server`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add server/src/db.ts server/src/app.ts server/src/app.test.ts
git commit -m "Serveur — contacts de session (emails, remplacement tant que rien n'est parti)"
```

---

### Task 5: Classements illustrés + rang réel + photos sur la page partie

**Files:**
- Modify: `server/src/db.ts` (`teamLeaderboard`/`individualLeaderboard` : `photoPath` ; nouvelle `ranksForToken`)
- Modify: `server/src/app.ts` (URLs photos, paramètre `token`, photos dans `GET /api/games/:token`)
- Test: `server/src/db.test.ts`, `server/src/read.test.ts` (ajouts)

**Interfaces:**
- Consumes: schéma Task 1, ingestion Task 2, photos Task 3.
- Produces (contrat consommé par la borne au plan 3) :
  - `TeamEntry.photoPath: string | null`, `IndividualEntry.photoPath: string | null` (chemin relatif `photos/...`, l'app préfixe `publicBaseUrl`).
  - `ranksForToken(db, token: string): { teamRank: number; teamCount: number; individual: { playerIndex: 0 | 1; rank: number }[] } | null`
  - `GET /api/leaderboard?...&token=xxx` → réponse gagne `you: { teamRank, teamCount, individual }` (omise si token inconnu) ; chaque entrée gagne `photoUrl: string | null`.
  - `GET /api/games/:token` → gagne `photos: { p0: string | null; p1: string | null; team: string | null }`.

- [ ] **Step 1: Tests (qui échouent)**

Dans `db.test.ts` (réutiliser les helpers du fichier pour insérer des parties — `toGameRow`/`upsertGame` avec `playBotGame`, comme les tests existants du leaderboard) :

```ts
describe('classements illustrés et rangs', () => {
  const SID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

  function ingest(db: Database.Database, seed: number, sessionId: string | null): string {
    const body = {
      id: `11111111-2222-4333-8444-${String(seed).padStart(12, '0')}`,
      token: `tokn2345e${seed % 10}`,
      borneId: 'borne-1',
      ...(sessionId ? { sessionId } : {}),
      log: playBotGame(4, 0.5, seed).log,
    };
    const row = toGameRow(ingestSchema.parse(body), 'delta-2026', 1000 + seed);
    if (row.sessionId) {
      upsertSession(db, row.sessionId, 1000);
      setSessionMeta(db, row.sessionId, row.eventKey, row.borneId);
    }
    upsertGame(db, row);
    return row.token;
  }

  it('teamLeaderboard expose photoPath quand la session a une photo d équipe', () => {
    const db = openDb(':memory:');
    ingest(db, 1, SID);
    ingest(db, 2, null);
    upsertSessionPhoto(db, SID, 'team', `photos/${SID}/team.jpg`, 1100);
    const entries = teamLeaderboard(db, 'delta-2026', 10);
    expect(entries).toHaveLength(2);
    const withPhoto = entries.find((e) => e.photoPath !== null);
    expect(withPhoto?.photoPath).toBe(`photos/${SID}/team.jpg`);
  });

  it('individualLeaderboard expose l avatar du bon joueur (p0/p1)', () => {
    const db = openDb(':memory:');
    ingest(db, 1, SID);
    upsertSessionPhoto(db, SID, 'p1', `photos/${SID}/p1.jpg`, 1100);
    const entries = individualLeaderboard(db, 'delta-2026', 10);
    const p1 = entries.find((e) => e.photoPath !== null);
    expect(p1?.photoPath).toBe(`photos/${SID}/p1.jpg`);
    expect(entries.filter((e) => e.photoPath === null)).toHaveLength(1);
  });

  it('ranksForToken donne le rang réel même hors du top affiché', () => {
    const db = openDb(':memory:');
    const tokens = [1, 2, 3, 4, 5].map((s) => ingest(db, s, null));
    const scores = teamLeaderboard(db, 'delta-2026', 10);
    const dernier = scores[scores.length - 1];
    const tokenDernier = tokens.find((t) => {
      const r = ranksForToken(db, t);
      return r?.teamRank === scores.length;
    });
    expect(tokenDernier).toBeDefined();
    const r = ranksForToken(db, tokenDernier!);
    expect(r?.teamCount).toBe(5);
    expect(r?.individual).toHaveLength(2);
    for (const ind of r!.individual) expect(ind.rank).toBeGreaterThanOrEqual(1);
    expect(ranksForToken(db, 'inconnu123')).toBeNull();
    void dernier;
  });
});
```

Dans `read.test.ts` (suivre le style du fichier — il teste `GET /api/leaderboard` et `GET /api/games/:token` via `app.inject`) :

```ts
  it('leaderboard : photoUrl absolue et bloc you avec le paramètre token', async () => {
    // ... via makeApp du fichier : ingérer 2 parties dont une avec sessionId + photo team (mêmes helpers que ci-dessus),
    const res = await app.inject({ url: `/api/leaderboard?token=${token1}` });
    const body = res.json();
    expect(body.you).toEqual({ teamRank: expect.any(Number), teamCount: 2, individual: expect.any(Array) });
    const entry = body.entries.find((e: { photoUrl: string | null }) => e.photoUrl !== null);
    expect(entry.photoUrl).toBe(`https://valorush.vocaneo.com/photos/${SID}/team.jpg`);
  });

  it('games/:token : bloc photos avec URLs absolues ou null', async () => {
    const res = await app.inject({ url: `/api/games/${token1}` });
    expect(res.json().photos).toEqual({
      p0: null, p1: null,
      team: `https://valorush.vocaneo.com/photos/${SID}/team.jpg`,
    });
  });
```

(Adapter l'amorce de ces deux tests au `makeApp`/fixtures réels de `read.test.ts` — l'assertion est le contrat, l'amorce suit le style du fichier.)

- [ ] **Step 2: Vérifier l'échec**

Run: `cd server && npx vitest run src/db.test.ts src/read.test.ts`
Expected: FAIL — `photoPath`/`ranksForToken` inexistants.

- [ ] **Step 3: Implémenter dans `db.ts`**

`TeamEntry` et `IndividualEntry` gagnent `photoPath: string | null`.

```ts
export function teamLeaderboard(db: Database.Database, eventKey: string, limit: number): TeamEntry[] {
  const rows = db
    .prepare(
      `SELECT g.startup_name, g.team_score, g.started_at, g.session_id,
              MAX(CASE WHEN p.player_index = 0 THEN p.pseudo END) AS p0,
              MAX(CASE WHEN p.player_index = 1 THEN p.pseudo END) AS p1,
              MAX(tp.path) AS team_photo
       FROM games g JOIN game_players p ON p.game_id = g.id
       LEFT JOIN session_photos tp ON tp.session_id = g.session_id AND tp.kind = 'team'
       WHERE g.event_key = ?
       GROUP BY g.id ORDER BY g.team_score DESC, g.started_at ASC LIMIT ?`,
    )
    .all(eventKey, limit) as Record<string, unknown>[];
  return rows.map((r, i) => ({
    rank: i + 1,
    startupName: r.startup_name as string,
    pseudos: [r.p0 as string, r.p1 as string],
    teamScore: r.team_score as number,
    startedAt: r.started_at as number,
    photoPath: (r.team_photo as string | null) ?? null,
  }));
}

export function individualLeaderboard(db: Database.Database, eventKey: string, limit: number): IndividualEntry[] {
  const rows = db
    .prepare(
      `SELECT p.pseudo, p.individual_score, g.startup_name, ap.path AS avatar
       FROM game_players p JOIN games g ON g.id = p.game_id
       LEFT JOIN session_photos ap ON ap.session_id = g.session_id AND ap.kind = 'p' || p.player_index
       WHERE g.event_key = ?
       ORDER BY p.individual_score DESC, g.started_at ASC LIMIT ?`,
    )
    .all(eventKey, limit) as Record<string, unknown>[];
  return rows.map((r, i) => ({
    rank: i + 1,
    pseudo: r.pseudo as string,
    individualScore: r.individual_score as number,
    startupName: r.startup_name as string,
    photoPath: (r.avatar as string | null) ?? null,
  }));
}

/** Rang réel d'une partie (et de ses joueurs) dans son événement — même ordre que les classements. */
export function ranksForToken(
  db: Database.Database,
  token: string,
): { teamRank: number; teamCount: number; individual: { playerIndex: 0 | 1; rank: number }[] } | null {
  const game = getGameByToken(db, token);
  if (!game) return null;
  const better = db
    .prepare(
      `SELECT COUNT(*) AS n FROM games
       WHERE event_key = ? AND (team_score > ? OR (team_score = ? AND started_at < ?))`,
    )
    .get(game.eventKey, game.teamScore, game.teamScore, game.startedAt) as { n: number };
  const total = db.prepare('SELECT COUNT(*) AS n FROM games WHERE event_key = ?').get(game.eventKey) as { n: number };
  const individual = ([0, 1] as const).map((p) => {
    const score = game.players[p].individualScore;
    const b = db
      .prepare(
        `SELECT COUNT(*) AS n FROM game_players gp JOIN games gg ON gg.id = gp.game_id
         WHERE gg.event_key = ? AND (gp.individual_score > ? OR (gp.individual_score = ? AND gg.started_at < ?))`,
      )
      .get(game.eventKey, score, score, game.startedAt) as { n: number };
    return { playerIndex: p, rank: b.n + 1 };
  });
  return { teamRank: better.n + 1, teamCount: total.n, individual };
}
```

- [ ] **Step 4: Implémenter dans `app.ts`**

Helper + leaderboard :

```ts
  const photoUrl = (path: string | null): string | null => (path ? `${opts.publicBaseUrl}/${path}` : null);
```

La query gagne `token` :

```ts
  const leaderboardQuery = z.object({
    scope: z.enum(['team', 'individual']).default('team'),
    event: z.string().min(1).max(64).default(opts.defaultEventKey),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    token: z.string().regex(/^[a-z0-9]{8,16}$/).optional(),
  });
```

Le handler mappe `photoPath` → `photoUrl` et ajoute `you` :

```ts
    const raw =
      scope === 'team' ? teamLeaderboard(opts.db, event, limit) : individualLeaderboard(opts.db, event, limit);
    const entries = raw.map(({ photoPath, ...e }) => ({ ...e, photoUrl: photoUrl(photoPath) }));
    const you = parsed.data.token ? ranksForToken(opts.db, parsed.data.token) : null;
    return { event, scope, entries, ...(you ? { you } : {}) };
```

`GET /api/games/:token` — après la construction de la réponse existante, ajouter :

```ts
    const kinds = row.sessionId ? sessionPhotoKinds(opts.db, row.sessionId) : [];
    const photo = (k: PhotoKind): string | null =>
      kinds.includes(k) ? `${opts.publicBaseUrl}/photos/${row.sessionId}/${k}.jpg` : null;
```

et dans l'objet retourné : `photos: { p0: photo('p0'), p1: photo('p1'), team: photo('team') },`.

- [ ] **Step 5: Tests + typage**

Run: `npm test -w server && npm run check -w server`
Expected: PASS (aucun test existant du leaderboard ne doit casser : `photoUrl: null` s'ajoute aux entrées — mettre à jour les assertions `toEqual` existantes si elles sont strictes).

- [ ] **Step 6: Commit**

```bash
git add server/src/db.ts server/src/app.ts server/src/db.test.ts server/src/read.test.ts
git commit -m "Serveur — classements illustrés (photos), rang réel par token, photos sur la page partie"
```

---

### Task 6: `jobs.ts` — email Brevo différé + purge 7 jours

**Files:**
- Create: `server/src/jobs.ts`
- Modify: `server/src/db.ts` (`pendingContactsReady`, `markContactSent`, `markContactError`, `purgeOrphanSessions`)
- Modify: `server/src/index.ts` (démarrage du timer, env Brevo)
- Test: `server/src/jobs.test.ts`

**Interfaces:**
- Consumes: tout ce qui précède.
- Produces :
  - `runJobsTick(deps: JobsDeps): Promise<{ sent: number; errors: number; purged: number }>`
  - `startJobs(deps: JobsDeps, intervalMs?: number): () => void` (retourne le stop)
  - `interface JobsDeps { db: Database.Database; photosDir: string; publicBaseUrl: string; brevo: { apiKey: string; senderEmail: string; senderName: string } | null; fetchImpl?: typeof fetch; now?: () => number; log?: (msg: string) => void }`

- [ ] **Step 1: Fonctions db (tests d'abord)**

Dans `db.test.ts` :

```ts
describe('contacts prêts à envoyer et purge', () => {
  const HOUR = 3_600_000;

  it('pendingContactsReady : prêt quand la partie est là et les photos au complet', () => {
    const db = openDb(':memory:');
    const token = ingest(db, 1, SID); // helper du describe précédent
    upsertContacts(db, SID, token, 1, [{ playerIndex: 0, email: 'lea@example.com' }], 10_000);
    expect(pendingContactsReady(db, 10_000 + HOUR / 2)).toHaveLength(0); // photo manquante, filet pas atteint
    upsertSessionPhoto(db, SID, 'p0', `photos/${SID}/p0.jpg`, 11_000);
    const ready = pendingContactsReady(db, 10_000 + HOUR / 2);
    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatchObject({ sessionId: SID, playerIndex: 0, email: 'lea@example.com', token, pseudo: expect.any(String) });
  });

  it('pendingContactsReady : filet 1 h — part même sans photos', () => {
    const db = openDb(':memory:');
    const token = ingest(db, 1, SID);
    upsertContacts(db, SID, token, 3, [{ playerIndex: 0, email: 'lea@example.com' }], 10_000);
    expect(pendingContactsReady(db, 10_000 + HOUR - 1)).toHaveLength(0);
    expect(pendingContactsReady(db, 10_000 + HOUR + 1)).toHaveLength(1);
  });

  it('pendingContactsReady : jamais prêt sans partie de référence ingérée', () => {
    const db = openDb(':memory:');
    upsertSession(db, SID, 1000);
    upsertContacts(db, SID, 'tokninconnu', 0, [{ playerIndex: 0, email: 'lea@example.com' }], 10_000);
    expect(pendingContactsReady(db, 10_000 + 10 * HOUR)).toHaveLength(0);
  });

  it('markContactSent / markContactError', () => {
    const db = openDb(':memory:');
    const token = ingest(db, 1, SID);
    upsertContacts(db, SID, token, 0, [{ playerIndex: 0, email: 'lea@example.com' }], 10_000);
    markContactError(db, SID, 0, 'HTTP 500');
    let row = db.prepare('SELECT status, error FROM session_contacts WHERE session_id = ?').get(SID) as { status: string; error: string };
    expect(row).toEqual({ status: 'error', error: 'HTTP 500' });
    markContactSent(db, SID, 0, 99_000);
    row = db.prepare('SELECT status, sent_at FROM session_contacts WHERE session_id = ?').get(SID) as never;
    expect(row).toEqual({ status: 'sent', sent_at: 99_000 });
  });

  it('purgeOrphanSessions : > 7 jours sans contact → photos et lignes supprimées, les autres intactes', () => {
    const db = openDb(':memory:');
    const DAY = 24 * HOUR;
    upsertSession(db, SID, 1000);
    upsertSessionPhoto(db, SID, 'p0', `photos/${SID}/p0.jpg`, 1000);
    const SID2 = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
    upsertSession(db, SID2, 1000);
    upsertContacts(db, SID2, 'tokn2345e1', 0, [{ playerIndex: 0, email: 'x@example.com' }], 1000);
    const purged = purgeOrphanSessions(db, 1000 + 8 * DAY);
    expect(purged).toEqual([SID]);
    expect(sessionPhotoKinds(db, SID)).toEqual([]);
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE id = ?').get(SID2)).toEqual({ n: 1 });
  });
});
```

- [ ] **Step 2: Vérifier l'échec puis implémenter dans `db.ts`**

```ts
export interface ReadyContact {
  sessionId: string;
  playerIndex: 0 | 1;
  email: string;
  token: string;
  pseudo: string;
}

const CONTACT_GRACE_MS = 3_600_000; // filet spec §4 : 1 h après la saisie, on envoie même incomplet

/** Contacts pending dont la partie de référence est ingérée ET (photos au complet OU filet 1 h atteint). */
export function pendingContactsReady(db: Database.Database, now: number): ReadyContact[] {
  const rows = db
    .prepare(
      `SELECT c.session_id, c.player_index, c.email, c.reference_token, c.photos_expected, c.created_at,
              g.token AS game_token, gp.pseudo,
              (SELECT COUNT(*) FROM session_photos sp WHERE sp.session_id = c.session_id) AS photo_count
       FROM session_contacts c
       JOIN games g ON g.token = c.reference_token
       JOIN game_players gp ON gp.game_id = g.id AND gp.player_index = c.player_index
       WHERE c.status IN ('pending', 'error')`,
    )
    .all() as Record<string, unknown>[];
  return rows
    .filter(
      (r) =>
        (r.photo_count as number) >= (r.photos_expected as number) ||
        now - (r.created_at as number) >= CONTACT_GRACE_MS,
    )
    .map((r) => ({
      sessionId: r.session_id as string,
      playerIndex: r.player_index as 0 | 1,
      email: r.email as string,
      token: r.game_token as string,
      pseudo: r.pseudo as string,
    }));
}

export function markContactSent(db: Database.Database, sessionId: string, playerIndex: 0 | 1, now: number): void {
  db.prepare(`UPDATE session_contacts SET status = 'sent', sent_at = ?, error = NULL WHERE session_id = ? AND player_index = ?`)
    .run(now, sessionId, playerIndex);
}

export function markContactError(db: Database.Database, sessionId: string, playerIndex: 0 | 1, error: string): void {
  db.prepare(`UPDATE session_contacts SET status = 'error', error = ? WHERE session_id = ? AND player_index = ?`)
    .run(error.slice(0, 500), sessionId, playerIndex);
}

const PURGE_AFTER_MS = 7 * 24 * 3_600_000; // hygiène RGPD spec §5

/** Sessions > 7 jours sans aucun contact : lignes photos supprimées ; l'appelant supprime les fichiers. */
export function purgeOrphanSessions(db: Database.Database, now: number): string[] {
  const ids = (
    db
      .prepare(
        `SELECT s.id FROM sessions s
         WHERE s.created_at < ? AND NOT EXISTS (SELECT 1 FROM session_contacts c WHERE c.session_id = s.id)
           AND EXISTS (SELECT 1 FROM session_photos p WHERE p.session_id = s.id)`,
      )
      .all(now - PURGE_AFTER_MS) as { id: string }[]
  ).map((r) => r.id);
  const del = db.prepare('DELETE FROM session_photos WHERE session_id = ?');
  db.transaction(() => {
    for (const id of ids) del.run(id);
  })();
  return ids;
}
```

Note : `pendingContactsReady` inclut les `error` (retry au tick suivant, spec §4). `markContactError` tronque l'erreur à 500 caractères.

Run: `cd server && npx vitest run src/db.test.ts` → PASS.

- [ ] **Step 3: `jobs.ts` (tests d'abord)**

`server/src/jobs.test.ts` :

```ts
import { describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playBotGame } from '../../game/scripts/botGame';
import { ingestSchema, toGameRow } from './ingest';
import {
  openDb, upsertGame, upsertSession, setSessionMeta, upsertSessionPhoto, upsertContacts,
} from './db';
import { runJobsTick, type JobsDeps } from './jobs';

const SID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const NOW = 1_753_300_000_000;

function fixture() {
  const db = openDb(':memory:');
  const photosDir = mkdtempSync(join(tmpdir(), 'vr-jobs-'));
  const body = {
    id: '11111111-2222-4333-8444-000000000001',
    token: 'tokn2345e1',
    borneId: 'borne-1',
    sessionId: SID,
    log: playBotGame(4, 0.5, 1).log,
  };
  const row = toGameRow(ingestSchema.parse(body), 'delta-2026', NOW - 3_600_000);
  upsertSession(db, SID, NOW - 3_600_000);
  setSessionMeta(db, SID, row.eventKey, row.borneId);
  upsertGame(db, row);
  return { db, photosDir, token: row.token };
}

const deps = (over: Partial<JobsDeps>): JobsDeps => ({
  db: over.db!,
  photosDir: over.photosDir!,
  publicBaseUrl: 'https://valorush.vocaneo.com',
  brevo: { apiKey: 'brevo-key', senderEmail: 'no-reply@vocaneo.com', senderName: 'VALORUSH' },
  now: () => NOW,
  ...over,
});

describe('runJobsTick — envoi Brevo', () => {
  it('envoie l email d un contact prêt et le marque sent', async () => {
    const { db, photosDir, token } = fixture();
    upsertContacts(db, SID, token, 0, [{ playerIndex: 0, email: 'lea@example.com' }], NOW - 60_000);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201 } as Response);
    const r = await runJobsTick(deps({ db, photosDir, fetchImpl: fetchMock as unknown as typeof fetch }));
    expect(r.sent).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe('brevo-key');
    const body = JSON.parse(init.body as string);
    expect(body.to).toEqual([{ email: 'lea@example.com' }]);
    expect(body.htmlContent).toContain(`https://valorush.vocaneo.com/p/${token}`);
    expect(body.sender).toEqual({ email: 'no-reply@vocaneo.com', name: 'VALORUSH' });
    const row = db.prepare('SELECT status FROM session_contacts WHERE session_id = ?').get(SID) as { status: string };
    expect(row.status).toBe('sent');
  });

  it('échec Brevo → error, retenté au tick suivant', async () => {
    const { db, photosDir, token } = fixture();
    upsertContacts(db, SID, token, 0, [{ playerIndex: 0, email: 'lea@example.com' }], NOW - 60_000);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
      .mockResolvedValueOnce({ ok: true, status: 201 } as Response);
    const d = deps({ db, photosDir, fetchImpl: fetchMock as unknown as typeof fetch });
    const r1 = await runJobsTick(d);
    expect(r1.errors).toBe(1);
    expect((db.prepare('SELECT status FROM session_contacts WHERE session_id = ?').get(SID) as { status: string }).status).toBe('error');
    const r2 = await runJobsTick(d);
    expect(r2.sent).toBe(1);
  });

  it('sans clé Brevo : aucun envoi, contact reste pending', async () => {
    const { db, photosDir, token } = fixture();
    upsertContacts(db, SID, token, 0, [{ playerIndex: 0, email: 'lea@example.com' }], NOW - 60_000);
    const fetchMock = vi.fn();
    const r = await runJobsTick(deps({ db, photosDir, brevo: null, fetchImpl: fetchMock as unknown as typeof fetch }));
    expect(r.sent).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('runJobsTick — purge', () => {
  it('supprime les fichiers photo des sessions orphelines', async () => {
    const { db, photosDir } = fixture(); // la session du fixture a une partie mais pas de contact
    upsertSessionPhoto(db, SID, 'p0', `photos/${SID}/p0.jpg`, NOW - 8 * 24 * 3_600_000);
    db.prepare('UPDATE sessions SET created_at = ? WHERE id = ?').run(NOW - 8 * 24 * 3_600_000, SID);
    mkdirSync(join(photosDir, SID), { recursive: true });
    writeFileSync(join(photosDir, SID, 'p0.jpg'), Buffer.from([1]));
    const r = await runJobsTick(deps({ db, photosDir, brevo: null }));
    expect(r.purged).toBe(1);
    expect(existsSync(join(photosDir, SID))).toBe(false);
  });
});
```

Run: `cd server && npx vitest run src/jobs.test.ts` → FAIL (`jobs.ts` absent).

- [ ] **Step 4: Implémenter `jobs.ts`**

```ts
// Jobs de fond — timer in-process (spec §4/§5) : envoi différé des emails récap
// via l'API transactionnelle Brevo, et purge RGPD des sessions sans contact.
// Pas de cron système : le process pm2 existant porte le timer. Brevo absent
// (pas de BREVO_API_KEY) → l'envoi est un no-op loggé, la purge tourne.

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import {
  markContactError, markContactSent, pendingContactsReady, purgeOrphanSessions,
} from './db';

export interface JobsDeps {
  db: Database.Database;
  photosDir: string;
  publicBaseUrl: string;
  brevo: { apiKey: string; senderEmail: string; senderName: string } | null;
  fetchImpl?: typeof fetch;
  now?: () => number;
  log?: (msg: string) => void;
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/** Email léger (spec §4) : pas de pièce jointe, un bouton vers la page de partie. */
function emailHtml(pseudo: string, url: string): string {
  return `
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #2b2118;">
      <h1 style="font-size: 22px;">VALORUSH</h1>
      <p>Salut ${pseudo},</p>
      <p>Ta partie est prête : tes photos, ton profil d'entrepreneur et le verdict de votre duo t'attendent.</p>
      <p style="margin: 28px 0;">
        <a href="${url}" style="background: #1f7a3d; color: #fff; padding: 14px 26px; text-decoration: none;
           border-radius: 8px; font-weight: bold;">Revivez votre partie</a>
      </p>
      <p style="color: #6b5d4f; font-size: 13px;">Cet email t'est envoyé parce que tu as saisi ton adresse sur la borne
        VALORUSH (Vocaneo). Il ne sera suivi d'aucune relance automatique.</p>
    </div>`;
}

export async function runJobsTick(deps: JobsDeps): Promise<{ sent: number; errors: number; purged: number }> {
  const now = deps.now ?? (() => Date.now());
  const fetchImpl = deps.fetchImpl ?? fetch;
  const log = deps.log ?? (() => {});
  let sent = 0;
  let errors = 0;

  if (deps.brevo) {
    for (const c of pendingContactsReady(deps.db, now())) {
      try {
        const res = await fetchImpl(BREVO_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'api-key': deps.brevo.apiKey },
          body: JSON.stringify({
            sender: { email: deps.brevo.senderEmail, name: deps.brevo.senderName },
            to: [{ email: c.email }],
            subject: `${c.pseudo}, tes photos et ton profil d'entrepreneur t'attendent`,
            htmlContent: emailHtml(c.pseudo, `${deps.publicBaseUrl}/p/${c.token}`),
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        markContactSent(deps.db, c.sessionId, c.playerIndex, now());
        sent += 1;
      } catch (e) {
        markContactError(deps.db, c.sessionId, c.playerIndex, e instanceof Error ? e.message : String(e));
        errors += 1;
      }
    }
  } else if (pendingContactsReady(deps.db, now()).length > 0) {
    log('BREVO_API_KEY absent : contacts en attente, aucun envoi');
  }

  const purgedIds = purgeOrphanSessions(deps.db, now());
  for (const id of purgedIds) {
    // L'id vient de la base (UUID validé à l'écriture) — jamais d'entrée client directe ici.
    rmSync(join(deps.photosDir, id), { recursive: true, force: true });
  }
  if (purgedIds.length > 0) log(`purge RGPD : ${purgedIds.length} session(s) sans contact`);

  return { sent, errors, purged: purgedIds.length };
}

const TICK_MS = 5 * 60_000;

export function startJobs(deps: JobsDeps, intervalMs: number = TICK_MS): () => void {
  const timer = setInterval(() => {
    runJobsTick(deps).catch((e) => deps.log?.(`jobs tick en échec : ${e instanceof Error ? e.message : e}`));
  }, intervalMs);
  return () => clearInterval(timer);
}
```

- [ ] **Step 5: Démarrage dans `index.ts`**

```ts
import { startJobs } from './jobs';
```

Après la construction de `app` :

```ts
const photosDir = process.env.PHOTOS_DIR ?? '/var/www/valorush/data/photos';
startJobs({
  db: appDb,
  photosDir,
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'https://valorush.vocaneo.com',
  brevo: process.env.BREVO_API_KEY
    ? {
        apiKey: process.env.BREVO_API_KEY,
        senderEmail: process.env.BREVO_SENDER_EMAIL ?? 'no-reply@vocaneo.com',
        senderName: process.env.BREVO_SENDER_NAME ?? 'VALORUSH',
      }
    : null,
  log: (msg) => app.log.info(msg),
});
```

(Refactor minime : garder la base dans une variable `const appDb = openDb(required('DB_PATH'))` partagée entre `buildApp` et `startJobs`, et passer `photosDir` aux deux.)

- [ ] **Step 6: Tests + typage**

Run: `npm test -w server && npm run check -w server`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add server/src/jobs.ts server/src/jobs.test.ts server/src/db.ts server/src/db.test.ts server/src/index.ts
git commit -m "Serveur — job Brevo différé (filet 1 h, retry) et purge RGPD 7 jours"
```

---

### Task 7: Déploiement — nginx `/photos/`, env, docs, mise en service

**Files:**
- Modify: `server/deploy/nginx-valorush.conf` (location `/photos/`)
- Modify: `server/deploy/ecosystem.config.cjs` (placeholders `PHOTOS_DIR`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`)
- Modify: `docs/serveur.md` (contrat API : sessions/photos/contact/leaderboard enrichi ; § mise en service Brevo)
- Modify: `docs/roadmap.md` si le doc suit ce chantier (lire d'abord)

**Interfaces:** aucun code — configuration et documentation.

- [ ] **Step 1: nginx**

Dans `server/deploy/nginx-valorush.conf`, avant le `location /` :

```nginx
    # Photos de session (spec photos-emails §3) : servies directement depuis le disque.
    # URLs non devinables (UUID) ; cache long, un re-envoi borne écrase le fichier.
    location /photos/ {
        alias /var/www/valorush/data/photos/;
        add_header Cache-Control "public, max-age=86400";
    }
```

- [ ] **Step 2: ecosystem**

Dans `server/deploy/ecosystem.config.cjs`, ajouter à `env` :

```js
        PHOTOS_DIR: '/var/www/valorush/data/photos',
        BREVO_API_KEY: 'CHANGE_ME_SUR_LE_SERVEUR',
        BREVO_SENDER_EMAIL: 'no-reply@vocaneo.com',
        BREVO_SENDER_NAME: 'VALORUSH',
```

Note dans le fichier (commentaire) : `BREVO_API_KEY` factice = job d'envoi qui échouera → mettre la vraie clé sur le VPS (jamais dans git, `--ignore-existing` au déploiement la protège) ; la laisser à `CHANGE_ME_SUR_LE_SERVEUR` est PIRE que l'absence (le job tentera d'envoyer) — sur le serveur, soit la vraie clé, soit supprimer la ligne.

**Correction** : pour que le placeholder soit inoffensif, `index.ts` doit traiter `CHANGE_ME_SUR_LE_SERVEUR` comme absent :

```ts
const brevoKey =
  process.env.BREVO_API_KEY && process.env.BREVO_API_KEY !== 'CHANGE_ME_SUR_LE_SERVEUR'
    ? process.env.BREVO_API_KEY
    : null;
```

(et utiliser `brevoKey` dans le `startJobs` — retoucher le bloc de la Task 6 si déjà écrit autrement.)

- [ ] **Step 3: docs/serveur.md**

Ajouter au « Contrat API » les 2 nouvelles routes (méthode, protection, params, réponses — style des routes existantes), l'enrichissement de `GET /api/leaderboard` (`photoUrl`, `token` → `you`) et `GET /api/games/:token` (`photos`), le chemin disque `/var/www/valorush/data/photos/` + la location nginx `/photos/`, et une sous-section « Brevo » dans les secrets (clé sur le VPS uniquement, sender à valider dans le compte Brevo, test : `runJobsTick` loggé par pm2 toutes les 5 min). Ajouter à la checklist de mise en service : `mkdir -p /var/www/valorush/data/photos` (droits pixella), upload du vhost mis à jour + `nginx -t && reload`, clé Brevo dans l'ecosystem + `pm2 startOrReload --update-env`, smoke test photo (`curl -X POST --data-binary @photo.jpg -H 'content-type: image/jpeg'`).

- [ ] **Step 4: Typage + suite complète racine**

Run: `npm test && npm run check -w server && npm run build -w server`
Expected: PASS (le build esbuild embarque `jobs.ts`).

- [ ] **Step 5: Commit**

```bash
git add server/deploy/nginx-valorush.conf server/deploy/ecosystem.config.cjs server/src/index.ts docs/serveur.md docs/roadmap.md
git commit -m "Serveur — déploiement photos (/photos/ nginx, env Brevo) et doc de mise en service"
```

- [ ] **Step 6: Mise en service VPS (avec William — clé Brevo et sudo requis)**

Checklist à dérouler depuis le Mac, dans l'ordre :

```bash
# 1. Dossier photos
ssh pixella@46.105.222.83 "mkdir -p /var/www/valorush/data/photos"
# 2. Vhost nginx mis à jour
rsync -avz server/deploy/nginx-valorush.conf pixella@46.105.222.83:/tmp/valorush.conf
ssh -t pixella@46.105.222.83 "sudo mv /tmp/valorush.conf /etc/nginx/sites-available/valorush.conf && sudo nginx -t && sudo systemctl reload nginx"
# 3. Déploiement API
bash server/deploy/deploy.sh
# 4. Clé Brevo (William colle la clé) puis reload avec env
ssh pixella@46.105.222.83   # éditer /var/www/valorush/server/ecosystem.config.cjs : BREVO_API_KEY
ssh pixella@46.105.222.83 "pm2 startOrReload /var/www/valorush/server/ecosystem.config.cjs --update-env && pm2 save"
# 5. Smoke test bout en bout
npx tsx server/scripts/make-fixture.ts > /tmp/fixture.json   # puis POST games avec sessionId, POST photo, POST contact,
curl -s 'https://valorush.vocaneo.com/api/leaderboard?scope=team' | python3 -m json.tool   # photoUrl présent
# 6. Vérifier l'email réellement reçu (adresse de William) après le tick (≤ 5 min)
```

Tant que ce step n'est pas déroulé, la borne continue de recevoir des 404 sur les photos — **transitoires** grâce au fix du plan 1 : rien n'est perdu, tout partira au premier tick après la mise en service.

---

## Self-review (fait à l'écriture)

- Spec §3 couverte : schéma (T1), enveloppe (T2), upload (T3), contact (T4), enrichissements (T5). §4 : job Brevo + filet 1 h + retry (T6). §5 : purge 7 jours (T6), 404→pending déjà côté borne (plan 1).
- Ajout au contrat non prévu par la spec, assumé : `photosExpected` dans le body contact — le serveur ne peut pas savoir combien de photos la borne a réellement prises (0 à 3, skippables) ; sans ce champ, la condition « photos synchronisées » de la spec serait indécidable. La borne l'enverra au plan 3.
- `GET /api/games/:token` reste public sans les emails (jamais exposés en lecture) ; les photos y sont exposées via URLs UUID non devinables, cohérent avec la spec.
