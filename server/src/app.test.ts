import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playBotGame } from '../../game/scripts/botGame';
import { buildApp } from './app';
import { getGameByToken, openDb, sessionPhotoKinds, teamLeaderboard } from './db';

const API_KEY = 'test-key';

function makeApp() {
  const db = openDb(':memory:');
  const photosDir = mkdtempSync(join(tmpdir(), 'vr-photos-'));
  const app = buildApp({
    db,
    apiKey: API_KEY,
    publicBaseUrl: 'https://valorush.vocaneo.com',
    defaultEventKey: 'delta-2026',
    photosDir,
    now: () => 1_753_300_000_000,
  });
  return { db, app, photosDir };
}

const payload = (seed = 7) => ({
  id: `11111111-2222-4333-8444-${String(seed).padStart(12, '0')}`,
  token: `abcd2345e${seed % 10}`,
  borneId: 'borne-1',
  log: playBotGame(4, 0.5, seed).log,
});

describe('POST /api/games', () => {
  it('201 + token/url, la partie est en base avec profils', async () => {
    const { db, app } = makeApp();
    const res = await app.inject({
      method: 'POST', url: '/api/games',
      headers: { 'x-api-key': API_KEY }, payload: payload(),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ token: 'abcd2345e7', url: 'https://valorush.vocaneo.com/p/abcd2345e7' });
    expect(teamLeaderboard(db, 'delta-2026', 10)).toHaveLength(1);
  });

  it('idempotent : deux POST du même id → une seule partie, 200 au second', async () => {
    const { db, app } = makeApp();
    const p = payload();
    const first = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p });
    const second = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p });
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(teamLeaderboard(db, 'delta-2026', 10)).toHaveLength(1);
  });

  it('401 sans clé d api valide', async () => {
    const { app } = makeApp();
    const res = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': 'mauvaise' }, payload: payload() });
    expect(res.statusCode).toBe(401);
  });

  it('400 sur payload malformé', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'POST', url: '/api/games',
      headers: { 'x-api-key': API_KEY }, payload: { nimporte: 'quoi' },
    });
    expect(res.statusCode).toBe(400);
  });

  it('idempotence sur l\'id : un re-POST avec un token différent garde le token d\'origine', async () => {
    const { db, app } = makeApp();
    const p = payload();
    const first = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p });
    expect(first.statusCode).toBe(201);
    const originalToken = first.json().token;

    const retry = { ...p, token: 'zzzz99999' };
    const second = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: retry });

    expect(second.statusCode).toBe(200);
    expect(second.json().token).toBe(originalToken);
    expect(teamLeaderboard(db, 'delta-2026', 10)).toHaveLength(1);
    expect(getGameByToken(db, originalToken)).not.toBeNull();
  });

  it('409 token_conflict : deux ids différents avec le même token', async () => {
    const { app } = makeApp();
    const first = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: payload(1) });
    expect(first.statusCode).toBe(201);

    const clash = { ...payload(2), token: payload(1).token };
    const second = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: clash });

    expect(second.statusCode).toBe(409);
    expect(second.json()).toEqual({ error: 'token_conflict' });
  });

  it('CORS : préflight OPTIONS répond en 2xx avec access-control-allow-origin (WebView Capacitor)', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'OPTIONS',
      url: '/api/games',
      headers: {
        origin: 'https://localhost',
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,x-api-key',
      },
    });
    expect(res.statusCode).toBeGreaterThanOrEqual(200);
    expect(res.statusCode).toBeLessThan(300);
    expect(res.headers['access-control-allow-origin']).toBeTruthy();
  });

  it('CORS : un POST cross-origin valide porte access-control-allow-origin dans la réponse', async () => {
    const { app } = makeApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/games',
      headers: { 'x-api-key': API_KEY, origin: 'https://localhost' },
      payload: payload(),
    });
    expect(res.statusCode).toBe(201);
    expect(res.headers['access-control-allow-origin']).toBeTruthy();
  });

  it('400 (pas 500) quand le log passe le schéma mais échoue à la dérivation', async () => {
    const { app } = makeApp();
    const malformedLog = {
      version: 1,
      seed: 1,
      startedAtEpochMs: 1,
      config: {},
      names: ['A', 'B'],
      events: [
        { t: 'game_start', startupName: 'X' },
        { t: 'game_over' },
      ],
    };
    const res = await app.inject({
      method: 'POST', url: '/api/games',
      headers: { 'x-api-key': API_KEY },
      payload: { id: '11111111-2222-4333-8444-000000000042', token: 'abcd23450', borneId: 'borne-1', log: malformedLog },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ error: 'invalid_log', reason: 'derivation_failed' });
  });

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

    it('re-POST sans sessionId : le session_id existant est conservé (retry borne)', async () => {
      const { db, app } = makeApp();
      const p = { ...payload(), sessionId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' };
      await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p });
      const { sessionId: _drop, ...sans } = p;
      const res2 = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: sans });
      expect(res2.statusCode).toBe(200);
      const game = db.prepare('SELECT session_id FROM games WHERE id = ?').get(p.id) as { session_id: string | null };
      expect(game.session_id).toBe('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee');
    });

    it('re-POST avec un sessionId différent : dernière écriture gagne', async () => {
      const { db, app } = makeApp();
      const p = { ...payload(), sessionId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee' };
      await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p });
      const res2 = await app.inject({
        method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY },
        payload: { ...p, sessionId: 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff' },
      });
      expect(res2.statusCode).toBe(200);
      const game = db.prepare('SELECT session_id FROM games WHERE id = ?').get(p.id) as { session_id: string | null };
      expect(game.session_id).toBe('bbbbbbbb-cccc-4ddd-8eee-ffffffffffff');
    });

    it('conflit de token (409) : aucune session fantôme committée', async () => {
      const { db, app } = makeApp();
      const p1 = payload(1);
      await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p1 });
      const p2 = { ...payload(2), token: p1.token, sessionId: 'cccccccc-dddd-4eee-8fff-000000000000' };
      const res = await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': API_KEY }, payload: p2 });
      expect(res.statusCode).toBe(409);
      expect((db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE id = ?').get('cccccccc-dddd-4eee-8fff-000000000000') as { n: number }).n).toBe(0);
    });
  });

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
      const res2 = await send(Buffer.from([0xff, 0xd8, 0xff, 9, 9]));
      expect(res2.statusCode).toBe(201);
      expect(readFileSync(join(photosDir, SID, 'team.jpg'))).toEqual(Buffer.from([0xff, 0xd8, 0xff, 9, 9]));
    });

    it('401 sans clé, 400 kind inconnu, 400 sessionId non-uuid (jamais d écriture disque)', async () => {
      const { app, photosDir } = makeApp();
      const noKey = await app.inject({ method: 'POST', url: `/api/sessions/${SID}/photos?kind=p0`, headers: { 'content-type': 'image/jpeg' }, payload: jpeg() });
      expect(noKey.statusCode).toBe(401);
      const badKind = await app.inject({ method: 'POST', url: `/api/sessions/${SID}/photos?kind=selfie`, headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' }, payload: jpeg() });
      expect(badKind.statusCode).toBe(400);
      const badSid = await app.inject({ method: 'POST', url: `/api/sessions/not-a-uuid/photos?kind=p0`, headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' }, payload: jpeg() });
      expect(badSid.statusCode).toBe(400);
      expect(existsSync(join(photosDir, 'not-a-uuid'))).toBe(false);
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

    it('400 si le body n est pas un JPEG (magic bytes) ou est vide — jamais d écriture', async () => {
      const { app, photosDir } = makeApp();
      const send = (body: Buffer) => app.inject({
        method: 'POST', url: `/api/sessions/${SID}/photos?kind=p0`,
        headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' }, payload: body,
      });
      expect((await send(Buffer.alloc(0))).statusCode).toBe(400);
      expect((await send(Buffer.from('pas un jpeg du tout'))).statusCode).toBe(400);
      expect(existsSync(join(photosDir, SID, 'p0.jpg'))).toBe(false);
    });

    it('400 sur tentative de traversal littérale ../etc — jamais d écriture', async () => {
      const { app, photosDir } = makeApp();
      const res = await app.inject({
        method: 'POST', url: '/api/sessions/../etc/photos?kind=p0',
        headers: { 'x-api-key': API_KEY, 'content-type': 'image/jpeg' }, payload: jpeg(),
      });
      // Fastify normalise le path avant routage : /api/sessions/../etc/photos → /api/etc/photos
      // Réponse 404 (route non trouvée) ou 400 selon normalisation. L'important : jamais d'écriture.
      expect([400, 404]).toContain(res.statusCode);
      expect(existsSync(join(photosDir, '..', 'etc'))).toBe(false);
    });
  });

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

    it('400 si deux emails pour le même playerIndex (jamais de 500 SQL)', async () => {
      const { app } = makeApp();
      const res = await app.inject({
        method: 'POST', url: `/api/sessions/${SID}/contact`,
        headers: { 'x-api-key': API_KEY },
        payload: {
          referenceToken: 'abcd2345e7', photosExpected: 3,
          emails: [
            { playerIndex: 0, email: 'lea@example.com' },
            { playerIndex: 0, email: 'doublon@example.com' },
          ],
        },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json()).toEqual({ error: 'invalid_payload' });
    });
  });
});
