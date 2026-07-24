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
  sessionId: string | null;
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
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      event_key TEXT,
      borne_id TEXT,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS session_photos (
      session_id TEXT NOT NULL REFERENCES sessions(id),
      kind TEXT NOT NULL CHECK (kind IN ('p0', 'p1', 'team')),
      path TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (session_id, kind)
    );
    CREATE TABLE IF NOT EXISTS session_contacts (
      session_id TEXT NOT NULL REFERENCES sessions(id),
      player_index INTEGER NOT NULL CHECK (player_index IN (0, 1)),
      email TEXT NOT NULL,
      reference_token TEXT NOT NULL,
      photos_expected INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'error')),
      error TEXT,
      created_at INTEGER NOT NULL,
      sent_at INTEGER,
      PRIMARY KEY (session_id, player_index)
    );
  `);
  // Migration : la table games date d'avant les sessions (base VPS en service).
  const gameCols = db.prepare(`PRAGMA table_info(games)`).all() as { name: string }[];
  if (!gameCols.some((c) => c.name === 'session_id')) {
    db.exec(`ALTER TABLE games ADD COLUMN session_id TEXT`);
  }
  return db;
}

export function upsertGame(db: Database.Database, row: GameRow): void {
  const insertGame = db.prepare(`
    INSERT INTO games (id, token, event_key, borne_id, startup_name, team_score, reason, started_at, synced_at, log, session_id)
    VALUES (@id, @token, @eventKey, @borneId, @startupName, @teamScore, @reason, @startedAt, @syncedAt, @log, @sessionId)
    ON CONFLICT(id) DO UPDATE SET
      token = excluded.token, event_key = excluded.event_key, borne_id = excluded.borne_id,
      startup_name = excluded.startup_name, team_score = excluded.team_score, reason = excluded.reason,
      started_at = excluded.started_at, synced_at = excluded.synced_at, log = excluded.log, session_id = excluded.session_id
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
    sessionId: (g.session_id as string | null) ?? null,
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
  photoPath: string | null;
}

export interface IndividualEntry {
  rank: number;
  pseudo: string;
  individualScore: number;
  startupName: string;
  photoPath: string | null;
}

export function teamLeaderboard(db: Database.Database, eventKey: string, limit: number): TeamEntry[] {
  // Départage total (score, started_at, id) : sans le id en dernier recours, deux
  // parties à égalité parfaite de score et de date se voient attribuer un ordre
  // arbitraire (SQLite) qui peut différer entre cet ORDER BY et celui de
  // ranksForToken ci-dessous — le rang affiché doit être exactement reproductible
  // par le calcul, même à égalité parfaite.
  const rows = db
    .prepare(
      `SELECT g.startup_name, g.team_score, g.started_at, g.session_id,
              MAX(CASE WHEN p.player_index = 0 THEN p.pseudo END) AS p0,
              MAX(CASE WHEN p.player_index = 1 THEN p.pseudo END) AS p1,
              MAX(tp.path) AS team_photo
       FROM games g JOIN game_players p ON p.game_id = g.id
       LEFT JOIN session_photos tp ON tp.session_id = g.session_id AND tp.kind = 'team'
       WHERE g.event_key = ?
       GROUP BY g.id ORDER BY g.team_score DESC, g.started_at ASC, g.id ASC LIMIT ?`,
    )
    .all(eventKey, limit) as Record<string, unknown>[];
  return rows.map((r, i) => ({
    rank: i + 1,
    startupName: r.startup_name as string,
    pseudos: [r.p0 as string, r.p1 as string],
    teamScore: r.team_score as number,
    startedAt: r.started_at as number,
    photoPath: (r.team_photo as string | null) ?? null,
  }));
}

export function individualLeaderboard(db: Database.Database, eventKey: string, limit: number): IndividualEntry[] {
  // Même logique de départage total qu'en équipe, + player_index en dernier
  // recours : deux joueurs de la même partie peuvent être à égalité parfaite
  // de score et de started_at (c'est la même partie), mais doivent obtenir
  // deux rangs distincts, identiques à ceux de ranksForToken.
  const rows = db
    .prepare(
      `SELECT p.pseudo, p.individual_score, g.startup_name, ap.path AS avatar
       FROM game_players p JOIN games g ON g.id = p.game_id
       LEFT JOIN session_photos ap ON ap.session_id = g.session_id AND ap.kind = 'p' || p.player_index
       WHERE g.event_key = ?
       ORDER BY p.individual_score DESC, g.started_at ASC, g.id ASC, p.player_index ASC LIMIT ?`,
    )
    .all(eventKey, limit) as Record<string, unknown>[];
  return rows.map((r, i) => ({
    rank: i + 1,
    pseudo: r.pseudo as string,
    individualScore: r.individual_score as number,
    startupName: r.startup_name as string,
    photoPath: (r.avatar as string | null) ?? null,
  }));
}

