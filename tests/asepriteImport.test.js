/**
 * The Aseprite import (phase F.3): files from the export are read back and
 * compared with the ROM. A file that is imported unchanged changes nothing,
 * and pixels changed in the file end up in the ROM, so that the image looks
 * the way the file shows it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useMainStore } from '../src/stores/mainStore.js';
import { readAseprite } from '../src/helpers/aseprite.js';
import { celPlanes, framePixels, planePixels, readDmdSprite } from '../src/helpers/dmdAseprite.js';
import { romFolder, romFiles, readRom } from './romFiles.js';
import { imageInfoText } from '../src/helpers/imageInfo.js';

vi.mock('../src/stores/idb.js', () => ({ get: async () => undefined, set: async () => {} }));

describe('reading a sprite from the export', () => {
  it('refuses a file without data from WPC Edit that is not 128 × 32, and a newer format', () => {
    expect(readDmdSprite({ userData: null, width: 64, height: 32, frames: [], layers: [] }).error).toMatch(/64 × 32 pixels and has no data from WPC Edit/);
    expect(readDmdSprite({ userData: { properties: { format: 'wpcedit-aseprite', version: 99 } }, frames: [], layers: [] }).error).toMatch(/version 99/);
  });

  it('flattens the visible layers, the upper ones on top, and maps the colors by value', () => {
    const palette = [
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 220, g: 133, b: 33, a: 255 }, // on, first in this file
      { r: 0, g: 0, b: 0, a: 255 },
    ];
    const cel = (layer, pixels) => ({ layer, x: 0, y: 0, width: 2, height: 1, pixels: Uint8Array.from(pixels) });
    const sprite = {
      width: 2, height: 1, colorDepth: 8, transparentIndex: 0, palette,
      layers: [{ name: 'a', type: 0, childLevel: 0, visible: true }, { name: 'b', type: 0, childLevel: 0, visible: true }, { name: 'hidden', type: 0, childLevel: 0, visible: false }],
      frames: [{ cels: [cel(0, [1, 1]), cel(1, [0, 2]), cel(2, [1, 1])] }],
    };
    // on, then off on top; the hidden layer doesn't count
    expect(Array.from(framePixels(sprite, 0, 2))).toEqual([2, 1]);
    sprite.palette = [...palette, { r: 1, g: 2, b: 3, a: 255 }];
    sprite.frames[0].cels[0].pixels[0] = 3;
    sprite.frames[0].cels[1].pixels[1] = 0;
    expect(() => framePixels(sprite, 0, 2)).toThrow(/#010203/);
  });
});

describe('reading a file that was not exported from WPC Edit', () => {
  const layers = [{ name: 'a', type: 0, childLevel: 0, visible: true }];
  // An RGBA sprite of 128 × 32 with the given colors from x 0 on, in row 0
  function rgbaSprite(colors) {
    const pixels = new Uint8Array(128 * 32 * 4);
    colors.forEach(([r, g, b, a = 255], x) => pixels.set([r, g, b, a], x * 4));
    return { width: 128, height: 32, colorDepth: 32, userData: null, layers, frames: [{ cels: [{ layer: 0, x: 0, y: 0, width: 128, height: 32, pixels }] }] };
  }

  it('ranks 2 colors by brightness as off and on, whatever colors they are, and no alpha is transparent', () => {
    const read = readDmdSprite(rgbaSprite([[255, 0, 0], [0, 0, 255], [0, 0, 0, 0], [255, 0, 0]]));
    expect(read.error).toBeUndefined();
    expect(read).toMatchObject({ kind: 'fullFrame', plain: true, shades: 2, stacked: false });
    // red is brighter than blue, so on; the rest of the cel is transparent
    expect(Array.from(read.frames[0].pixels.slice(0, 5))).toEqual([2, 1, 0, 2, 0]);
    expect(read.frames[0].properties).toBeNull();
  });

  it('needs 2 or 4 colors that are not equally bright', () => {
    expect(readDmdSprite(rgbaSprite([[255, 255, 255], [0, 0, 0], [120, 120, 120]])).error).toMatch(/uses 3 colors besides transparent \(#000000, #787878, #ffffff\)/);
    expect(readDmdSprite(rgbaSprite([[255, 255, 255]])).error).toMatch(/uses 1 color besides transparent/);
    expect(readDmdSprite(rgbaSprite([[10, 20, 30], [30, 20, 10], [255, 255, 255], [0, 0, 0]])).error).toBeUndefined();
    expect(readDmdSprite(rgbaSprite([[100, 0, 0], [100, 0, 0], [0, 0, 0], [255, 255, 255], [0, 0, 1]])).error).toBeUndefined();
    // 587 · 31 = 299 + 114 · 157: as bright as each other
    expect(readDmdSprite(rgbaSprite([[0, 31, 0], [1, 0, 157], [0, 0, 0], [255, 255, 255]])).error).toMatch(/#001f00 and #01009d are equally bright/);
  });

  it('ranks 4 colors by brightness as off, 40 %, 60 % and on', () => {
    const read = readDmdSprite(rgbaSprite([[200, 200, 200], [80, 80, 80], [120, 120, 120], [10, 10, 10]]));
    expect(read.shades).toBe(4);
    // on 4, 40 % 2, 60 % 3, off 1
    expect(Array.from(read.frames[0].pixels.slice(0, 4))).toEqual([4, 2, 3, 1]);
  });

  it('only counts the colors that an indexed file uses, not the whole palette', () => {
    const palette = [
      { r: 0, g: 0, b: 0, a: 0 },
      { r: 255, g: 255, b: 255, a: 255 }, // not used
      { r: 0, g: 0, b: 0, a: 255 },
      { r: 220, g: 133, b: 33, a: 255 },
    ];
    const pixels = new Uint8Array(128 * 32).fill(2);
    pixels[0] = 3;
    pixels[1] = 0;
    const read = readDmdSprite({ width: 128, height: 32, colorDepth: 8, transparentIndex: 0, palette, userData: null, layers, frames: [{ cels: [{ layer: 0, x: 0, y: 0, width: 128, height: 32, pixels }] }] });
    expect(read.shades).toBe(2);
    expect(Array.from(read.frames[0].pixels.slice(0, 3))).toEqual([2, 0, 1]);
  });

  it('only counts the colors in the layers that are shown', () => {
    const sketch = rgbaSprite([[1, 2, 3], [40, 50, 60], [70, 80, 90]]).frames[0].cels[0];
    const sprite = rgbaSprite([[0, 0, 0], [255, 255, 255]]);
    sprite.frames[0].cels.push({ ...sketch, layer: 1 });
    sprite.layers = [...layers, { name: 'sketch', type: 0, childLevel: 0, visible: false }];
    const read = readDmdSprite(sprite);
    expect(read.error).toBeUndefined();
    expect(Array.from(read.frames[0].pixels.slice(0, 3))).toEqual([1, 2, 0]);
    sprite.layers[1].visible = true;
    expect(readDmdSprite(sprite).error).toMatch(/colors besides transparent/);
  });
});

describe('the line about an image in the image windows', () => {
  it('says where the image is, and where it was before the changes', () => {
    const now = { address: 0x4011b, size: 120, encoding: 1 };
    expect(imageInfoText({ now, before: { ...now } })).toBe('Encoding 0x01, 120 bytes at 0x04011B.');
    expect(imageInfoText({ now, before: { address: 0x40000, size: 300, encoding: 8 } }))
      .toBe('Now encoding 0x01, 120 bytes at 0x04011B. Before the changes: encoding 0x08, 300 bytes at 0x040000.');
    expect(imageInfoText({ now: { address: 16, size: 1, encoding: null }, before: null })).toBe('1 byte at 0x000010.');
    expect(imageInfoText({ now: null, before: null })).toBe('');
  });
});

// Files that Aseprite itself has saved, from a Junk Yard ROM: a few pixels
// changed and some made transparent. They are kept with the ROM files
// (roms/aseprite/), since they have images from the game.
describe('files saved by Aseprite', () => {
  const folder = join(romFolder, 'aseprite');
  const junkYard = romFiles.find((name) => /^jy_g11/i.test(name));
  const files = ['aseprite-test-2col.aseprite', 'aseprite-test-blended.aseprite'];
  if (!junkYard || !files.every((file) => existsSync(join(folder, file)))) {
    it.skip(`no Junk Yard ROM, or no files in ${folder}`, () => {});
    return;
  }

  it('imports them, with transparent pixels off in images without a mask', async () => {
    setActivePinia(createPinia());
    const store = useMainStore();
    store.loadRom(readRom(junkYard), junkYard);
    for (const file of files) {
      const bytes = new Uint8Array(readFileSync(join(folder, file)));
      const sprite = await readAseprite(bytes);
      const read = readDmdSprite(sprite);
      const report = await store.prepareAsepriteImport(bytes);
      expect(report.error).toBeUndefined();
      // Saved from another version of the ROM
      expect(report.otherRom).toBe(true);
      expect(report.errors).toEqual([]);
      const props = read.frames[0].properties;
      const indices = read.shades === 4 ? [props.image, props.blend] : [props.image];
      expect(report.changes.map((c) => c.index).sort()).toEqual(indices.slice().sort());
      expect(report.transparentOff).toBe(indices.length);
      expect((await store.importStrings(report)).error).toBe(false);
      const planes = celPlanes(read.frames[0].pixels, read.shades);
      indices.forEach((index, k) => {
        expect(Array.from(planePixels(store.getFullFrameImageAt(index).planes[0])), file).toEqual(Array.from(k === 0 ? planes.plane0 : planes.plane1));
      });
    }
  });
});
