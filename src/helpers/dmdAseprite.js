// Turns DMD images into Aseprite sprites (see aseprite.js), the way the
// app exports them, and back.
//
// Palette (transparent index 0, as Aseprite's own default):
//   two colors:  0 transparent, 1 off, 2 on
//   four shades: 0 transparent, 1 off, 2 40 %, 3 60 %, 4 on
// In four shades the first plane counts as 60 % and the second as 40 %, as
// the image window shows two planes with "Blend with". Transparent pixels
// are the bytes that the image's mask skips (8 pixels in a row) and, in XOR
// images, the bits that are not flipped.
//
// The sprite's user data has the properties `format`, `version`, `kind`
// (`fullFrame`, `spriteView` or `font`), `shades` (2 or 4), `rom` (`name`
// and `sha1`, of the ROM as it was loaded) and, for fonts, `table`.
//
// Images are written as frames (`dmdSprite`). The cel of each frame has the
// image's own properties: `image` (and `blend`, for four shades) and things
// that are only for information, such as `address` and `encoding`. When a
// range has images with transparent pixels, the sprite is `stacked`: frame
// N has its own layer, and frame N shows layers 1 to N (the earlier ones as
// linked cels). Layer 1 is the first image, transparent where it skips the
// display; every later layer has only the pixels that its images change
// when the game draws them on top of the frames before (each plane on its
// own, with masks and XOR), so frame N looks the way the game shows it.
//
// Fonts are one sprite map (`spriteMap`, `layout: 'map'`): the glyphs side
// by side on one frame, in rows about 200 pixels wide, and `glyphs` in the
// user data lists each glyph's properties with its `x`, `y`, `width` and
// `height` in the map.

import { layerImage } from './aseprite.js';

export const FORMAT = 'wpcedit-aseprite';
export const FORMAT_VERSION = 1;
export const TRANSPARENT = 0;
export const OFF = 1;

const DMD_COLOR = { r: 220, g: 133, b: 33 }; // the orange of the app's display

function shade(level, name) {
  return {
    r: Math.round(DMD_COLOR.r * level),
    g: Math.round(DMD_COLOR.g * level),
    b: Math.round(DMD_COLOR.b * level),
    a: 255,
    name,
  };
}

const TWO = [
  { r: 0, g: 0, b: 0, a: 0, name: 'Transparent' },
  { r: 0, g: 0, b: 0, a: 255, name: 'Off' },
  shade(1, 'On'),
];
const FOUR = [
  { r: 0, g: 0, b: 0, a: 0, name: 'Transparent' },
  { r: 0, g: 0, b: 0, a: 255, name: 'Off' },
  shade(0.4, '40 %'),
  shade(0.6, '60 %'),
  shade(1, 'On'),
];

/** The palette for 2 colors or 4 shades */
export function dmdPalette(shades) {
  return (shades === 4 ? FOUR : TWO).map((color) => ({ ...color }));
}

/**
 * The pixels of a plane, one value (0 or 1) per pixel, from its bytes, one
 * bit per pixel with the leftmost pixel in the lowest bit (as the images of
 * the library and the display of the app have them).
 */
export function planePixels(bytes, width = 128, height = 32) {
  const bytesPerRow = Math.ceil(width / 8);
  const pixels = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      pixels[y * width + x] = (bytes[y * bytesPerRow + (x >> 3)] >> (x & 7)) & 1;
    }
  }
  return pixels;
}

/** One value per pixel, 1 where the mask (one value per byte) skips the byte */
export function maskPixels(mask, width = 128, height = 32) {
  const bytesPerRow = Math.ceil(width / 8);
  const pixels = new Uint8Array(width * height);
  if (!mask) {
    return pixels;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      pixels[y * width + x] = mask[y * bytesPerRow + (x >> 3)] ? 1 : 0;
    }
  }
  return pixels;
}

