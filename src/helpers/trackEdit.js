// Changes the steps of a track, for the window where a track is edited. The
// steps are those of rom.tracks.steps() in DCSExplorer.js, each with an `id`
// of its own. They are always in the order they happen, and are never changed
// in place: every function returns new ones.
import { FRAME_SECONDS, formatAddress } from 'dcsexplorer';

// A sound often gets the next one a frame or two before its end. That can't
// be heard, so it isn't told.
const unheardFrames = 2;

const levelTypes = ['set-level', 'raise-level', 'lower-level'];
const loopTypes = ['loop-start', 'loop-end'];
const rowTypes = ['play', ...loopTypes, 'end'];

// For a track that sets no level at all. The levels go from -128 to 127.
const usualLevel = 100;

const isRow = ({ type }) => rowTypes.includes(type);
export const isLevel = ({ type }) => levelTypes.includes(type);
const isLoop = ({ type }) => loopTypes.includes(type);
const followsSound = (step) => step.type === 'stop' || isLevel(step);
const framesOf = (duration) => Math.round((duration || 0) / FRAME_SECONDS);
const seconds = (frames) => (Math.abs(frames) * FRAME_SECONDS).toFixed(2);

export const withIds = (steps) => steps.map((step, id) => ({ ...step, id }));
// Steps that are added get other ids than those that were there
let addedCount = 0;
const newId = () => `added-${++addedCount}`;
export const withoutIds = (steps) => steps.map(({ id: _, ...step }) => step); // eslint-disable-line no-unused-vars

// 75 as "0.576". With three decimals every frame has a time of its own.
export const timeText = (frames) => (frames * FRAME_SECONDS).toFixed(3);

// The nearest frame for what is written, with a point or a comma. NaN if it
// isn't a time.
export function parseTime(text) {
    const value = text.trim().replace(',', '.');
    return /^\d*\.?\d+$|^\d+\.$/.test(value) ? Math.round(Number(value) / FRAME_SECONDS) : NaN;
}

// How many frames the passes through finished loops add before each step. The
// steps themselves count one pass.
function addedByLoops(steps) {
    const open = [];
    let added = 0;
    return steps.map((step) => {
        const before = added;
        if (step.type === 'loop-start') {
            open.push({ passes: step.passes, start: step.frame + added });
        } else if (step.type === 'loop-end' && open.length > 0) {
            const { passes, start } = open.pop();
            added += Math.max(passes - 1, 0) * (step.frame + added - start);
        }
        return before;
    });
}

// The rows of the table: the sounds, the loops and the end, and the levels if
// `withLevels` is true, as [{ id, type, frame, ... }]. `frame` is when it happens as the track is heard. `track` is
// the Track that the steps give, or null if they can't be used, and `sounds`
// is from readSounds() in stores/soundStore.js.
export function trackRows(steps, track, sounds, withLevels = false) {
    const added = addedByLoops(steps);
    return steps.flatMap((step, i) => {
        if (!isRow(step) && !(withLevels && isLevel(step))) {
            return [];
        }
        const row = { ...step, frame: step.frame + added[i] };
        if (step.type !== 'play') {
            return [row];
        }
        const { name, duration } = sounds[step.sound];
        return [{ ...row, name, duration, note: track ? soundNote(row, duration, track) || levelNote(steps, i) : '' }];
    });
}

const levelNote = (steps, index) => (hasLevel(steps, index, steps[index].channel) ? '' : `May not be heard: no level is set on channel ${steps[index].channel} before it.`);

// Tells if the sound is cut off, and by what
function soundNote({ sound, channel, repeats, frame }, duration, track) {
    const played = track.sounds.find((other) => other.startFrame === frame && other.channel === channel && other.sound === sound);
    if (!played) {
        return 'Never played, since the loop before it doesn\'t end.';
    }
    const missing = framesOf(duration) * repeats - played.frameCount;
    if (missing <= unheardFrames) {
        return '';
    }
    const end = frame + played.frameCount;
    const next = track.sounds.find((other) => other !== played && other.startFrame === end && other.channel === channel);
    const cause = next ? `by ${formatAddress(next.address)}` : 'before its end';
    return played.frameCount === 0
        ? `Not heard: cut off ${cause}.`
        : `Cut off after ${seconds(played.frameCount)} s ${cause}.`;
}

const indexOf = (steps, id) => steps.findIndex((step) => step.id === id);

// The steps that belong to the row at the index, and move with it: levels
// right before a sound, and signals to the game while it plays. The end has
// the levels that come after the last sound.
function groupOf(steps, index) {
    const { type, frame } = steps[index];
    const group = [index];
    if (isLoop(steps[index]) || isLevel(steps[index])) {
        return group;
    }
    const previous = steps.slice(0, index).findLast(isRow);
    for (let i = index - 1; i >= 0 && !isRow(steps[i]); i--) {
        const isNear = type === 'end' ? steps[i].frame > (previous?.frame ?? -1) : steps[i].frame === frame;
        if (isNear && followsSound(steps[i])) {
            group.unshift(i);
        }
    }
    for (let i = index + 1; type === 'play' && i < steps.length && !isRow(steps[i]); i++) {
        if (steps[i].type === 'signal') {
            group.push(i);
        }
    }
    return group;
}

