// Replacing music and sounds in the games from before DCS
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { Pin2151Explorer } from 'pin2151explorer';
import { writeSong } from '../src/helpers/furnaceFile.js';
import { readOlderSounds } from '../src/helpers/olderSounds.js';
import { matchFiles } from '../src/helpers/soundImport.js';
import { trackToFurnace } from '../src/helpers/trackToFurnace.js';
import { wavFile } from '../src/helpers/wavFile.js';
import { useSoundStore } from '../src/stores/soundStore.js';
import { makeOlderSoundRoms } from './makeOlderSoundRoms.mjs';
import { makeWav } from './makeWav.mjs';

const saved = vi.hoisted(() => new Map());
vi.mock('../src/stores/idb.js', () => ({
  get: async (key) => structuredClone(saved.get(key)),
  set: async (key, value) => { saved.set(key, structuredClone(value)); },
}));

const { u18, u15 } = makeOlderSoundRoms();
const game = { number: '50020', name: 'TWILIGHT ZONE' };
const rom = Pin2151Explorer.load([u18, u15]);
const exported = trackToFurnace(rom, rom.tracks.get(1), { title: 'Made up' });
const same = writeSong(exported);
// The first note is higher
const songWith = (note) => {
  const [first, ...others] = exported.channels;
  return writeSong({ ...exported, channels: [new Map([...first, [0, { ...first.get(0), note }]]), ...others] });
};
const [speech, sampled] = [0, 1];
const tone = (length) => Int16Array.from({ length }, (_, i) => 9000 * Math.sin(i / 5));

describe('changing the sounds from before DCS', () => {
  let store;
  const openStore = () => {
    setActivePinia(createPinia());
    store = useSoundStore();
  };
  // As the app reads them, with the changes that are made
  const reader = () => readOlderSounds([u18, u15], store.madeChanges());
  const lists = () => reader().lists();
  const replaceMusic = async (file) => store.replaceMusic((await reader().readFurnace(1, file)).song);
  const replaceSound = (index, length) => store.replaceSounds([{ index, sound: reader().encodeSound(index, tone(length)) }]);

  beforeEach(() => {
    saved.clear();
    openStore();
    store.clear();
    store.use(store.plan([{ path: 'a/u18.rom', bytes: u18 }, { path: 'a/u15.rom', bytes: u15 }], game));
  });

  it('replaces music, until it is undone', async () => {
    const before = lists();
    await replaceMusic(songWith(64));
    expect(store.changeCount).toBe(1);
    expect(store.changedFiles().map(({ name }) => name)).toEqual(['u18.rom']);
    const [track] = lists().tracks;
    expect(track).toMatchObject({ isEdited: true, canImport: true, name: '01' });
    expect(track.about).toMatch(/^1\.38 s, repeats from 0\.93 s, /);
    const { bytes } = store.changedFiles()[0];
    expect(Pin2151Explorer.load([bytes, u15]).tracks.get(1).notes[0].pitch).toBe(64);
    store.undo();
    expect(store).toMatchObject({ changeCount: 0 });
    expect(store.changedFiles()).toEqual([]);
    expect(lists()).toEqual(before);
  });

  it('compares a song with the one that the game had from the start', async () => {
    await replaceMusic(songWith(64));
    // The file that the song came from is what is exported
    expect(await reader().trackFurnace(1, 'Title')).toEqual(songWith(64));
    expect(await reader().readFurnace(1, songWith(67))).toMatchObject({ changed: [0], fits: true });
    await replaceMusic(songWith(67));
    expect(store.changeCount).toBe(2);
    store.undo();
    // The old song can be put back, as a change of its own
    const { song, changed } = await reader().readFurnace(1, same);
    expect(changed).toEqual([]);
    store.replaceMusic(song);
    expect(store.changeCount).toBe(2);
    expect(store.changedFiles()).toEqual([]);
    expect(lists().tracks[0].isEdited).toBe(false);
    expect((await reader().readFurnace(1, same)).song).toBeNull();
    store.undo();
    expect(lists().tracks[0].isEdited).toBe(true);
  });

  it('can play a song before it is used', async () => {
    const current = reader();
    const old = [...current.trackChunks(1)];
    const { song } = await current.readFurnace(1, songWith(64));
    const played = [...current.songChunks(song)];
    expect(played).not.toEqual(old);
    expect([...current.trackChunks(1)]).toEqual(old);
    // Also when it is stopped before the end
    const stopped = current.songChunks(song);
    expect(stopped.next().value).toEqual(played[0]);
    stopped.return();
    expect([...current.trackChunks(1)]).toEqual(old);
    current.setChanges([[song]]);
    expect([...current.trackChunks(1)]).toEqual(played);
  });

  it('replaces speech and sampled sounds, which keep their names when they are moved', async () => {
    const names = lists().sounds.map(({ name }) => name);
    replaceSound(sampled, 900);
    replaceSound(speech, 2000);
    expect(store.changeCount).toBe(2);
    const { sounds, tracks } = lists();
    expect(sounds.map(({ name }) => name)).toEqual(names);
    expect(sounds.map(({ isEdited, size }) => [isEdited, size])).toEqual([[true, 250], [true, 900], [false, 801]]);
    expect(tracks[0].parts[0].items[0].name).toBe('BC:412C');
    expect(reader().trackText(1)).toContain('BC:412C');
    expect(store.samplesOf(sampled)).toHaveLength(900);
    // Files that were exported before still have the name of the sound
    expect(await reader().readFurnace(1, same)).toMatchObject({ leftOut: [] });
    const files = store.changedFiles();
    const again = Pin2151Explorer.load(['u18.rom', 'u15.rom'].map((name) => files.find((file) => file.name === name)?.bytes ?? u15));
    expect(again.files.every(({ checksum }) => checksum.isValid)).toBe(true);
  });

  it('tells how long a sound can be', () => {
    const { room } = lists().sounds[sampled];
    expect(() => reader().encodeSound(sampled, tone(room + 1))).toThrow(/^It is [\d.]+ s long, and there is only room for [\d.]+ s\.$/);
  });

  it('changes nothing if a sound doesn\'t fit', async () => {
    await replaceMusic(songWith(64));
    const files = store.changedFiles();
    const sound = { bytes: new Uint8Array(0x8000) };
    expect(() => store.replaceSounds([{ index: sampled, sound }])).toThrow(/enough empty space/);
    expect(store.changeCount).toBe(1);
    expect(store.changedFiles()).toEqual(files);
  });

  it('keeps the changes in the browser', async () => {
    await replaceMusic(songWith(64));
    replaceSound(speech, 1000);
    const files = store.changedFiles();
    openStore();
    await store.restore();
    expect(store).toMatchObject({ system: 'before-dcs', changeCount: 2 });
    expect(store.changedFiles()).toEqual(files);
    store.revertAll();
    expect(store.changedFiles()).toEqual([]);
  });
});

describe('sound files for the games from before DCS', () => {
  it('are found by the names that they are exported with', () => {
    const sounds = [{ index: 0, name: 'BC:4000', size: 9 }];
    const files = ['BC-4000.wav', 'bc-4000.mp3', 'BC4000.wav'].map((name) => ({ name }));
    expect(matchFiles(files, sounds)).toEqual({ found: [{ file: files[1], sound: sounds[0] }], unknown: [files[2]] });
  });

  it('are written as WAV', () => {
    const samples = Int16Array.from({ length: 11186 }, (_, i) => 8000 * Math.sin(2 * Math.PI * 440 * i / 11186));
    expect(wavFile(samples, 11186)).toEqual(new Uint8Array(makeWav({ seconds: 1, rate: 11186 })));
  });
});
