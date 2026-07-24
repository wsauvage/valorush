# Plan 1/3 — Module photo borne + écran photos + avatars

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La borne prend 3 photos (joueur 1, joueur 2, équipe) après le setup, les stocke en IndexedDB avec une file de synchro offline-first prête pour le serveur, et les affiche en avatars pendant la partie et au reveal — jouable et testable sans serveur.

**Architecture:** Nouveau module `game/src/photo/` (3 fichiers : `capture.ts`, `photoStore.ts`, `photoQueue.ts`) calqué sur le module `sync/` existant. Un `sessionId` (UUID) est généré à la validation du setup et rattache les photos. L'écran photos s'insère entre `setup` et `onboarding` dans le parcours d'entrée de `main.ts`. Les avatars sont des object URLs créés depuis les blobs, libérés en fin de session.

**Tech Stack:** TypeScript, Vite, vitest (+ `fake-indexeddb` en devDependency), IndexedDB, `getUserMedia`, DOM/CSS (pas de framework).

**Spec :** `docs/superpowers/specs/2026-07-24-photos-emails-design.md` (sections 1a, 1b, 2). Les plans 2 (serveur) et 3 (écrans classements/récap + page publique + Capacitor) suivront.

## Global Constraints

- **Wording** : tout texte affiché vit dans `game/src/ui/copy.yaml` + pont typé `game/src/ui/copy.ts` — jamais en dur dans un renderer.
- **Offline-first (§13)** : le jeu n'attend JAMAIS le réseau ; toute brique réseau ou caméra dégrade sans bloquer (caméra refusée → écran sauté silencieusement).
- **Voix** : tutoiement du joueur, vouvoiement du duo (« vous » = les deux associés), pas d'emoji décoratif, phrases courtes lisibles à 2 m.
- **Rendu** : scène fixe 1920×1080 mise à l'échelle, DOM/CSS uniquement, éviter les filtres/blurs massifs (GPU Adreno 610 de la borne).
- **Photos** : individuelles carré 512×512, équipe 1280 px de large, JPEG qualité 0.8 (spec §2).
- **Node 22** : si `npm`/`npx` introuvable, `export PATH="/opt/homebrew/opt/node@22/bin:$PATH"`.
- **Tests** : depuis la racine `npm test -w game`, ou ciblé `cd game && npx vitest run src/photo/photoStore.test.ts`.
- Messages de commit en français, style de l'historique (`git log --oneline`).

---

### Task 1: `photoStore.ts` — persistance IndexedDB des photos

**Files:**
- Create: `game/src/photo/photoStore.ts`
- Test: `game/src/photo/photoStore.test.ts`
- Modify: `game/package.json` (devDependency `fake-indexeddb`)

**Interfaces:**
- Consumes: rien (module feuille).
- Produces (utilisé par Tasks 2 et 4) :
  - `type PhotoKind = 'p0' | 'p1' | 'team'`
  - `type PhotoStatus = 'pending' | 'synced' | 'rejected'`
  - `interface StoredPhoto { sessionId: string; kind: PhotoKind; blob: Blob; status: PhotoStatus; createdAtEpochMs: number }`
  - `createPhotoStore(factory?: IDBFactory): PhotoStore` avec
    `put(sessionId, kind, blob): Promise<void>` (re-put = écrase, statut repart à `pending`),
    `sessionPhotos(sessionId): Promise<StoredPhoto[]>`,
    `pending(): Promise<StoredPhoto[]>`,
    `setStatus(sessionId, kind, status): Promise<void>`,
    `purge(activeSessionId: string | null, keepSessions?: number): Promise<void>`.

- [ ] **Step 1: Installer fake-indexeddb**

Run: `npm install -D fake-indexeddb -w game`
Expected: ajout dans `game/package.json` devDependencies.

- [ ] **Step 2: Écrire les tests (qui échouent)**

`game/src/photo/photoStore.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createPhotoStore } from './photoStore';

const blob = (s: string): Blob => new Blob([s], { type: 'image/jpeg' });

describe('photoStore', () => {
  it('enregistre une photo en pending et la retrouve par session', async () => {
    const store = createPhotoStore(new IDBFactory());
    await store.put('s1', 'p0', blob('a'));
    const photos = await store.sessionPhotos('s1');
    expect(photos).toHaveLength(1);
    expect(photos[0].kind).toBe('p0');
    expect(photos[0].status).toBe('pending');
  });

  it('un re-put écrase la photo et repart en pending (reprise)', async () => {
    const store = createPhotoStore(new IDBFactory());
    await store.put('s1', 'p0', blob('v1'));
    await store.setStatus('s1', 'p0', 'synced');
    await store.put('s1', 'p0', blob('v2'));
    const photos = await store.sessionPhotos('s1');
    expect(photos).toHaveLength(1);
    expect(photos[0].status).toBe('pending');
    expect(await photos[0].blob.text()).toBe('v2');
  });

  it('pending() ne renvoie que les photos non réglées', async () => {
    const store = createPhotoStore(new IDBFactory());
    await store.put('s1', 'p0', blob('a'));
    await store.put('s1', 'p1', blob('b'));
    await store.setStatus('s1', 'p0', 'synced');
    const pending = await store.pending();
    expect(pending).toHaveLength(1);
    expect(pending[0].kind).toBe('p1');
  });

  it('setStatus sur une photo absente ne fait rien', async () => {
    const store = createPhotoStore(new IDBFactory());
    await expect(store.setStatus('inconnue', 'p0', 'synced')).resolves.toBeUndefined();
  });

  it('purge supprime les synced des autres sessions, garde la session active', async () => {
    const store = createPhotoStore(new IDBFactory());
    await store.put('vieille', 'p0', blob('a'));
    await store.setStatus('vieille', 'p0', 'synced');
    await store.put('active', 'p0', blob('b'));
    await store.setStatus('active', 'p0', 'synced');
    await store.put('vieille', 'team', blob('c')); // pending : jamais purgée par ce chemin
    await store.purge('active');
    expect(await store.sessionPhotos('vieille')).toHaveLength(1); // le team pending
    expect(await store.sessionPhotos('active')).toHaveLength(1);
  });

  it('purge garde-fou : au-delà de keepSessions, droppe les sessions les plus anciennes', async () => {
    const store = createPhotoStore(new IDBFactory());
    for (let i = 0; i < 4; i++) {
      await store.put(`s${i}`, 'p0', blob(String(i)));
    }
    await store.purge('s3', 2);
    expect(await store.sessionPhotos('s0')).toHaveLength(0);
    expect(await store.sessionPhotos('s1')).toHaveLength(0);
    expect(await store.sessionPhotos('s2')).toHaveLength(1);
    expect(await store.sessionPhotos('s3')).toHaveLength(1);
  });
});
```

