import { describe, expect, it, vi } from 'vitest';
import { createContactQueue, enqueueContact, pendingContacts, type PendingContact } from './contactQueue';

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

const CFG = { apiUrl: 'https://valorush.vocaneo.com', apiKey: 'k' };
const ok = () => Promise.resolve(new Response('{}', { status: 200 }));
const badRequest = () => Promise.resolve(new Response('{}', { status: 400 }));
const notFound = () => Promise.resolve(new Response('{}', { status: 404 }));
const netFail = () => Promise.reject(new TypeError('fetch failed'));

const CONTACT: PendingContact = {
  sessionId: 'session-abc',
  referenceToken: 'tok123',
  photosExpected: 3,
  emails: [{ playerIndex: 0, email: 'a@b.com' }],
};

describe('contactQueue', () => {
  it('flush envoie le contact pending avec la clé d api et le retire', async () => {
    const store = fakeStorage();
    enqueueContact(CONTACT, store);
    const fetchSpy = vi.fn(ok);
    await createContactQueue(CFG, store, fetchSpy as unknown as typeof fetch).flush();
    expect(fetchSpy).toHaveBeenCalledOnce();
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://valorush.vocaneo.com/api/sessions/session-abc/contact');
    expect((init.headers as Record<string, string>)['x-api-key']).toBe('k');
    const body = JSON.parse(init.body as string);
    expect(body.referenceToken).toBe('tok123');
    expect(body.photosExpected).toBe(3);
    expect(body.emails).toEqual([{ playerIndex: 0, email: 'a@b.com' }]);
    expect(pendingContacts(store)).toHaveLength(0);
  });

  it('panne réseau : le contact reste en file (retry plus tard), avec backoff', async () => {
    vi.useFakeTimers();
    const store = fakeStorage();
    enqueueContact(CONTACT, store);
    const fetchSpy = vi.fn(netFail);
    const q = createContactQueue(CFG, store, fetchSpy as unknown as typeof fetch);
    await q.flush();
    expect(pendingContacts(store)).toHaveLength(1);
    await q.flush(); // immédiat → sauté (backoff)
    expect(fetchSpy).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(31_000); // > premier backoff (30 s)
    await q.flush();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('400 serveur : retiré de la file, plus jamais retenté', async () => {
    const store = fakeStorage();
    enqueueContact(CONTACT, store);
    const fetchSpy = vi.fn(badRequest);
    const q = createContactQueue(CFG, store, fetchSpy as unknown as typeof fetch);
    await q.flush();
    await q.flush();
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(pendingContacts(store)).toHaveLength(0);
  });

  it('404 (session pas encore synchronisée) : reste en file, retenté plus tard', async () => {
    const store = fakeStorage();
    enqueueContact(CONTACT, store);
    const fetchSpy = vi.fn(notFound);
    await createContactQueue(CFG, store, fetchSpy as unknown as typeof fetch).flush();
    expect(fetchSpy).toHaveBeenCalledOnce();
    expect(pendingContacts(store)).toHaveLength(1);
  });
});
