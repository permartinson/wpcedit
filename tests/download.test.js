// Tests the file name and the checksum of a downloaded ROM.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { WPCEdit } from 'wpcedit';
import { useMainStore } from '../src/stores/mainStore.js';
import { saveDataAsFile } from '../src/helpers/export.js';
import { withUniqueNames } from '../src/helpers/zip.js';
import { romFiles, readRom } from './romFiles.js';

vi.mock('../src/stores/idb.js', () => ({ get: async () => undefined, set: async () => {} }));

// Catch the download instead of starting it
vi.mock('../src/helpers/export.js', async (importOriginal) => ({
  ...(await importOriginal()),
  saveDataAsFile: vi.fn(),
}));

beforeEach(() => {
  localStorage.clear();
  setActivePinia(createPinia());
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 27, 18, 45)); // 27 November 2026, 18:45
  saveDataAsFile.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

it.skipIf(romFiles.length === 0)('names the downloaded ROM after the file, the time and the checksum it has', () => {
  const name = romFiles[0];
  const data = readRom(name);
  const store = useMainStore();
  store.loadRom(data, name);
  store.downloadRom('leave');
  const [saved, fileName, type] = saveDataAsFile.mock.calls[0];
  expect(saved).toEqual(data);
  expect(fileName).toBe(`${name.replace(/\.rom$/, '')}_202611271845_cs${store.storedChecksum}.rom`);
  expect(type).toBe('application/octet-stream');

  // Disabled: the file name has the checksum of the saved file
  store.downloadRom('disable');
  const [disabled, disabledName] = saveDataAsFile.mock.calls[1];
  const stored = WPCEdit.load(disabled).checksum.stored.toString(16).padStart(4, '0').toUpperCase();
  expect(disabledName).toMatch(new RegExp(`_cs${stored}\\.rom$`));
});

it('gives files with the same name in a zip different names', () => {
  const names = ['u2.rom', 'U2.rom', 'u3.rom', 'u2 (2).rom', 'S2', 'S2'];
  expect(withUniqueNames(names.map((name) => ({ name }))).map(({ name }) => name))
    .toEqual(['u2.rom', 'U2 (2).rom', 'u3.rom', 'u2 (2) (2).rom', 'S2', 'S2 (2)']);
});
