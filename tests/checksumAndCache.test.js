// Tests for the checksum tools and for loading the last ROM from the cache.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { set } from '../src/stores/idb.js';
import { useMainStore } from '../src/stores/mainStore.js';
import { romFolder, romFiles, readRom } from './romFiles.js';

// The store caches the ROM in IndexedDB. The tests keep it in memory instead.
vi.mock('../src/stores/idb.js', () => {
  const values = new Map();
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => { values.set(key, value); },
  };
});

// Copies of the first full frame image and the first sprite, to check that
// they are unchanged after the checksum has been changed
function someImages(store) {
  const table = 0;
  const index = store.spriteTableMap[table][0];
  return [
    Uint8Array.from(store.getFullFrameImageAt(0).planes[0]),
    Uint8Array.from(store.getSpriteAt(table, index).planes[0]),
  ];
}

// Waits until the store has saved its values and read the cache
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('with ROM files', () => {
  if (romFiles.length === 0) {
    it.skip(`uses ROM files (none found in ${romFolder})`, () => {});
    return;
  }

  let store;

  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    store = useMainStore();
  });

  describe.each(romFiles)('%s', (name) => {
    beforeEach(() => {
      const result = store.loadRom(readRom(name), name);
      expect(result.error).toBeFalsy();
    });

    it('does nothing when the checksum is right', () => {
      const checksum = store.storedChecksum;
      expect(store.updateChecksum()).toBe(0);
      expect(store.storedChecksum).toBe(checksum);
      expect(store.romIsAltered).toBe(false);
    });

    it('updates the checksum of a changed ROM, and keeps its last byte', () => {
      const lastByte = store.storedChecksum.slice(2);
      expect(store.editGame({ name: 'MY GAME' }).error).toBe(false);
      expect(store.checksumIsValid).toBe(false);
      const images = someImages(store);
      expect(store.updateChecksum()).toBe(1);
      expect(store.storedChecksum.slice(2)).toBe(lastByte);
      expect(store.checksumIsValid).toBe(true);
      expect(store.storedChecksum).toBe(store.calculatedChecksum);
      expect(store.romIsAltered).toBe(true);
      expect(someImages(store)).toEqual(images);
    });

    it('disables the checksum', () => {
      const images = someImages(store);
      const alreadyDisabled = store.fixupBytes === '00FF';
      expect(store.disableChecksum()).toBe(alreadyDisabled ? 0 : 1);
      expect(store.romIsLoaded).toBe(true);
      expect(store.fixupBytes).toBe('00FF');
      expect(store.romIsAltered).toBe(!alreadyDisabled);
      expect(someImages(store)).toEqual(images);
    });

    it('keeps the checksum it has when disabling is regretted', () => {
      const checksum = store.storedChecksum;
      store.disableChecksum();
      expect(store.updateChecksum()).toBe(0);
      expect(store.checksumChoice).toBeNull();
      expect(store.fixupBytes).not.toBe('00FF');
      expect(store.storedChecksum).toBe(checksum);
      expect(store.romIsAltered).toBe(false);
    });
  });

  describe('the cache', () => {
    const name = romFiles[0];

    it('loads the last ROM again when the app starts', async () => {
      store.loadRom(readRom(name), name);
      const checksum = store.storedChecksum;
      await settled(); // let the store save the file name in localStorage

      // Start the app again: a new store, with the same localStorage
      setActivePinia(createPinia());
      const restarted = useMainStore();
      expect(restarted.currentRomData).toBeNull();
      restarted.getRomFromCache();
      await vi.waitFor(() => expect(restarted.currentRomData).not.toBeNull());
      expect(restarted.fileName).toBe(name);
      expect(restarted.storedChecksum).toBe(checksum);
      expect(restarted.checksumIsValid).toBe(true);
    });

    it('loads nothing after the ROM has been unloaded', async () => {
      store.loadRom(readRom(name), name);
      store.unloadRom();
      await settled();

      setActivePinia(createPinia());
      const restarted = useMainStore();
      restarted.getRomFromCache();
      await settled();
      expect(restarted.currentRomData).toBeNull();
      expect(restarted.romIsLoaded).toBe(false);
    });

    it.each([
      ['is gone from the browser', undefined, /browser has removed/],
      ['can\'t be read any more', new Uint8Array(1000), /is not open any more/],
    ])('tells why and starts without a ROM when the last one %s', async (_, data, reason) => {
      store.loadRom(readRom(name), name);
      await settled();
      await set('currentRomData', data);

      setActivePinia(createPinia());
      const restarted = useMainStore();
      expect(restarted.romIsLoaded).toBe(true);
      await restarted.getRomFromCache();
      expect(restarted.romIsLoaded).toBe(false);
      expect(restarted.reopenError).toMatch(reason);
      expect(restarted.reopenError).toContain(name);
    });
  });
});
