// Pipeline art (phase 2 du skill game-assets-enhancement) :
// poll des jobs nano-banana-pro → détourage pixelcut → trim alpha + resize 512
// → PNG finaux dans public/art/. Rejouable : passe les jobs en JSON via argv.
//
// Usage : node scripts/fetch-art.mjs art/jobs.json

import sharp from 'sharp';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CUTOUT_DIR = path.join(ROOT, 'art', 'cutouts');
const OUT_DIR = path.join(ROOT, 'public', 'art');
mkdirSync(CUTOUT_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

// Clé fal : depuis l'env, sinon depuis la config MCP utilisateur.
function falKey() {
  if (process.env.FAL_KEY) return process.env.FAL_KEY;
  const cfg = JSON.parse(readFileSync(path.join(homedir(), '.claude.json'), 'utf8'));
  const auth = cfg?.mcpServers?.['fal-ai']?.headers?.Authorization ?? '';
  const key = auth.replace(/^Bearer\s+/i, '');
  if (!key) throw new Error('Clé fal introuvable (FAL_KEY ou ~/.claude.json)');
  return key;
}
const KEY = falKey();
const AUTH = { Authorization: `Key ${KEY}` };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, opts = {}) {
  const res = await fetch(url, { ...opts, headers: { ...AUTH, 'Content-Type': 'application/json', ...(opts.headers ?? {}) } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} — ${url} — ${await res.text()}`);
  return res.json();
}

/** Attend la fin d'un job queue fal et retourne son résultat. */
async function waitForJob(responseUrl) {
  for (let i = 0; i < 60; i++) {
    const status = await getJson(`${responseUrl}/status`);
    if (status.status === 'COMPLETED') return getJson(responseUrl);
    if (status.status === 'FAILED') throw new Error(`Job FAILED: ${responseUrl}`);
    await sleep(2500);
  }
  throw new Error(`Timeout: ${responseUrl}`);
}

/** Détourage synchrone via pixelcut. */
async function removeBackground(imageUrl) {
  const out = await getJson('https://fal.run/pixelcut/background-removal', {
    method: 'POST',
    body: JSON.stringify({ image_url: imageUrl, output_format: 'rgba', sync_mode: false }),
  });
  return out.image.url;
}

/** trim sur la bounding box alpha + resize max 512 px. */
async function processSprite(buffer, name) {
  writeFileSync(path.join(CUTOUT_DIR, `${name}.png`), buffer);
  await sharp(buffer)
    .trim({ threshold: 12 })
    .resize(512, 512, { fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT_DIR, `${name}.png`));
}

async function handleJob(job) {
  try {
    let cutoutUrl;
    if (job.cutout_url) {
      cutoutUrl = job.cutout_url; // détourage déjà fait (ancre)
    } else {
      const result = await waitForJob(job.response_url);
      const imageUrl = result.images?.[0]?.url;
      if (!imageUrl) throw new Error(`Pas d'image dans le résultat: ${JSON.stringify(result).slice(0, 300)}`);
      cutoutUrl = await removeBackground(imageUrl);
    }
    const buffer = Buffer.from(await (await fetch(cutoutUrl)).arrayBuffer());
    await processSprite(buffer, job.name);
    console.log(`✓ ${job.name}`);
    return { name: job.name, ok: true };
  } catch (err) {
    console.error(`✗ ${job.name}: ${err.message}`);
    return { name: job.name, ok: false, error: String(err.message) };
  }
}

/** Exécution à concurrence limitée (fal plafonne à 10 requêtes simultanées). */
async function pool(items, worker, size = 4) {
  const out = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (i < items.length) {
        const idx = i++;
        out[idx] = await worker(items[idx]);
      }
    }),
  );
  return out;
}

const jobs = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const results = await pool(jobs, handleJob);
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} sprites OK${failed.length ? ` — échecs : ${failed.map((f) => f.name).join(', ')}` : ''}`);
process.exit(failed.length ? 1 : 0);
