// Finds the rows for a tracker in music where only the times of the notes are
// known. Times are in seconds.
const shortestBeat = 0.06;
const longestBeat = 0.35;
const shortestRow = 0.015;
// How well the notes follow the rows, from 0 to 1. A long row is better than
// a short one if it is almost as good.
const goodEnough = 0.9;
const lowestFit = 0.5;
const rowWithoutBeat = 0.06;
// More than this isn't needed to find the beat, and takes long
const listenedSeconds = 60;
// A little before the notes, so that one that is early still gets the right row
const margin = 0.004;
const divisions = [1, 2, 3, 4, 6, 8];

// How well the times follow rows of a length, and where the rows start
function fitRows(times, length) {
    let [x, y] = [0, 0];
    for (const time of times) {
        const angle = (time / length) * 2 * Math.PI;
        x += Math.cos(angle);
        y += Math.sin(angle);
    }
    const phase = (Math.atan2(y, x) / (2 * Math.PI)) * length;
    return { fit: Math.hypot(x, y) / times.length, phase };
}

// `times` are those of the notes, and `period` is the length of the part that
// repeats, or of the whole track. The part that repeats gets a whole number
// of rows. `countCrowded(length, start)` tells how many notes don't get a row
// of their own. Returns { length, start }: there is a row at `start`.
export function findRows({ times, period, repeats, countCrowded }) {
    const heard = times.filter((time) => time < times[0] + listenedSeconds);
    const step = repeats ? 1 : 0.2;
    const candidates = [];
    for (let count = Math.max(1, Math.ceil(period / longestBeat)); period / count >= shortestBeat; count += step) {
        const length = period / count;
        candidates.push({ length, ...fitRows(heard, length) });
    }
    const best = Math.max(0, ...candidates.map(({ fit }) => fit));
    const beat = best >= lowestFit
        ? candidates.find(({ fit }) => fit >= goodEnough * best)
        : { length: repeats ? period / Math.max(1, Math.round(period / rowWithoutBeat)) : rowWithoutBeat, phase: heard[0] ?? 0 };

    const options = divisions
        .map((division) => ({ length: beat.length / division, start: beat.phase - margin }))
        .filter(({ length }, index) => index === 0 || length >= shortestRow)
        .map((rows) => ({ ...rows, crowded: countCrowded(rows.length, rows.start) }));
    const fewest = Math.min(...options.map(({ crowded }) => crowded));
    const { length, start } = options.find(({ crowded }) => crowded === fewest);
    return { length, start };
}
