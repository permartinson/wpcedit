import { defineStore } from 'pinia';
import { WPCEdit, DmdImage } from 'wpcedit';
import { useStorage } from '@vueuse/core';
import { set, get } from "./idb.js";
import { pad, toHex } from "../helpers/formatting.js";
import { writeBmp, mirrorBits, saveDataAsFile } from "../helpers/export.js";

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

// The characters the game's own strings use (0x20-0x7E), as the ROM was
// loaded, and whether it has lower case letters
let romCharacters = new Set();

function applyChange(change) {
    const entry = findString(change.key);
    if (change.type === 'edit') {
        rom.strings.edit(entry, change.text);
    } else if (change.type === 'add') {
        // `also`: other strings that move to the new text with this one
        const also = change.also ?? [];
        also.forEach(findString); // all must exist before anything changes
        const address = rom.strings.add(change.text, Math.floor(entry.address / 0x4000));
        rom.strings.move(entry, address);
        for (const other of also) {
            rom.strings.move(findString(other), address);
        }
    } else if (change.type === 'move') {
        rom.strings.move(entry, findString(change.to).address);
    } else {
        throw new Error(`Unknown change ${change.type}.`);
    }
}

// The version byte of a checksum in hex, the way rom.checksum.update()
// reads its version (12 is 0x12), so that the version stays the same.
const versionOf = (checksum) => (checksum.stored & 0xFF).toString(16);

// A copy of the working ROM with a checksum action done: 'update' (with a
// version), 'disable' or 'leave'. The working copy itself is never changed
// by the checksum, so that the library still knows what has changed.
function withChecksum(action, version) {
    const copy = WPCEdit.load(rom.toBytes());
    let status = 0;
    if (action === 'update') {
        status = copy.checksum.update(version ?? versionOf(rom.checksum));
    } else if (action === 'disable') {
        status = copy.checksum.disable();
    }
    return { copy, status };
}

const checksumText = (value) => pad(value.toString(16),4).toUpperCase();

