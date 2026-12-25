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

const isRow = ({ type }) => rowTypes.includes(type);
const isLoop = ({ type }) => loopTypes.includes(type);
const followsSound = ({ type }) => type === 'stop' || levelTypes.includes(type);
const seconds = (frames) => (Math.abs(frames) * FRAME_SECONDS).toFixed(2);

export const withIds = (steps) => steps.map((step, id) => ({ ...step, id }));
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

// The rows of the table: the sounds, the loops and the end, as [{ id, type,
// frame, ... }]. `frame` is when it happens as the track is heard. `track` is
// the Track that the steps give, or null if they can't be used, and `sounds`
// is from readSounds() in stores/soundStore.js.
export function trackRows(steps, track, sounds) {
    const added = addedByLoops(steps);
    return steps.flatMap((step, i) => {
        if (!isRow(step)) {
            return [];
        }
        const row = { ...step, frame: step.frame + added[i] };
        if (step.type !== 'play') {
            return [row];
        }
        const { name, duration } = sounds[step.sound];
        return [{ ...row, name, duration, note: track ? soundNote(row, duration, track) : '' }];
    });
}

// Tells if the sound is cut off, and by what
function soundNote({ sound, channel, repeats, frame }, duration, track) {
    const played = track.sounds.find((other) => other.startFrame === frame && other.channel === channel && other.sound === sound);
    if (!played) {
        return 'Never played, since the loop before it doesn\'t end.';
    }
    const missing = Math.round(duration / FRAME_SECONDS) * repeats - played.frameCount;
    if (missing <= unheardFrames) {
        return '';
    }
    const end = frame + played.frameCount;
    const next = track.sounds.find((other) => other !== played && other.startFrame === end && other.channel === channel);
    const cause = next ? `by ${formatAddress(next.address)}, the next sound on channel ${channel}` : 'before its end';
    return played.frameCount === 0
        ? `Not heard: cut off ${cause}.`
        : `Cut off after ${seconds(played.frameCount)} s ${cause}.`;
}

// The steps that belong to the row at the index, and move with it: levels
// right before a sound, and signals to the game while it plays. The end has
// the levels that come after the last sound.
function groupOf(steps, index) {
    const { type, frame } = steps[index];
    const group = [index];
    if (isLoop(steps[index])) {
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

// The first and last frame that the row can be moved to. A sound stays inside
// its loop, and the start and end of a loop don't go past other steps, since
// that would change what is repeated.
function limitsOf(steps, index, group, withRest) {
    const step = steps[index];
    const before = steps.slice(0, index).filter((_, i) => !group.includes(i));
    const after = steps.slice(index + 1).filter((other, i) => !group.includes(index + 1 + i) && other.type !== 'wait-forever');
    const [first, last] = [group[0], group[group.length - 1]].map((i) => steps[i].frame);
    const edgeBefore = step.type === 'play' ? before.findLast(isLoop) : before[before.length - 1];
    const edgeAfter = step.type === 'play' ? after.find((other) => isLoop(other) || other.type === 'end') : after[0];
    return {
        min: (edgeBefore?.frame ?? 0) + step.frame - first,
        max: withRest || !edgeAfter ? Infinity : edgeAfter.frame - (last - step.frame),
    };
}

// Moves a row to a frame, counted as in trackRows(), as { steps, isLimited }.
// `withRest` moves everything after it as much. `isLimited` is true if it
// couldn't go all the way.
export function moveRow(steps, id, toFrame, withRest) {
    const index = steps.findIndex((step) => step.id === id);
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

// What the game may notice, as a list of texts. `old` and `track` are Tracks.
export function gameNotes(old, track, steps) {
    const signals = steps.filter(({ type }) => type === 'signal').length;
    const lengthOf = ({ frameCount, loop }) => (loop ? loop.endFrame - loop.startFrame : frameCount);
    const difference = lengthOf(track) - lengthOf(old);
    const isLoop = Boolean(old.loop && track.loop);
    return [
        difference !== 0 && `${isLoop ? 'The part that repeats' : 'The track'} is ${seconds(difference)} s ${difference > 0 ? 'longer' : 'shorter'} than now.${isLoop ? '' : ' The game doesn\'t know that, and may start what comes next at the same time as before.'}`,
        signals > 0 && `The track sends ${signals} ${signals === 1 ? 'signal' : 'signals'} to the game while it plays. They move together with the sound before them.`,
    ].filter(Boolean);
}
