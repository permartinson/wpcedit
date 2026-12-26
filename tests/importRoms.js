// Tests for importing strings from a JSON file: the file is exported,
// changed here (short, long, shared and faulty texts) and imported, and
// the report and the result are checked.
//
// Shared by the test files importRoms1-3.test.js. Each file takes every
// third ROM, so that Vitest runs the parts at the same time. The test files put
// idbInMemory.js and exportWithoutSaving.js in place of the real ones.
import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { useMainStore } from '../src/stores/mainStore.js';
import { romFolder, romFiles, romFilesOfPart, readRom } from './romFiles.js';

// The entries of an export, by key
const entriesOf = (json) => new Map(json.tables.flatMap((table) => table.entries.map((entry) => [entry.key, entry])));

const copy = (json) => JSON.parse(JSON.stringify(json));

const PARTS = 3;

/** The tests of every ROM whose place in romFiles falls in this part (1-3). */
export const describeStringImportOfRoms = (part) => describe(`importing strings, part ${part} of ${PARTS}`, () => {
  if (romFiles.length === 0) {
    it.skip(`uses ROM files (none found in ${romFolder})`, () => {});
    return;
  }
  const names = romFilesOfPart(part, PARTS);
  if (names.length === 0) {
    it.skip('no ROM files for this part', () => {});
    return;
  }

  // The tests that don't go through every ROM are in the first part
  const onlyOnce = part === 1 ? it : () => {};
  let store;

  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    store = useMainStore();
  });

  onlyOnce('refuses a file that is not a strings export, or is too new', async () => {
    expect(store.loadRom(readRom(romFiles[0]), romFiles[0]).error).toBeFalsy();
    expect((await store.prepareImport({ hello: 1 })).error).toMatch(/not a strings file/);
    expect((await store.prepareImport(null)).error).toMatch(/not a strings file/);
    const json = await store.stringsJSON();
    json.version = 2;
    expect((await store.prepareImport(json)).error).toMatch(/version 2/);
  });

  describe.each(names)('%s', (name) => {
    beforeEach(() => {
      expect(store.loadRom(readRom(name), name).error).toBeFalsy();
    });

    it('imports an unchanged export as no change at all', async () => {
      const json = await store.stringsJSON();
      const report = await store.prepareImport(json);
      expect(report.otherRom).toBe(false);
      expect(report.errors).toEqual([]);
      expect(report.changes).toEqual([]);
      expect(report.unchanged).toBe(entriesOf(json).size);
      expect((await store.importStrings(report)).error).toBe(true);
      expect(store.changes).toEqual([]);
    });

    it('reports, imports as one change and undoes the whole import', async () => {
      const json = await store.stringsJSON();
      const before = copy(json);
      const entries = [...entriesOf(json).values()];
      // Strings in pages with room for the texts that go to free space
      const roomy = (e) => store.stringPageFree(e.key) >= 80;
      const plain = entries.filter((e) => e.key.startsWith('game/0/') && e.length >= 4 && store.stringUsages(e.key).length === 0);
      const short = plain[0];
      const long = plain.find((e) => e !== short && roomy(e));
      // A string shared with other strings, changed for only one of them
      const shared = entries.find((e) => e.length >= 4 && e !== short && e !== long && roomy(e) && store.stringUsages(e.key).length > 0);
      if (!long || !shared) {
        return; // no page with free space in this ROM
      }
      short.text = 'OK';
      long.text = long.text + ' AND MORE';
      shared.text = 'OK';
      // Faulty texts
      const faulty = plain.filter((e) => e !== short && e !== long).slice(0, 3);
      faulty[0].text = 'A\\x00B';
      faulty[1].text = 'ÅÄÖ';
      faulty[2].text = 'AB\\x4';
      json.tables[0].entries.push({ key: 'game/9/9/999', text: 'NOPE' });

      const progress = [];
      const report = await store.prepareImport(json, (done, total) => progress.push([done, total]));
      expect(report.otherRom).toBe(false);
      // The window is told how far the check has come, ending with all
      expect(progress.at(-1)[0]).toBe(progress.at(-1)[1]);
      // Nothing has changed yet
      expect(store.changes).toEqual([]);
      expect(await store.stringsJSON()).toEqual(before);

      expect(report.inPlace).toBe(1);
      expect(report.moved).toBe(2);
      expect(report.split).toBe(1);
      expect(report.pages.reduce((sum, page) => sum + page.bytes, 0)).toBeGreaterThan(long.text.length);
      expect(report.errors.map((error) => error.key).sort()).toEqual([...faulty.map((e) => e.key), 'game/9/9/999'].sort());
      expect(report.errors.find((error) => error.key === faulty[0].key).msg).toMatch(/x00/);
      expect(report.errors.find((error) => error.key === faulty[1].key).msg).toMatch(/can't show/);
      expect(report.errors.find((error) => error.key === faulty[2].key).msg).toMatch(/not finished/);
      expect(report.errors.find((error) => error.key === 'game/9/9/999').msg).toMatch(/no such string/);

      const importProgress = [];
      expect(await store.importStrings(report, (done, total) => importProgress.push([done, total]))).toEqual({ error: false, msg: '' });
      expect(importProgress.at(-1)).toEqual([report.changes.length, report.changes.length]);
      expect(store.changes).toHaveLength(1);
      const after = entriesOf(await store.stringsJSON());
      expect(after.get(short.key).text).toBe('OK');
      expect(after.get(long.key).text).toBe(long.text);
      expect(after.get(shared.key).text).toBe('OK');
      for (const usage of store.stringUsages(shared.key)) {
        expect(after.get(usage.key).text).not.toBe('OK');
      }
      for (const error of faulty) {
        expect(after.get(error.key).text).toBe(entriesOf(before).get(error.key).text);
      }
      for (const key of [short.key, long.key, shared.key]) {
        expect(store.changedKeys().has(key)).toBe(true);
      }

      // Importing the same file again changes nothing more
      const again = await store.prepareImport(await store.stringsJSON());
      expect(again.changes).toEqual([]);

      store.undo();
      expect(store.changes).toEqual([]);
      expect(await store.stringsJSON()).toEqual(before);
    });

    it('changes shared strings that all get the same text together', async () => {
      const json = await store.stringsJSON();
      const entries = entriesOf(json);
      const shared = [...entries.values()].find((e) => e.length >= 4 && store.stringUsages(e.key).length > 0);
      const keys = [shared.key, ...store.stringUsages(shared.key).map((usage) => usage.key)];
      for (const key of keys) {
        entries.get(key).text = 'OK';
      }
      const report = await store.prepareImport(json);
      expect(report.errors).toEqual([]);
      expect(report.split).toBe(0);
      expect(report.changes).toEqual([{ type: 'edit', key: shared.key, text: 'OK' }]);
      expect(report.inPlace).toBe(keys.length);
      expect(report.pages).toEqual([]);
    });

    it('warns about a file from another ROM, and still reads it', async () => {
      const json = await store.stringsJSON();
      json.rom.sha1 = '0'.repeat(40);
      const report = await store.prepareImport(json);
      expect(report.otherRom).toBe(true);
      expect(report.errors).toEqual([]);
    });
  });

  onlyOnce('keeps the keys of the loaded ROM in an export after a string has moved', async () => {
    // The first text in the code that can be moved: its key has its
    // address in it. (In some ROMs the library can't move them.)
    let before;
    let moved = false;
    for (const name of romFiles) {
      expect(store.loadRom(readRom(name), name).error).toBeFalsy();
      before = await store.stringsJSON();
      for (const code of [...entriesOf(before).values()].filter((e) => e.key.startsWith('code/'))) {
        if (!store.addString(code.key, code.text + ' AND MORE').error) {
          moved = true;
          break;
        }
      }
      if (moved) {
        break;
      }
    }
    if (!moved) {
      return; // none of the ROMs has one
    }
    const after = await store.stringsJSON();
    expect([...entriesOf(after).keys()]).toEqual([...entriesOf(before).keys()]);
    expect(after.rom.sha1).toBe(before.rom.sha1);
    expect((await store.prepareImport(after)).changes).toEqual([]);
  }, 60000); // loads several ROMs
});
