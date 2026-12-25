import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { chipNames, findGame, findKnownRom, listText, planSoundFiles, unsupportedReason } from '../src/helpers/soundRoms.js';
import { soundRomList } from '../src/helpers/soundRomList.js';
import { describeTrack, formatDuration, searchSounds, searchTracks, soundsText } from '../src/helpers/soundText.js';
import { findGames, readRomFiles } from '../src/helpers/romFiles.js';
import { readZip, writeZip } from '../src/helpers/zip.js';
import { useMainStore } from '../src/stores/mainStore.js';
import { useSoundStore } from '../src/stores/soundStore.js';
import { makeSoundRoms } from './makeSoundRoms.mjs';
import { readRom, romFiles, romFolder } from './romFiles.js';

// The stores cache the ROMs in IndexedDB. The tests keep them in memory.
const saved = vi.hoisted(() => new Map());
vi.mock('../src/stores/idb.js', () => ({
  get: async (key) => saved.get(key),
  set: async (key, value) => { saved.set(key, value); },
}));

const { u2, u3 } = makeSoundRoms();
const other = makeSoundRoms({ version: 2 });
const file = (path, bytes) => ({ path, bytes });
const game = { number: '1', name: 'MADE UP GAME' };
const paths = (plan) => plan.files?.map(({ path }) => path);

describe('the list of known sound ROMs', () => {
  it('has each game and each checksum once', () => {
    const numbers = soundRomList.map(({ number }) => number);
    const checksums = soundRomList.flatMap(({ roms }) => Object.values(roms).flat());
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(new Set(checksums).size).toBe(checksums.length);
    expect(checksums.every((crc) => /^[0-9a-f]{8}$/.test(crc))).toBe(true);
  });

  it('tells which games can\'t be read', () => {
    expect(findGame('50059').name).toBe('Medieval Madness');
    expect(findGame(null)).toBeNull();
    expect(unsupportedReason({ number: '50059' })).toBe('');
    expect(unsupportedReason({ number: '50023' })).toMatch(/from 1993/);
    expect(unsupportedReason({ number: '50020' })).toMatch(/before the DCS sound system/);
    expect(unsupportedReason(null)).toBe('');
  });
});

