import { describe, expect, it, vi } from 'vitest';
import { playBotGame } from '../../scripts/botGame';
import { pendingGames, recordGame } from './localGames';
import { createSyncQueue } from './syncQueue';

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const CFG = { apiUrl: 'https://valorush.vocaneo.com', apiKey: 'k', borneId: 'borne-1', eventKey: 'delta-2026' };
const ok = () => Promise.resolve(new Response('{}', { status: 201 }));
const badRequest = () => Promise.resolve(new Response('{}', { status: 400 }));
const netFail = () => Promise.reject(new TypeError('fetch failed'));

describe('syncQueue', () => {
  it('flush envoie chaque pending avec la clé d api et marque synced', async () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, 'session-abc', store);
    const fetchSpy = vi.fn(ok);
    await createSyncQueue(CFG, store, fetchSpy as unknown as typeof fetch).flush();
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://valorush.vocaneo.com/api/games');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('k');
    const body = JSON.parse(init.body as string);
    expect(body.id).toBe(g.id);
    expect(body.token).toBe(g.token);
    expect(body.eventKey).toBe('delta-2026');
    expect(body.sessionId).toBe('session-abc');
    expect(body.log.version).toBe(1);
    expect(pendingGames(store)).toHaveLength(0);
  });

  it('flush sans sessionId : le champ est absent du body', async () => {
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    const fetchSpy = vi.fn(ok);
    await createSyncQueue(CFG, store, fetchSpy as unknown as typeof fetch).flush();
    const [, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    const body = JSON.parse(init.body as string);
    expect('sessionId' in body).toBe(false);
  });

  it('panne réseau : la partie reste pending (retry plus tard), sans throw', async () => {
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    await createSyncQueue(CFG, store, netFail as unknown as typeof fetch).flush();
    expect(pendingGames(store)).toHaveLength(1);
  });

  it('400 serveur : marquée rejected, plus jamais retentée', async () => {
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    const fetchSpy = vi.fn(badRequest);
    const q = createSyncQueue(CFG, store, fetchSpy as unknown as typeof fetch);
    await q.flush();
    await q.flush();
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(pendingGames(store)).toHaveLength(0);
  });

  it('401 (clé mal configurée) : la partie RESTE pending — réparable, jamais perdue', async () => {
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    const unauthorized = () => Promise.resolve(new Response('{}', { status: 401 }));
    await createSyncQueue(CFG, store, unauthorized as unknown as typeof fetch).flush();
    expect(pendingGames(store)).toHaveLength(1);
  });

  it('413 (payload trop gros) : rejected sans retry, ne gèle pas la file', async () => {
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    const tooLarge = () => Promise.resolve(new Response('{}', { status: 413 }));
    const fetchSpy = vi.fn(tooLarge);
    const q = createSyncQueue(CFG, store, fetchSpy as unknown as typeof fetch);
    await q.flush();
    await q.flush();
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(pendingGames(store)).toHaveLength(0);
  });

  it('backoff : après un échec réseau, flush n appelle pas fetch avant le délai', async () => {
    vi.useFakeTimers();
    const store = fakeStorage();
    recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    const fetchSpy = vi.fn(netFail);
    const q = createSyncQueue(CFG, store, fetchSpy as unknown as typeof fetch);
    await q.flush();
    await q.flush(); // immédiat → doit être sauté (backoff)
    expect(fetchSpy).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(31_000); // > premier backoff (30 s)
    await q.flush();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
