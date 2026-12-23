/**
 * The Game adjustments view shows the adjustments that the WPCEdit.js library
 * reads, in two groups, and the search finds them. One game is from 1992, the
 * other from 1997.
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
  { id: '3922df00e7', game: 'Medieval Madness', row: ['STARTING CASTLE', 'RANDOM', "RANDOM · F. D'GRIMM · H. HURTZ · D. BOURBON · S. PSYCHO · E. EGO"] },
  { id: 'ab323980b9', game: 'Fish Tales', row: ['BALLS PER GAME', '3Depends on country, also 5', '1 to 10'] },
];

for (const { id, game, row } of games) {
  const romName = romFiles.find((name) => sha1(readFileSync(join(romFolder, name))).startsWith(id));

  test(`the adjustments of ${game} are shown and searched`, async ({ page }) => {
    test.skip(!romName, `${game} not found in ${romFolder}`);
    const { adjustments } = WPCEdit.load(new Uint8Array(readFileSync(join(romFolder, romName))));
    const names = (group) => adjustments[group].map((adjustment) => adjustment.name);

    await page.goto('./');
    await page.setInputFiles('input[type=file]', join(romFolder, romName));
    await page.getByRole('button', { name: 'I understand and agree' }).click();
    await page.locator('.navigation').getByText('Game adjustments', { exact: true }).click();
    await expect(page).toHaveTitle('Game adjustments – WPC Edit');

    // The feature adjustments are open and the standard ones closed
    const group = (name) => page.getByRole('region', { name });
    const feature = group(/^Feature adjustments/);
    const standard = group(/^Standard adjustments/);
    await expect(feature.getByRole('rowheader')).toHaveText(names('game'));
    await expect(standard.getByRole('table')).toBeHidden();
    await standard.getByRole('button').click();
    await expect(standard.getByRole('rowheader')).toHaveText(names('standard'));
    await expect(page.getByRole('status')).toHaveText(`${names('game').length + names('standard').length} adjustments`);

    const [name, defaultText, values] = row;
    const shownRow = page.getByRole('row').filter({ has: page.getByRole('rowheader', { name, exact: true }) });
    await expect(shownRow.getByRole('cell')).toHaveText([defaultText, values]);

    // A long list of values is closed until it is opened. Its default value
    // is one that depends on the country.
    await page.getByRole('searchbox', { name: 'Search' }).fill('game pricing');
    await expect(page.getByRole('status')).toHaveText('1 adjustment found');
    await expect(feature).toBeHidden();
    const pricing = standard.getByRole('row').last();
    await expect(pricing).toContainText('Depends on country');
    await expect(pricing.getByRole('listitem')).toHaveCount(0);
    await pricing.getByText(/values of GAME PRICING/).click();
    const { choices } = adjustments.standard.find((adjustment) => adjustment.name === 'GAME PRICING');
    await expect(pricing.getByRole('listitem')).toHaveText(choices);

    // Nothing found, and back to the groups as they were
    await page.getByRole('searchbox', { name: 'Search' }).fill('no such adjustment');
    await expect(page.getByRole('status')).toHaveText('0 adjustments found');
    await page.getByRole('searchbox', { name: 'Search' }).fill('');
    await expect(feature.getByRole('table')).toBeVisible();
  });
}
