// Helpers for the Game adjustments view: the adjustments of the game as the view
// shows them, and the search in them.

// "ALL OFF": a value that the menu shows without any digit
const hasNoDigit = (text) => !/\d/.test(text);

// 40, 5,000,000 or 15 MINUTES, but not 0:40, 0.25 or 1/2, where a step can't
// be written as a number
const isWholeNumber = (text) => !/\d[:./]\d/.test(text);

// A number that is only shown as words, such as the date format, has few
// values. They are listed.
const mostWords = 8;

function numbersText({ min, max, step, format }) {
    const last = format(max);
    if (hasNoDigit(last) && (max - min) / step < mostWords) {
        const count = Math.floor((max - min) / step) + 1;
        return Array.from({ length: count }, (_, index) => format(min + index * step)).join(' · ');
    }
    // The first values can be words, as in "OFF · 1 to 20"
    const words = [];
    let first = min;
    while (first < max && hasNoDigit(format(first))) {
        words.push(format(first));
        first += step;
    }
    if (first + step > max) {
        return [...new Set([...words, format(first), last])].join(' · ');
    }
    const range = [...words, `${format(first)} to ${last}`].join(' · ');
    if (step === 1) {
        return range;
    }
    return isWholeNumber(format(first))
        ? `${range}, in steps of ${step.toLocaleString('en-US')}`
        : [...words, format(first), `${format(first + step)} to ${last}`].join(' · ');
}

// One adjustment as plain data: `values` is the list of its choices or a
// text such as "OFF · 1 to 20", and `otherDefaults` the default values in
// some countries. Those of prices and coins aren't all known, so none is
// given.
function readAdjustment(adjustment) {
    const { number, name, choices, defaultDependsOn, defaultValue, defaultVariants } = adjustment;
    const format = (value) => adjustment.format(value);
    const { min, max, step } = adjustment;
    return {
        number,
        name,
        defaultText: format(defaultValue),
        dependsOnCountry: defaultDependsOn !== undefined,
        otherDefaults: defaultDependsOn === 'country' ? defaultVariants.map(format) : [],
        values: choices ? [...choices] : numbersText({ min, max, step, format }),
    };
}

export function readAdjustments(rom) {
    return {
        game: rom.adjustments.game.map(readAdjustment),
        standard: rom.adjustments.standard.map(readAdjustment),
    };
}

// The adjustments with the text in their name, default value or choices
export function searchAdjustments(adjustments, query) {
    const text = query.trim().toLowerCase();
    return adjustments.filter(({ name, defaultText, values }) =>
        [name, defaultText, ...[values].flat()].some((value) => value.toLowerCase().includes(text)));
}
