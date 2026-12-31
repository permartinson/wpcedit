// The sounds of games from before DCS: which files are used, what the view
// shows, and the files for Furnace
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { Pin2151Explorer } from 'pin2151explorer';
import { writeSong } from '../src/helpers/furnaceFile.js';
import { readOlderSounds } from '../src/helpers/olderSounds.js';
import { findRows } from '../src/helpers/rowGrid.js';
import { planSoundFiles } from '../src/helpers/soundRoms.js';
import { searchSounds, searchTracks, soundsText } from '../src/helpers/soundText.js';
import { trackToFurnace } from '../src/helpers/trackToFurnace.js';
import { useSoundStore } from '../src/stores/soundStore.js';
import { readFurnaceFile } from './furnaceReader.mjs';
import { makeOlderSoundRoms } from './makeOlderSoundRoms.mjs';
import { makeSoundRoms } from './makeSoundRoms.mjs';

const saved = vi.hoisted(() => new Map());
vi.mock('../src/stores/idb.js', () => ({
  get: async (key) => saved.get(key),
  set: async (key, value) => { saved.set(key, value); },
}));

const { u18, u15 } = makeOlderSoundRoms();
const other = makeOlderSoundRoms({ version: 2 });
const dcs = makeSoundRoms();
const file = (path, bytes) => ({ path, bytes });
const older = { number: '50020', name: 'TWILIGHT ZONE' };
const dcsGame = { number: '50059', name: 'MEDIEVAL MADNESS' };
const paths = (plan) => plan.files?.map(({ path }) => path);

describe('planning which sound ROMs to use from before DCS', () => {
  it('uses all files of a game, in any order', () => {
    const plan = planSoundFiles({ incoming: [file('u15', u15), file('readme', new Uint8Array(9)), file('u18', u18)], game: older });
    expect(paths(plan)).toEqual(['u18', 'u15']);
    expect(plan).toMatchObject({ check: 'unknown', replaced: [], leftOut: [] });
  });

  it('adds one file at a time, in any order', () => {
    for (const [one, two] of [[file('u18', u18), file('u15', u15)], [file('u15', u15), file('u18', u18)]]) {
      const before = planSoundFiles({ incoming: [one], game: older });
      expect(paths(before)).toEqual([one.path]);
      expect(paths(planSoundFiles({ existing: before.files, incoming: [two], game: older }))).toEqual(['u18', 'u15']);
    }
  });

  it('lets the user choose between versions, and takes the nearest at the start', () => {
    const incoming = [file('a/u18', u18), file('a/u15', u15), file('b/u18', other.u18), file('b/u15', other.u15)];
    const { choices } = planSoundFiles({ incoming, game: older });
    expect(choices.map(({ path }) => path)).toEqual(['a/u18', 'b/u18']);
    expect(paths(planSoundFiles({ incoming, game: older, near: 'b/game.rom' }))[0]).toBe('b/u18');
  });

  it('tells which files are replaced', () => {
    const existing = [file('u18', u18), file('u15', u15)];
    const plan = planSoundFiles({ existing, incoming: [file('new', other.u18)], game: older });
    expect(paths(plan)).toEqual(['new', 'u15']);
    expect(plan.replaced).toEqual(['U18']);
  });

  it('changes between the sound systems, and goes by the game if both are there', () => {
    const existing = [file('u2', dcs.u2), file('u3', dcs.u3)];
    const plan = planSoundFiles({ existing, incoming: [file('u18', u18)], game: older });
    expect(paths(plan)).toEqual(['u18']);
    expect(plan.replaced).toEqual(['U2', 'U3']);
    const incoming = [...existing, file('u18', u18), file('u15', u15)];
    expect(paths(planSoundFiles({ incoming, game: older }))).toEqual(['u18', 'u15']);
    expect(paths(planSoundFiles({ incoming, game: dcsGame }))).toEqual(['u2', 'u3']);
  });
});

describe('sound store with sound ROMs from before DCS', () => {
  let store;
  beforeEach(() => {
    saved.clear();
    setActivePinia(createPinia());
    store = useSoundStore();
    store.clear();
  });

  it('tells what is loaded and what is missing', () => {
    store.use(store.plan([file('zip/a.rom', u15)], older));
    expect(store).toMatchObject({ system: 'before-dcs', files: [{ name: 'a.rom', chip: 'U14 or U15' }], needsFirst: true, isReady: false });
    store.clear();
    store.use(store.plan([file('b.rom', u18)], older));
    expect(store).toMatchObject({ files: [{ chip: 'U18' }], missing: ['U15'], needsFirst: false, isReady: false });
    store.use(store.plan([file('a.rom', u15)], older));
    expect(store).toMatchObject({ missing: [], isReady: true, error: '' });
    expect(store.changedFiles()).toEqual([]);
  });

  it('is kept when the app starts again, and emptied when it is cleared', async () => {
    store.use(store.plan([file('a', u18), file('b', u15)], older));
    setActivePinia(createPinia());
    store = useSoundStore();
    await store.restore();
    expect(store).toMatchObject({ system: 'before-dcs', isReady: true });
    expect(store.originalFiles()).toEqual([u18, u15]);
    store.clear();
    expect(store).toMatchObject({ system: 'dcs', isReady: false });
  });

  it('tells about a file with the wrong checksum', () => {
    const changed = u15.slice();
    changed[0x130]++;
    store.use(store.plan([file('a', u18), file('b', changed)], older));
    expect(store).toMatchObject({ isReady: true, files: [{ isDamaged: false }, { isDamaged: true }] });
  });
});