// The first and last frame that the row can be moved to. A sound or a level
// stays inside its loop, and the start and end of a loop don't go past other steps, since
// that would change what is repeated.
function limitsOf(steps, index, group, withRest) {
    const step = steps[index];
    const before = steps.slice(0, index).filter((_, i) => !group.includes(i));
    const after = steps.slice(index + 1).filter((other, i) => !group.includes(index + 1 + i) && other.type !== 'wait-forever');
    const [first, last] = [group[0], group[group.length - 1]].map((i) => steps[i].frame);
    const isFree = step.type === 'play' || isLevel(step);
    const edgeBefore = isFree ? before.findLast(isLoop) : before[before.length - 1];
    const edgeAfter = isFree ? after.find((other) => isLoop(other) || other.type === 'end') : after[0];
    return {
        min: (edgeBefore?.frame ?? 0) + step.frame - first,
        max: withRest || !edgeAfter ? Infinity : edgeAfter.frame - (last - step.frame),
    };
}

// Moves a row to a frame, counted as in trackRows(), as { steps, isLimited }.
// `withRest` moves everything after it as much, but a level always moves
// alone. `isLimited` is true if it
// couldn't go all the way.
export function moveRow(steps, id, toFrame, moveRest) {
    const index = indexOf(steps, id);
    const withRest = moveRest && !isLevel(steps[index]);
    const group = groupOf(steps, index);
    const { min, max } = limitsOf(steps, index, group, withRest);
    const wanted = toFrame - addedByLoops(steps)[index];
    const frame = Math.max(min, Math.min(max, wanted));
    const difference = frame - steps[index].frame;
    const isMoved = (i) => (withRest ? i >= group[0] : group.includes(i));
    const moved = steps.map((step, i) => (isMoved(i) ? { ...step, frame: step.frame + difference } : step));
    return { steps: inOrder(moved), isLimited: frame !== wanted };
}

// Those with the same frame keep their order, and waiting forever is last
function inOrder(steps) {
    const time = ({ type, frame }) => (type === 'wait-forever' ? Number.MAX_SAFE_INTEGER : frame);
    return [...steps].sort((a, b) => time(a) - time(b));
}

export const changeStep = (steps, id, changed) => steps.map((step) => (step.id === id ? { ...step, ...changed } : step));

const isSetLevel = (channel) => (step) => step.type === 'set-level' && step.channel === channel;
const hasLevel = (steps, index, channel) => steps.slice(0, index).some(isSetLevel(channel));

// The level on the channel at the index. Before the first one it is the first
// that comes later.
function levelAt(steps, index, channel) {
    const isSet = isSetLevel(channel);
    return (steps.slice(0, index).findLast(isSet) ?? steps.slice(index).find(isSet))?.level ?? usualLevel;
}

const insert = (steps, at, ...added) => [...steps.slice(0, at), ...added, ...steps.slice(at)];

// Where something that comes after the row goes, as { frame, at } with its
// place among the steps. After a sound it is when the sound ends, or when the
// next one on the channel starts if that is earlier.
function placeAfter(steps, index, sounds) {
    const step = steps[index];
    if (step.type !== 'play') {
        return { frame: step.frame, at: index + 1 };
    }
    const isLimit = (other) => isLoop(other) || ['end', 'wait-forever'].includes(other.type) || (other.type === 'play' && other.channel === step.channel);
    const limit = steps.findIndex((other, i) => i > index && isLimit(other));
    const limitFrame = limit < 0 || steps[limit].type === 'wait-forever' ? Infinity : steps[limit].frame;
    const frame = Math.min(step.frame + framesOf(sounds[step.sound]?.duration) * Math.max(step.repeats, 1), limitFrame);
    const at = steps.findIndex((other, i) => i > index && (i === limit || other.frame >= frame));
    return { frame, at: at < 0 ? steps.length : at };
}

// Adds a sound after the row, or first in the track if `id` is null, as
// { steps, id } with the id of the new one. It is the same sound as in the row,
// or the closest one, until another is chosen. `withRest` makes room by moving
// everything that comes after.
export function addSound(steps, id, sounds, withRest) {
    const index = id === null ? -1 : indexOf(steps, id);
    const isPlay = ({ type }) => type === 'play';
    const { sound, channel } = steps.slice(0, index + 1).findLast(isPlay) ?? steps.find(isPlay) ?? { sound: 0, channel: 0 };
    const { frame, at } = index < 0 ? { frame: 0, at: 0 } : placeAfter(steps, index, sounds);
    const added = { frame, type: 'play', sound, channel, repeats: 1, id: newId() };
    const by = withRest ? framesOf(sounds[sound]?.duration) : 0;
    const moved = steps.map((step, i) => (i >= at ? { ...step, frame: step.frame + by } : step));
    const level = { frame, type: 'set-level', channel, level: levelAt(steps, at, channel), id: newId() };
    const all = hasLevel(steps, at, channel) ? [added] : [level, added];
    return { steps: inOrder(insert(moved, at, ...all)), id: added.id };
}

