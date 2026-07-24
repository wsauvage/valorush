import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../scripts/botGame';
import { allGames, dayLeaderboard, markRejected, markSynced, pendingGames, recordGame } from './localGames';

interface FakeStorage extends Storage {
  /** Mode "plein" : tout setItem lève QuotaExceededError tant qu'aucun removeItem n'a libéré de place. */
  setFull(full: boolean): void;
}

/** Fake Storage en mémoire (l'environnement de test vitest est node, sans localStorage). */
function fakeStorage(): FakeStorage {
  const m = new Map<string, string>();
  let full = false;
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => {
      m.delete(k);
      full = false; // purger libère de la place : le quota n'est plus plein
    },
    setItem: (k, v) => {
      if (full) {
        const err = new Error('Quota exceeded');
        err.name = 'QuotaExceededError';
        throw err;
      }
      m.set(k, v);
    },
    setFull: (v: boolean) => { full = v; },
  };
}

describe('localGames', () => {
  it('recordGame stocke en pending avec id UUID et token conforme', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    expect(g.status).toBe('pending');
    expect(g.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(g.token).toMatch(/^[a-z0-9]{10}$/);
    expect(pendingGames(store)).toHaveLength(1);
    expect(pendingGames(store)[0].log).toBeDefined();
  });

  it('markSynced garde le résumé mais libère le log complet (quota localStorage)', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    markSynced(g.id, store);
    expect(pendingGames(store)).toHaveLength(0);
    const all = allGames(store);
    expect(all).toHaveLength(1);
    expect(all[0].status).toBe('synced');
    expect(all[0].log).toBeUndefined();
    expect(all[0].summary.teamScore).toBe(g.summary.teamScore);
  });

  it('markRejected sort la partie de la file sans la perdre', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    markRejected(g.id, store);
    expect(pendingGames(store)).toHaveLength(0);
    expect(allGames(store)[0].status).toBe('rejected');
  });

  it('dayLeaderboard : parties du jour uniquement, triées par teamScore décroissant', () => {
    const store = fakeStorage();
    const g1 = recordGame(playBotGame(2, 0.8, 1).log, undefined, store);
    const g2 = recordGame(playBotGame(6, 0.25, 2).log, undefined, store);
    const top = dayLeaderboard(0, store); // dayStart = epoch 0 → tout est "du jour"
    expect(top).toHaveLength(2);
    expect(top[0].teamScore).toBeGreaterThanOrEqual(top[1].teamScore);
    const future = dayLeaderboard(Date.now() + 86_400_000, store);
    expect(future).toHaveLength(0);
    void g1; void g2;
  });

  it('recordGame purge les parties réglées les plus anciennes au-delà du plafond, jamais les pending', () => {
    const store = fakeStorage();
    const g1 = recordGame(playBotGame(4, 0.5, 1).log, undefined, store, 2);
    markSynced(g1.id, store);
    const g2 = recordGame(playBotGame(4, 0.5, 2).log, undefined, store, 2);
    markSynced(g2.id, store);
    const g3 = recordGame(playBotGame(4, 0.5, 3).log, undefined, store, 2);
    markSynced(g3.id, store);
    // Ce 4e recordGame déclenche la purge : 3 réglées > plafond (2) → la plus ancienne (g1) est retirée.
    const gPending = recordGame(playBotGame(4, 0.5, 4).log, undefined, store, 2);
    const all = allGames(store);
    expect(all.find((g) => g.id === g1.id)).toBeUndefined();
    expect(all.find((g) => g.id === g2.id)).toBeDefined();
    expect(all.find((g) => g.id === g3.id)).toBeDefined();
    expect(pendingGames(store)).toHaveLength(1);
    expect(pendingGames(store)[0].id).toBe(gPending.id);
  });

  it('recordGame sauve la partie en purgeant les synced les plus anciennes quand le quota est plein', () => {
    const store = fakeStorage();
    const ids = [1, 2, 3].map((seed) => {
      const g = recordGame(playBotGame(4, 0.5, seed).log, undefined, store, 4);
      markSynced(g.id, store);
      return g.id;
    });
    store.setFull(true);
    // maxSettled=4 → sauvetage purge jusqu'à la moitié (2) : 3 synced > 2, la plus ancienne (ids[0]) est purgée.
    const gNew = recordGame(playBotGame(4, 0.5, 4).log, undefined, store, 4);
    expect(gNew.status).toBe('pending');
    const all = allGames(store);
    expect(all.find((g) => g.id === ids[0])).toBeUndefined();
    expect(all.find((g) => g.id === ids[1])).toBeDefined();
    expect(all.find((g) => g.id === ids[2])).toBeDefined();
    expect(all.find((g) => g.id === gNew.id)).toBeDefined();
  });

  it('recordGame throw si le quota est plein et qu il n y a rien à purger (pending intact, rien de corrompu)', () => {
    const store = fakeStorage();
    const gPending = recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    store.setFull(true);
    expect(() => recordGame(playBotGame(4, 0.5, 2).log, undefined, store)).toThrow();
    const all = allGames(store);
    expect(all).toHaveLength(1);
    expect(all[0].id).toBe(gPending.id);
    expect(all[0].status).toBe('pending');
  });

  it('recordGame attache le sessionId de la session à la partie', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, 'session-abc', store);
    expect(g.sessionId).toBe('session-abc');
    expect(allGames(store)[0].sessionId).toBe('session-abc');
  });

  it('recordGame sans sessionId : le champ reste absent', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, undefined, store);
    expect(g.sessionId).toBeUndefined();
  });
});
