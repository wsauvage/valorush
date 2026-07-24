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

  it('401 (clé réparable), 404 (endpoint pas encore déployé) et 429 (transitoire) restent pending', async () => {
    for (const code of [401, 404, 429]) {
      const store = await storeWithPhoto();
      const fetchMock = vi.fn().mockResolvedValue(status(code));
      const q = createPhotoQueue(cfg, store, fetchMock as unknown as typeof fetch);
      await q.flush();
      expect((await store.sessionPhotos('s1'))[0].status).toBe('pending');
    }
  });
});
