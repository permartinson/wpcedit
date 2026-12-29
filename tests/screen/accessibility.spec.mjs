/**
 * Accessibility checks: every view, image window and dialog of the app is
 * checked with axe (https://github.com/dequelabs/axe-core) against WCAG 2.2
 * level A and AA.
 *
 * knownViolations lists the axe rules that are known to fail, per view. It
 * has been empty since phase C (see Claude/fas-C.md). Only add a rule there
 * with a comment on why, and a plan to fix it:
 * - a rule that fails but is not in the list fails the test (a new problem)
 * - a rule that is in the list but no longer fails also fails the test, so
 *   that the list is kept up to date when a problem has been fixed
 *
 * ROM files are never committed. They are read from WPCEDIT_ROMS or
 * ../js/wpcedit.js/roms, like the other tests.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { WPCEdit } from 'wpcedit';
import { soundRomList } from '../../src/helpers/soundRomList.js';
import { changedImageFile } from './asepriteFile.mjs';
import { writeSaved } from './browserStorage.mjs';
import { pageIsStill, withFades } from './waits.mjs';
import { makeWav } from '../makeWav.mjs';
import { makeZip } from '../makeZip.mjs';
import { makeOlderSoundRoms } from '../makeOlderSoundRoms.mjs';
import { makeSoundRoms } from '../makeSoundRoms.mjs';

const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];
const sha1 = (data) => createHash('sha1').update(data).digest('hex');

// Medieval Madness if it is there, otherwise the first ROM found
const romName =
  romFiles.find((name) => sha1(readFileSync(join(romFolder, name))).startsWith('3922df00e7')) ?? romFiles[0];

const wcagTags = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// The axe rules that are known to fail, per view. Keep it empty.
const knownViolations = {
  'home without a ROM': [],
  'choose game dialog': [],
  'disclaimer': [],
  'home with a ROM': [],
  'full frame list': [],
  'full frame window': [],
  'sprite list': [],
  'sprite window': [],
  'add characters dialog': [],
  'add characters dialog, with characters': [],
  'sprite list, with new characters': [],
  'full frame window, Aseprite export': [],
  'sprite window, Aseprite export': [],
  'strings': [],
  'strings search': [],
  'edit string dialog': [],
  'edit string dialog, with a character that not all fonts have': [],
  'import strings dialog': [],
  'import Aseprite dialog': [],
  'full frame list, only changed': [],
  'full frame window, changed image': [],
  'highscores': [],
  'edit highscores dialog': [],
  'adjustments': [],
  'adjustments, search and open list': [],
  'checksum and metadata': [],
  'checksum and metadata, changed': [],
  'edit name and version dialog': [],
  'sounds without files': [],
  'sounds, some files are missing': [],
  'sounds, choose version dialog': [],
  'sounds, list': [],
  'sounds, tracks': [],
  'sounds, question dialog': [],
  'sounds, message dialog': [],
  'sounds, import dialog': [],
  'sounds, import dialog, file that can\'t be used': [],
  'sounds, list with a change': [],
  'sounds, edit track dialog': [],
  'sounds, edit track dialog with a change': [],
  'sounds, edit track dialog with levels and a repeated part': [],
  'sounds, list with a changed track': [],
  'sounds, save dialog': [],
  'sounds, lose changes dialog': [],
  'sounds from before DCS, some files are missing': [],
  'sounds from before DCS, tracks': [],
  'sounds from before DCS, changed.fur': [],
  'sounds from before DCS, damaged.fur': [],
  'sounds from before DCS, import': [],
  'sounds from before DCS, list': [],
  'settings': [],
  'settings, license': [],
  'save dialog': [],
  'save dialog, checksum off': [],
  'unload warning': [],
  'error dialog': [],
  'changes that are missing dialog': [],
  'notice': [],
};

const found = {};

async function check(page, view) {
  // Wait until the fade between views has ended, or axe sees half
  // transparent text and cannot check the contrast
  await pageIsStill(page);
  const results = await new AxeBuilder({ page }).withTags(wcagTags).analyze();
  found[view] = results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    nodes: violation.nodes.length,
    help: violation.help,
  }));
  const ids = found[view].map((violation) => violation.id).sort();
  const known = [...knownViolations[view]].sort();
  const details = found[view].map((v) => `${v.id} (${v.impact}, ${v.nodes}×): ${v.help}`).join('\n');
  expect.soft(ids.filter((id) => !known.includes(id)), `new accessibility problems in "${view}":\n${details}`).toEqual([]);
  expect.soft(known.filter((id) => !ids.includes(id)), `fixed in "${view}", remove from knownViolations`).toEqual([]);
}

async function openFromHome(page, label) {
  await page.locator('.navigation').getByText(label).click();
  await expect(page.locator('.navigation')).toBeHidden();
}

async function backToHome(page) {
  await page.locator('.bar-container').getByText('Back').click();
  await expect(page.locator('.navigation')).toBeVisible();
}

// The views are checked in several tests, so that Playwright runs them at
// the same time. Each test loads the ROM itself.
async function loadRom(page) {
  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await expect(page.locator('.navigation')).toBeVisible();
}

test.describe('every view passes axe, apart from the known problems', () => {
  test.beforeEach(() => {
    test.skip(!romName, `no ROM files found in ${romFolder}`);
  });
  test.afterEach(() => {
    test.info().annotations.push({ type: 'axe', description: JSON.stringify(found) });
  });

  test('home and disclaimer', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByText('Drop a WPC Pinball game ROM file or a zip file here')).toBeVisible();
    await check(page, 'home without a ROM');

    // Two versions of the game, that differ in one byte
    const bytes = new Uint8Array(readFileSync(join(romFolder, romName)));
    const other = bytes.slice();
    other[other.length - 1] ^= 1;
    const zip = makeZip([{ name: 'a/game.rom', bytes }, { name: 'b/game.rom', bytes: other }]);
    await page.setInputFiles('input[type=file]', { name: 'game.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
    await expect(page.getByRole('dialog', { name: 'Choose a game ROM' })).toBeVisible();
    await check(page, 'choose game dialog');
    await page.keyboard.press('Escape');

    await page.setInputFiles('input[type=file]', join(romFolder, romName));
    await expect(page.getByRole('button', { name: 'I understand and agree' })).toBeVisible();
    await check(page, 'disclaimer');
    await page.getByRole('button', { name: 'I understand and agree' }).click();
    await expect(page.locator('.navigation')).toBeVisible();
    await check(page, 'home with a ROM');
  });

  test('the disclaimer is shown again when its text has changed', async ({ page }) => {
    // What the browser has saved for someone who agreed to the first text
    await page.addInitScript(() => localStorage.setItem('warnings', '{"load":1,"unload":0,"save":0}'));
    await page.goto('./');
    const agree = page.getByRole('button', { name: 'I understand and agree' });
    await page.setInputFiles('input[type=file]', join(romFolder, romName));
    await agree.click();
    await expect(page.locator('.navigation')).toBeVisible();

    // Once is enough for each text
    await page.getByRole('button', { name: 'Unload ROM' }).click();
    await page.setInputFiles('input[type=file]', join(romFolder, romName));
    await expect(page.locator('.navigation')).toBeVisible();
    await expect(agree).toBeHidden();
  });

  test('error dialog', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByText('Drop a WPC Pinball game ROM file or a zip file here')).toBeVisible();
    // A file that is not a WPC ROM gives an error
    await page.setInputFiles('input[type=file]', {
      name: 'not-a-rom.rom',
      mimeType: 'application/octet-stream',
      buffer: Buffer.alloc(1024),
    });
    await expect(page.locator('.alert-container').getByRole('button', { name: 'OK' })).toBeVisible();
    await check(page, 'error dialog');
  });

  test('changes that are missing when the app starts again', async ({ page }) => {
    await loadRom(page);
    // Enough of them to make the list scroll
    const changes = Array.from({ length: 30 }, (_, n) => ({ type: 'image', index: 99990 + n, plane: '', mask: null, place: 'edit' }));
    await writeSaved(page, 'romEdits', { changes, checksumChoice: null });
    await page.reload();
    await expect(page.getByRole('alertdialog', { name: 'Some changes are missing' })).toBeVisible();
    await check(page, 'changes that are missing dialog');
  });

  test('the notice at the bottom of the page', async ({ page }) => {
    await page.addInitScript(() => {
      IDBObjectStore.prototype.put = () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      };
    });
    await loadRom(page);
    await expect(page.locator('.notice')).toBeVisible();
    await check(page, 'notice');
  });

  test('full frames and the Aseprite import', async ({ page }) => {
    await loadRom(page);
    await openFromHome(page, 'Full frame graphics');
    await expect(page.locator('.list-item-fullframe').first()).toBeVisible();
    await check(page, 'full frame list');
    await page.locator('.list-item-fullframe').first().click();
    await expect(page.locator('.modal-container')).toBeVisible();
    await check(page, 'full frame window');
    await page.locator('.modal-container select[name=exportselect]').selectOption('4');
    await expect(page.getByRole('button', { name: 'Export range' })).toBeVisible();
    await check(page, 'full frame window, Aseprite export');
    await page.locator('.modal-container select[name=exportselect]').selectOption('0');
    await page.locator('.modal-container .close-area button').click();
    // The import report, with a changed image and a frame that is left out
    const aseprite = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import Aseprite file' }).click();
    await (await aseprite).setFiles(await changedImageFile(new Uint8Array(readFileSync(join(romFolder, romName))), romName, 0));
    await expect(page.getByRole('dialog', { name: 'image-0.aseprite' }).getByRole('button', { name: 'Start import' })).toBeVisible();
    await check(page, 'import Aseprite dialog');
    await page.getByRole('dialog').getByRole('button', { name: 'Start import' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    // The changed image is marked, and can be shown alone
    await page.getByText('Show only changed').click();
    await expect(page.locator('.list-item-fullframe')).toHaveCount(1);
    await check(page, 'full frame list, only changed');
    await page.locator('.list-item-fullframe').first().click();
    await expect(page.locator('.modal-container .image-info')).toContainText(/^(Now .*Before the changes: |Encoding 0x)/);
    await check(page, 'full frame window, changed image');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.getByRole('button', { name: 'Undo' }).click();
    await page.getByText('Show only changed').click();
  });

  test('sprites and fonts', async ({ page }) => {
    await loadRom(page);
    await openFromHome(page, 'Sprites and fonts');
    await expect(page.locator('.list-item-sprite').first()).toBeVisible();
    await check(page, 'sprite list');
    await page.locator('.list-item-sprite').first().click();
    await expect(page.locator('.modal-container')).toBeVisible();
    await check(page, 'sprite window');
    await page.locator('.modal-container select[name=exportselect]').selectOption('4');
    await expect(page.getByRole('button', { name: 'Export whole table' })).toBeVisible();
    await check(page, 'sprite window, Aseprite export');
    await page.locator('.modal-container select[name=exportselect]').selectOption('0');
    await page.locator('.modal-container .close-area button').click();
  });

  test('new characters in the fonts', async ({ page }) => {
    await loadRom(page);
    await openFromHome(page, 'Sprites and fonts');
    await page.getByRole('button', { name: 'Add characters' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add characters' });
    await expect(dialog).toBeVisible();
    await check(page, 'add characters dialog');
    await dialog.getByRole('textbox', { name: 'Characters' }).fill('ÅØ');
    await expect(dialog.getByRole('status')).toContainText('Codes: Å 0xC5, Ø 0xD8.');
    // One font doesn't get them, so that the texts have something to warn for
    await dialog.getByRole('checkbox', { checked: true }).first().uncheck();
    await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeEnabled();
    await check(page, 'add characters dialog, with characters');
    await dialog.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(dialog).toBeHidden();
    await page.getByText('Show only changed').click();
    await expect(page.getByRole('button', { name: /^Sprite 0xC5 \(Å\) changed, table / }).first()).toBeVisible();
    await check(page, 'sprite list, with new characters');
    await backToHome(page);
    await openFromHome(page, 'Strings');
    await page.locator('.string-table').getByRole('button', { name: /^Edit string/ }).first().click();
    const edit = page.getByRole('dialog', { name: /^Edit string/ });
    await edit.getByRole('textbox').first().fill('Å');
    await expect(edit.getByText(/ (doesn't|don't) have Å\./)).toBeVisible();
    await check(page, 'edit string dialog, with a character that not all fonts have');
  });

  test('strings, the string dialogs and the save dialog', async ({ page }) => {
    await loadRom(page);
    await openFromHome(page, 'Strings');
    await expect(page.locator('.string-table tbody tr').first()).toBeVisible();
    await check(page, 'strings');
    await page.getByRole('searchbox', { name: 'Search' }).fill('game');
    await expect(page.getByRole('status')).toHaveText(/strings? found in \d+ tables?$/);
    await check(page, 'strings search');
    await page.locator('.string-table').getByRole('button', { name: /^Edit string/ }).first().click();
    await expect(page.getByRole('dialog', { name: /^Edit string/ })).toBeVisible();
    await check(page, 'edit string dialog');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    // The import report, with a changed text and one that is left out
    const json = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, romName)))).strings.toJSON();
    json.tables[0].entries[1].text = 'OK';
    json.tables[0].entries.push({ key: 'game/9/9/999', text: 'NOPE' });
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import from JSON' }).click();
    await (await chooser).setFiles({ name: 'strings.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(json)) });
    const importDialog = page.getByRole('dialog', { name: 'strings.json' });
    await expect(importDialog.getByRole('button', { name: 'Start import' })).toBeVisible();
    await check(page, 'import strings dialog');
    await importDialog.getByRole('button', { name: 'Start import' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    // The ROM is changed, so it can be saved: the dialog asks about the checksum
    await page.locator('.bar-container').getByRole('button', { name: 'Save ROM' }).click();
    await expect(page.getByRole('dialog', { name: 'Save ROM' })).toBeVisible();
    await expect(page.getByRole('checkbox', { name: /Update checksum/ })).toBeChecked();
    await check(page, 'save dialog');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('highscores, metadata and their dialogs', async ({ page }) => {
    await loadRom(page);
    await openFromHome(page, 'Highscores');
    await expect(page.locator('.score-table')).toBeVisible();
    await check(page, 'highscores');
    // Each window is checked with a problem shown by a field
    await page.getByRole('button', { name: 'Edit highscores' }).click();
    const scoresDialog = page.getByRole('dialog', { name: 'Edit highscores' });
    await scoresDialog.getByRole('group', { name: 'Grand Champion' }).getByRole('textbox', { name: 'Initials' }).fill('A');
    await scoresDialog.getByRole('group', { name: 'Highscore 4' }).getByRole('textbox', { name: 'Score' }).fill('A');
    await scoresDialog.getByRole('button', { name: 'Save' }).click();
    await expect(scoresDialog.getByText('Write the whole score in digits.')).toBeVisible();
    await check(page, 'edit highscores dialog');
    await page.keyboard.press('Escape');
    await backToHome(page);

    await openFromHome(page, 'Checksum and metadata');
    await page.getByRole('button', { name: 'Edit name and version' }).click();
    const nameDialog = page.getByRole('dialog', { name: 'Edit name and version' });
    await nameDialog.getByRole('textbox', { name: 'Name' }).fill('50% OFF');
    await nameDialog.getByRole('button', { name: 'Save' }).click();
    await expect(nameDialog.getByText('The game can\'t show %')).toBeVisible();
    await check(page, 'edit name and version dialog');
    await nameDialog.getByRole('textbox', { name: 'Name' }).fill('MY GAME');
    await nameDialog.getByRole('button', { name: 'Save' }).click();
    await expect(nameDialog).toBeHidden();
    await check(page, 'checksum and metadata, changed');
  });

  test('adjustments', async ({ page }) => {
    await loadRom(page);
    await openFromHome(page, 'Game adjustments');
    await page.getByRole('button', { name: /^Standard adjustments/ }).click();
    await expect(page.locator('.adjustment-table')).toHaveCount(2);
    await check(page, 'adjustments');
    await page.getByRole('searchbox', { name: 'Search' }).fill('game pricing');
    await page.getByText(/values of GAME PRICING/).click();
    await check(page, 'adjustments, search and open list');
  });

  test('sounds and their dialogs', async ({ page }) => {
    const { number } = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, romName)))).game;
    const { sound } = soundRomList.find((game) => game.number === Number(number)) ?? {};
    test.skip(sound !== 'dcs', 'needs a game with DCS sound');
    const file = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    const [one, two] = [makeSoundRoms(), makeSoundRoms({ version: 2 })];
    const both = makeZip([one, two].flatMap(({ u2, u3 }, i) => [{ name: `${i}/u2.rom`, bytes: u2 }, { name: `${i}/u3.rom`, bytes: u3 }]));
    await loadRom(page);
    await openFromHome(page, 'Sounds');
    await expect(page.getByText('Drop the sound ROMs here')).toBeVisible();
    await check(page, 'sounds without files');
    await page.setInputFiles('input[type=file]', file('both.zip', both));
    await expect(page.getByRole('dialog', { name: 'Choose a version' })).toBeVisible();
    await check(page, 'sounds, choose version dialog');
    await page.keyboard.press('Escape');
    await page.setInputFiles('input[type=file]', file('u2.rom', one.u2));
    await expect(page.getByText('U2 loaded, U3 is missing')).toBeVisible();
    await check(page, 'sounds, some files are missing');
    await page.setInputFiles('input[type=file]', file('u2.rom', one.u2));
    await expect(page.getByRole('alertdialog', { name: 'Sound ROMs' })).toBeVisible();
    await check(page, 'sounds, message dialog');
    await page.keyboard.press('Escape');
    await page.setInputFiles('input[type=file]', file('u2.rom', two.u2));
    await expect(page.getByRole('alertdialog', { name: 'Use these sound ROMs?' })).toBeVisible();
    await check(page, 'sounds, question dialog');
    await page.keyboard.press('Escape');
    await page.setInputFiles('input[type=file]', file('u3.rom', one.u3));
    await expect(page.getByRole('heading', { name: 'Track 0000' })).toBeVisible();
    await check(page, 'sounds, tracks');
    await page.getByRole('button', { name: /^Sounds/ }).click();
    await expect(page.locator('.sound-table tbody tr')).toHaveCount(2);
    await check(page, 'sounds, list');
  });

  test('importing sounds', async ({ page }) => {
    const { number } = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, romName)))).game;
    const { sound } = soundRomList.find((game) => game.number === Number(number)) ?? {};
    test.skip(sound !== 'dcs', 'needs a game with DCS sound');
    const file = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    const { u2, u3 } = makeSoundRoms({ roomy: true });
    await loadRom(page);
    await openFromHome(page, 'Sounds');
    await page.setInputFiles('input[type=file]', [file('u2.rom', u2), file('u3.rom', u3)]);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import sounds' }).click();
    const wav = makeWav({ seconds: 1 });
    await (await chooser).setFiles([file('102000.wav', wav), file('100010.wav', wav.subarray(0, 9)), file('other.wav', wav)]);
    const dialog = page.getByRole('dialog', { name: 'Import sounds' });
    await expect(dialog.getByRole('button', { name: 'Replace 1 sound' })).toBeEnabled();
    await dialog.getByRole('button', { name: '102000' }).click();
    await dialog.getByText('Parts of the sound').click();
    await dialog.getByRole('button', { name: 'Add a part' }).click();
    await dialog.getByText('Frequencies', { exact: true }).click();
    await expect(dialog.getByRole('button', { name: 'Replace 1 sound' })).toBeEnabled();
    await check(page, 'sounds, import dialog');
    await dialog.getByRole('button', { name: '100010' }).click();
    await check(page, 'sounds, import dialog, file that can\'t be used');
    await dialog.getByRole('button', { name: 'Replace 1 sound' }).click();
    await page.getByRole('button', { name: /^Sounds \(/ }).click();
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();
    await check(page, 'sounds, list with a change');
    await page.getByRole('button', { name: /^Tracks \(/ }).click();
    await page.getByRole('button', { name: 'Edit track 0000' }).click();
    const track = page.getByRole('dialog', { name: 'Edit track 0000' });
    await check(page, 'sounds, edit track dialog');
    await track.getByRole('combobox', { name: 'Sound in row 1' }).fill('100010');
    await track.getByRole('combobox', { name: 'Sound in row 1' }).press('Enter');
    await expect(track).toContainText('Cut off after');
    await check(page, 'sounds, edit track dialog with a change');
    await track.getByRole('button', { name: 'Add level' }).click();
    await track.getByRole('button', { name: 'Repeat rows' }).click();
    await expect(track.getByRole('status')).toContainText('played 2 times');
    await check(page, 'sounds, edit track dialog with levels and a repeated part');
    await track.getByRole('button', { name: 'Change track' }).click();
    await check(page, 'sounds, list with a changed track');
    await page.getByRole('button', { name: 'Save ROM', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
    await check(page, 'sounds, save dialog');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Replace sound ROMs' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await check(page, 'sounds, lose changes dialog');
  });

  // Those that are made up aren't for any known game, so they can be added to all
  test('sounds from before DCS', async ({ page }) => {
    const file = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
    const { u18, u15 } = makeOlderSoundRoms();
    await loadRom(page);
    await openFromHome(page, 'Sounds');
    await page.setInputFiles('input[type=file]', file('u15.rom', u15));
    await expect(page.getByText('U18 is missing')).toBeVisible();
    await check(page, 'sounds from before DCS, some files are missing');
    await page.setInputFiles('input[type=file]', file('u18.rom', u18));
    await expect(page.getByRole('heading', { name: 'Track 01' })).toBeVisible();
    await check(page, 'sounds from before DCS, tracks');
    for (const [name, bytes, text] of [
      ['changed.fur', readFileSync(join(import.meta.dirname, '../files/saved-by-furnace.fur')), 'There is room for the song.'],
      ['damaged.fur', [1, 2, 3], 'It isn\'t a song from Furnace'],
    ]) {
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Replace track 01 with a file from Furnace' }).click();
      await (await chooser).setFiles(file(name, bytes));
      await expect(page.getByRole('dialog')).toContainText(text);
      await check(page, `sounds from before DCS, ${name}`);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
    }
    await page.getByRole('button', { name: /^Sounds \(/ }).click();
    await expect(page.locator('.sound-table tbody tr')).toHaveCount(3);
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Replace sound BC:412C' }).click();
    await (await chooser).setFiles({ name: 'tone.wav', mimeType: 'audio/wav', buffer: makeWav({ seconds: 0.05 }) });
    await expect(page.getByRole('dialog').getByRole('status')).toContainText('The new sound takes');
    await check(page, 'sounds from before DCS, import');
    await page.getByRole('dialog').getByRole('button', { name: 'Replace', exact: true }).click();
    await expect(page.locator('.sound-table .changed')).toHaveCount(1);
    await check(page, 'sounds from before DCS, list');
  });

  test('settings, checksum and unload warning', async ({ page }) => {
    await loadRom(page);
    await openFromHome(page, 'Settings');
    await check(page, 'settings');
    for (const name of ['DCSExplorer.js', 'Pin2151Explorer.js', 'Inria Sans']) {
      await page.getByText(`License of ${name}`).click();
    }
    const licenses = page.getByText('Redistribution and use in source and binary forms');
    await expect(licenses).toHaveCount(2);
    await expect(licenses.last()).toBeVisible();
    await expect(page.getByText('This Font Software is licensed under the SIL Open Font License')).toBeVisible();
    await check(page, 'settings, license');
    await backToHome(page);

    // Disabling the checksum changes the ROM, so that it can be saved and
    // unloading it warns
    await openFromHome(page, 'Checksum and metadata');
    await check(page, 'checksum and metadata');
    await page.getByRole('button', { name: 'Disable checksum' }).click();
    await expect(page.getByText('The checksum will be disabled when you save the ROM.')).toBeVisible();
    await page.locator('.bar-container').getByRole('button', { name: 'Save ROM' }).click();
    await expect(page.getByRole('dialog', { name: 'Save ROM' })).toBeVisible();
    // The checksum test is turned off, so there is nothing to ask
    await expect(page.getByRole('checkbox')).toHaveCount(0);
    await check(page, 'save dialog, checksum off');
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toBeHidden();
    await page.locator('.bar-container').getByRole('button', { name: 'Unload ROM' }).click();
    await expect(page.getByText('You have made modifications to this ROM.')).toBeVisible();
    await check(page, 'unload warning');
    await page.locator('.alert-container').getByRole('button', { name: 'Unload ROM' }).click();
    await expect(page.getByText('Drop a WPC Pinball game ROM file or a zip file here')).toBeVisible();
  });
});

test('views have a page title, move focus to the heading and describe images', async ({ page }) => {
  test.skip(!romName, `no ROM files found in ${romFolder}`);

  await withFades(page);
  await page.goto('./');
  await expect(page).toHaveTitle('Load ROM – WPC Edit');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await expect(page).toHaveTitle('Home – WPC Edit');

  await openFromHome(page, 'Full frame graphics');
  await expect(page).toHaveTitle('Full frame graphics – WPC Edit');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  const firstImage = page.locator('.list-item-fullframe').first();
  await expect(firstImage).toHaveAttribute('aria-label', /^Full frame image 0, encoding 0x[0-9A-F]{2}$/);
  await firstImage.click();
  await expect(page.locator('.modal-container [role=img]').first()).toHaveAttribute('aria-label', /^Image 0, encoding 0x[0-9A-F]{2}/);
  await page.keyboard.press('Escape');
  await backToHome(page);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();

  await openFromHome(page, 'Sprites and fonts');
  await expect(page).toHaveTitle('Sprites and fonts – WPC Edit');
  await expect(page.locator('.list-item-sprite').first()).toHaveAttribute('aria-label', /^Sprite 0x[0-9A-F]{2}.*, table \d+$/);
  await backToHome(page);

  await openFromHome(page, 'Strings');
  await expect(page).toHaveTitle('Strings – WPC Edit');
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  await expect(page.getByRole('columnheader', { name: 'Text' })).toBeVisible();
});
