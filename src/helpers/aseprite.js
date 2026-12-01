// Reading and writing Aseprite files (.aseprite/.ase).
// Format: https://github.com/aseprite/aseprite/blob/main/docs/ase-file-specs.md
//
// Only what the app needs: the header, layers, cels (raw, linked and
// compressed), palettes, user data and several frames. Other chunks (tags,
// slices, tilesets, color profiles ...) are skipped when reading. Files are
// written with indexed colors (8 bits per pixel). Files with RGBA or
// grayscale colors can be read, and indexedPixels() turns their pixels into
// palette indices when they only use colors of a palette.
//
// zlib comes from the browser (CompressionStream), which Node.js has too,
// so reading and writing are async.

export const MAGIC_FILE = 0xa5e0;
export const MAGIC_FRAME = 0xf1fa;
const HEADER_SIZE = 128;
const FRAME_HEADER_SIZE = 16;

export const CHUNK = {
  oldPalette: 0x0004,
  oldPalette64: 0x0011,
  layer: 0x2004,
  cel: 0x2005,
  celExtra: 0x2006,
  colorProfile: 0x2007,
  externalFiles: 0x2008,
  tags: 0x2018,
  palette: 0x2019,
  userData: 0x2020,
  slice: 0x2022,
  tileset: 0x2023,
};

export const LAYER_FLAGS = { visible: 1, editable: 2, lockMovement: 4, background: 8 };
export const BLEND = { normal: 0, difference: 10 };
const CEL_RAW = 0;
const CEL_LINKED = 1;
const CEL_COMPRESSED = 2;

// Property types in user data
const P = {
  bool: 0x01, int8: 0x02, uint8: 0x03, int16: 0x04, uint16: 0x05, int32: 0x06, uint32: 0x07,
  int64: 0x08, uint64: 0x09, fixed: 0x0a, float: 0x0b, double: 0x0c, string: 0x0d,
  point: 0x0e, size: 0x0f, rect: 0x10, vector: 0x11, map: 0x12, uuid: 0x13,
};

// ---------------------------------------------------------------- zlib

async function runStream(stream, bytes) {
  const out = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await out.arrayBuffer());
}

export function inflate(bytes) {
  return runStream(new DecompressionStream('deflate'), bytes);
}

export function deflate(bytes) {
  return runStream(new CompressionStream('deflate'), bytes);
}

// ---------------------------------------------------------------- reading

class Reader {
  constructor(bytes, start = 0, end = bytes.length) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.pos = start;
    this.end = Math.min(end, bytes.length);
  }
  need(n) {
    if (this.pos + n > this.end) {
      throw new Error(`The Aseprite file ends too early (at byte ${this.pos}).`);
    }
  }
  byte() { this.need(1); return this.bytes[this.pos++]; }
  int8() { this.need(1); return this.view.getInt8(this.pos++); }
  word() { this.need(2); const v = this.view.getUint16(this.pos, true); this.pos += 2; return v; }
  short() { this.need(2); const v = this.view.getInt16(this.pos, true); this.pos += 2; return v; }
  dword() { this.need(4); const v = this.view.getUint32(this.pos, true); this.pos += 4; return v; }
  long() { this.need(4); const v = this.view.getInt32(this.pos, true); this.pos += 4; return v; }
  qword() { this.need(8); const v = this.view.getBigUint64(this.pos, true); this.pos += 8; return Number(v); }
  long64() { this.need(8); const v = this.view.getBigInt64(this.pos, true); this.pos += 8; return Number(v); }
  fixed() { return this.long() / 65536; }
  float() { this.need(4); const v = this.view.getFloat32(this.pos, true); this.pos += 4; return v; }
  double() { this.need(8); const v = this.view.getFloat64(this.pos, true); this.pos += 8; return v; }
  take(n) { this.need(n); const v = this.bytes.subarray(this.pos, this.pos + n); this.pos += n; return v; }
  skip(n) { this.need(n); this.pos += n; }
  string() { return new TextDecoder().decode(this.take(this.word())); }
}

