// Works out what the files are when the user adds sound ROMs, and which of
// them to use. Nothing is changed here: the sound store does that, after the
// questions in the result have been answered.
//
// A file is { path, bytes }. There are three ways to know what it is:
// 1. The first sound ROM (U2, or S2) of a game with DCS sound lists the
//    others, with their sizes and checksums. The library reads it.
// 2. The CRC-32 of known sound ROMs, in soundRomList.js. This is the only way
//    to know which game a file without the first one is for, and what the
//    files of older games are.
// 3. The label at the start of a DCS sound ROM, such as "U3 05/10/94". Some
//    have another kind of label, or the label of another chip.
// The name in the first sound ROM is only used when it isn't in the list,
// since it can be something else than the game is called.
import { DCSExplorer } from 'dcsexplorer';
import { WPCEdit } from 'wpcedit';
import { soundRomList } from './soundRomList.js';
import { crc32 } from './zip.js';

const FIRST_CHIP = 2;

const knownRoms = new Map(soundRomList.flatMap((game) =>
  Object.entries(game.roms).flatMap(([chip, checksums]) => checksums.map((crc) => [crc, { game, chip }]))));

// The game with the number that is in its service menu, or null
export function findGame(number) {
  return soundRomList.find((game) => game.number === Number(number)) ?? null;
}

// { game, chip } for a sound ROM in the list, or null
export function findKnownRom(bytes) {
  return knownRoms.get(crc32(bytes).toString(16).padStart(8, '0')) ?? null;
}

// The number of the chip, for a file in the list that is not the first one
function knownChip(bytes) {
  const rom = findKnownRom(bytes);
  const chip = rom?.game.sound === 'dcs' ? Number(rom.chip.slice(1)) : FIRST_CHIP;
  return chip > FIRST_CHIP ? chip : null;
}

const isSame = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

export function isGameRom(bytes) {
  try {
    WPCEdit.load(bytes);
    return true;
  } catch {
    return false;
  }
}

// "U2, U3 and U5"
export function listText(items) {
  return items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export const chipNames = (numbers) => numbers.map((chip) => `U${chip}`);

// How many folders there are between two files
function distance(a, b) {
  const [from, to] = [a, b].map((path) => path.split('/').slice(0, -1));
  let shared = 0;
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) {
    shared++;
  }
  return from.length + to.length - 2 * shared;
}

const letters = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

// Whether the sound is for the opened game: 'same', 'other' or 'unknown'.
// `game` is { number, name } as in the game ROM.
function compareGames(soundGame, soundText, game) {
  const opened = findGame(game?.number);
  if (soundGame && opened) {
    return soundGame === opened ? 'same' : 'other';
  }
  const names = [opened?.name, game?.name].map((name) => letters(name ?? '')).filter((name) => name.length > 3);
  return names.some((name) => letters(soundText).includes(name)) ? 'same' : 'unknown';
}

const unsupportedTexts = {
  'dcs-1993': "have an older version of the DCS sound format, from 1993, that WPC Edit can't read.",
  'before-dcs': "are from before the DCS sound system, and WPC Edit can't read them yet.",
};

// Why the sound of a game can't be read, or an empty text
export function unsupportedReason(game) {
  switch (findGame(game?.number)?.sound) {
    case 'dcs-1993':
      return "This game has an older version of the DCS sound format, from 1993, that WPC Edit can't read.";
    case 'before-dcs':
      return "This game is from before the DCS sound system, which came in 1993. WPC Edit can't read its sounds yet.";
    default:
      return '';
  }
}

// What is known about a set of files, for the view. The files are in the
// order of their chips: { files: [{ path, bytes, chip, isDamaged }], missing,
// needsFirst, soundName }. `missing` has names such as U14, and `needsFirst`
// is true while the first sound ROM isn't there: then the number of files
// isn't known.
export function describeFiles(files) {
  const { games, others } = DCSExplorer.identify(files.map(({ bytes }) => bytes));
  if (games.length === 0) {
    return {
      files: others
        .map(({ inputIndex, chip }) => ({ ...files[inputIndex], chip: knownChip(files[inputIndex].bytes) ?? chip ?? null, isDamaged: false }))
        .filter(({ chip }) => chip !== null)
        .sort((a, b) => a.chip - b.chip),
      missing: [],
      needsFirst: true,
      soundName: files.map(({ bytes }) => findKnownRom(bytes)?.game.name).find(Boolean) ?? '',
    };
  }
  const [{ game, files: found, missingChips }] = games;
  const chosen = found.map(({ inputIndex, chip, checksum }) => ({ ...files[inputIndex], chip, isDamaged: !checksum.isValid }));
  return {
    files: chosen,
    missing: chipNames(missingChips),
    needsFirst: false,
    soundName: findKnownRom(chosen[0].bytes)?.game.name ?? game.name,
  };
}

