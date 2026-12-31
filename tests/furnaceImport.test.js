// Reading songs from Furnace, and turning them into music for the games from
// before DCS. How each effect sounds was compared with what Furnace writes to
// the chip (its VGM export) when this was made.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Pin2151Explorer } from 'pin2151explorer';
import { NOTE_OFF, packSong, writeSong } from '../src/helpers/furnaceFile.js';
import { playSong } from '../src/helpers/furnacePlayer.js';
import { readSong } from '../src/helpers/furnaceReader.js';
import { furnaceToMusic } from '../src/helpers/furnaceToMusic.js';
import { readOlderSounds } from '../src/helpers/olderSounds.js';
import { trackToFurnace } from '../src/helpers/trackToFurnace.js';
import { makeOlderSoundRoms } from './makeOlderSoundRoms.mjs';

const { u18, u15 } = makeOlderSoundRoms();
const rom = Pin2151Explorer.load([u18, u15]);
const track = rom.tracks.get(1);
const exported = trackToFurnace(rom, track, { title: 'Made up' });
// Opened in Furnace 0.6.8.3, with a D-4 of a new instrument in row 1, and saved
const saved = new Uint8Array(readFileSync(join(import.meta.dirname, 'files/saved-by-furnace.fur')));

const voice = { name: 'Voice', registers: [0xc7, 0, 1, 1, 1, 1, 10, 20, 30, 40, ...Array(16).fill(0x1f)], operators: 15 };

// A song with a tenth of a second and 6 ticks in each row. `cells` has
// [row, { note, instrument, volume, effects }] for the first channel.
const makeSong = (cells, { rows = 8, ...more } = {}) => {
  const all = new Map(cells.map(([row, cell]) => [row, { effects: [], ...cell }]));
  const last = all.get(rows - 1) ?? { effects: [] };
  all.set(rows - 1, { ...last, effects: [...last.effects, [0xff, 0]] });
  return {
    title: 'Test', author: '', system: '', rowLength: 0.1, ticksPerRow: 6, patternLength: 64, orderCount: 1,
    channels: [all, ...Array.from({ length: 7 }, () => new Map())], chipVolumes: [1], effectColumns: Array(8).fill(3),
    instruments: [voice], samples: [], ...more,
  };
};
const play = async (cells, more) => playSong(await readSong(writeSong(makeSong(cells, more))));
const note = (number, ...effects) => ({ note: number, instrument: 0, volume: 127, effects });
// The events of the first channel, with the time in ticks
const eventsOf = ({ channels: [events] }) => events.map(({ time, type, pitch, volume }) => [Math.round(time * 60), type, pitch, volume]);
const pitches = (played) => eventsOf(played).map(([, , pitch]) => pitch);