/**
 * The palette indices of a cel. `plane0` and `plane1` have one value per
 * pixel (0 or 1); without `plane1` the cel has two colors. `mask` (one value
 * per pixel) makes pixels transparent.
 */
export function celIndices({ plane0, plane1 = null, mask = null }) {
  const indices = new Uint8Array(plane0.length);
  for (let i = 0; i < indices.length; i++) {
    if (mask?.[i]) {
      indices[i] = TRANSPARENT;
    } else if (plane1) {
      indices[i] = [OFF, 2, 3, 4][plane0[i] * 2 + plane1[i]];
    } else {
      indices[i] = plane0[i] ? 2 : OFF;
    }
  }
  return indices;
}

/**
 * The planes and mask of a cel again, from palette indices: the opposite of
 * celIndices(). With 4 shades, `plane1` is set too.
 */
export function celPlanes(indices, shades) {
  const plane0 = new Uint8Array(indices.length);
  const plane1 = shades === 4 ? new Uint8Array(indices.length) : null;
  const mask = new Uint8Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const index = indices[i];
    if (index === TRANSPARENT) {
      mask[i] = 1;
    } else if (shades === 4) {
      const level = index - OFF; // 0 off, 1 40 %, 2 60 %, 3 on
      plane0[i] = level >> 1;
      plane1[i] = level & 1;
    } else {
      plane0[i] = index === 2 ? 1 : 0;
    }
  }
  return { plane0, plane1, mask };
}

function spriteProperties(kind, shades, rom, properties) {
  return {
    properties: {
      format: FORMAT,
      version: FORMAT_VERSION,
      kind,
      shades,
      rom: { name: rom.name ?? '', sha1: rom.sha1 ?? '' },
      ...properties,
    },
  };
}

/**
 * An Aseprite sprite (for writeAseprite()) from images, one frame each.
 *
 * @param {object} options
 * @param {'fullFrame'|'spriteView'} options.kind
 * @param {number} options.shades 2 or 4
 * @param {object} options.rom `{ name, sha1 }`
 * @param {object} [options.properties] more properties for the sprite
 * @param {Array} options.frames `{ width, height, plane0, plane1?, mask?,
 *   properties, name? }`, with one value per pixel in plane0, plane1 and mask
 * @param {boolean} [options.stacked] one layer per frame, and each frame
 *   shows its own layer on top of the layers of the frames before it, the
 *   way the display shows images with a mask after each other. Without it,
 *   one layer "Image".
 */
export function dmdSprite({ kind, shades, rom, properties = {}, frames, stacked = false }) {
  const width = Math.max(1, ...frames.map((f) => f.width));
  const height = Math.max(1, ...frames.map((f) => f.height));
  const cel = (frame, layer) => ({
    layer,
    x: 0,
    y: 0,
    width: frame.width,
    height: frame.height,
    pixels: celIndices(frame),
    userData: { properties: frame.properties },
  });
  return {
    width,
    height,
    transparentIndex: TRANSPARENT,
    palette: dmdPalette(shades),
    // The mask covers whole bytes: 8 pixels. The grid shows them.
    grid: { x: 0, y: 0, width: 8, height: 8 },
    userData: spriteProperties(kind, shades, rom, { ...properties, stacked }),
    layers: stacked ? frames.map((frame, i) => ({ name: frame.name ?? `Frame ${i + 1}` })) : [{ name: 'Image' }],
    frames: frames.map((frame, f) => ({
      duration: 100,
      cels: stacked
        ? frames.slice(0, f + 1).map((_, layer) => (layer === f ? cel(frame, layer) : { layer, linkedFrame: layer }))
        : [cel(frame, 0)],
    })),
  };
}

