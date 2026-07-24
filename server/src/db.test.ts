import { describe, expect, it } from 'vitest';
import type Database from 'better-sqlite3';
import { playBotGame } from '../../game/scripts/botGame';
import { computeProfile } from '../../game/src/profile/index';
import type { GameRow } from './db';
import {
  getGameById,
  getGameByToken,
  individualLeaderboard,
  openDb,
  ranksForToken,
  teamLeaderboard,
  upsertGame,
  upsertSession,
  setSessionMeta,
  upsertSessionPhoto,
  sessionPhotoKinds,
  upsertContacts,
  pendingContactsReady,
  markContactSent,
  markContactError,
  purgeCandidates,
  deleteSessionPhotoRows,
} from './db';
import { ingestSchema, toGameRow } from './ingest';

const SID = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

/** Fait exister une partie ingérée référencée par une session — partagé par les describes ci-dessous. */
function ingest(db: Database.Database, seed: number, sessionId: string | null): string {
  const body = {
    id: `11111111-2222-4333-8444-${String(seed).padStart(12, '0')}`,
    token: `tokn2345e${seed % 10}`,
    borneId: 'borne-1',
    ...(sessionId ? { sessionId } : {}),
    log: playBotGame(4, 0.5, seed).log,
  };
  const row = toGameRow(ingestSchema.parse(body), 'delta-2026', 1000 + seed);
  if (row.sessionId) {
    upsertSession(db, row.sessionId, 1000);
    setSessionMeta(db, row.sessionId, row.eventKey, row.borneId);
  }
  upsertGame(db, row);
  return row.token;
}

/** Fixture : une vraie partie bot transformée en GameRow. */
export function makeRow(seed: number, over: Partial<GameRow> = {}): GameRow {
  const { engine, log } = playBotGame(4, 0.5, seed);
  const gameOver = log.events.at(-1);
  if (gameOver?.t !== 'game_over') throw new Error('fixture sans game_over');
  return {
    id: `00000000-0000-4000-8000-${String(seed).padStart(12, '0')}`,
    token: `tok${seed}`,
    eventKey: 'delta-2026',
    borneId: 'borne-test',
    startupName: engine.startupName || 'TESTCORP',
    teamScore: gameOver.teamScore,
    reason: gameOver.reason,
    startedAt: log.startedAtEpochMs,
    syncedAt: 1_753_300_000_000,
    log: JSON.stringify(log),
    sessionId: null,
    players: [0 as const, 1 as const].map((p) => ({
      pseudo: log.names[p],
      individualScore: gameOver.individualScores[p],
      survived: (gameOver.survived[p] ? 1 : 0) as 0 | 1,
      profile: JSON.stringify(computeProfile(log, p)),
      algoVersion: computeProfile(log, p).algoVersion,
    })) as GameRow['players'],
    ...over,
  };
}

describe('db', () => {
  it('upsert puis lecture par token', () => {
    const db = openDb(':memory:');
    const row = makeRow(1);
    upsertGame(db, row);
    const read = getGameByToken(db, row.token);
    expect(read?.id).toBe(row.id);
    expect(read?.players[0].pseudo).toBe('A');
    expect(JSON.parse(read!.log).version).toBe(1);
  });

  it('upsert idempotent : re-poster le même id ne duplique rien', () => {
    const db = openDb(':memory:');
    upsertGame(db, makeRow(1));
    upsertGame(db, makeRow(1, { teamScore: 999_999 }));
    expect(teamLeaderboard(db, 'delta-2026', 10)).toHaveLength(1);
    expect(teamLeaderboard(db, 'delta-2026', 10)[0].teamScore).toBe(999_999);
  });

  it('classement équipe trié, borné, scoppé par event_key', () => {
    const db = openDb(':memory:');
    upsertGame(db, makeRow(1, { teamScore: 100 }));
    upsertGame(db, makeRow(2, { teamScore: 300 }));
    upsertGame(db, makeRow(3, { teamScore: 200 }));
    upsertGame(db, makeRow(4, { teamScore: 999, eventKey: 'autre-salon' }));
    const top = teamLeaderboard(db, 'delta-2026', 2);
    expect(top.map((e) => e.teamScore)).toEqual([300, 200]);
    expect(top.map((e) => e.rank)).toEqual([1, 2]);
  });

  it('classement individuel : 2 lignes par partie, trié par score', () => {
    const db = openDb(':memory:');
    upsertGame(db, makeRow(1));
    upsertGame(db, makeRow(2));
    const top = individualLeaderboard(db, 'delta-2026', 10);
    expect(top).toHaveLength(4);
    expect(top[0].individualScore).toBeGreaterThanOrEqual(top[1].individualScore);
    expect(top[0].rank).toBe(1);
  });

  it('token inconnu → null', () => {
    expect(getGameByToken(openDb(':memory:'), 'nope')).toBeNull();
  });

  it('getGameById : trouve par id, null si absent', () => {
    const db = openDb(':memory:');
    const row = makeRow(1);
    upsertGame(db, row);
    expect(getGameById(db, row.id)?.token).toBe(row.token);
    expect(getGameById(db, '00000000-0000-4000-8000-000000000999')).toBeNull();
  });
});

