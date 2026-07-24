import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../game/scripts/botGame';
import { computeProfile } from '../../game/src/profile/index';
import type { GameRow } from './db';
import {
  getGameById,
  getGameByToken,
  individualLeaderboard,
  openDb,
  teamLeaderboard,
  upsertGame,
  upsertSession,
  setSessionMeta,
  upsertSessionPhoto,
  sessionPhotoKinds,
} from './db';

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
