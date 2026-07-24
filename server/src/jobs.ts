// Jobs de fond — timer in-process (spec §4/§5) : envoi différé des emails récap
// via l'API transactionnelle Brevo, et purge RGPD des sessions sans contact.
// Pas de cron système : le process pm2 existant porte le timer. Brevo absent
// (pas de BREVO_API_KEY) → l'envoi est un no-op loggé, la purge tourne.

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import type Database from 'better-sqlite3';
import {
  deleteSessionPhotoRows, markContactError, markContactSent, pendingContactsReady, purgeCandidates,
} from './db';

export interface JobsDeps {
  db: Database.Database;
  photosDir: string;
  publicBaseUrl: string;
  brevo: { apiKey: string; senderEmail: string; senderName: string } | null;
  fetchImpl?: typeof fetch;
  rmImpl?: typeof rmSync;
  now?: () => number;
  log?: (msg: string) => void;
}

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

/** Email léger (spec §4) : pas de pièce jointe, un bouton vers la page de partie. */
function emailHtml(pseudo: string, url: string): string {
  return `
    <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #2b2118;">
      <h1 style="font-size: 22px;">VALORUSH</h1>
      <p>Salut ${pseudo},</p>
      <p>Ta partie est prête : tes photos, ton profil d'entrepreneur et le verdict de votre duo t'attendent.</p>
      <p style="margin: 28px 0;">
        <a href="${url}" style="background: #1f7a3d; color: #fff; padding: 14px 26px; text-decoration: none;
           border-radius: 8px; font-weight: bold;">Revivez votre partie</a>
      </p>
      <p style="color: #6b5d4f; font-size: 13px;">Cet email t'est envoyé parce que tu as saisi ton adresse sur la borne
        VALORUSH (Vocaneo). Il ne sera suivi d'aucune relance automatique.</p>
    </div>`;
}

export async function runJobsTick(deps: JobsDeps): Promise<{ sent: number; errors: number; purged: number }> {
  const now = deps.now ?? (() => Date.now());
  const fetchImpl = deps.fetchImpl ?? fetch;
  const rmImpl = deps.rmImpl ?? rmSync;
  const log = deps.log ?? (() => {});
  let sent = 0;
  let errors = 0;

  if (deps.brevo) {
    for (const c of pendingContactsReady(deps.db, now())) {
      try {
        const res = await fetchImpl(BREVO_URL, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'api-key': deps.brevo.apiKey },
          body: JSON.stringify({
            sender: { email: deps.brevo.senderEmail, name: deps.brevo.senderName },
            to: [{ email: c.email }],
            subject: `${c.pseudo}, tes photos et ton profil d'entrepreneur t'attendent`,
            htmlContent: emailHtml(c.pseudo, `${deps.publicBaseUrl}/p/${c.token}`),
          }),
          // Un Brevo qui rame ne doit pas faire durer un tick au-delà de l'intervalle.
          signal: AbortSignal.timeout(20_000),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        markContactSent(deps.db, c.sessionId, c.playerIndex, now());
        sent += 1;
      } catch (e) {
        markContactError(deps.db, c.sessionId, c.playerIndex, e instanceof Error ? e.message : String(e));
        errors += 1;
      }
    }
  } else if (pendingContactsReady(deps.db, now()).length > 0) {
    log('BREVO_API_KEY absent : contacts en attente, aucun envoi');
  }

  let purged = 0;
  for (const id of purgeCandidates(deps.db, now())) {
    try {
      // L'id vient de la base (UUID validé à l'écriture) — jamais d'entrée client directe.
      // Fichiers d'abord, lignes ensuite : un rm en échec laisse les lignes en place,
      // la session reste candidate et sera retentée au tick suivant (jamais d'orphelin disque).
      rmImpl(join(deps.photosDir, id), { recursive: true, force: true });
      deleteSessionPhotoRows(deps.db, id);
      purged += 1;
    } catch (e) {
      log(`purge session ${id} en échec : ${e instanceof Error ? e.message : e}`);
    }
  }
  if (purged > 0) log(`purge RGPD : ${purged} session(s) sans contact`);

  return { sent, errors, purged };
}

const TICK_MS = 5 * 60_000;

export function startJobs(deps: JobsDeps, intervalMs: number = TICK_MS): () => void {
  // Garde de réentrance : un tick Brevo lent (ou un rm qui traîne) ne doit jamais
  // laisser un deuxième tick démarrer par-dessus — sinon double envoi possible.
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    runJobsTick(deps)
      .catch((e) => deps.log?.(`jobs tick en échec : ${e instanceof Error ? e.message : e}`))
      .finally(() => {
        running = false;
      });
  }, intervalMs);
  return () => clearInterval(timer);
}
