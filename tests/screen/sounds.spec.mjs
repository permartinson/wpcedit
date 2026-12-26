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
import { DCSExplorer } from 'dcsexplorer';
import { Pin2151Explorer } from 'pin2151explorer';
import { WPCEdit } from 'wpcedit';
import { readZip } from '../../src/helpers/zip.js';
import { soundRomList } from '../../src/helpers/soundRomList.js';
import { readFurnaceFile } from '../furnaceReader.mjs';
import { makeOlderSoundRoms } from '../makeOlderSoundRoms.mjs';
import { makeSoundRoms } from '../makeSoundRoms.mjs';
import { makeWav } from '../makeWav.mjs';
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
  await page.getByRole('button', { name: button, exact: true }).click();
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
    await expect(page.getByText('Drop the sound ROMs here')).toHaveCount(0);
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

  test('are replaced, undone and saved', async ({ page }) => {
    const roomy = makeSoundRoms({ roomy: true });
    const sounds = [upload('u2.rom', roomy.u2), upload('u3.rom', roomy.u3)];
    await openGame(page, upload(romName, readRom(romName)), ...sounds);
    await page.getByRole('button', { name: 'Sounds (3)' }).click();

    // One sound with any file
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Replace sound 102000' }).click();
    await (await chooser).setFiles(upload('tone.wav', makeWav({ seconds: 1 })));
    const dialog = page.getByRole('dialog', { name: 'Replace sound 102000' });
    await expect(dialog).toContainText('tone.wav replaces the sound.');
    await expect(dialog).toContainText('2.84 s shorter');
    await expect(dialog.getByRole('status')).toHaveText(/takes [\d,]+ of 1,016 bytes, with treble up to 5\.9 kHz/);
    await expect(dialog).toContainText('The file is long for this space');

    // Settings make it again
    await dialog.getByRole('combobox', { name: 'Treble up to' }).selectOption('2.9 kHz');
    await expect(dialog.getByRole('status')).toHaveText(/treble up to 2\.9 kHz/);
    await dialog.getByText('Parts of the sound').click();
    await dialog.getByRole('button', { name: 'Add a part' }).click();
    await dialog.getByRole('spinbutton', { name: 'To' }).fill('0');
    await dialog.getByRole('spinbutton', { name: 'To' }).blur();
    await expect(dialog.getByRole('alert')).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Replace', exact: true })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Remove part 1' }).click();
    await expect(dialog.getByRole('alert')).toBeHidden();
    await dialog.getByRole('button', { name: 'Automatic settings' }).click();
    await expect(dialog.getByRole('status')).toHaveText(/treble up to 5\.9 kHz/);
    await dialog.getByRole('button', { name: 'New sound in the ROM' }).click();
    await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Sound 102000 is replaced.')).toBeVisible();
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();
    const replaced = await download(page, 'Export sound 102000 as WAV');
    expect(replaced.bytes.subarray(44).some((byte) => byte !== 0)).toBe(true);

    // The change is still there after a reload, and only its file is saved
    await page.reload();
    await openSounds(page);
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save ROM', exact: true }).click();
    const saved = await download(page, 'Save');
    expect(saved.name).toBe('u3.rom');
    expect(saved.bytes).toHaveLength(roomy.u3.length);
    expect(Buffer.compare(saved.bytes, roomy.u3)).not.toBe(0);

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByText('0 changes', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save ROM', exact: true })).toHaveCount(0);
  });

  test('have tracks that get and lose sounds, levels and repeated parts', async ({ page }) => {
    await openGame(page, upload(romName, readRom(romName)), upload('u2.rom', u2), upload('u3.rom', u3));
    const dialog = page.getByRole('dialog', { name: 'Edit track 0001' });
    const button = (name) => dialog.getByRole('button', { name, exact: true });
    const status = dialog.getByRole('status');
    const steps = () => dialog.locator('.time').evaluateAll((fields) => fields.map(({ value }) => value));
    await page.getByRole('button', { name: 'Edit track 0001' }).click();
    await expect(button('Undo')).toBeDisabled();

    // The new sound is after the last one, and the end moves
    await button('Add sound after').click();
    await expect(status).toHaveText('Sound added in row 2, at 0.384 s.');
    await expect(dialog.getByRole('combobox', { name: 'Sound in row 2' })).toBeFocused();
    await page.keyboard.type('100010');
    await page.keyboard.press('Enter');
    await expect(dialog.getByRole('combobox', { name: 'Sound in row 2' })).toHaveValue('100010');
    expect(await steps()).toEqual(['0.000', '0.384', '0.768']);
    await expect(dialog).toContainText('Cut off after 0.38 s before its end.');
    await dialog.getByRole('textbox', { name: 'Start of end of the track' }).fill('1.152');
    await dialog.getByRole('textbox', { name: 'Start of end of the track' }).press('Enter');

    // On another channel it brings a level
    await dialog.getByRole('combobox', { name: 'Channel in row 2' }).selectOption('2');
    await expect(status).toHaveText('The level of the sound went along to channel 2.');
    await dialog.getByText('Show levels').click();
    await dialog.getByRole('spinbutton', { name: 'Level in row 3' }).fill('200');
    await dialog.getByRole('spinbutton', { name: 'Level in row 3' }).press('Enter');
    await expect(status).toHaveText('The level has to be from -128 to 127.');
    await dialog.getByRole('spinbutton', { name: 'Level in row 3' }).fill('90');
    await dialog.getByRole('spinbutton', { name: 'Level in row 3' }).press('Enter');

    // A level that fades, before the first sound
    await dialog.getByRole('combobox', { name: 'Row', exact: true }).selectOption('The start of the track');
    await button('Add level').click();
    await expect(dialog.getByRole('spinbutton', { name: 'Level in row 1' })).toBeFocused();
    await dialog.getByRole('combobox', { name: 'What row 1 does' }).selectOption('Raise level by');
    await dialog.getByRole('textbox', { name: 'Fade time in row 1' }).fill('soon');
    await dialog.getByRole('textbox', { name: 'Fade time in row 1' }).press('Enter');
    await expect(status).toHaveText('"soon" isn\'t a fade time in seconds.');
    await dialog.getByRole('textbox', { name: 'Fade time in row 1' }).fill('0,1');
    await dialog.getByRole('textbox', { name: 'Fade time in row 1' }).press('Enter');
    await expect(dialog.getByRole('textbox', { name: 'Fade time in row 1' })).toHaveValue('0.100');

    // Repeats everything, and undoes it
    await dialog.getByRole('combobox', { name: 'Last row to repeat' }).selectOption({ index: 4 });
    await button('Repeat rows').click();
    await expect(status).toHaveText('The rows are played 2 times. Change it under Times.');
    const repeated = await steps();
    expect(repeated.at(-1)).toBe('2.304');
    await button('Remove start of the part that repeats').click();
    await expect(status).toHaveText('The rows are no longer repeated.');
    await expect.poll(async () => (await steps()).at(-1)).toBe('1.152');
    await button('Undo').click();
    await expect.poll(steps).toEqual(repeated);

    await button('Remove sound 100030, row 3').click();
    await expect(status).toHaveText('The sound is removed. Everything else stays at its time.');
    await button('Change track').click();
    await expect(dialog).toBeHidden();
    await page.getByRole('button', { name: 'Save ROM', exact: true }).click();
    const saved = await download(page, 'Save');
    expect(DCSExplorer.load([saved.bytes, u3]).tracks.steps(1)).toEqual([
      { frame: 0, type: 'loop-start', passes: 2 },
      { frame: 0, type: 'raise-level', channel: 0, level: 100, fade: 13 },
      { frame: 50, type: 'set-level', channel: 0, level: 100 },
      { frame: 50, type: 'set-level', channel: 2, level: 90 },
      { frame: 50, type: 'play', sound: 0, channel: 2, repeats: 1 },
      { frame: 150, type: 'loop-end' },
      { frame: 150, type: 'end' },
    ]);
  });

  test('have tracks that are edited, listened to, undone and saved', async ({ page }) => {
    await openGame(page, upload(romName, readRom(romName)), upload('u2.rom', u2), upload('u3.rom', u3));
    const dialog = page.getByRole('dialog', { name: 'Edit track 0000' });
    const start = (name) => dialog.getByRole('textbox', { name: `Start of ${name}` });
    const change = dialog.getByRole('button', { name: 'Change track' });
    await page.getByRole('button', { name: 'Edit track 0000' }).click();
    await expect(change).toBeDisabled();
    await expect(dialog.locator('.time')).toHaveCount(4);

    // Moves the rest too, unless the box is unchecked. A comma is fine.
    await start('sound 100030, row 1').fill('0,2');
    await start('sound 100030, row 1').press('Enter');
    await expect(start('sound 100030, row 1')).toHaveValue('0.200');
    await expect(start('sound 100010, row 3')).toHaveValue('0.584');
    await start('sound 100030, row 1').press('ArrowUp');
    await expect(start('sound 100030, row 1')).toHaveValue('0.207');
    await dialog.getByText('Also move everything that comes after').click();
    await start('sound 100030, row 1').fill('9');
    await start('sound 100030, row 1').press('Enter');
    await expect(start('sound 100030, row 1')).toHaveValue('0.591');
    await expect(dialog.getByRole('status')).toHaveText("It can't be moved further than to 0.591 s.");
    await expect(dialog).toContainText('Not heard: cut off by 100010.');
    await start('sound 100030, row 1').fill('soon');
    await start('sound 100030, row 1').press('Enter');
    await expect(start('sound 100030, row 1')).toHaveValue('0.591');
    await expect(dialog.getByRole('status')).toHaveText('"soon" isn\'t a time in seconds.');
    await dialog.getByRole('button', { name: 'Start over' }).click();
    await expect(start('sound 100030, row 1')).toHaveValue('0.000');

    // Another sound, and more times
    const sound = dialog.getByRole('combobox', { name: 'Sound in row 1' });
    await sound.fill('123456');
    await sound.press('Enter');
    await expect(sound).toHaveValue('100030');
    await sound.fill('100010');
    await sound.press('Enter');
    await expect(dialog).toContainText('Cut off after 0.38 s by 100010');
    await dialog.getByRole('spinbutton', { name: 'Times for sound 100010, row 3' }).fill('3');
    await dialog.getByRole('spinbutton', { name: 'Times for sound 100010, row 3' }).press('Enter');
    await dialog.getByRole('button', { name: 'Play the changed track' }).click();
    await expect(dialog.getByRole('button', { name: 'Stop the changed track' })).toBeVisible();
    await change.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Track 0000 is changed.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Track 0000 changed' })).toBeVisible();

    // It is still changed after a reload, and saved in the first sound ROM
    await page.reload();
    await openSounds(page);
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Save ROM', exact: true }).click();
    const saved = await download(page, 'Save');
    expect(saved.name).toBe('u2.rom');
    expect(DCSExplorer.load([saved.bytes, u3]).tracks.steps(0)[0].sound).toBe(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByRole('heading', { name: 'Track 0000', exact: true })).toBeVisible();
  });

  test('are saved in a zip file together with a changed game ROM', async ({ page }) => {
    await openGame(page, upload(romName, readRom(romName)), upload('u2.rom', u2), upload('u3.rom', u3));
    await page.getByRole('button', { name: 'Edit track 0001' }).click();
    const track = page.getByRole('dialog', { name: 'Edit track 0001' });
    await track.getByRole('textbox', { name: 'Start of sound 100030, row 1' }).fill('0.2');
    await track.getByRole('textbox', { name: 'Start of sound 100030, row 1' }).press('Enter');
    await track.getByRole('button', { name: 'Change track' }).click();
    await page.getByRole('button', { name: 'Save ROM', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Save ROM' });
    await expect(dialog).toContainText('The changes are in u2.rom.');
    await expect(dialog.getByRole('checkbox', { name: 'Update checksum' })).toHaveCount(0);
    await dialog.getByRole('button', { name: 'Cancel' }).click();

    await page.getByRole('button', { name: 'Back' }).click();
    await page.locator('.navigation').getByText('Checksum and metadata').click();
    await page.getByRole('button', { name: 'Disable checksum' }).click();
    await page.getByRole('button', { name: 'Save ROM', exact: true }).click();
    await expect(dialog).toContainText('The changes are in the game ROM and u2.rom, which are saved in one zip file.');
    const saved = await download(page, 'Save');
    expect(saved.name).toMatch(/_\d{12}\.zip$/);
    const files = await readZip(saved.bytes, () => true);
    expect(files.map(({ name }) => name)).toEqual([expect.stringMatching(/_cs[0-9A-F]{4}\.rom$/), 'u2.rom']);
    expect(DCSExplorer.load([files[1].bytes, u3]).tracks.steps(1)[0].frame).toBe(26);
  });

  test('are replaced by the names of the files, and warn when they would be lost', async ({ page }) => {
    const roomy = makeSoundRoms({ roomy: true });
    await openGame(page, upload(romName, readRom(romName)), upload('u2.rom', roomy.u2), upload('u3.rom', roomy.u3));
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import sounds' }).click();
    const wav = makeWav({ seconds: 1 });
    await (await chooser).setFiles([upload('102000.wav', wav), upload('100010.wav', Buffer.from('not a sound')), upload('other.wav', wav)]);
    const dialog = page.getByRole('dialog', { name: 'Import sounds' });
    await expect(dialog).toContainText('Left out: other.wav.');
    await expect(dialog.getByRole('button', { name: "100010 (can't be used)" })).toBeVisible();
    await dialog.getByRole('button', { name: 'Replace 1 sound' }).click();
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Replace sound ROMs' }).click();
    const question = page.getByRole('alertdialog');
    await expect(question).toBeVisible();
    await question.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Revert all' }).click();
    await expect(page.getByText('0 changes', { exact: true })).toBeVisible();
  });

  test('from 1993 are replaced and saved, and have tracks that are edited', async ({ page }) => {
    const old = makeSoundRoms({ from1993: true, roomy: true });
    await openGame(page, upload(romName, readRom(romName)), upload('u2.rom', old.u2), upload('u3.rom', old.u3));
    await page.getByRole('button', { name: 'Edit track 0001' }).click();
    const track = page.getByRole('dialog', { name: 'Edit track 0001' });
    await track.getByRole('textbox', { name: 'Start of sound 100030, row 1' }).fill('0.2');
    await track.getByRole('textbox', { name: 'Start of sound 100030, row 1' }).press('Enter');
    await track.getByRole('button', { name: 'Change track' }).click();

    await page.getByRole('button', { name: 'Sounds (3)' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Replace sound 102000' }).click();
    await (await chooser).setFiles(upload('tone.wav', makeWav({ seconds: 1 })));
    const dialog = page.getByRole('dialog', { name: 'Replace sound 102000' });
    await expect(dialog.getByRole('status')).toHaveText(/takes [\d,]+ of 1,016 bytes/);
    await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
    await expect(page.getByText('2 changes', { exact: true })).toBeVisible();

    await page.getByRole('button', { name: 'Save ROM', exact: true }).click();
    const files = await readZip((await download(page, 'Save')).bytes, () => true);
    expect(files.map(({ name }) => name)).toEqual(['u2.rom', 'u3.rom']);
    const saved = DCSExplorer.load(files.map(({ bytes }) => bytes));
    expect(saved.tracks.steps(1)[0].frame).toBe(26);
    expect(saved.sounds.get(2).samples.some((sample) => Math.abs(sample) > 1000)).toBe(true);
  });
});

test.describe('sounds from before DCS', () => {
  const romName = findRom('before-dcs');
  const { u18, u15 } = makeOlderSoundRoms();
  test.beforeEach(() => {
    test.skip(!romName, `no game from before DCS found in ${romFolder}`);
  });
  const status = (page) => page.getByRole('status');
  const openAll = (page) => openGame(page, upload(romName, readRom(romName)), upload('u18.rom', u18), upload('u15.rom', u15));

  test('are added one file at a time', async ({ page }) => {
    await openGame(page, upload(romName, readRom(romName)));
    await expect(page.getByText('up to three for a game: U14, U15 and U18')).toBeVisible();
    await addFiles(page, upload('u15.rom', u15));
    await expect(status(page)).toContainText('U18 is missing. It tells how many there are.');
    await addFiles(page, upload('u18.rom', u18));
    await expect(status(page)).toHaveText('1 track');
    await expect(page.getByRole('heading', { name: 'Track 01' })).toBeVisible();
    await page.reload();
    await openSounds(page);
    await expect(page.getByRole('heading', { name: 'Track 01' })).toBeVisible();
  });

  test('are listed, searched and played', async ({ page }) => {
    await openAll(page);
    await expect(page.locator('.track')).toContainText('1.41 s, repeats from 0.95 s, 4 notes');
    await page.getByRole('combobox', { name: 'Play the part that repeats' }).selectOption('3 times');
    await page.getByRole('button', { name: 'Play track 01' }).click();
    await expect(status(page)).toHaveText('1 track');
    await expect(page.getByRole('button', { name: 'Stop track 01' })).toBeVisible();
    await page.getByRole('button', { name: 'Stop track 01' }).click();
    await expect(page.getByRole('button', { name: 'Play track 01' })).toBeVisible();
    await page.getByRole('button', { name: 'Sounds (3)' }).click();
    await expect(rows(page)).toHaveCount(3);
    await page.getByRole('searchbox', { name: 'Search' }).fill('42bc');
    await expect(status(page)).toHaveText('1 sound found');
  });

  test('can be replaced with a song from Furnace', async ({ page }) => {
    await openAll(page);
    const exported = await download(page, 'Export track 01 to Furnace');
    const choose = async (file) => {
      const waiting = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Replace track 01 with a file from Furnace' }).click();
      await (await waiting).setFiles(file);
    };
    const dialog = page.getByRole('dialog', { name: 'Replace track 01' });
    await choose(upload('same.fur', exported.bytes));
    await expect(dialog.getByRole('status')).toHaveText('The song is the same as in the game.');
    await expect(dialog.getByRole('button', { name: 'Play Your song in the game' })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Replace', exact: true })).toBeDisabled();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();

    await choose(upload('changed.fur', readFileSync(join(import.meta.dirname, '../files/saved-by-furnace.fur'))));
    await expect(dialog.getByRole('status')).toHaveText(/^There is room for the song\. It takes \d+ bytes, and about [\d,]+ bytes are free for it\.$/);
    await expect(dialog).toContainText('Changed: channel 1. The rest is as in the sound ROMs from the start.');
    await dialog.getByRole('button', { name: 'Play Your song in the game' }).click();
    await expect(dialog.getByRole('button', { name: 'Stop Your song in the game' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Play Your song in the game' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(status(page)).toHaveText('Track 01 is replaced.');
    const track = page.locator('.track');
    await expect(track.locator('.changed')).toHaveText('changed');
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();

    // The song that the game had can be put back
    await choose(upload('same.fur', exported.bytes));
    await expect(dialog.getByRole('status')).toHaveText(/^The song is the one that the game had from the start/);
    await dialog.getByRole('button', { name: 'Replace', exact: true }).click();
    await expect(track.locator('.changed')).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(status(page)).toHaveText('The last change is undone.');
    await expect(track.locator('.changed')).toHaveCount(1);

    await choose(upload('other.fur', new Uint8Array(50)));
    await expect(dialog.getByRole('alert')).toHaveText('It isn\'t a song from Furnace, or it is damaged.');
  });

  test('can be replaced with sound files, and saved', async ({ page }) => {
    await openAll(page);
    await page.getByRole('button', { name: 'Sounds (3)' }).click();
    const waiting = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Import sounds' }).click();
    await (await waiting).setFiles([
      upload('BC-412C.wav', makeWav({ seconds: 0.06 })), upload('BC-4000.wav', makeWav({ seconds: 0.08 })), upload('other.wav', makeWav({ seconds: 0.1 })),
    ]);
    const dialog = page.getByRole('dialog', { name: 'Import sounds' });
    await expect(dialog.getByRole('alert')).toContainText('Left out: other.wav. The name of a file has to be the address of a sound in the game, such as BC-4000.wav.');
    const replace = dialog.getByRole('button', { name: 'Replace 2 sounds' });
    await expect(replace).toBeEnabled();
    await expect(dialog.getByRole('status')).toHaveText(/^The new sound takes [\d,]+ bytes, and there is room for [\d,]+\.$/);
    await expect(dialog.getByRole('slider')).toHaveCount(1);
    await dialog.getByRole('button', { name: 'Play New sound in the ROM' }).click();
    await expect(dialog.getByRole('button', { name: 'Play New sound in the ROM' })).toBeVisible();
    await replace.click();
    await expect(status(page)).toHaveText('2 sounds are replaced.');
    await expect(page.locator('.sound-table .changed')).toHaveCount(2);

    // They are still there when the app starts again
    await page.reload();
    await openSounds(page);
    await expect(page.getByText('1 change', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Sounds (3)' }).click();
    await expect(page.locator('.sound-table .changed')).toHaveCount(2);

    // A file that is too long
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Replace sound BC:412C' }).click();
    await (await chooser).setFiles(upload('long.wav', makeWav({ seconds: 30 })));
    const single = page.getByRole('dialog', { name: 'Replace sound BC:412C' });
    await expect(single.getByRole('alert')).toHaveText(/^It is 30\.00 s long, and there is only room for [\d.]+ s\.$/);
    await expect(single.getByRole('button', { name: 'Replace', exact: true })).toBeDisabled();
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Replace sound ROMs' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Replace sound ROMs?' })).toContainText('The changes are lost');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await page.getByRole('button', { name: 'Save ROM', exact: true }).click();
    const { name, bytes } = await download(page, 'Save');
    expect(name).toMatch(/\.zip$/);
    const files = await readZip(bytes, () => true);
    const find = (other) => files.find((file) => file.name === other)?.bytes;
    const saved = Pin2151Explorer.load([find('u18.rom') ?? u18, find('u15.rom') ?? u15]);
    expect(saved.changedFiles).toEqual([]);
    expect(saved.files.every(({ checksum }) => checksum.isValid)).toBe(true);
    expect(saved.tracks.get(1).sounds[0].duration).toBeCloseTo(0.06, 2);
  });

  test('are exported as WAV, to Furnace and as zip files', async ({ page }) => {
    await openAll(page);
    const base = romName.replace(/\.rom$/i, '');
    const once = await download(page, 'Export track 01 as WAV');
    expect(once.name).toBe(`${base}-track-01.wav`);
    await page.getByRole('combobox', { name: 'Play the part that repeats' }).selectOption('Twice');
    const twice = await download(page, 'Export track 01 as WAV');
    expect((twice.bytes.length - once.bytes.length) / 2 / 55930).toBeCloseTo(0.46, 1);

    const furnace = await download(page, 'Export track 01 to Furnace');
    expect(furnace.name).toBe(`${base}-track-01.fur`);
    expect(readFurnaceFile(furnace.bytes)).toMatchObject({ title: `${base} track 01`, instruments: ['Instrument 0', 'Sound BC:412C'] });

    const parts = await readZip((await download(page, 'Export the parts of track 01 as a zip file')).bytes, () => true);
    expect(parts.map(({ name }) => name)).toEqual(['BC-412C.wav', 'track-01.txt']);
    const music = await download(page, 'Export all music');
    expect(music.name).toBe(`${base}-music.zip`);
    expect((await readZip(music.bytes, () => true)).map(({ name }) => name)).toEqual(['track-01.wav', 'tracks.txt']);
    await page.getByRole('button', { name: 'Sounds (3)' }).click();
    const all = await readZip((await download(page, 'Export all sounds')).bytes, () => true);
    expect(all.map(({ name }) => name)).toEqual(['BC-4000.wav', 'BC-412C.wav', 'BC-42BC.wav', 'sounds.txt', 'tracks.txt']);
    expect((await download(page, 'Export track list')).name).toBe(`${base}-tracks.txt`);
  });
});
