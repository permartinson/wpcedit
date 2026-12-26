/**
 * New characters in the fonts of every ROM (phase 20), shared by the test
 * files charactersRoms1-4.test.js. Each file takes every fourth ROM, so that
 * Vitest runs the parts at the same time.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { WPCEdit } from 'wpcedit';
import { useMainStore } from '../src/stores/mainStore.js';
import { saveDataAsFile } from '../src/helpers/export.js';
import { writeAseprite } from '../src/helpers/aseprite.js';
import { expectSameBytes } from './sameBytes.js';
import { romFolder, romFiles, romFilesOfPart, readRom } from './romFiles.js';

const PARTS = 4;

function saved(store) {
  saveDataAsFile.mockClear();
  store.downloadRom('update');
  return saveDataAsFile.mock.calls[0][0];
}

/** The tests of every ROM whose place in romFiles falls in this part (1-4). */
export function describeCharactersOfRoms(part) {
  describe(`new characters in every ROM, part ${part} of ${PARTS}`, () => {
    if (romFiles.length === 0) {
      it.skip(`no ROM files found in ${romFolder}`, () => {});
      return;
    }
    const names = romFilesOfPart(part, PARTS);
    if (names.length === 0) {
      it.skip('no ROM files for this part', () => {});
      return;
    }

    describe.each(names)('%s', (name) => {
      let store;
      let before;
      beforeAll(() => {
        localStorage.clear();
        setActivePinia(createPinia());
        store = useMainStore();
        expect(store.loadRom(readRom(name), name).error).toBeFalsy();
        before = WPCEdit.load(readRom(name));
      });

      it('shows every text so that it can be written back', () => {
        for (const table of before.strings.tables()) {
          for (const { text } of table.entries) {
            expect(store.codedText(store.shownText(text))).toBe(text);
          }
        }
      });

      it('changes nothing when the strings are imported as they were exported', async () => {
        const report = await store.prepareImport(JSON.parse(JSON.stringify(await store.stringsJSON())));
        expect(report).toMatchObject({ otherRom: false, errors: [], changes: [] });
      }, 60_000);

      it('adds Å, Ä, Ö and Ł to the fonts that have room, and takes them back', async () => {
        const plan = await store.planNewCharacters('ÅÄÖŁ');
        if (store.textFonts().length === 0) {
          // The oldest games have a display with letters instead of dots
          expect(plan.rows).toEqual([]);
          expect(store.addCharacters(plan).error).toBe(true);
          return;
        }
        expect(plan.withoutCode).toEqual([]);
        // Planning changes nothing
        expect(store.changes).toEqual([]);
        const rows = plan.rows.filter((row) => row.willAdd);
        for (const row of plan.rows.filter((row) => !row.willAdd)) {
          expect(row.problem !== '' || row.pictures.length === 0, `table ${row.font}`).toBe(true);
        }
        const result = store.addCharacters(plan);
        if (rows.length === 0) {
          expect(result.error).toBe(true);
          return;
        }
        expect(result).toEqual({ error: false, msg: '' });
        expect(store.changes.length).toBe(1);

        // Every font that got them has them, also where the ROM has the
        // same font twice, and shows the old characters as before
        for (const row of rows) {
          for (const table of row.tables) {
            const codes = row.pictures.map(({ code }) => code);
            expect(store.spriteTableMap[table]).toEqual([...before.fonts[table].indices, ...codes].sort((a, b) => a - b));
            for (const { code, image } of row.pictures) {
              const { width, height, planes } = store.getSpriteAt(table, code);
              expect({ width, height, plane: [...planes[0]] }).toEqual({ width: image.width, height: image.height, plane: [...image.planes[0]] });
              expect(store.changedGlyphs().has(`${table}:${code}`)).toBe(true);
            }
            for (const code of before.fonts[table].indices) {
              expect([...store.getSpriteAt(table, code).planes[0]]).toEqual([...before.fonts[table].glyph(code).planes[0]]);
            }
          }
        }

        // An export to Aseprite has them, and importing it changes nothing
        const font = rows[0].font;
        const sprite = await store.asepriteFont(font);
        const places = sprite.userData.properties.glyphs;
        expect(places.map(({ glyph }) => glyph)).toEqual(store.spriteTableMap[font]);
        const report = await store.prepareAsepriteImport(await writeAseprite(sprite));
        expect(report).toMatchObject({ errors: [], changes: [] });

        // A new character that is drawn again in Aseprite
        const { code } = rows[0].pictures[0];
        const place = places.find(({ glyph }) => glyph === code);
        const cel = sprite.frames[0].cels.find((c) => c.layer === 0 && c.linkedFrame === undefined);
        const pixel = (place.y - cel.y) * cel.width + (place.x - cel.x);
        cel.pixels[pixel] = cel.pixels[pixel] === 1 ? 2 : 1;
        const drawn = await store.prepareAsepriteImport(await writeAseprite(sprite));
        expect(drawn.errors).toEqual([]);
        expect((await store.importStrings(drawn)).error).toBe(false);
        expect(store.getSpriteAt(font, code).toPixels(0)[0]).toBe(1 - rows[0].pictures[0].image.toPixels(0)[0]);
        store.undo();

        // A text with them is written, exported and imported
        // It fits in its place, and isn't shared: there may be no room left
        // for another one in its page
        const entry = store.getStringTables(0).flatMap((table) => table.entries).find((candidate) => candidate.maxLength >= 4 && store.stringUsages(store.stringKey(candidate)).length === 0);
        const key = store.stringKey(entry);
        const text = entry.text;
        const json = JSON.parse(JSON.stringify(await store.stringsJSON()));
        const item = json.tables.flatMap((t) => t.entries).find((e) => e.key === key);
        item.text = 'ÅÄÖŁ';
        const strings = await store.prepareImport(json);
        expect(strings.errors).toEqual([]);
        expect((await store.importStrings(strings)).error).toBe(false);
        const written = store.stringInLanguages(key).map((language) => language.entry.text).find((t) => store.shownText(t) === 'ÅÄÖŁ');
        expect(written).toMatch(/^(\\x[89A-F][0-9A-F]){4}$/);
        expect(JSON.stringify(await store.stringsJSON())).toContain('ÅÄÖŁ');

        // The changes are kept when the app starts again
        const bytes = saved(store);
        setActivePinia(createPinia());
        const restarted = useMainStore();
        restarted.fileName = name;
        await restarted.getRomFromCache();
        expect(restarted.changes.length).toBe(2);
        expectSameBytes(saved(restarted), bytes);

        // The saved ROM has them, and the names of those outside the code
        // of the game are known in the same browser
        const opened = useMainStore();
        expect(opened.loadRom(bytes, name).error).toBeFalsy();
        expect(opened.shownText(written)).toBe('ÅÄÖŁ');
        for (const row of rows) {
          expect(opened.fontInfo(row.font).count).toBe(before.fonts[row.font].indices.length + row.pictures.length);
        }
        const again = await opened.planNewCharacters('ÅÄÖŁ');
        for (const row of rows) {
          expect(again.rows.find(({ font }) => font === row.font).notes[0]).toMatch(/^It already has /);
        }

        // Undo takes back one change at a time
        expect(store.loadRom(readRom(name), name).error).toBeFalsy();
        expect(store.addCharacters(plan).error).toBe(false);
        store.undo();
        expect(store.changes).toEqual([]);
        expect(store.spriteTableMap).toEqual(before.fonts.map((f) => f.indices));
        expect(store.stringKey(entry)).toBe(key);
        expect(store.stringInLanguages(key).some((language) => language.entry.text === text)).toBe(true);
      }, 60_000);
    });
  });
}
