// Tests for the highscores and the metadata: the checks of what is typed, and changing the
// name, version and highscores in the store.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { WPCEdit } from 'wpcedit';
import { useMainStore } from '../src/stores/mainStore.js';
import { saveDataAsFile } from '../src/helpers/export.js';
import { formatScore, initialsProblem, nameProblem, parseScore, scoreProblems, versionProblem } from '../src/helpers/game.js';
import { romFolder, romFiles, readRom } from './romFiles.js';

// The store caches the ROM in IndexedDB. The tests keep it in memory instead.
vi.mock('../src/stores/idb.js', () => {
  const values = new Map();
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => { values.set(key, value); },
  };
});

// Catch the download instead of starting it, and keep the bytes
vi.mock('../src/helpers/export.js', async (importOriginal) => ({
  ...(await importOriginal()),
  saveDataAsFile: vi.fn(),
}));

describe('what is typed', () => {
  it('can have separators in a score, but only between thousands', () => {
    for (const text of ['52000000', '52,000,000', '52.000.000', '52 000 000', ' 52,000,000 ']) {
      expect(parseScore(text)).toBe(52000000);
    }
    expect(parseScore('0')).toBe(0);
    for (const text of ['', 'A', '-1', '1.5', '1e6', '52,00', '1,,000']) {
      expect(parseScore(text)).toBe(null);
    }
    expect(formatScore(52000000)).toBe('52,000,000');
  });

  it('is refused with a reason if the game can\'t show it', () => {
    for (const name of ['MY GAME', 'Lower Case', 'A NAME OF 16 CH.']) {
      expect(nameProblem(name)).toBe('');
    }
    for (const name of ['', '   ', 'MORE THAN 16 CHARS', '50% OFF', 'NO #1', 'A\\B', 'RÄKA']) {
      expect(nameProblem(name)).not.toBe('');
    }
    for (const [version, style] of [['1.0', 'decimal'], ['99.99', 'decimal'], ['0', 'number'], ['99', 'number']]) {
      expect(versionProblem(version, style)).toBe('');
    }
    for (const [version, style] of [['1', 'decimal'], ['1.234', 'decimal'], ['', 'number'], ['1.0', 'number'], ['100', 'number']]) {
      expect(versionProblem(version, style)).not.toBe('');
    }
    expect(['PER', 'A B', '   '].map(initialsProblem)).toEqual(['', '', '']);
    expect(['', 'PE', 'PERM', 'per', 'A1B'].map(initialsProblem)).not.toContain('');
  });

  it('is refused for scores outside the limits or in the wrong order', () => {
    const places = [{ minScore: 0, maxScore: 100 }, { minScore: 0, maxScore: 90 }, { minScore: 10, maxScore: 90 }];
    const wrong = (...texts) => scoreProblems(texts, places, 10).map((problem) => problem !== '');
    expect(wrong('100', '90', '90')).toEqual([false, false, false]);
    expect(wrong('110', '100', '0')).toEqual([true, true, true]);
    expect(wrong('55', '50', 'A')).toEqual([true, false, true]);
    expect(wrong('50', '60', '50')).toEqual([false, true, false]);
  });
});

describe('the game in the store', () => {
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

  // The ROM the store would save, as the library reads it
  function saved() {
    saveDataAsFile.mockClear();
    store.downloadRom();
    return WPCEdit.load(saveDataAsFile.mock.calls[0][0]);
  }

  describe.each(romFiles)('%s', (name) => {
    beforeEach(() => {
      expect(store.loadRom(readRom(name), name).error).toBe(false);
    });

    it('has the name, version and highscores that the library reads', () => {
      const rom = WPCEdit.load(readRom(name));
      expect(store.game).toMatchObject({ name: rom.game.name, number: rom.game.number, version: rom.game.version });
      expect(store.game.highScores).toEqual([...rom.highScores]);
    });

    it('is changed, saved and undone', () => {
      const before = store.game;
      const version = before.versionStyle === 'decimal' ? '2.34' : '42';
      const highScores = before.highScores.map(({ minScore }, index) => ({ initials: `A${'ABCDE'[index]} `, score: minScore }));
      expect(store.editGame({ name: 'A NAME OF 16 CH.', version })).toEqual({ error: false, msg: '' });
      expect(store.editGame({ highScores })).toEqual({ error: false, msg: '' });
      expect(store.changes).toHaveLength(2);
      const rom = saved();
      expect([rom.game.name, rom.game.version, rom.checksum.isValid]).toEqual(['A NAME OF 16 CH.', version, true]);
      expect([...rom.highScores]).toMatchObject(highScores);
      expect(store.game.scoresInSomeCountries).toEqual([]);

      store.undo();
      expect(store.game).toEqual({ ...before, name: 'A NAME OF 16 CH.', version });
      store.undo();
      expect(store.game).toEqual(before);
      expect(store.romIsAltered).toBe(false);
    });
  });

  it('is not changed at all when a part of the change fails', () => {
    store.loadRom(readRom(romFiles[0]), romFiles[0]);
    const before = store.game;
    const result = store.editGame({ name: 'MY GAME', version: 'A' });
    expect(result.error).toBe(true);
    expect(store.changes).toEqual([]);
    store.afterChange();
    expect(store.game).toEqual(before);
  });

  it('is changed again when the ROM is loaded from the cache', async () => {
    store.loadRom(readRom(romFiles[0]), romFiles[0]);
    store.editGame({ name: 'MY GAME' });
    await store.getRomFromCache();
    expect(store.game.name).toBe('MY GAME');
    expect(store.changes).toEqual([{ type: 'game', name: 'MY GAME' }]);
  });

  it('has the version that was chosen last, here or in the checksum view', () => {
    const name = romFiles.find((file) => WPCEdit.load(readRom(file)).game.versionStyle === 'number');
    if (!name) {
      return;
    }
    store.loadRom(readRom(name), name);
    store.updateChecksum(42);
    expect(store.game.version).toBe('42');
    store.editGame({ version: '43' });
    expect(store.game.version).toBe('43');
    expect(saved().game.version).toBe('43');
    store.updateChecksum(44);
    expect(saved().game.version).toBe('44');
  });
});
