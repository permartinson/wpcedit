import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { DCSExplorer } from 'dcsexplorer';
import { addLevel, addLoop, addSound, changeChannel, changeStep, gameNotes, moveRow, parseTime, removeRow, timeText, trackRows, withIds, withoutIds } from '../src/helpers/trackEdit.js';
import { useSoundStore } from '../src/stores/soundStore.js';
import { makeSoundRoms } from './makeSoundRoms.mjs';

vi.mock('../src/stores/idb.js', () => ({ get: async () => undefined, set: async () => {} }));

const { u2, u3 } = makeSoundRoms();
const rom = DCSExplorer.load([u2, u3]);
const LONG = 0; // 100 frames
const SHORT = 1; // 50 frames
const sounds = [{ name: '100010', duration: 0.768 }, { name: '100030', duration: 0.384 }];

const play = (frame, sound, { repeats = 1, channel = 0 } = {}) => ({ frame, type: 'play', sound, channel, repeats });
const level = (frame, value, channel = 0) => ({ frame, type: 'set-level', channel, level: value });
const signal = (frame) => ({ frame, type: 'signal', value: 1 });
const end = (frame) => ({ frame, type: 'end' });

const rows = (steps) => trackRows(steps, rom.tracks.get(0, withoutIds(steps)), sounds);
const times = (steps) => steps.map(({ type, frame }) => `${type} ${frame}`);
const speech = withIds([level(0, 60), play(0, SHORT, { channel: 1 }), signal(10), signal(20), level(70, 90, 1), play(70, LONG, { channel: 1 }), level(170, 100), end(180)]);

describe('times', () => {
  it('are written so that each frame has its own, and read with a point or a comma', () => {
    for (let frame = 0; frame < 20000; frame++) {
      expect(parseTime(timeText(frame))).toBe(frame);
    }
    expect([' 0,58 ', '.5', '3', '2.'].map(parseTime)).toEqual([76, 65, 391, 260]);
    expect(['', 'x', '-1', '1.2.3', '1e3', '.'].map(parseTime)).toEqual(Array(6).fill(NaN));
  });
});

describe('moving a row', () => {
  it('moves the levels and signals of a sound with it, and nothing else', () => {
    const { steps, isLimited } = moveRow(speech, 1, 5, false);
    expect(times(steps)).toEqual(['set-level 5', 'play 5', 'signal 15', 'signal 25', 'set-level 70', 'play 70', 'set-level 170', 'end 180']);
    expect(isLimited).toBe(false);
    expect(speech[1].frame).toBe(0);
  });

  it('moves everything after it too, when asked to', () => {
    expect(times(moveRow(speech, 5, 80, true).steps)).toEqual(['set-level 0', 'play 0', 'signal 10', 'signal 20', 'set-level 80', 'play 80', 'set-level 180', 'end 190']);
  });

  it('puts sounds in the order they start', () => {
    const { steps } = moveRow(speech, 1, 75, false);
    expect(steps.map(({ id }) => id)).toEqual([4, 5, 0, 1, 2, 3, 6, 7]);
  });

  it('keeps the signals before the end', () => {
    const { steps, isLimited } = moveRow(speech, 1, 500, false);
    expect(isLimited).toBe(true);
    expect(steps.find(({ id }) => id === 1).frame).toBe(160);
    expect(steps[steps.length - 1].type).toBe('end');
  });

  it('moves the end with what comes after the last sound, but not past the sound', () => {
    expect(times(moveRow(speech, 7, 200, false).steps).slice(-2)).toEqual(['set-level 190', 'end 200']);
    const { steps, isLimited } = moveRow(speech, 7, 0, false);
    expect(times(steps).slice(-3)).toEqual(['play 70', 'set-level 70', 'end 80']);
    expect(isLimited).toBe(true);
  });

  it('keeps sounds in their loop, and the loop around them', () => {
    const music = withIds([play(0, SHORT), { frame: 50, type: 'loop-start', passes: 0 }, play(50, LONG), { frame: 150, type: 'loop-end' }, { frame: 150, type: 'wait-forever' }]);
    const moved = (...change) => moveRow(music, ...change);
    expect(times(moved(0, 90, false).steps)[0]).toBe('play 50');
    expect(times(moved(2, 10, true).steps)).toEqual(['play 0', 'loop-start 50', 'play 50', 'loop-end 150', 'wait-forever 150']);
    expect(times(moved(1, 90, false).steps)[1]).toBe('loop-start 50');
    expect(times(moved(3, 170, false).steps)[3]).toBe('loop-end 170');
    expect(times(moved(0, 10, true).steps)).toEqual(['play 10', 'loop-start 60', 'play 60', 'loop-end 160', 'wait-forever 160']);
  });
});