function readPropertyValue(r, type, depth) {
  switch (type) {
    case P.bool: return r.byte() !== 0;
    case P.int8: return r.int8();
    case P.uint8: return r.byte();
    case P.int16: return r.short();
    case P.uint16: return r.word();
    case P.int32: return r.long();
    case P.uint32: return r.dword();
    case P.int64: return r.long64();
    case P.uint64: return r.qword();
    case P.fixed: return r.fixed();
    case P.float: return r.float();
    case P.double: return r.double();
    case P.string: return r.string();
    case P.point: return { x: r.long(), y: r.long() };
    case P.size: return { width: r.long(), height: r.long() };
    case P.rect: return { x: r.long(), y: r.long(), width: r.long(), height: r.long() };
    case P.vector: {
      const count = r.dword();
      const elementType = r.word();
      const list = [];
      for (let i = 0; i < count; i++) {
        list.push(readPropertyValue(r, elementType === 0 ? r.word() : elementType, depth + 1));
      }
      return list;
    }
    case P.map: return readProperties(r, depth + 1);
    case P.uuid: return Array.from(r.take(16), (b) => b.toString(16).padStart(2, '0')).join('');
    default: throw new Error(`Unknown property type 0x${type.toString(16)} in the Aseprite file.`);
  }
}

function readProperties(r, depth = 0) {
  if (depth > 128) {
    throw new Error('The properties in the Aseprite file are nested too deep.');
  }
  const count = r.dword();
  const properties = {};
  for (let i = 0; i < count; i++) {
    const name = r.string();
    properties[name] = readPropertyValue(r, r.word(), depth);
  }
  return properties;
}

function readUserData(r) {
  const flags = r.dword();
  const data = {};
  if (flags & 1) {
    data.text = r.string();
  }
  if (flags & 2) {
    data.color = { r: r.byte(), g: r.byte(), b: r.byte(), a: r.byte() };
  }
  if (flags & 4) {
    r.dword(); // size of all maps
    const maps = r.dword();
    for (let i = 0; i < maps; i++) {
      const key = r.dword();
      const properties = readProperties(r);
      if (key === 0) {
        data.properties = properties;
      } else {
        (data.extensionProperties ??= {})[key] = properties;
      }
    }
  }
  return data;
}

/**
 * Reads an Aseprite file.
 *
 * @param {Uint8Array|ArrayBuffer} input the file
 * @returns {Promise<object>} the sprite: `width`, `height`, `colorDepth`
 *   (8 indexed, 16 grayscale, 32 RGBA), `transparentIndex`, `palette` (an
 *   array of `{ r, g, b, a, name? }`), `grid` (`{ x, y, width, height }` or
 *   null), `layers` (`{ name, type, childLevel, visible, editable, locked,
 *   background, blendMode, opacity, userData? }`), `frames` (`{ duration,
 *   cels }`, each cel `{ layer, x, y, width, height, opacity, zIndex, pixels,
 *   linkedFrame?, userData? }`) and `userData` (for the sprite, if any).
 *   `pixels` has one value per pixel for indexed files, 2 bytes (value,
 *   alpha) for grayscale and 4 (r, g, b, a) for RGBA.
 */
