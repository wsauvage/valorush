// Point d'entrée production — configuration par variables d'environnement
// (fournies par l'ecosystem pm2 sur le VPS, voir server/deploy/).
import { buildApp } from './app';
import { openDb } from './db';
import { startJobs } from './jobs';

const required = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`variable d'environnement manquante : ${name}`);
  return v;
};

const appDb = openDb(required('DB_PATH'));
const photosDir = process.env.PHOTOS_DIR ?? '/var/www/valorush/data/photos';
const publicBaseUrl = process.env.PUBLIC_BASE_URL ?? 'https://valorush.vocaneo.com';
// En prod, nginx sert /photos/ et /p/ directement (nginx-valorush.conf) et
// shadowe ces routes Fastify avant même qu'elles ne soient atteintes — cette
// variable n'existe que pour que le local (sans nginx) reproduise le même
// comportement (plan photos-emails Task 3 §2).
const publicDir = process.env.PUBLIC_DIR ?? '/var/www/valorush/public';

const app = buildApp({
  db: appDb,
  apiKey: required('API_KEY'),
  publicBaseUrl,
  defaultEventKey: process.env.DEFAULT_EVENT_KEY ?? 'delta-2026',
  photosDir,
  publicDir,
});

// Placeholder du template pm2 (server/deploy/) tant que la clé Brevo n'a pas
// été renseignée sur le VPS — traité comme absent, pas comme une vraie clé.
const brevoKey =
  process.env.BREVO_API_KEY && process.env.BREVO_API_KEY !== 'CHANGE_ME_SUR_LE_SERVEUR'
    ? process.env.BREVO_API_KEY
    : null;

startJobs({
  db: appDb,
  photosDir,
  publicBaseUrl,
  brevo: brevoKey
    ? {
        apiKey: brevoKey,
        senderEmail: process.env.BREVO_SENDER_EMAIL ?? 'no-reply@vocaneo.com',
        senderName: process.env.BREVO_SENDER_NAME ?? 'VALORUSH',
      }
    : null,
  log: (msg) => app.log.info(msg),
});

const port = Number(process.env.PORT ?? 8090);
app.listen({ port, host: '127.0.0.1' }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
