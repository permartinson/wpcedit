/**
 * The Aseprite import (phase F.3): files from the export are read back and
 * compared with the ROM. A file that is imported unchanged changes nothing,
 * and pixels changed in the file end up in the ROM, so that the image looks
 * the way the file shows it.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { WPCEdit, DmdImage } from 'wpcedit';
import { useMainStore } from '../src/stores/mainStore.js';
import { readAseprite, writeAseprite } from '../src/helpers/aseprite.js';
import { celPlanes, framePixels, planePixels, readDmdSprite } from '../src/helpers/dmdAseprite.js';
import { romFolder, romFiles, readRom } from './romFiles.js';
import { imageInfoText } from '../src/helpers/imageInfo.js';

vi.mock('../src/stores/idb.js', () => ({ get: async () => undefined, set: async () => {} }));

const emptyFrame = () => new DmdImage({ width: 128, height: 32, planes: [new Uint8Array(512)], encoding: 255, address: -1 });

const bytesOf = (sprite) => writeAseprite(sprite);

// Sets pixels in the cel of a layer in a frame (palette numbers)
function paint(sprite, frame, layer, points) {
  const cel = sprite.frames[frame].cels.find((c) => c.layer === layer && c.linkedFrame === undefined);
  for (const [x, y, value] of points) {
    cel.pixels[(y - cel.y) * cel.width + (x - cel.x)] = value;
  }
}

describe('reading a sprite from the export', () => {
  it('refuses files that are not from WPC Edit', () => {
    expect(readDmdSprite({ userData: null, frames: [], layers: [] }).error).toMatch(/not exported from WPC Edit/);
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

describe('Aseprite import of every ROM', () => {
  if (romFiles.length === 0) {
    it.skip(`no ROM files found in ${romFolder}`, () => {});
    return;
  }

  describe.each(romFiles)('%s', (name) => {
    let store;
    beforeAll(() => {
      setActivePinia(createPinia());
      store = useMainStore();
      expect(store.loadRom(readRom(name), name).error).toBeFalsy();
    });

    async function importReport(sprite) {
      const report = await store.prepareAsepriteImport(await bytesOf(sprite));
      expect(report.error).toBeUndefined();
      return report;
    }

    function expectNothing(report, what) {
      expect(report.errors, what).toEqual([]);
      expect(report.changes, what).toEqual([]);
      expect(report.otherRom).toBe(false);
      expect(report.unchanged, what).toBeGreaterThan(0);
    }

    // The first image with a mask, and one that flips pixels with XOR
    function firstImage(test) {
      for (let i = 0; i < store.maxFullFrameIndex; i++) {
        if (test(store.getFullFrameImageAt(i))) {
          return i;
        }
      }
      return -1;
    }
    const range = (start, length) => Array.from({ length: Math.max(0, Math.min(length, store.maxFullFrameIndex - start)) }, (_, n) => start + n);

    it('changes nothing when every image is imported as it was exported', async () => {
      const count = store.maxFullFrameIndex;
      // Every image, in ranges of 32, single and blended
      for (let start = 0; start < count; start += 32) {
        const indices = range(start, 32);
        expectNothing(await importReport(await store.asepriteFullFrames(indices)), `images ${start}-`);
        if (indices.length > 1 && indices.at(-1) + 1 < count) {
          expectNothing(await importReport(await store.asepriteFullFrames(indices, { blend: true })), `blended ${start}-`);
        }
      }
      const index = Math.floor(count / 2);
      expectNothing(await importReport(await store.asepriteImageWindow({ index, blendIndex: index + 1 })), 'image window');
    }, 120_000);

    it('changes nothing when every font and sprite table is imported as it was exported', async () => {
      for (const table of store.spriteTableMap.keys()) {
        let sprite;
        try {
          sprite = await store.asepriteFont(table);
        } catch {
          continue; // no glyphs
        }
        expectNothing(await importReport(sprite), `table ${table}`);
      }
    }, 60_000);

    it('writes a changed image so that it looks the way the file shows it, and Undo takes it back', async () => {
      const index = firstImage((image) => !image.mask?.some((m) => m) && !image.xorFlags?.some((f) => f) && image.encoding !== 0xff);
      const before = planePixels(store.getFullFrameImageAt(index).planes[0]);
      const sprite = await store.asepriteFullFrames([index]);
      const points = [[0, 0], [1, 0], [64, 16], [127, 31]].map(([x, y]) => [x, y, before[y * 128 + x] ? 1 : 2]);
      paint(sprite, 0, 0, points);
      const report = await importReport(sprite);
      expect(report.errors).toEqual([]);
      expect(report.changes.length).toBe(1);
      expect(report.inPlace + report.moved).toBeGreaterThanOrEqual(1);
      const changesBefore = store.changes.length;
      expect((await store.importStrings(report)).error).toBe(false);
      expect(store.changes.length).toBe(changesBefore + 1);
      const after = planePixels(store.getFullFrameImageAt(index).planes[0]);
      const expected = Uint8Array.from(before);
      for (const [x, y, value] of points) {
        expected[y * 128 + x] = value === 2 ? 1 : 0;
      }
      expect(Array.from(after)).toEqual(Array.from(expected));
      // The image is marked as changed, with where it was before (F.4)
      expect(store.changedImages().has(index)).toBe(true);
      const info = store.imageInfo(index);
      expect(info.now.encoding).toBe(store.getFullFrameImageAt(index).encoding);
      if (report.moved > 0) {
        expect(info.now.address).not.toBe(info.before.address);
      }
      // The same file again changes nothing
      expectNothing(await importReport(sprite), 'again');
      store.undo();
      expect(store.changes.length).toBe(changesBefore);
      expect(store.changedImages().size).toBe(0);
      expect(store.imageInfo(index).now).toEqual(store.imageInfo(index).before);
      expect(Array.from(planePixels(store.getFullFrameImageAt(index).planes[0]))).toEqual(Array.from(before));
    });

    it('makes a stacked range look in the game the way each frame looks in Aseprite', async () => {
      const masked = firstImage((image) => image.mask?.some((m) => m) && !image.xorFlags?.some((f) => f));
      if (masked < 1) {
        return; // no masked image
      }
      const indices = range(masked - 1, 4);
      const sprite = await store.asepriteFullFrames(indices);
      if (!sprite.userData.properties.stacked) {
        return;
      }
      // Paint in the layer of the masked image, also where it skips
      const layer = 1;
      paint(sprite, 1, layer, [[3, 3, 2], [4, 3, 2], [100, 20, 2], [101, 20, 1]]);
      const file = await readAseprite(await bytesOf(sprite));
      const report = await importReport(sprite);
      expect(report.errors).toEqual([]);
      expect(report.changes.length).toBeGreaterThan(0);
      expect((await store.importStrings(report)).error).toBe(false);
      // Drawn on top of each other from an empty display, the images now
      // give the frames of the file
      let display = emptyFrame();
      indices.forEach((index, frame) => {
        display = WPCEdit.mergePlanes(frame === 0 ? emptyFrame() : display, store.getFullFrameImageAt(index));
        const shown = celPlanes(framePixels(file, frame, 2), 2).plane0;
        expect(Array.from(planePixels(display.planes[0])), `frame ${frame}`).toEqual(Array.from(shown));
      });
      expectNothing(await importReport(sprite), 'again');
      store.undo();
    }, 30_000);

    it('writes a changed glyph of a sprite map', async () => {
      const table = store.spriteTableMap.findIndex((indices, t) => indices.some((i) => store.getSpriteAt(t, i).width > 2 && store.getSpriteAt(t, i).address !== -1));
      if (table < 0) {
        return;
      }
      // A glyph that can be changed: some share their place with others and
      // must go to free space, which a page may not have
      let sprite;
      let place;
      let glyph;
      let lit;
      let report;
      for (const candidate of (await store.asepriteFont(table)).userData.properties.glyphs.filter((g) => g.width > 2).slice(0, 15)) {
        sprite = await store.asepriteFont(table);
        place = candidate;
        glyph = store.getSpriteAt(table, place.glyph);
        const shades = sprite.userData.properties.shades;
        const cel = sprite.frames[0].cels[0];
        // The top left pixel goes from off to on, or from lit to off
        lit = cel.pixels[(place.y - cel.y) * cel.width + place.x - cel.x] !== 1;
        paint(sprite, 0, 0, [[place.x, place.y, lit ? 1 : (shades === 4 ? 3 : 2)]]);
        report = await importReport(sprite);
        if (report.changes.length === 1) {
          break;
        }
        expect(report.errors.map((e) => e.msg).join()).toMatch(/free space|belongs to/);
      }
      if (report.changes.length === 0) {
        return; // no glyph of this table can be changed here
      }
      expect(report.errors).toEqual([]);
      expect((await store.importStrings(report)).error).toBe(false);
      expect(store.changedGlyphs().has(`${table}:${place.glyph}`)).toBe(true);
      expect(store.imageInfo(place.glyph, table).before.size).toBeGreaterThan(0);
      const changed = store.getSpriteAt(table, place.glyph);
      expect(changed.toPixels(0)[0]).toBe(lit ? 0 : 1);
      expect(Array.from(changed.toPixels(0).slice(1))).toEqual(Array.from(glyph.toPixels(0).slice(1)));
      store.undo();
      expect(Array.from(store.getSpriteAt(table, place.glyph).toPixels(0))).toEqual(Array.from(glyph.toPixels(0)));
    }, 30_000);

    it('lists frames it can\'t import, and XOR images that changed', async () => {
      const sprite = await store.asepriteFullFrames(range(0, 2));
      sprite.frames.push({ duration: 100, cels: [] });
      const report = await importReport(sprite);
      expect(report.errors.map((e) => e.what)).toContain('Frame 3');

      const xor = firstImage((image) => image.xorFlags?.some((f, b) => f & (image.xor?.[b] ?? 0)));
      if (xor >= 0) {
        const one = await store.asepriteFullFrames([xor]);
        paint(one, 0, 0, [[0, 0, 2], [1, 0, 2], [2, 0, 1]]);
        const changed = await importReport(one);
        expect(changed.errors.map((e) => e.what)).toEqual([`Image ${xor}`]);
        expect(changed.changes).toEqual([]);
      }
    });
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