Note : le garde-fou trie les sessions par plus ancien `createdAtEpochMs` ; les `put` successifs du test suffisent (Date.now croissant, et l'ordre d'insertion départage).

- [ ] **Step 3: Vérifier que les tests échouent**

Run: `cd game && npx vitest run src/photo/photoStore.test.ts`
Expected: FAIL — `Cannot find module './photoStore'`.

- [ ] **Step 4: Implémenter `photoStore.ts`**

```ts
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
      const dropped = new Set(sessions.slice(0, Math.max(0, sessions.length - keepSessions)).map(([id]) => id));
      if (activeSessionId !== null) dropped.delete(activeSessionId);
      const store = await tx('readwrite');
      for (const p of photos) {
        if (settled.has(p) || dropped.has(p.sessionId)) {
          await req(store.delete([p.sessionId, p.kind]));
        }
      }
    },
  };
}
```

- [ ] **Step 5: Vérifier que les tests passent**

Run: `cd game && npx vitest run src/photo/photoStore.test.ts`
Expected: PASS (6 tests).

- [ ] **Step 6: Vérifier la suite complète et le typage**

Run: `npm test -w game && npm run build -w game`
Expected: tous les tests passent, `tsc --noEmit` sans erreur.

- [ ] **Step 7: Commit**

```bash
git add game/src/photo/photoStore.ts game/src/photo/photoStore.test.ts game/package.json package-lock.json
git commit -m "Photos — photoStore IndexedDB (pending/synced, purge, garde-fou sessions)"
```

---

### Task 2: `photoQueue.ts` — file d'envoi offline-first des photos

**Files:**
- Create: `game/src/photo/photoQueue.ts`
- Test: `game/src/photo/photoQueue.test.ts`
- Reference: `game/src/sync/syncQueue.ts` (le pattern à cloner — mêmes règles de statuts HTTP, lire ses commentaires avant de coder)

**Interfaces:**
- Consumes: `PhotoStore`, `StoredPhoto` de Task 1.
- Produces (utilisé par Task 4) :
  - `interface PhotoSyncConfig { apiUrl: string; apiKey: string }`
  - `createPhotoQueue(cfg: PhotoSyncConfig, store: PhotoStore, fetchImpl?: typeof fetch): { flush(): Promise<void>; start(): void; stop(): void }`
- Contrat serveur visé (plan 2) : `POST {apiUrl}/api/sessions/{sessionId}/photos?kind={kind}`, headers `content-type: image/jpeg` + `x-api-key`, body = le blob brut.

- [ ] **Step 1: Écrire les tests (qui échouent)**

`game/src/photo/photoQueue.test.ts` :

