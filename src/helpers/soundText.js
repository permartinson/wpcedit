// Texts for the Sounds view
import { FRAME_SECONDS, formatAddress, formatTrackNumber } from 'dcsexplorer';

const seconds = (frames) => frames * FRAME_SECONDS;

// 3.156 as "3.16 s", and 75.2 as "1:15.2"
export function formatDuration(duration) {
    if (duration < 59.95) {
        return `${duration.toFixed(2)} s`;
    }
    const tenths = Math.round(duration * 10);
    const rest = (tenths % 600) / 10;
    return `${Math.floor(tenths / 600)}:${rest.toFixed(1).padStart(4, '0')}`;
}

// A track from the library as the view shows it: { number, name, about, note,
// isPlayable, isEdited, canEdit, parts: [{ title, items }] }. A track is
// playable if it plays something, itself or through a track that it starts. The
// parts are "Intro" and "Loop", or one without a title. An item is a sound, { key, sound, name,
// duration, note }, or another track that starts, { key, text }. The places
// where a waiting track can start are only in the exported list: there can be
// many of them, and nothing is heard there.
export function describeTrack(track) {
    const { loop } = track;
    const items = [
        ...track.sounds.map((played) => ({ frame: played.startFrame, ...describeSound(played) })),
        ...track.events
            .filter(({ type }) => type === 'start-track')
            .map((event) => ({ frame: event.startFrame, text: `Starts track ${formatTrackNumber(event.track)}` })),
    ]
        .sort((a, b) => a.frame - b.frame)
        .map((item, key) => ({ key, ...item }));
    const isIntro = ({ frame }) => loop !== undefined && frame < loop.startFrame;
    const parts = [
        { title: 'Intro', items: items.filter(isIntro) },
        { title: loop ? 'Loop' : '', items: items.filter((item) => !isIntro(item)) },
    ].filter((part) => part.items.length > 0);
    return {
        number: track.number,
        name: formatTrackNumber(track.number),
        about: [parts.length > 0 && formatDuration(track.duration), `channel ${track.channel}`].filter(Boolean).join(', '),
        note: noteAbout(track),
        isPlayable: items.length > 0,
        isEdited: track.isEdited,
        canEdit: track.sounds.length > 0 || track.isEdited,
        parts,
    };
}

function noteAbout({ isDamaged, deferredTrack }) {
    if (isDamaged) {
        return 'It is damaged, so it can\'t be played or changed.';
    }
    return deferredTrack === undefined
        ? ''
        : `Asks for track ${formatTrackNumber(deferredTrack)}, which starts when the music is ready for it.`;
}

// What the player calls a track that is playing. A sound has its index.
export const trackKey = ({ number }) => `track ${number}`;

function describeSound({ sound, address, frameCount, repeats }) {
    const note = repeats === 1 ? '' : repeats === 0 ? 'until stopped' : `${repeats} times`;
    return { sound, name: formatAddress(address), duration: seconds(frameCount), note };
}

// The tracks or sounds that a search finds. It can be the number of a track
// or the address of a sound, or a part of one.
const matches = (name, query) => name.includes(query.trim().toUpperCase());

export function searchSounds(sounds, query) {
    return sounds.filter(({ name, trackNames }) => matches(name, query) || trackNames.some((trackName) => matches(trackName, query)));
}

export function searchTracks(tracks, query) {
    return tracks.filter(({ name, parts }) => matches(name, query) || parts.some(({ items }) => items.some((item) => item.name && matches(item.name, query))));
}

// The names of older sounds have a colon, which can't be in the name of a file
export const soundFileName = (name) => `${name.replace(':', '-')}.wav`;

// The list of all sounds that goes with them in the zip
export function soundsText(sounds) {
    const rows = sounds.map(({ name, duration, size, trackNames, isLooped }) =>
        [soundFileName(name), duration.toFixed(2), size ?? 'damaged', isLooped ? 'yes' : 'no', trackNames.join(' ')].join('\t'));
    return [['File', 'Seconds', 'Bytes in the ROM', 'Repeats', 'Tracks'].join('\t'), ...rows, ''].join('\n');
}
