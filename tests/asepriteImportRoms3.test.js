// Part 3 of the Aseprite import of every ROM, see asepriteImportRoms.js.
import { vi } from 'vitest';
import { describeImportOfRoms } from './asepriteImportRoms.js';

vi.mock('../src/stores/idb.js', () => ({ get: async () => undefined, set: async () => {} }));

describeImportOfRoms(3);
