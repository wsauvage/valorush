// Validation d'un envoi de partie + dérivation des colonnes depuis le GameLog.
// Validation VOLONTAIREMENT superficielle du log (version, structure, game_over
// présent) : le log complet est stocké tel quel, source de vérité recalculable.
import { z } from 'zod';
import { computeProfile } from '../../game/src/profile/index';
import type { GameLog } from '../../game/src/engine/types';
import type { GameRow } from './db';

export class IngestError extends Error {}

const logSchema = z
  .object({
    version: z.literal(1),
    seed: z.number(),
    startedAtEpochMs: z.number(),
    config: z.record(z.unknown()),
    names: z.tuple([z.string(), z.string()]),
    events: z.array(z.object({ t: z.string() }).passthrough()).min(2),
  })
  .passthrough();

export const ingestSchema = z.object({
  id: z.string().uuid(),
  token: z.string().regex(/^[a-z0-9]{8,16}$/),
  borneId: z.string().min(1).max(64),
  eventKey: z.string().min(1).max(64).optional(),
  sessionId: z.string().uuid().optional(),
  log: logSchema,
});

export type IngestBody = z.infer<typeof ingestSchema>;

export function toGameRow(body: IngestBody, defaultEventKey: string, now: number): GameRow {
  const log = body.log as unknown as GameLog;
  const gameOver = log.events.find((e) => e.t === 'game_over');
  const gameStart = log.events.find((e) => e.t === 'game_start');
  if (!gameOver || gameOver.t !== 'game_over') throw new IngestError('log sans game_over');
  if (!gameStart || gameStart.t !== 'game_start') throw new IngestError('log sans game_start');
  return {
    id: body.id,
    token: body.token,
    eventKey: body.eventKey ?? defaultEventKey,
    borneId: body.borneId,
    startupName: gameStart.startupName || '',
    teamScore: gameOver.teamScore,
    reason: gameOver.reason,
    startedAt: log.startedAtEpochMs,
    syncedAt: now,
    log: JSON.stringify(log),
    sessionId: body.sessionId ?? null,
    players: ([0, 1] as const).map((p) => {
      const profile = computeProfile(log, p);
      return {
        pseudo: log.names[p],
        individualScore: gameOver.individualScores[p],
        survived: (gameOver.survived[p] ? 1 : 0) as 0 | 1,
        profile: JSON.stringify(profile),
        algoVersion: profile.algoVersion,
      };
    }) as GameRow['players'],
  };
}
