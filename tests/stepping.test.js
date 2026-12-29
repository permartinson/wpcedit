import { expect, it } from 'vitest';
import { stepIndex, stepInList } from '../src/helpers/stepping.js';

it('stops at the first and the last', () => {
  expect(stepIndex(3, 1, 5)).toBe(4);
  expect(stepIndex(4, 1, 5)).toBe(4);
  expect(stepIndex(3, 2, 5)).toBe(4);
  expect(stepIndex(1, -2, 5)).toBe(0);
  expect(stepIndex(0, 1, 0)).toBe(0);
});

it('goes past the gaps in a list', () => {
  const sprites = [0x20, 0x41, 0x42, 0xc5];
  expect(stepInList(sprites, 0x20, 1)).toBe(0x41);
  expect(stepInList(sprites, 0x42, 2)).toBe(0xc5);
  expect(stepInList(sprites, 0xc5, 1)).toBe(0xc5);
  expect(stepInList(sprites, 0x41, -2)).toBe(0x20);
  expect(stepInList(sprites, 0x43, 1)).toBe(0x43);
});
