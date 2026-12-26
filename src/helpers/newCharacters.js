// Works out what adding characters to the fonts of a game would do, on a
// copy of the ROM.
import { suggestPicture } from './accents.js';

const mostCharacters = 128;

function problemOf(error, count) {
    if (error.code === 'too-many-glyphs') {
        return `It has ${count} characters. Characters can't be added to a font that gets more than ${mostCharacters}.`;
    }
    if (error.code === 'no-free-space') {
        return 'There is no room for the font in the ROM.';
    }
    return error.message;
}

const listOf = (characters) => characters.join(' ');

// One row per font. Several tables can be the same font, since some games
// have it twice in the list.
function rowsOfFonts(rom, fontIndices) {
    const rows = new Map();
    for (const index of fontIndices) {
        const font = rom.fonts[index];
        if (rows.has(font.address)) {
            rows.get(font.address).tables.push(index);
        } else {
            rows.set(font.address, { font: index, tables: [index], height: font.glyph(0x41).height, count: font.indices.length });
        }
    }
    return [...rows.values()];
}

// `codes` is a Map of character to code, and `chosen(font)` tells whether
// the user wants them in the font. Returns one row per font:
// { font, tables, height, count, pictures: [{ character, code, image, kind }],
//   notes: [text], problem, isChosen, isMoved, willAdd }
// Fonts that get characters use free space, so there may be no room left
// for the last ones. `pause` lets the browser work between the fonts.
async function planCharacters(rom, fontIndices, codes, chosen, pause) {
    const rows = rowsOfFonts(rom, fontIndices);
    for (const row of rows) {
        const font = rom.fonts[row.font];
        const existing = [...codes].filter(([, code]) => font.indices.includes(code)).map(([character]) => character);
        const without = [];
        row.pictures = [];
        for (const [character, code] of codes) {
            if (existing.includes(character)) {
                continue;
            }
            const picture = suggestPicture(font, character);
            if (picture) {
                row.pictures.push({ character, code, ...picture });
            } else {
                without.push(character);
            }
        }
        const toDraw = row.pictures.filter(({ kind }) => kind === 'start').map(({ character }) => character);
        row.notes = [
            existing.length > 0 && `It already has ${listOf(existing)}.`,
            without.length > 0 && `It doesn't have the ${without.length === 1 ? 'letter' : 'letters'} for ${listOf(without)}.`,
            toDraw.length > 0 && `There is no suggestion for ${listOf(toDraw)}: draw ${toDraw.length === 1 ? 'it' : 'them'} in Aseprite afterwards.`,
            row.pictures.some(({ kind }) => kind === 'small') && 'The font is so low that the letters are hard to read.',
        ].filter(Boolean);
        row.isChosen = chosen(row.font);
        row.isMoved = false;
        row.problem = '';
        row.willAdd = false;
        if (row.pictures.length > 0) {
            tryRow(font, row);
        }
        await pause();
    }
    return rows;
}

function tryRow(font, row) {
    const glyphs = row.pictures.map(({ code, image }) => ({ index: code, image }));
    try {
        const { isMoved } = row.isChosen ? font.addGlyphs(glyphs) : font.planGlyphs(glyphs);
        row.isMoved = isMoved;
        row.willAdd = row.isChosen;
    } catch (error) {
        row.problem = problemOf(error, row.count);
    }
}

export { mostCharacters, planCharacters };