describe('the rows of a track', () => {
  it('leave out what isn\'t a sound, a loop or the end', () => {
    expect(rows(speech).map(({ type, frame }) => `${type} ${frame}`)).toEqual(['play 0', 'play 70', 'end 180']);
    expect(rows(speech)[0]).toMatchObject({ name: '100030', duration: 0.384 });
  });

  it('tell when a sound is cut off', () => {
    const note = (steps) => rows(withIds([level(0, 90), ...steps]))[0].note;
    expect(note([play(0, LONG), play(40, SHORT), end(90)])).toBe('Cut off after 0.31 s by 100030.');
    expect(note([play(0, LONG), play(98, SHORT), end(148)])).toBe('');
    expect(note([play(0, LONG), play(40, SHORT, { channel: 1 }), end(100)])).toBe('');
    expect(note([play(0, LONG, { repeats: 2 }), end(150)])).toBe('Cut off after 1.15 s before its end.');
    expect(note([play(0, LONG), play(0, SHORT), end(50)])).toMatch(/^Not heard/);
  });

  it('count every pass through a loop that ends', () => {
    const loops = (passes) => withIds([
      level(0, 90), { frame: 0, type: 'loop-start', passes }, play(0, SHORT), { frame: 50, type: 'loop-end' }, play(60, LONG), end(160),
    ]);
    expect(rows(loops(3)).map(({ frame }) => frame)).toEqual([0, 0, 50, 160, 260]);
    expect(rows(loops(3))[3].note).toBe('');
    expect(rows(loops(0))[3].note).toMatch(/^Never played/);
    // What is written for a sound after the loop is counted in the same way
    expect(times(moveRow(loops(3), 4, 170, true).steps).slice(-2)).toEqual(['play 70', 'end 170']);
  });

  it('tell what the game may notice', () => {
    const notes = (steps) => gameNotes(rom.tracks.get(0, withoutIds(speech)), rom.tracks.get(0, withoutIds(steps)), steps);
    expect(notes(speech)).toEqual(['The track sends 2 signals to the game while it plays. They move together with the sound before them, but stay if it is removed.']);
    expect(notes(moveRow(speech, 7, 206, false).steps)[0]).toMatch(/^The track is 0\.20 s longer than now\. The game/);
  });
});

