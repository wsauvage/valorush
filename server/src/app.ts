import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import Database from 'better-sqlite3';
import { z } from 'zod';
import { createReadStream, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { getGameById, getGameByToken, individualLeaderboard, ranksForToken, sessionPhotoPaths, teamLeaderboard, upsertGame, upsertSession, setSessionMeta, upsertSessionPhoto, upsertContacts, type PhotoKind } from './db';
import { IngestError, ingestSchema, toGameRow } from './ingest';
import { duoVerdict } from '../../game/src/profile/duo';
import { AXIS_KEYS, DEFAULT_PROFILE_TUNING, type AxisKey } from '../../game/src/profile/tuning';
import type { OceanScores } from '../../game/src/profile/ocean';
import type { PlayerProfile } from '../../game/src/profile/index';

export interface AppOptions {
  db: Database.Database;
  apiKey: string;
  publicBaseUrl: string;
  defaultEventKey: string;
  photosDir: string;
  /** Dossier de la vitrine statique (server/deploy/public en local, /var/www/valorush/public
   *  en prod — cf. index.ts) : sert `p/index.html` sous GET /p/:token. Absent → 404 (nginx
   *  shadowe cette route en prod avant même qu'elle n'atteigne l'API, cf. nginx-valorush.conf). */
  publicDir?: string;
  /** Horloge injectable (tests). */
  now?: () => number;
}

// Reconstruit un OceanScores minimal (seul `.score` est lu par duoVerdict) à partir
// du profil déjà stocké en base — plutôt que de re-parser tout le GameLog et
// rejouer computeProfile : mêmes valeurs (round3 près), car le profil stocké a été
// calculé sur CE MÊME log par la borne à l'ingestion (server/src/ingest.ts).
function toOceanScores(ocean: Record<AxisKey, number>): OceanScores {
  const out = {} as OceanScores;
  for (const axis of AXIS_KEYS) out[axis] = { score: ocean[axis], present: 1, lowConfidence: false };
  return out;
}

export function buildApp(opts: AppOptions): FastifyInstance {
  const now = opts.now ?? (() => Date.now());
  const app = Fastify({ logger: true, bodyLimit: 2 * 1024 * 1024 });

  // Upload photo : le body est le JPEG brut (contrat borne, plan 1).
  app.addContentTypeParser('image/jpeg', { parseAs: 'buffer', bodyLimit: 1024 * 1024 }, (_req, body, done) =>
    done(null, body),
  );

  // CORS : l'API est appelée depuis la WebView Capacitor (origine
  // https://localhost sur Android) et depuis le dev/vitrine (localhost:5174,
  // autre port/domaine que l'API). Origine reflétée (origin: true) plutôt que
  // liste blanche : l'API est publique en lecture (leaderboard, /api/games/:token)
  // et l'écriture (POST /api/games) est déjà protégée par x-api-key, donc
  // aucune info sensible n'est exposée en autorisant toute origine à lire/poster.
  app.register(cors, {
    origin: true,
    methods: ['GET', 'POST'],
    allowedHeaders: ['content-type', 'x-api-key'],
  });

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
      // toGameRow est de la dérivation pure sur un log qui a déjà passé le
      // schéma zod superficiel : tout throw ici (IngestError ou autre, ex.
      // accès à un champ absent d'un game_over incomplet) signale un log
      // inexploitable, jamais une erreur serveur.
      const reason = e instanceof IngestError ? e.message : 'derivation_failed';
      req.log.warn({ id: parsed.data.id, reason }, 'GameLog rejeté (contenu)');
      return reply.code(400).send({ error: 'invalid_log', reason });
    }
    // Idempotence jugée sur l'id (UUID), pas sur le token : le token peut
    // changer d'un envoi à l'autre (retry côté borne) sans que ce soit une
    // nouvelle partie. Si la partie existe déjà, on conserve le token déjà
    // distribué (l'URL/QR a pu être partagée) plutôt que celui du nouvel envoi.
    const existing = getGameById(opts.db, row.id);
    if (existing) {
      row.token = existing.token;
      // Retry borne : un re-envoi sans sessionId ne doit jamais délier la session
      // déjà enregistrée. S'il en porte un autre, dernière écriture gagne — l'ancienne
      // session reste en base (photos/contact déjà rattachés deviennent invisibles
      // depuis la partie ; purge 7 j si la session n'a pas de contact), choix assumé.
      row.sessionId = row.sessionId ?? existing.sessionId;
    }
    try {
      upsertGame(opts.db, row);
    } catch (e) {
      // Cas résiduel : id nouveau dont le token entre en collision avec un
      // token existant (UNIQUE(token)) — astronomiquement improbable avec des
      // tokens aléatoires 31^10, mais on répond proprement plutôt qu'un 500.
      if (e instanceof Database.SqliteError && e.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        req.log.warn({ id: row.id, token: row.token }, 'Conflit de token à l’insertion');
        return reply.code(409).send({ error: 'token_conflict' });
      }
      throw e;
    }
    // Session APRÈS le succès de la partie : une requête en échec (409) ne doit pas
    // committer de session fantôme. L'ordre inverse (partie sans ligne session le temps
    // d'un crash) est toléré : pas de FK appliquée, jointures LEFT partout.
    if (row.sessionId) {
      upsertSession(opts.db, row.sessionId, now());
      setSessionMeta(opts.db, row.sessionId, row.eventKey, row.borneId);
    }
    return reply.code(existing ? 200 : 201).send({ token: row.token, url: `${opts.publicBaseUrl}/p/${row.token}` });
  });

  // sessionId sert de nom de dossier : UUID strict obligatoire (jamais de chemin client brut).
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
  const PHOTO_KINDS = new Set(['p0', 'p1', 'team']);

  app.post('/api/sessions/:id/photos', async (req, reply) => {
    if (req.headers['x-api-key'] !== opts.apiKey) return reply.code(401).send({ error: 'unauthorized' });
    const { id } = req.params as { id: string };
    const { kind } = req.query as { kind?: string };
    if (!UUID_RE.test(id)) return reply.code(400).send({ error: 'invalid_session_id' });
    if (!kind || !PHOTO_KINDS.has(kind)) return reply.code(400).send({ error: 'invalid_kind' });
    const body = req.body as Buffer;
    // La borne n'envoie que des JPEG canvas : magic bytes stricts. Sans ça, la clé
    // API (embarquée dans l'APK, extractible) permettrait d'héberger n'importe quel
    // contenu servi publiquement sous /photos/.
    if (!Buffer.isBuffer(body) || body.length < 4 || body[0] !== 0xff || body[1] !== 0xd8 || body[2] !== 0xff) {
      return reply.code(400).send({ error: 'invalid_jpeg' });
    }
    const dir = join(opts.photosDir, id);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${kind}.jpg`), body);
    upsertSession(opts.db, id, now());
    upsertSessionPhoto(opts.db, id, kind as PhotoKind, `photos/${id}/${kind}.jpg`, now());
    return reply.code(201).send({ url: `${opts.publicBaseUrl}/photos/${id}/${kind}.jpg` });
  });

  const contactSchema = z.object({
    referenceToken: z.string().regex(/^[a-z0-9]{8,16}$/),
    photosExpected: z.number().int().min(0).max(3),
    emails: z
      .array(z.object({ playerIndex: z.union([z.literal(0), z.literal(1)]), email: z.string().email().max(254) }))
      .min(1)
      .max(2)
      // Un email par fondateur : un doublon de playerIndex violerait la PK en base (500 SQL exposé).
      .refine((es) => new Set(es.map((e) => e.playerIndex)).size === es.length),
  });

  app.post('/api/sessions/:id/contact', async (req, reply) => {
    if (req.headers['x-api-key'] !== opts.apiKey) return reply.code(401).send({ error: 'unauthorized' });
    const { id } = req.params as { id: string };
    if (!UUID_RE.test(id)) return reply.code(400).send({ error: 'invalid_session_id' });
    const parsed = contactSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_payload' });
    upsertSession(opts.db, id, now());
    const outcome = upsertContacts(
      opts.db, id, parsed.data.referenceToken, parsed.data.photosExpected, parsed.data.emails, now(),
    );
    return reply.code(outcome === 'created' ? 201 : 200).send({ ok: true });
  });

  app.get('/api/health', async () => ({ ok: true }));

  // Chemin relatif (`photos/...`) stocké en base → URL absolue servie au client.
  const photoUrl = (path: string | null): string | null => (path ? `${opts.publicBaseUrl}/${path}` : null);

  const leaderboardQuery = z.object({
    scope: z.enum(['team', 'individual']).default('team'),
    event: z.string().min(1).max(64).default(opts.defaultEventKey),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    token: z.string().regex(/^[a-z0-9]{8,16}$/).optional(),
  });

  app.get('/api/leaderboard', async (req, reply) => {
    const parsed = leaderboardQuery.safeParse(req.query);
    if (!parsed.success) return reply.code(400).send({ error: 'invalid_query' });
    const { scope, event, limit } = parsed.data;
    const raw =
      scope === 'team' ? teamLeaderboard(opts.db, event, limit) : individualLeaderboard(opts.db, event, limit);
    const entries = raw.map(({ photoPath, ...e }) => ({ ...e, photoUrl: photoUrl(photoPath) }));
    const you = parsed.data.token ? ranksForToken(opts.db, parsed.data.token) : null;
    return { event, scope, entries, ...(you ? { you } : {}) };
  });

  app.get('/api/games/:token', async (req, reply) => {
    const { token } = req.params as { token: string };
    const row = getGameByToken(opts.db, token);
    if (!row) return reply.code(404).send({ error: 'not_found' });
    // Chemin réellement stocké (session_photos.path), jamais reconstruit par
    // convention `photos/{sid}/{kind}.jpg` : cette convention n'est vraie que
    // pour les photos uploadées par la route actuelle, pas en général (migration,
    // extension différente...).
    const paths = row.sessionId ? sessionPhotoPaths(opts.db, row.sessionId) : {};
    const photo = (k: PhotoKind): string | null => (paths[k] ? `${opts.publicBaseUrl}/${paths[k]}` : null);
    const profiles = row.players.map((p) => JSON.parse(p.profile) as PlayerProfile) as [PlayerProfile, PlayerProfile];
    // Verdict duo (plan photos-emails Task 3 §1) : les deux profils stockés viennent
    // du même log (celui de CETTE partie) — reconstruire les entrées OCEAN à partir
    // d'eux reproduit exactement le calcul fait par la borne à l'ingestion.
    const duo = duoVerdict(
      toOceanScores(profiles[0].ocean),
      toOceanScores(profiles[1].ocean),
      profiles[0].metrics,
      profiles[1].metrics,
      DEFAULT_PROFILE_TUNING,
    );
    return {
      startupName: row.startupName,
      eventKey: row.eventKey,
      startedAt: row.startedAt,
      teamScore: row.teamScore,
      reason: row.reason,
      players: row.players.map((p) => ({
        pseudo: p.pseudo,
        individualScore: p.individualScore,
        survived: p.survived === 1,
        profile: JSON.parse(p.profile),
      })),
      photos: { p0: photo('p0'), p1: photo('p1'), team: photo('team') },
      duo,
    };
  });

  // Service statique local (plan photos-emails Task 3 §2) : en prod nginx sert
  // /photos/ et /p/ directement (nginx-valorush.conf) et ces deux routes ne sont
  // jamais atteintes — elles existent pour que le local reproduise fidèlement le
  // comportement prod sans dépendre de nginx (npx tsx src/index.ts suffit).

  const PHOTO_FILE_RE = /^(p0|p1|team)\.jpg$/;

  app.get('/photos/:sid/:file', async (req, reply) => {
    const { sid, file } = req.params as { sid: string; file: string };
    if (!UUID_RE.test(sid) || !PHOTO_FILE_RE.test(file)) return reply.code(404).send();
    const filePath = join(opts.photosDir, sid, file);
    if (!existsSync(filePath)) return reply.code(404).send();
    reply.type('image/jpeg');
    return reply.send(createReadStream(filePath));
  });

  // Assets de la vitrine (emblème, illustrations de profil, polices — refonte design
  // « identité du jeu ») : en prod nginx sert /art/ et /fonts/ directement depuis
  // publicDir (location / + try_files, nginx-valorush.conf) et ces routes ne sont
  // jamais atteintes. Elles existent pour que le local (sans nginx) reproduise le
  // même comportement. Whitelist stricte du nom de fichier (pas de dossier client,
  // pas de traversée de chemin) : seuls des noms slug + extension attendue passent.
  const ART_FILE_RE = /^[a-z0-9-]+\.(png|svg)$/;
  const FONT_FILE_RE = /^[a-z0-9-]+\.woff2$/;
  const CONTENT_TYPES: Record<string, string> = {
    png: 'image/png',
    svg: 'image/svg+xml',
    woff2: 'font/woff2',
  };

  app.get('/art/:file', async (req, reply) => {
    const { file } = req.params as { file: string };
    if (!ART_FILE_RE.test(file)) return reply.code(404).send();
    if (!opts.publicDir) return reply.code(404).send();
    const filePath = join(opts.publicDir, 'art', file);
    if (!existsSync(filePath)) return reply.code(404).send();
    reply.type(CONTENT_TYPES[file.split('.').pop() as string]);
    return reply.send(createReadStream(filePath));
  });

  app.get('/fonts/:file', async (req, reply) => {
    const { file } = req.params as { file: string };
    if (!FONT_FILE_RE.test(file)) return reply.code(404).send();
    if (!opts.publicDir) return reply.code(404).send();
    const filePath = join(opts.publicDir, 'fonts', file);
    if (!existsSync(filePath)) return reply.code(404).send();
    reply.type(CONTENT_TYPES.woff2);
    return reply.send(createReadStream(filePath));
  });

  app.get('/p/:token', async (_req, reply) => {
    // Un seul fichier HTML sert tous les tokens : le JS de la page lit le token
    // dans location.pathname et appelle l'API en client (aucune validation ici).
    if (!opts.publicDir) return reply.code(404).send();
    const filePath = join(opts.publicDir, 'p', 'index.html');
    if (!existsSync(filePath)) return reply.code(404).send();
    reply.type('text/html');
    return reply.send(createReadStream(filePath));
  });

  return app;
}
