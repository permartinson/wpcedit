/**
 * A game is opened from a zip file, chosen among several versions, and from
 * several files at once.
 *
 * ROM files are never committed; they are read from WPCEDIT_ROMS or
 * ../js/wpcedit.js/roms.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { WPCEdit } from 'wpcedit';
import { makeZip } from '../makeZip.mjs';

const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];
const readRom = (name) => new Uint8Array(readFileSync(join(romFolder, name)));
const upload = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
const soundRom = new Uint8Array(0x80000).fill(1);

const chooseFiles = (page, ...files) => page.setInputFiles('input[type=file]', files);
const agree = (page) => page.getByRole('button', { name: 'I understand and agree' }).click();

test('a zip file without a game ROM gives an error, and another can be chosen', async ({ page }) => {
  await page.goto('./');
  const error = page.getByRole('alertdialog', { name: 'Error' });
  const ok = error.getByRole('button', { name: 'OK' });

  await chooseFiles(page, upload('sound.zip', makeZip([{ name: 'u2.rom', bytes: soundRom }])));
  await expect(error).toContainText('There is no WPC game ROM here.');
  await ok.click();
  await chooseFiles(page, upload('manual.zip', makeZip([{ name: 'manual.pdf', bytes: soundRom.subarray(0, 99) }])));
  await expect(error).toContainText('There are no ROM files in manual.zip.');
  await ok.click();
  await expect(error).toBeHidden();
  await expect(page).toHaveTitle('Load ROM – WPC Edit');
});

test('a game is opened from a zip file, and saved with its own name', async ({ page }) => {
  test.skip(romFiles.length === 0, `no ROM files found in ${romFolder}`);
  const [name] = romFiles;
  await page.goto('./');
  const zip = makeZip([{ name: `folder/${name}`, bytes: readRom(name), method: 'imploded' }, { name: 'License.pdf', bytes: soundRom }]);
  await chooseFiles(page, upload('game.zip', zip), upload('sound.rom', soundRom));
  await agree(page);
  await expect(page.locator('.navigation')).toBeVisible();
  await expect(page.locator('.bar-container .filename')).toContainText(name);
  await expect(page.locator('.bar-container .filename')).not.toContainText('folder');

  // The game is still there after a reload
  await page.reload();
  await expect(page.locator('.bar-container .game-name')).not.toBeEmpty();
});

test('the game is chosen when there are several', async ({ page }) => {
  test.skip(romFiles.length < 2, `needs two ROM files in ${romFolder}`);
  const [first, second] = romFiles;
  const { version } = WPCEdit.load(readRom(second)).game;
  const zip = upload('games.zip', makeZip([{ name: `a/${first}`, bytes: readRom(first) }, { name: `b/${second}`, bytes: readRom(second) }]));
  await page.goto('./');
  await chooseFiles(page, zip);
  const dialog = page.getByRole('dialog', { name: 'Choose a game ROM' });
  const choices = dialog.getByRole('listitem').getByRole('button');
  await expect(choices).toHaveCount(2);
  await expect(choices.first()).toBeFocused();

  // Nothing is opened when the window is closed
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page).toHaveTitle('Load ROM – WPC Edit');

  await chooseFiles(page, zip);
  await expect(choices.first()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(choices.last()).toBeFocused();
  await expect(choices.last()).toContainText(`version ${version}`);
  await expect(choices.last()).toContainText(`games.zip/b/${second}`);
  await page.keyboard.press('Enter');
  await agree(page);
  await expect(page.locator('.bar-container .filename')).toContainText(second);
});