describe('the sounds from before DCS', () => {
  const reader = readOlderSounds([u18, u15]);
  const { tracks, sounds } = reader.lists();

  it('are listed with their tracks', () => {
    expect(tracks.map(({ name, kind, hasNotes, isPlayable }) => [name, kind, hasNotes, isPlayable])).toEqual([
      ['01', 'music', true, true], ['04', 'effect', false, true], ['05', 'speech', false, true],
    ]);
    expect(tracks[0].about).toMatch(/^1\.41 s, repeats from 0\.95 s, 4 notes$/);
    expect(tracks[0].parts).toMatchObject([{ items: [{ name: 'BC:412C', note: '4 times' }] }]);
    expect(sounds.map(({ name, trackNames }) => [name, trackNames])).toEqual([['BC:4000', ['05']], ['BC:412C', ['01']], ['BC:42BC', ['04']]]);
    expect(searchTracks(tracks, '42bc').map(({ name }) => name)).toEqual(['04']);
    expect(searchSounds(sounds, '05').map(({ name }) => name)).toEqual(['BC:4000']);
    expect(soundsText(sounds).split('\n')[2]).toBe('BC-412C.wav\t0.04\t400\tno\t01');
  });

  it('can be exported, with the part that repeats played several times', () => {
    const seconds = (wav) => (wav.length - 44) / 2 / 55930;
    const [once, twice] = [reader.trackWav(1), reader.trackWav(1, 2)];
    expect(seconds(twice) - seconds(once)).toBeCloseTo(0.46, 1);
    const hasLoop = (wav) => new TextDecoder('latin1').decode(wav).includes('smpl');
    expect([once, twice, reader.trackWav(4, 2)].map(hasLoop)).toEqual([false, true, false]);
    expect(new TextDecoder().decode(reader.soundWav(0).subarray(0, 4))).toBe('RIFF');
    expect(reader.soundWav(9)).toBeNull();
    expect(reader.trackWav(9)).toBeNull();
    const played = [...reader.trackChunks(1, 2)].flatMap((chunk) => [...chunk]);
    expect(played).toEqual([...new Int16Array(twice.slice(44, 44 + 2 * played.length).buffer)]);
    expect(played.length / 55930).toBeCloseTo(1.87, 1);
    expect([...reader.trackChunks(9)]).toEqual([]);
    expect(reader.trackText(1)).toMatch(/^Track 01, music/);
    expect(reader.tracksText()).toMatch(/Track 05, speech/);
  });
});

describe('Furnace files', () => {
  const reader = readOlderSounds([u18, u15]);
  const rom = Pin2151Explorer.load([u18, u15]);
  const effect = { jump: 0x0b, stop: 0xff, delay: 0xed };
  const C4 = 60 + 48;

  it('have the notes at the right time, the sounds and the loop', async () => {
    const song = readFurnaceFile(await reader.trackFurnace(1, 'Made up'));
    expect(song).toMatchObject({ version: 181, title: 'Made up', chips: [0x82, 0xc0], instruments: ['Instrument 0', 'Sound BC:412C'], samples: [{ name: 'Sound BC:412C' }] });
    const cells = song.patterns.filter(({ channel }) => channel === 0)
      .flatMap(({ index, rows }) => rows.map((cell) => ({ ...cell, row: cell.row + index * song.patternLength })));
    const notes = cells.filter(({ note }) => note < 180);
    expect(notes.map(({ note }) => note - C4)).toEqual([0, 9, 9]);
    const last = Math.max(...cells.map(({ row }) => row));
    expect(cells.at(-1)).toMatchObject({ row: last, effects: { [effect.jump]: 1 } });
    // From the loop's first row to its end is as long as in the track
    const { loop, tickDuration } = rom.tracks.get(1);
    expect((last + 1 - song.patternLength) * song.rowSeconds).toBeCloseTo(loop.endTime - loop.startTime, 4);
    const timeOf = ({ row, effects }) => (row + (effects[effect.delay] ?? 0) / song.ticksPerRow) * song.rowSeconds;
    expect(timeOf(notes[1]) - timeOf(notes[0])).toBeCloseTo(40 * tickDuration, 4);
  });

  it('stop at the end of a track that doesn\'t repeat', async () => {
    const song = readFurnaceFile(await reader.trackFurnace(4, 'Effect'));
    expect(song.patterns[0].rows.at(-1).effects).toHaveProperty(String(effect.stop));
    expect(song.samples).toEqual([{ name: 'Sound BC:42BC', length: 801 }]);
  });

  it('point to blocks that are there', () => {
    const bytes = writeSong(trackToFurnace(rom, rom.tracks.get(1), { title: 'å' }));
    const text = new TextDecoder('latin1').decode(bytes);
    expect(text.match(/INS2/g)).toHaveLength(2);
    // The instruments come first in the list of pointers
    const at = new DataView(new ArrayBuffer(4));
    at.setUint32(0, text.indexOf('INS2'), true);
    expect(text).toContain(String.fromCharCode(...new Uint8Array(at.buffer)));
  });

  it('find rows from the times of the notes', () => {
    const times = Array.from({ length: 32 }, (_, i) => 0.1 + i * 0.125 + (i % 3) * 0.001);
    const { length, start } = findRows({ times, period: 4, repeats: true, countCrowded: () => 0 });
    expect(length).toBeCloseTo(0.125);
    expect((times[0] - start) / length % 1).toBeLessThan(0.1);
  });
});
