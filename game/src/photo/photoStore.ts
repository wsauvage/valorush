// game/src/photo/photoStore.ts
// Persistance IndexedDB des photos de session (spec photos-emails §2) — même
// philosophie offline-first que sync/localGames : la borne écrit ici à la prise,
// la file (photoQueue) envoie au serveur quand le réseau le permet.
// localStorage exclu : quota ~5-10 Mo et texte seulement, un blob JPEG n'y a pas sa place.
// Factory injectable : les tests tournent en node avec fake-indexeddb.

export type PhotoKind = 'p0' | 'p1' | 'team';
export type PhotoStatus = 'pending' | 'synced' | 'rejected';

export interface StoredPhoto {
  sessionId: string;
  kind: PhotoKind;
  blob: Blob;
  status: PhotoStatus;
  createdAtEpochMs: number;
}

export interface PhotoStore {
  put(sessionId: string, kind: PhotoKind, blob: Blob): Promise<void>;
  sessionPhotos(sessionId: string): Promise<StoredPhoto[]>;
  pending(): Promise<StoredPhoto[]>;
  setStatus(sessionId: string, kind: PhotoKind, status: PhotoStatus): Promise<void>;
  purge(activeSessionId: string | null, keepSessions?: number): Promise<void>;
}

const DB_NAME = 'vr-photos';
const STORE = 'photos';
// ~20 sessions × 3 photos × ~250 Ko ≈ 15 Mo : large marge sous les quotas
// IndexedDB tout en bornant l'espace si la synchro ne part jamais.
const KEEP_SESSIONS = 20;

function req<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function createPhotoStore(factory: IDBFactory = indexedDB): PhotoStore {
  let dbPromise: Promise<IDBDatabase> | null = null;

  function db(): Promise<IDBDatabase> {
    if (!dbPromise) {
      const open = factory.open(DB_NAME, 1);
      open.onupgradeneeded = () => {
        open.result.createObjectStore(STORE, { keyPath: ['sessionId', 'kind'] });
      };
      dbPromise = req(open);
    }
    return dbPromise;
  }

  async function tx(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await db()).transaction(STORE, mode).objectStore(STORE);
  }

  async function all(): Promise<StoredPhoto[]> {
    return req((await tx('readonly')).getAll() as IDBRequest<StoredPhoto[]>);
  }

  return {
    async put(sessionId, kind, blob) {
      const photo: StoredPhoto = { sessionId, kind, blob, status: 'pending', createdAtEpochMs: Date.now() };
      await req((await tx('readwrite')).put(photo));
    },

    async sessionPhotos(sessionId) {
      return (await all()).filter((p) => p.sessionId === sessionId);
    },

    async pending() {
      return (await all()).filter((p) => p.status === 'pending');
    },

    async setStatus(sessionId, kind, status) {
      const store = await tx('readwrite');
      const photo = (await req(store.get([sessionId, kind]))) as StoredPhoto | undefined;
      if (!photo) return;
      photo.status = status;
      await req(store.put(photo));
    },

    async purge(activeSessionId, keepSessions = KEEP_SESSIONS) {
      const photos = await all();
      // 1. Les photos réglées (synced) des sessions terminées ne servent plus à rien.
      const settled = new Set(
        photos.filter((p) => p.status === 'synced' && p.sessionId !== activeSessionId),
      );
      // 2. Garde-fou : au-delà de keepSessions sessions restantes, on droppe les
      // plus anciennes entières (même pending — l'espace prime sur la synchro).
      const remaining = photos.filter((p) => !settled.has(p));
      const oldestBySession = new Map<string, number>();
      for (const p of remaining) {
        const cur = oldestBySession.get(p.sessionId);
        oldestBySession.set(p.sessionId, cur === undefined ? p.createdAtEpochMs : Math.min(cur, p.createdAtEpochMs));
      }
      const sessions = [...oldestBySession.entries()].sort((a, b) => a[1] - b[1]);
      // L'active est exemptée AVANT le slice : son exemption est compensée par la
      // session suivante, sinon le plafond keepSessions n'est plus tenu quand
      // l'active est parmi les plus anciennes (bug relevé en revue).
      const candidates = sessions.filter(([id]) => id !== activeSessionId);
      const excess = sessions.length - keepSessions;
      const dropped = new Set(candidates.slice(0, Math.max(0, excess)).map(([id]) => id));
      const store = await tx('readwrite');
      for (const p of photos) {
        if (settled.has(p) || dropped.has(p.sessionId)) {
          await req(store.delete([p.sessionId, p.kind]));
        }
      }
    },
  };
}
