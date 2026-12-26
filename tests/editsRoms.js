// Tests for changing strings in the store: the working copy, the list of
// changes, undo, the cache and saving with a valid checksum.
//
// Shared by the test files editsRoms1-4.test.js. Each file takes every
// fourth ROM, so that Vitest runs the parts at the same time. The test files put
// idbInMemory.js and exportWithoutSaving.js in place of the real ones.
import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { WPCEdit } from 'wpcedit';
import { useMainStore } from '../src/stores/mainStore.js';
import { saveDataAsFile } from '../src/helpers/export.js';
import { romFolder, romFiles, romFilesOfPart, readRom } from './romFiles.js';
import { expectSameBytes } from './sameBytes.js';

// The bytes the store would save with a checksum action
function saved(store, action) {
  saveDataAsFile.mockClear();
  store.downloadRom(action);
  return saveDataAsFile.mock.calls[0][0];
}

// The game strings in a language, as the views get them
const gameTable = (store, language = 0) =>
  store.getStringTables(language).find((t) => t.source === 'game' && t.group === 0);

const textOf = (store, key) => {
  for (const language of [0, 1, 2, 3]) {
    for (const table of store.getStringTables(language)) {
      for (const entry of table.entries) {
        if (store.stringKey(entry) === key) {
          return entry.text;
        }
      }
    }
  }
  return null;
};

const PARTS = 4;

