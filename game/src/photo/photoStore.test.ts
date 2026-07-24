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

  it('purge garde-fou : la session active exemptée est compensée par la suivante', async () => {
    const store = createPhotoStore(new IDBFactory());
    await store.put('active', 'p0', blob('a')); // la plus ancienne
    await store.put('s1', 'p0', blob('b'));
    await store.put('s2', 'p0', blob('c'));
    await store.purge('active', 1);
    expect(await store.sessionPhotos('active')).toHaveLength(1);
    expect(await store.sessionPhotos('s1')).toHaveLength(0);
    expect(await store.sessionPhotos('s2')).toHaveLength(0);
  });
});