/**
 * A sprite map: glyphs side by side in one image, left to right in rows
 * that are at most `maxWidth` pixels wide (a wider glyph gets a row of its
 * own), with `gap` transparent pixels between them. The place of each
 * glyph is in the sprite's property `glyphs`: `{ glyph, x, y, width,
 * height, ... }` with the glyph's own properties.
 *
 * @param {object} options `kind`, `shades`, `rom`, `properties`, `glyphs`
 *   (`{ width, height, plane0, plane1?, properties }`), `maxWidth` (200)
 *   and `gap` (1)
 */
export function spriteMap({ kind = 'font', shades, rom, properties = {}, glyphs, maxWidth = 200, gap = 1 }) {
  const places = [];
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  let width = 1;
  for (const glyph of glyphs) {
    if (x > 0 && x + glyph.width > maxWidth) {
      x = 0;
      y += rowHeight + gap;
      rowHeight = 0;
    }
    places.push({ x, y });
    width = Math.max(width, x + glyph.width);
    rowHeight = Math.max(rowHeight, glyph.height);
    x += glyph.width + gap;
  }
  const height = Math.max(1, y + rowHeight);
  const pixels = new Uint8Array(width * height).fill(TRANSPARENT);
  glyphs.forEach((glyph, n) => {
    const indices = celIndices(glyph);
    const { x: left, y: top } = places[n];
    for (let gy = 0; gy < glyph.height; gy++) {
      pixels.set(indices.subarray(gy * glyph.width, (gy + 1) * glyph.width), (top + gy) * width + left);
    }
  });
  return {
    width,
    height,
    transparentIndex: TRANSPARENT,
    palette: dmdPalette(shades),
    grid: null,
    userData: spriteProperties(kind, shades, rom, {
      ...properties,
      layout: 'map',
      glyphs: glyphs.map((glyph, n) => ({ ...glyph.properties, x: places[n].x, y: places[n].y, width: glyph.width, height: glyph.height })),
    }),
    layers: [{ name: 'Glyphs' }],
    frames: [{ duration: 100, cels: [{ layer: 0, x: 0, y: 0, width, height, pixels }] }],
  };
}

// ---------------------------------------------------------------------------
// Reading a sprite back (the import, phase F.3)

// The layers Aseprite shows: visible, and in groups that are visible too
function shownLayers(sprite) {
  const shown = [];
  const parents = [];
  sprite.layers.forEach((layer, index) => {
    parents.length = layer.childLevel ?? 0;
    const visible = layer.visible !== false && parents.every((parent) => parent);
    parents.push(visible);
    if (visible && layer.type !== 1) {
      shown.push(index);
    }
  });
  return shown;
}

// For each color of the file's palette, the number of the same color in
// ours (transparent 0), or -1 if it isn't in ours
function paletteMap(sprite, shades) {
  const ours = dmdPalette(shades);
  return (sprite.palette ?? []).map((color, index) => {
    if (index === sprite.transparentIndex || color.a === 0) {
      return TRANSPARENT;
    }
    return ours.findIndex((c, i) => i !== TRANSPARENT && c.r === color.r && c.g === color.g && c.b === color.b);
  });
}

/**
 * What a frame of the sprite shows, as numbers in our palette (0
 * transparent): the shown layers, the upper ones on top. Throws if a pixel
 * has a color that isn't in our palette.
 */
export function framePixels(sprite, frame, shades) {
  const ours = dmdPalette(shades);
  const map = sprite.colorDepth === 8 ? paletteMap(sprite, shades) : null;
  const pixels = new Uint8Array(sprite.width * sprite.height);
  for (const layer of shownLayers(sprite)) {
    if (!sprite.frames[frame].cels.some((cel) => cel.layer === layer)) {
      continue;
    }
    const image = map
      ? layerImage(sprite, frame, layer)
      : layerImage(sprite, frame, layer, ours, TRANSPARENT);
    for (let i = 0; i < image.length; i++) {
      const value = map ? (image[i] === sprite.transparentIndex ? TRANSPARENT : map[image[i]] ?? -1) : image[i];
      if (value === -1) {
        const color = sprite.palette[image[i]];
        const hex = [color.r, color.g, color.b].map((c) => c.toString(16).padStart(2, '0')).join('');
        throw new Error(`Frame ${frame + 1} has the color #${hex} (at x ${i % sprite.width}, y ${Math.floor(i / sprite.width)}), which is not one of the DMD colors.`);
      }
      if (value !== TRANSPARENT) {
        pixels[i] = value;
      }
    }
  }
  return pixels;
}

