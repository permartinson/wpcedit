/**
 * The Aseprite export (phase F): images and glyphs of every ROM are
 * exported the way the app does it, written as a file, read again, and
 * compared with the images in the ROM, pixel by pixel.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { DmdImage } from 'wpcedit';
import { useMainStore } from '../src/stores/mainStore.js';
import { layerImage, readAseprite, writeAseprite } from '../src/helpers/aseprite.js';
import {
  FORMAT, celIndices, celPlanes, dmdPalette, maskPixels, planePixels,
} from '../src/helpers/dmdAseprite.js';
import { romFolder, romFiles, readRom } from './romFiles.js';

vi.mock('../src/stores/idb.js', () => ({ get: async () => undefined, set: async () => {} }));

const emptyFrame = () => new DmdImage({ width: 128, height: 32, planes: [new Uint8Array(512)], encoding: 255, address: -1 });

async function roundTrip(sprite) {
  return readAseprite(await writeAseprite(sprite));
}

function celOf(sprite, frame) {
  return sprite.frames[frame].cels[0];
}

function framePixels(sprite, frame) {
  const cel = celOf(sprite, frame);
  return Uint8Array.from({ length: cel.width * cel.height }, (_, i) => cel.pixels[i]);
}

describe('DMD images as palette indices', () => {
  it('has a palette with transparency first', () => {
    expect(dmdPalette(2).map((c) => c.name)).toEqual(['Transparent', 'Off', 'On']);
    expect(dmdPalette(4).map((c) => c.name)).toEqual(['Transparent', 'Off', '40 %', '60 %', 'On']);
    expect(dmdPalette(2)[0].a).toBe(0);
    expect(dmdPalette(4)[2]).toMatchObject({ r: 88, g: 53, b: 13, a: 255 });
  });

  it('reads the bits of a plane with the leftmost pixel in the lowest bit', () => {
    const bytes = new Uint8Array(16 * 32);
    bytes[0] = 0b00000101;
    bytes[17] = 0b10000000;
    const pixels = planePixels(bytes);
    expect(Array.from(pixels.slice(0, 4))).toEqual([1, 0, 1, 0]);
    expect(pixels[128 + 15]).toBe(1);
    expect(pixels.reduce((a, b) => a + b)).toBe(3);
    const glyph = planePixels(Uint8Array.of(0b11, 0, 0b10, 0), 10, 2);
    expect(Array.from(glyph)).toEqual([1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it('turns a mask of whole bytes into transparent pixels', () => {
    const mask = new Uint8Array(16 * 32);
    mask[1] = 0xff;
    const pixels = maskPixels(mask);
    expect(Array.from(pixels.slice(0, 17))).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0]);
    expect(maskPixels(null).every((v) => v === 0)).toBe(true);
  });

  it('turns planes into indices and back, in two colors and four shades', () => {
    const plane0 = Uint8Array.of(0, 1, 0, 1, 1);
    const plane1 = Uint8Array.of(0, 0, 1, 1, 1);
    const mask = Uint8Array.of(0, 0, 0, 0, 1);
    expect(Array.from(celIndices({ plane0, mask }))).toEqual([1, 2, 1, 2, 0]);
    expect(Array.from(celIndices({ plane0, plane1, mask }))).toEqual([1, 3, 2, 4, 0]);

    const two = celPlanes(celIndices({ plane0, mask }), 2);
    expect(Array.from(two.plane0)).toEqual([0, 1, 0, 1, 0]);
    expect(two.plane1).toBeNull();
    expect(Array.from(two.mask)).toEqual(Array.from(mask));
    const four = celPlanes(celIndices({ plane0, plane1 }), 4);
    expect(Array.from(four.plane0)).toEqual(Array.from(plane0));
    expect(Array.from(four.plane1)).toEqual(Array.from(plane1));
  });
});

describe('Aseprite export of every ROM', () => {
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

    it('exports a range of full frame images as frames, with masks', async () => {
      const count = store.maxFullFrameIndex;
      // A range with masked images, if the ROM has any
      let start = 0;
      for (let i = 0; i < count; i++) {
        const image = store.getFullFrameImageAt(i);
        if (image.mask?.some((m) => m) && !image.xorFlags?.some((f) => f)) {
          start = Math.max(0, i - 2);
          break;
        }
      }
      const indices = Array.from({ length: Math.min(6, count - start) }, (_, i) => start + i);
      const sprite = await roundTrip(await store.asepriteFullFrames(indices));

      expect(sprite.userData.properties).toMatchObject({ format: FORMAT, version: 1, kind: 'fullFrame', shades: 2, rom: { name } });
      expect(sprite.userData.properties.rom.sha1).toMatch(/^[0-9a-f]{40}$/);
      expect(sprite).toMatchObject({ width: 128, height: 32, transparentIndex: 0, grid: { width: 8, height: 8 } });
      expect(sprite.frames.length).toBe(indices.length);

      indices.forEach((index, frame) => {
        const image = store.getFullFrameImageAt(index);
        const cel = celOf(sprite, frame);
        expect(cel.userData.properties).toMatchObject({ image: index, address: image.address, encoding: image.encoding });
        const { plane0, mask } = celPlanes(framePixels(sprite, frame), 2);
        if (cel.userData.properties.xor) {
          const shown = store.mergePlanes(emptyFrame(), image);
          expect(Array.from(plane0)).toEqual(Array.from(planePixels(shown.planes[0])));
          return;
        }
        const pixels = planePixels(image.planes[0]);
        const imageMask = maskPixels(image.mask);
        for (let i = 0; i < pixels.length; i++) {
          if (!imageMask[i] && !mask[i]) {
            expect(plane0[i]).toBe(pixels[i]);
          }
        }
        if (!image.xorFlags?.some((f) => f)) {
          expect(Array.from(mask)).toEqual(Array.from(imageMask));
        }
      });
    });

    it('exports an image that flips pixels with XOR as it looks on an empty display, marked xor', async () => {
      let index = -1;
      for (let i = 0; i < store.maxFullFrameIndex && index < 0; i++) {
        const image = store.getFullFrameImageAt(i);
        if (image.xorFlags?.some((f, b) => f && image.xor?.[b])) {
          index = i;
        }
      }
      if (index < 0) {
        return; // no such image in this ROM
      }
      const sprite = await roundTrip(await store.asepriteFullFrames([index]));
      expect(celOf(sprite, 0).userData.properties).toMatchObject({ image: index, xor: true });
      const shown = store.mergePlanes(emptyFrame(), store.getFullFrameImageAt(index)).planes[0];
      const { plane0, mask } = celPlanes(framePixels(sprite, 0), 2);
      expect(Array.from(plane0)).toEqual(Array.from(planePixels(shown)));
      expect(mask.every((m) => m === 0)).toBe(true);
    });

    it('exports the image window in four shades with "Blend with", and merged images as shown', async () => {
      const index = Math.floor(store.maxFullFrameIndex / 2);
      const sprite = await roundTrip(await store.asepriteImageWindow({ index, blendIndex: index + 1 }));
      expect(sprite.palette.length).toBe(5);
      expect(sprite.userData.properties.shades).toBe(4);
      expect(celOf(sprite, 0).userData.properties).toMatchObject({ image: index, blend: index + 1 });
      const { plane0, plane1, mask } = celPlanes(framePixels(sprite, 0), 4);
      const main = store.getFullFrameImageAt(index);
      const blend = store.getFullFrameImageAt(index + 1);
      if (!main.xorFlags?.some((f) => f) && !main.mask?.some((m) => m)) {
        expect(Array.from(plane0)).toEqual(Array.from(planePixels(main.planes[0])));
      }
      if (!blend.xorFlags?.some((f) => f) && !blend.mask?.some((m) => m)) {
        expect(Array.from(plane1)).toEqual(Array.from(planePixels(blend.planes[0])));
      }
      // Transparent only where both images skip the byte
      const both = maskPixels(main.mask).map((m, i) => m & maskPixels(blend.mask)[i]);
      if (!main.xorFlags?.some((f) => f) && !blend.xorFlags?.some((f) => f)) {
        expect(Array.from(mask)).toEqual(Array.from(both));
      }

      const merged = store.mergePlanes(main, blend).planes[0];
      const shown = await roundTrip(await store.asepriteImageWindow({ index, merged0: { plane: merged, indices: [index + 1] } }));
      expect(celOf(shown, 0).userData.properties).toMatchObject({ image: index, merged: [index + 1] });
      const two = celPlanes(framePixels(shown, 0), 2);
      expect(Array.from(two.plane0)).toEqual(Array.from(planePixels(merged)));
      expect(two.mask.every((m) => m === 0)).toBe(true);
    });

    it('exports every font and sprite table, each glyph in its own size', async () => {
      for (const [table, indices] of store.spriteTableMap.entries()) {
        const glyphs = indices.map((index) => [index, store.getSpriteAt(table, index)]).filter(([, g]) => g.width > 0 && g.height > 0 && g.address !== -1);
        if (glyphs.length === 0) {
          await expect(store.asepriteFont(table)).rejects.toThrow(/no glyphs/);
          continue;
        }
        const sprite = await roundTrip(await store.asepriteFont(table));
        expect(sprite.userData.properties).toMatchObject({ kind: 'font', table });
        const shades = sprite.userData.properties.shades;
        expect(sprite.width).toBe(Math.max(...glyphs.map(([, g]) => g.width)));
        expect(sprite.height).toBe(Math.max(...glyphs.map(([, g]) => g.height)));
        const byGlyph = new Map(sprite.frames.map((frame, f) => [frame.cels[0].userData.properties.glyph, f]));
        for (const [index, glyph] of glyphs) {
          const f = byGlyph.get(index);
          expect(f, `glyph ${index} of table ${table}`).toBeDefined();
          const cel = celOf(sprite, f);
          expect([cel.x, cel.y, cel.width, cel.height]).toEqual([0, 0, glyph.width, glyph.height]);
          const { plane0, plane1 } = celPlanes(framePixels(sprite, f), shades);
          expect(Array.from(plane0)).toEqual(Array.from(glyph.toPixels(0)));
          if (glyph.planes.length > 1) {
            expect(Array.from(plane1)).toEqual(Array.from(glyph.toPixels(1)));
          }
        }
        // layerImage() places the glyph in the top left corner
        const [firstIndex, first] = glyphs[0];
        const placed = layerImage(sprite, byGlyph.get(firstIndex), 0);
        expect(placed[0]).toBe(celIndices({ plane0: first.toPixels(0), plane1: shades === 4 ? (first.planes[1] ? first.toPixels(1) : new Uint8Array(first.width * first.height)) : null })[0]);
      }
    });
  });
});
