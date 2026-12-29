// Screen tests of what happens when the app starts again with a ROM open.
import { expect, test } from '@playwright/test';
import { existsSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { readSaved, writeSaved } from './browserStorage.mjs';

// The same ROM folder as in ../romFiles.js (which Playwright cannot load,
// because this package is not an ES module package)
const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];

test.beforeEach(async ({ page }) => {
  test.skip(romFiles.length === 0, `no ROM files found in ${romFolder}`);
  await page.goto('./');
  await page.setInputFiles('input[type=file]', join(romFolder, romFiles[0]));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await expect(page.locator('.navigation')).toBeVisible();
});

test('changes that can\'t be made again are kept until the user removes them', async ({ page }) => {
  const changes = [{ type: 'game', name: 'MY GAME' }, { type: 'edit', key: 'no/such/string', text: 'LOST TEXT' }];
  await writeSaved(page, 'romEdits', { changes, checksumChoice: null });
  await page.reload();

  const dialog = page.getByRole('alertdialog', { name: 'Some changes are missing' });
  await expect(dialog).toContainText('could not make one of your changes again');
  await expect(dialog.getByRole('listitem')).toHaveText(['The text “LOST TEXT”']);
  await expect(dialog.getByRole('button', { name: 'Keep for later' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(page.locator('.bar-container')).toContainText('MY GAME');
  expect((await readSaved(page, 'romEdits')).changes).toEqual(changes);

  // They are asked about again the next time
  await page.reload();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(async () => (await readSaved(page, 'romEdits')).changes).toEqual(changes.slice(0, 1));
  await page.reload();
  await expect(page.locator('.bar-container')).toContainText('MY GAME');
  await expect(dialog).toBeHidden();
});

test('a ROM that the browser has removed is not shown as open', async ({ page }) => {
  await writeSaved(page, 'currentRomData', null);
  await page.reload();
  const dialog = page.getByRole('alertdialog', { name: 'Error' });
  await expect(dialog).toContainText(`${romFiles[0]} is not open any more. The browser has removed`);
  await dialog.getByRole('button', { name: 'OK' }).click();
  await expect(page.getByText('Drop a WPC Pinball game ROM file or a zip file here')).toBeVisible();
  await expect(page.locator('.bar-title')).toHaveText('Load ROM');
  await page.reload();
  await expect(page.getByText('Drop a WPC Pinball game ROM file or a zip file here')).toBeVisible();
  await expect(dialog).toBeHidden();
});

test('the app tells when the browser can\'t keep the work', async ({ page }) => {
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    };
  });
  await page.locator('.navigation').getByText('Checksum and metadata').click();
  await page.getByRole('button', { name: 'Disable checksum' }).click();
  const notice = page.getByRole('alert').filter({ hasText: 'Your work can\'t be kept in this browser' });
  await expect(notice).toBeVisible();
  // It is below the view, not on top of it
  const [view, bar] = await Promise.all([page.locator('.views').boundingBox(), page.locator('.notices').boundingBox()]);
  expect(view.y + view.height).toBeLessThanOrEqual(bar.y + 0.5);
  await notice.getByRole('button', { name: 'Close' }).click();
  await expect(notice).toBeHidden();
});
