// Part 2 of the tests in charactersRoms.js, of every ROM.
import { vi } from 'vitest';
import { describeCharactersOfRoms } from './charactersRoms.js';

vi.mock('../src/stores/idb.js', () => import('./idbInMemory.js'));
vi.mock('../src/helpers/export.js', () => import('./exportWithoutSaving.js'));

describeCharactersOfRoms(2);
