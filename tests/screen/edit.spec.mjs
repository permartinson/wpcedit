/**
 * Changing strings in the Strings view (phase E): a text that fits, a text
 * with characters the game doesn't have, undo, a longer text in free space,
 * and saving the ROM with a valid checksum. The saved file is read with
 * the WPCEdit.js library and checked.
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

const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];
const sha1 = (data) => createHash('sha1').update(data).digest('hex');
const romName =
  romFiles.find((name) => sha1(readFileSync(join(romFolder, name))).startsWith('3922df00e7')) ?? romFiles[0];

const hex4 = (value) => '0x' + value.toString(16).toUpperCase().padStart(4, '0');

test('a string is changed, undone, made longer and saved', async ({ page }) => {
  test.skip(!romName, `no ROM files found in ${romFolder}`);
  const data = new Uint8Array(readFileSync(join(romFolder, romName)));
  const rom = WPCEdit.load(data);
  const game = rom.strings.table('game', 0, 0);
  const page4000 = (address) => Math.floor(address / 0x4000);
  // A plain English string that no other string shares, in a page with
  // free space
  const entry = game.entries.find((e) =>
    e.length >= 6 && /^[A-Z ]+$/.test(e.text) && rom.strings.usages(e).length === 1 && rom.space.free(page4000(e.address)).length > 0);
  test.skip(!entry, 'no string to change in this ROM');
  const number = hex4(entry.index);

  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await page.locator('.navigation').getByText('Strings').click();
  await expect(page.locator('.string-table tbody tr').first()).toBeVisible();
  await expect(page.getByText('0 changes')).toBeVisible();

  // A text that fits; Å is left out, since the game can't show it
  const row = page.locator('.string-table tr', { has: page.getByRole('button', { name: `Edit string ${number}`, exact: true }) });
  await row.getByRole('button', { name: `Edit string ${number}` }).click();
  const dialog = page.getByRole('dialog', { name: `Edit English string ${number}` });
  await expect(dialog).toBeVisible();
  const field = dialog.getByRole('textbox', { name: 'New text' });
  await expect(field).toBeFocused();
  await field.fill('');
  await page.keyboard.type('OK DÅ');
  await expect(field).toHaveValue('OK D');
  await expect(dialog.getByText('1 character was left out')).toBeVisible();
  await expect(dialog.getByText(`4 / ${entry.maxLength} bytes`)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(row).toContainText('Changed');
  await expect(row).toContainText('OK D');
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();

  // Show only changed
  await page.getByText('Show only changed').click();
  await expect(page.locator('.string-table tbody tr:not(.group-header)')).toHaveCount(1);
  await page.getByText('Show only changed').click();

  // Undo
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('0 changes')).toBeVisible();
  await expect(row).toContainText(entry.text);
  await expect(row).not.toContainText('Changed');

  // A longer text goes to free space
  const longer = entry.text + ' AND MORE';
  await row.getByRole('button', { name: `Edit string ${number}` }).click();
  await field.fill(longer);
  await expect(dialog.getByText('too long for its place')).toBeVisible();
  await expect(dialog.getByText(/will be written in free space/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(row).toContainText(longer);

  // Save: the checksum is updated, as the dialog suggests
  await page.locator('.bar-container').getByRole('button', { name: 'Save ROM' }).click();
  const saveDialog = page.getByRole('dialog', { name: 'Save ROM' });
  await expect(page.getByRole('radio', { name: /Update checksum/ })).toBeChecked();
  await expect(saveDialog.getByText('The checksum of the saved ROM will be valid.')).toBeVisible();
  const download = page.waitForEvent('download');
  await saveDialog.getByRole('button', { name: 'Save' }).click();
  const saved = new Uint8Array(readFileSync(await (await download).path()));
  const changed = WPCEdit.load(saved);
  expect(changed.checksum.isValid).toBe(true);
  expect(changed.strings.table('game', 0, 0).entries[entry.index].text).toBe(longer);
  // The added text is known as added when the saved ROM is loaded again
  expect(changed.space.marker(page4000(entry.address))).toBeGreaterThanOrEqual(0);

  // Reloading the page makes the change again from the cache
  await page.reload();
  await expect(page.locator('.navigation')).toBeVisible();
  await page.locator('.navigation').getByText('Strings').click();
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();
  await expect(row).toContainText(longer);
});