// Adds a level, as { steps, id }: right before a sound, and right after other
// rows. It is the level that is already there, until it is changed.
export function addLevel(steps, id) {
    const index = id === null ? -1 : indexOf(steps, id);
    const at = steps[index]?.type === 'play' ? index : index + 1;
    const hasChannel = (step) => step.channel !== undefined;
    const channel = (steps[index]?.channel === undefined ? steps.slice(0, at).findLast(hasChannel) ?? steps.find(hasChannel) : steps[index])?.channel ?? 0;
    const added = { frame: steps[index]?.frame ?? 0, type: 'set-level', channel, level: levelAt(steps, at, channel), id: newId() };
    return { steps: insert(steps, at, added), id: added.id };
}

// Plays a sound on another channel. If the track sets no level there, the
// sound brings the level that it had.
export function changeChannel(steps, id, channel) {
    const index = indexOf(steps, id);
    const { frame, channel: old } = steps[index];
    const changed = changeStep(steps, id, { channel });
    return hasLevel(steps, index, channel)
        ? changed
        : insert(changed, index, { frame, type: 'set-level', channel, level: levelAt(steps, index, old), id: newId() });
}

// The other end of the loop that starts or ends at the index, or -1
function otherEnd(steps, index) {
    const by = steps[index].type === 'loop-start' ? 1 : -1;
    let depth = 0;
    for (let i = index; i >= 0 && i < steps.length; i += by) {
        if (isLoop(steps[i])) {
            depth += steps[i].type === 'loop-start' ? 1 : -1;
            if (depth === 0) {
                return i;
            }
        }
    }
    return -1;
}

// Removes a sound, a level, or both ends of a loop. Everything else stays at
// its time, also the signals to the game that came with a sound.
export function removeRow(steps, id) {
    const index = indexOf(steps, id);
    const other = isLoop(steps[index]) ? otherEnd(steps, index) : -1;
    return steps.filter((_, i) => i !== index && i !== other);
}

// Repeats the rows from one to another, with what belongs to them, or null if
// that would be only a part of another loop, or nothing at all.
export function addLoop(steps, fromId, toId, passes, sounds) {
    const [first, last] = [indexOf(steps, fromId), indexOf(steps, toId)].sort((a, b) => a - b);
    const { frame } = steps[first];
    const [start] = groupOf(steps, first);
    const end = placeAfter(steps, last, sounds);
    let depth = 0;
    const isWhole = steps.slice(start, end.at).filter(isLoop).every(({ type }) => {
        depth += type === 'loop-start' ? 1 : -1;
        return depth >= 0;
    });
    if (!isWhole || depth !== 0 || end.frame === frame) {
        return null;
    }
    const withEnd = insert(steps, end.at, { frame: end.frame, type: 'loop-end', id: newId() });
    return insert(withEnd, start, { frame, type: 'loop-start', passes, id: newId() });
}

// What the game may notice, as a list of texts. `old` and `track` are Tracks.
export function gameNotes(old, track, steps) {
    const countOf = (wanted) => steps.filter(({ type }) => type === wanted).length;
    const signals = countOf('signal');
    const places = countOf('start-deferred');
    const lengthOf = ({ frameCount, loop }) => (loop ? loop.endFrame - loop.startFrame : frameCount);
    const difference = lengthOf(track) - lengthOf(old);
    const isLoop = Boolean(old.loop && track.loop);
    const isSameKind = Boolean(old.loop) === Boolean(track.loop);
    return [
        !isSameKind && (track.loop
            ? 'The track now repeats until the game starts something else on its channel.'
            : 'The track used to repeat until the game started something else. Now it ends, and it is silent after that.'),
        isSameKind && difference !== 0 && `${isLoop ? 'The part that repeats' : 'The track'} is ${seconds(difference)} s ${difference > 0 ? 'longer' : 'shorter'} than now.${isLoop ? '' : ' The game doesn\'t know that, and may start what comes next at the same time as before.'}`,
        signals > 0 && `The track sends ${signals} ${signals === 1 ? 'signal' : 'signals'} to the game while it plays. They move together with the sound before them, but stay if it is removed.`,
        places > 0 && `Other music that waits can start at ${places} ${places === 1 ? 'place' : 'places'} in the track. ${places === 1 ? 'It stays' : 'They stay'} if a sound is removed.`,
    ].filter(Boolean);
}
