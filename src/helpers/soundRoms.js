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
// The files of games from before DCS are recognized in olderSoundRoms.js.
// The name in the first sound ROM is only used when it isn't in the list,
// since it can be something else than the game is called.
import { DCSExplorer } from 'dcsexplorer';
import { WPCEdit } from 'wpcedit';
import { findGame, findKnownRom, hasUnreadableSounds } from './knownSoundRoms.js';
import { chooseOlderFiles, describeOlderFiles, findOlderVersions, isOlderSoundRom } from './olderSoundRoms.js';

const FIRST_CHIP = 2;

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

// A chip is null when it is one of the two that go with U18, and nothing tells which
export const chipNames = (numbers) => numbers.map((chip) => (chip === null ? 'U14 or U15' : `U${chip}`));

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

// What is known about a set of files, for the view. The files are in the
// order of their chips: { system, files: [{ path, bytes, chip, isDamaged }],
// missing, needsFirst, soundName }. `system` is 'dcs' or 'before-dcs'.
// `missing` has names such as U14, and `needsFirst` is true while the first
// sound ROM isn't there: then the number of files isn't known.
export function describeFiles(files) {
  return files.some(({ bytes }) => isOlderSoundRom(bytes))
    ? { system: 'before-dcs', ...describeOlderFiles(files) }
    : { system: 'dcs', ...describeDcsFiles(files) };
}

function describeDcsFiles(files) {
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

export const unreadableText = (name) => `WPC Edit can't read the sounds of ${name}.`;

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
  if (hasUnreadableSounds(game?.number)) {
    return { error: unreadableText(findGame(game.number).name) };
  }
  const candidates = incoming.filter(({ bytes }) => !isGameRom(bytes));
  if (candidates.length === 0) {
    return { error: 'There are no sound ROMs here, only a game ROM.' };
  }
  const added = candidates.filter(({ bytes }) => !existing.some((file) => isSame(file.bytes, bytes)));
  if (added.length === 0) {
    return { error: 'These sound ROMs are already loaded.' };
  }

  const system = chooseSystem(added, game);
  const { findVersions, chooseFiles } = systems[system];
  const all = findVersions(added);
  const versions = chooseVersions(all, { game, near });
  if (versions.length > 1) {
    const firstFiles = all.map(({ first }) => first);
    return {
      choices: versions.map(({ first, name }) => ({
        path: first.path, name, incoming: added.filter((file) => file === first || !firstFiles.includes(file)),
      })),
    };
  }

  const before = describeFiles(existing);
  const isSameSystem = before.system === system;
  const { files, recognized } = chooseFiles({
    first: versions[0]?.first,
    added,
    before: isSameSystem ? before.files.map(({ path, bytes }) => ({ path, bytes })) : [],
  });
  const after = describeFiles(files);
  const isUsed = (file) => files.some(({ bytes }) => bytes === file.bytes);
  const leftOut = recognized.filter((file) => !isUsed(file)).map(({ path }) => path);
  if (!added.some(isUsed)) {
    return { error: unusedText(leftOut, added) };
  }
  const replaced = before.files
    .filter(({ chip, bytes }) => !isSameSystem || after.files.some((file) => file.chip === chip && file.bytes !== bytes))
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

// Why none of the files can be used
function unusedText(leftOut, added) {
  return leftOut.length === 0
    ? `WPC Edit doesn't recognize ${added.length === 1 ? 'this file as a sound ROM' : 'these files as sound ROMs'}.`
    : `${listText(leftOut)} ${leftOut.length === 1 ? "doesn't" : "don't"} belong with the sound ROMs that are loaded, so nothing is changed.`;
}

// How the files are chosen for each sound system
const systems = {
  dcs: { findVersions: findDcsVersions, chooseFiles: chooseDcsFiles },
  'before-dcs': { findVersions: findOlderVersions, chooseFiles: chooseOlderFiles },
};

// A zip can have the sound of several games, so the opened game decides if
// both kinds are there
function chooseSystem(files, game) {
  if (!files.some(({ bytes }) => isOlderSoundRom(bytes))) {
    return 'dcs';
  }
  const hasDcs = DCSExplorer.identify(files.map(({ bytes }) => bytes)).games.length > 0;
  return hasDcs ? findGame(game?.number)?.sound ?? 'dcs' : 'before-dcs';
}

function findDcsVersions(files) {
  return DCSExplorer.identify(files.map(({ bytes }) => bytes)).games.map((version) => {
    const first = files[version.files[0].inputIndex];
    return { first, name: findKnownRom(first.bytes)?.game.name ?? version.game.name, isComplete: version.missingChips.length === 0 };
  });
}

// The files to use of those that are added and those that were there before,
// and all that belong to some game: { files, recognized }. `first` is the
// chosen U2, if one was added.
function chooseDcsFiles({ first, added, before }) {
  const { games, others } = DCSExplorer.identify(added.map(({ bytes }) => bytes));
  const notFirst = others.map(({ inputIndex }) => added[inputIndex]);
  const fromVersions = games.flatMap(({ files }) => files.slice(1).map(({ inputIndex }) => added[inputIndex]));
  const isU2 = (file) => describeDcsFiles([file]).files[0]?.chip === FIRST_CHIP;
  const kept = first ? before.filter((file) => !isU2(file)) : before;
  // The new files go before the old ones, so that they are used if both fit
  const all = [...(first ? [first] : []), ...new Set([...notFirst, ...fromVersions]), ...kept];
  let after = describeDcsFiles(all);
  // The library takes a file with the wrong checksum if its label is right,
  // since it can be a changed one. One in the list is not changed, but is
  // for another version or game.
  const strangers = after.files.filter(({ bytes, isDamaged }) => isDamaged && findKnownRom(bytes));
  if (strangers.length > 0) {
    after = describeDcsFiles(all.filter((file) => !strangers.some(({ bytes }) => bytes === file.bytes)));
  }
  if (after.needsFirst) {
    // Nothing tells which of two files for the same chip is right: the new one
    after.files = after.files.filter(({ chip }, index, files) => files.findIndex((file) => file.chip === chip) === index);
  }
  const recognized = others
    .filter(({ inputIndex, chip }) => chip > FIRST_CHIP || knownChip(added[inputIndex].bytes))
    .map(({ inputIndex }) => added[inputIndex]);
  return {
    files: after.files.map(({ path, bytes }) => ({ path, bytes })),
    recognized: [...new Set([...recognized, ...fromVersions])],
  };
}

// The versions of the sound to choose between, or the one to use. Those for
// the opened game go before others, and complete ones before the rest.
function chooseVersions(versions, { game, near }) {
  if (versions.length < 2) {
    return versions;
  }
  const opened = findGame(game?.number);
  const best = (list, score) => {
    const scores = list.map(score);
    return list.filter((_, i) => scores[i] === Math.min(...scores));
  };
  let left = best(versions, ({ first }) => (opened && findKnownRom(first.bytes)?.game === opened ? 0 : 1));
  left = best(left, ({ isComplete }) => (isComplete ? 0 : 1));
  return near === null ? left : best(left, ({ first }) => distance(first.path, near)).slice(0, 1);
}