export async function readAseprite(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const r = new Reader(bytes);
  if (bytes.length < HEADER_SIZE) {
    throw new Error('This is not an Aseprite file: it is too short.');
  }
  r.dword(); // file size
  if (r.word() !== MAGIC_FILE) {
    throw new Error('This is not an Aseprite file.');
  }
  const frameCount = r.word();
  const width = r.word();
  const height = r.word();
  const colorDepth = r.word();
  if (![8, 16, 32].includes(colorDepth)) {
    throw new Error(`Unknown color depth ${colorDepth} in the Aseprite file.`);
  }
  const headerFlags = r.dword();
  const speed = r.word();
  r.skip(8);
  const transparentIndex = r.byte();
  r.skip(3);
  const colorCount = r.word();
  r.skip(2); // pixel ratio
  const gridX = r.short();
  const gridY = r.short();
  const gridWidth = r.word();
  const gridHeight = r.word();
  r.pos = HEADER_SIZE;

  const sprite = {
    width,
    height,
    colorDepth,
    transparentIndex,
    palette: [],
    grid: gridWidth && gridHeight ? { x: gridX, y: gridY, width: gridWidth, height: gridHeight } : null,
    layers: [],
    frames: [],
  };
  const bytesPerPixel = colorDepth / 8;
  let newPalette = false;
  let oldPalette = null;

  for (let f = 0; f < frameCount; f++) {
    const frameStart = r.pos;
    const frameSize = r.dword();
    if (r.word() !== MAGIC_FRAME) {
      throw new Error(`Frame ${f} in the Aseprite file is broken.`);
    }
    if (frameStart + frameSize > bytes.length) {
      throw new Error(`The Aseprite file ends too early (in frame ${f}).`);
    }
    const oldChunks = r.word();
    const duration = r.word();
    r.skip(2);
    const newChunks = r.dword();
    const chunks = newChunks || oldChunks;
    const frame = { duration: duration || speed, cels: [] };
    sprite.frames.push(frame);
    // The object that a user data chunk belongs to
    let owner = null;
    let tagsLeft = 0;

    for (let c = 0; c < chunks; c++) {
      const chunkStart = r.pos;
      const chunkSize = r.dword();
      const type = r.word();
      if (chunkSize < 6 || chunkStart + chunkSize > frameStart + frameSize) {
        throw new Error(`A chunk in frame ${f} of the Aseprite file is broken.`);
      }
      const cr = new Reader(bytes, r.pos, chunkStart + chunkSize);

      if (type === CHUNK.layer) {
        const flags = cr.word();
        const layer = {
          type: cr.word(),
          childLevel: cr.word(),
          visible: (flags & LAYER_FLAGS.visible) !== 0,
          editable: (flags & LAYER_FLAGS.editable) !== 0,
          locked: (flags & LAYER_FLAGS.lockMovement) !== 0,
          background: (flags & LAYER_FLAGS.background) !== 0,
        };
        cr.skip(4); // default size
        layer.blendMode = cr.word();
        layer.opacity = headerFlags & 1 ? cr.byte() : (cr.skip(1), 255);
        cr.skip(3);
        layer.name = cr.string();
        sprite.layers.push(layer);
        owner = layer;
      } else if (type === CHUNK.cel) {
        const cel = { layer: cr.word(), x: cr.short(), y: cr.short(), opacity: cr.byte() };
        const celType = cr.word();
        cel.zIndex = cr.short();
        cr.skip(5);
        if (celType === CEL_LINKED) {
          cel.linkedFrame = cr.word();
          const linked = sprite.frames[cel.linkedFrame]?.cels.find((other) => other.layer === cel.layer);
          if (!linked) {
            throw new Error(`A cel in frame ${f} links to frame ${cel.linkedFrame}, which has no cel in that layer.`);
          }
          Object.assign(cel, { width: linked.width, height: linked.height, pixels: linked.pixels });
        } else if (celType === CEL_RAW || celType === CEL_COMPRESSED) {
          cel.width = cr.word();
          cel.height = cr.word();
          const size = cel.width * cel.height * bytesPerPixel;
          const data = cr.take(cr.end - cr.pos);
          cel.pixels = celType === CEL_RAW ? data.slice(0, size) : await inflate(data);
          if (cel.pixels.length < size) {
            throw new Error(`A cel in frame ${f} of the Aseprite file has too few pixels.`);
          }
          cel.pixels = cel.pixels.subarray(0, size);
        } else {
          // Tilemaps are not used by the app
          owner = null;
          r.pos = chunkStart + chunkSize;
          continue;
        }
        frame.cels.push(cel);
        owner = cel;
      } else if (type === CHUNK.palette) {
        const size = cr.dword();
        const from = cr.dword();
        const to = cr.dword();
        cr.skip(8);
        sprite.palette.length = Math.max(sprite.palette.length, size);
        for (let i = from; i <= to; i++) {
          const flags = cr.word();
          const color = { r: cr.byte(), g: cr.byte(), b: cr.byte(), a: cr.byte() };
          if (flags & 1) {
            color.name = cr.string();
          }
          sprite.palette[i] = color;
        }
        newPalette = true;
        // In Aseprite 1.3 the sprite's user data follows the palette
        owner = sprite;
      } else if (type === CHUNK.oldPalette || type === CHUNK.oldPalette64) {
        const scale = type === CHUNK.oldPalette64 ? 255 / 63 : 1;
        oldPalette ??= [];
        let index = 0;
        const packets = cr.word();
        for (let p = 0; p < packets; p++) {
          index += cr.byte();
          const count = cr.byte() || 256;
          for (let i = 0; i < count; i++, index++) {
            oldPalette[index] = {
              r: Math.round(cr.byte() * scale), g: Math.round(cr.byte() * scale), b: Math.round(cr.byte() * scale), a: 255,
            };
          }
        }
        owner = sprite;
      } else if (type === CHUNK.userData) {
        const data = readUserData(cr);
        if (tagsLeft > 0) {
          tagsLeft--; // tags are not used
        } else if (owner) {
          owner.userData = data;
          owner = null;
        }
      } else if (type === CHUNK.tags) {
        tagsLeft = cr.word();
        owner = null;
      } else if (type === CHUNK.celExtra) {
        // Belongs to the last cel; its user data may still follow
      } else {
        owner = null;
      }
      r.pos = chunkStart + chunkSize;
    }
    r.pos = frameStart + frameSize;
  }

  if (!newPalette && oldPalette) {
    sprite.palette = oldPalette;
  }
  for (let i = 0; i < sprite.palette.length; i++) {
    sprite.palette[i] ??= { r: 0, g: 0, b: 0, a: 255 };
  }
  if (colorCount && sprite.palette.length > colorCount && !newPalette) {
    sprite.palette.length = colorCount;
  }
  return sprite;
}

