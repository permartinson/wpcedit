// Changes that can't be made again when the app starts are kept, and the user
// is told about them (helpers/unmadeChanges.js and the stores).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { DCSExplorer } from 'dcsexplorer';
import { describeChange, withUnmade } from '../src/helpers/unmadeChanges.js';
import { useMainStore } from '../src/stores/mainStore.js';
import { useSoundStore } from '../src/stores/soundStore.js';
import { makeSoundRoms } from './makeSoundRoms.mjs';
import { readRom, romFiles, romFolder } from './romFiles.js';

const saved = vi.hoisted(() => new Map());
vi.mock('../src/stores/idb.js', () => ({
  get: async (key) => saved.get(key),
  set: async (key, value) => { saved.set(key, value); },
}));

describe('the list that is saved', () => {
  const unmade = [{ position: 0, change: 'x' }, { position: 1, change: 'y' }, { position: 1, change: 'z' }];

  it('has the changes that couldn\'t be made at their places', () => {
    expect(withUnmade(['a', 'b'], unmade)).toEqual(['x', 'a', 'y', 'z', 'b']);
    expect(withUnmade(['a', 'b'], [])).toEqual(['a', 'b']);
  });

  it('has them last when the changes after them are undone', () => {
    expect(withUnmade([], unmade)).toEqual(['x', 'y', 'z']);
  });
});

it('describes each kind of change', () => {
  const changes = [
    { type: 'edit', key: 'k', text: 'NEW TEXT' },
    { type: 'move', key: 'game/0/1', to: 'game/0/2' },
    { type: 'image', index: 7 },
    { type: 'glyph', font: 3, index: 0x41 },
    { type: 'characters', characters: [[0xc5, 'Å'], [0xc4, 'Ä']] },
    { type: 'game', name: 'MY GAME', highScores: [] },
    { type: 'newer' },
  ];
  expect(describeChange({ type: 'group', changes })).toEqual([
    'The text “NEW TEXT”',
    'The string game/0/1, which got the same text as game/0/2',
    'Full frame image 7',
    'Sprite 0x41 in table 3',
    'The new characters Å Ä',
    'The name of the game, “MY GAME”',
    'The highscores',
    'A change of an unknown kind',
  ]);
});

describe('changes to the game ROM', () => {
  if (romFiles.length === 0) {
    it.skip(`uses ROM files (none found in ${romFolder})`, () => {});
    return;
  }
  const [name] = romFiles;
  const good = { type: 'game', name: 'FIRST' };
  const bad = { type: 'edit', key: 'no/such/string', text: 'LOST' };
  const last = { type: 'game', name: 'LAST' };
  let store;

  // Starts the app with these changes in the browser
  async function startWith(changes) {
    saved.set('currentRomData', readRom(name));
    saved.set('romEdits', { changes, checksumChoice: null });
    localStorage.clear();
    setActivePinia(createPinia());
    store = useMainStore();
    await store.getRomFromCache();
  }
  const savedChanges = () => saved.get('romEdits').changes;

  beforeEach(() => saved.clear());

  it('are kept in the browser when they can\'t be made, also after new changes', async () => {
    await startWith([good, bad, last]);
    expect(store.changes).toEqual([good, last]);
    expect(store.game.name.trim()).toBe('LAST');
    expect(store.describeUnmade()).toEqual(['The text “LOST”']);
    expect(savedChanges()).toEqual([good, bad, last]);
    store.editGame({ name: 'NEWER' });
    expect(savedChanges()).toEqual([good, bad, last, { type: 'game', name: 'NEWER' }]);
    store.undo();
    store.undo();
    expect(store.unmadeChanges).toHaveLength(1);
    expect(savedChanges()).toEqual([good, bad]);
  });

  it('are removed when the user says so, or takes back everything', async () => {
    await startWith([good, bad]);
    store.removeUnmade();
    expect(savedChanges()).toEqual([good]);
    await startWith([good, bad]);
    store.revertAll();
    expect(savedChanges()).toEqual([]);
    await startWith([bad]);
    store.loadRom(readRom(name), name);
    expect(store.unmadeChanges).toEqual([]);
  });

  it('are not made in part, when they have several parts', async () => {
    await startWith([good, { type: 'group', changes: [last, bad] }]);
    expect(store.game.name.trim()).toBe('FIRST');
    expect(store.changes).toEqual([good]);
    expect(store.describeUnmade()).toHaveLength(2);
  });
});

describe('changes to the sounds', () => {
  const { u2, u3 } = makeSoundRoms({ roomy: true });
  const tone = Int16Array.from({ length: 24000 }, (_, i) => 5000 * Math.sin(i / 9));
  const { bytes } = DCSExplorer.load([u2, u3]).sounds.encode(2, tone);
  const good = [{ index: 2, bytes }];
  const bad = [{ index: 2, bytes }, { index: 9, bytes }]; // there is no sound 9
  let store;

  async function startWith(changes, files = [{ path: 'u2', bytes: u2 }, { path: 'u3', bytes: u3 }]) {
    saved.set('soundRoms', { files, check: 'same' });
    saved.set('soundEdits', changes);
    setActivePinia(createPinia());
    store = useSoundStore();
    await store.restore();
  }

  it('are made when they can be, and the others are kept', async () => {
    await startWith([bad, good, bad]);
    expect(store).toMatchObject({ changeCount: 1, unmadeCount: 2 });
    expect(store.samplesOf(2).some((sample) => sample !== 0)).toBe(true);
    expect(store.describeUnmade()).toEqual(['The sound 102000', 'The sound number 10', 'The sound 102000', 'The sound number 10']);
    store.undo();
    expect(saved.get('soundEdits')).toEqual([bad, bad]);
    store.removeUnmade();
    expect(saved.get('soundEdits')).toEqual([]);
    expect(store.unmadeCount).toBe(0);
  });

  it('are kept when the sound ROMs can\'t be read', async () => {
    await startWith([good, [{ track: 1, steps: [] }]], [{ path: 'u2', bytes: u2 }]);
    expect(store).toMatchObject({ isReady: false, unmadeCount: 2 });
    expect(store.describeUnmade()).toEqual(['The sound number 3', 'The track 0001']);
    expect(saved.get('soundEdits')).toHaveLength(2);
  });
});