```ts
import { describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { createPhotoStore, type PhotoStore } from './photoStore';
import { createPhotoQueue } from './photoQueue';

const cfg = { apiUrl: 'https://api.test', apiKey: 'cle' };

async function storeWithPhoto(): Promise<PhotoStore> {
  const store = createPhotoStore(new IDBFactory());
  await store.put('s1', 'p0', new Blob(['x'], { type: 'image/jpeg' }));
  return store;
}

const ok = { ok: true, status: 201 } as Response;
const status = (code: number): Response => ({ ok: false, status: code }) as Response;

describe('photoQueue', () => {
  it('envoie les photos pending et les marque synced', async () => {
    const store = await storeWithPhoto();
    const fetchMock = vi.fn().mockResolvedValue(ok);
    const q = createPhotoQueue(cfg, store, fetchMock as unknown as typeof fetch);
    await q.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.test/api/sessions/s1/photos?kind=p0');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('cle');
    expect((init.headers as Record<string, string>)['content-type']).toBe('image/jpeg');
    expect(init.body).toBeInstanceOf(Blob);
    expect(await store.pending()).toHaveLength(0);
    expect((await store.sessionPhotos('s1'))[0].status).toBe('synced');
  });

  it('4xx définitif (413) → rejected, plus jamais retenté', async () => {
    const store = await storeWithPhoto();
    const fetchMock = vi.fn().mockResolvedValue(status(413));
    const q = createPhotoQueue(cfg, store, fetchMock as unknown as typeof fetch);
    await q.flush();
    expect((await store.sessionPhotos('s1'))[0].status).toBe('rejected');
    await q.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('erreur réseau → reste pending, backoff bloque le retry immédiat', async () => {
    const store = await storeWithPhoto();
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('réseau down'));
    const q = createPhotoQueue(cfg, store, fetchMock as unknown as typeof fetch);
    await q.flush();
    expect((await store.sessionPhotos('s1'))[0].status).toBe('pending');
    await q.flush(); // dans la fenêtre de backoff : pas de nouvel appel
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('401 (clé réparable) et 429 (transitoire) restent pending', async () => {
    for (const code of [401, 429]) {
      const store = await storeWithPhoto();
      const fetchMock = vi.fn().mockResolvedValue(status(code));
      const q = createPhotoQueue(cfg, store, fetchMock as unknown as typeof fetch);
      await q.flush();
      expect((await store.sessionPhotos('s1'))[0].status).toBe('pending');
    }
  });
});
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `cd game && npx vitest run src/photo/photoQueue.test.ts`
Expected: FAIL — `Cannot find module './photoQueue'`.

- [ ] **Step 3: Implémenter `photoQueue.ts`**

```ts
// game/src/photo/photoQueue.ts
// File d'envoi des photos au serveur — clone du pattern sync/syncQueue (§13
// offline-first) : le jeu n'attend JAMAIS le réseau. flush() est appelé à la
// prise de photo et périodiquement ; backoff 30 s doublé jusqu'à 5 min.
// Mêmes règles de statuts HTTP que syncQueue : tout 4xx est un rejet définitif
// de CE payload (rejected) SAUF 401 (clé réparable), 408 et 429 (transitoires)
// qui restent pending avec backoff, comme les 5xx et les erreurs réseau.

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
```

- [ ] **Step 4: Vérifier que les tests passent**

Run: `cd game && npx vitest run src/photo/photoQueue.test.ts`
Expected: PASS (4 tests, le 4e couvre deux codes).

- [ ] **Step 5: Suite complète + typage**

Run: `npm test -w game && npm run build -w game`
Expected: PASS partout.

- [ ] **Step 6: Commit**

```bash
git add game/src/photo/photoQueue.ts game/src/photo/photoQueue.test.ts
git commit -m "Photos — photoQueue offline-first (clone du pattern syncQueue, retry/backoff)"
```

---

### Task 3: `capture.ts` — caméra et prise de vue

**Files:**
- Create: `game/src/photo/capture.ts`
- Test: `game/src/photo/capture.test.ts`

**Interfaces:**
- Consumes: `PhotoKind` de Task 1.
- Produces (utilisé par Task 4) :
  - `interface CaptureSpec { sx: number; sy: number; sw: number; sh: number; dw: number; dh: number }`
  - `captureSpec(videoW: number, videoH: number, kind: PhotoKind): CaptureSpec` — pur, testé.
  - `openCamera(): Promise<MediaStream | null>` — `null` si refus/absence, jamais de throw.
  - `closeCamera(stream: MediaStream | null): void`
  - `takePhoto(video: HTMLVideoElement, kind: PhotoKind): Promise<Blob>` — JPEG qualité 0.8.

- [ ] **Step 1: Écrire les tests de `captureSpec` (qui échouent)**

`game/src/photo/capture.test.ts` :

```ts
import { describe, expect, it } from 'vitest';
import { captureSpec } from './capture';

describe('captureSpec', () => {
  it('individuelle : recadrage carré centré, réduit vers 512', () => {
    expect(captureSpec(1920, 1080, 'p0')).toEqual({ sx: 420, sy: 0, sw: 1080, sh: 1080, dw: 512, dh: 512 });
  });

  it('équipe : pleine image, réduite vers 1280 de large', () => {
    expect(captureSpec(1920, 1080, 'team')).toEqual({ sx: 0, sy: 0, sw: 1920, sh: 1080, dw: 1280, dh: 720 });
  });

  it('flux portrait : le carré se recadre verticalement', () => {
    expect(captureSpec(1080, 1920, 'p1')).toEqual({ sx: 0, sy: 420, sw: 1080, sh: 1080, dw: 512, dh: 512 });
  });

  it('flux plus petit que la cible : ne jamais agrandir', () => {
    expect(captureSpec(640, 480, 'p0')).toEqual({ sx: 80, sy: 0, sw: 480, sh: 480, dw: 480, dh: 480 });
    expect(captureSpec(640, 480, 'team')).toEqual({ sx: 0, sy: 0, sw: 640, sh: 480, dw: 640, dh: 480 });
  });
});
```

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `cd game && npx vitest run src/photo/capture.test.ts`
Expected: FAIL — `Cannot find module './capture'`.

- [ ] **Step 3: Implémenter `capture.ts`**

```ts
// game/src/photo/capture.ts
// Caméra et prise de vue (spec photos-emails §2). L'aperçu vidéo est affiché en
// miroir (CSS scaleX(-1), effet selfie pour se cadrer) mais la photo est
// enregistrée dans le vrai sens — même convention que l'appareil photo iPhone.
// Le redimensionnement se fait À LA CAPTURE (canvas), jamais après coup :
// individuelles 512×512 (c'est un avatar), équipe 1280 px de large, JPEG 0.8
// → ~100-250 Ko par photo, envoyable sur un Wi-Fi de stand.

import type { PhotoKind } from './photoStore';

export interface CaptureSpec {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dw: number;
  dh: number;
}

export const AVATAR_SIZE = 512;
export const TEAM_WIDTH = 1280;
export const JPEG_QUALITY = 0.8;

