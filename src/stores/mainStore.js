import { defineStore } from 'pinia';
import { toRaw } from 'vue';
import { WPCEdit, DmdImage } from 'wpcedit';
import { useStorage } from '@vueuse/core';
import { set, get } from "./cache.js";
import { useSoundStore } from "./soundStore.js";
import { pad, toHex } from "../helpers/formatting.js";
import { describeChange, withUnmade } from "../helpers/unmadeChanges.js";
import { writeBmp, mirrorBits, saveDataAsFile } from "../helpers/export.js";
import { withUniqueNames, writeZip } from "../helpers/zip.js";
import { checkText, hasLowerCase, textByteLength, textCodes } from "../helpers/strings.js";
import { codesForNew, isTextFont, parseCharacters, readCharacters, showCharacters, shownCharacters, writeCodes } from "../helpers/characters.js";
import { mostCharacters, planCharacters } from "../helpers/newCharacters.js";
import { drawText } from "../helpers/textPicture.js";
import { gameChangeSteps, readGame } from "../helpers/game.js";
import { readAdjustments } from "../helpers/adjustments.js";
import { readAseprite, writeAseprite } from "../helpers/aseprite.js";
import { OFF, TRANSPARENT, dmdSprite, maskPixels, planePixels, readDmdSprite, spriteMap } from "../helpers/dmdAseprite.js";

// The loaded ROM (a Rom from WPCEdit.load). It is kept outside the store's
// state, so that Vue does not make the decoded data reactive. It is the
// working copy: the string changes are made in it, and it is never loaded
// again while it is being edited, since the library keeps track of what has
// changed and which space add() has used.
let rom = null;

// The key of every string (rom.strings.key()), as the ROM was loaded, and
// the place of its pointer. The pointer stays in the same place when a
// string is changed or moved, so a key always finds the same string, also
// a `code` string whose key has its address in it.
let pointerByKey = new Map();
let keyByPointer = new Map();

// The changes, in a form that can be saved: { type: 'edit', key, text }
// writes the text where the string is (every string that shares the place
// changes too), { type: 'add', key, text } writes the text in free space
// and points only this string to it, and { type: 'move', key, to } points
// the string to the place of the string with the key `to`.
function findString(key) {
    const pointer = pointerByKey.get(key);
    for (const table of rom.strings.tables()) {
        for (const entry of table.entries) {
            if (entry.pointerAddress === pointer) {
                return entry;
            }
        }
    }
    throw new Error(`There is no string ${key} in this ROM.`);
}

function pointerKey(pointer) {
    return keyByPointer.get(pointer) ?? null;
}

// The SHA-1 of the ROM as it was loaded, in hex, as in the JSON export
let originalSha1 = null;

// The ROM as it was loaded, for what an image was before it was changed
// (loaded when it is first needed)
let originalRom = null;

// Lets the browser draw and handle input between parts of a long task,
// such as an import
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

// How many changes an import makes, and how many strings it compares,
// between pauses
const changesPerPause = 5;
const stringsPerPause = 250;

// The version of the JSON export that the import reads
const importVersion = 1;

// The characters the game's own strings use (0x20-0x7E), as the ROM was
// loaded
let romCharacters = new Set();

// The indices of the fonts for texts, as the ROM was loaded
let textFonts = [];

// The characters outside ASCII and their codes (readCharacters() in
// helpers/characters.js), or null when they have to be read again
let characters = null;

// How many of the library's operations applyChange() has done. Each of
// them changes nothing when it fails, so a change that fails before its
// first operation leaves the working copy as it was.
let stepsDone = 0;

function applyChange(change) {
    if (change.type === 'group') {
        // Several changes made together (one dialog, or an import)
        change.changes.forEach(applyChange);
        return;
    }
    if (change.type === 'image') {
        applyImageChange(change);
        return;
    }
    if (change.type === 'glyph') {
        applyGlyphChange(change);
        return;
    }
    if (change.type === 'characters') {
        addCharacterGlyphs(change);
        return;
    }
    if (change.type === 'game') {
        // The name, version and highscores (see helpers/game.js)
        for (const step of gameChangeSteps(rom, change)) {
            step();
            stepsDone++;
        }
        return;
    }
    const entry = findString(change.key);
    if (change.type === 'edit') {
        rom.strings.edit(entry, change.text);
        stepsDone++;
    } else if (change.type === 'add') {
        // `also`: other strings that move to the new text with this one
        const also = change.also ?? [];
        also.forEach(findString); // all must exist before anything changes
        const address = rom.strings.add(change.text, Math.floor(entry.address / 0x4000));
        stepsDone++;
        rom.strings.move(entry, address);
        stepsDone++;
        for (const other of also) {
            rom.strings.move(findString(other), address);
            stepsDone++;
        }
    } else if (change.type === 'move') {
        rom.strings.move(entry, findString(change.to).address);
        stepsDone++;
    } else {
        throw new Error(`Unknown change ${change.type}.`);
    }
}

// Image changes (the Aseprite import, phase F.3), in a form that can be
// saved like the string changes. The bytes are in hex.
//   { type: 'image', index, plane, mask, place, also }: a full frame image.
//     `plane` is its 512 bytes, `mask` the bytes it skips (or null).
//   { type: 'glyph', font, index, width, height, planes, place, also }: a
//     glyph of a font or sprite table, with one or two planes.
// `place: 'edit'` writes the image where it is, so every image that shares
// the place changes too. `place: 'add'` writes it in free space and points
// the image there, and the images in `also` (indices, or { font, index }
// for glyphs) with it.
const hexBytes = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const bytesOfHex = (text) => Uint8Array.from(text.match(/../g) ?? [], (h) => parseInt(h, 16));

function imageOfChange(change) {
    return new DmdImage({
        width: 128,
        height: 32,
        planes: [bytesOfHex(change.plane)],
        mask: change.mask ? bytesOfHex(change.mask) : null,
        encoding: 0xff,
        address: -1,
    });
}

function applyImageChange(change) {
    const image = imageOfChange(change);
    if (change.place === 'edit') {
        rom.fullFrames.edit(change.index, image);
        stepsDone++;
        return;
    }
    const address = rom.fullFrames.add(image);
    stepsDone++;
    for (const index of [change.index, ...(change.also ?? [])]) {
        rom.fullFrames.move(index, address);
        stepsDone++;
    }
}

function applyGlyphChange(change) {
    const font = rom.fonts[change.font];
    if (!font) {
        throw new Error(`There is no font or sprite table ${change.font}.`);
    }
    const image = imageOfGlyph(change);
    if (change.place === 'edit') {
        font.edit(change.index, image);
        stepsDone++;
        return;
    }
    const address = font.add(image);
    stepsDone++;
    for (const usage of [{ font: change.font, index: change.index }, ...(change.also ?? [])]) {
        rom.fonts[usage.font].move(usage.index, address);
        stepsDone++;
    }
}

// New characters in the fonts:
//   { type: 'characters', characters: [[code, character]],
//     fonts: [{ font, glyphs: [{ index, width, height, planes }] }] }
// The ROM only gets the pictures and their codes. What the characters are
// is saved here, for those with a code that the game has no name for.
function addCharacterGlyphs(change) {
    for (const { font, glyphs } of change.fonts) {
        rom.fonts[font].addGlyphs(glyphs.map((glyph) => ({ index: glyph.index, image: imageOfGlyph(glyph) })));
        stepsDone++;
    }
}

const imageOfGlyph = ({ width, height, planes }) => new DmdImage({
    width,
    height,
    planes: planes.map(bytesOfHex),
    encoding: 0xff,
    address: -1,
});

// The pages with texts that have less free space than before, as
// [{ page, before, after }]. A longer text has to be in the page of its
// table, so characters in many fonts can leave no room for it.
function textPagesAfter(before, after) {
    const pages = new Set(rom.strings.tables().flatMap((table) => table.entries.map((entry) => Math.floor(entry.address / 0x4000))));
    return before
        .map(({ free }, page) => ({ page, before: free, after: after[page].free }))
        .filter((entry) => pages.has(entry.page) && entry.after < entry.before);
}

// The changes of a list, with the changes of a group taken out of it
function flatChanges(changes) {
    return changes.flatMap((change) => change.type === 'group' ? flatChanges(change.changes) : [change]);
}

// Builds the working copy again: back to the loaded ROM, and the changes
// made again. Those that fail are left out.
function rebuild(changes) {
    rom.revert();
    for (const change of changes) {
        try {
            applyChange(change);
        } catch {
            // left out
        }
    }
}

// The strings as they are now, by key
function stringsByKey() {
    const byKey = new Map();
    for (const table of rom.strings.tables()) {
        for (const entry of table.entries) {
            byKey.set(pointerKey(entry.pointerAddress), entry);
        }
    }
    return byKey;
}

