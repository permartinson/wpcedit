// Turns a song from Furnace into music for Pin2151Explorer.js. The channels
// that are as when the track was exported are kept as they are in the ROM, so
// that they sound the same and take no more space.
import { formatAddress } from 'pin2151explorer';
import { writeSong, YM2151_CHANNELS } from './furnaceFile.js';
import { playSong } from './furnacePlayer.js';
import { FurnaceFileError, readSong } from './furnaceReader.js';
import { trackToFurnace } from './trackToFurnace.js';

// Times this close are the same, in seconds. It is less than can be heard.
const closeTime = 0.005;
const SAMPLE_CHANNEL = 8;
const SAMPLE_NOTE = 60;
const LOWEST_PITCH = 13;
const HIGHEST_PITCH = 108;
const eventTypes = { on: 'note', change: 'change', off: 'off' };

const isClose = (a, b) => a === b || Math.abs(a - b) < closeTime;
const describeEvent = ({ type, pitch, registers, volume }) => [type, pitch, volume, ...(registers ?? [])].join();
const describeSetting = ({ register, value }) => [register, value].join();
const describeSound = ({ sound, volume, note }) => [sound, volume, sound === null ? '' : note].join();

// Whether the same things happen in two lists of events
function isSame(some, others, describe) {
    return some.length === others.length
        && some.every((event, i) => isClose(event.time, others[i].time) && describe(event) === describe(others[i]));
}

// The index in rom.sounds for each sample, by its name, which has the address
// in the game: 'Sound 7F:4A25'
function findSamples(rom, { samples }) {
    const indexes = new Map(Array.from({ length: rom.sounds.count }, (_, index) => {
        const info = rom.sounds.info(index);
        return [info && formatAddress(info.originalAddress), { index, kind: info?.kind }];
    }));
    return samples.map(({ name }) => ({ name, ...indexes.get(name.trim().split(/\s+/).at(-1)?.toUpperCase()) }));
}

// The sampled sounds that the music can play, and what can't be used
function convertSounds(played, samples) {
    const found = { unknown: new Set(), speech: new Set(), pitched: 0 };
    const sounds = played.flatMap(({ time, sound, volume, note }) => {
        if (sound === null) {
            return [{ time, sound }];
        }
        const { name = '', index, kind } = samples[sound] ?? {};
        if (index === undefined || kind === 'speech') {
            (kind === 'speech' ? found.speech : found.unknown).add(name);
            return [];
        }
        found.pitched += note === SAMPLE_NOTE ? 0 : 1;
        return [{ time, sound: index, volume }];
    });
    return { sounds, found };
}

// The changes of the tremolo and the vibrato. The sound board starts without them.
function convertSettings(settings) {
    const last = new Map();
    return settings.filter(({ register, value }) => {
        const key = register === 0x19 ? `${register} ${value >> 7}` : register;
        const isNew = (last.get(key) ?? 0) !== (register === 0x19 ? value & 0x7f : value);
        last.set(key, register === 0x19 ? value & 0x7f : value);
        return isNew;
    });
}

function convertChannels(channels) {
    const instruments = new Map();
    const numberOf = (registers) => {
        const key = registers.join();
        if (!instruments.has(key)) {
            instruments.set(key, { number: instruments.size, bytes: Uint8Array.from(registers) });
        }
        return instruments.get(key).number;
    };
    const converted = channels.map((events) => events.map(({ time, type, pitch, registers, volume }) => ({
        time, type: eventTypes[type], ...(registers && { pitch: Math.min(HIGHEST_PITCH, Math.max(LOWEST_PITCH, pitch)), instrument: numberOf(registers), volume }),
    })));
    return { channels: converted, instruments: [...instruments.values()].map(({ bytes }) => bytes) };
}

const count = (number, one, many = `${one}s`) => `${number.toLocaleString('en-US')} ${number === 1 ? one : many}`;
const list = (names) => [...names].join(', ');
const effectName = (code) => `${code.toString(16).toUpperCase().padStart(2, '0')}xx`;

// Texts about what is in the song but not in the music
function findLeftOut(song, played, found) {
    const { unknownEffects, missingInstruments } = played;
    const withMacros = song.instruments.filter(({ registers, hasMacros }) => registers && hasMacros).map(({ name }) => name);
    return [
        withMacros.length > 0 && `The macros of ${count(withMacros.length, 'instrument')}: ${list(withMacros)}. The instruments sound without them.`,
        unknownEffects.size > 0 && `These effects: ${list([...unknownEffects].map(([code, times]) => `${effectName(code)} (${count(times, 'time')})`))}.`,
        missingInstruments > 0 && `${count(missingInstruments, 'note')} without a sample, in the channels after the first eight.`,
        found.unknown.size > 0 && `Samples that aren't in the game: ${list(found.unknown)}. Music can only play the sounds that the game has.`,
        found.speech.size > 0 && `Speech: ${list(found.speech)}. The game's music can't play it.`,
        found.pitched > 0 && `The pitch of ${count(found.pitched, 'sampled sound')}. They are always played as C-4.`,
        song.songCount > 1 && 'All songs in the file but the first.',
    ].filter(Boolean);
}