describe('adding and removing rows', () => {
  const music = withIds([level(0, 90), play(0, SHORT), { frame: 48, type: 'loop-start', passes: 0 }, play(48, LONG), { frame: 148, type: 'loop-end' }, { frame: 148, type: 'wait-forever' }]);
  const text = (steps) => steps.map(({ type, frame, channel, sound, level: value }) => [type, frame, channel, sound ?? value].filter((part) => part !== undefined).join(' '));

  it('adds a sound where the one before it ends, and makes room for it', () => {
    const { steps, id } = addSound(speech, 1, sounds, true);
    expect(text(steps)).toEqual(['set-level 0 0 60', 'play 0 1 1', 'signal 10', 'signal 20', 'set-level 50 1 90', 'play 50 1 1', 'set-level 120 1 90', 'play 120 1 0', 'set-level 220 0 100', 'end 230']);
    expect(steps.find((step) => step.id === id)).toMatchObject({ type: 'play', frame: 50, repeats: 1 });
    expect(new Set(steps.map((step) => step.id)).size).toBe(steps.length);
  });

  it('leaves the rest where it is, when asked to', () => {
    expect(times(addSound(speech, 5, sounds, false).steps).slice(-4)).toEqual(['play 70', 'play 170', 'set-level 170', 'end 180']);
  });

  it('adds a sound no later than the next one or the end of the loop', () => {
    expect(times(addSound(music, 1, sounds, true).steps)).toEqual(['set-level 0', 'play 0', 'play 48', 'loop-start 98', 'play 98', 'loop-end 198', 'wait-forever 198']);
    expect(times(addSound(music, 3, sounds, true).steps).slice(2)).toEqual(['loop-start 48', 'play 48', 'play 148', 'loop-end 248', 'wait-forever 248']);
  });

  it('adds a sound first in the track, with a level', () => {
    expect(text(addSound(music, null, sounds, true).steps).slice(0, 4)).toEqual(['set-level 0 0 90', 'play 0 0 1', 'set-level 50 0 90', 'play 50 0 1']);
  });

  it('adds a sound to a track that has none', () => {
    expect(text(addSound(withIds([end(0)]), null, sounds, true).steps)).toEqual(['set-level 0 0 100', 'play 0 0 0', 'end 100']);
  });

  it('adds the level that is already there', () => {
    const { steps, id } = addLevel(speech, 5);
    expect(text(steps).slice(4, 7)).toEqual(['set-level 70 1 90', 'set-level 70 1 90', 'play 70 1 0']);
    expect(steps[5].id).toBe(id);
    expect(text(addLevel(speech, 6).steps).slice(-3)).toEqual(['set-level 170 0 100', 'set-level 170 0 100', 'end 180']);
  });

  it('gives a sound its level on another channel', () => {
    const steps = changeChannel(speech, 5, 2);
    expect(text(steps).slice(4, 7)).toEqual(['set-level 70 1 90', 'set-level 70 2 90', 'play 70 2 0']);
    expect(text(changeChannel(speech, 5, 0))[5]).toBe('play 70 0 0');
  });

  it('removes a sound, but not its signals and levels', () => {
    const steps = removeRow(speech, 1);
    expect(times(steps)).toEqual(['set-level 0', 'signal 10', 'signal 20', 'set-level 70', 'play 70', 'set-level 170', 'end 180']);
  });

  it('removes both ends of a repeated part, and only those', () => {
    const nested = withIds([
      { frame: 0, type: 'loop-start', passes: 2 }, play(0, SHORT), { frame: 50, type: 'loop-start', passes: 3 }, play(50, SHORT),
      { frame: 100, type: 'loop-end' }, { frame: 100, type: 'loop-end' }, end(100),
    ]);
    const left = (id) => removeRow(nested, id).map((step) => step.id);
    expect(left(0)).toEqual([1, 2, 3, 4, 6]);
    expect(left(5)).toEqual([1, 2, 3, 4, 6]);
    expect(left(4)).toEqual([0, 1, 3, 5, 6]);
  });

  it('repeats rows with their levels, and what comes after is later', () => {
    const steps = addLoop(speech, 1, 5, 3, sounds);
    expect(times(steps)).toEqual(['loop-start 0', 'set-level 0', 'play 0', 'signal 10', 'signal 20', 'set-level 70', 'play 70', 'loop-end 170', 'set-level 170', 'end 180']);
    expect(addLoop(speech, 5, 1, 3, sounds).map(({ type }) => type)).toEqual(steps.map(({ type }) => type));
    expect(rows(steps).at(-1).frame).toBe(170 * 3 + 10);
    expect(rom.tracks.get(0, withoutIds(steps)).frameCount).toBe(520);
  });

  it('repeats only whole parts', () => {
    expect(addLoop(music, 1, 3, 2, sounds)).toBeNull();
    expect(addLoop(music, 3, 4, 2, sounds)).toBeNull();
    expect(addLoop(music, 0, 0, 2, sounds)).toBeNull();
    expect(times(addLoop(music, 2, 4, 2, sounds)).slice(2, 7)).toEqual(['loop-start 48', 'loop-start 48', 'play 48', 'loop-end 148', 'loop-end 148']);
    expect(times(addLoop(music, 3, 3, 2, sounds)).slice(2, 7)).toEqual(['loop-start 48', 'loop-start 48', 'play 48', 'loop-end 148', 'loop-end 148']);
  });

  it('moves a level alone, and shows levels only when asked to', () => {
    const { steps } = moveRow(speech, 4, 60, true);
    expect(times(steps).slice(4)).toEqual(['set-level 60', 'play 70', 'set-level 170', 'end 180']);
    const track = rom.tracks.get(0, withoutIds(speech));
    expect(trackRows(speech, track, sounds, true).map(({ id }) => id)).toEqual([0, 1, 4, 5, 6, 7]);
  });

  it('tells about a channel without a level, and about a track that starts or stops repeating', () => {
    expect(rows(withIds([play(0, LONG), end(100)]))[0].note).toMatch(/^May not be heard/);
    const once = rom.tracks.get(0, withoutIds(speech));
    const forever = rom.tracks.get(0, withoutIds(music));
    expect(gameNotes(once, forever, music)).toEqual([expect.stringMatching(/^The track now repeats/)]);
    expect(gameNotes(forever, once, withIds([{ frame: 5, type: 'start-deferred', channel: 0 }]))).toEqual([expect.stringMatching(/^The track used to repeat/), expect.stringMatching(/at 1 place in/)]);
  });
});

describe('the store', () => {
  let store;
  beforeEach(() => {
    setActivePinia(createPinia());
    store = useSoundStore();
    store.clear();
    store.use(store.plan([{ path: 'u2.rom', bytes: u2 }, { path: 'u3.rom', bytes: u3 }], { number: '1', name: 'Made Up' }));
  });

  it('changes, tries out and undoes tracks', () => {
    const steps = store.stepsOf(1);
    const later = moveRow(withIds(steps), 0, 10, true).steps;
    expect(store.previewTrack(1, withoutIds(later)).frameCount).toBe(60);
    expect(store.changedFiles()).toEqual([]);
    store.editTrack(1, withoutIds(later));
    store.editTrack(1, withoutIds(changeStep(later, 0, { sound: LONG })));
    expect(store.changeCount).toBe(2);
    expect(store.changedFiles().map(({ name }) => name)).toEqual(['u2.rom']);
    expect(store.readTracks()[1]).toMatchObject({ isEdited: true, sounds: [{ sound: LONG }] });
    store.undo();
    expect(store.stepsOf(1)[0]).toMatchObject({ sound: SHORT, frame: 10 });
    store.revertAll();
    expect(store.stepsOf(1)).toEqual(steps);
    expect(store.changedFiles()).toEqual([]);
  });

  it('knows if there are four or six channels', () => {
    expect(store.channels()).toEqual([0, 1, 2, 3]);
    store.editTrack(1, [play(0, SHORT, { channel: 5 }), end(60)]);
    expect(store.channels()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('changes nothing when the steps can\'t be used', () => {
    store.editTrack(1, [play(3, SHORT), end(60)]);
    expect(() => store.editTrack(1, [play(0, 99), end(60)])).toThrow();
    expect(store.changeCount).toBe(1);
    expect(store.stepsOf(1)[0].frame).toBe(3);
  });
});
