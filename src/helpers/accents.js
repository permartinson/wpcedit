// Suggests the picture of a letter with an accent, made from the letter in
// the same font. It has the height of the letter, since the game doesn't
// draw the part of a higher character that is above the display. A letter
// that has no empty rows at the top is made lower to make room.
import { DmdImage } from 'wpcedit';

// The combining accents of Unicode, as rows of a small and a large mark.
// An empty last row is the space between the mark and the letter. `below`
// is drawn at the bottom of the letter.
const marks = {
    '\u0300': { small: ['#..', '.#.'], large: ['##...', '.##..', '..##.', '.....'] }, // grave
    '\u0301': { small: ['..#', '.#.'], large: ['...##', '..##.', '.##..', '.....'] }, // acute
    '\u0302': { small: ['.#.', '#.#'], large: ['..##..', '.####.', '##..##', '......'] }, // circumflex
    '\u0303': { small: ['.#.#', '#.#.'], large: ['.##..#', '#..##.', '......'] }, // tilde
    '\u0308': { small: ['#.#', '...'], large: ['##..##', '##..##', '......'] }, // dots
    '\u030a': { small: ['.#.', '#.#'], large: ['.##.', '#..#', '#..#', '.##.'] }, // ring
    '\u030c': { small: ['#.#', '.#.'], large: ['##..##', '.####.', '..##..', '......'] }, // caron
    '\u0327': { below: true, small: ['.#', '#.'], large: ['.##.', '..##', '###.'] }, // cedilla
};

const largeFrom = 12;
// Below this height the letter with an accent is hard to read
const readableFrom = 7;

// Letters that aren't a letter with an accent: the picture of another
// letter to start drawing from
const similar = { 'Ø': 'O', 'ø': 'o', 'Æ': 'A', 'æ': 'a', 'Œ': 'O', 'œ': 'o', 'ß': 'B', 'Ł': 'L', 'ł': 'l', 'Đ': 'D', 'đ': 'd', 'Ð': 'D', 'ð': 'd', 'Þ': 'P', 'þ': 'p', 'ı': 'i', '¿': '?', '¡': '!' };

const rowsOf = (image) => {
    const pixels = image.toPixels(0);
    return Array.from({ length: image.height }, (_, y) => Array.from(pixels.slice(y * image.width, (y + 1) * image.width)));
};
const imageOf = (rows) => DmdImage.fromPixels(rows[0].length, rows.length, rows.flat());
const isEmpty = (row) => row.every((pixel) => pixel === 0);
const isSame = (a, b) => a.every((pixel, x) => pixel === b[x]);

// The first and the last column that is lit
function litColumns(rows) {
    const lit = rows[0].map((_, x) => rows.some((row) => row[x]));
    return { left: lit.indexOf(true), right: lit.lastIndexOf(true) };
}

// Without the dot of i and j: what is above the first empty row after it
function withoutDot(rows) {
    const top = rows.findIndex((row) => !isEmpty(row));
    const gap = rows.findIndex((row, y) => y > top && isEmpty(row));
    return gap > 0 && gap <= rows.length / 2 ? rows.map((row, y) => (y < gap ? row.map(() => 0) : row)) : rows;
}

// Takes away rows that are the same as the one above, the lowest first, and
// then rows from the middle
function makeLower(rows, count) {
    const lower = [...rows];
    for (let n = 0; n < count; n++) {
        let y = lower.length - 1;
        while (y > 0 && !isSame(lower[y], lower[y - 1])) {
            y--;
        }
        lower.splice(y > 0 ? y : lower.length >> 1, 1);
    }
    return lower;
}

// The mark as rows of the width, over the middle of what is lit in the
// letter. A mark with a middle that can't be there gets it one pixel wider.
function placeMark(mark, width, { left, right }) {
    let pixels = mark.map((row) => Array.from(row, (c) => (c === '#' ? 1 : 0)));
    const isSymmetric = pixels.every((row) => isSame(row, [...row].reverse()));
    const isEven = (right - left + 1 - pixels[0].length) % 2 === 0;
    if (isSymmetric && !isEven && pixels.every((row) => row[row.length >> 1] === 0) && pixels[0].length < width) {
        pixels = pixels.map((row) => [...row.slice(0, row.length >> 1), 0, ...row.slice(row.length >> 1)]);
    }
    const start = Math.min(Math.max(0, left + ((right - left + 1 - pixels[0].length) >> 1)), width - pixels[0].length);
    return pixels.map((row) => Array.from({ length: width }, (_, x) => row[x - start] ?? 0));
}

// Makes the letter at least as wide as the mark, with the letter in the middle
function widen(rows, width) {
    const extra = Math.max(0, width - rows[0].length);
    const before = extra >> 1;
    return rows.map((row) => [...Array(before).fill(0), ...row, ...Array(extra - before).fill(0)]);
}

function drawAbove(letter, mark) {
    const rows = withoutDot(letter);
    const columns = litColumns(rows);
    const drawn = placeMark(mark, rows[0].length, columns);
    const top = rows.findIndex((row) => !isEmpty(row));
    const lower = makeLower(rows.slice(top), Math.max(0, drawn.length - top));
    const empty = Array.from({ length: Math.max(0, top - drawn.length) }, () => rows[0].map(() => 0));
    return [...empty, ...drawn, ...lower];
}

function drawBelow(letter, mark) {
    const columns = litColumns(letter);
    const drawn = placeMark(mark, letter[0].length, columns);
    const bottom = letter.findLastIndex((row) => !isEmpty(row));
    const free = letter.length - 1 - bottom;
    const lower = makeLower(letter.slice(0, bottom + 1), Math.max(0, drawn.length - free));
    const empty = Array.from({ length: Math.max(0, free - drawn.length) }, () => letter[0].map(() => 0));
    return [...lower, ...drawn, ...empty];
}

// An empty box, for a character that nothing in the font is like
function box(font) {
    const model = font.glyph(0x4d) ?? font.glyph(0x41);
    const rows = Array.from({ length: model.height }, (_, y) => Array.from({ length: model.width }, (_, x) =>
        (y === 0 || x === 0 || y === model.height - 1 || x === model.width - 1 ? 1 : 0)));
    return imageOf(rows);
}

// The picture for a character in a font: { image, kind }, or undefined if
// the font doesn't have the letter that it is made from.
//   'accent': the letter with its accent
//   'small': the same, but the font is so low that it is hard to read
//   'start': something to draw from, since there is no suggestion
function suggestPicture(font, character) {
    const [base, accent, ...more] = character.normalize('NFD');
    const mark = marks[accent];
    const model = base.length === 1 && base <= '~' ? base : similar[character];
    if (!model) {
        return { image: box(font), kind: 'start' };
    }
    const letter = font.glyph(model.charCodeAt(0));
    if (!letter || letter.planes.length !== 1 || letter.planes[0].every((byte) => byte === 0)) {
        return undefined;
    }
    if (!mark || more.length > 0) {
        return { image: DmdImage.fromPixels(letter.width, letter.height, letter.toPixels(0)), kind: 'start' };
    }
    const size = letter.height >= largeFrom ? mark.large : mark.small;
    const rows = widen(rowsOf(letter), size[0].length);
    const drawn = mark.below ? drawBelow(rows, size) : drawAbove(rows, size);
    return { image: imageOf(drawn), kind: letter.height < readableFrom ? 'small' : 'accent' };
}

export { suggestPicture };
