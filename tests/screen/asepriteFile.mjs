/**
 * Builds Aseprite files for the screen tests of the import, the way the
 * app's export writes them, from a ROM file.
 */
import { createHash } from 'node:crypto';
import { WPCEdit } from 'wpcedit';
import { writeAseprite } from '../../src/helpers/aseprite.js';
import { dmdSprite, maskPixels, planePixels } from '../../src/helpers/dmdAseprite.js';

/**
 * Image `index` of the ROM with some pixels flipped, and a frame without an
 * image number after it, which the import leaves out. Returns a file for
 * Playwright's setFiles().
 */
export async function changedImageFile(romData, romName, index) {
  const rom = WPCEdit.load(romData);
  const image = rom.fullFrames.get(index);
  const plane = planePixels(image.planes[0]);
  for (const i of [0, 1, 2, 129, 130]) {
    plane[i] ^= 1;
  }
  const mask = image.mask?.some((m) => m) ? maskPixels(image.mask) : null;
  if (mask) {
    [0, 1, 2, 129, 130].forEach((i) => { mask[i] = 0; });
  }
  const sha1 = createHash('sha1').update(romData).digest('hex');
  const sprite = dmdSprite({
    kind: 'fullFrame',
    shades: 2,
    rom: { name: romName, sha1 },
    frames: [
      { width: 128, height: 32, plane0: plane, mask, properties: { image: index } },
      { width: 128, height: 32, plane0: new Uint8Array(4096), properties: {} },
    ],
  });
  return { name: `image-${index}.aseprite`, mimeType: 'application/octet-stream', buffer: Buffer.from(await writeAseprite(sprite)) };
}
