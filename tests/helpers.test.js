import { describe, expect, it } from 'vitest';
import { pad, toHex } from '../src/helpers/formatting.js';
import { mirrorBits, writeBmp } from '../src/helpers/export.js';

describe('formatting', () => {
  it('pads numbers with zeros', () => {
    expect(pad(7, 4)).toBe('0007');
    expect(pad('ab', 2)).toBe('ab');
  });

  it('formats hex values', () => {
    expect(toHex(10)).toBe('0x0A');
    expect(toHex(0x3f, 4)).toBe('0x003F');
  });
});

describe('export helpers', () => {
  it('mirrors the bits of a byte', () => {
    expect(mirrorBits(0b00000001)).toBe(0b10000000);
    expect(mirrorBits(0b11010000)).toBe(0b00001011);
    expect(mirrorBits(0)).toBe(0);
    expect(mirrorBits(255)).toBe(255);
  });

  it('writes a 1-bit BMP with the right header', () => {
    const pixels = new Array(16 * 32).fill(0);
    const bmp = atob(writeBmp(pixels, 1, 128, 32));
    const uint32At = (pos) => bmp.charCodeAt(pos) | (bmp.charCodeAt(pos + 1) << 8)
      | (bmp.charCodeAt(pos + 2) << 16) | (bmp.charCodeAt(pos + 3) << 24);
    expect(bmp.slice(0, 2)).toBe('BM');
    expect(uint32At(2)).toBe(bmp.length); // file size
    expect(uint32At(18)).toBe(128); // width
    expect(uint32At(22)).toBe(32); // height
    expect(bmp.charCodeAt(28)).toBe(1); // bits per pixel
  });
});

describe('text for the edit window', async () => {
  const { checkText, hasLowerCase, textByteLength } = await import('../src/helpers/strings.js');
  const upper = new Set('ABCDEFGHIJKLMNOPQRSTUVWXYZ 0123456789!.,'.split(''));

  it('counts \\xNN and \\\\ as one byte', () => {
    expect(textByteLength('GAME OVER')).toBe(9);
    expect(textByteLength('\\x0AC2BONUS')).toBe(8);
    expect(textByteLength('500\\\\000')).toBe(7);
    expect(textByteLength('ABC\\x0')).toBeNull();
    expect(textByteLength('ABC\\')).toBeNull();
  });

  it('makes upper case when asked, apart from the game codes, and finds what the game cannot show', () => {
    const lower = new Set([...upper, ...'abcdefghijklmnopqrstuvwxyz%-'.split('')]);
    expect(checkText('Game over!', lower, true)).toEqual({ text: 'GAME OVER!', invalid: [] });
    expect(checkText('Game over!', lower)).toEqual({ text: 'Game over!', invalid: [] });
    expect(checkText('ball %d locked', lower, true)).toEqual({ text: 'BALL %d LOCKED', invalid: [] });
    expect(checkText('%SL3KU - %d', lower, true)).toEqual({ text: '%SL3KU - %d', invalid: [] });
    expect(checkText('SPÄLET ÅR Ä', upper, true)).toEqual({ text: 'SPÄLET ÅR Ä', invalid: ['Ä', 'Å'] });
    expect(checkText('Game', upper)).toEqual({ text: 'Game', invalid: ['a', 'm', 'e'] });
    expect(checkText('A\\x0ab', upper, true)).toEqual({ text: 'A\\x0AB', invalid: [] });
    expect(checkText('500\\\\000', upper, true)).toEqual({ text: '500\\\\000', invalid: [] });
    expect(checkText('AB\\', upper, true)).toEqual({ text: 'AB\\', invalid: [] });
    expect(checkText('A\\QB', upper, true)).toEqual({ text: 'A\\QB', invalid: ['\\'] });
    // With no characters known, all of 0x20-0x7E is allowed
    expect(checkText('Any text ~', new Set())).toEqual({ text: 'Any text ~', invalid: [] });
  });

  it('finds lower case in a text, apart from the codes', () => {
    expect(hasLowerCase('GAME OVER')).toBe(false);
    expect(hasLowerCase('BALL %d LOCKED')).toBe(false);
    expect(hasLowerCase('%SL3KU - %d\\x0a')).toBe(false);
    expect(hasLowerCase('Insert Coins')).toBe(true);
    expect(hasLowerCase('1st WAVE')).toBe(true);
  });
});
