// Reads the sounds of a game from before DCS, for the Sounds view. Much of it
// takes long, so the app runs it in a worker (see olderSoundsWorker.js).
import { Pin2151Explorer, formatAddress, formatTrackNumber } from 'pin2151explorer';
import { packSong, writeSong } from './furnaceFile.js';
import { furnaceToMusic } from './furnaceToMusic.js';
import { formatDuration } from './soundText.js';
import { trackToFurnace } from './trackToFurnace.js';

// `files` are the sound ROMs, as Uint8Arrays
export function readOlderSounds(files) {
    const rom = Pin2151Explorer.load(files);

    // Runs something with the new music in the ROM, and then puts the old back
    const whileEdited = (number, encoded, run) => {
        rom.tracks.edit(number, encoded);
        try {
            return run(rom.tracks.get(number));
        } finally {
            rom.tracks.revert(number);
        }
    };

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
        // What a file from Furnace would be as the music of the track:
        // { title, changed, leftOut, next, size, room, fits, duration,
        // oldDuration }. `changed` and `leftOut` are as from furnaceToMusic(),
        // and `next` is the name of the track that it goes on to, or null.
        async readFurnace(number, file) {
            const track = rom.tracks.get(number);
            const { room, nextTrack } = track;
            const { music, title, changed, leftOut } = await furnaceToMusic(rom, track, file);
            const about = {
                title, changed, leftOut, room,
                next: nextTrack ? formatTrackNumber(nextTrack.number) : null,
                oldDuration: nextTrack?.time ?? track.duration,
                duration: music.duration,
            };
            if (changed.length === 0) {
                return { ...about, size: 0, fits: true };
            }
            const encoded = rom.tracks.encode(number, music);
            try {
                return whileEdited(number, encoded, () => ({ ...about, size: encoded.size, fits: true }));
            } catch (error) {
                if (error.code !== 'no-room') {
                    throw error;
                }
                return { ...about, size: encoded.size, fits: false };
            }
        },
        // How the game would play a file from Furnace
        async furnaceWav(number, file, loops = 1) {
            const { music } = await furnaceToMusic(rom, rom.tracks.get(number), file);
            return whileEdited(number, rom.tracks.encode(number, music), (track) => track.toWav({ loops }));
        },
    };
}

// As describeTrack() in soundText.js, and { kind, hasNotes, canImport }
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
        canImport: kind === 'music' && notes.length > 0 && !isCut,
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
