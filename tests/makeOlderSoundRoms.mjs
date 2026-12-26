// A small made-up game with sound from before DCS, so that the tests also run
// without ROM files. Used by both Vitest and Playwright. The tests of the
// Pin2151Explorer.js library make their games in the same way.

const SIZE = 0x20000;
const PART_SIZE = 0x8000;
const U18_BANKS = [0x7c, 0x7d, 0x7e, 0x7f];
const U15_BANKS = [0xbc, 0xbd, 0xbe, 0xbf];
const LISTS_START = 0x4000;
const FIRST_FREE = 0x4100;
// Where C000 is in U18.
const FIXED = SIZE - 0x4000 - 0xc000;
const EMPTY_START = 0xc000;
const EMPTY_END = 0xd000;
const NO_COMMAND = [0x0b, 0];
const UNUSED_CODE = 0xdd80;
const unusedCodes = [0x01, 0x20, 0x3f];

const word = (value) => [(value >> 8) & 0xff, value & 0xff];

// An instrument that can be heard: a short attack, and then it fades slowly.
const instrument = [
  ...[0xc7, 0x00],
  ...[0x01, 0x01, 0x02, 0x01],
  ...[0x20, 0x10, 0x10, 0x08],
  ...[0x1f, 0x1f, 0x1f, 0x1f],
  ...[0x05, 0x05, 0x05, 0x05],
  ...[0x02, 0x02, 0x02, 0x02],
  ...[0x18, 0x18, 0x18, 0x18],
];

function makeRom(game) {
  const u18 = new Uint8Array(SIZE);
  const u15 = new Uint8Array(SIZE);
  writeProgram(u18, game.tempo ?? 0x40);
  // Space for new music and sounds
  u18.fill(0xff, EMPTY_START + FIXED, EMPTY_END + FIXED);
  u15.fill(0xff, PART_SIZE, 2 * PART_SIZE);

  let next = FIRST_FREE;
  const add = (bytes) => {
    const address = next;
    u18.set(bytes, address - LISTS_START);
    next += bytes.length;
    return address;
  };
  const addWords = (words) => add(words.flatMap(word));
  let nextRecording = 0x4000;
  const addRecording = (bytes) => {
    const start = nextRecording;
    u15.set(bytes, start - 0x4000);
    nextRecording += bytes.length;
    return [U15_BANKS[0], ...word(start), ...word(nextRecording + 1)];
  };

  const nothing = add(music(end()));
  const musicLists = (game.music ?? []).map((voices) => {
    const positions = Array.from({ length: 10 }, (_, i) => (voices[i] ? add(voices[i]) : nothing));
    return addWords(positions);
  });
  const effectLists = (game.effects ?? []).map((voices) => {
    const channels = Object.keys(voices).map(Number);
    const bits = (from) =>
      channels.reduce((sum, i) => sum | (i >= from && i < from + 8 ? 1 << (i - from) : 0), 0);
    const positions = channels.map((i) => word(add(voices[i])));
    const count = channels.filter((i) => i < 8).length;
    return add([
      bits(0),
      ...positions.slice(0, count).flat(),
      bits(8),
      ...positions.slice(count).flat(),
    ]);
  });
  const speechLists = (game.speech ?? []).map((phrases) => add([...phrases, 0xff]));
  const phrases = (game.phrases ?? []).map((bytes) => add(addRecording(bytes)));
  const waiting = addWords([add([0, 1, 2, 3])]);
  const commands = [...game.commands, NO_COMMAND];

  const pointers = {
    0x4001: add(instrument),
    0x4003: add((game.samples ?? []).flatMap(addRecording)),
    0x4005: addWords([waiting]),
    0x4007: addWords(effectLists),
    0x4009: addWords([waiting]),
    0x400b: addWords(speechLists),
    0x400f: add(commands.flat()),
    0x4011: addWords(musicLists),
    0x4013: add([0]),
    0x4015: addWords(phrases),
  };
  for (const [address, value] of Object.entries(pointers)) {
    u18.set(word(value), Number(address) - LISTS_START);
  }
  u18[0x400e - LISTS_START] = commands.length - 1;
  return { u18: balance(u18, U18_BANKS), u15: balance(u15, U15_BANKS) };
}

