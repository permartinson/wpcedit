// Helpers for the strings view: names of languages and tables, the
// game's string numbers, and the text split into plain text and codes.
import { toHex } from './formatting.js';

// The games keep their languages in this order. A fourth language is
// not the same in every game, so it only gets a number.
const languageNames = ['English', 'German', 'French'];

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

// "Game", "Game group 3", "Menu", "List 2", "Text in the code"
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

// The text split into plain parts and \xNN codes, so the codes can be
// shown dimmed: [{ text: 'CREDITS', code: false }, { text: '\x0A', code: true }]
function textParts(text) {
    const parts = [];
    for (const part of text.split(/(\\x[0-9A-Fa-f]{2})/)) {
        if (part !== '') {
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

export { languageName, tableName, tableKey, stringNumber, textParts, searchStrings };