/** The tests of every ROM whose place in romFiles falls in this part (1-4). */
export const describeEditsOfRoms = (part) => describe(`changing strings, part ${part} of ${PARTS}`, () => {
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

  describe.each(names)('%s', (name) => {
    let data;
    beforeEach(() => {
      data = readRom(name);
      expect(store.loadRom(data, name).error).toBeFalsy();
    });

    it('edits, adds, undoes and reverts, and only the working copy changes', () => {
      const entries = gameTable(store).entries.filter((e) => e.length >= 4 && e.sameAs === undefined);
      const [first, second] = entries;
      const firstKey = store.stringKey(first);
      const secondKey = store.stringKey(second);
      const secondText = second.text;
      expect(firstKey).toBe(`game/0/${gameTable(store).language ?? '-'}/${first.index}`);

      // Shorter text, in place
      const revision = store.romRevision;
      expect(store.editString(firstKey, 'OK')).toEqual({ error: false, msg: '' });
      expect(textOf(store, firstKey)).toBe('OK');
      expect(store.changes).toHaveLength(1);
      expect(store.romIsAltered).toBe(true);
      expect(store.romRevision).toBeGreaterThan(revision);
      expect(store.changedKeys().has(firstKey)).toBe(true);
      // Every string that shares the place is changed too, and counted
      for (const key of store.changedKeys()) {
        expect(textOf(store, key)).toBe('OK');
      }

      // Longer text, in free space (only where the page has room)
      const longer = second.text + ' AND MORE';
      const added = store.addString(secondKey, longer);
      if (!added.error) {
        expect(textOf(store, secondKey)).toBe(longer);
        expect(store.changes).toHaveLength(2);
        // Undo takes back the last change only
        store.undo();
        expect(textOf(store, secondKey)).toBe(secondText);
        expect(textOf(store, firstKey)).toBe('OK');
      } else {
        expect(added.msg).toMatch(/free space/);
      }
      expect(store.changes).toHaveLength(1);

      // A change that isn't possible changes nothing
      const tooLong = store.editString(firstKey, 'X'.repeat(300));
      expect(tooLong.error).toBe(true);
      expect(store.changes).toHaveLength(1);

      store.undo();
      expect(store.changes).toHaveLength(0);
      expect(store.romIsAltered).toBe(false);
      expectSameBytes(saved(store, 'leave'), data);
      store.undo(); // nothing left to undo
      expect(store.changes).toHaveLength(0);
    });

    it('points a translated string to the English one', () => {
      if (store.stringLanguages < 2) {
        return;
      }
      // A German string in the same page as the English one, at another place
      const page = (address) => Math.floor(address / 0x4000);
      const english = gameTable(store, 0).entries.find((e) => {
        const other = gameTable(store, 1).entries[e.index];
        return e.length >= 4 && other && other.address !== e.address && page(other.address) === page(e.address);
      });
      if (english === undefined) {
        return;
      }
      const german = gameTable(store, 1).entries[english.index];
      const key = store.stringKey(german);
      expect(store.moveString(key, store.stringKey(english)).error).toBe(false);
      expect(textOf(store, key)).toBe(english.text);
      expect(store.changedKeys()).toEqual(new Set([key]));
      store.revertAll();
      expect(textOf(store, key)).toBe(german.text);
      expect(store.romIsAltered).toBe(false);
    });

    it('gives the other strings that share a place, and moves them all to a longer text', () => {
      // A string that other strings share (untranslated texts point to the
      // English one)
      let shared = null;
      for (const table of store.getStringTables(0)) {
        for (const entry of table.entries) {
          const key = store.stringKey(entry);
          if (!shared && entry.length >= 4 && store.stringUsages(key).length > 0) {
            shared = { key, entry };
          }
        }
      }
      if (shared === null) {
        return;
      }
      const usages = store.stringUsages(shared.key);
      expect(usages.every((usage) => usage.key !== shared.key && usage.entry.address === shared.entry.address)).toBe(true);
      const text = shared.entry.text + ' MORE';
      const result = store.addString(shared.key, text, usages.map((usage) => usage.key));
      if (result.error) {
        expect(result.msg).toMatch(/free space/);
        expect(store.changes).toHaveLength(0);
        return;
      }
      expect(store.changes).toHaveLength(1);
      expect(textOf(store, shared.key)).toBe(text);
      for (const usage of usages) {
        expect(store.changedKeys().has(usage.key)).toBe(true);
      }
      store.undo();
      expect(textOf(store, shared.key)).toBe(shared.entry.text);
      expectSameBytes(saved(store, 'leave'), data);
    });

    it('knows the characters of the game, and the free space of a page', () => {
      const characters = store.stringCharacters();
      expect(characters.has('A')).toBe(true);
      expect(characters.has('Å')).toBe(false);
      const entry = gameTable(store).entries[0];
      const key = store.stringKey(entry);
      expect(store.stringPageFree(key)).toBeGreaterThanOrEqual(0);
      expect(store.stringPageMarked(key)).toBe(false);
    });

    it('gives the same string in every language, and changes them together or apart', () => {
      const english = gameTable(store, 0);
      const languages = store.stringLanguages;
      const entry = english.entries.find((e) => e.length >= 4);
      const rows = store.stringInLanguages(store.stringKey(entry));
      expect(rows.map((row) => row.language)).toEqual(Array.from({ length: languages }, (_, i) => i));
      expect(rows[0].entry).toBe(entry);
      if (languages < 2) {
        return;
      }
      // An untranslated German text that shows the English one
      const shared = english.entries.find((e) => e.length >= 4 && store.stringInLanguages(store.stringKey(e))[1]?.entry.address === e.address);
      if (!shared) {
        return;
      }
      const [en, de] = store.stringInLanguages(store.stringKey(shared));
      // All that share it get the same text: one edit in place
      const all = [en.key, ...store.stringUsages(en.key).map((usage) => usage.key)].map((key) => [key, 'OK']);
      expect(store.stringsSpace(all)).toEqual([]);
      expect(store.editStrings(all)).toEqual({ error: false, msg: '' });
      expect(store.changes).toEqual([{ type: 'edit', key: en.key, text: 'OK' }]);
      expect(textOf(store, de.key)).toBe('OK');
      store.undo();
      // Only the English one: it gets its own text in free space
      const page = Math.floor(shared.address / 0x4000);
      const space = store.stringsSpace([[en.key, 'OK'], [de.key, shared.text]]);
      expect(space.map((s) => s.page)).toEqual([page]);
      expect(space[0].bytes).toBe(3 + (store.stringPageMarked(en.key) ? 0 : 8));
      if (space[0].bytes > space[0].free) {
        expect(store.editStrings([[en.key, 'OK'], [de.key, shared.text]]).error).toBe(true);
        expect(store.changes).toEqual([]);
        return;
      }
      expect(store.editStrings([[en.key, 'OK'], [de.key, shared.text]])).toEqual({ error: false, msg: '' });
      expect(textOf(store, en.key)).toBe('OK');
      expect(textOf(store, de.key)).toBe(shared.text);
      // Different texts for both: one goes in place, the other to free space,
      // as one change that one Undo takes back
      store.undo();
      expect(store.editStrings([[en.key, 'OK'], [de.key, 'JA']])).toEqual({ error: false, msg: '' });
      expect(store.changes).toHaveLength(1);
      expect(store.changes[0].type).toBe('group');
      expect(textOf(store, en.key)).toBe('OK');
      expect(textOf(store, de.key)).toBe('JA');
      expect(store.changedKeys().has(en.key) && store.changedKeys().has(de.key)).toBe(true);
      store.undo();
      expect(store.changes).toEqual([]);
      expect(textOf(store, de.key)).toBe(shared.text);
    });

    it('takes back every step of a change that fails halfway', () => {
      const entry = gameTable(store).entries.find((e) => e.length >= 2);
      const key = store.stringKey(entry);
      const result = store.addString(key, entry.text + ' X', ['no/such/string']);
      expect(result.error).toBe(true);
      expect(store.changes).toHaveLength(0);
      expectSameBytes(saved(store, 'leave'), data);
    });

    it('saves with the checksum updated, disabled or left, on a copy', () => {
      const entry = gameTable(store).entries.find((e) => e.length >= 4);
      const key = store.stringKey(entry);
      store.editString(key, 'OK');
      expect(store.suggestedChecksumAction()).toBe('update');
      const working = saved(store, 'leave');
      expect(WPCEdit.load(working).checksum.isValid).toBe(false);
      expect(store.checksumPreview('leave').valid).toBe(false);

      // Update: valid, the same version, and only the checksum differs from
      // the working copy
      const updated = saved(store, 'update');
      const rom = WPCEdit.load(updated);
      expect(rom.checksum.isValid).toBe(true);
      expect(store.checksumPreview('update')).toMatchObject({ valid: true, disabled: false });
      expect(rom.checksum.stored & 0xff).toBe(WPCEdit.load(data).checksum.stored & 0xff);
      const differs = [];
      for (let i = 0; i < data.length; i++) {
        if (updated[i] !== working[i]) {
          differs.push(i);
        }
      }
      expect(differs.length).toBeGreaterThan(0);
      expect(differs.every((i) => i >= data.length - 0x20)).toBe(true);
      // The text is there in the saved file
      expect(rom.strings.tables().some((t) => t.entries.some((e) => e.address === entry.address && e.text === 'OK'))).toBe(true);

      // Disable
      expect(WPCEdit.load(saved(store, 'disable')).checksum.delta).toBe(0x00ff);
      expect(store.checksumPreview('disable').disabled).toBe(true);

      // Saving never changes the working copy
      expectSameBytes(saved(store, 'leave'), working);
    });

    it('lets the checksum view choose what saving does, without changing the working copy', () => {
      expect(store.editGame({ name: 'MY GAME' }).error).toBe(false);
      const working = saved(store, 'leave');
      expect(store.updateChecksum()).toBe(1);
      expect(store.checksumChoice).toEqual({ action: 'update' });
      // The view shows the checksum the saved ROM will get
      expect(store.checksumIsValid).toBe(true);
      expect(store.suggestedChecksumAction()).toBe('update');
      expectSameBytes(saved(store, 'leave'), working);
      expect(WPCEdit.load(saved(store, 'update')).checksum.isValid).toBe(true);

      const alreadyDisabled = WPCEdit.load(data).checksum.delta === 0x00ff;
      expect(store.disableChecksum()).toBe(alreadyDisabled ? 0 : 1);
      expect(store.suggestedChecksumAction()).toBe('disable');
      expectSameBytes(saved(store, 'leave'), working);
      store.revertAll();
      expect(store.checksumChoice).toBeNull();
      expect(store.romIsAltered).toBe(false);
      expect(store.suggestedChecksumAction()).toBe('leave');
    });
  });

  onlyOnce('makes the changes again when the ROM is loaded from the cache', async () => {
    const name = romFiles[0];
    store.loadRom(readRom(name), name);
    const entries = gameTable(store).entries.filter((e) => e.length >= 4 && e.sameAs === undefined);
    const firstKey = store.stringKey(entries[0]);
    const secondKey = store.stringKey(entries[1]);
    store.editString(firstKey, 'OK');
    const added = store.addString(secondKey, entries[1].text + ' AND MORE');
    store.updateChecksum();
    const before = saved(store, 'leave');
    const changes = JSON.parse(JSON.stringify(store.changes));
    await new Promise((resolve) => setTimeout(resolve, 20)); // let the store save

    setActivePinia(createPinia());
    const restarted = useMainStore();
    await restarted.getRomFromCache();
    expect(JSON.parse(JSON.stringify(restarted.changes))).toEqual(changes);
    expect(restarted.changes).toHaveLength(added.error ? 1 : 2);
    expect(restarted.checksumChoice).toEqual(store.checksumChoice);
    expect(restarted.romIsAltered).toBe(true);
    expect(textOf(restarted, firstKey)).toBe('OK');
    // The same bytes, also where add() put the new string
    expectSameBytes(saved(restarted, 'leave'), before);
    restarted.undo();
    expect(textOf(restarted, firstKey)).toBe('OK');
    expect(textOf(restarted, secondKey)).toBe(entries[1].text);
  });
});
