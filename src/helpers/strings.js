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
// [{ table, entry }]. Upper and lower case are the same.
function searchStrings(tables, query) {
    const needle = query.trim().toUpperCase();
    const hits = [];
    if (needle === '') {
        return hits;
    }
    for (const table of tables) {
        for (const entry of table.entries) {
            if (entry.text.toUpperCase().includes(needle)) {
                hits.push({ table, entry });
            }
        }
    }
    return hits;
}

export { languageName, tableName, tableHeading, tableKey, stringNumber, textParts, searchStrings };