// The changes that give strings new texts (a Map of key to text). Place
// by place: the strings that share a place and all get the same new text
// are changed with one edit (or one add, if it doesn't fit). When they get
// different texts, those that change get theirs in free space, and the
// others keep the text they have. Returns { changes, split }: split is the
// number of places whose strings got different texts.
function planTexts(texts, byKey = stringsByKey()) {
    const places = new Set();
    const changes = [];
    let split = 0;
    for (const key of texts.keys()) {
        const entry = byKey.get(key);
        if (places.has(entry.address)) {
            continue;
        }
        places.add(entry.address);
        const sharing = rom.strings.usages(entry).map((usage) => pointerKey(usage.entry.pointerAddress));
        const byText = new Map();
        for (const other of sharing) {
            const text = texts.get(other) ?? byKey.get(other).text;
            byText.set(text, [...(byText.get(text) ?? []), other]);
        }
        const newTexts = [...byText.keys()].filter((text) => text !== entry.text);
        if (byText.size > 1) {
            split++;
        }
        // When no string keeps the old text, the largest group whose text
        // fits is written in place; the others go to free space
        let inPlace = null;
        if (!byText.has(entry.text)) {
            const fitting = newTexts.filter((text) => textByteLength(text) <= entry.maxLength);
            fitting.sort((a, b) => byText.get(b).length - byText.get(a).length);
            inPlace = fitting[0] ?? null;
        }
        for (const text of newTexts.filter((text) => text !== inPlace)) {
            const [first, ...also] = byText.get(text);
            changes.push(also.length > 0 ? { type: 'add', key: first, text, also } : { type: 'add', key: first, text });
        }
        if (inPlace !== null) {
            changes.push({ type: 'edit', key: byText.get(inPlace)[0], text: inPlace });
        }
    }
    return { changes, split };
}

// A copy of the working ROM with a checksum action done: 'update',
// 'disable' or 'leave'. The checksum keeps its last byte, which follows the
// version of the game. The working copy itself is never changed by the
// checksum, so that the library still knows what has changed.
function withChecksum(action) {
    const copy = WPCEdit.load(rom.toBytes());
    let status = 0;
    if (action === 'update') {
        status = copy.checksum.update();
    } else if (action === 'disable') {
        status = copy.checksum.disable();
    }
    return { copy, status };
}

const checksumText = (value) => pad(value.toString(16),4).toUpperCase();

// An empty full frame, returned when an image or sprite can't be decoded,
// so the views always get an image (like the old API, which gave an empty
// 128 x 32 plane)
// A full frame image for the Aseprite export: its pixels, mask and the
// properties of its cel. An image that flips pixels with XOR is exported
// the way it looks on an empty display (and marked `xor`, so that the
// import leaves it out); XOR with the value 0 leaves the display as it is,
// like the mask.
// ---------------------------------------------------------------------------
// The Aseprite import (phase F.3): what a file from the export would change

const packPixels = (pixels, width = 128, height = 32) => DmdImage.fromPixels(width, height, pixels).planes[0];
const imageOfPixels = (pixels) => new DmdImage({ width: 128, height: 32, planes: [packPixels(pixels)], encoding: 0xff, address: -1 });
const samePixels = (a, b) => a.length === b.length && a.every((value, i) => value === b[i]);

// Whether an image flips pixels with XOR, which the encoder can't write
const flipsPixels = (image) => image.xorFlags?.some((flags, b) => flags & (image.xor?.[b] ?? 0)) ?? false;

// The bytes an image skips, all or some of their pixels: 1 per byte
function skippedBytes(image) {
    return Uint8Array.from({ length: 512 }, (_, b) => (image.mask?.[b] || image.xorFlags?.[b] ? 1 : 0));
}

// The number of transparent pixels in each byte (8 pixels in a row)
function transparentInByte(transparent, byte) {
    const start = (byte >> 4) * 128 + (byte & 15) * 8;
    let count = 0;
    for (let k = 0; k < 8; k++) {
        count += transparent[start + k];
    }
    return count;
}

// The full frame images a file would change: Map of index to { plane,
// mask } in hex, as the image changes have them. What the game shows is
// what counts: an image is the same if it gives the frame that the file
// shows. In a stacked range, each frame after the first is drawn on top of
// the frame before, as the game does, and an image that changes is written
// where it wrote before, and also where the frame differs from the one
// before. Elsewhere transparent pixels are bytes the image skips, as the
// export has them; an image that skips nothing gets off pixels there.
function planFullFrames(read, report) {
    const desired = new Map();
    const want = (index, plane, mask, what) => {
        const value = { plane: hexBytes(plane), mask: mask ? hexBytes(mask) : null };
        const before = desired.get(index);
        if (before && (before.plane !== value.plane || before.mask !== value.mask)) {
            report.errors.push({ what, msg: `Image ${index} is in the file more than once, with different pixels. The first one is used.` });
            return;
        }
        desired.set(index, value);
    };
    const four = read.shades === 4;
    let display = null; // what the frame before shows, per plane, in a stacked range
    read.frames.forEach((frame, f) => {
        const what = `Frame ${f + 1}`;
        const props = frame.properties;
        const transparent = frame.pixels.map((p) => (p === TRANSPARENT ? 1 : 0));
        const level = (p) => (p === TRANSPARENT ? 0 : p - OFF);
        const planes = four
            ? [frame.pixels.map((p) => level(p) >> 1), frame.pixels.map((p) => level(p) & 1)]
            : [frame.pixels.map((p) => (p === 2 ? 1 : 0))];
        const before = display;
        display = planes;
        if (!props || !Number.isInteger(props.image)) {
            report.errors.push({ what, msg: 'It has no image number, so it is not known which image it is. To import frames added in Aseprite, choose another number at "Import to image": then the frames go to the images from there, one after the other.' });
            return;
        }
        if (props.merged) {
            report.errors.push({ what, msg: 'It was exported with images placed on top ("Apply index on top"), so it is not one image of the ROM.' });
            return;
        }
        if (four && !Number.isInteger(props.blend)) {
            report.errors.push({ what, msg: 'It is in four shades but has no number for the blend image.' });
            return;
        }
        const indices = four ? [props.image, props.blend] : [props.image];
        const images = indices.map((index) => rom.fullFrames.get(index));
        const missing = indices.find((index, k) => !images[k]);
        if (missing !== undefined) {
            report.errors.push({ what, msg: `There is no image ${missing} in this ROM.` });
            return;
        }
        // Transparent in the export: where the image skips, and in four
        // shades where both images skip
        const shown = indices.map((index) => fullFrameForAseprite(index));
        const shownMask = four
            ? (shown[0].mask && shown[1].mask ? shown[0].mask.map((m, i) => m & shown[1].mask[i]) : null)
            : shown[0].mask;
        indices.forEach((index, k) => {
            const image = images[k];
            const label = `Image ${index}`;
            const pixels = planes[k];
            if (read.stacked && before) {
                const expected = planePixels(WPCEdit.mergePlanes(imageOfPixels(before[k]), image).planes[0]);
                if (samePixels(expected, pixels)) {
                    report.unchanged++;
                    return;
                }
                if (flipsPixels(image)) {
                    report.errors.push({ what: label, msg: 'It flips pixels with XOR, which can\'t be written yet, so it can\'t be changed.' });
                    return;
                }
                const plane = packPixels(pixels);
                const below = packPixels(before[k]);
                const skipped = skippedBytes(image);
                const mask = new Uint8Array(512);
                for (let b = 0; b < 512; b++) {
                    if (skipped[b] && plane[b] === below[b]) {
                        mask[b] = 0xff;
                        plane[b] = 0;
                    }
                }
                want(index, plane, mask.some((m) => m) ? mask : null, label);
                return;
            }
            const same = pixels.every((p, i) => transparent[i] === (shownMask?.[i] ?? 0) && (transparent[i] === 1 || p === shown[k].plane[i]));
            if (same) {
                report.unchanged++;
                return;
            }
            if (flipsPixels(image)) {
                report.errors.push({ what: label, msg: 'It flips pixels with XOR, which can\'t be written yet, so it can\'t be changed.' });
                return;
            }
            const plane = packPixels(pixels);
            const skipped = skippedBytes(image);
            let mask = null;
            if (skipped.some((x) => x)) {
                mask = new Uint8Array(512);
                for (let b = 0; b < 512; b++) {
                    const count = transparentInByte(transparent, b);
                    if (count === 8) {
                        mask[b] = 0xff;
                    } else if (count > 0) {
                        report.partlyTransparent++;
                    }
                }
                if (!mask.some((m) => m)) {
                    mask = null;
                }
            } else if (transparent.some((t) => t)) {
                report.transparentOff++;
            }
            want(index, plane, mask, label);
        });
    });
    return desired;
}

// The image number of the first frame of a full frame file that has one,
// or null (a file that wasn't exported from WPC Edit)
function firstImageNumber(read) {
    const first = read.frames.find((frame) => Number.isInteger(frame.properties?.image));
    if (!first) {
        return null;
    }
    // Frames before it have no number, so count back to frame 1
    return Math.max(0, first.properties.image - read.frames.indexOf(first) * (read.shades === 4 ? 2 : 1));
}

