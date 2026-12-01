/**
 * The Aseprite export (phase F): the image window, a range of images and a
 * whole sprite table are exported, and each file is read with the app's
 * own Aseprite reader and compared with the ROM.
 *
 * Uses Medieval Madness if it is there, otherwise the first ROM found. ROM
 * files are never committed; they are read from WPCEDIT_ROMS or
 * ../js/wpcedit.js/roms.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { WPCEdit } from 'wpcedit';
import { readAseprite } from '../../src/helpers/aseprite.js';
import { celPlanes, planePixels } from '../../src/helpers/dmdAseprite.js';

const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];
const sha1 = (data) => createHash('sha1').update(data).digest('hex');
const romName =
  romFiles.find((name) => sha1(readFileSync(join(romFolder, name))).startsWith('3922df00e7')) ?? romFiles[0];

async function downloaded(page, click) {
  const download = page.waitForEvent('download');
  await click();
  const file = await download;
  return { name: file.suggestedFilename(), sprite: await readAseprite(new Uint8Array(readFileSync(await file.path()))) };
}

test('images and sprite tables are exported as Aseprite files', async ({ page }) => {
  test.skip(!romName, `no ROM files found in ${romFolder}`);
  const data = new Uint8Array(readFileSync(join(romFolder, romName)));
  const rom = WPCEdit.load(data);
  const base = romName.replace(/\.[^/.]+$/, '');

  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await page.locator('.navigation').getByText('Full frame graphics').click();
  await page.locator('.list-item-fullframe').first().click();
  const window = page.locator('.modal-container');
  await expect(window).toBeVisible();
  await window.locator('select[name=exportselect]').selectOption('4');

  // "Blend with" is checked from the start: four shades, image 0 and 1
  const both = await downloaded(page, () => window.getByRole('button', { name: 'Export main and blend plane' }).click());
  expect(both.name).toBe(`${base}-image-0-1.aseprite`);
  expect(both.sprite.userData.properties).toMatchObject({ format: 'wpcedit-aseprite', kind: 'fullFrame', shades: 4, rom: { name: romName, sha1: sha1(data) } });
  expect(both.sprite.frames[0].cels[0].userData.properties).toMatchObject({ image: 0, blend: 1 });
  const four = celPlanes(both.sprite.frames[0].cels[0].pixels, 4);
  if (!rom.fullFrames.get(1).mask && !rom.fullFrames.get(1).xorFlags) {
    expect(Array.from(four.plane1)).toEqual(Array.from(planePixels(rom.fullFrames.get(1).planes[0])));
  }

  // The blend plane alone, in two colors
  const blend = await downloaded(page, () => window.getByRole('button', { name: 'Export blend plane' }).click());
  expect(blend.name).toBe(`${base}-image-1.aseprite`);
  expect(blend.sprite.palette.length).toBe(3);
  expect(blend.sprite.frames[0].cels[0].userData.properties).toMatchObject({ image: 1 });

  // A range of images as frames
  await window.getByRole('spinbutton', { name: 'First image of the range' }).fill('2');
  await window.getByRole('spinbutton', { name: 'Last image of the range' }).fill('5');
  const range = await downloaded(page, () => window.getByRole('button', { name: 'Export range' }).click());
  expect(range.name).toBe(`${base}-images-2-5.aseprite`);
  expect(range.sprite.frames.map((frame) => frame.cels[0].userData.properties.image)).toEqual([2, 3, 4, 5]);
  await window.locator('.close-area button').click();

  // A whole sprite table
  await page.locator('.bar-container').getByText('Back').click();
  await page.locator('.navigation').getByText('Sprites and fonts').click();
  await page.locator('.list-item-sprite').first().click();
  await expect(window).toBeVisible();
  await expect(window.locator('select[name=exportselect]')).toHaveValue('4');
  const table = await downloaded(page, () => window.getByRole('button', { name: 'Export whole table' }).click());
  expect(table.name).toMatch(new RegExp(`^${base}-table-\\d+\\.aseprite$`));
  const tableIndex = table.sprite.userData.properties.table;
  expect(table.sprite.userData.properties.kind).toBe('font');
  const glyphs = rom.fonts[tableIndex].indices.filter((index) => {
    const glyph = rom.fonts[tableIndex].glyph(index);
    return glyph && glyph.width > 0 && glyph.height > 0;
  });
  expect(table.sprite.frames.map((frame) => frame.cels[0].userData.properties.glyph)).toEqual(glyphs);
  // Back to the first format, which the next test expects
  await window.locator('select[name=exportselect]').selectOption('0');
});
