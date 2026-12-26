/**
 * New characters in the fonts (phase 20), with the keyboard only: they are
 * added, used in a text with a preview, kept when the page is opened again,
 * saved and undone. The saved file is read with the WPCEdit.js library.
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

// Tab until the element has focus
async function tabTo(page, locator, max = 60) {
  for (let i = 0; i < max; i++) {
    if (await locator.evaluate((element) => element === document.activeElement)) {
      return;
    }
    await page.keyboard.press('Tab');
  }
  await expect(locator).toBeFocused();
}

test('characters are added to the fonts, used in a text, saved and undone', async ({ page }) => {
  test.skip(!romName, `no ROM files found in ${romFolder}`);
  const rom = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, romName))));
  const entry = rom.strings.table('game', 0, 0).entries.find((e) =>
    e.length >= 6 && /^[A-Z ]+$/.test(e.text) && rom.strings.usages(e).length === 1);
  test.skip(!entry, 'no string to change in this ROM');

  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await page.locator('.navigation').getByText('Sprites and fonts').click();
  await expect(page.getByText(/^Font for texts, \d+ dots high\. \d+ characters/).first()).toBeVisible();

  // The dialog opens with focus in the field
  const addButton = page.getByRole('button', { name: 'Add characters' });
  await tabTo(page, addButton);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Add characters' });
  await expect(dialog.getByRole('textbox', { name: 'Characters' })).toBeFocused();
  await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeDisabled();
  await page.keyboard.type('ABC');
  await expect(dialog.getByRole('status')).toContainText('Write characters that aren\'t among the ordinary ones');
  await page.keyboard.type('ÅÄÖ');
  await expect(dialog.getByRole('status')).toContainText('Codes: Å 0xC5, Ä 0xC4, Ö 0xD6.');
  const chosen = dialog.getByRole('checkbox', { checked: true });
  await expect(dialog.getByRole('img', { name: /^Å Ä Ö in the font of table \d+$/ }).first()).toBeVisible();
  const count = await chosen.count();
  expect(count).toBeGreaterThan(0);

  // A font can be left out, and chosen again
  const font = dialog.getByRole('checkbox', { disabled: false }).first();
  await tabTo(page, font);
  await page.keyboard.press('Space');
  await expect(font).not.toBeChecked();
  await expect(font).toBeFocused();
  await page.keyboard.press('Space');
  await expect(chosen).toHaveCount(count);
  await tabTo(page, dialog.getByRole('button', { name: 'Add', exact: true }));
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(addButton).toBeFocused();
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();

  // A text with them, in upper case like the one it replaces
  await page.getByRole('button', { name: 'Back' }).click();
  await page.locator('.navigation').getByText('Strings').click();
  const number = '0x' + entry.index.toString(16).toUpperCase().padStart(4, '0');
  await page.getByRole('button', { name: new RegExp(`^Edit string ${number}:`) }).click();
  const edit = page.getByRole('dialog', { name: `Edit string ${number}` });
  const field = edit.getByRole('textbox', { name: 'English' });
  await expect(field).toBeFocused();
  await field.fill('');
  // A character that no font has: the preview shows a box, and nothing breaks
  await page.keyboard.type('Ł');
  await expect(edit.getByText('The game can\'t show Ł', { exact: true })).toBeVisible();
  await expect(edit.getByText(/The font doesn't have Ł/)).toBeVisible();
  await page.keyboard.press('Backspace');
  await page.keyboard.type('på ön');
  await expect(field).toHaveValue('PÅ ÖN');
  await expect(edit.getByText(`5 / ${entry.maxLength} bytes`)).toBeVisible();
  const preview = edit.getByRole('img', { name: /^The text( in English)? in the font of table \d+$/ });
  await expect(preview).toBeVisible();
  await expect(edit.getByText(/^\d+ dots wide\. /)).toBeVisible();
  await tabTo(page, edit.getByRole('combobox', { name: 'Preview in font' }));
  const before = await preview.getAttribute('aria-label');
  // On a Mac the arrow keys open the list, so the option is chosen with
  // selectOption once the select has focus
  await page.locator('select[name=preview-font]:focus').selectOption({ index: 1 });
  await expect(preview).not.toHaveAccessibleName(before);
  await field.press('Enter');
  await expect(edit).toBeHidden();

  // It is found and shown with the characters
  await page.getByRole('searchbox', { name: 'Search' }).fill('på ön');
  await expect(page.getByRole('status')).toHaveText(/^1 string found/);
  await expect(page.locator('.string-table')).toContainText('PÅ ÖN');

  // The changes are kept when the page is opened again
  await page.reload();
  await page.locator('.navigation').getByText('Strings').click();
  await expect(page.getByText('2 changes')).toBeVisible();

  // The saved ROM has the characters
  await page.locator('.bar-container').getByRole('button', { name: 'Save ROM' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('dialog', { name: 'Save ROM' }).getByRole('button', { name: 'Save' }).click();
  const saved = WPCEdit.load(new Uint8Array(readFileSync(await (await download).path())));
  expect(saved.checksum.isValid).toBe(true);
  expect(saved.strings.table('game', 0, 0).entries[entry.index].text).toBe('P\\xC5 \\xD6N');
  expect(saved.fonts.filter((table) => table.glyph(0xc5) && table.glyph(0xc4) && table.glyph(0xd6)).length).toBeGreaterThanOrEqual(count);

  // Undo takes the text back first, and then the characters
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByText('0 changes')).toBeVisible();
});
