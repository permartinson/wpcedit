/**
 * Keyboard-only test: the app is used with Tab, Shift+Tab, Enter, Space,
 * Esc and the arrow keys only, never the mouse (WCAG 2.1.1 Keyboard,
 * 2.1.2 No Keyboard Trap, 2.4.3 Focus Order). The ROM file itself is put in
 * the file field by the test, since the system file dialog is outside the app.
 *
 * Runs with Fish Tales and Medieval Madness if they are there. ROM files are
 * never committed. They are read from WPCEDIT_ROMS or ../js/wpcedit.js/roms.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { WPCEdit } from 'wpcedit';
import { soundRomList } from '../../src/helpers/soundRomList.js';
import { makeWav } from '../makeWav.mjs';
import { makeOlderSoundRoms } from '../makeOlderSoundRoms.mjs';
import { makeSoundRoms } from '../makeSoundRoms.mjs';
import { pageIsStill, withFades } from './waits.mjs';

const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];
const sha1 = (data) => createHash('sha1').update(data).digest('hex');
const games = { ab323980b9: 'Fish Tales', '3922df00e7': 'Medieval Madness' };

// The name of the element that has focus, as a screen reader would read it
async function focusedName(page) {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!element || element === document.body) return '';
    const labelledBy = element.getAttribute('aria-labelledby');
    return (
      element.getAttribute('aria-label') ??
      (labelledBy && document.getElementById(labelledBy)?.textContent) ??
      element.labels?.[0]?.textContent ??
      element.textContent
    ).trim().replace(/\s+/g, ' ');
  });
}

// Press Tab until the element with this name has focus
async function tabTo(page, name, { max = 80, key = 'Tab' } = {}) {
  const seen = [];
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(key);
    const focused = await focusedName(page);
    if (typeof name === 'string' ? focused === name : name.test(focused)) return;
    seen.push(focused);
  }
  throw new Error(`"${name}" not reached with ${key}. Focus went through:\n${seen.join('\n')}`);
}

async function viewHasLoaded(page, title) {
  await expect(page).toHaveTitle(`${title} – WPC Edit`);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await pageIsStill(page);
}

// Tab around a whole round in an open window: focus must stay inside it
async function focusStaysInWindow(page) {
  const window = page.locator('[role=dialog]');
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    expect(await window.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await window.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
}

for (const [id, game] of Object.entries(games)) {
  const romName = romFiles.find((name) => sha1(readFileSync(join(romFolder, name))).startsWith(id));

  test(`${game} can be used with the keyboard only`, async ({ page }) => {
    test.skip(!romName, `${game} not found in ${romFolder}`);
    const title = page.locator('.modal-container h2, .modal-container [id$=-window-title]').first();

    // 1. The file field on the home view
    await page.goto('./');
    await expect(page).toHaveTitle('Load ROM – WPC Edit');
    await tabTo(page, 'Choose WPC Pinball game ROM files or zip files');
    await page.locator('input[type=file]').setInputFiles(join(romFolder, romName));

    // 2. The disclaimer: focus is inside it, Esc does not close it
    const agree = page.getByRole('button', { name: 'I understand and agree' });
    await expect(agree).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(agree).toBeVisible();
    await tabTo(page, 'I understand and agree');
    await page.keyboard.press('Enter');
    await expect(page).toHaveTitle('Home – WPC Edit');

    // 3. Full frame graphics
    await tabTo(page, 'Full frame graphics');
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Full frame graphics');

    // 4. Image 2 opens with Enter, focus moves into the window
    await tabTo(page, /^Full frame image 2,/);
    await page.keyboard.press('Enter');
    await expect(page.locator('[role=dialog]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Close' })).toBeFocused();
    await expect(page.locator('#app')).toHaveAttribute('inert', '');

    // 5. Tab around: focus never leaves the window
    await focusStaysInWindow(page);

    // 6. Arrow keys step through the images, Esc closes. A select or a
    // number field uses the arrows itself, so go to a button first
    await tabTo(page, 'Close');
    const before = await title.textContent();
    await page.keyboard.press('ArrowRight');
    await expect(title).not.toHaveText(before);
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(title).toHaveText(before);

    // Export as Aseprite: the range field and the button are reached with
    // Tab and the export starts with Enter (the select is changed with
    // selectOption once it has focus, see the strings view below)
    await tabTo(page, 'Export as');
    await page.locator('select[name=exportselect]:focus').selectOption('4');
    await tabTo(page, 'Last image of the range');
    // Select the old value (Cmd-A on a Mac, Ctrl-A elsewhere)
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('4');
    await tabTo(page, 'Export range');
    const asepriteDownload = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    expect((await asepriteDownload).suggestedFilename()).toMatch(/-images-\d+-4-blended\.aseprite$/);
    await page.locator('select[name=exportselect]').selectOption('0');
    // Esc in a form field belongs to the field, so go to a button first
    await tabTo(page, 'Export render');

    await page.keyboard.press('Escape');
    await expect(page.locator('[role=dialog]')).toBeHidden();
    expect(await focusedName(page)).toMatch(/^Full frame image 2,/);

    // Back to the home view with the Back button
    await tabTo(page, 'Back', { key: 'Shift+Tab' });
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Home');

    // 7. Sprites: open one, step with the arrows, move it with the buttons
    await tabTo(page, 'Sprites and fonts');
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Sprites and fonts');
    await tabTo(page, /^Sprite 0x[0-9A-F]{2}.*, table 0$/);
    await page.keyboard.press('Enter');
    await expect(page.locator('[role=dialog]')).toBeVisible();
    await focusStaysInWindow(page);
    await tabTo(page, 'Close');
    const sprite = await title.textContent();
    await page.keyboard.press('ArrowRight');
    await expect(title).not.toHaveText(sprite);
    await page.keyboard.press('ArrowLeft');
    await expect(title).toHaveText(sprite);
    const position = page.locator('.modal-container .position-container').first();
    const positionBefore = await position.textContent();
    await tabTo(page, /^Move .*right$/);
    await page.keyboard.press('Enter');
    await expect(position).not.toHaveText(positionBefore);
    await page.keyboard.press('Escape');
    await expect(page.locator('[role=dialog]')).toBeHidden();

    // 8. Strings: change the language, search, export
    await tabTo(page, 'Back', { key: 'Shift+Tab' });
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Home');
    await tabTo(page, 'Strings');
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Strings');
    const status = page.getByRole('status');
    await expect(status).toHaveText(/^\d+ strings in \d+ tables$/);
    const english = await status.textContent();
    const englishList = await page.locator('.string-table').textContent();
    // The select is reached with Tab. How a select is changed from the
    // keyboard differs between systems (on a Mac, the arrow keys open the
    // list), so the option is chosen with selectOption once it has focus.
    await tabTo(page, 'Language');
    await page.locator('select[name=language]:focus').selectOption('1');
    await expect(page.locator('select[name=language]')).toHaveValue('1');
    await expect.poll(() => page.locator('.string-table').textContent()).not.toBe(englishList);
    expect(await status.textContent()).toMatch(/^\d+ strings in \d+ tables$/);
    await tabTo(page, 'Search');
    await page.keyboard.type('a');
    await expect(status).toHaveText(/found in \d+ tables?$/);
    expect(await status.textContent()).not.toBe(english);
    await tabTo(page, 'Export all as JSON');
    const download = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    const exported = await download;
    expect(exported.suggestedFilename()).toMatch(/-strings\.json$/);

    // Import the file again: nothing changes, so there is only Close. Esc
    // closes the window and focus goes back to the button
    const exportedFile = await exported.path(); // when the download is done
    await tabTo(page, 'Import from JSON');
    // Enter opens the file chooser (the button clicks the file field). The
    // chooser is the system's own window, so the file is given to the
    // field directly: Playwright doesn't always see the chooser open after
    // a download.
    const jsonField = page.locator('input[type=file][accept*=json]');
    await jsonField.evaluate((field) => field.addEventListener('click', () => { field.dataset.clicked = 'yes'; }, { once: true }));
    await page.keyboard.press('Enter');
    await expect(jsonField).toHaveAttribute('data-clicked', 'yes');
    await jsonField.setInputFiles(exportedFile);
    const importDialog = page.getByRole('dialog');
    await expect(importDialog.getByText('There is nothing to import.')).toBeVisible();
    await expect(importDialog.getByRole('button', { name: 'Start import' })).toHaveCount(0);
    await focusStaysInWindow(page);
    await page.keyboard.press('Escape');
    await expect(importDialog).toBeHidden();
    expect(await focusedName(page)).toBe('Import from JSON');

    // Edit a string: the window opens with focus in the text field, Esc
    // closes it and focus goes back to the button
    await tabTo(page, /^Edit string /);
    const editButton = await focusedName(page);
    await page.keyboard.press('Enter');
    const editDialog = page.getByRole('dialog', { name: /^Edit string/ });
    await expect(editDialog).toBeVisible();
    await expect(editDialog.locator('input[type=text]:focus')).toHaveCount(1);
    await focusStaysInWindow(page);
    await page.keyboard.press('Escape');
    await expect(editDialog).toBeHidden();
    expect(await focusedName(page)).toBe(editButton);

    // 9. Highscores: a problem in the window
    await tabTo(page, 'Back', { key: 'Shift+Tab' });
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Home');
    await tabTo(page, 'Highscores');
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Highscores');
    await tabTo(page, 'Edit highscores');
    await page.keyboard.press('Enter');
    const scoresDialog = page.getByRole('dialog', { name: 'Edit highscores' });
    const initials = scoresDialog.getByRole('textbox', { name: 'Initials' }).first();
    await expect(initials).toBeFocused();
    // A problem: the window stays open, with focus in the field that has it
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(initials).toBeFocused();
    await expect(initials).toHaveAccessibleDescription(/^Write 3 characters/);
    await page.keyboard.type('Z');
    await focusStaysInWindow(page);
    await page.keyboard.press('Escape');
    await expect(scoresDialog).toBeHidden();
    expect(await focusedName(page)).toBe('Edit highscores');

    // 10. Game adjustments: close and open a group, search, and open a long list
    await tabTo(page, 'Back', { key: 'Shift+Tab' });
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Home');
    await tabTo(page, 'Game adjustments');
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Game adjustments');
    const featureTable = page.getByRole('region', { name: /^Feature adjustments/ }).getByRole('table');
    const standardTable = page.getByRole('region', { name: /^Standard adjustments/ }).getByRole('table');
    await tabTo(page, /^Feature adjustments/);
    await page.keyboard.press('Enter');
    await expect(featureTable).toBeHidden();
    await tabTo(page, /^Standard adjustments/);
    await page.keyboard.press('Space');
    await expect(standardTable).toBeVisible();
    await tabTo(page, 'Search', { key: 'Shift+Tab' });
    await page.keyboard.type('game pricing');
    await expect(page.getByRole('status')).toHaveText('1 adjustment found');
    await tabTo(page, /values of GAME PRICING$/);
    await page.keyboard.press('Enter');
    await expect(standardTable.getByRole('listitem').first()).toBeVisible();

    // 11. Change the ROM (disable the checksum), save it, then unload it
    await tabTo(page, 'Back', { key: 'Shift+Tab' });
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Home');
    await tabTo(page, 'Checksum and metadata');
    await page.keyboard.press('Enter');
    await viewHasLoaded(page, 'Checksum and metadata');
    // Change the name in its window, with Enter to save, and undo it
    await tabTo(page, 'Edit name and version');
    await page.keyboard.press('Enter');
    const nameDialog = page.getByRole('dialog', { name: 'Edit name and version' });
    await expect(nameDialog.getByRole('textbox', { name: 'Name' })).toBeFocused();
    await focusStaysInWindow(page);
    await nameDialog.getByRole('textbox', { name: 'Name' }).focus();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('MY GAME');
    await page.keyboard.press('Enter');
    await expect(nameDialog).toBeHidden();
    expect(await focusedName(page)).toBe('Edit name and version');
    await expect(page.getByText('The name and version are changed.')).toBeVisible();
    await tabTo(page, 'Undo');
    await page.keyboard.press('Enter');
    await expect(page.getByText('The last change is undone.')).toBeVisible();
    await tabTo(page, 'Disable checksum', { key: 'Shift+Tab' });
    await page.keyboard.press('Enter');
    await expect(page.getByText('The checksum will be disabled when you save the ROM.')).toBeVisible();

    // The checksum test is turned off, so the save dialog asks nothing
    await tabTo(page, 'Save ROM');
    await page.keyboard.press('Enter');
    const saveDialog = page.getByRole('dialog', { name: 'Save ROM' });
    await expect(saveDialog).toBeVisible();
    await expect(saveDialog.getByRole('checkbox')).toHaveCount(0);
    await focusStaysInWindow(page);
    await page.keyboard.press('Escape');
    await expect(saveDialog).toBeHidden();
    expect(await focusedName(page)).toBe('Save ROM');
    await page.keyboard.press('Enter');
    await expect(saveDialog).toBeVisible();
    await tabTo(page, 'Save');
    const romDownload = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    expect((await romDownload).suggestedFilename()).toMatch(/_cs[0-9A-F]{4}\.rom$/);
    await expect(saveDialog).toBeHidden();
    await tabTo(page, 'Unload ROM');
    await page.keyboard.press('Enter');
    const warning = page.locator('[role=alertdialog]');
    await expect(warning).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(warning).toBeHidden();
    expect(await focusedName(page)).toBe('Unload ROM');
    await page.keyboard.press('Enter');
    await expect(warning).toBeVisible();
    await tabTo(page, 'Unload ROM');
    await page.keyboard.press('Enter');
    await expect(page).toHaveTitle('Load ROM – WPC Edit');
  });
}

test('sounds can be added, played and exported with the keyboard only', async ({ page }) => {
  const romName = romFiles.find((name) => {
    const { number } = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, name)))).game;
    return soundRomList.find((game) => game.number === Number(number))?.sound === 'dcs';
  });
  test.skip(!romName, `no game with DCS sound found in ${romFolder}`);
  const { u2, u3 } = makeSoundRoms();
  const file = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });

  await withFades(page);
  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await tabTo(page, 'I understand and agree');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('Home – WPC Edit');
  await tabTo(page, 'Sounds');
  await page.keyboard.press('Enter');
  await viewHasLoaded(page, 'Sounds');

  await tabTo(page, 'Choose sound ROM files or zip files');
  await page.setInputFiles('input[type=file]', [file('u2.rom', u2), file('u3.rom', u3)]);
  await expect(page.getByRole('status')).toHaveText('2 tracks');
  await tabTo(page, 'Play track 0000');
  await page.keyboard.press('Enter');
  expect(await focusedName(page)).toBe('Stop track 0000');
  await page.keyboard.press('Space');
  await tabTo(page, 'Export the parts of track 0001 as a zip file');
  await tabTo(page, 'Export track 0001 as WAV', { key: 'Shift+Tab' });
  await tabTo(page, 'Sounds (2)', { key: 'Shift+Tab' });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('status')).toHaveText('2 sounds');
  await tabTo(page, 'Play sound 100010');
  await page.keyboard.press('Enter');
  expect(await focusedName(page)).toBe('Stop sound 100010');
  await page.keyboard.press('Space');
  expect(await focusedName(page)).toBe('Play sound 100010');
  await tabTo(page, 'Export sound 100010 as WAV');
  const wav = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  expect((await wav).suggestedFilename()).toBe('100010.wav');
  await tabTo(page, 'Search', { key: 'Shift+Tab' });
  await page.keyboard.type('0001');
  await expect(page.getByRole('status')).toHaveText('2 sounds found');
  await tabTo(page, 'Tracks (2)', { key: 'Shift+Tab' });
  await page.keyboard.press('Space');

  // The button goes away, and the file field is next
  await tabTo(page, 'Replace sound ROMs', { key: 'Shift+Tab' });
  await page.keyboard.press('Enter');
  await expect(page.locator('input[type=file]')).toBeFocused();
});

test('a track can be edited with the keyboard only', async ({ page }) => {
  const romName = romFiles.find((name) => {
    const { number } = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, name)))).game;
    return soundRomList.find((game) => game.number === Number(number))?.sound === 'dcs';
  });
  test.skip(!romName, `no game with DCS sound found in ${romFolder}`);
  const { u2, u3 } = makeSoundRoms();
  const file = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.goto('./');
  await page.setInputFiles('input[type=file]', [file(romName, readFileSync(join(romFolder, romName))), file('u2.rom', u2), file('u3.rom', u3)]);
  await tabTo(page, 'I understand and agree');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('Home – WPC Edit');
  await tabTo(page, 'Sounds');
  await page.keyboard.press('Enter');
  await viewHasLoaded(page, 'Sounds');

  await tabTo(page, 'Edit track 0000');
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Edit track 0000' });
  await expect(dialog).toBeVisible();
  await tabTo(page, 'Start of sound 100010, row 3');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  // The field keeps focus, and so does the next one after a change with Tab
  await expect.poll(() => focusedName(page)).toBe('Start of sound 100010, row 3');
  await expect(dialog.getByRole('textbox', { name: 'Start of sound 100010, row 3' })).toHaveValue('0.399');
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type('0.5');
  await page.keyboard.press('Tab');
  await expect.poll(() => focusedName(page)).toBe('Play sound 100010, row 3');
  await expect(dialog.getByRole('textbox', { name: 'Start of sound 100010, row 3' })).toHaveValue('0.499');

  // The focus follows a row that is added, and stays when it is removed
  await dialog.getByRole('button', { name: 'Add sound after' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => focusedName(page)).toBe('Sound in row 4');
  await tabTo(page, 'Remove sound 100010, row 4');
  await page.keyboard.press('Enter');
  await expect.poll(() => focusedName(page)).toBe('Start of end of the part that repeats');

  await tabTo(page, 'Change track');
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();
  await expect.poll(() => focusedName(page)).toBe('Edit track 0000');
});

test('sounds can be replaced, undone and saved with the keyboard only', async ({ page }) => {
  const romName = romFiles.find((name) => {
    const { number } = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, name)))).game;
    return soundRomList.find((game) => game.number === Number(number))?.sound === 'dcs';
  });
  test.skip(!romName, `no game with DCS sound found in ${romFolder}`);
  const { u2, u3 } = makeSoundRoms({ roomy: true });
  // From the start, since a key press can be faster than Playwright's switch
  // from the browser's own file window
  const chooser = page.waitForEvent('filechooser', { timeout: 60000 });
  const file = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  await page.goto('./');
  await page.setInputFiles('input[type=file]', [file(romName, readFileSync(join(romFolder, romName))), file('u2.rom', u2), file('u3.rom', u3)]);
  await tabTo(page, 'I understand and agree');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('Home – WPC Edit');
  await tabTo(page, 'Sounds');
  await page.keyboard.press('Enter');
  await viewHasLoaded(page, 'Sounds');

  await tabTo(page, 'Sounds (3)');
  await page.keyboard.press('Enter');
  await tabTo(page, 'Replace sound 102000');
  await page.keyboard.press('Enter');
  await (await chooser).setFiles(file('tone.wav', makeWav({ seconds: 1 })));
  const status = page.getByRole('dialog').getByRole('status');
  await expect(status).toHaveText(/^The new sound takes/);
  await tabTo(page, 'Play New sound in the ROM');
  await tabTo(page, 'Volume');
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('slider', { name: 'Volume' })).toHaveAttribute('aria-valuetext', '−0.5 dB');
  await tabTo(page, 'Treble up to');
  await tabTo(page, 'Parts of the sound');
  await page.keyboard.press('Enter');
  await tabTo(page, 'Add a part');
  await page.keyboard.press('Enter');
  await tabTo(page, 'Remove part 1', { key: 'Shift+Tab' });
  await page.keyboard.press('Enter');
  await expect.poll(() => focusedName(page)).toBe('Add a part');
  await tabTo(page, 'Frequencies');
  await page.keyboard.press('Enter');
  await tabTo(page, '0 Hz to 488 Hz');
  await page.keyboard.press('ArrowRight');
  await tabTo(page, 'Automatic settings');
  await expect(status).toHaveText(/^The new sound takes/);
  await tabTo(page, 'Replace');
  await page.keyboard.press('Enter');
  await expect(page.getByText('1 change', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: /^Sounds \(/ }).focus();
  await tabTo(page, 'Save ROM', { key: 'Shift+Tab' });
  await page.keyboard.press('Enter');
  await tabTo(page, 'Save');
  const saved = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  expect((await saved).suggestedFilename()).toBe('u3.rom');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await focusedName(page)).toBe('Save ROM');
  await tabTo(page, 'Undo');
  await page.keyboard.press('Enter');
  await expect(page.getByText('0 changes', { exact: true })).toBeVisible();
});

test('sounds from before DCS can be played and exported with the keyboard only', async ({ page }) => {
  test.skip(romFiles.length === 0, `no ROM files found in ${romFolder}`);
  const { u18, u15 } = makeOlderSoundRoms();
  const file = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
  const status = page.getByRole('status');
  // From the start, as above
  const chooser = page.waitForEvent('filechooser', { timeout: 60000 });

  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romFiles[0]));
  await tabTo(page, 'I understand and agree');
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle('Home – WPC Edit');
  await tabTo(page, 'Sounds');
  await page.keyboard.press('Enter');
  await viewHasLoaded(page, 'Sounds');
  await page.setInputFiles('input[type=file]', [file('u18.rom', u18), file('u15.rom', u15)]);
  await expect(status).toHaveText('1 track');

  await tabTo(page, 'Play the part that repeats');
  // On a Mac the arrow keys open the list, so the option is chosen with
  // selectOption once the select has focus
  await page.locator('select[name=loops]:focus').selectOption('2');
  await expect(page.getByRole('combobox', { name: 'Play the part that repeats' })).toHaveValue('2');
  await tabTo(page, 'Play track 01');
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('1 track');
  expect(await focusedName(page)).toBe('Stop track 01');
  await page.keyboard.press('Space');
  expect(await focusedName(page)).toBe('Play track 01');
  await tabTo(page, 'Export track 01 to Furnace');
  const song = page.waitForEvent('download');
  await page.keyboard.press('Enter');
  expect((await song).suggestedFilename()).toMatch(/-track-01\.fur$/);
  await expect(status).toHaveText('1 track');
  expect(await focusedName(page)).toBe('Export track 01 to Furnace');

  await tabTo(page, 'Replace track 01 with a file from Furnace');
  await page.keyboard.press('Enter');
  await (await chooser).setFiles(file('changed.fur', readFileSync(join(import.meta.dirname, '../files/saved-by-furnace.fur'))));
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('There is room for the song.');
  await tabTo(page, 'Play Your song in the game');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Stop Your song in the game' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await focusedName(page)).toBe('Replace track 01 with a file from Furnace');
  const again = page.waitForEvent('filechooser');
  // Playwright needs a moment to start listening for the file dialog
  await pageIsStill(page);
  await page.keyboard.press('Enter');
  await (await again).setFiles(file('changed.fur', readFileSync(join(import.meta.dirname, '../files/saved-by-furnace.fur'))));
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('There is room for the song.');
  await tabTo(page, 'Replace');
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('Track 01 is replaced.');
  expect(await focusedName(page)).toBe('Replace track 01 with a file from Furnace');
  await tabTo(page, 'Undo', { key: 'Shift+Tab' });
  await page.keyboard.press('Enter');
  await expect(status).toHaveText('The last change is undone.');
  await tabTo(page, 'Export track list', { key: 'Shift+Tab' });
  await tabTo(page, 'Effects (1)', { key: 'Shift+Tab' });
  await page.keyboard.press('Enter');
  await tabTo(page, 'Play sound BC:42BC');
});
