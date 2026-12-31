import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { DCSExplorer } from 'dcsexplorer';
import { findGame, findKnownRom } from '../src/helpers/knownSoundRoms.js';
import { chipNames, listText, planSoundFiles } from '../src/helpers/soundRoms.js';
import { soundRomList } from '../src/helpers/soundRomList.js';
import { describeTrack, formatDuration, searchSounds, searchTracks, soundsText } from '../src/helpers/soundText.js';
import { findGames, readRomFiles } from '../src/helpers/romFiles.js';
import { automaticSettings, bands, encodeOptions, isTooLoud, lengthText, matchFiles, matchingVolume, mixChannels, sectionsProblem, toSamples } from '../src/helpers/soundImport.js';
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
// How many samples a source for the player gives
async function playedLength(source) {
  let length = 0;
  for (let chunk = await source.next(); chunk; chunk = await source.next()) {
    length += chunk.length;
  }
  return length;
}
const paths = (plan) => plan.files?.map(({ path }) => path);

describe('the list of known sound ROMs', () => {
  it('has each game and each checksum once', () => {
    const numbers = soundRomList.map(({ number }) => number);
    const checksums = soundRomList.flatMap(({ roms }) => Object.values(roms).flat());
    expect(new Set(numbers).size).toBe(numbers.length);
    expect(new Set(checksums).size).toBe(checksums.length);
    expect(checksums.every((crc) => /^[0-9a-f]{8}$/.test(crc))).toBe(true);
  });

  it('tells which sound system a game has', () => {
    expect(findGame('50059')).toMatchObject({ name: 'Medieval Madness', sound: 'dcs' });
    expect(findGame('50020')).toMatchObject({ sound: 'before-dcs' });
    expect(findGame('60022')).toMatchObject({ name: 'Addams Family Values', sound: 'dcs' });
    expect(findGame('60017')).toMatchObject({ name: 'Hot Shot Basketball', sound: 'before-dcs' });
    expect(findGame(null)).toBeNull();
  });
});