// Only the few instructions of a sound program that the library looks for, and its tables.
function writeProgram(u18, tempo) {
  const set = (address, bytes) => u18.set(bytes, address + FIXED);
  const tables = { checksums: 0xd000, notes: 0xd100, keyCodes: 0xd200, volumes: 0xd300 };
  const handlers = 0xd400;
  const commandHandlers = 0xd500;
  set(tables.checksums, [...U18_BANKS, ...U15_BANKS, 0xff]);
  set(
    tables.notes,
    Array.from({ length: 128 }, (_, i) => Math.floor(i / 4) * 3 + Math.min(i % 4, 2)),
  );
  set(
    tables.keyCodes,
    Array.from({ length: 96 }, (_, i) => {
      const note = i % 12;
      return (Math.floor(i / 12) << 4) | (note + Math.floor(note / 3));
    }),
  );
  set(
    tables.volumes,
    Array.from({ length: 256 }, (_, i) => i),
  );
  const handlerOf = (code) =>
    unusedCodes.includes(code) ? UNUSED_CODE : 0xde00 + 0x10 * code;
  set(handlers, Array.from({ length: 64 }, (_, code) => word(handlerOf(code))).flat());
  set(0xdd00, [0x8e, ...word(tables.checksums), 0xe6, 0x80, 0xc1, 0xff]);
  set(0xdd10, [0x84, 0x3f, 0x48, 0x8e, ...word(handlers)]);
  set(0xdd20, [0x8e, ...word(commandHandlers), 0xae, 0x8b, 0x35, 0x02, 0xad, 0x84]);
  set(0xdd30, [0x8e, ...word(tables.volumes), 0xa6, 0x8b, 0x97, 0x31]);
  set(0xdd40, [0x86, tempo, 0x97, 0x38, 0x97, 0x3a]);
  set(handlerOf(0x08), [0x86, 0x05, 0x3d]);
}

// Makes the sum of each part and its bank byte 0, as in a real game.
function balance(file, banks) {
  banks.forEach((bank, part) => {
    const last = (part + 1) * PART_SIZE - 1;
    file[last] = 0;
    const sum = file.subarray(last + 1 - PART_SIZE, last).reduce((a, b) => a + b, bank);
    file[last] = -sum & 0xff;
  });
  return file;
}

// The bytes of the instructions for a channel in music.
const music = (...instructions) =>
  instructions.flatMap(([code, ...operands]) => [code | 0x80, ...operands]);

// The same for an effect.
const effect = (...instructions) => instructions.flat();

const chooseInstrument = (number = 0) => [0x0c, number];
const note = (number, length) => [0x0a, number, ...word(length)];
const loop = (passes) => [0x0d, passes];
const endLoop = () => [0x0e];
const playSample = (number, length) => [0x08, number, ...word(length)];
const end = () => [0x3d];

const C4 = 0x3e;
const A4 = 0x4a;
const recording = (count, value) => Array(count).fill(value);

// Track 01 is music: C4 and A4, and then A4 and a sound that repeat. Track 04 is an
// effect with another sound, and 05 is speech.
export function makeOlderSoundRoms({ version = 1 } = {}) {
  return makeRom({
    commands: [[0, 0], [1, 0], [0, 0], [0, 0], [4, 0], [7, 0]],
    music: [{
      0: music(chooseInstrument(), note(C4, 40), note(A4, 40), loop(0), note(A4, 40), endLoop()),
      8: music(playSample(0, 40), playSample(0, 40), loop(0), playSample(0, 40), endLoop()),
    }],
    effects: [{ 8: effect(playSample(1, 100), end()) }],
    samples: [recording(400, 0x90), recording(800 + version, 0x70)],
    phrases: [recording(300, 0x33)],
    speech: [[0]],
  });
}
