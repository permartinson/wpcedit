// Tests for the Game adjustments view: how the values are written, the search,
// and what the store gives the view for each ROM.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { WPCEdit } from 'wpcedit';
import { useMainStore } from '../src/stores/mainStore.js';
import { readAdjustments, searchAdjustments } from '../src/helpers/adjustments.js';
import { romFolder, romFiles, readRom } from './romFiles.js';

// The store caches the ROM in IndexedDB. The tests keep it in memory instead.
vi.mock('../src/stores/idb.js', () => {
  const values = new Map();
  return {
    get: async (key) => values.get(key),
    set: async (key, value) => { values.set(key, value); },
  };
});

// An adjustment as in the library
const adjustment = (properties) => ({
  number: 1, name: 'NAME', min: 0, max: 10, step: 1, defaultValue: 0, defaultVariants: [], format: String, ...properties,
});
const read = (properties) => readAdjustments({ adjustments: { game: [adjustment(properties)], standard: [] } }).game[0];

describe('the possible values', () => {
  const offAtZero = (unit = '') => (value) => (value === 0 ? 'OFF' : `${value.toLocaleString('en-US')}${unit}`);

  it('are a range, with the steps', () => {
    expect(read({}).values).toBe('0 to 10');
    expect(read({ min: 5, max: 60, step: 5, format: (value) => `${value} MINUTES` }).values).toBe('5 MINUTES to 60 MINUTES, in steps of 5');
    expect(read({ max: 20000000, step: 1000000, format: offAtZero() }).values).toBe('OFF · 1,000,000 to 20,000,000, in steps of 1,000,000');
    expect(read({ min: 256, max: 256 }).values).toBe('256');
  });

  it('begin with the words that the menu shows', () => {
    expect(read({ format: offAtZero(' SEC') }).values).toBe('OFF · 1 SEC to 10 SEC');
    expect(read({ format: (value) => ['OFF', 'AUTO'][value] ?? String(value) }).values).toBe('OFF · AUTO · 2 to 10');
    expect(read({ max: 1, format: offAtZero() }).values).toBe('OFF · 1');
  });

  it('show the first step when it can\'t be written as a number', () => {
    const time = (value) => `${Math.floor(value / 4)}:${String((value % 4) * 15).padStart(2, '0')}`;
    expect(read({ min: 4, max: 24, step: 4, format: time }).values).toBe('1:00 · 2:00 to 6:00');
  });

  it('are a list when they are words', () => {
    expect(read({ max: 1, format: (value) => ['MONTH DAY', 'DAY MONTH'][value] }).values).toBe('MONTH DAY · DAY MONTH');
    expect(read({ max: 1, choices: ['NO', 'YES'] }).values).toEqual(['NO', 'YES']);
  });
});

describe('the default value', () => {
  it('tells if it depends on the country', () => {
    expect(read({ defaultValue: 3 })).toMatchObject({ defaultText: '3', dependsOnCountry: false, otherDefaults: [] });
    expect(read({ defaultValue: 3, defaultVariants: [5, 7], defaultDependsOn: 'country' })).toMatchObject({ dependsOnCountry: true, otherDefaults: ['5', '7'] });
    // The ones for prices and coins aren't all known
    expect(read({ defaultVariants: [5], defaultDependsOn: 'pricing' })).toMatchObject({ dependsOnCountry: true, otherDefaults: [] });
  });
});

describe('the search', () => {
  it('looks in the names, default values and choices', () => {
    const list = [
      read({ number: 1, name: 'BALL SAVE TIME', format: (value) => `${value} SEC` }),
      read({ number: 2, name: 'DIFFICULTY', max: 1, choices: ['EASY', 'HARD'], format: (value) => ['EASY', 'HARD'][value] }),
    ];
    const numbers = (query) => searchAdjustments(list, query).map(({ number }) => number);
    expect(numbers(' ball ')).toEqual([1]);
    expect(numbers('0 sec')).toEqual([1]);
    expect(numbers('hard')).toEqual([2]);
    expect(numbers('S')).toEqual([1, 2]);
    expect(numbers('nothing')).toEqual([]);
  });
});

describe('the adjustments in the store', () => {
  let store;

  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    store = useMainStore();
  });

  it('are none before a ROM is loaded', () => {
    store.unloadRom();
    expect(store.getAdjustments()).toEqual({ game: [], standard: [] });
  });

  if (romFiles.length === 0) {
    it.skip(`uses ROM files (none found in ${romFolder})`, () => {});
    return;
  }

  it.each(romFiles)('are those that the library reads in %s', (name) => {
    store.loadRom(readRom(name), name);
    const rom = WPCEdit.load(readRom(name));
    const shown = store.getAdjustments();
    for (const group of ['game', 'standard']) {
      expect(shown[group].length).toBeGreaterThan(10);
      expect(shown[group].map((entry) => [entry.name, entry.defaultText])).toEqual(
        rom.adjustments[group].map((entry) => [entry.name, entry.format(entry.defaultValue)]));
      for (const { name: adjustmentName, defaultText, values } of shown[group]) {
        for (const text of [adjustmentName, defaultText, ...[values].flat()]) {
          expect(text).not.toMatch(/^$|undefined|NaN/);
        }
      }
    }
  });

  it('have a new name after its string is changed', () => {
    store.loadRom(readRom(romFiles[0]), romFiles[0]);
    const { name } = store.getAdjustments().game[0];
    const entry = store.getStringTables(0).flatMap((table) => table.entries).find(({ text }) => text === name);
    const newName = `X${name.slice(1)}`;
    store.change({ type: 'edit', key: store.stringKey(entry), text: newName });
    expect(store.getAdjustments().game[0].name).toBe(newName);
    store.undo();
    expect(store.getAdjustments().game[0].name).toBe(name);
  });
});
