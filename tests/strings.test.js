// Tests for the strings view: the helpers that name tables and number
// strings, the dimmed codes, the search, and the store with real ROMs.
import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useMainStore } from '../src/stores/mainStore.js';
import { saveDataAsFile } from '../src/helpers/export.js';
import { languageName, tableName, tableHeading, stringNumber, textParts, searchStrings } from '../src/helpers/strings.js';
import { romFolder, romFiles, readRom } from './romFiles.js';

vi.mock('../src/stores/idb.js', () => ({ get: async () => undefined, set: async () => {} }));

// Catch the download instead of starting it
vi.mock('../src/helpers/export.js', async (importOriginal) => ({
  ...(await importOriginal()),
  saveDataAsFile: vi.fn(),
}));

const table = (source, group, entries = []) => ({ source, group, language: 0, entries });

describe('string helpers', () => {
  it('names the languages', () => {
    expect(languageName(0)).toBe('English');
    expect(languageName(2)).toBe('French');
    expect(languageName(3)).toBe('Spanish');
    expect(languageName(4)).toBe('Language 5');
  });

  it('names the tables', () => {
    expect(tableName(table('game', 0))).toBe('Game');
    expect(tableName(table('game', 3))).toBe('Game group 3');
    expect(tableName(table('menu', 0))).toBe('Menu');
    expect(tableName(table('diag', 0))).toBe('Diagnostics');
    expect(tableName(table('list', 1))).toBe('List 1');
    expect(tableName(table('code', 0))).toBe('Text in the code');
  });

  it('numbers the tables in the list, apart from text in the code', () => {
    expect(tableHeading(table('game', 7), 8)).toBe('Table 8');
    expect(tableHeading(table('code', 0), 20)).toBe('Text in the code');
  });

  it('uses the game\'s own string numbers where there are any', () => {
    const entry = { index: 0x0f, address: 0x4fe1 };
    expect(stringNumber(table('game', 0), entry)).toBe('0x000F');
    expect(stringNumber(table('menu', 0), entry)).toBe('0x800F');
    expect(stringNumber(table('diag', 0), entry)).toBe('0xC00F');
    expect(stringNumber(table('game', 2), entry)).toBe('15');
    expect(stringNumber(table('list', 0), entry)).toBe('15');
    expect(stringNumber(table('code', 0), entry)).toBe('0x04FE1');
  });

  it('splits out the \\xNN codes so they can be dimmed', () => {
    expect(textParts('\\x0AC2CREDITS\\x0A')).toEqual([
      { text: '\\x0A', code: true },
      { text: 'C2CREDITS', code: false },
      { text: '\\x0A', code: true },
    ]);
    expect(textParts('500\\\\,000')).toEqual([
      { text: '500', code: false },
      { text: '\\', code: true },
      { text: ',000', code: false },
    ]);
    expect(textParts('')).toEqual([]);
  });

  it('searches the text in all tables, ignoring case', () => {
    const game = table('game', 0, [{ index: 0, text: 'GAME OVER' }, { index: 1, text: 'MATCH' }]);
    const menu = table('menu', 0, [{ index: 0, text: 'GAME ADJUSTMENTS' }]);
    const hits = searchStrings([game, menu], ' game ');
    expect(hits.map((hit) => hit.entry.text)).toEqual(['GAME OVER', 'GAME ADJUSTMENTS']);
    expect(searchStrings([game, menu], '  ')).toEqual([]);
  });
});

describe('strings in the store', () => {
  let store;

  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    store = useMainStore();
    saveDataAsFile.mockClear();
  });

  it('has no strings without a ROM', () => {
    expect(store.getStringTables(0)).toEqual([]);
    expect(store.stringLanguages).toBe(0);
  });

  if (romFiles.length === 0) {
    it.skip(`uses ROM files (none found in ${romFolder})`, () => {});
    return;
  }

  describe.each(romFiles)('%s', (name) => {
    beforeEach(() => {
      expect(store.loadRom(readRom(name), name).error).toBeFalsy();
    });

    it('gives the tables of one language and the tables without a language', () => {
      expect(store.stringLanguages).toBeGreaterThanOrEqual(3);
      for (let language = 0; language < store.stringLanguages; language++) {
        const tables = store.getStringTables(language);
        expect(tables.length).toBeGreaterThan(0);
        expect(tables.every((t) => t.language === language || t.language === null)).toBe(true);
        expect(tables.some((t) => t.source === 'game' && t.group === 0)).toBe(true);
      }
    });

    it('exports all strings as JSON', async () => {
      await store.exportStrings();
      expect(saveDataAsFile).toHaveBeenCalledTimes(1);
      const [text, fileName, type] = saveDataAsFile.mock.calls[0];
      expect(fileName).toBe(name.replace(/\.[^/.]+$/, '') + '-strings.json');
      expect(type).toBe('application/json');
      const json = JSON.parse(text);
      expect(json.format).toBe('wpcedit-strings');
      // The SHA-1 of the loaded ROM, as the library writes it
      expect(json.rom.sha1).toBe(createHash('sha1').update(readRom(name)).digest('hex'));
      expect(json.languages).toBe(store.stringLanguages);
      expect(json.tables.length).toBe(store.getStringTables(0).length + (store.stringLanguages - 1) * store.getStringTables(0).filter((t) => t.language !== null).length);
    });

    it('starts on the first language again when a ROM has fewer', () => {
      store.setStringLanguage(9);
      store.loadRom(readRom(name), name);
      expect(store.stringLanguage).toBe(0);
    });
  });
});
