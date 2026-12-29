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

test('the buttons for the next page and image stop at the last', async ({ page }) => {
  await openRom(page);
  await page.locator('.navigation').getByText('Settings').click();
  await page.selectOption('select[name=perpage]', '3');
  await page.locator('.bar-container').getByText('Back').click();
  for (const [view, item, field] of [['Full frame graphics', '.list-item-fullframe', 'plane'], ['Sprites and fonts', '.list-item-sprite', 'sprite']]) {
    await page.locator('.navigation').getByText(view).click();
    const status = page.getByRole('status').filter({ hasText: /^Page \d+ of \d+$/ });
    const [previous, next] = ['Previous page', 'Next page'].map((name) => page.getByRole('button', { name }));
    await expect(previous).toHaveAttribute('aria-disabled', 'true');
    const pages = Number((await status.textContent()).split(' ').pop());
    expect(pages).toBeGreaterThan(1);
    for (let n = 2; n <= pages; n++) {
      await next.click();
      await expect(status).toHaveText(`Page ${n} of ${pages}`);
    }
    await expect(next).toHaveAttribute('aria-disabled', 'true');
    await next.focus();
    await page.keyboard.press('Enter');
    await expect(status).toHaveText(`Page ${pages} of ${pages}`);
    await expect(next).toBeFocused();

    await expect(page.locator(item).last()).toBeVisible();
    await page.locator(item).last().click();
    const title = page.getByRole('dialog').getByText(new RegExp(`^This ${field}, index \\d+$`));
    const last = await title.textContent();
    for (const key of ['ArrowRight', 'Shift+ArrowRight']) {
      await page.keyboard.press(key);
      await expect(title).toHaveText(last);
    }
    await page.keyboard.press('ArrowLeft');
    await expect(title).not.toHaveText(last);
    // Two steps are more than there are left
    await page.keyboard.press('Shift+ArrowRight');
    await expect(title).toHaveText(last);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Go to first page' }).click();
    await expect(status).toHaveText(`Page 1 of ${pages}`);
    await page.locator('.bar-container').getByText('Back').click();
  }
});
