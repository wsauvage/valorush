import { describe, expect, it } from 'vitest';
import { playBotGame } from './botGame';

// startedAtEpochMs est une capture Date.now() (horloge réelle, cf. engine.ts) :
// le seul champ non déterministe du GameLog. On le neutralise avant comparaison
// — tout le reste (events[].ts logique, scores, etc.) découle uniquement du seed.
function stableLog(log: ReturnType<typeof playBotGame>['log']): string {
  return JSON.stringify({ ...log, startedAtEpochMs: 0 });
}

describe('playBotGame', () => {
  it('produit un GameLog complet et déterministe', () => {
    const a = playBotGame(4, 0.5, 123);
    const b = playBotGame(4, 0.5, 123);
    expect(stableLog(a.log)).toBe(stableLog(b.log));
    expect(a.log.version).toBe(1);
    expect(a.log.events[0]?.t).toBe('game_start');
    expect(a.log.events.at(-1)?.t).toBe('game_over');
  });

  it('deux seeds différents donnent des parties différentes', () => {
    const a = playBotGame(4, 0.5, 1);
    const b = playBotGame(4, 0.5, 2);
    expect(JSON.stringify(a.log)).not.toBe(JSON.stringify(b.log));
  });
});
