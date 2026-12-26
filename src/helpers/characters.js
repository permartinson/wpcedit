// The characters of a game: which code (0x80-0xFF) each character that
// isn't in ASCII has. The texts are written with the characters in the app
// (Å), and with the codes in the ROM and in the changes (\xC5).
//
// The ROM doesn't say what a character is. Checked in 59 ROMs: the texts of
// some games have letters in Latin-1, though their fonts don't, and Bram
// Stoker's Dracula has fonts with the letters of code page 437 (the one of
// DOS), which its French texts use. Some of the other games use codes from
// code page 437 for ¡ and ¢.

const firstCode = 0x80;

// 0x80-0xAF in code page 437. After them come lines and symbols, and ß.
const codePage437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»';

// The codes that both kinds of games have from code page 437
const always = new Map([[0x9b, '¢'], [0xad, '¡']]);

function latin1() {
    const map = new Map();
    for (let code = 0xa1; code <= 0xff; code++) {
        map.set(code, always.get(code) ?? String.fromCharCode(code));
    }
    return map.set(0x9b, '¢');
}

function dos() {
    return new Map([...codePage437].map((character, i) => [firstCode + i, character])).set(0xe1, 'ß');
}

const isLit = (image) => image.planes.some((plane) => plane.some((byte) => byte !== 0));

// Whether a table of the ROM is a font for texts: it has at least 24 of the
// letters A-Z, all different and in one plane. Others are digits and sprites.
function isTextFont(font) {
    const pictures = new Set();
    for (let code = 0x41; code <= 0x5a; code++) {
        const image = font.glyph(code);
        if (image && image.planes.length === 1 && isLit(image)) {
            pictures.add(`${image.width}:${image.planes[0].join()}`);
        }
    }
    return pictures.size >= 24;
}

// The characters of a ROM. `fonts` are its text fonts, and `own` the
// characters that the user has added outside the game's own codes, as
// [code, character].
//   nameOf: code to character
//   codesOf: character to its codes, the one that most fonts have first
//   fontsWith: code to the indices of the text fonts that have a picture for it
function readCharacters(fonts, own = []) {
    const fontsWith = new Map();
    for (const font of fonts) {
        for (const code of font.indices.filter((code) => code >= firstCode)) {
            fontsWith.set(code, [...(fontsWith.get(code) ?? []), font.index]);
        }
    }
    // Dracula has nearly all the letters at 0x80-0x9A, and á, í, ó and ú at
    // 0xA0-0xA3. The other games have none of them.
    const dosLetters = [...fontsWith.keys()].filter((code) => code <= 0x9a).length;
    const usesCodePage437 = dosLetters >= 20 && [0xa1, 0xa2, 0xa3].every((code) => fontsWith.has(code));
    const nameOf = usesCodePage437 ? dos() : latin1();
    const taken = new Set(nameOf.values());
    for (const [code, character] of own) {
        if (fontsWith.has(code) && !nameOf.has(code) && !taken.has(character)) {
            nameOf.set(code, character);
        }
    }
    const codesOf = new Map();
    for (const [code, character] of nameOf) {
        codesOf.set(character, [...(codesOf.get(character) ?? []), code]);
    }
    // ¡ has 0xA1 too in Latin-1
    if (!usesCodePage437) {
        codesOf.set('\u00a1', [0xad, 0xa1]);
    }
    const count = (code) => fontsWith.get(code)?.length ?? 0;
    for (const codes of codesOf.values()) {
        codes.sort((a, b) => count(b) - count(a));
    }
    return { nameOf, codesOf, fontsWith };
}

const isAscii = (character) => character >= ' ' && character <= '~';

// The code of a character, or undefined if the game has none for it
function codeOf(character, characters) {
    return isAscii(character) ? character.charCodeAt(0) : characters.codesOf.get(character)?.[0];
}

// The codes that new characters get, as a Map: the one the character has,
// or else the first that is free in every font. Those that there is no code
// left for are not in the Map.
function codesForNew(list, characters) {
    const codes = new Map();
    const used = new Set([...characters.nameOf.keys(), ...characters.fontsWith.keys()]);
    for (const character of list) {
        let code = codeOf(character, characters);
        if (code === undefined) {
            code = Array.from({ length: 0x100 - firstCode }, (_, i) => firstCode + i).find((free) => !used.has(free));
        }
        if (code !== undefined) {
            used.add(code);
            codes.set(character, code);
        }
    }
    return codes;
}

// A text of the library, with \xNN shown as the character it is. A code is
// left as it is if the character would be written with another code, so that
// the text is the same after writeCodes().
function showCharacters(text, characters) {
    return text.replace(/\\\\|\\x([89A-Fa-f][0-9A-Fa-f])/g, (part, hex) => {
        const code = parseInt(hex ?? '', 16);
        const character = characters.nameOf.get(code);
        return character !== undefined && codeOf(character, characters) === code ? character : part;
    });
}

// The other way: characters outside ASCII as \xNN. Those that the game has
// no code for are left as they are.
function writeCodes(text, characters) {
    return Array.from(text.normalize('NFC'), (character) => {
        const code = isAscii(character) ? undefined : codeOf(character, characters);
        return code === undefined ? character : `\\x${code.toString(16).toUpperCase()}`;
    }).join('');
}

// The characters outside ASCII that at least one text font can show
function shownCharacters(characters) {
    return [...characters.codesOf].filter(([, codes]) => characters.fontsWith.has(codes[0])).map(([character]) => character);
}

// What the user wants to add: every character once. ASCII, spaces, and what
// isn't one character of its own, is left out.
function parseCharacters(text) {
    return [...new Set(text.normalize('NFC'))].filter((character) =>
        character > '~' && character.length === 1 && !/\p{M}|\p{C}|\p{Z}/u.test(character));
}

export { codeOf, codesForNew, isTextFont, parseCharacters, readCharacters, showCharacters, shownCharacters, writeCodes };
