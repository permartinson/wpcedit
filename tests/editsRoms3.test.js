// Part 3 of the tests in editsRoms.js, of every ROM.
import { vi } from 'vitest';
import { describeEditsOfRoms } from './editsRoms.js';

vi.mock('../src/stores/idb.js', () => import('./idbInMemory.js'));
vi.mock('../src/helpers/export.js', () => import('./exportWithoutSaving.js'));

describeEditsOfRoms(3);
