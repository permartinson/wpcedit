// Takes the place of src/helpers/export.js: catches the download instead of
// starting it, and keeps the bytes.
import { vi } from 'vitest';

export * from '../src/helpers/export.js';
export const saveDataAsFile = vi.fn();