/**
 * The properties of a frame: those of the cel that has an image or glyph
 * number (the top one, if several have), or null.
 */
export function frameProperties(sprite, frame) {
  const cels = sprite.frames[frame]?.cels ?? [];
  let found = null;
  for (const cel of cels) {
    const properties = cel.userData?.properties;
    if (properties && (properties.image !== undefined || properties.glyph !== undefined) && cel.linkedFrame === undefined) {
      if (!found || cel.layer > found.layer) {
        found = { layer: cel.layer, properties };
      }
    }
  }
  return found?.properties ?? null;
}

// The colors a sprite's frames use, as { r, g, b, a } (alpha 0 is
// transparent). An indexed sprite has its palette; for RGBA and grayscale
// the colors are gathered from the cels.
function usedColors(sprite) {
  if (sprite.colorDepth === 8) {
    // Only the colors that some cel uses: Aseprite's palettes have many more
    const used = new Set();
    for (const frame of sprite.frames) {
      for (const cel of frame.cels) {
        if (cel.pixels && cel.linkedFrame === undefined) {
          cel.pixels.forEach((index) => used.add(index));
        }
      }
    }
    return (sprite.palette ?? []).map((color, index) =>
      (index === sprite.transparentIndex || !used.has(index) ? { ...color, a: 0 } : color));
  }
  const colors = new Map();
  const bpp = sprite.colorDepth / 8;
  for (const frame of sprite.frames) {
    for (const cel of frame.cels) {
      if (!cel.pixels || cel.linkedFrame !== undefined) {
        continue;
      }
      for (let p = 0; p + bpp <= cel.pixels.length; p += bpp) {
        const color = bpp === 4
          ? { r: cel.pixels[p], g: cel.pixels[p + 1], b: cel.pixels[p + 2], a: cel.pixels[p + 3] }
          : { r: cel.pixels[p], g: cel.pixels[p], b: cel.pixels[p], a: cel.pixels[p + 1] };
        if (color.a !== 0) {
          colors.set((color.r << 16) | (color.g << 8) | color.b, { ...color, a: 255 });
        }
      }
    }
  }
  return [{ r: 0, g: 0, b: 0, a: 0 }, ...colors.values()];
}

/**
 * Reads a sprite that wasn't exported from WPC Edit, such as one drawn in
 * Aseprite from the start: each frame is a full frame image of 128 × 32
 * pixels, without image numbers (the import dialog asks where they go).
 * Transparent is transparent, and the other colors are ranked by
 * brightness: 2 colors are off and on, 4 are off, 40 %, 60 % and on. Any
 * other number of colors, or two equally bright, is an error. Returns { error } or what readDmdSprite()
 * returns, with `plain: true`.
 */
