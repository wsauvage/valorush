// Point d'entrée production — configuration par variables d'environnement
// (fournies par l'ecosystem pm2 sur le VPS, voir server/deploy/).
import { buildApp } from './app';
import { openDb } from './db';

const required = (name: string): string => {
  const v = process.env[name];
  if (!v) throw new Error(`variable d'environnement manquante : ${name}`);
  return v;
};

const app = buildApp({
  db: openDb(required('DB_PATH')),
  apiKey: required('API_KEY'),
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? 'https://valorush.vocaneo.com',
  defaultEventKey: process.env.DEFAULT_EVENT_KEY ?? 'delta-2026',
  photosDir: process.env.PHOTOS_DIR ?? '/var/www/valorush/data/photos',
});

const port = Number(process.env.PORT ?? 8090);
app.listen({ port, host: '127.0.0.1' }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});