describe('planning which sound ROMs to use', () => {
  it('uses all files of a game, in any order', () => {
    const plan = planSoundFiles({ incoming: [file('a/u3', u3), file('a/u2', u2)], game });
    expect(paths(plan)).toEqual(['a/u2', 'a/u3']);
    expect(plan).toMatchObject({ check: 'same', replaced: [], leftOut: [] });
  });

  it('tells when the sounds of a game can\'t be read', () => {
    for (const [number, name] of [['10002', 'Strike Master'], ['10007', 'League Champ']]) {
      expect(planSoundFiles({ incoming: [file('u2', u2)], game: { number, name } })).toEqual({ error: `WPC Edit can't read the sounds of ${name}.` });
    }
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
    expect(await playedLength(store.trackStreamOf(0))).toBe(151 * 240);
    expect(await playedLength(store.trackStreamOf(9))).toBe(0);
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

describe('replacing sounds', () => {
  const roomy = makeSoundRoms({ roomy: true });
  const tone = Int16Array.from({ length: 24000 }, (_, i) => 5000 * Math.sin(i / 9));
  let store;
  let sound;
  beforeEach(() => {
    saved.clear();
    setActivePinia(createPinia());
    store = useSoundStore();
    store.clear();
    store.addFromStart([file('zip/u2.rom', roomy.u2), file('zip/u3.rom', roomy.u3)], game, 'game.rom');
    sound = DCSExplorer.load([roomy.u2, roomy.u3]).sounds.encode(2, tone);
  });
  const isSilent = () => store.samplesOf(2).every((sample) => sample === 0);

  it('changes the sound and the file that it is in, until it is undone', async () => {
    expect((await store.readSounds())[2]).toMatchObject({ name: '102000', room: 1016, isEdited: false });
    store.replaceSounds([{ index: 2, sound }]);
    expect(store.changeCount).toBe(1);
    expect((await store.readSounds())[2]).toMatchObject({ isEdited: true, size: sound.size });
    expect(isSilent()).toBe(false);
    const [changed, ...rest] = store.changedFiles();
    expect(rest).toEqual([]);
    expect(changed.name).toBe('u3.rom');
    expect(planSoundFiles({ incoming: [file('u2', roomy.u2), file('u3', changed.bytes)], game }).files).toHaveLength(2);
    expect(Buffer.compare(store.originalFiles()[1], roomy.u3)).toBe(0);

    store.replaceSounds([{ index: 2, sound }]);
    store.undo();
    expect(store.changeCount).toBe(1);
    store.undo();
    expect(isSilent()).toBe(true);
    expect(store.changedFiles()).toEqual([]);
  });

  it('keeps the changes in the browser until the sound ROMs are removed', async () => {
    store.replaceSounds([{ index: 2, sound }]);
    setActivePinia(createPinia());
    store = useSoundStore();
    await store.restore();
    expect(store.changeCount).toBe(1);
    expect(isSilent()).toBe(false);
    store.revertAll();
    expect(isSilent()).toBe(true);
    expect(saved.get('soundEdits')).toEqual([]);
    store.replaceSounds([{ index: 2, sound }]);
    store.clear();
    expect(saved.get('soundEdits')).toBeNull();
  });

  it('changes nothing if one of the sounds doesn\'t fit', () => {
    store.replaceSounds([{ index: 2, sound }]);
    const tooLong = { bytes: Uint8Array.from({ length: 0x80000 }, (_, i) => sound.bytes[i] ?? 0) };
    expect(() => store.replaceSounds([{ index: 2, sound }, { index: 0, sound: tooLong }])).toThrow(/free space/);
    expect(store.changeCount).toBe(1);
    expect(isSilent()).toBe(false);
  });
});

describe('preparing sound files', () => {
  it('finds the sounds by the names of the files', () => {
    const sounds = [{ index: 0, name: '12B4EC', size: 9 }, { index: 1, name: '0000FF' }];
    const files = ['12b4ec.wav', '0000FF.wav', 'other.mp3', '12B4EC.mp3'].map((name) => ({ name }));
    const { found, unknown } = matchFiles(files, sounds);
    expect(found).toEqual([{ file: files[3], sound: sounds[0] }]);
    expect(unknown).toEqual([files[1], files[2]]);
  });

  it('mixes the channels and changes the volume', () => {
    const sound = mixChannels([Float32Array.of(0.5, 1, -1), Float32Array.of(0, 1, -1)]);
    expect([...toSamples(sound)]).toEqual([8192, 32767, -32768]);
    expect(toSamples(sound, -6)[0]).toBe(4106);
    expect(isTooLoud(sound, 0)).toBe(false);
    expect(isTooLoud(sound, 1)).toBe(true);
    expect(matchingVolume(sound, toSamples(sound, -6.5))).toBeCloseTo(-6.5);
    expect(matchingVolume(sound, new Int16Array(3))).toBe(0);
  });

  it('keeps every sample of a 16-bit file as it is', () => {
    const samples = Int16Array.from({ length: 65536 }, (_, i) => i - 32768);
    expect(toSamples(Float32Array.from(samples, (sample) => sample / 32768))).toEqual(samples);
  });

  it('sends only what isn\'t automatic to the encoder', () => {
    const settings = automaticSettings();
    expect(encodeOptions(settings)).toEqual({});
    const sections = [{ start: 0, end: 1, quality: 3 }];
    settings.bandQuality[2] = 4;
    expect(encodeOptions({ ...settings, highCut: 5000, sections })).toEqual({ highCut: 5000, bandQuality: settings.bandQuality, sections });
    expect(sectionsProblem(sections)).toBe('');
    expect(sectionsProblem([{ start: 1, end: 1, quality: 3 }])).not.toBe('');
    expect(sectionsProblem([{ start: 0, end: NaN, quality: 3 }])).not.toBe('');
  });

  it('describes the frequency bands and the length', () => {
    expect(bands.map(({ end }) => end)).toEqual([4, 8, 16, 24, 32, 40, 48, 56, 64, 72, 80, 88, 96, 104, 112, 128].map((n) => n * 31250 / 256));
    expect(bands[1].name).toBe('488 Hz to 977 Hz');
    expect(lengthText(1, 1.01, {})).toBe('');
    expect(lengthText(1, 1.5, { canEdit: true })).toMatch(/0\.50 s longer.*cut off.*Edit/);
    expect(lengthText(1, 0.5, {})).toMatch(/shorter.*silence after it\.$/);
    expect(lengthText(1, 0.5, { isLooped: true })).toMatch(/repeats/);
  });
});

describe('texts', () => {
  it('writes lists and lengths', () => {
    expect(listText([])).toBe('');
    expect(listText(chipNames([2, 3, 5]))).toBe('U2, U3 and U5');
    expect([0.456, 59.96, 75.24, 600].map(formatDuration)).toEqual(['0.46 s', '1:00.0', '1:15.2', '10:00.0']);
  });

  it('tells about a track that is damaged', () => {
    const track = { number: 3, channel: 0, duration: 0, sounds: [], events: [], isDamaged: true, isEdited: false };
    expect(describeTrack(track)).toMatchObject({ note: expect.stringContaining('damaged'), isPlayable: false, canEdit: false });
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
      // The U15 of Terminator 2 that is spread has one wrong bit
      expect(store.files.every(({ isDamaged, name: fileName }) => !isDamaged || fileName === 'U15SND_P')).toBe(true);
      // All zips with sound for a game that can be read have all of it
      expect(store.isReady).toBe(store.files.length > 0);
      if (store.isReady) {
        expect(store.check).toBe('same');
      }
    }
    if (games.length > 0) {
      return;
    }
    const { game: known } = roms.map(({ bytes }) => findKnownRom(bytes)).find(Boolean);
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
    // Only sound ROMs: added to a game that isn't theirs
    expect(roms.some(({ bytes }) => findKnownRom(bytes))).toBe(true);
    if (medievalMadness) {
      const { games: [opened] } = findGames([file('game', readRom(medievalMadness))]);
      const plan = store.plan(roms, { number: '50059', name: opened.name });
      expect(plan.check).toBe('other');
    }
  });
});
