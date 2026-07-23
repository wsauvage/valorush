import Fastify, { type FastifyInstance } from 'fastify';
import type Database from 'better-sqlite3';
import { getGameByToken, upsertGame } from './db';
import { IngestError, ingestSchema, toGameRow } from './ingest';

export interface AppOptions {
  db: Database.Database;
  apiKey: string;
  publicBaseUrl: string;
  defaultEventKey: string;
  /** Horloge injectable (tests). */
  now?: () => number;
}

export function buildApp(opts: AppOptions): FastifyInstance {
  const now = opts.now ?? (() => Date.now());
  const app = Fastify({ logger: true, bodyLimit: 2 * 1024 * 1024 });

  app.post('/api/games', async (req, reply) => {
    if (req.headers['x-api-key'] !== opts.apiKey) return reply.code(401).send({ error: 'unauthorized' });
    const parsed = ingestSchema.safeParse(req.body);
    if (!parsed.success) {
      req.log.warn({ issues: parsed.error.issues.slice(0, 5) }, 'GameLog rejeté (schéma)');
      return reply.code(400).send({ error: 'invalid_payload' });
    }
    let row;
    try {
      row = toGameRow(parsed.data, opts.defaultEventKey, now());
    } catch (e) {
      if (e instanceof IngestError) {
        req.log.warn({ id: parsed.data.id, reason: e.message }, 'GameLog rejeté (contenu)');
        return reply.code(400).send({ error: 'invalid_log', reason: e.message });
      }
      throw e;
    }
    const existed = getGameByToken(opts.db, row.token) !== null;
    upsertGame(opts.db, row);
    return reply.code(existed ? 200 : 201).send({ token: row.token, url: `${opts.publicBaseUrl}/p/${row.token}` });
  });

  return app;
}
