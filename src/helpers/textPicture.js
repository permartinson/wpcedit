// Draws a text with the characters of a font, as the game does: from left
// to right with the space of the font between them, and from the top.

// A dotted box for a character that the font doesn't have. The game shows
// the font's first character there, which usually is a space.
const missingWidth = 5;

function boxPixels(height) {
    return Uint8Array.from({ length: missingWidth * height }, (_, i) => {
        const x = i % missingWidth;
        const y = Math.floor(i / missingWidth);
        const isEdge = x === 0 || x === missingWidth - 1 || y === 0 || y === height - 1;
        return isEdge && (x + y) % 2 === 0 ? 1 : 0;
    });
}

// Puts pictures ({ width, height, pixels }) after each other
function drawRow(pictures, spacing) {
    const width = pictures.reduce((sum, picture) => sum + picture.width + spacing, 0) - (pictures.length > 0 ? spacing : 0);
    const height = Math.max(0, ...pictures.map((picture) => picture.height));
    const row = { width: Math.max(0, width), height, pixels: new Uint8Array(Math.max(0, width) * height) };
    let left = 0;
    for (const picture of pictures) {
        picture.pixels.forEach((pixel, i) => {
            const x = left + i % picture.width;
            if (pixel && x < row.width) {
                row.pixels[Math.floor(i / picture.width) * row.width + x] = 1;
            }
        });
        left += picture.width + spacing;
    }
    return row;
}

// The lines of a text (textCodes() in strings.js). 0x0A starts a new line, and can have a
// letter and a digit after it that tell the game which font to use.
function linesOf(bytes) {
    const lines = [[]];
    for (let i = 0; i < bytes.length; i++) {
        if (bytes[i] !== 0x0a) {
            lines[lines.length - 1].push(bytes[i]);
            continue;
        }
        lines.push([]);
        const hasFont = /^[A-Z][0-9]$/.test(String.fromCharCode(...bytes.slice(i + 1, i + 3)));
        i += hasFont ? 2 : 0;
    }
    return lines;
}

// The text in the middle of the display, 128 x 32 pixels with one value
// each. Returns { pixels, width, height, missing }: the size that the text
// needs, and the codes that the font has no character for.
function drawText(font, spacing, bytes) {
    const missing = new Set();
    const height = font.glyph(0x41)?.height ?? 7;
    const rows = linesOf(bytes).map((line) => drawRow(line.map((code) => {
        const image = font.glyph(code);
        if (image) {
            return { width: image.width, height: image.height, pixels: image.toPixels(0) };
        }
        missing.add(code);
        return { width: missingWidth, height, pixels: boxPixels(height) };
    }), spacing));
    const total = rows.reduce((sum, row) => sum + Math.max(row.height, height), 0) + rows.length - 1;
    const pixels = new Uint8Array(128 * 32);
    let top = Math.max(0, (32 - total) >> 1);
    for (const row of rows) {
        const left = Math.max(0, (128 - row.width) >> 1);
        row.pixels.forEach((pixel, i) => {
            const x = left + i % row.width;
            const y = top + Math.floor(i / row.width);
            if (pixel && x < 128 && y < 32) {
                pixels[y * 128 + x] = 1;
            }
        });
        top += Math.max(row.height, height) + 1;
    }
    return { pixels, width: Math.max(...rows.map((row) => row.width)), height: total, missing: [...missing] };
}

export { drawRow, drawText };
