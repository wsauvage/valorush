// File d'envoi des parties au serveur — offline-first §13 : le jeu n'attend
// JAMAIS le réseau. flush() est appelé au game_over et périodiquement ;
// backoff 30 s doublé jusqu'à 5 min après échec réseau, remis à zéro au succès.

import { markRejected, markSynced, pendingGames } from './localGames';

export interface SyncConfig {
  apiUrl: string;
  apiKey: string;
  borneId: string;
  eventKey: string;
}

const BACKOFF_START_MS = 30_000;
const BACKOFF_MAX_MS = 5 * 60_000;
const TICK_MS = 30_000;

export function createSyncQueue(
  cfg: SyncConfig,
  store?: Storage,
  fetchImpl: typeof fetch = fetch,
): { flush(): Promise<void>; start(): void; stop(): void } {
  let backoffMs = 0;
  let nextAttemptAt = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let running = false;

  async function flush(): Promise<void> {
    if (running || Date.now() < nextAttemptAt) return;
    running = true;
    try {
      for (const game of pendingGames(store)) {
        if (!game.log) {
          markRejected(game.id, store);
          continue;
        }
        try {
          const res = await fetchImpl(`${cfg.apiUrl}/api/games`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey },
            body: JSON.stringify({
              id: game.id,
              token: game.token,
              borneId: cfg.borneId,
              eventKey: cfg.eventKey,
              log: game.log,
            }),
          });
          if (res.ok) {
            markSynced(game.id, store);
            backoffMs = 0;
          } else if (res.status === 400) {
            // Rejet définitif (payload invalide) : réessayer ne changera rien.
            // Un 401 (clé mal configurée) reste PENDING : c'est réparable côté
            // config, les parties ne doivent pas être perdues pour autant.
            markRejected(game.id, store);
          } else {
            throw new Error(`HTTP ${res.status}`);
          }
        } catch {
          backoffMs = backoffMs === 0 ? BACKOFF_START_MS : Math.min(backoffMs * 2, BACKOFF_MAX_MS);
          nextAttemptAt = Date.now() + backoffMs;
          return; // le réseau est down : inutile d'essayer les suivantes
        }
      }
    } finally {
      running = false;
    }
  }

  return {
    flush,
    start(): void {
      if (timer) return;
      timer = setInterval(() => void flush(), TICK_MS);
      void flush();
    },
    stop(): void {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