/** Géométrie du recadrage — pur pour être testable sans canvas ni caméra. */
export function captureSpec(videoW: number, videoH: number, kind: PhotoKind): CaptureSpec {
  if (kind === 'team') {
    const dw = Math.min(TEAM_WIDTH, videoW);
    return { sx: 0, sy: 0, sw: videoW, sh: videoH, dw, dh: Math.round((videoH / videoW) * dw) };
  }
  const side = Math.min(videoW, videoH);
  const target = Math.min(AVATAR_SIZE, side);
  return {
    sx: Math.floor((videoW - side) / 2),
    sy: Math.floor((videoH - side) / 2),
    sw: side,
    sh: side,
    dw: target,
    dh: target,
  };
}

/** Ouvre la caméra frontale. null si refus/absence — l'appelant saute l'écran, jamais d'erreur visible. */
export async function openCamera(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  try {
    return await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1080 } },
      audio: false,
    });
  } catch {
    return null;
  }
}

export function closeCamera(stream: MediaStream | null): void {
  stream?.getTracks().forEach((t) => t.stop());
}

export async function takePhoto(video: HTMLVideoElement, kind: PhotoKind): Promise<Blob> {
  const spec = captureSpec(video.videoWidth, video.videoHeight, kind);
  const canvas = document.createElement('canvas');
  canvas.width = spec.dw;
  canvas.height = spec.dh;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas 2d indisponible');
  ctx.drawImage(video, spec.sx, spec.sy, spec.sw, spec.sh, 0, 0, spec.dw, spec.dh);
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob a échoué'))), 'image/jpeg', JPEG_QUALITY);
  });
}
```

- [ ] **Step 4: Vérifier que les tests passent**

Run: `cd game && npx vitest run src/photo/capture.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Suite complète + typage**

Run: `npm test -w game && npm run build -w game`
Expected: PASS partout.

- [ ] **Step 6: Commit**

```bash
git add game/src/photo/capture.ts game/src/photo/capture.test.ts
git commit -m "Photos — capture caméra (recadrage à la prise, aperçu miroir, JPEG 0.8)"
```

---

### Task 4: Écran photos dans le parcours d'entrée

**Files:**
- Modify: `game/src/ui/copy.yaml` (nouvelle section `photos`)
- Modify: `game/src/ui/copy.ts` (pont typé de la section)
- Modify: `game/src/main.ts` (état, renderPhotos, rebuild, actions, sessionId, instanciation store/queue)
- Modify: `game/src/style.css` (styles `.photos`, `.photo-*`)

