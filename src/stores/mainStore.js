import { defineStore } from 'pinia';
import { WPCEdit, DmdImage } from 'wpcedit';
import { useStorage } from '@vueuse/core';
import { set, get } from "./idb.js";
import { pad, toHex } from "../helpers/formatting.js";
import { writeBmp, mirrorBits, saveDataAsFile } from "../helpers/export.js";

// The loaded ROM (a Rom from WPCEdit.load). It is kept outside the store's
// state, so that Vue does not make the decoded data reactive.
let rom = null;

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
        getRomFromCache() {
            const cachedFileName = this.fileName;
            get('currentRomData').then(
                (value) => {
                    if (value != null) {
                        this.loadRom(value,cachedFileName);
                    }
                }
            );
        },
        loadRom(data,name) {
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
            this.spriteTableMap = rom.fonts.map((font) => font.indices);
            this.storedChecksum = pad(rom.checksum.stored.toString(16),4).toUpperCase();
            this.calculatedChecksum = pad(rom.checksum.calculated.toString(16),4).toUpperCase();
            this.fixupBytes = pad(rom.checksum.delta.toString(16),4).toUpperCase();
            this.versionByte = pad((rom.checksum.stored & 0xFF).toString(16),2).toString(16);
            this.checksumIsValid = rom.checksum.isValid;
            this.maxFullFrameIndex = rom.fullFrames.count;
            this.stringLanguages = rom.strings.languages;
            if(this.stringLanguage >= this.stringLanguages) {
                this.stringLanguage = 0;
            }
            return { error: false, msg: '' };
        },
        unloadRom() {
            rom = null;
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
        updateChecksum(version) {
            const status = rom.checksum.update(version);
            if(status == 1) { // it it went well, reload with the updated rom
                this.loadRom(rom.toBytes(),this.fileName);
                this.romIsAltered = true; // the rom is now altered
            }
            return status;
        },
        disableChecksum() {
            const status = rom.checksum.disable();
            if(status == 1) { // it it went well, reload with the updated rom
                this.loadRom(rom.toBytes(),this.fileName);
                this.romIsAltered = true; // the rom is now altered
            }
            return status;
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
        downloadRom() {
            const nameWithoutExtension = this.fileName.replace(/\.[^/.]+$/, "");
            const extension = "rom";
            const date = new Date();
            // quite a long file name, but it's nice to have something unique:
            const suffix = "_"+date.getFullYear()+""+pad(date.getMonth()+1,2)+""+pad(date.getDate(),2)+""+pad(date.getHours(),2)+""+pad(date.getMinutes(),2)+"_cs"+this.storedChecksum;
            const fileName = nameWithoutExtension + suffix + "." + extension;

            saveDataAsFile(this.currentRomData,fileName,'application/octet-stream');
        }
    },
    persist: {
        storage: localStorage
    },
})