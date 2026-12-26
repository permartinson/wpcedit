// Tests for the new characters in the fonts (phase 20): the codes, the
// suggested pictures and the preview. The tests with ROM files are in
// charactersRoms.js.
import { describe, expect, it } from 'vitest';
import { DmdImage } from 'wpcedit';
import { suggestPicture } from '../src/helpers/accents.js';
import { codesForNew, isTextFont, parseCharacters, readCharacters, showCharacters, shownCharacters, writeCodes } from '../src/helpers/characters.js';
import { drawText } from '../src/helpers/textPicture.js';
import { checkText, searchStrings, textCodes } from '../src/helpers/strings.js';

const imageOf = (...rows) => DmdImage.fromPixels(rows[0].length, rows.length, rows.flatMap((row) => Array.from(row, (c) => (c === '#' ? 1 : 0))));
const rowsOf = (image) => {
  const pixels = Array.from(image.toPixels(0), (pixel) => (pixel ? '#' : '.')).join('');
  return Array.from({ length: image.height }, (_, y) => pixels.slice(y * image.width, (y + 1) * image.width));
};

// A font with the pictures of an object { A: image, 0xC5: image }
function fontOf(index, pictures) {
  const glyphs = new Map(Object.entries(pictures).map(([key, image]) => [key.length === 1 ? key.charCodeAt(0) : Number(key), image]));
  return { index, indices: [...glyphs.keys()].sort((a, b) => a - b), glyph: (code) => glyphs.get(code) };
}

const letterA = ['.###.', '#...#', '#...#', '#...#', '#####', '#...#', '#...#'];

describe('the codes of the characters', () => {
  it('are those of Latin-1 in most games', () => {
    const characters = readCharacters([fontOf(0, { A: imageOf('#') })]);
    expect(writeCodes('SPELA PÅ ÖN', characters)).toBe('SPELA P\\xC5 \\xD6N');
    expect(showCharacters('SPELA P\\xC5 \\xD6N', characters)).toBe('SPELA PÅ ÖN');
    // Letters that are written in two parts are the same
    expect(writeCodes('A\u030a', characters)).toBe('\\xC5');
  });

  it('leaves other codes, a backslash and characters without a code as they are', () => {
    const characters = readCharacters([]);
    expect(showCharacters('A\\x0AB\\\\xC5\\x80', characters)).toBe('A\\x0AB\\\\xC5\\x80');
    expect(writeCodes('ŁA', characters)).toBe('ŁA');
  });

  it('gives back every code that is shown as a character', () => {
    const dosFont = Object.fromEntries(Array.from({ length: 0x26 }, (_, i) => [0x80 + i, imageOf('#')]));
    for (const characters of [readCharacters([]), readCharacters([fontOf(0, dosFont)])]) {
      for (let code = 0; code <= 0xff; code++) {
        const text = `\\x${code.toString(16).toUpperCase().padStart(2, '0')}`;
        expect(writeCodes(showCharacters(text, characters), characters)).toBe(text);
      }
    }
  });

  it('are those of code page 437 when the fonts have its letters', () => {
    const font = Object.fromEntries(Array.from({ length: 0x26 }, (_, i) => [0x80 + i, imageOf('#')]));
    const characters = readCharacters([fontOf(0, font)]);
    expect(writeCodes('éÅ', characters)).toBe('\\x82\\x8F');
    expect(shownCharacters(characters)).toContain('Ñ');
  });

  it('gives a new character the first free code, and remembers its name', () => {
    const font = fontOf(0, { A: imageOf('#'), 0x80: imageOf('#') });
    const codes = codesForNew(['Å', 'Ł', 'Ș'], readCharacters([font]));
    expect([...codes]).toEqual([['Å', 0xc5], ['Ł', 0x81], ['Ș', 0x82]]);
    const added = fontOf(0, { A: imageOf('#'), 0x81: imageOf('#') });
    const characters = readCharacters([added], [[0x81, 'Ł'], [0x82, 'Ș']]);
    expect(writeCodes('ŁȘ', characters)).toBe('\\x81Ș');
    expect(shownCharacters(characters)).toEqual(['Ł']);
  });

  it('stops when there are no codes left', () => {
    const cyrillic = Array.from({ length: 64 }, (_, i) => String.fromCharCode(0x410 + i));
    expect(codesForNew(cyrillic, readCharacters([])).size).toBe(32);
  });

  it('reads each new character once, without ASCII, spaces and loose accents', () => {
    expect(parseCharacters('Å ÄAÅ1\u0301\u00a0€😀')).toEqual(['Å', 'Ä', '€']);
  });
});

describe('fonts for texts', () => {
  const letters = Object.fromEntries(Array.from({ length: 26 }, (_, i) => [String.fromCharCode(0x41 + i), DmdImage.fromPixels(5, 1, [...(i + 1).toString(2).padStart(5, '0')].map(Number))]));
  it('have pictures for A-Z that are different', () => {
    expect(isTextFont(fontOf(0, letters))).toBe(true);
    expect(isTextFont(fontOf(0, { A: imageOf('#') }))).toBe(false);
    expect(isTextFont(fontOf(0, Object.fromEntries(Object.keys(letters).map((c) => [c, imageOf('#')]))))).toBe(false);
  });
});