// Puts the events of a song where they are in the track: the song starts with a
// row, which can be some time before or after the start of the track, and its
// loop can start a little later. Returns null if that isn't possible, since
// what is played a second time there isn't the same as the first time.
function placeInTrack(events, { startTime, duration, loopStartTime }, describe) {
    const moved = events.map((event) => ({ ...event, time: Math.max(0, event.time + startTime) }));
    const isBefore = ({ time }) => time < duration - closeTime / 2;
    const after = moved.filter((event) => !isBefore(event));
    if (loopStartTime !== undefined && after.length > 0) {
        const length = duration - loopStartTime;
        const longest = Math.max(...after.map(({ time }) => time)) - length + closeTime / 2;
        const first = moved.filter(({ time }) => time >= loopStartTime - closeTime / 2 && time < longest);
        if (!isSame(first, after.map((event) => ({ ...event, time: event.time - length })), describe)) {
            return null;
        }
    }
    return moved.filter(isBefore);
}

// Plays the track as it is exported, with the times of the track
function playTrack(rom, track) {
    const exported = trackToFurnace(rom, track, { title: '' });
    return exported && readSong(writeSong(exported)).then((song) => {
        const played = playSong(song);
        return {
            ...played,
            sounds: convertSounds(played.sounds, findSamples(rom, song)).sounds,
            place: {
                startTime: exported.startTime,
                duration: exported.endTime,
                loopStartTime: exported.loopStartTime,
            },
        };
    });
}

const allChannels = Array.from({ length: YM2151_CHANNELS + 1 }, (_, channel) => channel);

// The numbers of the channels that are as in the track
function findSameChannels(played, old) {
    const isSameLength = old && isClose(played.duration, old.duration) && isClose(played.loopStartTime ?? -1, old.loopStartTime ?? -1);
    return allChannels.filter((channel) => isSameLength && (channel === SAMPLE_CHANNEL
        ? isSame(played.sounds, old.sounds, describeSound)
        : isSame(played.channels[channel], old.channels[channel], describeEvent)));
}

// Music where some channels are kept as they are in the track, or null if that isn't possible
function keepChannels(played, old, keptChannels) {
    const { place } = old;
    const isKept = (channel) => keptChannels.includes(channel);
    const channels = played.channels.map((events, i) => (isKept(i) ? [] : placeInTrack(events, place, describeEvent)));
    const sounds = isKept(SAMPLE_CHANNEL) ? [] : placeInTrack(played.sounds, place, describeSound);
    const settings = placeInTrack(played.settings, place, describeSetting);
    if (![...channels, sounds, settings].every(Boolean)) {
        return null;
    }
    const writes = isSame(played.settings, old.settings, describeSetting) ? [] : convertSettings(settings);
    return {
        ...convertChannels(channels),
        sounds,
        // Without any, those of the track are kept
        writes: writes.length === 0 && old.settings.length > 0 && played.settings.length === 0 ? noSettings : writes,
        duration: place.duration,
        loopStartTime: place.loopStartTime,
        stepDuration: played.stepDuration,
        keptChannels,
    };
}

const noSettings = [0x18, 0x19].map((register) => ({ time: 0, register, value: 0 }));

const makeNew = ({ channels, sounds, settings, duration, loopStartTime, stepDuration }) => ({
    ...convertChannels(channels), sounds, writes: convertSettings(settings), duration, loopStartTime, stepDuration, keptChannels: [],
});

// `file` has the bytes of a file from Furnace. Returns { music, title,
// changed, leftOut }: the music is for rom.tracks.encode(), `changed` has the
// numbers of the channels that aren't as in the track, where 8 has the sampled
// sounds, and `leftOut` has texts for the user. Throws an error with a text
// for the user if the file can't be used.
export async function furnaceToMusic(rom, track, file) {
    const song = await readSong(file);
    const all = playSong(song);
    if (all.isCut) {
        throw new FurnaceFileError('The song is longer than 10 minutes.');
    }
    const { sounds, found } = convertSounds(all.sounds, findSamples(rom, song));
    const played = { ...all, sounds };
    if ([...played.channels, sounds].flat().length === 0) {
        throw new FurnaceFileError('There is nothing in the song that the game can play.');
    }
    const old = await playTrack(rom, track);
    const same = findSameChannels(played, old);
    const music = (same.length > 0 && keepChannels(played, old, same)) || makeNew(played);
    return {
        music,
        title: song.title,
        changed: allChannels.filter((channel) => !same.includes(channel)),
        leftOut: findLeftOut(song, played, found),
    };
}
