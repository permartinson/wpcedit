// The changes to the sounds of a game from before DCS, as they are kept in the
// browser and sent to the workers. Each change is a list of what was changed
// together: new sounds as { index, bytes }, and songs as from readFurnace() in
// olderSounds.js, { track, tracks, music, file, duration, loopStartTime }.
import { EncodedMusic, EncodedSound } from 'pin2151explorer';

// Making a sound from its bytes decodes it, which takes a moment for speech
const sounds = new WeakMap();

function soundFrom(bytes, { kind, address }) {
    if (!sounds.has(bytes)) {
        sounds.set(bytes, new EncodedSound(kind, address, bytes));
    }
    return sounds.get(bytes);
}

function makeChange(rom, { index, bytes, track, music }) {
    if (bytes) {
        rom.sounds.edit(index, soundFrom(bytes, rom.sounds.info(index)));
    } else if (music) {
        rom.tracks.edit(track, new EncodedMusic(music.music, music.blocks, music.keptChannels));
    } else {
        // The song is the one that the game had
        rom.tracks.revert(track);
    }
}

// Makes the changes on the sound ROMs as they were loaded. Throws if one of
// them doesn't fit.
export function makeOlderChanges(rom, changes) {
    rom.sounds.revert();
    rom.tracks.revert();
    changes.flat().forEach((change) => makeChange(rom, change));
}
