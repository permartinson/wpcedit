// Helpers for the highscores and the metadata views: the name, version and high
// scores of the game as the views show them, and the checks of what is
// typed. The library checks the same things again when a change is made.

export const placeNames = ['Grand Champion', 'Highscore 1', 'Highscore 2', 'Highscore 3', 'Highscore 4'];

const longestName = 16;

// What the views show of a Rom from the library. Plain data, so that Vue
// can keep it. What can't be found in the ROM is null.
export function readGame(rom) {
    const { game, highScores } = rom;
    return {
        name: game.name ?? null,
        number: game.number ?? null,
        version: game.version ?? null,
        versionStyle: game.versionStyle ?? null,
        scoreUnit: highScores.unit ?? null,
        highScores: [...highScores],
        scoresInSomeCountries: highScores.variants.map((scores) => [...scores]),
    };
}

// 52000000 as "52,000,000"
export function formatScore(score) {
    return score.toLocaleString('en-US');
}

// The number in a typed score, which may have commas, points or spaces
// between the thousands, or null if it isn't a number
export function parseScore(text) {
    const digits = text.trim().replace(/(\d)[\s.,](?=\d{3}(?!\d))/g, '$1');
    return /^\d{1,15}$/.test(digits) ? Number(digits) : null;
}

// What is wrong with a name, or an empty text
export function nameProblem(name) {
    if (name.trim() === '') {
        return 'Write a name.';
    }
    if (name.length > longestName) {
        return `The name is ${name.length} characters. It can be ${longestName} at most.`;
    }
    const invalid = [...new Set(name)].filter((character) => !/[ -~]/.test(character) || '#%\\'.includes(character));
    return invalid.length > 0 ? `The game can't show ${invalid.join(' ')}` : '';
}

export function versionProblem(version, style) {
    if (style === 'decimal') {
        return /^\d{1,2}\.\d{1,2}$/.test(version.trim()) ? '' : 'Write a version such as 1.0 or 1.09, up to 99.99.';
    }
    return /^\d{1,2}$/.test(version.trim()) ? '' : 'Write a whole number from 0 to 99.';
}

export function initialsProblem(initials) {
    return /^[A-Z ]{3}$/.test(initials) ? '' : 'Write 3 characters: A-Z or space.';
}

// What is wrong with each of the typed scores, or empty texts. `places`
// are the highscores of the ROM, with the limits of each place.
export function scoreProblems(texts, places, unit) {
    const scores = texts.map(parseScore);
    return scores.map((score, index) => {
        const { minScore, maxScore } = places[index];
        if (score === null) {
            return 'Write the whole score in digits.';
        }
        if (score % unit !== 0) {
            return `The game counts highscores in steps of ${formatScore(unit)}.`;
        }
        if (score < minScore || score > maxScore) {
            return `The score has to be from ${formatScore(minScore)} to ${formatScore(maxScore)}.`;
        }
        if (index > 0 && scores[index - 1] !== null && score > scores[index - 1]) {
            return 'The score can\'t be higher than the one above.';
        }
        return '';
    });
}

// The steps of a change of the highscores or the metadata: { type: 'game', name,
// version, highScores }, with only what has changed. highScores has
// { initials, score } for each place. Each step changes nothing if it fails.
export function gameChangeSteps(rom, { name, version, highScores }) {
    return [
        name !== undefined && (() => rom.game.editName(name)),
        version !== undefined && (() => rom.game.editVersion(version)),
        highScores !== undefined && (() => rom.highScores.editAll(highScores)),
    ].filter(Boolean);
}
