/**
 * The Sounds view: sound ROMs come with the game or are added in the view,
 * and the sounds and tracks are listed, played and exported.
 *
 * The sound ROMs are made up. The game ROM is read from WPCEDIT_ROMS or
 * ../js/wpcedit.js/roms, and is never committed.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { WPCEdit } from 'wpcedit';
import { readZip } from '../../src/helpers/zip.js';
import { soundRomList } from '../../src/helpers/soundRomList.js';
import { makeSoundRoms } from '../makeSoundRoms.mjs';
import { makeZip } from '../makeZip.mjs';

const romFolder = resolve(process.env.WPCEDIT_ROMS ?? join(import.meta.dirname, '../../../js/wpcedit.js/roms'));
const romFiles = existsSync(romFolder) ? readdirSync(romFolder).filter((name) => /\.rom$/i.test(name)).sort() : [];
const readRom = (name) => new Uint8Array(readFileSync(join(romFolder, name)));
const upload = (name, bytes) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(bytes) });
const { u2, u3 } = makeSoundRoms();
const other = makeSoundRoms({ version: 2 });

// The first game with this kind of sound, see src/helpers/soundRomList.js
const findRom = (sound) => romFiles.find((name) => {
  const { number } = WPCEdit.load(readRom(name)).game;
  return soundRomList.find((game) => game.number === Number(number))?.sound === sound;
});

const addFiles = (page, ...files) => page.setInputFiles('input[type=file]', files);
const trackRows = (page) => page.locator('.track');
const rows = (page) => page.locator('.sound-table tbody tr');

async function openGame(page, ...files) {
  await page.goto('./');
  await addFiles(page, ...files);
  await page.getByRole('button', { name: 'I understand and agree' }).click();
  await openSounds(page);
}

async function openSounds(page) {
  await page.locator('.navigation').getByText('Sounds').click();
  await expect(page).toHaveTitle('Sounds – WPC Edit');
}

async function download(page, button) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name: button }).click();
  const file = await waiting;
  return { name: file.suggestedFilename(), bytes: new Uint8Array(readFileSync(await file.path())) };
}

test.describe('sounds', () => {
  const romName = findRom('dcs');
  test.beforeEach(() => {
    test.skip(!romName, `no game with DCS sound found in ${romFolder}`);
  });

  test('come from the same zip as the game', async ({ page }) => {
    await openGame(page, upload('game.zip', makeZip([
      { name: 'game/game.rom', bytes: readRom(romName) }, { name: 'sound/u2.rom', bytes: u2 }, { name: 'sound/u3.rom', bytes: u3 },
    ])));
    await expect(trackRows(page)).toHaveCount(2);
    await expect(page.locator('input[type=file]')).toHaveCount(0);
  });

  test('are added one file at a time, and kept until the ROM is unloaded', async ({ page }) => {
    await openGame(page, upload(romName, readRom(romName)));
    await expect(page.getByText('Drop the sound ROMs here')).toBeVisible();
    await addFiles(page, upload('u3.rom', u3));
    await expect(page.getByText(/^U3 loaded\. U2 is missing/)).toBeVisible();
    await addFiles(page, upload('u2.rom', u2));
    await expect(trackRows(page)).toHaveCount(2);
    await expect(page.getByText(/couldn't check that these sound ROMs are for .*: u2\.rom and u3\.rom\./)).toBeVisible();

    await page.reload();
    await openSounds(page);
    await expect(trackRows(page)).toHaveCount(2);

    await page.getByRole('button', { name: 'Unload ROM' }).click();
    await expect(page).toHaveTitle('Load ROM – WPC Edit');
    // The Sounds view fades out, with a file field of its own
    await page.getByLabel('Choose WPC Pinball game ROM files or zip files').setInputFiles(upload(romName, readRom(romName)));
    await openSounds(page);
    await expect(page.getByText('Drop the sound ROMs here')).toBeVisible();
  });

  test('are replaced only after a question', async ({ page }) => {
    await openGame(page, upload(romName, readRom(romName)), upload('u3.rom', u3));
    const question = page.getByRole('alertdialog', { name: 'Use these sound ROMs?' });
    const file = page.getByText('U3: ');
    await addFiles(page, upload('new.rom', other.u3));
    await expect(question).toContainText('U3 is already loaded, in another version.');
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(file).toHaveText('U3: u3.rom');
    await addFiles(page, upload('new.rom', other.u3));
    await question.getByRole('button', { name: 'Use them' }).click();
    await expect(file).toHaveText('U3: new.rom');

    // Two versions in one zip: one is chosen
    const versions = [{ u2, u3 }, other].flatMap((rom, i) => [{ name: `v${i}/u2.rom`, bytes: rom.u2 }, { name: `v${i}/u3.rom`, bytes: rom.u3 }]);
    await addFiles(page, upload('versions.zip', makeZip(versions)));
    await page.getByRole('dialog', { name: 'Choose a version' }).getByRole('button', { name: /v1/ }).click();
    await expect(trackRows(page)).toHaveCount(2);
    await page.getByRole('button', { name: 'Replace sound ROMs' }).click();
    await expect(page.getByText('Drop the sound ROMs here')).toBeVisible();
  });

  test('are played, listed and exported', async ({ page }) => {
    await openGame(page, upload(romName, readRom(romName)), upload('u2.rom', u2), upload('u3.rom', u3));
    const showTracks = page.getByRole('button', { name: 'Tracks (2)' });
    await expect(showTracks).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Sounds (2)' }).click();
    await expect(rows(page).first()).toContainText('100010');
    await expect(rows(page).first()).toContainText('repeats');

    // One sound at a time, and none before a click
    await expect(page.getByRole('button', { name: /^Stop sound/ })).toHaveCount(0);
    await page.getByRole('button', { name: 'Play sound 100010' }).click();
    await page.getByRole('button', { name: 'Play sound 100030' }).click();
    await expect(page.getByRole('button', { name: /^Stop sound/ })).toHaveCount(1);
    // It ends by itself after 0.4 seconds
    await expect(page.getByRole('button', { name: /^Stop sound/ })).toHaveCount(0);

    const wav = await download(page, 'Export sound 100030 as WAV');
    expect(wav.name).toBe('100030.wav');
    expect(new TextDecoder().decode(wav.bytes.subarray(0, 4))).toBe('RIFF');

    const names = async ({ bytes }) => (await readZip(bytes)).map(({ name }) => name);
    const base = romName.replace(/\.[^.]+$/, '');
    const all = await download(page, 'Export all sounds');
    expect(all.name).toBe(`${base}-sounds.zip`);
    expect(await names(all)).toEqual(['100010.wav', '100030.wav', 'sounds.txt', 'tracks.txt']);
    const list = await download(page, 'Export track list');
    expect(list.name).toBe(`${base}-tracks.txt`);
    expect(new TextDecoder().decode(list.bytes)).toContain('Track 0001');

    await showTracks.click();
    await expect(page.locator('.track').first()).toContainText(/Intro.*100030.*Loop.*100010/s);
    await page.getByRole('button', { name: 'Play track 0001' }).click();
    await expect(page.getByRole('button', { name: 'Stop track 0001' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Play track 0001' })).toBeVisible();
    const track = await download(page, 'Export track 0001 as WAV');
    expect(track.name).toBe(`${base}-track-0001.wav`);
    // 51 frames of 240 samples with 2 bytes each, after 44 bytes
    expect(track.bytes).toHaveLength(44 + 51 * 480);
    const parts = await download(page, 'Export the parts of track 0001 as a zip file');
    expect(parts.name).toBe(`${base}-track-0001-parts.zip`);
    expect(await names(parts)).toEqual(['100030.wav', 'track-0001.txt']);
    const allTracks = await download(page, 'Export all tracks');
    expect(allTracks.name).toBe(`${base}-tracks.zip`);
    expect(await names(allTracks)).toEqual(['track-0000.wav', 'track-0001.wav', 'tracks.txt']);
    await page.getByRole('searchbox', { name: 'Search' }).fill('100010');
    await expect(page.getByRole('status')).toHaveText('1 track found');
  });
});

test('a game from before the DCS sound system says so, and asks for nothing', async ({ page }) => {
  const romName = findRom('before-dcs');
  test.skip(!romName, `no such game found in ${romFolder}`);
  await openGame(page, upload(romName, readRom(romName)));
  await expect(page.getByText('This game is from before the DCS sound system')).toBeVisible();
  await expect(page.locator('input[type=file]')).toHaveCount(0);
});
