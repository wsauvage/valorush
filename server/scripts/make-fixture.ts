// Génère un envoi POST /api/games réel (vraie partie bot) sur stdout.
// Usage : npx tsx server/scripts/make-fixture.ts > /tmp/fixture.json
import { playBotGame } from '../../game/scripts/botGame';

const { log } = playBotGame(4, 0.5, 20260723);
process.stdout.write(
  JSON.stringify({
    id: crypto.randomUUID(),
    token: `smoke${Math.random().toString(36).slice(2, 7)}`,
    borneId: 'smoke-test',
    log,
  }),
);
