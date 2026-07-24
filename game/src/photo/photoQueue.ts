// game/src/photo/photoQueue.ts
// File d'envoi des photos au serveur — clone du pattern sync/syncQueue (§13
// offline-first) : le jeu n'attend JAMAIS le réseau. flush() est appelé à la
// prise de photo et périodiquement ; backoff 30 s doublé jusqu'à 5 min.
// Mêmes règles de statuts HTTP que syncQueue : tout 4xx est un rejet définitif
// de CE payload (rejected) SAUF 401 (clé réparable), 404 (transitoire sur CETTE
// route : POST /api/sessions/:id/photos est un livrable du plan 2, pas encore
// en service — ou session pas encore ingérée côté serveur), 408 et 429
// (transitoires) qui restent pending avec backoff, comme les 5xx et les
// erreurs réseau.

import type { PhotoStore } from './photoStore';

export interface PhotoSyncConfig {
  apiUrl: string;
  apiKey: string;
}

const BACKOFF_START_MS = 30_000;
const BACKOFF_MAX_MS = 5 * 60_000;
const TICK_MS = 30_000;

export function createPhotoQueue(
  cfg: PhotoSyncConfig,
  store: PhotoStore,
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
      for (const photo of await store.pending()) {
        try {
          const res = await fetchImpl(
            `${cfg.apiUrl}/api/sessions/${photo.sessionId}/photos?kind=${photo.kind}`,
            {
              method: 'POST',
              headers: { 'content-type': 'image/jpeg', 'x-api-key': cfg.apiKey },
              body: photo.blob,
            },
          );
          if (res.ok) {
            await store.setStatus(photo.sessionId, photo.kind, 'synced');
            backoffMs = 0;
          } else if (
            res.status >= 400 &&
            res.status < 500 &&
            res.status !== 401 &&
            res.status !== 404 &&
            res.status !== 408 &&
            res.status !== 429
          ) {
            await store.setStatus(photo.sessionId, photo.kind, 'rejected');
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
