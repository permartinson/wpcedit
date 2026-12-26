// Recognizes the sound ROMs of games from before DCS: U18, and U15 and U14 if
// the game has them. U18 has the sound program, and tells which of the others
// there are. Those in soundRomList.js are known by their CRC-32, and the
// library knows the rest by what is in them.
import { Pin2151Explorer } from 'pin2151explorer';
import { findKnownRom } from './knownSoundRoms.js';

const FIRST_CHIP = 18;

// { rom }, or { code } with what was wrong
function tryLoad(files) {
  try {
    return { rom: Pin2151Explorer.load(files.map(({ bytes }) => bytes)) };
  } catch ({ code }) {
    return { code };
  }
}

const recognized = new WeakMap();

// The number of the chip, null for a U14 or U15 when it can't tell which, or
// undefined if it isn't a sound ROM of this kind
function chipOf(bytes) {
  if (!recognized.has(bytes)) {
    recognized.set(bytes, recognize(bytes));
  }
  return recognized.get(bytes);
}

function recognize(bytes) {
  const known = findKnownRom(bytes);
  if (known) {
    return known.game.sound === 'before-dcs' ? Number(known.chip.slice(1)) : undefined;
  }
  const { rom, code } = tryLoad([{ bytes }]);
  if (code === 'missing-u18') {
    return null;
  }
  // The last two are a U18 that can't be read
  return rom || ['unsupported-format', 'damaged'].includes(code) ? FIRST_CHIP : undefined;
}

export const isOlderSoundRom = (bytes) => chipOf(bytes) !== undefined;
const isFirst = ({ bytes }) => chipOf(bytes) === FIRST_CHIP;

// As describeFiles() in soundRoms.js
export function describeOlderFiles(files) {
  const soundName = files.map(({ bytes }) => findKnownRom(bytes)?.game.name).find(Boolean);
  const { rom } = tryLoad(files);
  if (!rom) {
    return {
      files: files.filter(({ bytes }) => isOlderSoundRom(bytes)).map((file) => ({ ...file, chip: chipOf(file.bytes), isDamaged: false })),
      missing: [],
      needsFirst: !files.some(isFirst),
      soundName: soundName ?? '',
    };
  }
  return {
    files: rom.files.map(({ inputIndex, chip, checksum }) => ({ ...files[inputIndex], chip: Number(chip.slice(1)), isDamaged: !checksum.isValid })),
    missing: rom.missing,
    needsFirst: false,
    soundName: soundName ?? rom.game.name ?? '',
  };
}

// The versions of the sound among the files: one for each U18, as
// { first, name, isComplete }
export function findOlderVersions(files) {
  return files.filter(isFirst).map((first) => {
    const others = files.filter((file) => !isFirst(file));
    const { missing, soundName } = describeOlderFiles(combine(first, others));
    return { first, name: soundName, isComplete: missing.length === 0 };
  });
}

// The files to use of those that are added and those that were there before,
// and all that belong to some game: { files, recognized }
export function chooseOlderFiles({ first, added, before }) {
  const all = [...added, ...before];
  const others = all.filter((file) => isOlderSoundRom(file.bytes) && !isFirst(file));
  const start = first ?? before.find(isFirst);
  return {
    files: start ? combine(start, others) : oneOfEach(others),
    recognized: added.filter(({ bytes }) => isOlderSoundRom(bytes)),
  };
}

// The library doesn't accept two versions of the same chip, so they are tried
// one at a time
function combine(first, others) {
  return others.reduce((chosen, file) => {
    const together = [...chosen, file];
    return tryLoad(together).rom?.files.length === together.length ? together : chosen;
  }, [first]);
}

// Without U18, nothing tells which of two files for the same chip is right
const oneOfEach = (files) => files.filter(({ bytes }, index) =>
  chipOf(bytes) === null || files.findIndex((file) => chipOf(file.bytes) === chipOf(bytes)) === index);
