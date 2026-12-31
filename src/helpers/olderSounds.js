// Reads the sounds of a game from before DCS, for the Sounds view. Much of it
// takes long, so the app runs it in a worker (see olderSoundsWorker.js).
import { Pin2151Explorer, formatAddress, formatTrackNumber } from 'pin2151explorer';
import { packSong, writeSong } from './furnaceFile.js';
import { makeOlderChanges } from './olderChanges.js';
import { furnaceToMusic } from './furnaceToMusic.js';
import { formatDuration } from './soundText.js';
import { trackToFurnace } from './trackToFurnace.js';

// `files` are the sound ROMs, as Uint8Arrays, and `changes` the changes to them,
// as in olderChanges.js
export function readOlderSounds(files, changes = []) {
    const rom = Pin2151Explorer.load(files);
    let made = changes;
    makeOlderChanges(rom, made);

    // Runs something with other changes, and then makes the usual ones again
    const whileChanged = async (wanted, run) => {
        try {
            makeOlderChanges(rom, wanted);
            return await run();
        } finally {
            makeOlderChanges(rom, made);
        }
    };
    const editedTracks = () => [...rom.tracks].filter(({ isEdited }) => isEdited).map(({ number }) => number);
    // The song that each track has now, for those that have a new one
    const newSongs = () => new Map(made.flat()
        .filter(({ tracks }) => tracks)
        .flatMap((song) => song.tracks.map((number) => [number, song.music ? song : undefined])));
    const infoOf = (index) => rom.sounds.info(index);

    return {
        setChanges(wanted) {
            made = wanted;
            makeOlderChanges(rom, made);
        },
        // What the view shows: { tracks, sounds }
        lists() {
            const songs = newSongs();
            return {
                tracks: [...rom.tracks].map((track) => describeTrack(track, songs.get(track.number), infoOf)),
                sounds: Array.from({ length: rom.sounds.count }, (_, index) => describeSound(infoOf(index), index)).filter(Boolean),
            };
        },
        soundWav(index) {
            return rom.sounds.get(index)?.toWav() ?? null;
        },
        // A new sound for the place of another: { bytes, size, wav }. Throws an
        // error with a text for the user if there isn't room.
        encodeSound(index, samples) {
            const { room, sampleRate, kind } = infoOf(index);
            const longest = room * samplesPerByte[kind];
            if (samples.length > longest) {
                throw new Error(`It is ${formatDuration(samples.length / sampleRate)} long, and there is only room for ${formatDuration(longest / sampleRate)}.`);
            }
            const sound = rom.sounds.encode(index, samples);
            return { bytes: sound.bytes, size: sound.size, wav: sound.toWav() };
        },
        // With loop points if the part that repeats is played more than once.
        // The first time through can have the end of notes from the intro.
        trackWav(number, loops = 1) {
            const track = rom.tracks.get(number);
            return track?.toWav({ loops, loopPoints: loops > 1 && track.loop !== undefined }) ?? null;
        },
        // The same samples a little at a time, for listening
        *trackChunks(number, loops = 1) {
            yield* rom.tracks.get(number)?.toSampleChunks({ loops }) ?? [];
        },
        trackText(number) {
            return withNames(rom, rom.tracks.get(number)?.toText() ?? '');
        },
        tracksText() {
            return withNames(rom, rom.tracks.toText());
        },
        // The track as a file for Furnace, or null if there is nothing in it. A
        // song that came from Furnace is the same file.
        async trackFurnace(number, title) {
            const file = newSongs().get(number)?.file;
            if (file) {
                return file;
            }
            const song = trackToFurnace(rom, rom.tracks.get(number), { title });
            return song ? packSong(writeSong(song)) : null;
        },
        // What a file from Furnace would be as the music of the track:
        // { title, changed, leftOut, next, size, room, fits, duration,
        // oldDuration, song }. `changed` and `leftOut` are as from
        // furnaceToMusic(), and `next` is the name of the track that it goes on
        // to, or null. `song` is the change to make, as in olderChanges.js, or
        // null if it doesn't fit or the game has the song already.
        // The file is compared with the song that the game had from the start,
        // because its channels are those that can be kept.
        async readFurnace(number, file) {
            const isNew = Boolean(newSongs().get(number));
            const others = made.map((change) => change.filter(({ tracks }) => !tracks?.includes(number)));
            const read = await whileChanged(others, async () => {
                const track = rom.tracks.get(number);
                const { room, nextTrack } = track;
                const { music, title, changed, leftOut } = await furnaceToMusic(rom, track, file);
                const { duration, loopStartTime } = music;
                const about = {
                    title, changed, leftOut, room, duration,
                    next: nextTrack ? formatTrackNumber(nextTrack.number) : null,
                    oldDuration: nextTrack?.time ?? track.duration,
                };
                if (changed.length === 0) {
                    return { ...about, size: 0, song: isNew ? { track: number, music: null } : null };
                }
                const { size, ...encoded } = rom.tracks.encode(number, music);
                return { ...about, size, song: { track: number, music: encoded, file, duration, loopStartTime } };
            });
            return findRoom(read, number);
        },
        // How the game would play a song from readFurnace(), a little at a
        // time. The song is in the ROM until the last one, or return().
        *songChunks(song) {
            try {
                makeOlderChanges(rom, [...made, [song]]);
                yield* rom.tracks.get(song.track).toSampleChunks();
            } finally {
                makeOlderChanges(rom, made);
            }
        },
    };

    // Tries the song with the other changes, and adds which tracks play it
    async function findRoom({ song, ...about }, number) {
        if (!song?.music) {
            const tracks = newSongs().get(number)?.tracks;
            return { ...about, fits: true, song: song && { ...song, tracks } };
        }
        const before = made.map((change) => change.filter(({ music }) => music === undefined));
        try {
            const tracks = await whileChanged([...before, [song]], editedTracks);
            return await whileChanged([...made, [song]], () => ({ ...about, fits: true, song: { ...song, tracks } }));
        } catch (error) {
            if (error.code !== 'no-room') {
                throw error;
            }
            return { ...about, fits: false, song: null };
        }
    }
}

