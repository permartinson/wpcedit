import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crc32, isZip, readZip } from '../src/helpers/zip.js';
import { findGames, readRomFiles } from '../src/helpers/romFiles.js';
import { makeZip } from './makeZip.mjs';
import { readRom, romFiles, romFolder } from './romFiles.js';

const romSize = 0x20000;
// Has both rows of the same byte and others
const someRom = Uint8Array.from({ length: romSize }, (_, i) => (i % 64 < 40 ? 0xff : i * 7));
const text = new TextEncoder().encode('Hello, hello');
const fileOf = (name, bytes) => new File([bytes], name);

describe('reading zip files', () => {
  it('calculates the usual CRC-32', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it.each(['stored', 'imploded', 'deflated'])('unpacks files that are %s', async (method) => {
    const zip = makeZip([{ name: 'folder/a.rom', bytes: someRom, method }, { name: 'b.txt', bytes: text, method }]);
    expect(isZip(zip)).toBe(true);
    const files = await readZip(zip);
    expect(files.map(({ name }) => name)).toEqual(['folder/a.rom', 'b.txt']);
    expect(files[0].bytes).toEqual(someRom);
    expect(files[1].bytes).toEqual(text);
  });

  it('unpacks only the wanted sizes', async () => {
    const zip = makeZip([{ name: 'a.rom', bytes: someRom }, { name: 'b.txt', bytes: text, method: 'unknown' }]);
    const files = await readZip(zip, (size) => size === romSize);
    expect(files.map(({ name }) => name)).toEqual(['a.rom']);
  });

  it.each([
    ['a wrong checksum', { crc: 1 }, 'a.rom is damaged'],
    ['more data than it says', { size: 5 }, 'a.rom is damaged'],
    ['less data than it says', { size: 500 }, 'a.rom is damaged'],
    ['a password', { flags: 1 }, 'a.rom has a password'],
    ['an unknown method', { method: 'unknown' }, /method that WPC Edit doesn't know \(99\)/],
  ])('tells about %s', async (_, wrong, message) => {
    await expect(readZip(makeZip([{ name: 'a.rom', bytes: text, ...wrong }]))).rejects.toThrow(message);
  });

  it('tells about a zip that is cut or damaged, and always comes to an end', async () => {
    const whole = makeZip([{ name: 'a.rom', bytes: text }, { name: 'b.rom', bytes: text, method: 'imploded' }]);
    for (let length = 0; length < whole.length; length++) {
      await expect(readZip(whole.subarray(0, length))).rejects.toThrow('the end of it is missing');
    }
    for (let position = 0; position < whole.length; position++) {
      const damaged = whole.slice();
      damaged[position] ^= 0xff;
      await readZip(damaged).catch((error) => expect(error).toBeInstanceOf(Error));
    }
  });
});

describe('opening the chosen files', () => {
  it('reads zip files and other files together', async () => {
    const zip = makeZip([{ name: 'game/a.rom', bytes: someRom }, { name: 'License.pdf', bytes: text }]);
    const { roms } = await readRomFiles([fileOf('sounds.zip', zip), fileOf('b.rom', someRom)]);
    expect(roms.map(({ path }) => path)).toEqual(['sounds.zip/game/a.rom', 'b.rom']);
  });

  it('tells which zip can\'t be read, or has no ROMs', async () => {
    const good = fileOf('good.zip', makeZip([{ name: 'a.rom', bytes: someRom }]));
    const cut = fileOf('cut.zip', makeZip([{ name: 'a.rom', bytes: someRom }]).subarray(0, -10));
    expect((await readRomFiles([good, cut])).error).toBe("cut.zip can't be read: the end of it is missing.");
    const texts = fileOf('texts.zip', makeZip([{ name: 'a.txt', bytes: text }]));
    expect((await readRomFiles([texts])).error).toBe('There are no ROM files in texts.zip.');
    expect((await readRomFiles([fileOf('empty.zip', makeZip([]))])).error).toBe('There are no ROM files in empty.zip.');
  });

  it('asks for the game ROM when there are only other ROMs', () => {
    expect(findGames([{ path: 'sounds.zip/u2.rom', bytes: someRom }]).error).toMatch(/start with the game ROM/);
  });

  describe('with ROM files', () => {
    if (romFiles.length < 2) {
      it.skip(`finds the games (needs two ROM files in ${romFolder})`, () => {});
      return;
    }
    it('finds each game once, among other files', async () => {
      const [first, second] = romFiles;
      const zip = makeZip([
        { name: 'b/two.rom', bytes: readRom(second) },
        { name: 'a/one.rom', bytes: readRom(first) },
        { name: 'sound.rom', bytes: someRom },
      ]);
      const { roms } = await readRomFiles([fileOf('games.zip', zip), fileOf(first, readRom(first))]);
      const { games } = findGames(roms);
      expect(games.map(({ path }) => path)).toEqual(['games.zip/a/one.rom', 'games.zip/b/two.rom']);
      expect(games[0].bytes).toEqual(readRom(first));
      expect(games.every(({ name, version }) => name && version)).toBe(true);
    });
  });

  // Real zip files, for example from IPDB, in the folder zips in the ROM
  // folder. Many of them are packed with the old method implode.
  describe('with real zip files', () => {
    const folder = join(romFolder, 'zips');
    const zips = existsSync(folder) ? readdirSync(folder).filter((name) => /\.zip$/i.test(name)).sort() : [];
    if (zips.length === 0) {
      it.skip(`opens zip files (none found in ${folder})`, () => {});
      return;
    }
    it.each(zips)('unpacks %s', async (name) => {
      const { roms, error } = await readRomFiles([fileOf(name, readFileSync(join(folder, name)))]);
      expect(error).toBeUndefined();
      expect(roms.length).toBeGreaterThan(0);
      // Zips with only sound ROMs have no game
      const { games, error: noGame } = findGames(roms);
      expect(games?.length ?? noGame).toBeTruthy();
    });
  });
});
