// What happens when the browser can't save what the app keeps in it.
import { beforeEach, expect, it, vi } from 'vitest';
import { allSaved, hasStorageProblem, set } from '../src/stores/cache.js';

const storage = vi.hoisted(() => ({ isFull: false }));
vi.mock('../src/stores/idb.js', () => ({
  get: async () => undefined,
  set: async () => {
    if (storage.isFull) {
      throw new Error('The quota has been exceeded.');
    }
  },
}));

beforeEach(() => {
  storage.isFull = false;
});

it('tells about a problem until the same thing has been saved', async () => {
  set('rom', 1);
  await allSaved();
  expect(hasStorageProblem.value).toBe(false);

  storage.isFull = true;
  set('rom', 2);
  await allSaved();
  expect(hasStorageProblem.value).toBe(true);

  storage.isFull = false;
  set('edits', 1);
  await allSaved();
  expect(hasStorageProblem.value).toBe(true);
  set('rom', 3);
  await allSaved();
  expect(hasStorageProblem.value).toBe(false);
});
