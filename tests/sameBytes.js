// Compares whole ROMs. toEqual() goes through them byte by byte, which takes
// a large part of a second for each ROM.
import { expect } from 'vitest';

export function expectSameBytes(actual, expected) {
  expect(actual.length).toBe(expected.length);
  if (Buffer.compare(actual, expected) !== 0) {
    const address = actual.findIndex((byte, i) => byte !== expected[i]);
    expect.fail(`the bytes differ from address 0x${address.toString(16)}: ${actual[address]} instead of ${expected[address]}`);
  }
}
