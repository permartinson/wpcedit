// Screen tests of the lists of images.
import { expect, test } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

// The same ROM folder as in ../romFiles.js (which Playwright cannot load,
// because this package is not an ES module package)
const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];

// Counts how often the page stops loading
const countStops = () => {
  window.stopCount = 0;
  const stop = window.stop.bind(window);
  window.stop = () => {
    window.stopCount++;
    stop();
  };
};

async function openRom(page) {
  await page.addInitScript(countStops);
  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romFiles[0]));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
}

test.beforeEach(() => {
  test.skip(romFiles.length === 0, `no ROM files found in ${romFolder}`);
});

test('drawing the images does not stop the page from loading', async ({ page }) => {
  await openRom(page);
  for (const [view, item] of [['Full frame graphics', '.list-item-fullframe'], ['Sprites and fonts', '.list-item-sprite']]) {
    await page.locator('.navigation').getByText(view).click();
    await expect(page.locator(`${item} canvas`).first()).toBeVisible();
    // Those further down are drawn when they come into view
    const last = page.locator(item).last();
    await expect(last.locator('canvas')).toHaveCount(0);
    await last.scrollIntoViewIfNeeded();
    await expect(last.locator('canvas')).toBeVisible();
    await page.locator('.bar-container').getByText('Back').click();
  }
  expect(await page.evaluate(() => window.stopCount)).toBe(0);
});