/** Rang réel d'une partie (et de ses joueurs) dans son événement — même ordre que les classements. */
export function ranksForToken(
  db: Database.Database,
  token: string,
): { teamRank: number; teamCount: number; individual: { playerIndex: 0 | 1; rank: number }[] } | null {
  const game = getGameByToken(db, token);
  if (!game) return null;
  // "Meilleur que" doit reproduire exactement l'ORDER BY de teamLeaderboard
  // (score DESC, started_at ASC, id ASC) : un rang affiché doit être exactement
  // reproductible par ce calcul, même à égalité parfaite de score et de date.
  const better = db
    .prepare(
      `SELECT COUNT(*) AS n FROM games
       WHERE event_key = ? AND (
         team_score > ?
         OR (team_score = ? AND started_at < ?)
         OR (team_score = ? AND started_at = ? AND id < ?)
       )`,
    )
    .get(game.eventKey, game.teamScore, game.teamScore, game.startedAt, game.teamScore, game.startedAt, game.id) as {
    n: number;
  };
  const total = db.prepare('SELECT COUNT(*) AS n FROM games WHERE event_key = ?').get(game.eventKey) as { n: number };
  const individual = ([0, 1] as const).map((p) => {
    const score = game.players[p].individualScore;
    // Même départage total qu'individualLeaderboard (score DESC, started_at ASC,
    // id ASC, player_index ASC) : deux joueurs de la même partie à égalité
    // parfaite obtiennent deux rangs distincts, cohérents avec la liste.
    const b = db
      .prepare(
        `SELECT COUNT(*) AS n FROM game_players gp JOIN games gg ON gg.id = gp.game_id
         WHERE gg.event_key = ? AND (
           gp.individual_score > ?
           OR (gp.individual_score = ? AND gg.started_at < ?)
           OR (gp.individual_score = ? AND gg.started_at = ? AND (gg.id < ? OR (gg.id = ? AND gp.player_index < ?)))
         )`,
      )
      .get(
        game.eventKey,
        score,
        score,
        game.startedAt,
        score,
        game.startedAt,
        game.id,
        game.id,
        p,
      ) as { n: number };
    return { playerIndex: p, rank: b.n + 1 };
  });
  return { teamRank: better.n + 1, teamCount: total.n, individual };
}

// ------------------------------------------------------------- sessions & photos

export type PhotoKind = 'p0' | 'p1' | 'team';

/** Crée la session si absente — le premier arrivé (photo, partie ou contact) la crée. */
export function upsertSession(db: Database.Database, id: string, now: number): void {
  db.prepare('INSERT OR IGNORE INTO sessions (id, created_at) VALUES (?, ?)').run(id, now);
}

/** Renseigné à l'ingestion d'une partie : la session hérite de l'event/borne de sa partie. */
export function setSessionMeta(db: Database.Database, id: string, eventKey: string, borneId: string): void {
  db.prepare('UPDATE sessions SET event_key = ?, borne_id = ? WHERE id = ?').run(eventKey, borneId, id);
}

export function upsertSessionPhoto(
  db: Database.Database,
  sessionId: string,
  kind: PhotoKind,
  path: string,
  now: number,
): void {
  db.prepare(
    `INSERT INTO session_photos (session_id, kind, path, created_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(session_id, kind) DO UPDATE SET path = excluded.path, created_at = excluded.created_at`,
  ).run(sessionId, kind, path, now);
}

export function sessionPhotoKinds(db: Database.Database, sessionId: string): PhotoKind[] {
  return (db.prepare('SELECT kind FROM session_photos WHERE session_id = ?').all(sessionId) as { kind: PhotoKind }[]).map(
    (r) => r.kind,
  );
}

/** Chemin réellement stocké par kind — jamais reconstruit par convention (le kind
 *  ne garantit ni l'extension ni le sous-dossier réels du fichier sur disque). */
export function sessionPhotoPaths(db: Database.Database, sessionId: string): Partial<Record<PhotoKind, string>> {
  const rows = db.prepare('SELECT kind, path FROM session_photos WHERE session_id = ?').all(sessionId) as {
    kind: PhotoKind;
    path: string;
  }[];
  const paths: Partial<Record<PhotoKind, string>> = {};
  for (const r of rows) paths[r.kind] = r.path;
  return paths;
}

