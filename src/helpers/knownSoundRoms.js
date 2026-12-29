// Looks up games and sound ROMs in soundRomList.js
import { soundRomList } from './soundRomList.js';
import { crc32 } from './zip.js';

const knownRoms = new Map(soundRomList.flatMap((game) =>
  Object.entries(game.roms).flatMap(([chip, checksums]) => checksums.map((crc) => [crc, { game, chip }]))));

// The game with the number that is in its service menu, or null
export function findGame(number) {
  return soundRomList.find((game) => game.number === Number(number)) ?? null;
}

// Whether the sounds of the game with the number can't be read at all
export const hasUnreadableSounds = (number) => findGame(number)?.sound === 'unsupported';

// { game, chip } for a sound ROM in the list, or null
export function findKnownRom(bytes) {
  return knownRoms.get(crc32(bytes).toString(16).padStart(8, '0')) ?? null;
}