/**
 * The pixels of a cel as palette indices, one per pixel. For indexed files
 * this is the cel's own data. For RGBA and grayscale files, each color is
 * looked up in `palette` (default: the sprite's palette): a pixel with
 * alpha 0 becomes `transparentIndex`, and a color that isn't in the palette
 * throws an error with its position.
 */
export function indexedPixels(sprite, cel, palette = sprite.palette, transparentIndex = sprite.transparentIndex) {
  if (sprite.colorDepth === 8) {
    return cel.pixels;
  }
  const lookup = new Map();
  palette.forEach((color, index) => {
    const key = (color.r << 16) | (color.g << 8) | color.b;
    if (index !== transparentIndex && !lookup.has(key)) {
      lookup.set(key, index);
    }
  });
  const result = new Uint8Array(cel.width * cel.height);
  const bpp = sprite.colorDepth / 8;
  for (let i = 0; i < result.length; i++) {
    const p = i * bpp;
    let rgb;
    let alpha;
    if (bpp === 4) {
      rgb = (cel.pixels[p] << 16) | (cel.pixels[p + 1] << 8) | cel.pixels[p + 2];
      alpha = cel.pixels[p + 3];
    } else {
      const v = cel.pixels[p];
      rgb = (v << 16) | (v << 8) | v;
      alpha = cel.pixels[p + 1];
    }
    if (alpha === 0) {
      result[i] = transparentIndex;
      continue;
    }
    const index = lookup.get(rgb);
    if (index === undefined) {
      const x = cel.x + (i % cel.width);
      const y = cel.y + Math.floor(i / cel.width);
      throw new Error(`The color #${rgb.toString(16).padStart(6, '0')} at x ${x}, y ${y} is not in the palette.`);
    }
    result[i] = index;
  }
  return result;
}

/**
 * The image of one layer in one frame, the size of the sprite, as palette
 * indices. Where the layer has no pixels, the value is `transparentIndex`.
 */
export function layerImage(sprite, frameIndex, layerIndex, palette, transparentIndex = sprite.transparentIndex) {
  const image = new Uint8Array(sprite.width * sprite.height).fill(transparentIndex);
  const cel = sprite.frames[frameIndex]?.cels.find((c) => c.layer === layerIndex);
  if (!cel) {
    return image;
  }
  const pixels = indexedPixels(sprite, cel, palette, transparentIndex);
  for (let y = 0; y < cel.height; y++) {
    const sy = cel.y + y;
    if (sy < 0 || sy >= sprite.height) continue;
    for (let x = 0; x < cel.width; x++) {
      const sx = cel.x + x;
      if (sx < 0 || sx >= sprite.width) continue;
      image[sy * sprite.width + sx] = pixels[y * cel.width + x];
    }
  }
  return image;
}

// ---------------------------------------------------------------- writing

class Writer {
  constructor() {
    this.parts = [];
    this.length = 0;
  }
  push(bytes) { this.parts.push(bytes); this.length += bytes.length; }
  num(size, setter, v) {
    const b = new Uint8Array(size);
    setter.call(new DataView(b.buffer), 0, v, true);
    this.push(b);
  }
  byte(v) { this.push(Uint8Array.of(v & 0xff)); }
  word(v) { this.num(2, DataView.prototype.setUint16, v); }
  short(v) { this.num(2, DataView.prototype.setInt16, v); }
  dword(v) { this.num(4, DataView.prototype.setUint32, v); }
  long(v) { this.num(4, DataView.prototype.setInt32, v); }
  double(v) { this.num(8, DataView.prototype.setFloat64, v); }
  zeros(n) { this.push(new Uint8Array(n)); }
  string(s) {
    const b = new TextEncoder().encode(s);
    if (b.length > 0xffff) throw new Error('A text is too long for an Aseprite file.');
    this.word(b.length);
    this.push(b);
  }
  bytes() {
    const out = new Uint8Array(this.length);
    let pos = 0;
    for (const part of this.parts) {
      out.set(part, pos);
      pos += part.length;
    }
    return out;
  }
}

