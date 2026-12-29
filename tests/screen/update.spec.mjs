// Screen test of a new version of the app. The built app is served from a small
// server of its own, where the service worker can change while the test runs.
import { expect, test } from '@playwright/test';
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';

const dist = resolve(import.meta.dirname, '../../dist');
const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };

let server;
let version;

test.beforeEach(async () => {
  version = 1;
  server = createServer((request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname.replace(/^\/wpcedit\/?/, '');
    const file = join(dist, path);
    const found = path !== '' && file.startsWith(dist) && existsSync(file) && statSync(file).isFile() ? file : join(dist, 'index.html');
    response.setHeader('Content-Type', types[extname(found)] ?? 'application/octet-stream');
    response.setHeader('Cache-Control', 'no-store');
    response.end(path === 'service-worker.js' ? `${readFileSync(found, 'utf8')}\n// version ${version}` : readFileSync(found));
  });
  await new Promise((done) => server.listen(0, done));
});

test.afterEach(() => server.close());

test('a new version is announced, and used when the user wants it', async ({ page, context }) => {
  test.skip(romFiles.length === 0, `no ROM files found in ${romFolder}`);
  const url = `http://localhost:${server.address().port}/wpcedit/`;
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload(); // the service worker takes over at the second visit
  await page.setInputFiles('input[type=file]', join(romFolder, romFiles[0]));
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await page.locator('.navigation').getByText('Checksum and metadata').click();
  await page.getByRole('button', { name: 'Disable checksum' }).click();
  const other = await context.newPage();
  await other.goto(url);
  const notice = (tab) => tab.locator('.notice').filter({ hasText: 'There is a new version of WPC Edit' });
  await expect(notice(page)).toBeHidden();

  version = 2;
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((registration) => registration.update()).then(() => true));
  await expect(notice(page)).toBeVisible();
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(results.violations).toEqual([]);

  await page.evaluate(() => { window.isOldPage = true; });
  await other.evaluate(() => { window.isOldPage = true; });
  await notice(page).getByRole('button', { name: 'Update now' }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.isOldPage).catch(() => true)).toBeUndefined();
  // The ROM and the change are there, and there is nothing more to update
  await expect(page.locator('.bar-container').getByRole('button', { name: 'Save ROM' })).toBeVisible();
  await expect(notice(page)).toBeHidden();

  // The other tab isn't loaded again by itself
  expect(await other.evaluate(() => window.isOldPage)).toBe(true);
  await notice(other).getByRole('button', { name: 'Update now' }).click();
  await expect.poll(() => other.evaluate(() => window.isOldPage).catch(() => true)).toBeUndefined();
  await expect(notice(other)).toBeHidden();
});