const samplesPerByte = { sampled: 1, speech: 8 };

// Sounds that have been moved have the names that they had from the start
function withNames(rom, text) {
    const names = new Map(Array.from({ length: rom.sounds.count }, (_, index) => rom.sounds.info(index))
        .filter((info) => info && info.address !== info.originalAddress)
        .map(({ address, originalAddress }) => [formatAddress(address), formatAddress(originalAddress)]));
    return names.size === 0 ? text : text.replace(/\b[0-9A-F]{2}:[0-9A-F]{4}\b/g, (name) => names.get(name) ?? name);
}

// As describeTrack() in soundText.js, and { kind, hasNotes, canImport }
// A new song has the length that it has in Furnace: the game can need to play
// it once before everything is as when it repeats.
function describeTrack(track, song, infoOf) {
    const { number, kind, notes, isCut, isEdited, nextTrack } = track;
    const { duration, loopStartTime } = song && !nextTrack ? song : { duration: track.duration, loopStartTime: track.loop?.startTime };
    const items = describePlayed(track.sounds, infoOf);
    const about = [
        formatDuration(duration),
        loopStartTime !== undefined && (loopStartTime < 0.05 ? 'repeats' : `repeats from ${formatDuration(loopStartTime)}`),
        notes.length > 0 && `${notes.length.toLocaleString('en-US')} ${notes.length === 1 ? 'note' : 'notes'}`,
    ];
    return {
        number,
        kind,
        name: formatTrackNumber(number),
        about: about.filter(Boolean).join(', '),
        note: isCut ? 'Goes on for more than 10 minutes without repeating. The rest is left out.' : '',
        isPlayable: notes.length > 0 || items.length > 0,
        isEdited,
        canEdit: false,
        hasNotes: notes.length > 0,
        canImport: kind === 'music' && (notes.length > 0 && !isCut || isEdited),
        parts: items.length > 0 ? [{ title: '', items }] : [],
    };
}

// Each recording once, in the order that they start
function describePlayed(sounds, infoOf) {
    const played = new Map();
    for (const { sound, duration } of sounds) {
        const item = played.get(sound) ?? { key: sound, sound, name: formatAddress(infoOf(sound).originalAddress), duration, count: 0 };
        played.set(sound, { ...item, duration: Math.max(item.duration, duration), count: item.count + 1 });
    }
    return [...played.values()].map(({ count, ...item }) => ({ ...item, note: count === 1 ? '' : `${count} times` }));
}

function describeSound(info, index) {
    return info && {
        index,
        name: formatAddress(info.originalAddress),
        kind: info.kind,
        sampleRate: info.sampleRate,
        duration: info.duration,
        size: info.size,
        room: info.room,
        tracks: info.tracks,
        trackNames: info.tracks.map(formatTrackNumber),
        isLooped: false,
        isEdited: info.isEdited,
    };
}
