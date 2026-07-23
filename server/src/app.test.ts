import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../game/scripts/botGame';
import { buildApp } from './app';
import { openDb, teamLeaderboard } from './db';

const API_KEY = 'test-key';

function makeApp() {
  const db = openDb(':memory:');
  const app = buildApp({
    db,
    apiKey: API_KEY,
    publicBaseUrl: 'https://valorush.vocaneo.com',
    defaultEventKey: 'delta-2026',
    now: () => 1_753_300_000_000,
  });
  return { db, app };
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
});
