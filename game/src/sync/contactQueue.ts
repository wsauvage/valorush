// File d'envoi des emails de contact saisis à l'écran récap — même pattern
// offline-first que sync/syncQueue.ts : la borne n'attend JAMAIS le réseau.
// enqueueContact() écrit en localStorage (clé `vr:contacts`) de façon
// synchrone à la validation du formulaire ; flush() envoie ensuite, avec
// backoff 30 s → 5 min sur panne réseau, remis à zéro au succès.
//
// Différence avec syncQueue : 404 est aussi un statut « reste en file »
// (en plus de 401/408/429) — la session peut ne pas encore être connue du
// serveur si sa partie de référence n'a pas fini de se synchroniser côté
// syncQueue ; retenter plus tard résout le problème de lui-même.
// Tout autre 4xx est un rejet définitif (payload invalide, etc.), loggué et
// retiré de la file : réessayer ne changerait rien.

const STORE_KEY = 'vr:contacts';
const BACKOFF_START_MS = 30_000;
const BACKOFF_MAX_MS = 5 * 60_000;
const TICK_MS = 30_000;

export interface PendingContact {
  sessionId: string;
  /** Token de la partie de référence du reveal (relie le contact au bon récap serveur). */
  referenceToken: string;
  photosExpected: number;
  emails: { playerIndex: 0 | 1; email: string }[];
}

interface StoredContact {
  id: string;
  contact: PendingContact;
}

export interface ContactConfig {
  apiUrl: string;
  apiKey: string;
}

const defaultStore = (): Storage => window.localStorage;

function readAll(store: Storage): StoredContact[] {
  try {
    return JSON.parse(store.getItem(STORE_KEY) ?? '[]') as StoredContact[];
  } catch {
    return [];
  }
}

function writeAll(store: Storage, items: StoredContact[]): void {
  store.setItem(STORE_KEY, JSON.stringify(items));
}

/** Enfile un contact — appel synchrone au submit de l'écran récap, jamais bloquant. */
export function enqueueContact(c: PendingContact, store: Storage = defaultStore()): void {
  writeAll(store, [...readAll(store), { id: crypto.randomUUID(), contact: c }]);
}

/** Contacts en attente d'envoi (tests + inspection). */
export function pendingContacts(store: Storage = defaultStore()): PendingContact[] {
  return readAll(store).map((item) => item.contact);
}

function removeContact(store: Storage, id: string): void {
  writeAll(store, readAll(store).filter((item) => item.id !== id));
}

export function createContactQueue(
  cfg: ContactConfig,
  store: Storage = defaultStore(),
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
      for (const item of readAll(store)) {
        const { sessionId, ...payload } = item.contact;
        try {
          const res = await fetchImpl(`${cfg.apiUrl}/api/sessions/${sessionId}/contact`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey },
            body: JSON.stringify(payload),
          });
          if (res.ok) {
            removeContact(store, item.id);
            backoffMs = 0;
          } else if (
            res.status >= 400 &&
            res.status < 500 &&
            res.status !== 401 &&
            res.status !== 404 &&
            res.status !== 408 &&
            res.status !== 429
          ) {
            // Rejet définitif (payload invalide, etc.) : réessayer ne changerait rien.
            console.error(`contact rejeté définitivement (HTTP ${res.status})`, sessionId);
            removeContact(store, item.id);
          } else {
            // 401/404/408/429, 5xx et erreurs réseau : reste en file, backoff.
            throw new Error(`HTTP ${res.status}`);
          }
        } catch {
          backoffMs = backoffMs === 0 ? BACKOFF_START_MS : Math.min(backoffMs * 2, BACKOFF_MAX_MS);
          nextAttemptAt = Date.now() + backoffMs;
          return; // le réseau est down : inutile d'essayer les suivants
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
