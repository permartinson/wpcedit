// Finds the game ROMs in the files that the user chooses: ROM files, zip
// files with ROM files in them, or both.
import { WPCEdit } from 'wpcedit';
import { isZip, readZip } from './zip.js';

// The sizes of the ROMs in WPC games: 128 kB to 1 MB
const romSizes = [17, 18, 19, 20].map((bits) => 2 ** bits);
const isRomSize = (size) => romSizes.includes(size);

export const fileNameOf = (path) => path.split('/').pop();

// Reads the chosen files (an array of File) and unpacks the zip files. Other
// files in a zip than ROMs are left out. Returns { roms: [{ path, bytes }] }
// or { error }. The path of a file from a zip starts with the name of the zip.
export async function readRomFiles(files) {
  const roms = [];
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!isZip(bytes)) {
      roms.push({ path: file.name, bytes });
      continue;
    }
    let unpacked;
    try {
      unpacked = await readZip(bytes, isRomSize);
    } catch (error) {
      return { error: `${file.name} can't be read: ${error.message}.` };
    }
    if (unpacked.length === 0) {
      return { error: `There are no ROM files in ${file.name}.` };
    }
    roms.push(...unpacked.map(({ name, bytes }) => ({ path: `${file.name}/${name}`, bytes })));
  }
  return { roms };
}

const isSame = (a, b) => a.length === b.length && a.every((byte, i) => byte === b[i]);

// The game ROMs among the files, each one once: { games: [{ path, bytes,
// name, version }] }, sorted by path, or { error } if there are none.
export function findGames(roms) {
  const games = [];
  let firstError = '';
  for (const { path, bytes } of roms) {
    if (games.some((game) => isSame(game.bytes, bytes))) {
      continue;
    }
    try {
      const { name, version } = WPCEdit.load(bytes).game;
      games.push({ path, bytes, name: name?.trim() ?? '', version: version ?? '' });
    } catch (error) {
      firstError ||= error.message;
    }
  }
  if (games.length === 0) {
    const isOneFile = roms.length === 1 && !roms[0].path.includes('/');
    return { error: isOneFile && !isRomSize(roms[0].bytes.length) ? firstError : noGameText };
  }
  return { games: games.sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true })) };
}

const noGameText = "There is no WPC game ROM here. Sound ROMs and other files can't be opened on their own: start with the game ROM.";