/** Enregistre/remplace les emails d'une session. Refuse d'écraser dès qu'un envoi est parti. */
export function upsertContacts(
  db: Database.Database,
  sessionId: string,
  referenceToken: string,
  photosExpected: number,
  emails: { playerIndex: 0 | 1; email: string }[],
  now: number,
): 'created' | 'already_sent' {
  const sent = db
    .prepare(`SELECT COUNT(*) AS n FROM session_contacts WHERE session_id = ? AND status = 'sent'`)
    .get(sessionId) as { n: number };
  if (sent.n > 0) return 'already_sent';
  const insert = db.prepare(
    `INSERT INTO session_contacts (session_id, player_index, email, reference_token, photos_expected, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  db.transaction(() => {
    db.prepare('DELETE FROM session_contacts WHERE session_id = ?').run(sessionId);
    for (const e of emails) insert.run(sessionId, e.playerIndex, e.email, referenceToken, photosExpected, now);
  })();
  return 'created';
}

// -------------------------------------------------------------- jobs de fond

export interface ReadyContact {
  sessionId: string;
  playerIndex: 0 | 1;
  email: string;
  token: string;
  pseudo: string;
}

const CONTACT_GRACE_MS = 3_600_000; // filet spec §4 : 1 h après la saisie, on envoie même incomplet

/** Contacts pending dont la partie de référence est ingérée ET (photos au complet OU filet 1 h atteint). */
export function pendingContactsReady(db: Database.Database, now: number): ReadyContact[] {
  const rows = db
    .prepare(
      `SELECT c.session_id, c.player_index, c.email, c.reference_token, c.photos_expected, c.created_at,
              g.token AS game_token, gp.pseudo,
              (SELECT COUNT(*) FROM session_photos sp WHERE sp.session_id = c.session_id) AS photo_count
       FROM session_contacts c
       JOIN games g ON g.token = c.reference_token
       JOIN game_players gp ON gp.game_id = g.id AND gp.player_index = c.player_index
       WHERE c.status IN ('pending', 'error')`,
    )
    .all() as Record<string, unknown>[];
  return rows
    .filter(
      (r) =>
        (r.photo_count as number) >= (r.photos_expected as number) ||
        now - (r.created_at as number) >= CONTACT_GRACE_MS,
    )
    .map((r) => ({
      sessionId: r.session_id as string,
      playerIndex: r.player_index as 0 | 1,
      email: r.email as string,
      token: r.game_token as string,
      pseudo: r.pseudo as string,
    }));
}

export function markContactSent(db: Database.Database, sessionId: string, playerIndex: 0 | 1, now: number): void {
  db.prepare(`UPDATE session_contacts SET status = 'sent', sent_at = ?, error = NULL WHERE session_id = ? AND player_index = ?`)
    .run(now, sessionId, playerIndex);
}

export function markContactError(db: Database.Database, sessionId: string, playerIndex: 0 | 1, error: string): void {
  db.prepare(`UPDATE session_contacts SET status = 'error', error = ? WHERE session_id = ? AND player_index = ?`)
    .run(error.slice(0, 500), sessionId, playerIndex);
}

const PURGE_AFTER_MS = 7 * 24 * 3_600_000; // hygiène RGPD spec §5

/** Sessions candidates à la purge RGPD : > 7 jours, aucun contact, au moins une photo.
 *  Ne modifie rien — l'appelant ne committe la disparition en base (deleteSessionPhotoRows)
 *  qu'après avoir supprimé les fichiers avec succès, pour ne jamais laisser d'orphelin disque. */
export function purgeCandidates(db: Database.Database, now: number): string[] {
  return (
    db
      .prepare(
        `SELECT s.id FROM sessions s
         WHERE s.created_at < ? AND NOT EXISTS (SELECT 1 FROM session_contacts c WHERE c.session_id = s.id)
           AND EXISTS (SELECT 1 FROM session_photos p WHERE p.session_id = s.id)`,
      )
      .all(now - PURGE_AFTER_MS) as { id: string }[]
  ).map((r) => r.id);
}

/** À n'appeler qu'après suppression réussie des fichiers : committe la disparition en base. */
export function deleteSessionPhotoRows(db: Database.Database, sessionId: string): void {
  db.prepare('DELETE FROM session_photos WHERE session_id = ?').run(sessionId);
}
