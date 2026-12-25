// A small made-up game with DCS sound, so that the tests also run without ROM
// files. Its sounds are silent. Used by both Vitest and Playwright. The
// tests of the DCSExplorer.js library have the same game.
const FILE_SIZE = 0x80000;
const CATALOG = 0x4000;
const TRACK_LIST = 0x5000;
const TRACKS = 0x5800;
const FREE_START = 0x7f000;
const SECOND_FILE = 0x100000;

export const LONG_SOUND = SECOND_FILE + 0x10; // 100 frames
export const SHORT_SOUND = SECOND_FILE + 0x30; // 50 frames
export const ROOMY_SOUND = SECOND_FILE + 0x2000; // 500 frames

const pointer = (address) => [address >> 16, (address >> 8) & 0xff, address & 0xff];
const silentSound = (frameCount) => [0, frameCount, ...Array(16).fill(0x7f)];
// Has all 16 bands with nothing in them. Each frame takes 2 bytes, so there is
// room for a new sound: 1,016 bytes.
const roomySound = () => [500 >> 8, 500 & 0xff, 0x94, ...Array(15).fill(0x14), ...Array(1000).fill(0xff)];
const play = (address) => [0, 0, 1, 0, ...pointer(address), 1];
const waitForever = [0xff, 0xff, 0];

// Track 0 has an intro and a loop, track 1 plays one sound
const twoTracks = [
  [1, 0, ...play(SHORT_SOUND), 0, 50, 0x0e, 0, ...play(LONG_SOUND), 0, 100, 0x0f, ...waitForever],
  [1, 0, ...play(SHORT_SOUND), 0, 50, 0],
];

function checksum(bytes) {
  const sums = [0, 0];
  bytes.forEach((byte, i) => { sums[i & 1] += byte; });
  return sums.map((sum) => sum & 0xff);
}

const roomyTrack = [1, 0, ...play(ROOMY_SOUND), 500 >> 8, 500 & 0xff, 0];

// { u2, u3 }. `roomy` adds track 2, with a sound that can be replaced. Another `version` gives other files that don't fit with these.
export function makeSoundRoms({ name = 'Made Up Game', version = 1, label = 'U3 01/01/95', from1993 = false, roomy = false } = {}) {
  const tracks = roomy ? [...twoTracks, roomyTrack] : twoTracks;
  const u3 = new Uint8Array(FILE_SIZE);
  u3.set(new TextEncoder().encode(label));
  u3.set(silentSound(100), LONG_SOUND - SECOND_FILE);
  u3.set(silentSound(50), SHORT_SOUND - SECOND_FILE);
  u3[0x1000] = version;
  if (roomy) {
    u3.set(roomySound(), ROOMY_SOUND - SECOND_FILE);
  }

  const u2 = new Uint8Array(FILE_SIZE);
  u2.set(new TextEncoder().encode(name), 4);
  if (from1993) {
    u2.set([0x38, 0, 0x26, 0xff, 0x3c, 0x10, 5, 0xff, 0x0c, 0, 0xc0, 0xff], 0x1500);
  }
  u2.set([0, 0x80, 0, 0, 0, 0, 0, 0x80, 1, 0, ...checksum(u3)], CATALOG);
  u2.set([...pointer(TRACK_LIST), 0, 0, 0, 0, tracks.length], CATALOG + 0x40);
  let position = TRACKS;
  tracks.forEach((track, number) => {
    u2.set(pointer(position), TRACK_LIST + number * 3);
    u2.set(track, position);
    position += track.length;
  });
  // Unused space, which a changed track needs
  u2.fill(0xff, FREE_START);
  // The checksum of the first file is 0
  u2.set(checksum(u2).map((sum) => -sum & 0xff), FILE_SIZE - 2);
  return { u2, u3 };
}