**Interfaces:**
- Consumes: Task 1 (`createPhotoStore`, `PhotoKind`), Task 2 (`createPhotoQueue`), Task 3 (`openCamera`, `closeCamera`, `takePhoto`).
- Produces (utilisé par Task 5) : état module de `main.ts` — `sessionId: string`, `avatarUrls: [string | null, string | null]` (rempli ici pour p0/p1 au « C'est bon »), écran `'photos'` dans `UiScreen`.

- [ ] **Step 1: Ajouter le wording dans `copy.yaml`**

Après la section `setup:` :

```yaml
# Prise de photos : 3 étapes (fondateur 1, fondateur 2, équipe), chacune passable.
# Les photos deviennent les avatars de la partie puis le récap envoyé par email.
photos:
  stepPlayer: "PHOTO DE {name}"
  stepTeam: "PHOTO D'ÉQUIPE"
  hintPlayer: "Place-toi dans le cercle : ce portrait t'accompagnera toute la partie."
  hintTeam: "Serrez-vous dans le cadre, tous les deux !"
  take: "PRENDRE LA PHOTO"
  retake: "REPRENDRE"
  keep: "C'EST BON"
  skip: "Passer cette photo"
```

- [ ] **Step 2: Ajouter le pont typé dans `copy.ts`**

Après le bloc `setup:` de l'objet `COPY` :

```ts
  photos: {
    stepPlayer: (name: string) => t(raw.photos.stepPlayer, { name }),
    stepTeam: raw.photos.stepTeam as string,
    hintPlayer: raw.photos.hintPlayer as string,
    hintTeam: raw.photos.hintTeam as string,
    take: raw.photos.take as string,
    retake: raw.photos.retake as string,
    keep: raw.photos.keep as string,
    skip: raw.photos.skip as string,
  },
```

- [ ] **Step 3: État et instanciation dans `main.ts`**

Imports en tête de fichier :

```ts
import { createPhotoStore, type PhotoKind } from './photo/photoStore';
import { createPhotoQueue } from './photo/photoQueue';
import { closeCamera, openCamera, takePhoto } from './photo/capture';
```

À côté du bloc `syncQueue` existant (même garde `VITE_API_URL`) :

```ts
// File photos : même contrat que syncQueue — no-op si VITE_API_URL absent.
const photoStore = createPhotoStore();
const photoQueue = import.meta.env.VITE_API_URL
  ? createPhotoQueue(
      { apiUrl: import.meta.env.VITE_API_URL, apiKey: import.meta.env.VITE_API_KEY ?? '' },
      photoStore,
    )
  : null;
photoQueue?.start();
```

Étendre `UiScreen` et ajouter l'état photos sous les variables du parcours d'entrée :

```ts
type UiScreen = 'attract' | 'setup' | 'photos' | 'onboarding' | 'game' | 'reveal';
```

```ts
// ------------------------------------------------------------- photos de session
const PHOTO_KINDS: [PhotoKind, PhotoKind, PhotoKind] = ['p0', 'p1', 'team'];
let sessionId = '';
/** Étape courante de la prise de photos : 0 = fondateur 1, 1 = fondateur 2, 2 = équipe. */
let photoStep: 0 | 1 | 2 = 0;
/** Compte à rebours 3-2-1 en cours (0 = pas de compte à rebours). */
let photoCountdown = 0;
let photoCountdownTimer: ReturnType<typeof setInterval> | null = null;
/** Dernière prise en attente de validation (aperçu figé + blob à persister). */
let photoShot: Blob | null = null;
let photoPreviewUrl: string | null = null;
let cameraStream: MediaStream | null = null;
/** Avatars de la session (object URLs des photos individuelles validées). */
let avatarUrls: [string | null, string | null] = [null, null];
```

- [ ] **Step 4: `renderPhotos()` et branchement dans `rebuild()`/`signature()`**

Ajouter le renderer à côté de `renderSetup()` :

```ts
function renderPhotos(): string {
  const kind = PHOTO_KINDS[photoStep];
  const c = COPY.photos;
  const title = kind === 'team' ? c.stepTeam : c.stepPlayer(engine.state.players[photoStep as PlayerId].name);
  const dots = [0, 1, 2]
    .map((n) => `<span class="onb-dot${n === photoStep ? ' on' : n < photoStep ? ' done' : ''}"></span>`)
    .join('');
  const stage = photoPreviewUrl
    ? `<img class="photo-view" src="${photoPreviewUrl}" alt="" draggable="false">`
    : `<video class="photo-view mirror" id="photo-video" autoplay playsinline muted></video>`;
  const actions = photoPreviewUrl
    ? `<button class="cta photo-cta secondary" data-action="photo-retake">${c.retake}</button>
       <button class="cta photo-cta" data-action="photo-keep">${c.keep}</button>`
    : `<button class="cta photo-cta" data-action="photo-take">${c.take}</button>`;
  return `
    <div class="photos">
      <div class="onb-dots">${dots}</div>
      <h2>${title}</h2>
      <p class="photo-hint">${kind === 'team' ? c.hintTeam : c.hintPlayer}</p>
      <div class="photo-stage ${kind === 'team' ? 'wide' : 'round'}${photoPreviewUrl ? ' flash' : ''}">
        ${stage}
        <div class="photo-count" id="photo-count" hidden></div>
      </div>
      <div class="photo-actions">${actions}</div>
      <button class="onb-skip" data-action="photo-skip">${c.skip}</button>
    </div>`;
}
```

Dans `rebuild()` : l'écran photos est une page d'entrée comme setup/attract.

```ts
const entryOverlay = s.phase === 'LOBBY' && (uiScreen === 'attract' || uiScreen === 'setup' || uiScreen === 'photos');
```

et dans le bloc `if (entryOverlay) { ... }` :

```ts
  if (entryOverlay) {
    overlay.innerHTML =
      uiScreen === 'attract' ? renderAttract() : uiScreen === 'setup' ? renderSetup() : renderPhotos();
    // Le rebuild recrée le <video> : rebrancher le flux caméra à chaque fois.
    if (uiScreen === 'photos') {
      const v = document.getElementById('photo-video') as HTMLVideoElement | null;
      if (v && v.srcObject !== cameraStream) {
        v.srcObject = cameraStream;
        void v.play().catch(() => {});
      }
    }
    return;
  }
```

Dans `signature()`, enrichir la chaîne `entry` pour que l'écran se re-rende à chaque changement d'état photo. **Attention : `photoCountdown` n'y figure PAS** — le compte à rebours met le DOM à jour directement (pattern `cd-num` du countdown de manche), sinon le `<video>` serait recréé chaque seconde (flicker du flux caméra).

```ts
  const entry = `${uiScreen}|${setupFocus}|${Object.values(setupValues).join('')}|${photoStep}|${photoPreviewUrl ?? ''}|${cameraStream !== null}|${onbStep.join()}|${onbReady.join()}|${onbDemoOpened.join()}|${onboardingSeen}`;
```

- [ ] **Step 5: Actions tactiles et cycle de vie caméra**

Helper à côté de `endSession()` :

```ts
/** Sort de l'écran photos (fin ou caméra indisponible) : nettoie et enchaîne sur le tutoriel. */
function finishPhotos(): void {
  if (photoCountdownTimer) {
    clearInterval(photoCountdownTimer);
    photoCountdownTimer = null;
  }
  photoCountdown = 0;
  if (photoPreviewUrl) {
    URL.revokeObjectURL(photoPreviewUrl);
    photoPreviewUrl = null;
  }
  photoShot = null;
  closeCamera(cameraStream);
  cameraStream = null;
  uiScreen = 'onboarding';
  void photoQueue?.flush();
}
```

Modifier le case `'setup-go'` : la destination devient l'écran photos.

```ts
    case 'setup-go': {
      sfx.tap();
      const n0 = setupValues.p0.trim() || COPY.defaultNames[0];
      const n1 = setupValues.p1.trim() || COPY.defaultNames[1];
      startupName = setupValues.startup.trim() || COPY.setup.defaultStartup;
      engine = new GameEngine(CFG, newSeed(), [n0, n1], startupName);
      eventCursor = 0;
      cellResults = [new Map(), new Map()];
      sessionId = crypto.randomUUID();
      photoStep = 0;
      uiScreen = 'photos';
      void openCamera().then((stream) => {
        if (uiScreen !== 'photos') {
          // L'utilisateur a déjà quitté l'écran (caméra lente) : on libère.
          closeCamera(stream);
          return;
        }
        if (!stream) {
          // Caméra refusée/absente : on saute l'écran, sans erreur visible (§13).
          finishPhotos();
          return;
        }
        cameraStream = stream;
      });
      break;
    }
```

Nouveaux cases dans le `switch (action)` :

```ts
    case 'photo-take': {
      if (photoCountdown > 0 || photoPreviewUrl) break;
      sfx.countdownBeep();
      photoCountdown = 3;
      // Mise à jour DOM directe (pattern cd-num) : passer par signature()/rebuild
      // recréerait le <video> à chaque seconde (flicker du flux caméra).
      const showCount = (): void => {
        const el = document.getElementById('photo-count');
        if (!el) return;
        el.hidden = photoCountdown === 0;
        el.textContent = String(photoCountdown);
      };
      showCount();
      photoCountdownTimer = setInterval(() => {
        photoCountdown -= 1;
        showCount();
        if (photoCountdown > 0) {
          sfx.countdownBeep();
          return;
        }
        clearInterval(photoCountdownTimer!);
        photoCountdownTimer = null;
        const video = document.getElementById('photo-video') as HTMLVideoElement | null;
        if (!video || video.videoWidth === 0) return; // flux pas prêt : retour au direct
        void takePhoto(video, PHOTO_KINDS[photoStep])
          .then((blob) => {
            sfx.go();
            photoShot = blob;
            photoPreviewUrl = URL.createObjectURL(blob);
          })
          .catch(() => {
            // Capture échouée : on reste sur le direct, le joueur peut retenter.
          });
      }, 1000);
      break;
    }
    case 'photo-retake':
      sfx.tap();
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      photoPreviewUrl = null;
      photoShot = null;
      break;
    case 'photo-keep': {
      sfx.tap();
      const kind = PHOTO_KINDS[photoStep];
      if (photoShot) {
        void photoStore
          .put(sessionId, kind, photoShot)
          .then(() => photoQueue?.flush())
          .catch((err) => console.error('persistance photo impossible', err));
        if (kind !== 'team' && photoPreviewUrl) {
          // L'object URL devient l'avatar de la session : transfert, pas de revoke.
          avatarUrls[photoStep as PlayerId] = photoPreviewUrl;
          photoPreviewUrl = null;
        }
      }
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      photoPreviewUrl = null;
      photoShot = null;
      if (photoStep === 2) finishPhotos();
      else photoStep = (photoStep + 1) as 0 | 1 | 2;
      break;
    }
    case 'photo-skip':
      sfx.tap();
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
      photoPreviewUrl = null;
      photoShot = null;
      if (photoStep === 2) finishPhotos();
      else photoStep = (photoStep + 1) as 0 | 1 | 2;
      break;
```

Compléter `endSession()` (avant `uiScreen = 'attract'`) :

```ts
  for (const url of avatarUrls) if (url) URL.revokeObjectURL(url);
  avatarUrls = [null, null];
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = null;
  photoShot = null;
  closeCamera(cameraStream);
  cameraStream = null;
  photoStep = 0;
  // Hygiène : les photos synchronisées des sessions terminées ne servent plus localement.
  void photoStore.purge(null).catch(() => {});
  sessionId = '';
```

- [ ] **Step 6: Styles dans `style.css`**

À la suite des styles du setup (adapter les valeurs à l'œil au moment du visuel, la structure est là) :

```css
/* ------------------------------- écran photos (parcours d'entrée) */
.photos {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 20px;
  padding: 36px 0;
  height: 100%;
}
.photo-hint {
  font-family: 'Caveat', cursive;
  font-size: 30px;
}
.photo-stage {
  position: relative;
  overflow: hidden;
  background: #101010;
  display: grid;
  place-items: center;
}
.photo-stage.round {
  width: 460px;
  height: 460px;
  border-radius: 50%;
  border: 6px solid rgba(255, 255, 255, 0.5);
}
.photo-stage.wide {
  width: 900px;
  height: 540px;
  border-radius: 20px;
  border: 6px solid rgba(255, 255, 255, 0.5);
}
.photo-view {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.photo-view.mirror {
  transform: scaleX(-1); /* aperçu selfie ; la photo enregistrée est dans le vrai sens */
}
.photo-count {
  position: absolute;
  font-size: 170px;
  font-weight: 700;
  color: #fff;
  text-shadow: 0 6px 30px rgba(0, 0, 0, 0.65);
}
/* Flash : l'aperçu figé vient d'apparaître (l'élément est neuf → l'animation joue une fois). */
.photo-stage.flash::after {
  content: '';
  position: absolute;
  inset: 0;
  background: #fff;
  opacity: 0;
  animation: photo-flash 0.45s ease-out;
  pointer-events: none;
}
@keyframes photo-flash {
  from { opacity: 1; }
  to { opacity: 0; }
}
.photo-actions {
  display: flex;
  gap: 18px;
}
.photo-cta.secondary {
  opacity: 0.85;
}
```

- [ ] **Step 7: Typage + suite de tests**

Run: `npm test -w game && npm run build -w game`
Expected: PASS partout (aucun test existant ne doit casser — l'onboarding reçoit le même état qu'avant, seule la provenance change).

- [ ] **Step 8: Vérification visuelle du parcours**

Run: `npm run dev` puis ouvrir l'URL affichée dans un navigateur (la caméra du Mac sert de caméra de test ; accepter la permission).
Vérifier, captures d'écran à l'appui (règle projet : relire les captures — contraste, lisibilité — un test DOM ne suffit pas) :
1. attract → setup → « C'EST PARTI » → l'écran photos s'affiche avec le flux caméra en miroir dans le cercle.
2. « PRENDRE LA PHOTO » → 3-2-1 → flash → aperçu figé ; « REPRENDRE » revient au direct ; « C'EST BON » passe au fondateur 2.
3. Étape équipe : cadre large. Après « C'EST BON » → tutoriel.
4. « Passer cette photo » sur les 3 étapes → tutoriel, aucune erreur console.
5. Refuser la permission caméra (recharger, bloquer) → le setup enchaîne directement sur le tutoriel, aucune erreur visible.

- [ ] **Step 9: Commit**

```bash
git add game/src/ui/copy.yaml game/src/ui/copy.ts game/src/main.ts game/src/style.css
git commit -m "Photos — écran de prise de vue dans le parcours d'entrée (3 étapes, reprise, skip)"
```

---

### Task 5: Avatars en jeu et au reveal

**Files:**
- Modify: `game/src/main.ts` (helper `avatarHtml`, `renderHud`, appel `renderReveal`)
- Modify: `game/src/ui/reveal.ts` (paramètre `avatars`)
- Modify: `game/src/style.css` (styles `.avatar`, `.hud`, `.rv-avatar`)

**Interfaces:**
- Consumes: `avatarUrls` de Task 4.
- Produces: `renderReveal(r: SessionReveal, avatars?: [string | null, string | null]): string` (défaut `[null, null]` — la signature reste compatible avec les usages existants).

- [ ] **Step 1: Helper avatar + HUD dans `main.ts`**

À côté de `renderHud` :

```ts
/** Avatar rond : la photo de session si elle existe, sinon l'initiale sur la couleur du joueur. */
function avatarHtml(id: PlayerId): string {
  const url = avatarUrls[id];
  if (url) {
    return `<span class="avatar" style="--pc: var(--p${id + 1})"><img src="${url}" alt="" draggable="false"></span>`;
  }
  const initial = (engine.state.players[id].name.trim()[0] ?? '?').toUpperCase();
  return `<span class="avatar avatar-initial" style="--pc: var(--p${id + 1})">${initial}</span>`;
}
```

`renderHud` devient :

```ts
function renderHud(p: PlayerState): string {
  return `
    <div class="hud">
      ${avatarHtml(p.id)}
      <div class="hud-body">
        <div class="name">${p.name}</div>
        <div class="sub">
          <span>${COPY.hud.indiv} <b data-live="indiv-${p.id}"></b></span>
          <span>${COPY.hud.bankContrib} <b data-live="contrib-${p.id}"></b></span>
        </div>
      </div>
    </div>`;
}
```

- [ ] **Step 2: Avatars sur le reveal**

Dans `reveal.ts`, la signature et l'onglet prénom :

```ts
export function renderReveal(
  r: SessionReveal,
  avatars: [string | null, string | null] = [null, null],
): string {
```

et dans la boucle des cartes, remplacer la ligne `rv-tab` par :

```ts
      const av = avatars[i];
      return `
        <article class="rv-card" style="--pc: var(--p${i + 1})">
          <div class="rv-tab">${av ? `<img class="rv-avatar" src="${av}" alt="" draggable="false">` : ''}${r.names[i]}</div>
```

Dans `main.ts` (`rebuild()`, phase GAME_OVER) :

```ts
  if (s.phase === 'GAME_OVER')
    overlay.innerHTML = uiScreen === 'reveal' && revealData ? renderReveal(revealData, avatarUrls) : renderGameOver();
```

- [ ] **Step 3: Styles**

```css
/* ------------------------------- avatars (photo de session ou initiale) */
.avatar {
  width: 62px;
  height: 62px;
  border-radius: 50%;
  overflow: hidden;
  border: 3px solid var(--pc);
  background: var(--pc);
  color: #fff;
  display: inline-grid;
  place-items: center;
  font-weight: 700;
  font-size: 28px;
  flex: none;
}
.avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.hud {
  display: flex;
  align-items: center;
  gap: 14px;
}
.hud-body {
  min-width: 0;
}
.rv-avatar {
  width: 44px;
  height: 44px;
  border-radius: 50%;
  object-fit: cover;
  vertical-align: middle;
  margin-right: 10px;
  border: 2px solid rgba(255, 255, 255, 0.7);
}
```

Attention : le HUD existant (`.hud .name`, `.hud .sub`) a déjà des styles — vérifier dans `style.css` que le passage en flex ne casse pas leurs règles (ajuster les sélecteurs existants si `.hud` avait un layout propre).

- [ ] **Step 4: Typage + tests**

Run: `npm test -w game && npm run build -w game`
Expected: PASS partout.

- [ ] **Step 5: Vérification visuelle**

Run: `npm run dev` — dérouler : photos prises → pendant la partie l'avatar photo apparaît à côté de chaque prénom ; refaire un parcours en passant les photos → initiales sur fond couleur joueur. Aller jusqu'au reveal (ou utiliser `__engine()` en console pour accélérer) : avatars sur les cartes profil. Relire les captures (contraste sur le HUD, taille lisible à 2 m).

- [ ] **Step 6: Commit**

```bash
git add game/src/main.ts game/src/ui/reveal.ts game/src/style.css
git commit -m "Photos — avatars en jeu (HUD) et sur les cartes du reveal, fallback initiales"
```

---

### Task 6: `sessionId` dans les parties (localGames + syncQueue)

La spec (§2) demande que chaque partie envoyée au serveur embarque le `sessionId` dans son **enveloppe** (pas dans le `GameLog` — le contrat du log ne change pas). Le serveur actuel valide l'enveloppe avec zod non-strict : un champ inconnu est ignoré, donc la borne peut envoyer dès maintenant, le serveur l'exploitera au plan 2.

**Files:**
- Modify: `game/src/sync/localGames.ts` (champ `sessionId` de `StoredGame`, paramètre de `recordGame`)
- Modify: `game/src/sync/syncQueue.ts` (champ `sessionId` du body)
- Modify: `game/src/main.ts` (passage du `sessionId` au `game_over`)
- Test: `game/src/sync/localGames.test.ts`, `game/src/sync/syncQueue.test.ts` (ajouts + mise à jour mécanique des appels existants)

**Interfaces:**
- Consumes: `sessionId` (état de `main.ts`, Task 4).
- Produces: `recordGame(log: GameLog, sessionId?: string, store?: Storage, maxSettled?: number): StoredGame` — **le 2e paramètre change** ; `StoredGame.sessionId?: string` ; body de `POST /api/games` enrichi de `sessionId` (absent si la partie n'en a pas — compat serveur actuelle).

- [ ] **Step 1: Écrire les tests (qui échouent)**

Dans `localGames.test.ts` (réutiliser le `fakeStorage()` du fichier) :

```ts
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
```

Dans `syncQueue.test.ts`, dans le test d'envoi nominal (celui qui inspecte `body`), enregistrer la partie avec un sessionId et ajouter l'assertion :

```ts
    expect(body.sessionId).toBe('session-abc');
```

(et vérifier dans un cas sans sessionId que `'sessionId' in body` est `false` — `JSON.stringify` omet les `undefined`.)

- [ ] **Step 2: Vérifier que les tests échouent**

Run: `cd game && npx vitest run src/sync/`
Expected: FAIL — `recordGame` n'accepte pas de sessionId (erreur de type ou assertions).

- [ ] **Step 3: Implémenter**

`localGames.ts` :

```ts
export interface StoredGame {
  id: string;
  token: string;
  status: 'pending' | 'synced' | 'rejected';
  summary: GameSummary;
  log?: GameLog;
  /** Session de jeu (photos/emails) — absent sur les parties d'avant le module photo. */
  sessionId?: string;
}
```

```ts
export function recordGame(
  log: GameLog,
  sessionId?: string,
  store: Storage = defaultStore(),
  maxSettled: number = MAX_SETTLED,
): StoredGame {
  const game: StoredGame = {
    id: crypto.randomUUID(),
    token: makeToken(),
    status: 'pending',
    summary: summarize(log),
    log,
    ...(sessionId !== undefined && { sessionId }),
  };
```

Mise à jour **mécanique** des appels existants de `localGames.test.ts` : chaque `recordGame(<log>, store` devient `recordGame(<log>, undefined, store` (le 2e argument positionnel a changé — une dizaine d'occurrences, rien d'autre ne bouge).

`syncQueue.ts`, dans le body du POST :

```ts
            body: JSON.stringify({
              id: game.id,
              token: game.token,
              borneId: cfg.borneId,
              eventKey: cfg.eventKey,
              sessionId: game.sessionId,
              log: game.log,
            }),
```

`main.ts`, dans le case `'game_over'` de `consumeEvents()` :

```ts
          recordGame(log, sessionId || undefined);
```

- [ ] **Step 4: Vérifier que les tests passent**

Run: `cd game && npx vitest run src/sync/`
Expected: PASS (existants + nouveaux).

- [ ] **Step 5: Suite complète + typage**

Run: `npm test -w game && npm run build -w game`
Expected: PASS partout.

- [ ] **Step 6: Commit**

```bash
git add game/src/sync/localGames.ts game/src/sync/localGames.test.ts game/src/sync/syncQueue.ts game/src/sync/syncQueue.test.ts game/src/main.ts
git commit -m "Photos — les parties embarquent le sessionId dans l'enveloppe de synchro"
```

---

### Task 7: Parcours complet, docs et revue

**Files:**
- Modify: `docs/architecture.md` (module `photo/`, notion de session côté borne)
- Modify: `docs/technique.md` si le module y a sa place (suivre la structure existante du doc)

**Interfaces:**
- Consumes: tout ce qui précède.
- Produces: brique 1 de la spec livrée, prête pour le plan 2 (serveur).

- [ ] **Step 1: Parcours E2E complet en dev**

Run: `npm run dev`. Dérouler DEUX sessions complètes de bout en bout :
1. Session avec photos : setup → 3 photos → tutoriel → partie → reveal (avatars visibles partout) → fin de session → l'attract revient propre.
2. Session sans photos (tout passer) : aucune trace visuelle des photos, initiales partout.
Vérifier dans les DevTools (Application → IndexedDB → `vr-photos`) : 3 photos `pending` après la session 1 (pas de `VITE_API_URL` en dev → la file est no-op, c'est attendu) ; après la fin de session 2, les photos de la session 1 sont toujours là (pending jamais purgé), pas de fuite d'object URLs (Performance/Memory stable après 2-3 sessions).

- [ ] **Step 2: Suite complète depuis la racine**

Run: `npm test`
Expected: game + server passent.

- [ ] **Step 3: Mettre à jour la doc d'architecture**

Dans `docs/architecture.md`, ajouter le module `game/src/photo/` (3 fichiers, rôle d'une ligne chacun) et la notion de `sessionId` côté borne, dans le style des sections existantes. Mentionner que la synchro photos vise `POST /api/sessions/:id/photos` (serveur : plan 2).

- [ ] **Step 4: Commit + revue**

```bash
git add docs/architecture.md docs/technique.md
git commit -m "Docs — module photo borne et sessionId dans l'architecture"
```

Puis demander une revue de code (superpowers:requesting-code-review) sur l'ensemble de la brique avant d'attaquer le plan 2 (serveur).