// The frames of a full frame file put on images from `start` on, one after
// the other: in four shades frame N is image start + 2N and its blend image
// the one after, as a blended range is exported
function renumberFrames(read, start) {
    const step = read.shades === 4 ? 2 : 1;
    return {
        ...read,
        frames: read.frames.map((frame, f) => ({
            ...frame,
            properties: read.shades === 4
                ? { image: start + f * step, blend: start + f * step + 1 }
                : { image: start + f },
        })),
    };
}

// The glyphs a sprite map would change: Map of "table:index" to the glyph
// change without its place
function planGlyphs(read, report) {
    const desired = new Map();
    const table = read.properties.table;
    const font = rom.fonts[table];
    if (!font) {
        report.errors.push({ what: `Table ${table}`, msg: 'There is no such font or sprite table in this ROM.' });
        return desired;
    }
    if (read.properties.layout !== 'map' || !Array.isArray(read.properties.glyphs)) {
        report.errors.push({ what: `Table ${table}`, msg: 'The file is not a sprite map. Export the table again and import that file.' });
        return desired;
    }
    const pixels = read.frames[0].pixels;
    const four = read.shades === 4;
    for (const place of read.properties.glyphs) {
        const what = `Glyph ${place.glyph}`;
        const glyph = Number.isInteger(place.glyph) ? font.glyph(place.glyph) : null;
        if (!glyph) {
            report.errors.push({ what, msg: `Table ${table} has no such glyph in this ROM.` });
            continue;
        }
        if (glyph.width !== place.width || glyph.height !== place.height) {
            report.errors.push({ what, msg: `It is ${glyph.width} × ${glyph.height} pixels in this ROM, but ${place.width} × ${place.height} in the file.` });
            continue;
        }
        const count = glyph.width * glyph.height;
        const plane0 = new Uint8Array(count);
        const plane1 = new Uint8Array(count);
        for (let y = 0; y < glyph.height; y++) {
            for (let x = 0; x < glyph.width; x++) {
                const p = pixels[(place.y + y) * read.width + place.x + x] ?? TRANSPARENT;
                const level = p === TRANSPARENT ? 0 : p - OFF;
                if (four) {
                    plane0[y * glyph.width + x] = level >> 1;
                    plane1[y * glyph.width + x] = level & 1;
                } else {
                    plane0[y * glyph.width + x] = p === 2 ? 1 : 0;
                }
            }
        }
        const two = glyph.planes.length > 1;
        if (!two && plane1.some((p) => p)) {
            report.errors.push({ what, msg: 'It has one plane in this ROM, so it can only be off or 60 %.' });
            continue;
        }
        const planes = two ? [plane0, plane1] : [plane0];
        if (planes.every((plane, k) => samePixels(plane, glyph.toPixels(k)))) {
            report.unchanged++;
            continue;
        }
        const bytes = planes.map((plane) => DmdImage.fromPixels(glyph.width, glyph.height, plane).planes[0]);
        desired.set(`${table}:${place.glyph}`, { type: 'glyph', font: table, index: place.glyph, width: glyph.width, height: glyph.height, planes: bytes.map(hexBytes) });
    }
    return desired;
}

// The changes for images that should get new pixels, place by place, as
// planTexts() does for strings: the images that share a place and all get
// the same new pixels are written where they are (or together in free
// space, if they don't fit). When only some of them change, those get
// theirs in free space, and the others keep what they have. Each change
// is tried on the working copy; those that fail are errors.
function planImageChanges(desired, kind, report) {
    const changes = [];
    const done = new Set();
    for (const [key, value] of desired) {
        if (done.has(key)) {
            continue;
        }
        const usages = kind === 'fullFrame'
            ? rom.fullFrames.usages(key).map((index) => ({ key: index, index }))
            : rom.fonts[value.font].usages(value.index).map((u) => ({ key: `${u.font}:${u.index}`, ...u }));
        const sharing = usages.some((u) => u.key === key) ? usages : [{ key, index: value.index ?? key, font: value.font }];
        const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
        const groups = [];
        for (const usage of sharing) {
            const wanted = desired.get(usage.key);
            done.add(usage.key);
            if (!wanted) {
                continue;
            }
            const group = groups.find((g) => same(g.value, wanted));
            if (group) {
                group.members.push(usage);
            } else {
                groups.push({ value: wanted, members: [usage] });
            }
        }
        const allSame = groups.length === 1 && groups[0].members.length === sharing.length;
        for (const group of groups) {
            const [first, ...rest] = group.members;
            const base = kind === 'fullFrame'
                ? { type: 'image', index: first.index, ...group.value }
                : { ...group.value, font: first.font, index: first.index };
            const also = rest.map((u) => (kind === 'fullFrame' ? u.index : { font: u.font, index: u.index }));
            const tries = allSame
                ? [{ ...base, place: 'edit' }, { ...base, place: 'add', ...(also.length ? { also } : {}) }]
                : [{ ...base, place: 'add', ...(also.length ? { also } : {}) }];
            const failures = [];
            let made = null;
            for (const change of tries) {
                stepsDone = 0;
                try {
                    applyChange(change);
                    made = change;
                    break;
                } catch (e) {
                    failures.push(e.message.replace(/ Use add\(\) and move\(\)\.$/, ''));
                    if (stepsDone > 0) {
                        rebuild([...report.before, ...changes]);
                    }
                }
            }
            const names = group.members.map((u) => (kind === 'fullFrame' ? `Image ${u.index}` : `Glyph ${u.index}${u.font !== value.font ? ` in table ${u.font}` : ''}`));
            if (!made) {
                // Where it is, and then in free space
                const msg = failures.length > 1 ? `${failures[0]} In free space: ${failures[1]}` : failures[0];
                for (const name of names) {
                    report.errors.push({ what: name, msg });
                }
                continue;
            }
            changes.push(made);
            if (made.place === 'edit') {
                report.inPlace += sharing.length;
            } else {
                report.moved += group.members.length;
            }
            if (!allSame && sharing.length > group.members.length) {
                report.split++;
            }
        }
    }
    return changes;
}

// A stacked range: each frame after the first shows the images on top of
// the frames before, the way the game draws them (each plane on its own,
// with the mask and XOR of each image, as "Apply on top" in the image
// window). The layer of the frame keeps only the pixels that change, so
// layers 1 to N in Aseprite look like frame N in the game. The first frame
// is kept as it is, transparent where it skips the display.
function showChanges(frames, indices, blend) {
    const shown = (image, below) => WPCEdit.mergePlanes(below, image);
    let plane0 = shown(rom.fullFrames.get(indices[0]), emptyImage());
    let plane1 = blend ? shown(rom.fullFrames.get(indices[0] + 1), emptyImage()) : null;
    for (let n = 1; n < frames.length; n++) {
        const index = indices[n * (blend ? 2 : 1)];
        const next0 = shown(rom.fullFrames.get(index), plane0);
        const next1 = blend ? shown(rom.fullFrames.get(index + 1), plane1) : null;
        const before0 = planePixels(plane0.planes[0]);
        const after0 = planePixels(next0.planes[0]);
        const before1 = blend ? planePixels(plane1.planes[0]) : null;
        const after1 = blend ? planePixels(next1.planes[0]) : null;
        const frame = frames[n];
        frame.plane0 = after0;
        if (blend) {
            frame.plane1 = after1;
        }
        frame.mask = after0.map((p, i) => (p === before0[i] && (!blend || after1[i] === before1[i]) ? 1 : 0));
        plane0 = next0;
        plane1 = next1;
    }
}

function fullFrameForAseprite(index) {
    const image = rom.fullFrames.get(index);
    if (!image) {
        throw new Error(`Image ${index} can't be read.`);
    }
    const properties = { image: index, address: image.address, encoding: image.encoding };
    const plane = planePixels(image.planes[0]);
    const mask = maskPixels(image.mask);
    const flags = image.xorFlags;
    if (flags?.some((f) => f)) {
        // Bit by bit: an XOR flag with the XOR bit 0 leaves the display as
        // it is (transparent), with the XOR bit 1 it flips the pixel (shown
        // lit, as on an empty display)
        let flips = false;
        for (let i = 0; i < plane.length; i++) {
            const byte = (i >> 7) * 16 + ((i & 127) >> 3);
            const bit = 1 << (i & 7);
            if (flags[byte] & bit) {
                if (image.xor?.[byte] & bit) {
                    plane[i] = 1;
                    flips = true;
                } else {
                    mask[i] = 1;
                }
            }
        }
        if (flips) {
            properties.xor = true;
        }
    }
    return { plane, mask: mask.some((m) => m) ? mask : null, properties };
}

