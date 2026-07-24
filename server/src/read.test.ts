import { beforeEach, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playBotGame } from '../../game/scripts/botGame';
import { buildApp } from './app';
import { openDb, upsertSessionPhoto } from './db';

let app: FastifyInstance;

const payload = (seed: number) => ({
  id: `11111111-2222-4333-8444-${String(seed).padStart(12, '0')}`,
  token: `abcd2345e${seed % 10}`,
  borneId: 'borne-1',
  log: playBotGame(4, 0.5, seed).log,
});

beforeEach(async () => {
  const photosDir = mkdtempSync(join(tmpdir(), 'vr-photos-'));
  app = buildApp({
    db: openDb(':memory:'), apiKey: 'k',
    publicBaseUrl: 'https://valorush.vocaneo.com', defaultEventKey: 'delta-2026',
    photosDir,
  });
  for (const seed of [1, 2, 3]) {
    await app.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': 'k' }, payload: payload(seed) });
  }
});

describe('routes de lecture', () => {
  it('health', async () => {
    const res = await app.inject({ url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ ok: true });
  });

  it('leaderboard équipe par défaut, trié décroissant', async () => {
    const res = await app.inject({ url: '/api/leaderboard' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.scope).toBe('team');
    expect(body.event).toBe('delta-2026');
    expect(body.entries).toHaveLength(3);
    const scores = body.entries.map((e: { teamScore: number }) => e.teamScore);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
  });

  it('leaderboard individuel : 6 entrées (2 joueurs x 3 parties), limit respecté', async () => {
    const res = await app.inject({ url: '/api/leaderboard?scope=individual&limit=4' });
    expect(res.json().entries).toHaveLength(4);
  });

  it('scope invalide → 400', async () => {
    expect((await app.inject({ url: '/api/leaderboard?scope=zzz' })).statusCode).toBe(400);
  });

  it('partie par token : payload public sans log brut ni borne_id', async () => {
    const res = await app.inject({ url: '/api/games/abcd2345e1' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.players).toHaveLength(2);
    expect(typeof body.players[0].profile.profileKey).toBe('string');
    expect(body.players[0].profile.algoVersion).toBe('ocean-1');
    expect(typeof body.players[0].survived).toBe('boolean');
    expect(body.log).toBeUndefined();
    expect(body.borneId).toBeUndefined();
  });

  it('token inconnu → 404', async () => {
    expect((await app.inject({ url: '/api/games/zzzzzzzzz9' })).statusCode).toBe(404);
  });
});

describe('classements illustrés et rangs (photos, token)', () => {
  const SID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  let localApp: FastifyInstance;
  let localDb: ReturnType<typeof openDb>;
  let token1: string;

  beforeEach(async () => {
    const photosDir = mkdtempSync(join(tmpdir(), 'vr-photos-'));
    localDb = openDb(':memory:');
    localApp = buildApp({
      db: localDb,
      apiKey: 'k',
      publicBaseUrl: 'https://valorush.vocaneo.com',
      defaultEventKey: 'delta-2026',
      photosDir,
    });
    const body1 = { ...payload(1), sessionId: SID };
    token1 = body1.token;
    await localApp.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': 'k' }, payload: body1 });
    await localApp.inject({ method: 'POST', url: '/api/games', headers: { 'x-api-key': 'k' }, payload: payload(2) });
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
    await localApp.inject({
      method: 'POST',
      url: `/api/sessions/${SID}/photos?kind=team`,
      headers: { 'x-api-key': 'k', 'content-type': 'image/jpeg' },
      payload: jpeg,
    });
  });

  it('leaderboard : photoUrl absolue et bloc you avec le paramètre token', async () => {
    const res = await localApp.inject({ url: `/api/leaderboard?token=${token1}` });
    const body = res.json();
    expect(body.you).toEqual({ teamRank: expect.any(Number), teamCount: 2, individual: expect.any(Array) });
    const entry = body.entries.find((e: { photoUrl: string | null }) => e.photoUrl !== null);
    expect(entry.photoUrl).toBe(`https://valorush.vocaneo.com/photos/${SID}/team.jpg`);
  });

  it('leaderboard : bloc you omis (pas null) si le token est inconnu', async () => {
    const res = await localApp.inject({ url: '/api/leaderboard' });
    expect(res.json().you).toBeUndefined();
  });

  it('games/:token : bloc photos avec URLs absolues ou null', async () => {
    const res = await localApp.inject({ url: `/api/games/${token1}` });
    expect(res.json().photos).toEqual({
      p0: null,
      p1: null,
      team: `https://valorush.vocaneo.com/photos/${SID}/team.jpg`,
    });
  });

  it('games/:token : lit le chemin stocké en base, pas une convention déduite du kind', async () => {
    // path stocké volontairement hors convention (ex. migration, extension différente,
    // sous-dossier différent) : la route doit servir exactement ce chemin, jamais
    // photos/{sid}/{kind}.jpg déduit par construction de chaîne.
    upsertSessionPhoto(localDb, SID, 'p0', `photos/${SID}/p0-legacy.jpeg`, 999);
    const res = await localApp.inject({ url: `/api/games/${token1}` });
    expect(res.json().photos.p0).toBe(`https://valorush.vocaneo.com/photos/${SID}/p0-legacy.jpeg`);
  });
});
