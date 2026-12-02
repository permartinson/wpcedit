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

  // The text is the button that opens the window, with every language
  const editButton = page.getByRole('button', { name: new RegExp(`^Edit string ${number}:`) });
  const row = page.locator('.string-table tr', { has: editButton });
  await editButton.click();
  const dialog = page.getByRole('dialog', { name: `Edit string ${number}` });
  await expect(dialog).toBeVisible();
  const field = dialog.getByRole('textbox', { name: 'English' });
  await expect(field).toBeFocused();
  // The text is still there, with the cursor at the end
  await expect(field).toHaveValue(entry.text);
  if (rom.strings.languages > 1) {
    await expect(dialog.getByRole('textbox', { name: 'German' })).toBeVisible();
  }
  // Writing the text it has, as when it is pasted, is accepted as it is
  await field.fill('');
  await field.fill(entry.text);
  await expect(field).toHaveValue(entry.text);
  await expect(dialog.getByText(`${entry.length} / ${entry.maxLength} bytes`)).toBeVisible();

  // Å stays in the field, but the game can't show it, so it can't be saved
  await field.fill('');
  await page.keyboard.type('OK DÅ');
  await expect(field).toHaveValue('OK DÅ');
  await expect(dialog.getByText("The game can't show Å", { exact: true })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(dialog.getByRole('alert')).toContainText("English: The game can't show Å");
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(dialog.getByText(`4 / ${entry.maxLength} bytes`)).toBeVisible();
  // Lower case becomes upper case, since the text is all upper case
  await page.keyboard.type('x');
  await expect(field).toHaveValue('OK DX');
  await page.keyboard.press('Backspace');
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
  await row.getByRole('button', { name: new RegExp(`^Edit string ${number}:`) }).click();
  await field.fill(longer);
  await expect(dialog.getByText(/longer than its place, written in free space/)).toBeVisible();
  await expect(dialog.getByText(/will be written in free space in page 0x/)).toBeVisible();
  // Saved with Enter in the field, as above. A click on Save waited in
  // vain for the button to stand still on a busy Mac (2 December).
  await field.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(row).toContainText(longer);

  // Save: the checksum is updated, as the dialog suggests
  await page.locator('.bar-container').getByRole('button', { name: 'Save ROM' }).click();
  const saveDialog = page.getByRole('dialog', { name: 'Save ROM' });
  await expect(saveDialog.getByText(/at your own risk/)).toBeVisible();
  const updateChecksum = saveDialog.getByRole('checkbox', { name: /Update checksum/ });
  await expect(updateChecksum).toBeChecked();
  await updateChecksum.focus();
  await page.keyboard.press('Space');
  await expect(updateChecksum).not.toBeChecked();
  await page.keyboard.press('Space');
  await expect(updateChecksum).toBeChecked();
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

test('a language that shares its text follows the one it shares it with', async ({ page }) => {
  test.skip(!romName, `no ROM files found in ${romFolder}`);
  const rom = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, romName))));
  test.skip(rom.strings.languages < 2, 'one language only');
  const english = rom.strings.table('game', 0, 0);
  const german = rom.strings.table('game', 0, 1);
  const entry = english.entries.find((e) => e.length >= 4 && /^[A-Z ]+$/.test(e.text) && german.entries[e.index]?.address === e.address);
  test.skip(!entry, 'no untranslated string');

  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await page.locator('.navigation').getByText('Strings').click();
  await page.getByRole('button', { name: new RegExp(`^Edit string ${hex4(entry.index)}:`) }).click();
  const dialog = page.getByRole('dialog', { name: `Edit string ${hex4(entry.index)}` });
  const same = dialog.getByRole('checkbox', { name: 'Same text as English' }).first();
  await expect(same).toBeChecked();
  const germanField = dialog.getByRole('textbox', { name: 'German' });
  await expect(germanField).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'English' }).fill('OK');
  await expect(germanField).toHaveValue('OK');
  // Unchecked, German keeps a text of its own, and English goes to free space
  await same.uncheck();
  await expect(germanField).toBeEnabled();
  await germanField.fill(entry.text);
  await expect(dialog.getByText(/will be written in free space in page 0x/)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('strings are imported from a JSON file, as one change', async ({ page }) => {
  test.skip(!romName, `no ROM files found in ${romFolder}`);
  const rom = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, romName))));
  const json = rom.strings.toJSON();
  // Two plain English strings that no other string shares: one shorter,
  // one longer, and a key that isn't in the ROM
  const entries = json.tables.find((t) => t.source === 'game' && t.group === 0 && t.language === 0).entries;
  const game = rom.strings.table('game', 0, 0);
  const plain = entries.filter((e) => e.length >= 6 && /^[A-Z ]+$/.test(e.text) && rom.strings.usages(game.entries[e.index]).length === 1);
  const [short, long] = plain;
  const longText = long.text + ' AND MORE';
  short.text = 'OK';
  long.text = longText;
  entries.push({ key: 'game/9/9/999', text: 'NOPE' });

  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await page.locator('.navigation').getByText('Strings').click();
  await expect(page.locator('.string-table tbody tr').first()).toBeVisible();

  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import from JSON' }).click();
  await (await chooser).setFiles({ name: 'changed-strings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
  // The window is named after the file, and shows how far it has come
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('progressbar')).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'changed-strings.json' })).toBeVisible();
  await expect(dialog.getByText('1 string gets a new text in the place it has.')).toBeVisible();
  await expect(dialog.getByText(/^1 string gets a longer text, or a text of its own, written in free space: \d+ bytes in page 0x/)).toBeVisible();
  await expect(dialog.getByRole('heading', { name: '1 string is left out' })).toBeVisible();
  await expect(dialog.getByRole('cell', { name: 'game/9/9/999' })).toBeVisible();
  await expect(dialog.getByText('another ROM')).toHaveCount(0);
  // Nothing has changed before Import is pressed
  await expect(page.getByText('0 changes')).toBeVisible();

  await dialog.getByRole('button', { name: 'Start import' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();
  const rowOf = (index) => page.locator('.string-table tr', { has: page.getByRole('button', { name: new RegExp(`^Edit string ${hex4(index)}:`) }) });
  await expect(rowOf(short.index)).toContainText('OK');
  await expect(rowOf(long.index)).toContainText(longText);

  // One Undo takes the whole import back
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('0 changes')).toBeVisible();
  await expect(rowOf(long.index)).not.toContainText('AND MORE');

  // A file from another ROM gives a warning, and can still be imported
  json.rom.sha1 = '0'.repeat(40);
  const chooser2 = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import from JSON' }).click();
  await (await chooser2).setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
  await expect(dialog.getByText(/exported from another ROM/)).toBeVisible();
  await dialog.getByRole('button', { name: 'Start import' }).click();
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();

  // Not a strings file
  const chooser3 = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Import from JSON' }).click();
  await (await chooser3).setFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(dialog.getByRole('alert')).toContainText('not a strings file');
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toBeHidden();
});
