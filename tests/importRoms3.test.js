// Part 3 of the tests in importRoms.js, of every ROM.
import { vi } from 'vitest';
import { describeStringImportOfRoms } from './importRoms.js';

vi.mock('../src/stores/idb.js', () => import('./idbInMemory.js'));
vi.mock('../src/helpers/export.js', () => import('./exportWithoutSaving.js'));

describeStringImportOfRoms(3);
