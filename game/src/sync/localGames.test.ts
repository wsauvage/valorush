import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../scripts/botGame';
import { allGames, dayLeaderboard, markRejected, markSynced, pendingGames, recordGame } from './localGames';

/** Fake Storage en mémoire (l'environnement de test vitest est node, sans localStorage). */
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

describe('localGames', () => {
  it('recordGame stocke en pending avec id UUID et token conforme', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, store);
    expect(g.status).toBe('pending');
    expect(g.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(g.token).toMatch(/^[a-z0-9]{10}$/);
    expect(pendingGames(store)).toHaveLength(1);
    expect(pendingGames(store)[0].log).toBeDefined();
  });

  it('markSynced garde le résumé mais libère le log complet (quota localStorage)', () => {
    const store = fakeStorage();
    const g = recordGame(playBotGame(4, 0.5, 1).log, store);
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
    const g = recordGame(playBotGame(4, 0.5, 1).log, store);
    markRejected(g.id, store);
    expect(pendingGames(store)).toHaveLength(0);
    expect(allGames(store)[0].status).toBe('rejected');
  });

  it('dayLeaderboard : parties du jour uniquement, triées par teamScore décroissant', () => {
    const store = fakeStorage();
    const g1 = recordGame(playBotGame(2, 0.8, 1).log, store);
    const g2 = recordGame(playBotGame(6, 0.25, 2).log, store);
    const top = dayLeaderboard(0, store); // dayStart = epoch 0 → tout est "du jour"
    expect(top).toHaveLength(2);
    expect(top[0].teamScore).toBeGreaterThanOrEqual(top[1].teamScore);
    const future = dayLeaderboard(Date.now() + 86_400_000, store);
    expect(future).toHaveLength(0);
    void g1; void g2;
  });
});
