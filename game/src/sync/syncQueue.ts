// File d'envoi des parties au serveur — offline-first §13 : le jeu n'attend
// JAMAIS le réseau. flush() est appelé au game_over et périodiquement ;
// backoff 30 s doublé jusqu'à 5 min après échec réseau, remis à zéro au succès.
//
// Statuts HTTP : tout 4xx est un rejet définitif du serveur sur CE payload
// (markRejected — la partie reste en localStorage, rien n'est perdu, mais on
// ne la retentera plus) SAUF 401 (clé d'API mal configurée : réparable côté
// config, pas de faute du payload), 408 et 429 (transitoires, comme le réseau)
// qui suivent le chemin backoff et restent PENDING. Un 413/409/404/etc. ne
// doit jamais geler la file pour toujours comme le ferait un throw générique.
// 5xx et erreurs réseau : inchangé, backoff.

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
              sessionId: game.sessionId,
              log: game.log,
            }),
          });
          if (res.ok) {
            markSynced(game.id, store);
            backoffMs = 0;
          } else if (
            res.status >= 400 &&
            res.status < 500 &&
            res.status !== 401 &&
            res.status !== 408 &&
            res.status !== 429
          ) {
            // Rejet définitif (payload invalide, trop gros, conflit, etc.) :
            // réessayer ne changera rien. La partie reste en localStorage
            // (markRejected ne la supprime pas), simplement plus retentée.
            markRejected(game.id, store);
          } else {
            // 401 (clé mal configurée, réparable), 408/429 (transitoires),
            // 5xx et erreurs réseau : reste PENDING, backoff.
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
