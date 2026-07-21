// §7 avenant v3 : incréments des sélecteurs en % du solde courant, plus de pas fixe.

import { expect, test } from 'vitest';
import { transferStep } from './config';

test('10 % du solde, arrondi à la centaine', () => {
  expect(transferStep(8582, 0.1)).toBe(900);
  expect(transferStep(150000, 0.1)).toBe(15000);
  expect(transferStep(3000000, 0.1)).toBe(300000);
});

test('plancher à 100 € pour les petits soldes', () => {
  expect(transferStep(500, 0.1)).toBe(100);
  expect(transferStep(0, 0.1)).toBe(100);
});