describe('the suggested pictures', () => {
  const font = fontOf(0, {
    A: imageOf(...letterA),
    C: imageOf('.###', '#...', '#...', '#...', '#...', '#...', '.###'),
    a: imageOf('.....', '.....', '.##..', '...#.', '.###.', '#..#.', '.####'),
    i: imageOf('.#.', '...', '.#.', '.#.', '.#.', '.#.', '.#.'),
  });

  it('have the size of the letter, which gets lower to make room', () => {
    const { image, kind } = suggestPicture(font, 'Ä');
    expect(kind).toBe('accent');
    expect(rowsOf(image)).toEqual(['.#.#.', '.....', '.###.', '#...#', '#...#', '#####', '#...#']);
    expect(rowsOf(suggestPicture(font, 'Å').image)).toEqual(['..#..', '.#.#.', '.###.', '#...#', '#...#', '#####', '#...#']);
  });

  it('use the empty rows above a lower case letter', () => {
    expect(rowsOf(suggestPicture(font, 'á').image).slice(2)).toEqual(rowsOf(font.glyph(0x61)).slice(2));
  });

  it('put a cedilla below the letter', () => {
    const rows = rowsOf(suggestPicture(font, 'Ç').image);
    expect(rows.length).toBe(7);
    expect(rows[0]).toBe('.###');
    expect(rows.slice(-3)).toEqual(['.###', '..#.', '.#..']);
  });

  it('replace the dot of an i', () => {
    expect(rowsOf(suggestPicture(font, 'í').image)).toEqual(['..#', '.#.', '.#.', '.#.', '.#.', '.#.', '.#.']);
  });

  it('say so when the font is low, and when there is nothing to suggest', () => {
    const low = fontOf(0, { A: imageOf('.#.', '#.#', '###', '#.#', '#.#') });
    expect(suggestPicture(low, 'Ä').kind).toBe('small');
    expect(suggestPicture(font, 'Æ').kind).toBe('start');
    expect(rowsOf(suggestPicture(font, 'Ж').image)[0]).toBe('#####');
    expect(suggestPicture(font, 'É')).toBeUndefined();
    // Two accents
    expect(suggestPicture(font, 'Ấ').kind).toBe('start');
  });
});

describe('the preview of a text', () => {
  const font = fontOf(0, { A: imageOf('###', '#.#'), B: imageOf('#', '#') });
  const rowOf = ({ pixels }, y) => Array.from(pixels.slice(y * 128, (y + 1) * 128), (pixel) => (pixel ? '#' : '.')).join('');

  it('puts the characters after each other in the middle, with the space of the font', () => {
    const picture = drawText(font, 1, [0x41, 0x42, 0x41]);
    expect(picture).toMatchObject({ width: 9, height: 2, missing: [] });
    expect(rowOf(picture, 15)).toBe(`${'.'.repeat(59)}###.#.###${'.'.repeat(60)}`);
    expect(rowOf(picture, 16)).toBe(`${'.'.repeat(59)}#.#.#.#.#${'.'.repeat(60)}`);
    expect(drawText(font, -1, [0x41, 0x42]).width).toBe(3);
  });

  it('starts a new line at 0x0A, without the code for the font after it', () => {
    expect(drawText(font, 1, [0x41, 0x0a, 0x43, 0x32, 0x42])).toMatchObject({ width: 3, height: 5, missing: [] });
    expect(drawText(font, 1, [0x41, 0x0a, 0x42])).toMatchObject({ width: 3, height: 5 });
  });

  it('tells which characters the font doesn\'t have, and shows a box', () => {
    const picture = drawText(font, 1, [0x41, 0xc5]);
    expect(picture.missing).toEqual([0xc5]);
    expect(picture.width).toBe(9);
    expect(drawText(font, 1, [])).toMatchObject({ width: 0, missing: [] });
  });
});

describe('texts with the characters', () => {
  it('get upper case letters only if the game has them', () => {
    expect(checkText('på ön', new Set('PÅÖN '), true)).toEqual({ text: 'PÅ ÖN', invalid: [] });
    expect(checkText('aß', new Set('Aß'), true)).toEqual({ text: 'Aß', invalid: [] });
    expect(checkText('aé', new Set('Aé'), true)).toEqual({ text: 'Aé', invalid: [] });
  });

  it('can be previewed before they are finished', () => {
    expect(textCodes('A\\xC5\\\\Ł\\x4')).toEqual([0x41, 0xc5, 0x5c, 'Ł', 0x5c, 0x78, 0x34]);
    expect(textCodes('')).toEqual([]);
  });

  it('are found with the characters and with the codes', () => {
    const characters = readCharacters([]);
    const tables = [{ entries: [{ text: 'P\\xC5' }, { text: 'PA' }] }];
    const shown = (text) => showCharacters(text, characters);
    expect(searchStrings(tables, 'på', shown).length).toBe(1);
    expect(searchStrings(tables, '\\xC5', shown).length).toBe(1);
  });
});