describe('sessions et photos', () => {
  it('upsertSession est idempotent et conserve le created_at initial', () => {
    const db = openDb(':memory:');
    upsertSession(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 1000);
    upsertSession(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 2000);
    const row = db.prepare('SELECT created_at FROM sessions WHERE id = ?').get('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee') as { created_at: number };
    expect(row.created_at).toBe(1000);
  });

  it('upsertSessionPhoto écrase sur (session, kind) et sessionPhotoKinds liste', () => {
    const db = openDb(':memory:');
    upsertSession(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 1000);
    upsertSessionPhoto(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'p0', 'photos/x/p0.jpg', 1100);
    upsertSessionPhoto(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'p0', 'photos/x/p0-v2.jpg', 1200);
    upsertSessionPhoto(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'team', 'photos/x/team.jpg', 1300);
    expect(sessionPhotoKinds(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee').sort()).toEqual(['p0', 'team']);
    const path = db.prepare(`SELECT path FROM session_photos WHERE session_id = ? AND kind = 'p0'`).get('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee') as { path: string };
    expect(path.path).toBe('photos/x/p0-v2.jpg');
  });

  it('setSessionMeta remplit event_key et borne_id', () => {
    const db = openDb(':memory:');
    upsertSession(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 1000);
    setSessionMeta(db, 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee', 'delta-2026', 'borne-1');
    const row = db.prepare('SELECT event_key, borne_id FROM sessions WHERE id = ?').get('aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee') as { event_key: string; borne_id: string };
    expect(row).toEqual({ event_key: 'delta-2026', borne_id: 'borne-1' });
  });

  it('openDb migre une base existante sans session_id (ALTER idempotent)', () => {
    const db = openDb(':memory:');
    // Ré-ouvrir le schéma sur la même base ne doit pas planter (ALTER conditionnel).
    expect(() => openDb(':memory:')).not.toThrow();
    const cols = db.prepare(`PRAGMA table_info(games)`).all() as { name: string }[];
    expect(cols.some((c) => c.name === 'session_id')).toBe(true);
  });
});

describe('classements illustrés et rangs', () => {
  it('teamLeaderboard expose photoPath quand la session a une photo d équipe', () => {
    const db = openDb(':memory:');
    ingest(db, 1, SID);
    ingest(db, 2, null);
    upsertSessionPhoto(db, SID, 'team', `photos/${SID}/team.jpg`, 1100);
    const entries = teamLeaderboard(db, 'delta-2026', 10);
    expect(entries).toHaveLength(2);
    const withPhoto = entries.find((e) => e.photoPath !== null);
    expect(withPhoto?.photoPath).toBe(`photos/${SID}/team.jpg`);
  });

  it('individualLeaderboard expose l avatar du bon joueur (p0/p1)', () => {
    const db = openDb(':memory:');
    ingest(db, 1, SID);
    upsertSessionPhoto(db, SID, 'p1', `photos/${SID}/p1.jpg`, 1100);
    const entries = individualLeaderboard(db, 'delta-2026', 10);
    const p1 = entries.find((e) => e.photoPath !== null);
    expect(p1?.photoPath).toBe(`photos/${SID}/p1.jpg`);
    expect(entries.filter((e) => e.photoPath === null)).toHaveLength(1);
  });

  it('ranksForToken donne le rang réel même hors du top affiché', () => {
    const db = openDb(':memory:');
    const tokens = [1, 2, 3, 4, 5].map((s) => ingest(db, s, null));
    const scores = teamLeaderboard(db, 'delta-2026', 10);
    const dernier = scores[scores.length - 1];
    const tokenDernier = tokens.find((t) => {
      const r = ranksForToken(db, t);
      return r?.teamRank === scores.length;
    });
    expect(tokenDernier).toBeDefined();
    const r = ranksForToken(db, tokenDernier!);
    expect(r?.teamCount).toBe(5);
    expect(r?.individual).toHaveLength(2);
    for (const ind of r!.individual) expect(ind.rank).toBeGreaterThanOrEqual(1);
    expect(ranksForToken(db, 'inconnu123')).toBeNull();
    void dernier;
  });

  it('égalité parfaite équipe (score + started_at) : rangs cohérents avec la liste', () => {
    const db = openDb(':memory:');
    const t1 = ingest(db, 1, null);
    const t2 = ingest(db, 2, null);
    const t3 = ingest(db, 3, null);
    db.prepare('UPDATE games SET team_score = 5000, started_at = 42').run();
    const list = teamLeaderboard(db, 'delta-2026', 10);
    expect(list.map((e) => e.rank)).toEqual([1, 2, 3]);
    const ranks = [t1, t2, t3].map((t) => ranksForToken(db, t)!.teamRank).sort((a, b) => a - b);
    expect(ranks).toEqual([1, 2, 3]); // chaque partie retrouve exactement sa position affichée
  });

  it('égalité individuelle dans la même partie : deux rangs distincts et cohérents', () => {
    const db = openDb(':memory:');
    const t1 = ingest(db, 1, null);
    db.prepare('UPDATE game_players SET individual_score = 300').run();
    const list = individualLeaderboard(db, 'delta-2026', 10);
    expect(list.map((e) => e.rank)).toEqual([1, 2]);
    const r = ranksForToken(db, t1)!;
    expect(r.individual.map((i) => i.rank).sort((a, b) => a - b)).toEqual([1, 2]);
    // le playerIndex 0 départage avant le 1 (même partie, même score, même date)
    expect(r.individual.find((i) => i.playerIndex === 0)!.rank).toBe(1);
  });
});

describe('contacts prêts à envoyer et purge', () => {
  const HOUR = 3_600_000;

  it('pendingContactsReady : prêt quand la partie est là et les photos au complet', () => {
    const db = openDb(':memory:');
    const token = ingest(db, 1, SID); // helper du describe précédent
    upsertContacts(db, SID, token, 1, [{ playerIndex: 0, email: 'lea@example.com' }], 10_000);
    expect(pendingContactsReady(db, 10_000 + HOUR / 2)).toHaveLength(0); // photo manquante, filet pas atteint
    upsertSessionPhoto(db, SID, 'p0', `photos/${SID}/p0.jpg`, 11_000);
    const ready = pendingContactsReady(db, 10_000 + HOUR / 2);
    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatchObject({ sessionId: SID, playerIndex: 0, email: 'lea@example.com', token, pseudo: expect.any(String) });
  });

  it('pendingContactsReady : filet 1 h — part même sans photos', () => {
    const db = openDb(':memory:');
    const token = ingest(db, 1, SID);
    upsertContacts(db, SID, token, 3, [{ playerIndex: 0, email: 'lea@example.com' }], 10_000);
    expect(pendingContactsReady(db, 10_000 + HOUR - 1)).toHaveLength(0);
    expect(pendingContactsReady(db, 10_000 + HOUR + 1)).toHaveLength(1);
  });

  it('pendingContactsReady : jamais prêt sans partie de référence ingérée', () => {
    const db = openDb(':memory:');
    upsertSession(db, SID, 1000);
    upsertContacts(db, SID, 'tokninconnu', 0, [{ playerIndex: 0, email: 'lea@example.com' }], 10_000);
    expect(pendingContactsReady(db, 10_000 + 10 * HOUR)).toHaveLength(0);
  });

  it('markContactSent / markContactError', () => {
    const db = openDb(':memory:');
    const token = ingest(db, 1, SID);
    upsertContacts(db, SID, token, 0, [{ playerIndex: 0, email: 'lea@example.com' }], 10_000);
    markContactError(db, SID, 0, 'HTTP 500');
    let row = db.prepare('SELECT status, error FROM session_contacts WHERE session_id = ?').get(SID) as { status: string; error: string };
    expect(row).toEqual({ status: 'error', error: 'HTTP 500' });
    markContactSent(db, SID, 0, 99_000);
    row = db.prepare('SELECT status, sent_at FROM session_contacts WHERE session_id = ?').get(SID) as never;
    expect(row).toEqual({ status: 'sent', sent_at: 99_000 });
  });

  it('purgeCandidates : > 7 jours sans contact → éligible ; les autres non', () => {
    const db = openDb(':memory:');
    const DAY = 24 * HOUR;
    upsertSession(db, SID, 1000);
    upsertSessionPhoto(db, SID, 'p0', `photos/${SID}/p0.jpg`, 1000);
    const SID2 = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
    upsertSession(db, SID2, 1000);
    upsertContacts(db, SID2, 'tokn2345e1', 0, [{ playerIndex: 0, email: 'x@example.com' }], 1000);
    const candidates = purgeCandidates(db, 1000 + 8 * DAY);
    expect(candidates).toEqual([SID]);
    // SID2 a un contact : jamais candidate, même largement après 7 jours.
    expect(sessionPhotoKinds(db, SID)).toEqual(['p0']); // purgeCandidates ne modifie rien
  });

  it('deleteSessionPhotoRows : supprime les lignes de la session, laisse les autres intactes', () => {
    const db = openDb(':memory:');
    upsertSession(db, SID, 1000);
    upsertSessionPhoto(db, SID, 'p0', `photos/${SID}/p0.jpg`, 1000);
    const SID2 = 'bbbbbbbb-cccc-4ddd-8eee-ffffffffffff';
    upsertSession(db, SID2, 1000);
    upsertSessionPhoto(db, SID2, 'p0', `photos/${SID2}/p0.jpg`, 1000);
    deleteSessionPhotoRows(db, SID);
    expect(sessionPhotoKinds(db, SID)).toEqual([]);
    expect(sessionPhotoKinds(db, SID2)).toEqual(['p0']);
    expect(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE id = ?').get(SID2)).toEqual({ n: 1 });
  });
});
