/**
 * The Aseprite import (phase F.3), with the keyboard only: the file is
 * chosen with "Import Aseprite file", the report shows what the import
 * does, Start import makes it one change, and Undo takes it back.
 *
 * Uses Medieval Madness if it is there, otherwise the first ROM found. ROM
 * files are never committed; they are read from WPCEDIT_ROMS or
 * ../js/wpcedit.js/roms.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { changedImageFile } from './asepriteFile.mjs';
import { pageIsStill, withFades } from './waits.mjs';

const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];
const sha1 = (data) => createHash('sha1').update(data).digest('hex');
const romName =
  romFiles.find((name) => sha1(readFileSync(join(romFolder, name))).startsWith('3922df00e7')) ?? romFiles[0];

test('an Aseprite file is imported as one change, and Undo takes it back', async ({ page }) => {
  test.skip(!romName, `no ROM files found in ${romFolder}`);
  const data = new Uint8Array(readFileSync(join(romFolder, romName)));

  await withFades(page);
  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  // Plain orange dots, which are drawn the same way every time
  await page.locator('.navigation').getByText('Settings').click();
  await page.selectOption('select[name=dmdstyle]', '1');
  await page.locator('.bar-container').getByText('Back').click();
  await page.locator('.navigation').getByText('Full frame graphics').click();
  await expect(page.locator('.list-item-fullframe').first()).toBeVisible();
  const firstImage = () => page.locator('.list-item-fullframe').first().locator('canvas').evaluate((canvas) => canvas.toDataURL());
  await pageIsStill(page, '.list-item-fullframe canvas');
  const before = await firstImage();
  await expect(page.getByText('0 changes')).toBeVisible();

  // The button opens the file chooser with Enter. The view moves focus to
  // its heading when the fade between views has ended, so wait for that.
  await pageIsStill(page);
  const importButton = page.getByRole('button', { name: 'Import Aseprite file' });
  await importButton.focus();
  await expect(importButton).toBeFocused();
  const chooser = page.waitForEvent('filechooser');
  await importButton.press('Enter');
  await (await chooser).setFiles(await changedImageFile(data, romName, 0));

  const dialog = page.getByRole('dialog', { name: 'image-0.aseprite' });
  await expect(dialog.getByRole('button', { name: 'Start import' })).toBeVisible();
  await expect(dialog.getByText(/^1 image (gets new pixels|is written in free space)/)).toBeVisible();
  await expect(dialog.getByText('1 problem: left out')).toBeVisible();
  await expect(dialog.getByRole('cell', { name: 'Frame 2' })).toBeVisible();
  await expect(dialog.getByText('another ROM')).toHaveCount(0);

  // The frames go to the images they came from, unless another number is
  // chosen: then frame 1 goes there and frame 2 to the image after it
  const start = dialog.getByLabel('Import to image');
  await expect(start).toHaveValue('0');
  await expect(dialog.getByText(/^Each frame goes to the image it was exported from \(images 0 to 1\)/)).toBeVisible();
  await start.fill('5');
  await start.press('Enter');
  await expect(dialog.getByText(/^The 2 frames go to images 5 to 6, one after the other\. The file was exported from image 0\./)).toBeVisible();
  await expect(dialog.getByText('1 problem: left out')).toHaveCount(0);
  await start.fill('0');
  await start.press('Enter');
  await expect(dialog.getByText('1 problem: left out')).toBeVisible();

  // Start import is reached with Tab and pressed with Enter
  await dialog.getByRole('button', { name: 'Start import' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();
  // The list shows the new image, marked as changed (F.4)
  await expect.poll(firstImage).not.toBe(before);
  const first = page.locator('.list-item-fullframe').first();
  await expect(first).toHaveAccessibleName(/^Full frame image 0, .*, changed$/);
  await expect(first.getByText('Changed')).toBeVisible();
  // "Show only changed" shows only image 0
  await page.getByText('Show only changed').click();
  await expect(page.getByRole('status')).toHaveText('1 changed image');
  await expect(page.locator('.list-item-fullframe')).toHaveCount(1);
  // The window says where the image is, and where it was before if that
  // changed (with WPCEdit.js 1.3.1 it often keeps its place, size and
  // encoding)
  await first.click();
  await expect(page.locator('.modal-container .image-info')).toContainText(/^(Now .*Before the changes: |Encoding 0x)/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('0 changes')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('No image has been changed.');
  await expect(page.locator('.list-item-fullframe')).toHaveCount(0);
  await page.getByText('Show only changed').click();
  await expect.poll(firstImage).toBe(before);
});

test('a file that is not from WPC Edit is refused', async ({ page }) => {
  test.skip(!romName, `no ROM files found in ${romFolder}`);
  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await page.locator('.navigation').getByText('Sprites and fonts').click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import Aseprite file' }).click();
  await (await chooser).setFiles({ name: 'other.aseprite', mimeType: 'application/octet-stream', buffer: Buffer.alloc(200) });
  const dialog = page.getByRole('dialog', { name: 'other.aseprite' });
  await expect(dialog.getByRole('alert')).toContainText('could not be read as an Aseprite file');
  await expect(dialog.getByRole('button', { name: 'Start import' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});
