import { describe, expect, it } from 'vitest';
import { playBotGame } from '../../game/scripts/botGame';
import { IngestError, ingestSchema, toGameRow } from './ingest';

const valid = () => ({
  id: '11111111-2222-4333-8444-555555555555',
  token: 'abcd2345ef',
  borneId: 'borne-1',
  log: playBotGame(4, 0.5, 7).log,
});

describe('ingest', () => {
  it('accepte un envoi valide et dérive les colonnes du log', () => {
    const body = ingestSchema.parse(valid());
    const row = toGameRow(body, 'delta-2026', 1_753_300_000_000);
    expect(row.eventKey).toBe('delta-2026');
    expect(row.startedAt).toBe(body.log.startedAtEpochMs);
    expect(row.players[0].pseudo).toBe('A');
    expect(JSON.parse(row.players[0].profile).algoVersion).toBe('ocean-1');
    const gameOver = body.log.events.at(-1);
    expect(row.teamScore).toBe(gameOver?.t === 'game_over' ? gameOver.teamScore : NaN);
  });

  it('rejette un id non-UUID, un token hors format, une version inconnue', () => {
    expect(ingestSchema.safeParse({ ...valid(), id: 'pas-un-uuid' }).success).toBe(false);
    expect(ingestSchema.safeParse({ ...valid(), token: 'a' }).success).toBe(false);
    expect(ingestSchema.safeParse({ ...valid(), log: { ...valid().log, version: 2 } }).success).toBe(false);
  });

  it('rejette un log sans game_over (partie non terminée)', () => {
    const log = valid().log;
    const truncated = { ...log, events: log.events.slice(0, -1) };
    const body = ingestSchema.parse({ ...valid(), log: truncated });
    expect(() => toGameRow(body, 'delta-2026', 0)).toThrow(IngestError);
  });
});