describe('planning which sound ROMs to use', () => {
  it('uses all files of a game, in any order', () => {
    const plan = planSoundFiles({ incoming: [file('a/u3', u3), file('a/u2', u2)], game });
    expect(paths(plan)).toEqual(['a/u2', 'a/u3']);
    expect(plan).toMatchObject({ check: 'same', replaced: [], leftOut: [] });
  });

  it('adds one file at a time, in any order', () => {
    const [first, second] = [file('u2', u2), file('u3', u3)];
    for (const [one, two] of [[first, second], [second, first]]) {
      const before = planSoundFiles({ incoming: [one], game });
      expect(paths(before)).toEqual([one.path]);
      const after = planSoundFiles({ existing: before.files, incoming: [two], game });
      expect(paths(after)).toEqual(['u2', 'u3']);
      expect(after.replaced).toEqual([]);
    }
  });

  it('recognizes a file without a label when the first file is there', () => {
    const { u2: first, u3: plain } = makeSoundRoms({ label: 'MADEUP3_1' });
    expect(planSoundFiles({ incoming: [file('plain', plain)], game }).error).toMatch(/doesn't recognize this file/);
    expect(paths(planSoundFiles({ existing: [file('u2', first)], incoming: [file('plain', plain)], game }))).toEqual(['u2', 'plain']);
  });

  it('says so when the files are already loaded, or are not sound ROMs', () => {
    const existing = [file('u2', u2)];
    expect(planSoundFiles({ existing, incoming: [file('copy', u2)], game }).error).toMatch(/already loaded/);
    expect(planSoundFiles({ existing, incoming: [file('x', new Uint8Array(0x20000))], game }).error).toMatch(/doesn't recognize this file/);
    const from1993 = makeSoundRoms({ from1993: true });
    expect(planSoundFiles({ incoming: [file('u2', from1993.u2)], game }).error).toMatch(/from 1993/);
  });

  it('tells which files are replaced by another version', () => {
    const existing = [file('u2', u2), file('u3', u3)];
    const plan = planSoundFiles({ existing, incoming: [file('new/u2', other.u2), file('new/u3', other.u3)], game });
    expect(paths(plan)).toEqual(['new/u2', 'new/u3']);
    expect(plan.replaced).toEqual(['U2', 'U3']);
    // Without the first file, the new one is used
    const alone = planSoundFiles({ existing: [file('u3', u3)], incoming: [file('new/u3', other.u3)], game });
    expect(paths(alone)).toEqual(['new/u3']);
    expect(alone.replaced).toEqual(['U3']);
  });

  it('leaves out a file that doesn\'t belong with the others', () => {
    const existing = [file('u2', u2), file('u3', u3)];
    expect(planSoundFiles({ existing, incoming: [file('new/u3', other.u3)], game }).error).toMatch(/new\/u3 doesn't belong/);
    const plan = planSoundFiles({ incoming: [file('u2', u2), file('new/u3', other.u3), file('u3', u3)], game });
    expect(paths(plan)).toEqual(['u2', 'u3']);
    expect(plan.leftOut).toEqual(['new/u3']);
  });

  it('lets the user choose between versions, and takes the nearest at the start', () => {
    const incoming = [file('z/one/u2', u2), file('z/one/u3', u3), file('z/two/u2', other.u2), file('z/two/u3', other.u3)];
    const { choices } = planSoundFiles({ incoming, game });
    expect(choices.map(({ path, name }) => [path, name])).toEqual([['z/one/u2', 'Made Up Game'], ['z/two/u2', 'Made Up Game']]);
    expect(paths(planSoundFiles({ incoming: choices[1].incoming, game }))).toEqual(['z/two/u2', 'z/two/u3']);
    expect(paths(planSoundFiles({ incoming, game, near: 'z/two/game.rom' }))).toEqual(['z/two/u2', 'z/two/u3']);
  });

  it('can\'t check the game of unknown sound ROMs with another name', () => {
    const plan = planSoundFiles({ incoming: [file('u2', u2)], game: { number: '50059', name: 'MEDIEVAL MADNESS' } });
    expect(plan.check).toBe('unknown');
  });
});

describe('sound store', () => {
  let store;
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    store = useSoundStore();
    store.clear(); // the files are kept outside the store's state
    saved.clear();
  });

  it('tells what is loaded and what is missing', () => {
    store.use(store.plan([file('zip/u3.rom', u3)], game));
    expect(store).toMatchObject({ files: [{ name: 'u3.rom', chip: 'U3' }], needsFirst: true, isReady: false });
    store.clear();
    store.use(store.plan([file('zip/u2.rom', u2)], game));
    expect(store).toMatchObject({ missing: ['U3'], needsFirst: false, isReady: false });
    store.use(store.plan([file('u3.rom', u3)], game));
    expect(store).toMatchObject({ missing: [], isReady: true, error: '' });
  });

  it('reads sounds and tracks', async () => {
    store.use(store.plan([file('u2', u2), file('u3', u3)], game));
    const sounds = await store.readSounds();
    expect(sounds.map(({ name, tracks, isLooped }) => [name, tracks, isLooped])).toEqual([['100010', [0], true], ['100030', [0, 1], false]]);
    expect(new TextDecoder().decode(store.wavOf(0).subarray(0, 4))).toBe('RIFF');
    expect(store.tracksText()).toMatch(/^Track 0000/);
    // The whole track: an intro of 50 frames and a loop of 100, with 1 frame after it
    expect(store.trackWavOf(0)).toHaveLength(44 + 151 * 480 + 68);
    expect(store.trackWavOf(9)).toBeNull();
    expect(soundsText(sounds).split('\n')[1]).toBe('100010.wav\t0.77\t18\tyes\t0000');
  });

  it('is kept when the app starts again, also when files are missing', async () => {
    for (const files of [[file('u2', u2)], [file('u2', u2), file('u3', u3)]]) {
      store.use(store.plan(files, game));
      setActivePinia(createPinia());
      store = useSoundStore();
      expect(store.files).toEqual([]);
      await store.restore();
      expect(store.files).toHaveLength(files.length);
      expect(store.isReady).toBe(files.length === 2);
    }
  });

  it('is emptied when the game is unloaded', async () => {
    store.use(store.plan([file('u2', u2), file('u3', u3)], game));
    useMainStore().unloadRom();
    expect(store.files).toEqual([]);
    await store.restore();
    expect(store.isReady).toBe(false);
  });
});

describe('texts', () => {
  it('writes lists and lengths', () => {
    expect(listText([])).toBe('');
    expect(listText(chipNames([2, 3, 5]))).toBe('U2, U3 and U5');
    expect([0.456, 59.96, 75.24, 600].map(formatDuration)).toEqual(['0.46 s', '1:00.0', '1:15.2', '10:00.0']);
  });

  it('divides a track into intro and loop, and searches', async () => {
    setActivePinia(createPinia());
    const store = useSoundStore();
    store.clear();
    store.use(store.plan([file('u2', u2), file('u3', u3)], game));
    const tracks = store.readTracks().map(describeTrack);
    expect(tracks[0].parts.map(({ title, items }) => [title, items.map(({ name }) => name)])).toEqual([['Intro', ['100030']], ['Loop', ['100010']]]);
    expect(tracks[1].parts.map(({ title }) => title)).toEqual(['']);
    expect(searchTracks(tracks, ' 100010').map(({ name }) => name)).toEqual(['0000']);
    expect(searchTracks(tracks, '0001').map(({ name }) => name)).toEqual(['0000', '0001']);
    expect(searchSounds(await store.readSounds(), '100030')).toHaveLength(1);
  });
});

describe('writing zip files', () => {
  it('gives the same files back', async () => {
    const files = [{ name: 'å/1.wav', bytes: u3 }, { name: 'empty.txt', bytes: new Uint8Array(0) }];
    const zip = new Uint8Array(await new Blob(writeZip(files)).arrayBuffer());
    expect(await readZip(zip)).toEqual(files);
  });
});

// Real zip files in the folder zips in the ROM folder (see zip.test.js)
describe('with real zip files', () => {
  const folder = join(romFolder, 'zips');
  const zips = existsSync(folder) ? readdirSync(folder).filter((name) => /\.zip$/i.test(name)).sort() : [];
  if (zips.length === 0) {
    it.skip(`finds the sounds (no zip files in ${folder})`, () => {});
    return;
  }
  const medievalMadness = romFiles.find((name) => findGames([file(name, readRom(name))]).games[0].name === 'MEDIEVAL MADNESS');

  it.each(zips)('finds the right sounds in %s', async (name) => {
    setActivePinia(createPinia());
    const store = useSoundStore();
    const { roms } = await readRomFiles([new File([readFileSync(join(folder, name))], name)]);
    const { games = [] } = findGames(roms);
    for (const { path, bytes } of games) {
      expect(useMainStore().loadRom(bytes, path).error).toBe(false);
      const opened = useMainStore().game;
      store.addFromStart(roms, opened, path);
      expect(store.message).not.toMatch(/are for/);
      expect(store.files.every(({ isDamaged }) => !isDamaged)).toBe(true);
      // All zips with sound for a game that can be read have all of it
      expect(store.isReady).toBe(store.files.length > 0);
      if (store.isReady) {
        expect(store.check).toBe('same');
        expect(unsupportedReason(opened)).toBe('');
      }
    }
    if (games.length > 0) {
      return;
    }
    const { game: known } = roms.map(({ bytes }) => findKnownRom(bytes)).find(Boolean);
    if (known.sound === 'dcs') {
      // One file at a time, in both orders
      for (const order of [roms, [...roms].reverse()]) {
        store.clear();
        for (const rom of order) {
          store.use(store.plan([rom], { number: String(known.number), name: known.name }));
        }
        expect(store).toMatchObject({ isReady: true, check: 'same', missing: [] });
        expect(store.files).toHaveLength(order.length);
      }
      store.clear();
    }
    // Only sound ROMs: added to a game that isn't theirs
    expect(roms.some(({ bytes }) => findKnownRom(bytes))).toBe(true);
    if (medievalMadness) {
      const { games: [opened] } = findGames([file('game', readRom(medievalMadness))]);
      const plan = store.plan(roms, { number: '50059', name: opened.name });
      expect(plan.error ? /can't read/.test(plan.error) : plan.check === 'other').toBe(true);
    }
  });
});