export function readPlainSprite(sprite) {
  if (sprite.width !== 128 || sprite.height !== 32) {
    return { error: `The file is ${sprite.width} × ${sprite.height} pixels and has no data from WPC Edit. A file that wasn't exported from WPC Edit can be imported if it is 128 × 32 pixels, the size of a full frame image, with one image in each frame.` };
  }
  const colors = usedColors(sprite);
  // Brightness as in Rec. 601, in whole numbers so that equal is equal
  const brightness = (c) => 299 * c.r + 587 * c.g + 114 * c.b;
  const key = (c) => (c.r << 16) | (c.g << 8) | c.b;
  // The colors that are not transparent, darkest first, each once
  const distinct = new Map();
  colors.filter((c) => c.a !== 0).forEach((c) => distinct.set(key(c), c));
  const ranked = [...distinct.values()].sort((x, y) => brightness(x) - brightness(y));
  const hex = (c) => `#${[c.r, c.g, c.b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  if (ranked.length !== 2 && ranked.length !== 4) {
    return { error: `The file uses ${ranked.length} ${ranked.length === 1 ? 'color' : 'colors'} besides transparent${ranked.length > 0 ? ` (${ranked.map(hex).join(', ')})` : ''}. A file without data from WPC Edit needs 2 colors (off and on) or 4 (off, 40 %, 60 % and on), which are told apart by how bright they are.` };
  }
  const same = ranked.findIndex((c, n) => n > 0 && brightness(c) === brightness(ranked[n - 1]));
  if (same > 0) {
    return { error: `The colors ${hex(ranked[same - 1])} and ${hex(ranked[same])} are equally bright, so it is not known which shade each of them is.` };
  }
  const shades = ranked.length;
  // Our palette's number for each color: off 1, then on 2 or 40 % 2, 60 % 3
  // and on 4, by brightness
  const rank = new Map(ranked.map((c, n) => [key(c), OFF + n]));
  const levels = colors.map((c) => (c.a === 0 ? -1 : rank.get(key(c))));
  const frames = [];
  try {
    for (let frame = 0; frame < sprite.frames.length; frame++) {
      const pixels = new Uint8Array(sprite.width * sprite.height);
      for (const layer of shownLayers(sprite)) {
        if (!sprite.frames[frame].cels.some((cel) => cel.layer === layer)) {
          continue;
        }
        const transparent = sprite.colorDepth === 8 ? sprite.transparentIndex : 0;
        const image = layerImage(sprite, frame, layer, colors, transparent);
        for (let i = 0; i < image.length; i++) {
          const value = image[i] === transparent ? -1 : levels[image[i]] ?? -1;
          if (value !== -1) {
            pixels[i] = value;
          }
        }
      }
      frames.push({ properties: null, pixels });
    }
  } catch (error) {
    return { error: error.message };
  }
  return {
    kind: 'fullFrame',
    plain: true,
    shades,
    rom: null,
    stacked: false,
    properties: {},
    width: sprite.width,
    height: sprite.height,
    frames,
  };
}

/**
 * Reads what a sprite from the export holds. Returns { error } if it isn't
 * one, otherwise { kind, shades, rom, stacked, properties, frames }, each
 * frame { properties, pixels } with the pixels as framePixels() gives them.
 */
export function readDmdSprite(sprite) {
  const properties = sprite.userData?.properties;
  if (properties?.format !== FORMAT) {
    return readPlainSprite(sprite);
  }
  if (typeof properties.version !== 'number' || properties.version > FORMAT_VERSION) {
    return { error: `The file is in version ${properties.version} of the format, which this version of WPC Edit can't read. It reads version ${FORMAT_VERSION}.` };
  }
  const shades = properties.shades === 4 ? 4 : 2;
  if (properties.kind === 'spriteView') {
    return { error: 'This file is a sprite as the sprite window shows it (with "Blend with"), which can\'t be imported. Export the sprite or the whole table without "Blend with", or as a sprite map, and import that.' };
  }
  if (properties.kind !== 'fullFrame' && properties.kind !== 'font') {
    return { error: `The file has images of the kind "${properties.kind}", which can't be imported.` };
  }
  const frames = [];
  try {
    for (let frame = 0; frame < sprite.frames.length; frame++) {
      frames.push({ properties: frameProperties(sprite, frame), pixels: framePixels(sprite, frame, shades) });
    }
  } catch (error) {
    return { error: error.message };
  }
  return {
    kind: properties.kind,
    shades,
    rom: properties.rom ?? null,
    stacked: properties.stacked === true,
    properties,
    width: sprite.width,
    height: sprite.height,
    frames,
  };
}
