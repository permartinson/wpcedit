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
