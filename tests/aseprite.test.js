import { describe, expect, it } from 'vitest';
import {
  BLEND, CHUNK, MAGIC_FILE, MAGIC_FRAME, deflate, indexedPixels, layerImage, readAseprite, writeAseprite,
} from '../src/helpers/aseprite.js';

const DMD_PALETTE = [
  { r: 0, g: 0, b: 0, a: 0, name: 'Transparent' },
  { r: 0, g: 0, b: 0, name: 'Off' },
  { r: 255, g: 88, b: 32, name: 'On' },
];

function pattern(width, height, values) {
  return Uint8Array.from({ length: width * height }, (_, i) => values[(i * 7 + (i >> 3)) % values.length]);
}

function sample() {
  return {
    width: 128,
    height: 32,
    transparentIndex: 0,
    palette: DMD_PALETTE,
    grid: { x: 0, y: 0, width: 8, height: 8 },
    userData: { properties: { format: 'wpcedit-aseprite', version: 1, sha1: 'ab12', kind: 'fullFrame' } },
    layers: [
      { name: 'Below', visible: false, editable: false, locked: true },
      { name: 'Image', blendMode: BLEND.normal, userData: { text: 'the image' } },
    ],
    frames: [
      {
        duration: 120,
        cels: [
          { layer: 0, width: 128, height: 32, pixels: pattern(128, 32, [1, 2]) },
          {
            layer: 1, x: 8, y: 4, width: 16, height: 8, pixels: pattern(16, 8, [0, 1, 2]),
            userData: { properties: { image: 17, encoding: 8, address: 0x1234a, shared: [17, 18], ok: true, ratio: 0.5 } },
          },
        ],
      },
      { duration: 80, cels: [{ layer: 0, linkedFrame: 0 }, { layer: 1, width: 128, height: 32, pixels: pattern(128, 32, [2, 1]) }] },
    ],
  };
}

// A tiny writer for files the way other programs (and older Aseprite
// versions) write them: old palette chunk, raw cels, tags with user data.
function bytesOf(parts) {
  const out = [];
  for (const [size, value] of parts) {
    if (size === 'bytes') {
      out.push(...value);
    } else {
      for (let i = 0; i < size; i++) out.push((value >>> (8 * i)) & 0xff);
    }
  }
  return out;
}
const str = (s) => [[2, s.length], ['bytes', [...new TextEncoder().encode(s)]]];
function rawChunk(type, body) {
  return [...bytesOf([[4, body.length + 6], [2, type]]), ...body];
}
function rawFile({ width, height, depth, transparentIndex = 0, frames }) {
  const frameBytes = frames.map((chunks) => {
    const body = chunks.flat();
    return [...bytesOf([[4, body.length + 16], [2, MAGIC_FRAME], [2, chunks.length], [2, 100], [2, 0], [4, 0]]), ...body];
  });
  const size = 128 + frameBytes.reduce((s, f) => s + f.length, 0);
  const header = bytesOf([[4, size], [2, MAGIC_FILE], [2, frames.length], [2, width], [2, height], [2, depth], [4, 1],
    [2, 100], [4, 0], [4, 0], [1, transparentIndex], [1, 0], [1, 0], [1, 0], [2, 0], [1, 1], [1, 1], [2, 0], [2, 0], [2, 0], [2, 0]]);
  return Uint8Array.from([...header, ...new Array(128 - header.length).fill(0), ...frameBytes.flat()]);
}
function layerBody(name) {
  return bytesOf([[2, 3], [2, 0], [2, 0], [2, 0], [2, 0], [2, 0], [1, 255], [1, 0], [1, 0], [1, 0], ...str(name)]);
}