// An empty full frame, returned when an image or sprite can't be decoded,
// so the views always get an image (like the old API, which gave an empty
// 128 x 32 plane)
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
            versionByte: '',
            fixupBytes: '',
            checksumIsValid: false,
            stringLanguages: 0,
            stringLanguage: 0,
            exportOption: 0,
            // The string changes, in order (see applyChange above). Saved
            // in IndexedDB with the original ROM.
            changes: [],
            // What the checksum view has asked for: null, { action: 'update',
            // version } or { action: 'disable' }. Done on a copy when the
            // ROM is saved.
            checksumChoice: null,
            // Counts up every time the working copy changes, so that views
            // can read the strings again.
            romRevision: 0,
            warnings: useStorage('warnings',  {
                load: 0,
                unload: 0,
                save: 0
            }),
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
            const value = await get('currentRomData');
            if (value != null) {
                const edits = await get('romEdits');
                this.loadRom(value, cachedFileName, edits ?? null);
            }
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
            this.changes = [];
            this.checksumChoice = edits?.checksumChoice ?? null;
            const failed = this.replay(edits?.changes ?? []);
            if (failed > 0) {
                console.warn(`${failed} changes could not be made again.`);
            }
            this.spriteTableMap = rom.fonts.map((font) => font.indices);
            this.maxFullFrameIndex = rom.fullFrames.count;
            this.stringLanguages = rom.strings.languages;
            if(this.stringLanguage >= this.stringLanguages) {
                this.stringLanguage = 0;
            }
            this.afterChange();
            return { error: false, msg: '' };
        },
        // Makes the changes on the working copy, in order, and keeps those
        // that worked. Returns the number that failed.
        replay(changes) {
            let failed = 0;
            for (const change of changes) {
                try {
                    applyChange(change);
                    this.changes.push(change);
                } catch (error) {
                    console.warn(error.message);
                    failed++;
                }
            }
            return failed;
        },
        // Updates what the views show after the working copy or the
        // checksum choice has changed, and saves the changes in the cache.
        afterChange() {
            const { copy } = this.checksumChoice
                ? withChecksum(this.checksumChoice.action, this.checksumChoice.version)
                : { copy: rom };
            // The checksum view shows the checksum the saved ROM will have
            this.storedChecksum = checksumText(copy.checksum.stored);
            this.calculatedChecksum = checksumText(copy.checksum.calculated);
            this.fixupBytes = checksumText(copy.checksum.delta);
            this.versionByte = pad((copy.checksum.stored & 0xFF).toString(16),2);
            this.checksumIsValid = copy.checksum.isValid;
            this.romIsAltered = this.changes.length > 0 || this.checksumChoice !== null;
            this.romRevision++;
            set('romEdits', JSON.parse(JSON.stringify({ changes: this.changes, checksumChoice: this.checksumChoice })));
        },
        // Runs one change and adds it to the list. Returns { error, msg }.
        change(change) {
            if (!rom) {
                return { error: true, msg: 'No ROM is loaded.' };
            }
            try {
                applyChange(change);
            } catch (error) {
                // A change of several steps may have done some of them:
                // build the working copy again from the list
                if (rom.isModified) {
                    const changes = this.changes;
                    rom.revert();
                    this.changes = [];
                    this.replay(changes);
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
        // The characters the game's strings use, for the edit dialog
        stringCharacters() {
            return new Set(romCharacters);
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
            for (const change of this.changes) {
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
        unloadRom() {
            rom = null;
            pointerByKey = new Map();
            keyByPointer = new Map();
            this.changes = [];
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
            this.versionByte = 0;
            this.fixupBytes = 0;
            this.checksumIsValid = false;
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
        // The checksum view: chooses to update the checksum to a version when
        // the ROM is saved. Returns 1 if the checksum will change, 0 if it is
        // already right and -1 if no checksum was found. The working copy is
        // not changed; the save dialog suggests this choice.
        updateChecksum(version) {
            const { status } = withChecksum('update', version);
            if(status == 1) {
                this.checksumChoice = { action: 'update', version };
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
            const version = action === 'update' && this.checksumChoice?.action === 'update' ? this.checksumChoice.version : undefined;
            const { copy } = withChecksum(action, version);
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
        setStringLanguage(language) {
            this.stringLanguage = language;
        },
        // Downloads all string tables as JSON (rom.strings.toJSON() in the library)
        exportStrings() {
            if(!rom) {
                return;
            }
            const nameWithoutExtension = this.fileName.replace(/\.[^/.]+$/, "");
            saveDataAsFile(JSON.stringify(rom.strings, null, 1), nameWithoutExtension + "-strings.json", 'application/json');
        },
        resetWarnings() {
            this.warnings.load = 0;
            this.warnings.unload = 0;
            this.warnings.save = 0;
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
        // Saves the ROM as a file, with the checksum action ('update',
        // 'disable' or 'leave') done on a copy, so that the working copy is
        // never changed by it.
        downloadRom(action = this.suggestedChecksumAction()) {
            if (!rom) {
                return;
            }
            const version = action === 'update' && this.checksumChoice?.action === 'update' ? this.checksumChoice.version : undefined;
            const { copy } = withChecksum(action, version);
            const nameWithoutExtension = this.fileName.replace(/\.[^/.]+$/, "");
            const extension = "rom";
            const date = new Date();
            // quite a long file name, but it's nice to have something unique:
            const suffix = "_"+date.getFullYear()+""+pad(date.getMonth()+1,2)+""+pad(date.getDate(),2)+""+pad(date.getHours(),2)+""+pad(date.getMinutes(),2)+"_cs"+checksumText(copy.checksum.stored);
            const fileName = nameWithoutExtension + suffix + "." + extension;

            saveDataAsFile(copy.toBytes(),fileName,'application/octet-stream');
        }
    },
    persist: {
        storage: localStorage
    },
})