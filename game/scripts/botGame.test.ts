import { describe, expect, it } from 'vitest';
import { playBotGame } from './botGame';
import { computeProfile } from '../src/profile';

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

describe('personas', () => {
  it('la signature historique reste valide', () => {
    const { log } = playBotGame(4, 0.5, 42);
    expect(log.events.at(-1)?.t).toBe('game_over');
  });
  it('un persona négociateur ne répond que negotiate', () => {
    const { log } = playBotGame(4, 0.5, 42, { eventChoice: 'negotiate' });
    const choices = log.events.filter((e) => e.t === 'event_choice');
    expect(choices.length).toBeGreaterThan(0);
    expect(choices.every((e) => e.t === 'event_choice' && e.choice === 'negotiate')).toBe(true);
  });
  it('un persona fédérateur donne quand il est le plus riche', () => {
    const { log } = playBotGame(4, 0.5, 42, { givePolicy: 1, shopPolicy: 'collab' });
    const p = computeProfile(log, 0);
    expect(p.metrics.shopMirror).toBe(1);
  });
});
