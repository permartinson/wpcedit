// Changes that couldn't be made again when the app started, for example since
// a library has become stricter. They are kept in the browser, at their places
// in the list, until the user has said that they can be removed.
//
// Each is { position, change }: `position` is how many of the changes that
// were made come before it.

// The whole list, as it is saved: the changes that are made, and the others
// where they were
export function withUnmade(changes, unmade) {
    const at = (position) => unmade.filter((entry) => Math.min(entry.position, changes.length) === position).map(({ change }) => change);
    return [...changes.flatMap((change, position) => [...at(position), change]), ...at(changes.length)];
}

const quoted = (text) => `“${text.length > 60 ? `${text.slice(0, 60)}…` : text}”`;
const toCode = (index) => `0x${index.toString(16).padStart(2, '0').toUpperCase()}`;

// What a change to the game ROM was, for the user: one line for each part.
// `shownText` gives a text as the app shows it.
export function describeChange(change, shownText = (text) => text) {
    switch (change.type) {
        case 'group':
            return change.changes.flatMap((part) => describeChange(part, shownText));
        case 'edit':
        case 'add':
            return [`The text ${quoted(shownText(change.text))}`];
        case 'move':
            return [`The string ${change.key}, which got the same text as ${change.to}`];
        case 'image':
            return [`Full frame image ${change.index}`];
        case 'glyph':
            return [`Sprite ${toCode(change.index)} in table ${change.font}`];
        case 'characters':
            return [`The new characters ${change.characters.map(([, character]) => character).join(' ')}`];
        case 'game':
            return [
                change.name !== undefined && `The name of the game, ${quoted(change.name)}`,
                change.version !== undefined && `The version of the game, ${change.version}`,
                change.highScores !== undefined && 'The highscores',
            ].filter(Boolean);
        default:
            return ['A change of an unknown kind'];
    }
}