// A glyph for the Aseprite export, or null if it can't be read or is empty
function glyphForAseprite(table, index) {
    const glyph = rom.fonts[table]?.glyph(index);
    if (!glyph || glyph.width < 1 || glyph.height < 1) {
        return null;
    }
    return {
        width: glyph.width,
        height: glyph.height,
        plane0: glyph.toPixels(0),
        plane1: glyph.planes.length > 1 ? glyph.toPixels(1) : null,
        properties: { glyph: index, address: glyph.address, planes: glyph.planes.length },
    };
}

const emptyImage = () => new DmdImage({
    width: 128,
    height: 32,
    planes: [new Uint8Array(512)],
    encoding: 0xff,
    address: -1,
});

export const useMainStore = defineStore('mainStore', {
    state: () => {
        return {
            romIsLoaded: useStorage('romIsLoaded',false),
            romIsAltered: useStorage('romIsAltered',false),
            // Why the last ROM couldn't be opened again when the app started,
            // as a text for the user
            reopenError: '',
            viewTitle: 'WPC Edit',
            fileName: useStorage('fileName',''),
            maxFullFrameIndex: useStorage('maxFullFrameIndex',0),
            isAtHomeView: true,
            currSpriteIndex: 0,
            currSpriteTableIndex: 0,
            currentRomData: null,
            spriteTableMap: null,
            calculatedChecksum: '',
            storedChecksum: '',
            fixupBytes: '',
            checksumIsValid: false,
            // The name, number, version and highscores (readGame() in
            // helpers/game.js), as the saved ROM will have them, or null
            game: null,
            // The names of characters that the user has added outside the
            // game's own codes, as { code: character } by the number of the
            // game, so that a saved ROM shows them when it is opened again
            characterNames: useStorage('characterNames', {}),
            stringLanguages: 0,
            stringLanguage: 0,
            exportOption: 0,
            // The string changes, in order (see applyChange above). Saved
            // in IndexedDB with the original ROM.
            changes: [],
            // The changes that couldn't be made again when the app started
            // (see helpers/unmadeChanges.js)
            unmadeChanges: [],
            // What the checksum view has asked for: null, { action: 'update' }
            // or { action: 'disable' }. Done on a copy when the ROM is saved.
            checksumChoice: null,
            // Counts up every time the working copy changes, so that views
            // can read the strings again.
            romRevision: 0,
            warnings: useStorage('warnings',  {
                unload: 0,
                save: 0
            }),
            // The version of the disclaimer that the user has agreed to
            agreedDisclaimer: useStorage('agreedDisclaimer', 0),
            settings: useStorage('settings', {
                displayStyle: 0,
                optionalInbetweening: false,
                dmdsPerPage: 0,
            })
        }
    },
    actions: {
        setViewTitle(viewTitle) {
            this.viewTitle = viewTitle;
        },
        setRomStatus(isLoaded) {
            this.romIsLoaded = isLoaded;
        },
        // Loads the last ROM again when the app starts: the ROM as it was
        // loaded, and the changes made to it, which are made again.
        async getRomFromCache() {
            const cachedFileName = this.fileName;
            let value;
            let edits;
            try {
                value = await get('currentRomData');
                edits = await get('romEdits');
            } catch (error) {
                this.failToReopen(`The browser can't read what WPC Edit has saved in it. ${error.message}`);
                return;
            }
            if (value == null) {
                this.unloadRom();
                this.failToReopen('The browser has removed what WPC Edit had saved in it.');
                return;
            }
            const result = this.loadRom(value, cachedFileName, edits ?? null);
            if (result.error) {
                this.failToReopen(result.msg);
                return;
            }
            await useSoundStore().restore();
        },
        // When the app starts and the last ROM can't be opened again: the app
        // is as without a ROM, and the user is told why. What is saved in the
        // browser stays there until another ROM is opened.
        failToReopen(reason) {
            this.reopenError = `${this.fileName || 'The ROM'} is not open any more. ${reason} Open the file again to go on. Changes that you had not saved in a file are gone.`;
            this.romIsLoaded = false;
            this.romIsAltered = false;
        },
        // Loads a ROM. `edits` ({ changes, checksumChoice }) are made again
        // on it; without them, any changes from before are forgotten.
        loadRom(data,name,edits = null) {
            try {
                rom = WPCEdit.load(data);
            } catch (error) {
                console.warn(error.message);
                return { error: true, msg: error.message };
            }
            this.fileName = name;
            this.romIsLoaded = true;
            this.currentRomData = data;
            set('currentRomData',this.currentRomData);
            pointerByKey = new Map();
            for (const table of rom.strings.tables()) {
                for (const entry of table.entries) {
                    pointerByKey.set(rom.strings.key(table, entry), entry.pointerAddress);
                }
            }
            keyByPointer = new Map([...pointerByKey].map(([key, pointer]) => [pointer, key]));
            originalSha1 = null;
            originalRom = null;
            romCharacters = new Set();
            for (const table of rom.strings.tables()) {
                for (const entry of table.entries) {
                    for (const byte of entry.bytes) {
                        if (byte >= 0x20 && byte < 0x7f) {
                            romCharacters.add(String.fromCharCode(byte));
                        }
                    }
                }
            }
            textFonts = rom.fonts.filter(isTextFont).map((font) => font.index);
            this.changes = [];
            this.unmadeChanges = [];
            this.checksumChoice = edits?.checksumChoice ?? null;
            this.replay(edits?.changes ?? []);
            this.maxFullFrameIndex = rom.fullFrames.count;
            this.stringLanguages = rom.strings.languages;
            if(this.stringLanguage >= this.stringLanguages) {
                this.stringLanguage = 0;
            }
            this.afterChange();
            return { error: false, msg: '' };
        },
        // Makes the changes on the working copy, in order. Those that can't be
        // made are put in unmadeChanges, which the user is told about.
        replay(changes) {
            for (const change of changes) {
                stepsDone = 0;
                try {
                    applyChange(change);
                    this.changes.push(change);
                } catch (error) {
                    console.warn(error.message);
                    if (stepsDone > 0) {
                        rebuild(this.changes);
                    }
                    this.unmadeChanges.push({ position: this.changes.length, change });
                }
            }
        },
        // What the changes in unmadeChanges were, as texts for the user
        describeUnmade() {
            return this.unmadeChanges.flatMap(({ change }) => describeChange(change, (text) => this.shownText(text)));
        },
        // Removes them, when the user has said so
        removeUnmade() {
            this.unmadeChanges = [];
            this.saveChanges();
        },
        // Saves the changes in the cache, also those that couldn't be made
        saveChanges() {
            const changes = withUnmade(this.changes, this.unmadeChanges);
            set('romEdits', JSON.parse(JSON.stringify({ changes, checksumChoice: this.checksumChoice })));
        },
        // Updates what the views show after the working copy or the
        // checksum choice has changed, and saves the changes in the cache.
        afterChange() {
            const { copy } = this.checksumChoice
                ? withChecksum(this.checksumChoice.action)
                : { copy: rom };
            // The checksum view shows the checksum the saved ROM will have
            this.storedChecksum = checksumText(copy.checksum.stored);
            this.calculatedChecksum = checksumText(copy.checksum.calculated);
            this.fixupBytes = checksumText(copy.checksum.delta);
            this.checksumIsValid = copy.checksum.isValid;
            this.game = readGame(copy);
            // New characters give the fonts more glyphs
            this.spriteTableMap = rom.fonts.map((font) => font.indices);
            characters = null;
            this.romIsAltered = this.changes.length > 0 || this.checksumChoice !== null;
            this.romRevision++;
            this.saveChanges();
        },
        // Runs one change and adds it to the list. Returns { error, msg }.
        change(change) {
            if (!rom) {
                return { error: true, msg: 'No ROM is loaded.' };
            }
            stepsDone = 0;
            try {
                applyChange(change);
            } catch (error) {
                // A change of several steps may have done some of them:
                // build the working copy again from the list
                if (stepsDone > 0) {
                    rebuild(this.changes);
                }
                return { error: true, msg: error.message };
            }
            this.changes.push(change);
            this.afterChange();
            return { error: false, msg: '' };
        },
        // Writes new text where a string is. Every string that shares the
        // place changes too (rom.strings.usages()).
        editString(key, text) {
            return this.change({ type: 'edit', key, text });
        },
        // Writes the text in free space in the string's page and points only
        // this string to it, for a longer text or to change one of several
        // strings that share a place. `also`: keys of other strings to point
        // to the new text too, in the same change.
        addString(key, text, also = []) {
            return this.change(also.length > 0 ? { type: 'add', key, text, also } : { type: 'add', key, text });
        },
        // Gives strings new texts (a Map of key to text, or [[key, text]]),
        // as one change, planned with planTexts() above: shared strings that
        // all get the same text are changed together, and longer texts go
        // to free space. Returns { error, msg }.
        editStrings(texts) {
            if (!rom) {
                return { error: true, msg: 'No ROM is loaded.' };
            }
            const map = new Map(texts);
            const byKey = stringsByKey();
            for (const [key, text] of map) {
                if (!byKey.has(key)) {
                    return { error: true, msg: `There is no string ${key} in this ROM.` };
                }
                if (byKey.get(key).text === text) {
                    map.delete(key);
                }
            }
            const { changes } = planTexts(map, byKey);
            if (changes.length === 0) {
                return { error: false, msg: '' };
            }
            return this.change(changes.length === 1 ? changes[0] : { type: 'group', changes });
        },
        // How many bytes of free space new texts would take, per page, as
        // [{ page, bytes, free }]: the texts that don't fit where they are,
        // or that only some of the strings sharing a place get. The first
        // text written in a page also needs the 8-byte marker.
        stringsSpace(texts) {
            if (!rom) {
                return [];
            }
            const byKey = stringsByKey();
            const map = new Map([...texts].filter(([key, text]) => byKey.has(key) && byKey.get(key).text !== text && textByteLength(text) !== null));
            const pages = new Map();
            for (const change of planTexts(map, byKey).changes.filter((change) => change.type === 'add')) {
                const page = Math.floor(byKey.get(change.key).address / 0x4000);
                const marker = pages.has(page) || rom.space.marker(page) >= 0 ? 0 : 8;
                pages.set(page, (pages.get(page) ?? 0) + textByteLength(change.text) + 1 + marker);
            }
            return [...pages].map(([page, bytes]) => ({ page, bytes, free: rom.space.summary().pages[page]?.free ?? 0 }));
        },
        // The same string in every language (the same table and index), for
        // the edit dialog: [{ key, language, table, entry }]. A string in a
        // table without a language is alone.
        stringInLanguages(key) {
            if (!rom) {
                return [];
            }
            const entry = findString(key);
            const table = rom.strings.tables().find((t) => t.entries.includes(entry));
            const tables = table.language === null
                ? [table]
                : rom.strings.tables().filter((t) => t.source === table.source && t.group === table.group && t.language !== null);
            return tables
                .map((t) => ({ table: t, entry: t.entries.find((e) => e.index === entry.index) }))
                .filter(({ entry }) => entry !== undefined)
                .sort((a, b) => a.table.language - b.table.language)
                .map(({ table, entry }) => ({ key: pointerKey(entry.pointerAddress), language: table.language, table, entry }));
        },
        // The characters that a text can have, for the edit dialog: those of
        // the game's strings, and those outside ASCII that a font has
        stringCharacters() {
            const extra = rom ? shownCharacters(this.readCharacters()) : [];
            const ascii = romCharacters.size > 0
                ? romCharacters
                : Array.from({ length: 0x5f }, (_, i) => String.fromCharCode(0x20 + i));
            return new Set([...ascii, ...extra]);
        },
        // The characters outside ASCII (see helpers/characters.js)
        readCharacters() {
            const added = flatChanges(this.changes).filter((change) => change.type === 'characters').flatMap((change) => change.characters);
            const saved = Object.entries(this.characterNames[rom.game.number] ?? {}).map(([code, character]) => [Number(code), character]);
            characters ??= readCharacters(textFonts.map((index) => rom.fonts[index]), [...added, ...saved]);
            return characters;
        },
        // The characters that a string can have: also those it has now, even
        // if no font has them (German texts in some games)
        charactersFor(text) {
            return new Set([...this.stringCharacters(), ...Array.from(this.shownText(text)).filter((c) => c > '~')]);
        },
        // A text of a string with Å instead of \xC5, and the other way. The
        // changes always have the codes.
        shownText(text) {
            return rom ? showCharacters(text, this.readCharacters()) : text;
        },
        codedText(text) {
            return rom ? writeCodes(text, this.readCharacters()) : text;
        },
        // The name of a code from 0x80 in the fonts for texts, or ''
        characterName(code) {
            return rom ? this.readCharacters().nameOf.get(code) ?? '' : '';
        },
        // The characters outside ASCII in a text (with codes) that some of
        // the fonts for texts don't have: [{ character, tables }]
        missingCharacters(text) {
            const { fontsWith } = this.readCharacters();
            const codes = [...new Set(textCodes(text))].filter((code) => code >= 0x80);
            return codes
                .map((code) => ({
                    character: this.characterName(code) || toHex(code, 2),
                    tables: textFonts.filter((font) => !(fontsWith.get(code) ?? []).includes(font)),
                }))
                .filter(({ tables }) => tables.length > 0);
        },
        // The fonts for texts, for the preview: [{ table, height }]
        textFonts() {
            return rom ? textFonts.map((table) => ({ table, height: rom.fonts[table].glyph(0x41).height })) : [];
        },
        // What the sprite list says about a table, or null if it isn't a
        // font for texts: { height, count, most, room }. `room` is 'page'
        // if one more character fits where the font is, 'move' if the font
        // has to be moved for it, 'full' if it has all it can have, and
        // 'none' if there is no space.
        fontInfo(table) {
            if (!rom || !textFonts.includes(table)) {
                return null;
            }
            const font = rom.fonts[table];
            const image = font.glyph(0x41);
            const index = Array.from({ length: 0x80 }, (_, i) => 0x80 + i).find((code) => !font.indices.includes(code));
            let room = 'full';
            if (index !== undefined) {
                try {
                    room = font.planGlyphs([{ index, image }]).isMoved ? 'move' : 'page';
                } catch (error) {
                    room = error.code === 'too-many-glyphs' ? 'full' : 'none';
                }
            }
            return { height: image.height, count: font.indices.length, most: mostCharacters, room };
        },
        // What adding characters would do: { characters, withoutCode, rows,
        // bytes, free, textPages }. `rows` are the fonts (planCharacters() in
        // helpers/newCharacters.js), `bytes` the free space it takes and
        // `free` what there is now. `textPages` are the pages where it takes
        // the space that longer texts need (textPagesAfter()). It is tried on a copy of the ROM.
        async planNewCharacters(text, chosen = () => true) {
            const list = parseCharacters(text);
            const codes = codesForNew(list, this.readCharacters());
            const copy = WPCEdit.load(rom.toBytes());
            const pages = copy.space.summary().pages;
            const free = copy.space.summary().free;
            const rows = await planCharacters(copy, textFonts, codes, chosen, pause);
            return {
                characters: [...codes],
                withoutCode: list.filter((character) => !codes.has(character)),
                rows,
                bytes: free - copy.space.summary().free,
                free,
                textPages: textPagesAfter(pages, copy.space.summary().pages),
            };
        },
        // Adds the characters of a plan to its fonts, as one change.
        // Returns { error, msg }.
        addCharacters(plan) {
            const rows = plan.rows.filter((row) => row.willAdd);
            if (rows.length === 0) {
                return { error: true, msg: 'There is nothing to add.' };
            }
            const added = new Set(rows.flatMap((row) => row.pictures.map(({ code }) => code)));
            const names = plan.characters.filter(([, code]) => added.has(code)).map(([character, code]) => [code, character]);
            const own = names.filter(([code]) => !this.readCharacters().nameOf.has(code));
            const result = this.change({
                type: 'characters',
                characters: names,
                fonts: rows.map((row) => ({
                    font: row.font,
                    glyphs: row.pictures.map(({ code, image }) => ({ index: code, width: image.width, height: image.height, planes: image.planes.map(hexBytes) })),
                })),
            });
            const number = rom.game.number;
            if (!result.error && own.length > 0 && number !== undefined) {
                this.characterNames = { ...this.characterNames, [number]: { ...this.characterNames[number], ...Object.fromEntries(own) } };
            }
            return result;
        },
        // A text (with codes) as a font shows it (drawText() in
        // helpers/textPicture.js), with the plane of the picture
        textPicture(table, text) {
            const font = rom.fonts[table];
            // The space between the characters is the byte before the
            // pointers to them, and can be negative
            const pointers = Math.min(...font.indices.map((index) => font.info(index).pointerAddress));
            const spacing = (rom.toBytes()[pointers - 1] << 24) >> 24;
            const picture = drawText(font, spacing, textCodes(text));
            const nameOf = (code) => {
                if (typeof code === 'string') {
                    return code;
                }
                return code > 0x20 && code < 0x7f ? String.fromCharCode(code) : this.characterName(code) || toHex(code, 2);
            };
            return { ...picture, plane: packPixels(picture.pixels), missing: picture.missing.map(nameOf) };
        },
        // The other strings that share the place of a string (an edit
        // changes them too), as [{ key, table, entry }]
        stringUsages(key) {
            if (!rom) {
                return [];
            }
            return rom.strings.usages(findString(key))
                .map((usage) => ({ key: pointerKey(usage.entry.pointerAddress), table: usage.table, entry: usage.entry }))
                .filter((usage) => usage.key !== key);
        },
        // How many bytes are free in the page of a string, for add()
        stringPageFree(key) {
            if (!rom) {
                return 0;
            }
            const page = Math.floor(findString(key).address / 0x4000);
            return rom.space.summary().pages[page]?.free ?? 0;
        },
        // Whether add() would write the 8-byte marker first in the page
        stringPageMarked(key) {
            return rom ? rom.space.marker(Math.floor(findString(key).address / 0x4000)) >= 0 : false;
        },
        // Points a string to the place of another string (key `to`).
        moveString(key, to) {
            return this.change({ type: 'move', key, to });
        },
        // Changes the name, version or highscores of the game, as one
        // change: { name, version, highScores }, with only what has changed.
        // Returns { error, msg }.
        editGame(edits) {
            return this.change({ type: 'game', ...edits });
        },
        // Takes back the last change: the ROM goes back to how it was
        // loaded, and the other changes are made again.
        undo() {
            if (!rom || this.changes.length === 0) {
                return;
            }
            const changes = this.changes.slice(0, -1);
            rom.revert();
            this.changes = [];
            this.replay(changes);
            this.afterChange();
        },
        // Takes back every change, and the checksum choice.
        revertAll() {
            if (!rom) {
                return;
            }
            rom.revert();
            this.changes = [];
            this.unmadeChanges = [];
            this.checksumChoice = null;
            this.afterChange();
        },
        // The key of a string (as in the JSON export), from the ROM as it was
        // loaded, so that it stays the same when the string is changed.
        stringKey(entry) {
            return pointerKey(entry.pointerAddress);
        },
        // The keys of the strings that the changes have changed: each
        // change's own string, and for an edit every string that shares it.
        changedKeys() {
            const keys = new Set();
            if (!rom) {
                return keys;
            }
            for (const change of flatChanges(this.changes)) {
                if (change.key === undefined) {
                    continue; // an image, a glyph or the game
                }
                keys.add(change.key);
                for (const other of change.also ?? []) {
                    keys.add(other);
                }
                if (change.type === 'edit') {
                    for (const usage of rom.strings.usages(findString(change.key))) {
                        keys.add(pointerKey(usage.entry.pointerAddress));
                    }
                }
            }
            return keys;
        },
        // The full frame images that the changes have changed (indices):
        // each change's own image and those that move with it, and for a
        // change in place every image that shares the place.
        changedImages() {
            const indices = new Set();
            if (!rom) {
                return indices;
            }
            for (const change of flatChanges(this.changes).filter((c) => c.type === 'image')) {
                const own = change.place === 'edit' ? rom.fullFrames.usages(change.index) : [change.index, ...(change.also ?? [])];
                own.forEach((index) => indices.add(index));
            }
            return indices;
        },
        // The same for glyphs, as keys "table:index"
        changedGlyphs() {
            const keys = new Set();
            if (!rom) {
                return keys;
            }
            for (const change of flatChanges(this.changes).filter((c) => c.type === 'glyph')) {
                const own = change.place === 'edit'
                    ? rom.fonts[change.font].usages(change.index)
                    : [{ font: change.font, index: change.index }, ...(change.also ?? [])];
                own.forEach((u) => keys.add(`${u.font}:${u.index}`));
            }
            for (const change of flatChanges(this.changes).filter((c) => c.type === 'characters')) {
                for (const { font, glyphs } of change.fonts) {
                    const same = rom.fonts.filter((other) => other.address === rom.fonts[font].address);
                    same.forEach((table) => glyphs.forEach((glyph) => keys.add(`${table.index}:${glyph.index}`)));
                }
            }
            return keys;
        },
        // Where an image or glyph is, its encoding (full frames) and how
        // many bytes it takes, now and in the ROM as it was loaded: {
        // now, before }, each { address, size, encoding } or null.
        imageInfo(index, table = null) {
            if (!rom) {
                return { now: null, before: null };
            }
            originalRom ??= WPCEdit.load(new Uint8Array(toRaw(this.currentRomData)));
            const infoOf = (r) => {
                if (table === null) {
                    const info = r.fullFrames.info(index);
                    return info ? { address: info.address, size: info.size, encoding: r.fullFrames.get(index)?.encoding ?? null } : null;
                }
                const info = r.fonts[table]?.info(index);
                return info ? { address: info.address, size: info.size, encoding: null } : null;
            };
            return { now: infoOf(rom), before: infoOf(originalRom) };
        },
        unloadRom() {
            useSoundStore().clear();
            rom = null;
            pointerByKey = new Map();
            keyByPointer = new Map();
            originalSha1 = null;
            originalRom = null;
            this.changes = [];
            this.unmadeChanges = [];
            this.checksumChoice = null;
            set('romEdits',null);
            set('currentRomData',null);
            this.currentRomData = null;
            this.romIsLoaded = false;
            this.romIsAltered = false;
            this.spriteTableMap = null;
            this.currSpriteIndex = 0;
            this.currSpriteTableIndex = 0;
            this.currentRomData = null;
            this.spriteTableMap = null;
            this.calculatedChecksum = 0;
            this.storedChecksum = 0;
            this.fixupBytes = 0;
            this.checksumIsValid = false;
            this.game = null;
            this.maxFullFrameIndex = 0;
            this.stringLanguages = 0;
            this.stringLanguage = 0;
        },
        // The images are DmdImages from the library: the pixels of an image
        // are in image.planes[0], one bit per pixel.
        getFullFrameImageAt(index) {
            return rom?.fullFrames.get(index) ?? emptyImage();
        },
        // The ROM address of the graphics table
        getGraphicsTableAddress() {
            return rom?.graphicsTable.address ?? -1;
        },
        getSpriteAt(table,index) {
            return rom?.fonts[table]?.glyph(index) ?? emptyImage();
        },
        getSpriteCentered(table,index) {
            // used by the sprite list item
            const sprite = this.getSpriteAt(table,index);
            const xOffset = Math.floor((128-sprite.width)/2);
            const yOffset = Math.floor((32-sprite.height)/2);
            return WPCEdit.placeInFrame(sprite,xOffset,yOffset);
        },
        getSpriteAsFullFrame(sprite,posX,posY) {
            return WPCEdit.placeInFrame(sprite,posX,posY);
        },
        // Shows the full frame image on top of the one below, using its mask and xor data
        mergePlanes(below,image) {
            return WPCEdit.mergePlanes(below,image);
        },
        // The checksum view: chooses to update the checksum when the ROM is
        // saved. Returns 1 if the checksum will change, 0 if it is already
        // right and -1 if no checksum was found. The working copy is not
        // changed; the save dialog suggests this choice. If the checksum is
        // already right, there is no choice, also if it was to be disabled.
        updateChecksum() {
            const { status } = withChecksum('update');
            if(status >= 0) {
                this.checksumChoice = status == 1 ? { action: 'update' } : null;
                this.afterChange();
            }
            return status;
        },
        // The checksum view: chooses to turn off the checksum when the ROM is
        // saved. Returns 1, or 0 if it is already off.
        disableChecksum() {
            const { status } = withChecksum('disable');
            if(status == 1) {
                this.checksumChoice = { action: 'disable' };
                this.afterChange();
            }
            return status;
        },
        // The choice the save dialog starts with: the checksum view's, or
        // 'update' when strings have changed, otherwise 'leave'.
        suggestedChecksumAction() {
            if (this.checksumChoice) {
                return this.checksumChoice.action;
            }
            return this.changes.length > 0 ? 'update' : 'leave';
        },
        // What the checksum of the saved ROM will be with each action, for
        // the save dialog: { stored, calculated, valid, disabled }.
        checksumPreview(action) {
            if (!rom) {
                return null;
            }
            const { copy } = withChecksum(action);
            return {
                stored: checksumText(copy.checksum.stored),
                calculated: checksumText(copy.checksum.calculated),
                valid: copy.checksum.isValid,
                disabled: copy.checksum.delta === 0x00FF,
            };
        },
        // The string tables for a language, with the tables that have no
        // language (text the code loads directly, the answers of a quiz)
        getStringTables(language) {
            if(!rom) {
                return [];
            }
            return rom.strings.tables().filter((table) => table.language === null || table.language === language);
        },
        // The adjustments in the service menu (see helpers/adjustments.js)
        getAdjustments() {
            return rom ? readAdjustments(rom) : { game: [], standard: [] };
        },
        setStringLanguage(language) {
            this.stringLanguage = language;
        },
        // Downloads all string tables as JSON (rom.strings.toJSON() in the
        // library), with the texts as they are now. The keys and the SHA-1
        // are those of the ROM as it was loaded, so that the file can be
        // imported again also after strings have been moved.
        async exportStrings() {
            if(!rom) {
                return;
            }
            const nameWithoutExtension = this.fileName.replace(/\.[^/.]+$/, "");
            saveDataAsFile(JSON.stringify(await this.stringsJSON(), null, 1), nameWithoutExtension + "-strings.json", 'application/json');
        },
        async stringsJSON() {
            const json = rom.strings.toJSON();
            json.rom.sha1 = await this.originalSha1();
            for (const table of json.tables) {
                for (const entry of table.entries) {
                    entry.key = pointerKey(entry.pointerAddress) ?? entry.key;
                    entry.text = this.shownText(entry.text);
                }
            }
            return json;
        },
        // The SHA-1 of the ROM as it was loaded, worked out by the library
        // the same way as in the export (crypto.subtle is not used, since
        // it is missing when the app isn't served over https or localhost)
        async originalSha1() {
            originalSha1 ??= WPCEdit.load(new Uint8Array(toRaw(this.currentRomData))).strings.toJSON().rom.sha1;
            return originalSha1;
        },
        // Reads a JSON file of strings (as the export writes it) and works
        // out what importing it would do, without changing anything. Returns
        // { error } if the file can't be read, otherwise a report:
        // { otherRom, unchanged, inPlace, moved, split, upperCased, pages:
        // [{ page, bytes }], errors: [{ key, text, msg }], changes }. The
        // changes are made, to see that they work, and then taken back.
        async prepareImport(json, onProgress = () => {}) {
            if (!rom) {
                return { error: 'No ROM is loaded.' };
            }
            if (json?.format !== 'wpcedit-strings' || !Array.isArray(json.tables)) {
                return { error: 'This is not a strings file from WPC Edit (made with "Export all as JSON").' };
            }
            if (typeof json.version !== 'number' || json.version > importVersion) {
                return { error: `The file is in version ${json.version} of the format, which this version of WPC Edit can't read. It reads version ${importVersion}.` };
            }
            const report = {
                otherRom: json.rom?.sha1 !== await this.originalSha1(),
                unchanged: 0,
                inPlace: 0,
                moved: 0,
                split: 0,
                upperCased: 0,
                pages: [],
                errors: [],
                changes: []
            };
            const byKey = stringsByKey();
            // The texts that change, after the same check as in the edit dialog
            const texts = new Map();
            const allowed = this.stringCharacters();
            const total = json.tables.reduce((sum, table) => sum + (table?.entries?.length ?? 0), 0);
            let compared = 0;
            for (const table of json.tables) {
                for (const item of table?.entries ?? []) {
                    if (compared++ % stringsPerPause === 0) {
                        onProgress(compared - 1, total, 'strings compared');
                        await pause();
                    }
                    const { key } = item ?? {};
                    if (typeof key !== 'string' || typeof item?.text !== 'string') {
                        report.errors.push({ key: String(key ?? '?'), text: String(item?.text ?? ''), msg: 'It has no key or no text.' });
                        continue;
                    }
                    const text = item.text.normalize('NFC');
                    const entry = byKey.get(key);
                    if (!entry) {
                        report.errors.push({ key, text, msg: 'There is no such string in this ROM.' });
                        continue;
                    }
                    if (this.codedText(text) === entry.text) {
                        report.unchanged++;
                        continue;
                    }
                    if (textByteLength(text) === null) {
                        report.errors.push({ key, text, msg: 'It has a code that is not finished: \\x and two hex digits.' });
                        continue;
                    }
                    if (/\\x00/i.test(text.replace(/\\\\/g, ''))) {
                        report.errors.push({ key, text, msg: 'It has the code \\x00, which would end the text.' });
                        continue;
                    }
                    const clean = checkText(text, entry.text.includes('\\x') ? this.charactersFor(entry.text) : allowed, !hasLowerCase(entry.text));
                    if (clean.invalid.length > 0) {
                        report.errors.push({ key, text, msg: `It has ${clean.invalid.length == 1 ? 'a character' : 'characters'} the game can't show: ${clean.invalid.join(' ')}` });
                        continue;
                    }
                    const coded = this.codedText(clean.text);
                    if (coded === entry.text) {
                        report.unchanged++;
                        continue;
                    }
                    if (clean.text !== text) {
                        report.upperCased++;
                    }
                    texts.set(key, coded);
                }
            }
            // The changes, place by place (see planTexts above)
            const { changes: planned, split } = planTexts(texts, byKey);
            report.split = split;
            // Made on the working copy, to see what works and how much space it takes
            const freeBefore = rom.space.summary().pages.map((page) => page.free);
            const done = [];
            for (const [index, change] of planned.entries()) {
                if (index % changesPerPause === 0) {
                    onProgress(index, planned.length, 'changes checked');
                    await pause();
                }
                stepsDone = 0;
                try {
                    applyChange(change);
                    done.push(change);
                } catch (error) {
                    for (const key of [change.key, ...(change.also ?? [])]) {
                        report.errors.push({ key, text: this.shownText(change.text), msg: error.message });
                    }
                    // Some of its steps were done: build the copy again
                    if (stepsDone > 0) {
                        rebuild([...this.changes, ...done]);
                    }
                }
            }
            for (const change of done) {
                const count = 1 + (change.also?.length ?? 0);
                if (change.type === 'edit') {
                    report.inPlace += rom.strings.usages(findString(change.key)).length;
                } else {
                    report.moved += count;
                }
            }
            rom.space.summary().pages.forEach((page, index) => {
                const bytes = (freeBefore[index] ?? 0) - page.free;
                if (bytes > 0) {
                    report.pages.push({ page: index, bytes });
                }
            });
            rebuild(this.changes);
            onProgress(planned.length, planned.length, 'changes checked');
            report.changes = done;
            return report;
        },
        // Reads an Aseprite file from the export (its bytes) and works out
        // what importing it would do, without changing anything. Returns {
        // error } if it can't be imported, otherwise a report: { kind,
        // otherRom, unchanged, inPlace, moved, split, transparentOff,
        // partlyTransparent, pages: [{ page, bytes }], errors: [{ what, msg
        // }], changes }. The changes are made, to see that they work, and
        // then taken back. importStrings() makes them.
        //
        // Full frame images go where `start` says: frame 1 to image `start`,
        // frame 2 to the next, and so on (in four shades each frame is two
        // images, the image and its blend image). When `start` is left out,
        // or is the image number of the file's first frame, every frame goes
        // to the image it was exported from. The report has `fileStart`
        // (that number, or null for a file without numbers), `start`,
        // `frames`, `shades` and `imageCount` (the images of the ROM).
        async prepareAsepriteImport(bytes, { start = null } = {}) {
            if (!rom) {
                return { error: 'No ROM is loaded.' };
            }
            let sprite;
            try {
                sprite = await readAseprite(bytes);
            } catch (error) {
                return { error: `The file could not be read as an Aseprite file: ${error.message}` };
            }
            let read = readDmdSprite(sprite);
            if (read.error) {
                return { error: read.error };
            }
            const fileStart = read.kind === 'fullFrame' ? firstImageNumber(read) : null;
            if (read.kind === 'fullFrame') {
                start = Number.isInteger(start) ? start : fileStart ?? 0;
                if (start !== fileStart) {
                    read = renumberFrames(read, start);
                }
            }
            const report = {
                kind: read.kind,
                fileStart,
                start,
                frames: read.frames.length,
                shades: read.shades,
                imageCount: rom.fullFrames.count,
                otherRom: !read.plain && read.rom?.sha1 !== await this.originalSha1(),
                romName: read.rom?.name ?? '',
                unchanged: 0,
                inPlace: 0,
                moved: 0,
                split: 0,
                transparentOff: 0,
                partlyTransparent: 0,
                pages: [],
                errors: [],
                changes: [],
                before: this.changes,
            };
            let desired;
            try {
                desired = read.kind === 'fullFrame' ? planFullFrames(read, report) : planGlyphs(read, report);
            } catch (error) {
                return { error: `The file could not be checked: ${error.message}` };
            }
            if (desired.size === 0) {
                delete report.before;
                return report; // nothing to try, so the working copy stays as it is
            }
            const freeBefore = rom.space.summary().pages.map((page) => page.free);
            try {
                report.changes = planImageChanges(desired, read.kind, report);
                rom.space.summary().pages.forEach((page, index) => {
                    const used = (freeBefore[index] ?? 0) - page.free;
                    if (used > 0) {
                        report.pages.push({ page: index, bytes: used });
                    }
                });
            } finally {
                rebuild(this.changes);
            }
            delete report.before;
            return report;
        },
        // Makes the changes of an Aseprite import (prepareAsepriteImport())
        // the same way as those of a strings import, as one change.
        async importChanges(report, onProgress = () => {}) {
            return this.importStrings(report, onProgress);
        },
        // Makes the changes of a report from prepareImport(), as one change
        // in the list, so that one Undo takes the whole import back.
        // onProgress(done, total) is called as the changes are made, with
        // pauses between, so that the window can show how far it has come.
        async importStrings(report, onProgress = () => {}) {
            if (!report?.changes?.length) {
                return { error: true, msg: 'There is nothing to import.' };
            }
            if (!rom) {
                return { error: true, msg: 'No ROM is loaded.' };
            }
            const changes = report.changes;
            for (const [index, change] of changes.entries()) {
                if (index % changesPerPause === 0) {
                    onProgress(index, changes.length, 'changes made');
                    await pause();
                }
                stepsDone = 0;
                try {
                    applyChange(change);
                } catch (error) {
                    // Take back what was done of the import
                    rebuild(this.changes);
                    return { error: true, msg: error.message };
                }
            }
            onProgress(changes.length, changes.length, 'changes made');
            this.changes.push(changes.length === 1 ? changes[0] : { type: 'group', changes });
            this.afterChange();
            return { error: false, msg: '' };
        },
        resetWarnings() {
            this.agreedDisclaimer = 0;
            this.warnings.unload = 0;
            this.warnings.save = 0;
        },
        // The Aseprite export (phase F). Each file has the name and the
        // SHA-1 of the ROM as it was loaded, and the number of each image,
        // so that the import can find them again.
        async asepriteRom() {
            return { name: this.fileName, sha1: await this.originalSha1() };
        },
        async saveAseprite(sprite, suffix) {
            const nameWithoutExtension = this.fileName.replace(/\.[^/.]+$/, "");
            saveDataAsFile(await writeAseprite(sprite), `${nameWithoutExtension}-${suffix}.aseprite`, 'application/octet-stream');
        },
        // Full frame images as frames of one file. With blend, two images
        // after each other make one frame in four shades (the first 60 %,
        // the next 40 %), as the image window shows them with "Blend with".
        // If any image has transparent pixels, each frame gets a layer of
        // its own, on top of the layers before it (see dmdSprite()).
        async asepriteFullFrames(indices, { blend = false } = {}) {
            const frames = [];
            for (let n = 0; n < indices.length; n += blend ? 2 : 1) {
                const index = indices[n];
                const main = fullFrameForAseprite(index);
                const frame = { width: 128, height: 32, plane0: main.plane, mask: main.mask, properties: main.properties, name: `Image ${index}` };
                if (blend) {
                    const blendIndex = index + 1;
                    const other = fullFrameForAseprite(blendIndex);
                    frame.plane1 = other.plane;
                    frame.mask = main.mask && other.mask ? main.mask.map((m, i) => m & other.mask[i]) : null;
                    frame.properties = { ...main.properties, blend: blendIndex, blendAddress: other.properties.address, blendEncoding: other.properties.encoding, ...(other.properties.xor ? { blendXor: true } : {}) };
                    frame.name = `Images ${index}+${blendIndex}`;
                }
                frames.push(frame);
            }
            const stacked = frames.length > 1 && frames.some((frame) => frame.mask);
            if (stacked) {
                showChanges(frames, indices, blend);
            }
            return dmdSprite({ kind: 'fullFrame', shades: blend ? 4 : 2, rom: await this.asepriteRom(), frames, stacked });
        },
        // The image window: one image in two colors, or with blendIndex
        // two images in four shades (the first 60 %, the other 40 %), as
        // the window shows them. merged0 and merged1 are the planes the
        // window shows when images are placed on top; then the image is
        // exported as it is shown, without a mask, and the numbers of the
        // images on top are in `merged`.
        async asepriteImageWindow({ index, blendIndex = null, merged0 = null, merged1 = null }) {
            const main = fullFrameForAseprite(index);
            const frame = { width: 128, height: 32, plane0: main.plane, mask: main.mask, properties: main.properties };
            if (merged0) {
                frame.plane0 = planePixels(merged0.plane);
                frame.mask = null;
                frame.properties = { ...frame.properties, merged: merged0.indices };
            }
            if (blendIndex !== null) {
                const blend = fullFrameForAseprite(blendIndex);
                frame.plane1 = merged1 ? planePixels(merged1.plane) : blend.plane;
                // A pixel is transparent only where both images skip it
                frame.mask = frame.mask && blend.mask && !merged1 ? frame.mask.map((m, i) => m & blend.mask[i]) : null;
                frame.properties = { ...frame.properties, blend: blendIndex, blendAddress: blend.properties.address, blendEncoding: blend.properties.encoding };
                if (blend.properties.xor) {
                    frame.properties.blendXor = true;
                }
                if (merged1) {
                    frame.properties.blendMerged = merged1.indices;
                }
            }
            return dmdSprite({ kind: 'fullFrame', shades: blendIndex !== null ? 4 : 2, rom: await this.asepriteRom(), frames: [frame] });
        },
        // Glyphs of a font or sprite table, all of them or the ones in
        // indices, side by side in a sprite map (see spriteMap()). Four
        // shades if any of them has two planes (bi-color sprites).
        async asepriteFont(table, indices = rom.fonts[table]?.indices ?? []) {
            const glyphs = indices.map((index) => glyphForAseprite(table, index)).filter((glyph) => glyph !== null);
            if (glyphs.length === 0) {
                throw new Error(`Table ${table} has no glyphs to export.`);
            }
            const shades = glyphs.some((glyph) => glyph.plane1) ? 4 : 2;
            if (shades === 4) {
                for (const glyph of glyphs) {
                    glyph.plane1 ??= new Uint8Array(glyph.plane0.length);
                }
            }
            return spriteMap({ kind: 'font', shades, rom: await this.asepriteRom(), properties: { table }, glyphs });
        },
        // The sprite window as it is shown: the sprite placed in a full
        // frame image, and with blendIndex the blend sprite too, in four
        // shades. For looking at, not for import.
        async asepriteSpriteView({ table, index, x, y, blendIndex = null, blendX = 0, blendY = 0 }) {
            const placed = (glyphIndex, px, py) => planePixels(WPCEdit.placeInFrame(rom.fonts[table].glyph(glyphIndex), px, py).planes[0]);
            const frame = { width: 128, height: 32, plane0: placed(index, x, y), properties: { glyph: index, x, y } };
            if (blendIndex !== null) {
                frame.plane1 = placed(blendIndex, blendX, blendY);
                Object.assign(frame.properties, { blendGlyph: blendIndex, blendX, blendY });
            }
            return dmdSprite({ kind: 'spriteView', shades: blendIndex !== null ? 4 : 2, rom: await this.asepriteRom(), properties: { table }, frames: [frame] });
        },
        setExportOption(option) {
            this.exportOption = option;
        },
        exportAsDataArray(source) {
            // Work on a copy, so the image shown in the app is not changed by the export
            const image = Uint8Array.from(source);
            // Mirror the bits because the DMD pixels are encoded in reverse
            for(let i=0; i<image.length; i++) {
                image[i] = mirrorBits(image[i]);
            }
            
            let dataString = '';
            for(let i=0;i<image.length;i++) {
                dataString += toHex(image[i],2) + ",";
            }
            return dataString;
        },
        exportAs1bitBmp(source,inverted,width,height) {
            // Work on a copy, so the image shown in the app is not changed by the export
            const image = Uint8Array.from(source);
            // Mirror the bits because the DMD pixels are encoded in reverse
            for(let i=0; i<image.length; i++) {
                image[i] = mirrorBits(image[i]);
            }

            if(inverted) {
                for(let i=0; i<image.length; i++) {
                    image[i] = ~ image[i];
                }    
            }

            // And flip rows because they are in reverse as well
            const mirrored = new Uint8Array(image.length);
            const widthInBytes = Math.ceil(width/8);
            for(let i=0; i<height; i++) {
                const offset = i * widthInBytes;
                const destOffset = mirrored.length - widthInBytes - offset;
                const rowData = image.slice(offset,offset+widthInBytes);
                mirrored.set(rowData,destOffset);
            }
            const bmp = writeBmp(Array.from(mirrored),1,width,height);
            return bmp;
        },
        // Saves the ROMs that have changed: the game ROM, the sound ROMs or
        // both. One is saved as it is, and several in a zip file. Without
        // changes the game ROM is saved. The checksum action ('update',
        // 'disable' or 'leave') is for the game ROM, and is done on a copy,
        // so that the working copy is never changed by it.
        downloadRom(action = this.suggestedChecksumAction()) {
            if (!rom) {
                return;
            }
            const soundFiles = useSoundStore().changedFiles();
            const nameWithoutExtension = this.fileName.replace(/\.[^/.]+$/, "");
            const date = new Date();
            // quite a long file name, but it's nice to have something unique:
            const datedName = nameWithoutExtension+"_"+date.getFullYear()+""+pad(date.getMonth()+1,2)+""+pad(date.getDate(),2)+""+pad(date.getHours(),2)+""+pad(date.getMinutes(),2);
            const files = [...soundFiles];
            if (this.romIsAltered || soundFiles.length === 0) {
                const { copy } = withChecksum(action);
                files.unshift({ name: `${datedName}_cs${checksumText(copy.checksum.stored)}.rom`, bytes: copy.toBytes() });
            }

            if (files.length === 1) {
                saveDataAsFile(files[0].bytes,files[0].name,'application/octet-stream');
            } else {
                saveDataAsFile(new Blob(writeZip(withUniqueNames(files))),`${datedName}.zip`,'application/zip');
            }
        }
    },
    persist: {
        storage: localStorage
    },
})