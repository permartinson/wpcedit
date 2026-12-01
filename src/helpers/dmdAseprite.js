// Turns DMD images into Aseprite sprites (see aseprite.js), the way the
// app exports them, and back.
//
// Palette (transparent index 0, as Aseprite's own default):
//   two colors:  0 transparent, 1 off, 2 on
//   four shades: 0 transparent, 1 off, 2 40 %, 3 60 %, 4 on
// In four shades the first plane counts as 60 % and the second as 40 %, as
// the image window shows two planes with "Blend with". Transparent pixels
// are the bytes that the image's mask skips (8 pixels in a row).
//
// The sprite's user data has the properties `format`, `version`, `kind`
// (`fullFrame` or `font`), `shades` (2 or 4), `rom` (`name` and `sha1`, of
// the ROM as it was loaded) and, for fonts, `table`. The cel of each frame
// has the image's own properties: `image` (and `blend`, for four shades) for
// full frame images, `glyph` for fonts, and things that are only for
// information, such as `address` and `encoding`.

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

/**
 * An Aseprite sprite (for writeAseprite()) from images.
 *
 * @param {object} options
 * @param {'fullFrame'|'font'} options.kind
 * @param {number} options.shades 2 or 4
 * @param {object} options.rom `{ name, sha1 }`
 * @param {object} [options.properties] more properties for the sprite (`table` for fonts)
 * @param {Array} options.frames `{ width, height, plane0, plane1?, mask?, properties }`,
 *   with one value per pixel in plane0, plane1 and mask
 */
export function dmdSprite({ kind, shades, rom, properties = {}, frames }) {
  const width = Math.max(1, ...frames.map((f) => f.width));
  const height = Math.max(1, ...frames.map((f) => f.height));
  return {
    width,
    height,
    transparentIndex: TRANSPARENT,
    palette: dmdPalette(shades),
    // The mask covers whole bytes: 8 pixels. The grid shows them.
    grid: kind === 'fullFrame' ? { x: 0, y: 0, width: 8, height: 8 } : null,
    userData: {
      properties: {
        format: FORMAT,
        version: FORMAT_VERSION,
        kind,
        shades,
        rom: { name: rom.name ?? '', sha1: rom.sha1 ?? '' },
        ...properties,
      },
    },
    layers: [{ name: 'Image' }],
    frames: frames.map((frame) => ({
      duration: 100,
      cels: [{
        layer: 0,
        x: 0,
        y: 0,
        width: frame.width,
        height: frame.height,
        pixels: celIndices(frame),
        userData: { properties: frame.properties },
      }],
    })),
  };
}
