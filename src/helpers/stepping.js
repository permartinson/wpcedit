// Steps through images and pages without going past the first or the last

// The index `steps` away from `index`, of `count`
export function stepIndex(index, steps, count) {
    return Math.max(0, Math.min(index + steps, count - 1));
}

// The same in a list of numbers with gaps, as the sprites of a table are
export function stepInList(numbers, number, steps) {
    const position = numbers.indexOf(number);
    return position === -1 ? number : numbers[stepIndex(position, steps, numbers.length)];
}