describe('songs from Furnace', () => {
  it('are played with the notes at their ticks', async () => {
    const played = await play([[0, note(60)], [1, note(64, [0xed, 3])], [2, { volume: 100 }], [3, { note: NOTE_OFF }]]);
    expect(eventsOf(played)).toEqual([[0, 'on', 60, 127], [9, 'on', 64, 127], [12, 'change', 64, 100], [18, 'off', undefined, undefined]]);
    expect(played.duration).toBeCloseTo(0.8);
    expect(played.loopStartTime).toBeUndefined();
    expect(played.missingInstruments).toBe(0);
    expect(played.stepDuration).toBeCloseTo(0.1);
  });

  it('repeat from where they jump to', async () => {
    const played = await play([[0, note(60)], [4, { effects: [[0x0b, 0]] }]], { rows: 6 });
    expect(played.loopStartTime).toBe(0);
    expect(played.duration).toBeCloseTo(0.5);
  });

  it('have slides, arpeggios, vibrato and fades', async () => {
    const slide = pitches(await play([[0, note(60, [0x01, 16])], [1, { effects: [[0x01, 0]] }]]));
    expect(slide[0]).toBe(60.5);
    expect(slide).toEqual(slide.toSorted((a, b) => a - b));
    expect(slide).toHaveLength(6);
    expect(pitches(await play([[0, note(60, [0x00, 0x47])]])).slice(0, 4)).toEqual([60, 64, 67, 60]);
    const portamento = pitches(await play([[0, note(60)], [1, { ...note(62), effects: [[0x03, 8]] }]], { rows: 20 }));
    expect(portamento.at(-1)).toBe(62);
    expect(portamento.length).toBeGreaterThan(3);
    const vibrato = pitches(await play([[0, note(60, [0x04, 0x4f])]]));
    expect(Math.min(...vibrato)).toBeLessThan(60);
    expect(Math.max(...vibrato)).toBeGreaterThan(60);
    const fade = eventsOf(await play([[0, note(60, [0x0a, 0x04])]])).map(([, , , volume]) => volume);
    expect(fade).toEqual(fade.toSorted((a, b) => b - a));
    expect(fade.at(-1)).toBeLessThan(110);
  });

  it('change the instrument with effects', async () => {
    const { channels: [events], settings } = await play([[0, note(60)], [1, { effects: [[0x12, 5], [0x61, 3], [0x17, 200]] }]]);
    const { registers } = events.at(-1);
    expect(registers[6]).toBe(5);
    expect(registers[0] & 7).toBe(3);
    expect(settings).toMatchObject([{ register: 0x18, value: 200 }]);
  });

  it('are read as Furnace saves them', async () => {
    const song = await readSong(saved);
    expect(song.instruments.map(({ name }) => name)).toEqual(['Instrument 0', 'Sound BC:412C', 'Instrument 2']);
    const { changed, leftOut, music } = await furnaceToMusic(rom, track, saved);
    expect({ changed, leftOut }).toEqual({ changed: [0], leftOut: [] });
    expect(music.channels[0].filter(({ type }) => type === 'note').map(({ pitch }) => pitch)).toEqual([60, 62, 69, 69]);
  });

  it('can\'t be used if they are something else', async () => {
    const messageFor = (bytes) => readSong(bytes).then(() => '', ({ message }) => message);
    const song = writeSong(exported);
    const other = song.slice();
    other[other.indexOf(0x82, 40)] = 0x83;
    const old = song.slice();
    old[16] = 100;
    expect(await messageFor(new Uint8Array(100))).toMatch(/isn't a song from Furnace/);
    expect(await messageFor(song.subarray(0, 500))).toMatch(/damaged/);
    expect(await messageFor(other)).toMatch(/other sound chips/);
    expect(await messageFor(old)).toMatch(/old version/);
    expect(await messageFor(await packSong(song))).toBe('');
  });
});

describe('songs from Furnace as music in the game', () => {
  const importSong = (song) => furnaceToMusic(rom, track, writeSong(song));
  const withNote = (row, changes) => {
    const [first, ...others] = exported.channels;
    return { ...exported, channels: [new Map([...first, [row, { ...first.get(row), ...changes }]]), ...others] };
  };

  it('are recognized if nothing is changed', async () => {
    const { changed, leftOut, title, music } = await importSong(exported);
    expect({ changed, leftOut, title }).toEqual({ changed: [], leftOut: [], title: 'Made up' });
    expect(music.keptChannels).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('keep the channels that aren\'t changed', async () => {
    const { changed, music } = await importSong(withNote(0, { note: 64 }));
    expect(changed).toEqual([0]);
    expect(music.keptChannels).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const edited = Pin2151Explorer.load([u18, u15]);
    edited.tracks.edit(1, edited.tracks.encode(1, music));
    const after = edited.tracks.get(1);
    expect(after.notes.slice(0, 3).map(({ pitch }) => pitch)).toEqual([64, 69, 69]);
    after.notes.slice(0, 3).forEach(({ time }, i) => expect(time).toBeCloseTo(track.notes[i].time, 2));
    expect(after.sounds.slice(0, 2)).toEqual(track.sounds.slice(0, 2));
  });

  it('are all new if the length is changed', async () => {
    const { changed, music } = await importSong({ ...exported, rowLength: exported.rowLength * 1.5 });
    expect(changed).toHaveLength(9);
    expect(music.keptChannels).toEqual([]);
    expect(music.duration / track.duration).toBeCloseTo(1.5, 1);
  });

  it('tell what is left out', async () => {
    const samples = [{ name: 'Clap', sampleRate: 8000, samples: new Int16Array(100) }];
    const { leftOut } = await importSong({ ...withNote(0, { effects: [[0x10, 9]] }), samples });
    expect(leftOut).toHaveLength(2);
    expect(leftOut[0]).toBe('These effects: 10xx (1 time).');
    expect(leftOut[1]).toMatch(/^Samples that aren't in the game: Clap\./);
  });

  it('can\'t be empty', async () => {
    await expect(importSong(makeSong([]))).rejects.toThrow('nothing in the song');
  });

  it('can be tried without changing the game', async () => {
    const reader = readOlderSounds([u18, u15]);
    const old = reader.trackWav(1);
    expect(await reader.readFurnace(1, writeSong(exported))).toMatchObject({ changed: [], size: 0, fits: true, next: null, song: null });
    const file = writeSong(withNote(0, { note: 64 }));
    const { size, room, fits, song } = await reader.readFurnace(1, file);
    expect(fits).toBe(true);
    expect(size).toBeGreaterThan(0);
    expect(size).toBeLessThan(room);
    expect([...reader.songChunks(song)]).not.toEqual([...reader.trackChunks(1)]);
    expect(reader.trackWav(1)).toEqual(old);
    // Notes that never come again take much space
    let seed = 1;
    const random = (below) => {
      seed = (seed * 48271) % 0x7fffffff;
      return seed % below;
    };
    const notes = Array.from({ length: 1900 }, (_, i) => [i, note(40 + random(50), [0xed, random(6)])]);
    const long = makeSong(notes, { rows: 1920, orderCount: 30 });
    expect(await reader.readFurnace(1, writeSong(long))).toMatchObject({ fits: false, song: null });
  });
});