describe('Aseprite files', () => {
  it('writes a file that reads back the same', async () => {
    const sprite = sample();
    const file = await writeAseprite(sprite);
    const view = new DataView(file.buffer);
    expect(view.getUint32(0, true)).toBe(file.length);
    expect(view.getUint16(4, true)).toBe(MAGIC_FILE);
    expect(view.getUint16(12, true)).toBe(8);

    const back = await readAseprite(file);
    expect(back).toMatchObject({ width: 128, height: 32, colorDepth: 8, transparentIndex: 0, grid: sprite.grid });
    expect(back.palette).toEqual([
      { r: 0, g: 0, b: 0, a: 0, name: 'Transparent' },
      { r: 0, g: 0, b: 0, a: 255, name: 'Off' },
      { r: 255, g: 88, b: 32, a: 255, name: 'On' },
    ]);
    expect(back.userData).toEqual(sprite.userData);
    expect(back.layers.map((l) => [l.name, l.visible, l.editable, l.locked, l.blendMode, l.opacity])).toEqual([
      ['Below', false, false, true, 0, 255],
      ['Image', true, true, false, 0, 255],
    ]);
    expect(back.layers[1].userData).toEqual({ text: 'the image' });
    expect(back.frames.map((f) => f.duration)).toEqual([120, 80]);

    const cel = back.frames[0].cels[1];
    expect(cel).toMatchObject({ layer: 1, x: 8, y: 4, width: 16, height: 8 });
    expect(Array.from(cel.pixels)).toEqual(Array.from(sprite.frames[0].cels[1].pixels));
    expect(cel.userData.properties).toEqual(sprite.frames[0].cels[1].userData.properties);

    // The linked cel has the pixels of frame 0
    expect(back.frames[1].cels[0].linkedFrame).toBe(0);
    expect(Array.from(layerImage(back, 1, 0))).toEqual(Array.from(sprite.frames[0].cels[0].pixels));
  });

  it('places a cel in the sprite with layerImage()', async () => {
    const back = await readAseprite(await writeAseprite(sample()));
    const image = layerImage(back, 0, 1);
    expect(image.length).toBe(128 * 32);
    expect(image[0]).toBe(0); // outside the cel: transparent
    const pixels = sample().frames[0].cels[1].pixels;
    expect(image[4 * 128 + 8]).toBe(pixels[0]);
    expect(image[11 * 128 + 23]).toBe(pixels[16 * 8 - 1]);
    // A layer without a cel in the frame is all transparent
    const empty = layerImage({ ...back, frames: [{ cels: [] }] }, 0, 1);
    expect(empty.every((v) => v === 0)).toBe(true);
  });

  it('clips a cel that goes outside the sprite', async () => {
    const sprite = { width: 4, height: 2, palette: DMD_PALETTE, layers: [{ name: 'a' }], frames: [{ cels: [{ layer: 0, x: -1, y: 1, width: 3, height: 2, pixels: [1, 2, 1, 2, 2, 2] }] }] };
    const back = await readAseprite(await writeAseprite(sprite));
    expect(Array.from(layerImage(back, 0, 0))).toEqual([0, 0, 0, 0, 2, 1, 0, 0]);
  });

  it('reads old palette chunks, raw cels, tags and cel extras the way other programs write them', async () => {
    const pixels = [1, 0, 2, 1];
    const file = rawFile({
      width: 2, height: 2, depth: 8, frames: [[
        rawChunk(CHUNK.oldPalette, bytesOf([[2, 1], [1, 0], [1, 3], ['bytes', [0, 0, 0, 0, 0, 0, 255, 88, 32]]])),
        rawChunk(CHUNK.layer, layerBody('Image')),
        rawChunk(CHUNK.tags, bytesOf([[2, 1], [4, 0], [4, 0], [2, 0], [2, 0], [1, 0], [2, 0], [4, 0], [2, 0], [1, 0], [1, 0], [1, 0], [1, 0], ...str('tag')])),
        rawChunk(CHUNK.userData, bytesOf([[4, 1], ...str('tag text')])),
        rawChunk(CHUNK.cel, bytesOf([[2, 0], [2, 0], [2, 0], [1, 255], [2, 0], [2, 0], [4, 0], [1, 0], [2, 2], [2, 2], ['bytes', pixels]])),
        rawChunk(CHUNK.celExtra, new Array(36).fill(0)),
        rawChunk(CHUNK.userData, bytesOf([[4, 1], ...str('cel text')])),
        rawChunk(CHUNK.slice, bytesOf([[4, 0], [4, 0], [4, 0], ...str('slice')])),
      ]],
    });
    const sprite = await readAseprite(file);
    expect(sprite.palette).toEqual([
      { r: 0, g: 0, b: 0, a: 255 }, { r: 0, g: 0, b: 0, a: 255 }, { r: 255, g: 88, b: 32, a: 255 },
    ]);
    expect(sprite.layers[0].userData).toBeUndefined();
    expect(Array.from(sprite.frames[0].cels[0].pixels)).toEqual(pixels);
    expect(sprite.frames[0].cels[0].userData).toEqual({ text: 'cel text' });
  });

  it('turns the pixels of RGBA and grayscale files into palette indices', async () => {
    const rgba = [0, 0, 0, 255, 255, 88, 32, 255, 9, 9, 9, 0, 255, 88, 32, 255];
    const file = rawFile({
      width: 2, height: 2, depth: 32, frames: [[
        rawChunk(CHUNK.layer, layerBody('Image')),
        rawChunk(CHUNK.cel, [...bytesOf([[2, 0], [2, 0], [2, 0], [1, 255], [2, 2], [2, 0], [4, 0], [1, 0], [2, 2], [2, 2]]), ...await deflate(Uint8Array.from(rgba))]),
      ]],
    });
    const sprite = await readAseprite(file);
    expect(sprite.colorDepth).toBe(32);
    expect(Array.from(indexedPixels(sprite, sprite.frames[0].cels[0], DMD_PALETTE, 0))).toEqual([1, 2, 0, 2]);

    const other = { ...sprite.frames[0].cels[0], pixels: Uint8Array.from([1, 2, 3, 255, ...rgba.slice(4)]) };
    expect(() => indexedPixels(sprite, other, DMD_PALETTE, 0)).toThrow(/#010203 at x 0, y 0 is not in the palette/);

    const gray = { colorDepth: 16 };
    const grayCel = { x: 0, y: 0, width: 2, height: 1, pixels: Uint8Array.from([0, 255, 200, 0]) };
    expect(Array.from(indexedPixels(gray, grayCel, DMD_PALETTE, 0))).toEqual([1, 0]);
  });

  it('refuses files and sprites it cannot handle', async () => {
    await expect(readAseprite(new Uint8Array(10))).rejects.toThrow(/too short/);
    await expect(readAseprite(new Uint8Array(200))).rejects.toThrow(/not an Aseprite file/);
    const file = await writeAseprite(sample());
    await expect(readAseprite(file.slice(0, 300))).rejects.toThrow(/ends too early|broken/);

    const sprite = sample();
    await expect(writeAseprite({ ...sprite, palette: [] })).rejects.toThrow(/1-256 colors/);
    await expect(writeAseprite({ ...sprite, frames: [] })).rejects.toThrow(/at least one frame/);
    await expect(writeAseprite({ ...sprite, width: 0 })).rejects.toThrow(/width and height/);
    const badIndex = sample();
    badIndex.frames[0].cels[1].pixels[0] = 3;
    await expect(writeAseprite(badIndex)).rejects.toThrow(/index 3 is not in the palette/);
    const badLayer = sample();
    badLayer.frames[0].cels[1].layer = 5;
    await expect(writeAseprite(badLayer)).rejects.toThrow(/layer 5/);
    const badSize = sample();
    badSize.frames[0].cels[1].width = 15;
    await expect(writeAseprite(badSize)).rejects.toThrow(/needs 120 values/);
    await expect(writeAseprite({ ...sprite, userData: { properties: { nothing: null } } })).rejects.toThrow(/can't be null/);
  });
});
