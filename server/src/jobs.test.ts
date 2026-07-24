import { describe, expect, it, vi } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { playBotGame } from '../../game/scripts/botGame';
import { ingestSchema, toGameRow } from './ingest';
import {
  openDb, upsertGame, upsertSession, setSessionMeta, upsertSessionPhoto, upsertContacts, sessionPhotoKinds,
} from './db';
import { runJobsTick, type JobsDeps } from './jobs';

const SID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const NOW = 1_753_300_000_000;

function fixture() {
  const db = openDb(':memory:');
  const photosDir = mkdtempSync(join(tmpdir(), 'vr-jobs-'));
  const body = {
    id: '11111111-2222-4333-8444-000000000001',
    token: 'tokn2345e1',
    borneId: 'borne-1',
    sessionId: SID,
    log: playBotGame(4, 0.5, 1).log,
  };
  const row = toGameRow(ingestSchema.parse(body), 'delta-2026', NOW - 3_600_000);
  upsertSession(db, SID, NOW - 3_600_000);
  setSessionMeta(db, SID, row.eventKey, row.borneId);
  upsertGame(db, row);
  return { db, photosDir, token: row.token };
}

const deps = (over: Partial<JobsDeps>): JobsDeps => ({
  db: over.db!,
  photosDir: over.photosDir!,
  publicBaseUrl: 'https://valorush.vocaneo.com',
  brevo: { apiKey: 'brevo-key', senderEmail: 'no-reply@vocaneo.com', senderName: 'VALORUSH' },
  now: () => NOW,
  ...over,
});

describe('runJobsTick — envoi Brevo', () => {
  it('envoie l email d un contact prêt et le marque sent', async () => {
    const { db, photosDir, token } = fixture();
    upsertContacts(db, SID, token, 0, [{ playerIndex: 0, email: 'lea@example.com' }], NOW - 60_000);
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201 } as Response);
    const r = await runJobsTick(deps({ db, photosDir, fetchImpl: fetchMock as unknown as typeof fetch }));
    expect(r.sent).toBe(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((init.headers as Record<string, string>)['api-key']).toBe('brevo-key');
    const body = JSON.parse(init.body as string);
    expect(body.to).toEqual([{ email: 'lea@example.com' }]);
    expect(body.htmlContent).toContain(`https://valorush.vocaneo.com/p/${token}`);
    expect(body.sender).toEqual({ email: 'no-reply@vocaneo.com', name: 'VALORUSH' });
    const row = db.prepare('SELECT status FROM session_contacts WHERE session_id = ?').get(SID) as { status: string };
    expect(row.status).toBe('sent');
  });

  it('échec Brevo → error, retenté au tick suivant', async () => {
    const { db, photosDir, token } = fixture();
    upsertContacts(db, SID, token, 0, [{ playerIndex: 0, email: 'lea@example.com' }], NOW - 60_000);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500 } as Response)
      .mockResolvedValueOnce({ ok: true, status: 201 } as Response);
    const d = deps({ db, photosDir, fetchImpl: fetchMock as unknown as typeof fetch });
    const r1 = await runJobsTick(d);
    expect(r1.errors).toBe(1);
    expect((db.prepare('SELECT status FROM session_contacts WHERE session_id = ?').get(SID) as { status: string }).status).toBe('error');
    const r2 = await runJobsTick(d);
    expect(r2.sent).toBe(1);
  });

  it('sans clé Brevo : aucun envoi, contact reste pending', async () => {
    const { db, photosDir, token } = fixture();
    upsertContacts(db, SID, token, 0, [{ playerIndex: 0, email: 'lea@example.com' }], NOW - 60_000);
    const fetchMock = vi.fn();
    const r = await runJobsTick(deps({ db, photosDir, brevo: null, fetchImpl: fetchMock as unknown as typeof fetch }));
    expect(r.sent).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('runJobsTick — purge', () => {
  it('supprime les fichiers photo des sessions orphelines', async () => {
    const { db, photosDir } = fixture(); // la session du fixture a une partie mais pas de contact
    upsertSessionPhoto(db, SID, 'p0', `photos/${SID}/p0.jpg`, NOW - 8 * 24 * 3_600_000);
    db.prepare('UPDATE sessions SET created_at = ? WHERE id = ?').run(NOW - 8 * 24 * 3_600_000, SID);
    mkdirSync(join(photosDir, SID), { recursive: true });
    writeFileSync(join(photosDir, SID, 'p0.jpg'), Buffer.from([1]));
    const r = await runJobsTick(deps({ db, photosDir, brevo: null }));
    expect(r.purged).toBe(1);
    expect(existsSync(join(photosDir, SID))).toBe(false);
  });

  it('rmSync en échec sur une session : ses lignes restent (retentée plus tard), les autres purgées quand même', async () => {
    const { db, photosDir } = fixture(); // la session du fixture (SID) a une partie mais pas de contact
    const OLD = NOW - 8 * 24 * 3_600_000;
    const SID2 = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
    upsertSessionPhoto(db, SID, 'p0', `photos/${SID}/p0.jpg`, OLD);
    db.prepare('UPDATE sessions SET created_at = ? WHERE id = ?').run(OLD, SID);
    upsertSession(db, SID2, OLD);
    upsertSessionPhoto(db, SID2, 'p0', `photos/${SID2}/p0.jpg`, OLD);
    for (const sid of [SID, SID2]) {
      mkdirSync(join(photosDir, sid), { recursive: true });
      writeFileSync(join(photosDir, sid, 'p0.jpg'), Buffer.from([1]));
    }
    // Simule un rm qui échoue (EPERM/EBUSY) uniquement pour SID — l'injection est plus
    // propre et portable qu'un chmod (dont l'échec réel dépend du filesystem/plateforme).
    const rmImpl = vi.fn((path: Parameters<typeof rmSync>[0], opts: Parameters<typeof rmSync>[1]) => {
      if (path === join(photosDir, SID)) throw new Error('EPERM: simulated');
      rmSync(path, opts);
    });
    const r = await runJobsTick(deps({ db, photosDir, brevo: null, rmImpl: rmImpl as unknown as typeof rmSync }));
    expect(r.purged).toBe(1); // SID2 purgée malgré l'échec sur SID
    expect(sessionPhotoKinds(db, SID)).toEqual(['p0']); // lignes intactes → retentée au tick suivant
    expect(sessionPhotoKinds(db, SID2)).toEqual([]);
    expect(existsSync(join(photosDir, SID2))).toBe(false);
  });
});
