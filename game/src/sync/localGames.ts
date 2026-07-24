// Persistance locale des parties (§13 offline-first) — la borne écrit ici à
// chaque game_over, la file de synchro (syncQueue) envoie au serveur quand le
// réseau le permet. Après synchro on ne garde que le résumé (quota localStorage).
// Storage injectable : les tests tournent en node, sans localStorage.

import type { GameLog } from '../engine/types';

const INDEX_KEY = 'vr:games';
const gameKey = (id: string): string => `vr:game:${id}`;

// Résumés ~300 octets : ce plafond garde le classement du jour lisible tout en bornant l'espace occupé par les parties réglées.
const MAX_SETTLED = 200;

export interface GameSummary {
  startupName: string;
  names: [string, string];
  teamScore: number;
  individualScores: [number, number];
  survived: [boolean, boolean];
  startedAtEpochMs: number;
}

export interface StoredGame {
  id: string;
  token: string;
  status: 'pending' | 'synced' | 'rejected';
  summary: GameSummary;
  log?: GameLog;
  /** Session de jeu (photos/emails) — absent sur les parties d'avant le module photo. */
  sessionId?: string;
}

const defaultStore = (): Storage => window.localStorage;

/** Token public : 10 caractères sans ambigus (pas de 0/o, 1/l/i). */
function makeToken(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

function summarize(log: GameLog): GameSummary {
  const gameStart = log.events.find((e) => e.t === 'game_start');
  const gameOver = log.events.find((e) => e.t === 'game_over');
  if (gameStart?.t !== 'game_start' || gameOver?.t !== 'game_over') {
    throw new Error('GameLog incomplet (game_start/game_over manquant)');
  }
  return {
    startupName: gameStart.startupName,
    names: log.names,
    teamScore: gameOver.teamScore,
    individualScores: gameOver.individualScores,
    survived: gameOver.survived,
    startedAtEpochMs: log.startedAtEpochMs,
  };
}

function readIndex(store: Storage): string[] {
  try {
    return JSON.parse(store.getItem(INDEX_KEY) ?? '[]') as string[];
  } catch {
    return [];
  }
}

function write(store: Storage, game: StoredGame): void {
  // Index d'abord : si le blob échoue ensuite (quota), le pire cas est un id orphelin dans
  // l'index — déjà filtré par allGames() — plutôt qu'un blob invisible occupant l'espace.
  const index = readIndex(store);
  if (!index.includes(game.id)) store.setItem(INDEX_KEY, JSON.stringify([...index, game.id]));
  store.setItem(gameKey(game.id), JSON.stringify(game));
}

/** Supprime les parties non-pending les plus anciennes (par startedAtEpochMs) au-delà de `keepMax`. */
function purgeOldestSettled(store: Storage, keepMax: number): void {
  const settled = allGames(store)
    .filter((g) => g.status !== 'pending')
    .sort((a, b) => a.summary.startedAtEpochMs - b.summary.startedAtEpochMs);
  const excess = settled.length - keepMax;
  if (excess <= 0) return;
  const toRemove = settled.slice(0, excess);
  const removeIds = new Set(toRemove.map((g) => g.id));
  for (const g of toRemove) store.removeItem(gameKey(g.id));
  const index = readIndex(store).filter((id) => !removeIds.has(id));
  store.setItem(INDEX_KEY, JSON.stringify(index));
}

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
  try {
    write(store, game);
  } catch {
    // Quota plein : sauvetage — purge les parties réglées les plus anciennes jusqu'à la
    // moitié du plafond (jamais les pending) puis retente une fois. Si ça échoue encore,
    // ça remonte tel quel : l'appelant (main.ts) sait déjà gérer l'échec de recordGame.
    purgeOldestSettled(store, Math.floor(maxSettled / 2));
    write(store, game);
  }
  purgeOldestSettled(store, maxSettled);
  return game;
}

export function allGames(store: Storage = defaultStore()): StoredGame[] {
  return readIndex(store)
    .map((id) => {
      try {
        return JSON.parse(store.getItem(gameKey(id)) ?? 'null') as StoredGame | null;
      } catch {
        return null;
      }
    })
    .filter((g): g is StoredGame => g !== null);
}

export function pendingGames(store: Storage = defaultStore()): StoredGame[] {
  return allGames(store).filter((g) => g.status === 'pending');
}

function setStatus(id: string, status: StoredGame['status'], store: Storage): void {
  const raw = store.getItem(gameKey(id));
  if (!raw) return;
  const game = JSON.parse(raw) as StoredGame;
  game.status = status;
  if (status === 'synced') delete game.log;
  store.setItem(gameKey(id), JSON.stringify(game));
}

export function markSynced(id: string, store: Storage = defaultStore()): void {
  setStatus(id, 'synced', store);
}

export function markRejected(id: string, store: Storage = defaultStore()): void {
  setStatus(id, 'rejected', store);
}

export function dayLeaderboard(dayStartEpochMs: number, store: Storage = defaultStore()): GameSummary[] {
  return allGames(store)
    .map((g) => g.summary)
    .filter((s) => s.startedAtEpochMs >= dayStartEpochMs)
    .sort((a, b) => b.teamScore - a.teamScore);
}