function propertyType(value) {
  if (typeof value === 'boolean') return P.bool;
  if (typeof value === 'string') return P.string;
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= -0x80000000 && value <= 0x7fffffff ? P.int32 : P.double;
  }
  if (Array.isArray(value)) return P.vector;
  if (value !== null && typeof value === 'object') return P.map;
  throw new Error(`A property value can't be ${value === null ? 'null' : typeof value}.`);
}

function writePropertyValue(w, value, type) {
  switch (type) {
    case P.bool: w.byte(value ? 1 : 0); break;
    case P.string: w.string(value); break;
    case P.int32: w.long(value); break;
    case P.double: w.double(value); break;
    case P.vector:
      w.dword(value.length);
      w.word(0); // mixed types
      for (const element of value) {
        const elementType = propertyType(element);
        w.word(elementType);
        writePropertyValue(w, element, elementType);
      }
      break;
    case P.map: writeProperties(w, value); break;
  }
}

function writeProperties(w, properties) {
  const entries = Object.entries(properties).filter(([, v]) => v !== undefined);
  w.dword(entries.length);
  for (const [name, value] of entries) {
    const type = propertyType(value);
    w.string(name);
    w.word(type);
    writePropertyValue(w, value, type);
  }
}

function chunk(type, body) {
  const w = new Writer();
  w.dword(body.length + 6);
  w.word(type);
  w.push(body);
  return w.bytes();
}

function userDataChunk(data) {
  const w = new Writer();
  const flags = (data.text !== undefined ? 1 : 0) | (data.color ? 2 : 0) | (data.properties ? 4 : 0);
  w.dword(flags);
  if (data.text !== undefined) {
    w.string(data.text);
  }
  if (data.color) {
    const { r, g, b, a = 255 } = data.color;
    [r, g, b, a].forEach((v) => w.byte(v));
  }
  if (data.properties) {
    const maps = new Writer();
    maps.dword(1);
    maps.dword(0); // user properties
    writeProperties(maps, data.properties);
    w.dword(maps.length + 4);
    w.push(maps.bytes());
  }
  return chunk(CHUNK.userData, w.bytes());
}

function layerChunk(layer) {
  const w = new Writer();
  w.word((layer.visible !== false ? LAYER_FLAGS.visible : 0)
    | (layer.editable !== false ? LAYER_FLAGS.editable : 0)
    | (layer.locked ? LAYER_FLAGS.lockMovement : 0)
    | (layer.background ? LAYER_FLAGS.background : 0));
  w.word(layer.type === 1 ? 1 : 0); // group or image layer
  w.word(layer.childLevel ?? 0);
  w.word(0);
  w.word(0);
  w.word(layer.blendMode ?? BLEND.normal);
  w.byte(layer.opacity ?? 255);
  w.zeros(3);
  w.string(layer.name ?? '');
  return chunk(CHUNK.layer, w.bytes());
}

function paletteChunk(palette) {
  const w = new Writer();
  w.dword(palette.length);
  w.dword(0);
  w.dword(palette.length - 1);
  w.zeros(8);
  for (const color of palette) {
    w.word(color.name !== undefined ? 1 : 0);
    w.byte(color.r);
    w.byte(color.g);
    w.byte(color.b);
    w.byte(color.a ?? 255);
    if (color.name !== undefined) {
      w.string(color.name);
    }
  }
  return chunk(CHUNK.palette, w.bytes());
}

async function celChunk(cel) {
  const w = new Writer();
  w.word(cel.layer);
  w.short(cel.x ?? 0);
  w.short(cel.y ?? 0);
  w.byte(cel.opacity ?? 255);
  if (cel.linkedFrame !== undefined) {
    w.word(CEL_LINKED);
    w.short(cel.zIndex ?? 0);
    w.zeros(5);
    w.word(cel.linkedFrame);
  } else {
    if (cel.pixels.length !== cel.width * cel.height) {
      throw new Error(`A cel of ${cel.width} x ${cel.height} pixels needs ${cel.width * cel.height} values, not ${cel.pixels.length}.`);
    }
    w.word(CEL_COMPRESSED);
    w.short(cel.zIndex ?? 0);
    w.zeros(5);
    w.word(cel.width);
    w.word(cel.height);
    w.push(await deflate(Uint8Array.from(cel.pixels)));
  }
  return chunk(CHUNK.cel, w.bytes());
}

