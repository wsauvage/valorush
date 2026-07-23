// Persistance SQLite — le GameLog JSON complet est la source de vérité
// (colonne log) ; les colonnes dérivées ne servent qu'aux requêtes.
import Database from 'better-sqlite3';

export interface GamePlayerRow {
  pseudo: string;
  individualScore: number;
  survived: 0 | 1;
  profile: string;
  algoVersion: string;
}

export interface GameRow {
  id: string;
  token: string;
  eventKey: string;
  borneId: string;
  startupName: string;
  teamScore: number;
  reason: string;
  startedAt: number;
  syncedAt: number;
  log: string;
  players: [GamePlayerRow, GamePlayerRow];
}

export function openDb(path: string): Database.Database {
  const db = new Database(path);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      token TEXT NOT NULL UNIQUE,
      event_key TEXT NOT NULL,
      borne_id TEXT NOT NULL,
      startup_name TEXT NOT NULL,
      team_score INTEGER NOT NULL,
      reason TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      synced_at INTEGER NOT NULL,
      log TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS game_players (
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      player_index INTEGER NOT NULL CHECK (player_index IN (0, 1)),
      pseudo TEXT NOT NULL,
      individual_score INTEGER NOT NULL,
      survived INTEGER NOT NULL,
      profile TEXT NOT NULL,
      algo_version TEXT NOT NULL,
      PRIMARY KEY (game_id, player_index)
    );
    CREATE INDEX IF NOT EXISTS idx_games_event_score ON games(event_key, team_score DESC);
    CREATE INDEX IF NOT EXISTS idx_players_score ON game_players(individual_score DESC);
  `);
  return db;
}

export function upsertGame(db: Database.Database, row: GameRow): void {
  const insertGame = db.prepare(`
    INSERT INTO games (id, token, event_key, borne_id, startup_name, team_score, reason, started_at, synced_at, log)
    VALUES (@id, @token, @eventKey, @borneId, @startupName, @teamScore, @reason, @startedAt, @syncedAt, @log)
    ON CONFLICT(id) DO UPDATE SET
      token = excluded.token, event_key = excluded.event_key, borne_id = excluded.borne_id,
      startup_name = excluded.startup_name, team_score = excluded.team_score, reason = excluded.reason,
      started_at = excluded.started_at, synced_at = excluded.synced_at, log = excluded.log
  `);
  const insertPlayer = db.prepare(`
    INSERT INTO game_players (game_id, player_index, pseudo, individual_score, survived, profile, algo_version)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(game_id, player_index) DO UPDATE SET
      pseudo = excluded.pseudo, individual_score = excluded.individual_score,
      survived = excluded.survived, profile = excluded.profile, algo_version = excluded.algo_version
  `);
  // better-sqlite3 est strict sur les paramètres nommés : on écarte `players`
  // (qui n'est pas une colonne) avant le bind.
  const { players, ...gameCols } = row;
  db.transaction(() => {
    insertGame.run(gameCols);
    row.players.forEach((p, i) => {
      insertPlayer.run(row.id, i, p.pseudo, p.individualScore, p.survived, p.profile, p.algoVersion);
    });
  })();
}

function rowFromRecord(db: Database.Database, g: Record<string, unknown>): GameRow {
  const players = db
    .prepare('SELECT * FROM game_players WHERE game_id = ? ORDER BY player_index')
    .all(g.id) as Record<string, unknown>[];
  return {
    id: g.id as string,
    token: g.token as string,
    eventKey: g.event_key as string,
    borneId: g.borne_id as string,
    startupName: g.startup_name as string,
    teamScore: g.team_score as number,
    reason: g.reason as string,
    startedAt: g.started_at as number,
    syncedAt: g.synced_at as number,
    log: g.log as string,
    players: players.map((p) => ({
      pseudo: p.pseudo as string,
      individualScore: p.individual_score as number,
      survived: p.survived as 0 | 1,
      profile: p.profile as string,
      algoVersion: p.algo_version as string,
    })) as GameRow['players'],
  };
}

export function getGameByToken(db: Database.Database, token: string): GameRow | null {
  const g = db.prepare('SELECT * FROM games WHERE token = ?').get(token) as Record<string, unknown> | undefined;
  if (!g) return null;
  return rowFromRecord(db, g);
}

export function getGameById(db: Database.Database, id: string): GameRow | null {
  const g = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!g) return null;
  return rowFromRecord(db, g);
}

export interface TeamEntry {
  rank: number;
  startupName: string;
  pseudos: [string, string];
  teamScore: number;
  startedAt: number;
}

export interface IndividualEntry {
  rank: number;
  pseudo: string;
  individualScore: number;
  startupName: string;
}

export function teamLeaderboard(db: Database.Database, eventKey: string, limit: number): TeamEntry[] {
  const rows = db
    .prepare(
      `SELECT g.startup_name, g.team_score, g.started_at,
              MAX(CASE WHEN p.player_index = 0 THEN p.pseudo END) AS p0,
              MAX(CASE WHEN p.player_index = 1 THEN p.pseudo END) AS p1
       FROM games g JOIN game_players p ON p.game_id = g.id
       WHERE g.event_key = ?
       GROUP BY g.id ORDER BY g.team_score DESC, g.started_at ASC LIMIT ?`,
    )
    .all(eventKey, limit) as Record<string, unknown>[];
  return rows.map((r, i) => ({
    rank: i + 1,
    startupName: r.startup_name as string,
    pseudos: [r.p0 as string, r.p1 as string],
    teamScore: r.team_score as number,
    startedAt: r.started_at as number,
  }));
}

export function individualLeaderboard(db: Database.Database, eventKey: string, limit: number): IndividualEntry[] {
  const rows = db
    .prepare(
      `SELECT p.pseudo, p.individual_score, g.startup_name
       FROM game_players p JOIN games g ON g.id = p.game_id
       WHERE g.event_key = ?
       ORDER BY p.individual_score DESC, g.started_at ASC LIMIT ?`,
    )
    .all(eventKey, limit) as Record<string, unknown>[];
  return rows.map((r, i) => ({
    rank: i + 1,
    pseudo: r.pseudo as string,
    individualScore: r.individual_score as number,
    startupName: r.startup_name as string,
  }));
}
