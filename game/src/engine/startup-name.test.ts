// Le nom de la startup (saisi à l'écran SETUP) doit se retrouver dans le log
// pour l'analyse des sessions.

import { expect, test } from 'vitest';
import { DEFAULT_CONFIG } from './config';
import { GameEngine } from './engine';

test('le nom de startup est exposé et loggé dans game_start', () => {
  const engine = new GameEngine(DEFAULT_CONFIG, 7, ['A', 'B'], 'PIXELCORP');
  expect(engine.startupName).toBe('PIXELCORP');
  engine.startGame(0);
  const start = engine.events.find((e) => e.t === 'game_start');
  expect(start && 'startupName' in start ? start.startupName : undefined).toBe('PIXELCORP');
});

test('sans nom fourni, startupName est vide', () => {
  const engine = new GameEngine(DEFAULT_CONFIG, 7, ['A', 'B']);
  expect(engine.startupName).toBe('');
});