// Plans what happens when files are added to those that are already there.
// `game` is the opened game, { number, name }. `near` is the path of the game
// ROM, when the files come with it: of several versions of the sound, the one
// in the nearest folder is used. Returns one of:
// - { error }: nothing can be used, and why
// - { choices: [{ path, name, incoming }] }: the files have several versions
//   of the sound. Plan again with the `incoming` of the chosen one.
// - { files, check, soundName, replaced, leftOut }: the files to have after
//   this. `check` is 'same', 'other' or 'unknown' game, `replaced` has the
//   chips that get another file, and `leftOut` the names of files that don't
//   belong with the others.
export function planSoundFiles({ existing = [], incoming, game, near = null }) {
  const candidates = incoming.filter(({ bytes }) => !isGameRom(bytes));
  if (candidates.length === 0) {
    return { error: 'There are no sound ROMs here, only a game ROM.' };
  }
  const added = candidates.filter(({ bytes }) => !existing.some((file) => isSame(file.bytes, bytes)));
  if (added.length === 0) {
    return { error: 'These sound ROMs are already loaded.' };
  }

  const { games, others } = DCSExplorer.identify(added.map(({ bytes }) => bytes));
  const supported = games.filter(({ isSupported }) => isSupported);
  const known = added.map(({ bytes }) => findKnownRom(bytes));
  const unsupported = known.find((rom) => rom && rom.game.sound !== 'dcs')?.game;
  if (supported.length === 0 && (games.length > 0 || unsupported)) {
    const name = unsupported ? ` for ${unsupported.name}` : '';
    return { error: `These sound ROMs${name} ${unsupportedTexts[unsupported?.sound ?? 'dcs-1993']}` };
  }
  const versions = chooseVersions(supported, { added, game, near });
  if (versions.length > 1) {
    const firstFiles = supported.map(({ files }) => added[files[0].inputIndex]);
    return {
      choices: versions.map((version) => {
        const first = added[version.files[0].inputIndex];
        const name = findKnownRom(first.bytes)?.game.name ?? version.game.name;
        return { path: first.path, name, incoming: added.filter((file) => file === first || !firstFiles.includes(file)) };
      }),
    };
  }

  // The new files go before the old ones, so that they are used if both fit
  const first = versions.length > 0 ? added[versions[0].files[0].inputIndex] : null;
  const notFirst = others.map(({ inputIndex }) => added[inputIndex]);
  const fromVersions = supported.flatMap(({ files }) => files.slice(1).map(({ inputIndex }) => added[inputIndex]));
  const before = describeFiles(existing);
  const kept = first ? before.files.filter(({ chip }) => chip !== FIRST_CHIP) : before.files;
  const all = [...(first ? [first] : []), ...new Set([...notFirst, ...fromVersions]), ...kept.map(({ path, bytes }) => ({ path, bytes }))];
  let after = describeFiles(all);
  // The library takes a file with the wrong checksum if its label is right,
  // since it can be a changed one. One in the list is not changed, but is
  // for another version or game.
  const strangers = after.files.filter(({ bytes, isDamaged }) => isDamaged && findKnownRom(bytes));
  if (strangers.length > 0) {
    after = describeFiles(all.filter((file) => !strangers.some(({ bytes }) => bytes === file.bytes)));
  }
  if (after.needsFirst) {
    // Nothing tells which of two files for the same chip is right: the new one
    after.files = after.files.filter(({ chip }, index, files) => files.findIndex((file) => file.chip === chip) === index);
  }

  const isUsed = (file) => after.files.some(({ bytes }) => bytes === file.bytes);
  const usedNew = added.filter(isUsed);
  const recognized = others
    .filter(({ inputIndex, chip }) => chip > FIRST_CHIP || knownChip(added[inputIndex].bytes))
    .map(({ inputIndex }) => added[inputIndex]);
  const leftOut = [...new Set([...recognized, ...fromVersions])].filter((file) => !isUsed(file)).map(({ path }) => path);
  if (usedNew.length === 0 && leftOut.length === 0) {
    return { error: `WPC Edit doesn't recognize ${added.length === 1 ? 'this file as a sound ROM' : 'these files as sound ROMs'} with DCS sound.` };
  }
  if (usedNew.length === 0) {
    return { error: `${listText(leftOut)} ${leftOut.length === 1 ? "doesn't" : "don't"} belong with the sound ROMs that are loaded, so nothing is changed.` };
  }
  const replaced = before.files
    .filter(({ chip, bytes }) => after.files.some((file) => file.chip === chip && file.bytes !== bytes))
    .map(({ chip }) => chip);
  const soundGame = after.files.map(({ bytes }) => findKnownRom(bytes)?.game).find(Boolean) ?? null;
  return {
    files: after.files.map(({ path, bytes }) => ({ path, bytes })),
    check: compareGames(soundGame, after.soundName, game),
    soundName: after.soundName,
    replaced: chipNames(replaced),
    leftOut,
  };
}

// The versions of the sound to choose between, or the one to use. Those for
// the opened game go before others, and complete ones before the rest.
function chooseVersions(versions, { added, game, near }) {
  if (versions.length < 2) {
    return versions;
  }
  const opened = findGame(game?.number);
  const first = (version) => added[version.files[0].inputIndex];
  const best = (list, score) => {
    const scores = list.map(score);
    return list.filter((_, i) => scores[i] === Math.min(...scores));
  };
  let left = best(versions, (version) => (opened && findKnownRom(first(version).bytes)?.game === opened ? 0 : 1));
  left = best(left, ({ missingChips }) => (missingChips.length === 0 ? 0 : 1));
  return near === null ? left : best(left, (version) => distance(first(version).path, near)).slice(0, 1);
}
