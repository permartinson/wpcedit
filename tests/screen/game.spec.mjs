/**
 * The highscores, and the name and version of the game under Checksum and
 * metadata, are shown, changed, undone and saved. The saved file is read with
 * the WPCEdit.js library and checked. One game shows a version such as 1.0,
 * the other a version such as L-5.
 *
 * ROM files are never committed; they are read from WPCEDIT_ROMS or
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
const games = [
  { id: '3922df00e7', game: 'Medieval Madness', version: '1.0', newVersion: '1.23' },
  { id: 'ab323980b9', game: 'Fish Tales', version: '5', newVersion: '12' },
];

const inDigits = (score) => score.toLocaleString('en-US');

for (const { id, game, version, newVersion } of games) {
  const romName = romFiles.find((name) => sha1(readFileSync(join(romFolder, name))).startsWith(id));

  test(`the name, version and highscores of ${game} are changed and saved`, async ({ page }) => {
    test.skip(!romName, `${game} not found in ${romFolder}`);
    const rom = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, romName))));
    const { name } = rom.game;
    const unit = rom.highScores.unit;
    const before = [...rom.highScores];

    await page.goto('./');
    await page.setInputFiles('input[type=file]', join(romFolder, romName));
    await page.getByRole('button', { name: 'I understand and agree' }).click();
    // The name is shown at the top in every view
    const topBar = page.locator('.bar-container');
    await expect(topBar.getByText(name, { exact: true })).toBeVisible();
    const open = async (view) => {
      if (await page.getByRole('button', { name: 'Back' }).isVisible()) {
        await page.getByRole('button', { name: 'Back' }).click();
      }
      await page.locator('.navigation').getByText(view, { exact: true }).click();
      await expect(page).toHaveTitle(`${view} – WPC Edit`);
    };

    await open('Checksum and metadata');
    const info = page.locator('.metadata-list');
    await expect(info).toHaveText(`Name${name}Number${rom.game.number}Version${version}`);

    // Name and version: a problem is shown by its field, and nothing changes
    await page.getByRole('button', { name: 'Edit name and version' }).click();
    const nameDialog = page.getByRole('dialog', { name: 'Edit name and version' });
    const nameField = nameDialog.getByRole('textbox', { name: 'Name' });
    const versionField = nameDialog.getByRole('textbox', { name: 'Version' });
    await expect(nameField).toHaveValue(name);
    await expect(versionField).toHaveValue(version);
    await nameField.fill('A NAME OF 16 CH.');
    await versionField.fill('A');
    await nameDialog.getByRole('button', { name: 'Save' }).click();
    await expect(versionField).toBeFocused();
    await expect(versionField).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('0 changes')).toBeVisible();
    await versionField.fill(newVersion);
    await nameDialog.getByRole('button', { name: 'Save' }).click();
    await expect(nameDialog).toBeHidden();
    await expect(info).toHaveText(`NameA NAME OF 16 CH.Number${rom.game.number}Version${newVersion}`);
    await expect(topBar.getByText('A NAME OF 16 CH.')).toBeVisible();
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();

    // Highscores: the champion can't be lower than highscore 1
    await open('Highscores');
    const rows = page.locator('.score-table tbody tr');
    await expect(rows).toHaveCount(5);
    for (const [index, { initials, score }] of before.entries()) {
      await expect(rows.nth(index)).toContainText(`${initials}${inDigits(score)}`);
    }
    await page.getByRole('button', { name: 'Edit highscores' }).click();
    const scoresDialog = page.getByRole('dialog', { name: 'Edit highscores' });
    const field = (place, label) => scoresDialog.getByRole('group', { name: place }).getByRole('textbox', { name: label });
    await field('Grand Champion', 'Initials').fill('per');
    await field('Grand Champion', 'Score').fill(String(before[1].score - unit));
    await scoresDialog.getByRole('button', { name: 'Save' }).click();
    await expect(field('Highscore 1', 'Score')).toHaveAccessibleDescription(/^The score can't be higher than the one above\./);
    const champion = before[0].score + unit;
    await field('Grand Champion', 'Score').fill(String(champion));
    await scoresDialog.getByRole('button', { name: 'Save' }).click();
    await expect(scoresDialog).toBeHidden();
    await expect(rows.nth(0)).toContainText(`PER${inDigits(champion)}`);
    await expect(page.getByText('2 changes')).toBeVisible();

    // Undo takes back the highscores, but not the name
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(rows.nth(0)).toContainText(`${before[0].initials}${inDigits(before[0].score)}`);
    await expect(topBar.getByText('A NAME OF 16 CH.')).toBeVisible();
    await page.getByRole('button', { name: 'Edit highscores' }).click();
    await field('Highscore 4', 'Initials').fill('A B');
    await field('Highscore 4', 'Initials').press('Enter');
    await expect(rows.nth(4)).toContainText(`A B${inDigits(before[4].score)}`);

    // Saving gives a ROM with the changes and a valid checksum
    await topBar.getByRole('button', { name: 'Save ROM' }).click();
    const saveDialog = page.getByRole('dialog', { name: 'Save ROM' });
    await expect(saveDialog.getByText('2 changes will be saved.')).toBeVisible();
    const download = page.waitForEvent('download');
    await saveDialog.getByRole('button', { name: 'Save' }).click();
    const saved = WPCEdit.load(new Uint8Array(readFileSync(await (await download).path())));
    expect(saved.game.name).toBe('A NAME OF 16 CH.');
    expect(saved.game.version).toBe(newVersion);
    expect(saved.checksum.isValid).toBe(true);
    expect([...saved.highScores]).toEqual(before.map((place, index) => (index === 4 ? { ...place, initials: 'A B' } : place)));

    // The changes are still there when the page is loaded again
    await page.reload();
    await expect(topBar.getByText('A NAME OF 16 CH.')).toBeVisible();

    // The checksum view says where the version of the game is changed
    await page.locator('.navigation').getByText('Checksum and metadata').click();
    if (version.includes('.')) {
      await expect(page.getByText(`It shows version ${newVersion}, which you change under Metadata below.`)).toBeVisible();
    } else {
      await expect(page.getByText('This game shows the version byte as its version')).toBeVisible();
      await expect(page.getByRole('spinbutton', { name: 'Desired game version' })).toHaveValue(newVersion);
      // A new version under Metadata is also the one for the checksum
      await page.getByRole('button', { name: 'Edit name and version' }).click();
      await versionField.fill('13');
      await versionField.press('Enter');
      await page.getByRole('button', { name: 'Update checksum' }).click();
      await expect(page.getByText('The version byte matches the current checksum')).toBeVisible();
      await expect(info).toContainText('Version13');
    }
  });
}

test('highscores that are different in some countries are shown', async ({ page }) => {
  const isDifferent = (name) => WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, name)))).highScores.variants.length > 0;
  const romName = romFiles.find(isDifferent);
  test.skip(!romName, `no ROM with other scores in some countries in ${romFolder}`);
  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romName));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await page.locator('.navigation').getByText('Highscores', { exact: true }).click();
  const heading = page.getByRole('heading', { name: 'Other scores in some countries' });
  await expect(heading).toBeVisible();

  // A change is for every country
  await page.getByRole('button', { name: 'Edit highscores' }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit highscores' });
  await dialog.getByRole('textbox', { name: 'Initials' }).first().fill('PER');
  await dialog.getByRole('button', { name: 'Save' }).click();
  await expect(dialog).toBeHidden();
  await expect(heading).toBeHidden();
});
