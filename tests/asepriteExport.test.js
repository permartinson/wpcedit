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

// What Aseprite shows in a frame: every layer, the upper ones on top
function composite(sprite, frame) {
  const pixels = new Uint8Array(sprite.width * sprite.height);
  sprite.layers.forEach((_, layer) => {
    if (sprite.frames[frame].cels.some((c) => c.layer === layer)) {
      layerImage(sprite, frame, layer).forEach((p, i) => {
        if (p !== 0) {
          pixels[i] = p;
        }
      });
    }
  });
  return pixels;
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

    // A range of images with a mask in it, if the ROM has any
    function maskedRange(length) {
      const count = store.maxFullFrameIndex;
      for (let i = 0; i < count; i++) {
        const image = store.getFullFrameImageAt(i);
        if (image.mask?.some((m) => m) && !image.xorFlags?.some((f) => f)) {
          const start = Math.max(0, Math.min(i - 2, count - length));
          return Array.from({ length: Math.min(length, count - start) }, (_, n) => start + n);
        }
      }
      return Array.from({ length: Math.min(length, count) }, (_, n) => n);
    }

    it('exports a range of full frame images as frames, stacked in layers when there are masks', async () => {
      const indices = maskedRange(6);
      const sprite = await roundTrip(await store.asepriteFullFrames(indices));

      expect(sprite.userData.properties).toMatchObject({ format: FORMAT, version: 1, kind: 'fullFrame', shades: 2, rom: { name } });
      expect(sprite.userData.properties.rom.sha1).toMatch(/^[0-9a-f]{40}$/);
      expect(sprite).toMatchObject({ width: 128, height: 32, transparentIndex: 0, grid: { width: 8, height: 8 } });
      expect(sprite.frames.length).toBe(indices.length);
      const masked = indices.some((index) => store.getFullFrameImageAt(index).mask?.some((m) => m));
      const stacked = sprite.userData.properties.stacked;
      if (masked) {
        expect(stacked).toBe(true);
      }
      if (stacked) {
        // Frame f shows the layers 0 to f; only layer f has a cel of its own
        expect(sprite.layers.map((l) => l.name)).toEqual(indices.map((index) => `Image ${index}`));
        sprite.frames.forEach((frame, f) => {
          expect(frame.cels.map((c) => c.layer)).toEqual(Array.from({ length: f + 1 }, (_, l) => l));
          frame.cels.forEach((c) => expect(c.linkedFrame).toBe(c.layer === f ? undefined : c.layer));
        });
      } else {
        expect(sprite.layers.length).toBe(1);
      }

      // The first frame is the image as it is, transparent where it skips
      const first = store.getFullFrameImageAt(indices[0]);
      if (!first.xorFlags?.some((f) => f)) {
        expect(Array.from(celPlanes(layerImage(sprite, 0, 0), 2).mask)).toEqual(Array.from(maskPixels(first.mask)));
      }
      // Each frame, with the layers below it, shows what the game shows when
      // the images are drawn on top of each other from an empty display
      let display = emptyFrame();
      indices.forEach((index, frame) => {
        const image = store.getFullFrameImageAt(index);
        const layer = stacked ? frame : 0;
        const cel = sprite.frames[frame].cels.find((c) => c.layer === layer);
        expect(cel.userData.properties).toMatchObject({ image: index, address: image.address, encoding: image.encoding });
        display = store.mergePlanes(stacked ? display : emptyFrame(), image);
        const { plane0 } = celPlanes(composite(sprite, frame), 2);
        expect(Array.from(plane0), `frame ${frame}`).toEqual(Array.from(planePixels(display.planes[0])));
      });
    });

    it('exports a range in four shades with "Blend with", two images after each other in each frame', async () => {
      const indices = maskedRange(6);
      const sprite = await roundTrip(await store.asepriteFullFrames(indices, { blend: true }));
      expect(sprite.userData.properties.shades).toBe(4);
      expect(sprite.frames.length).toBe(Math.ceil(indices.length / 2));
      const stacked = sprite.userData.properties.stacked;
      // Each plane is drawn on its own, as in the game
      let display0 = emptyFrame();
      let display1 = emptyFrame();
      sprite.frames.forEach((frame, f) => {
        const index = indices[f * 2];
        display0 = store.mergePlanes(stacked ? display0 : emptyFrame(), store.getFullFrameImageAt(index));
        display1 = store.mergePlanes(stacked ? display1 : emptyFrame(), store.getFullFrameImageAt(index + 1));
        const shown = celPlanes(composite(sprite, f), 4);
        expect(Array.from(shown.plane0), `frame ${f}, plane 0`).toEqual(Array.from(planePixels(display0.planes[0])));
        expect(Array.from(shown.plane1), `frame ${f}, plane 1`).toEqual(Array.from(planePixels(display1.planes[0])));
        const layer = stacked ? f : 0;
        const cel = frame.cels.find((c) => c.layer === layer);
        expect(cel.userData.properties).toMatchObject({ image: index, blend: index + 1 });
      });
    });

    it('exports an XOR image with the skipped pixels transparent and the flipped ones lit', async () => {
      let index = -1;
      for (let i = 0; i < store.maxFullFrameIndex && index < 0; i++) {
        if (store.getFullFrameImageAt(i).xorFlags?.some((f) => f)) {
          index = i;
        }
      }
      if (index < 0) {
        return; // no XOR image in this ROM
      }
      const image = store.getFullFrameImageAt(index);
      const sprite = await roundTrip(await store.asepriteFullFrames([index]));
      const { plane0, mask } = celPlanes(framePixels(sprite, 0), 2);
      const flips = image.xorFlags.some((f, b) => f & image.xor[b]);
      expect(Boolean(celOf(sprite, 0).userData.properties.xor)).toBe(flips);
      for (let i = 0; i < plane0.length; i++) {
        const byte = (i >> 7) * 16 + ((i & 127) >> 3);
        const bit = 1 << (i & 7);
        if (image.xorFlags[byte] & bit) {
          expect(mask[i]).toBe(image.xor[byte] & bit ? 0 : 1);
        }
      }
      // On an empty display it shows what the game shows
      const shown = planePixels(store.mergePlanes(emptyFrame(), image).planes[0]);
      expect(Array.from(plane0)).toEqual(Array.from(shown));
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

    it('exports every font and sprite table as a sprite map, each glyph in its own size', async () => {
      for (const [table, indices] of store.spriteTableMap.entries()) {
        const glyphs = indices.map((index) => [index, store.getSpriteAt(table, index)]).filter(([, g]) => g.width > 0 && g.height > 0 && g.address !== -1);
        if (glyphs.length === 0) {
          await expect(store.asepriteFont(table)).rejects.toThrow(/no glyphs/);
          continue;
        }
        const sprite = await roundTrip(await store.asepriteFont(table));
        const { properties } = sprite.userData;
        expect(properties).toMatchObject({ kind: 'font', table, layout: 'map' });
        expect(sprite.frames.length).toBe(1);
        expect(sprite.width).toBeLessThanOrEqual(Math.max(200, ...glyphs.map(([, g]) => g.width)));
        const image = layerImage(sprite, 0, 0);
        const places = new Map(properties.glyphs.map((place) => [place.glyph, place]));
        expect([...places.keys()]).toEqual(glyphs.map(([index]) => index));
        for (const [index, glyph] of glyphs) {
          const place = places.get(index);
          expect([place.width, place.height]).toEqual([glyph.width, glyph.height]);
          const cut = new Uint8Array(glyph.width * glyph.height);
          for (let y = 0; y < glyph.height; y++) {
            cut.set(image.subarray((place.y + y) * sprite.width + place.x, (place.y + y) * sprite.width + place.x + glyph.width), y * glyph.width);
          }
          const { plane0, plane1, mask } = celPlanes(cut, properties.shades);
          expect(mask.every((m) => m === 0), `glyph ${index} of table ${table} overlaps another`).toBe(true);
          expect(Array.from(plane0)).toEqual(Array.from(glyph.toPixels(0)));
          if (glyph.planes.length > 1) {
            expect(Array.from(plane1)).toEqual(Array.from(glyph.toPixels(1)));
          }
        }
      }
    });
  });
});