/**
 * Writes an Aseprite file with indexed colors.
 *
 * @param {object} sprite `width`, `height`, `palette` (`{ r, g, b, a?, name? }`,
 *   at most 256), `transparentIndex` (default 0), `grid` (optional
 *   `{ x, y, width, height }`), `layers` (`{ name, visible?, editable?,
 *   locked?, background?, blendMode?, opacity?, userData? }`, bottom layer
 *   first), `frames` (`{ duration?, cels }`, each cel `{ layer, x?, y?,
 *   width, height, pixels, opacity?, userData? }` with one palette index per
 *   pixel, or `{ layer, linkedFrame }` to reuse the cel of an earlier frame)
 *   and `userData` for the sprite. User data is `{ text?, color?, properties? }`;
 *   property values can be booleans, numbers, strings, arrays and objects.
 * @returns {Promise<Uint8Array>} the file
 */
export async function writeAseprite(sprite) {
  const { width, height, palette, layers, frames } = sprite;
  const transparentIndex = sprite.transparentIndex ?? 0;
  if (!(width >= 1 && width <= 0xffff && height >= 1 && height <= 0xffff)) {
    throw new Error('The sprite needs a width and height of 1-65535 pixels.');
  }
  if (!palette?.length || palette.length > 256) {
    throw new Error('The palette needs 1-256 colors.');
  }
  if (!frames?.length || frames.length > 0xffff) {
    throw new Error('The sprite needs at least one frame.');
  }
  for (const frame of frames) {
    for (const cel of frame.cels) {
      if (!(cel.layer >= 0 && cel.layer < layers.length)) {
        throw new Error(`A cel points to layer ${cel.layer}, which doesn't exist.`);
      }
      if (cel.pixels) {
        for (const value of cel.pixels) {
          if (value >= palette.length) {
            throw new Error(`The color index ${value} is not in the palette of ${palette.length} colors.`);
          }
        }
      }
    }
  }

  const frameBytes = [];
  for (let f = 0; f < frames.length; f++) {
    const chunks = [];
    if (f === 0) {
      chunks.push(paletteChunk(palette));
      // Aseprite 1.3 takes a user data chunk right after the palette as the sprite's
      if (sprite.userData) {
        chunks.push(userDataChunk(sprite.userData));
      }
      for (const layer of layers) {
        chunks.push(layerChunk(layer));
        if (layer.userData) {
          chunks.push(userDataChunk(layer.userData));
        }
      }
    }
    for (const cel of frames[f].cels) {
      chunks.push(await celChunk(cel));
      if (cel.userData) {
        chunks.push(userDataChunk(cel.userData));
      }
    }
    const w = new Writer();
    const size = FRAME_HEADER_SIZE + chunks.reduce((sum, c) => sum + c.length, 0);
    w.dword(size);
    w.word(MAGIC_FRAME);
    w.word(Math.min(chunks.length, 0xffff));
    w.word(frames[f].duration ?? 100);
    w.zeros(2);
    w.dword(chunks.length);
    chunks.forEach((c) => w.push(c));
    frameBytes.push(w.bytes());
  }

  const w = new Writer();
  const fileSize = HEADER_SIZE + frameBytes.reduce((sum, b) => sum + b.length, 0);
  w.dword(fileSize);
  w.word(MAGIC_FILE);
  w.word(frames.length);
  w.word(width);
  w.word(height);
  w.word(8); // indexed
  w.dword(1); // layer opacity is valid
  w.word(frames[0].duration ?? 100);
  w.zeros(8);
  w.byte(transparentIndex);
  w.zeros(3);
  w.word(palette.length);
  w.byte(1);
  w.byte(1);
  w.short(sprite.grid?.x ?? 0);
  w.short(sprite.grid?.y ?? 0);
  w.word(sprite.grid?.width ?? 0);
  w.word(sprite.grid?.height ?? 0);
  w.zeros(84);
  frameBytes.forEach((b) => w.push(b));
  return w.bytes();
}
