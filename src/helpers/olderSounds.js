// Reads the sounds of a game from before DCS, for the Sounds view. Much of it
// takes long, so the app runs it in a worker (see olderSoundsWorker.js).
import { Pin2151Explorer, formatAddress, formatTrackNumber } from 'pin2151explorer';
import { packSong, writeSong } from './furnaceFile.js';
import { formatDuration } from './soundText.js';
import { trackToFurnace } from './trackToFurnace.js';

// `files` are the sound ROMs, as Uint8Arrays
export function readOlderSounds(files) {
    const rom = Pin2151Explorer.load(files);
    return {
        // What the view shows: { tracks, sounds }
        lists() {
            return {
                tracks: [...rom.tracks].map(describeTrack),
                sounds: Array.from({ length: rom.sounds.count }, (_, index) => describeSound(rom.sounds.info(index), index)).filter(Boolean),
            };
        },
        soundWav(index) {
            return rom.sounds.get(index)?.toWav() ?? null;
        },
        // With loop points if the part that repeats is played more than once.
        // The first time through can have the end of notes from the intro.
        trackWav(number, loops = 1) {
            const track = rom.tracks.get(number);
            return track?.toWav({ loops, loopPoints: loops > 1 && track.loop !== undefined }) ?? null;
        },
        trackText(number) {
            return rom.tracks.get(number)?.toText() ?? '';
        },
        tracksText() {
            return rom.tracks.toText();
        },
        // The track as a file for Furnace, or null if there is nothing in it
        async trackFurnace(number, title) {
            const song = trackToFurnace(rom, rom.tracks.get(number), { title });
            return song ? packSong(writeSong(song)) : null;
        },
    };
}

// As describeTrack() in soundText.js, and { kind, hasNotes }
function describeTrack(track) {
    const { number, kind, duration, loop, notes, isCut } = track;
    const items = describePlayed(track.sounds);
    const about = [
        formatDuration(duration),
        loop && (loop.startTime < 0.05 ? 'repeats' : `repeats from ${formatDuration(loop.startTime)}`),
        notes.length > 0 && `${notes.length.toLocaleString('en-US')} ${notes.length === 1 ? 'note' : 'notes'}`,
    ];
    return {
        number,
        kind,
        name: formatTrackNumber(number),
        about: about.filter(Boolean).join(', '),
        note: isCut ? 'Goes on for more than 10 minutes without repeating. The rest is left out.' : '',
        isPlayable: notes.length > 0 || items.length > 0,
        isEdited: false,
        canEdit: false,
        hasNotes: notes.length > 0,
        parts: items.length > 0 ? [{ title: '', items }] : [],
    };
}

// Each recording once, in the order that they start
function describePlayed(sounds) {
    const played = new Map();
    for (const { sound, address, duration } of sounds) {
        const item = played.get(sound) ?? { key: sound, sound, name: formatAddress(address), duration, count: 0 };
        played.set(sound, { ...item, duration: Math.max(item.duration, duration), count: item.count + 1 });
    }
    return [...played.values()].map(({ count, ...item }) => ({ ...item, note: count === 1 ? '' : `${count} times` }));
}

function describeSound(info, index) {
    return info && {
        index,
        name: formatAddress(info.address),
        duration: info.duration,
        size: info.size,
        trackNames: info.tracks.map(formatTrackNumber),
        isLooped: false,
        isEdited: false,
    };
}
