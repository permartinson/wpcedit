// Helpers for the strings view: names of languages and tables, the
// game's string numbers, and the text split into plain text and codes.
import { toHex } from './formatting.js';

// The games keep their languages in this order: checked in the 40 tested
// ROMs with the day names in the menu and words in the game's texts. In
// the 28 with four languages the fourth is Spanish, though its menu is
// usually not translated.
const languageNames = ['English', 'German', 'French', 'Spanish'];

function languageName(language) {
    return languageNames[language] ?? `Language ${language + 1}`;
}

const sourceNames = {
    game: 'Game',
    menu: 'Menu',
    diag: 'Diagnostics',
    list: 'List',
    code: 'Text in the code',
};

// "Game", "Game group 3", "Menu", "List 2", "Text in the code": which
// way the game's code reaches the table, not what kind of text it holds
function tableName(table) {
    const name = sourceNames[table.source] ?? table.source;
    if (table.source === 'code') {
        return name;
    }
    if (table.source === 'list' || table.group > 0) {
        return `${name} ${table.source === 'list' ? '' : 'group '}${table.group}`;
    }
    return name;
}

// The heading of a table in the list: "Table 3", numbered in the order
// the tables come in, or "Text in the code" for text that has no table
function tableHeading(table, number) {
    return table.source === 'code' ? sourceNames.code : `Table ${number}`;
}

// A short key for a table, the same for every language
function tableKey(table) {
    return `${table.source}/${table.group}`;
}

// The number a string is known by: the game's own string number for
// the lookup function's main tables (0x000F, 0x8001, 0xC010), the
// address for text in the code, and the index for the other tables.
function stringNumber(table, entry) {
    if (table.group === 0) {
        if (table.source === 'game') {
            return toHex(entry.index, 4);
        }
        if (table.source === 'menu') {
            return toHex(0x8000 + entry.index, 4);
        }
        if (table.source === 'diag') {
            return toHex(0xc000 + entry.index, 4);
        }
    }
    if (table.source === 'code') {
        return toHex(entry.address, 5);
    }
    return String(entry.index);
}

// The text split into plain parts and codes, so the codes can be shown
// dimmed: [{ text: 'CREDITS', code: false }, { text: '\x0A', code: true }].
// The codes are \xNN and the backslash, which the export writes as \\
// and the games use as a thin comma ("500\,000"). It is shown as one \.
function textParts(text) {
    const parts = [];
    for (const part of text.split(/(\\x[0-9A-Fa-f]{2}|\\\\)/)) {
        if (part === '\\\\') {
            parts.push({ text: '\\', code: true });
        } else if (part !== '') {
            parts.push({ text: part, code: /^\\x/.test(part) });
        }
    }
    return parts;
}

// The strings of the tables whose text contains the search text, as
// [{ table, entry }]. Upper and lower case are the same. `shownText` gives
// the text as the list shows it (Å), and the codes (\xC5) are found too.
function searchStrings(tables, query, shownText = (text) => text) {
    const needle = query.trim().normalize('NFC').toUpperCase();
    const hits = [];
    if (needle === '') {
        return hits;
    }
    for (const table of tables) {
        for (const entry of table.entries) {
            if ([entry.text, shownText(entry.text)].some((text) => text.toUpperCase().includes(needle))) {
                hits.push({ table, entry });
            }
        }
    }
    return hits;
}

// The number of bytes the text becomes (\xNN and \\ are one byte
// each), or null if it has an escape that isn't finished
function textByteLength(text) {
    let length = 0;
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '\\') {
            if (text[i + 1] === '\\') {
                i++;
            } else if (text[i + 1] === 'x' && /^[0-9A-F]{2}$/i.test(text.slice(i + 2, i + 4))) {
                i += 3;
            } else {
                return null;
            }
        }
        length++;
    }
    return length;
}

// The bytes of a text that may not be finished, for the preview. A character
// without a code is left as it is: '\x41Ł' gives [0x41, 'Ł'].
function textCodes(text) {
    return (text.match(/\\x[0-9A-Fa-f]{2}|\\\\|[^]/g) ?? []).map((part) => {
        if (part.length > 1) {
            return part === '\\\\' ? 0x5c : parseInt(part.slice(2), 16);
        }
        return part <= '~' ? part.charCodeAt(0) : part;
    });
}

// Whether a text has lower case letters, apart from the codes: \xNN, and
// the game's own codes such as %d or %SL3KU, which are often lower case.
// Almost every game has a few texts in lower case (often in a smaller
// font), so this is decided text by text.
function hasLowerCase(text) {
    return /[a-z]/.test(text.replace(/\\x[0-9A-Fa-f]{2}/g, ' ').replace(/%[A-Za-z0-9]+/g, ' '));
}

// Checks a text that is typed or pasted against the characters the game's
// own strings use. With upperCase, lower case letters become upper case,
// apart from the game's codes after % (%d stays %d). Codes (\xNN and \\)
// are kept. Returns { text, invalid }: the text, and the characters in it
// the game can't show (a lone backslash too), which are left in the text
// so that nothing the user wrote disappears. With no characters known,
// every character from 0x20 to 0x7E is allowed.
function checkText(text, characters, upperCase = false) {
    const allowed = characters.size > 0
        ? characters
        : new Set(Array.from({ length: 0x5f }, (_, i) => String.fromCharCode(0x20 + i)));
    let checked = '';
    const invalid = [];
    let inCode = false;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === '\\') {
            inCode = false;
            const rest = text.slice(i + 1);
            const code = /^[xX]([0-9A-Fa-f]{0,2})/.exec(rest);
            if (rest.startsWith('\\')) {
                checked += '\\\\';
                i++;
            } else if (code) {
                checked += '\\x' + code[1].toUpperCase();
                i += code[0].length;
            } else {
                checked += c;
                if (rest !== '') {
                    invalid.push(c);
                }
            }
            continue;
        }
        // A % code runs to the first character that isn't a letter or digit
        inCode = c === '%' || (inCode && /[A-Za-z0-9]/.test(c));
        let shown = upperCase && !inCode ? c.toUpperCase() : c;
        // The font may have å but not Å, and ß becomes two letters
        if (c > '~' && !allowed.has(shown) && allowed.has(c)) {
            shown = c;
        }
        checked += shown;
        if (!allowed.has(shown)) {
            invalid.push(shown);
        }
    }
    return { text: checked, invalid: [...new Set(invalid)] };
}

export { languageName, tableName, tableHeading, tableKey, stringNumber, textParts, searchStrings, textByteLength, textCodes, checkText, hasLowerCase };
