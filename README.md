# WPC Edit
## To run the app, go to https://permartinson.github.io/wpcedit

A web app for accessing contents of WPC Pinball ROM files. Built on the WPCEdit.js library and the Vue.js framework.

The app is configured as a PWA, which means it may be used as a desktop app if the browser supports it (see for example https://support.google.com/chrome_webstore/answer/3060053?hl=en).  

This is an updated version of Garrett Lee's original WPC Edit software, now built as a web app instead of the original Windows-only app. The user interface has been completely revised and now offers a complete overview of the DMD graphics. The user does no longer have to step through all frames to get to a specific one. The app also includes a checksum editor, and a list of the game's strings (texts) in every language, with search, export and import as JSON. Images and sprite tables can be exported as Aseprite files, changed in Aseprite and imported again ("Import Aseprite file" above the full frame list and the sprite list). As for strings, the app first shows what the import will do, and the whole import is one change.

A ROM can be opened as it is, or in a zip file. If there are several games or versions among the files, you choose one of them. Old zip files, packed with the method "implode", work too. Everything is unpacked in the browser, and nothing is sent anywhere.

The strings can be edited. A text that fits is written where it is; a longer text is written in free space in the same part of the ROM, which the WPCEdit.js library marks so that it is known again when the saved ROM is loaded. Every change can be undone, and the changes are kept in the browser until the ROM is unloaded. A changed text file can be imported again: the app first shows what the import will do, and the whole import is one change. When the ROM is saved, you choose whether the checksum is updated (suggested), disabled or left as it is.

New characters can be added to the game's fonts for texts ("Add characters" in "Sprites and fonts"), for languages that need more than A-Z. The app makes a suggestion for letters with an accent from the font's own letters: ring, dots, acute, grave, circumflex, tilde, caron and cedilla. Others, such as Ø, start as a copy of a similar letter or an empty box, and are drawn in Aseprite. A new character is as high as the others in the font. Its code is the one of Latin-1 (or of code page 437 in Bram Stoker's Dracula, whose fonts have it), or else a free one. The ROM doesn't say what a character with a free code is, so the app remembers it in the browser; on another computer it is shown as its code. The initials for the highscores can still only be A-Z.

The Highscores view shows the highscores that the game starts with, and they can be changed. The game keeps its highscores in its own memory, so new ones show only after a factory reset, which also resets the game's settings. Under Checksum and metadata you can change the name and version that the game shows in its service menu.

The Game adjustments view lists the adjustments in the game's service menu: the feature adjustments, which are the game's own, and the standard ones that all games have. It shows their factory values and which values they can have, and has a search. They can't be changed. Some default values depend on the country that the machine is set up for, and are marked.

The Sounds view lists, plays and exports the sounds of the games. The sounds are in ROMs of their own: open them together with the game ROM, or add them in the view. It shows the tracks that the game plays, and the sounds that they are made of, with intro and loop. A whole track can be played and exported as one WAV file, mixed as in the game. So can a single sound, and everything can be exported at once as a zip file with a list. Sounds can be replaced with sound files of your own. A new sound is made to fit where the old one is, and you can compare them and adjust the volume, the treble and which parts get the best quality. In a track you can change when each sound starts, which sound it is, how many times it is played and on which channel. You can also add and remove sounds, levels and parts that repeat, and listen to the whole track before you change it. "Save ROM" saves everything that has changed, both the game ROM and the sound ROMs, in one zip file if there are several. Indiana Jones, Judge Dredd and Star Trek: The Next Generation, from 1993, have older sound formats, where a new sound gets a little more noise in the same space. Of them, only Star Trek has been tried with all its sound ROMs.

For games from before DCS, from 1990 to 1993, the view has music, effects, speech and the recordings that they use. They can be played and exported as WAV files, with the part that repeats played up to three times. The speech and the recordings can be replaced with sound files of your own. A track with notes can also be exported as a file for [Furnace](https://github.com/tildearrow/furnace), a program for music on old sound chips, with the notes, the instruments, the recordings and the loop. Music can be changed there, or written from the start, and put back in the game. How long new sounds and songs can be depends on the empty space in the sound ROMs, which some games have very little of. It is tried with Funhouse, Slugfest, Terminator 2, The Addams Family, Creature from the Black Lagoon and Twilight Zone. The other games from those years should work, but haven't been tried.

## Disclaimer

WPC Edit is an independent project. It is not affiliated with, endorsed by or sponsored by the copyright or trademark holders of the games. Names of games and companies are only used to describe what the software works with, and trademarks belong to their respective owners.

- **ROM images are not included.** You need to have the right to use the ROM image that you load, and it is up to you to determine if you can use this software without violating any agreement or law.
- **The contents of a ROM image are copyrighted.** Do not distribute ROM images, modified or not, and do not publish or sell exported images, texts, sounds or code without permission from the copyright holder. The license of this software covers only its own code.
- **You use modified ROM images at your own risk.** They can damage a pinball machine.

## Development

Requires Node.js 22.12 or later.

```
npm install
npx playwright install chromium  # once, the browser for the screen tests
npm run dev      # start the app at http://localhost:8080/wpcedit/
npm run dev:local  # the same, with the library source in ../js/wpcedit.js
npm run lint
npm test         # tests; the ROM tests use ROM files in ../js/wpcedit.js/roms
npm run test:update  # regenerate the export snapshots after an intended change
npm run test:screen  # screen tests in Chromium (needs npm run build first)
npm run test:screen:update  # regenerate the screen snapshots after an intended change
npm run test:coverage  # which parts of src/ the Vitest tests run (report in coverage/)
npm run check    # lint, tests, build and screen tests; exit code 0 = OK
npm run build    # build the app to dist/
npm run preview  # serve the built app
```

`npm run check` also runs on GitHub for every push and pull request (`.github/workflows/check.yml`). The tests that need a ROM are skipped there, because the ROM files are not on GitHub.

To run `npm run check` with your ROM files before every push, turn on the git hook in `.githooks/` once with `npm run hooks:on`. Turn it off again with `npm run hooks:off`.

ROM files are copyrighted and are never committed. The tests read them from the folder in `WPCEDIT_ROMS`, or from `../js/wpcedit.js/roms`. Tests that need a ROM are shown as skipped when it is missing. Zip files in the folder `zips` inside that folder are used to test the unpacking and the sound ROMs. The other tests of the sounds use a small made-up game (`tests/makeSoundRoms.mjs`, and `tests/makeOlderSoundRoms.mjs` for the games before DCS).

## Accessibility

The app aims at [WCAG 2.2](https://www.w3.org/TR/WCAG22/) level AA. `npm run check` stops on most problems, but some things only a person can check. For every change:

- **Keyboard:** everything works with Tab, Shift+Tab, Enter, Space and Esc. Use `<button>` for actions and `<router-link>`/`<a>` for navigation, never a clickable `<div>`. Focus is always visible (the orange `:focus-visible` ring in `App.vue`), and Tab never gets stuck.
- **Names:** every button, link and field has a name a screen reader can read: visible text, a `<label>`, or `aria-label` when there is only an icon. Icons are `aria-hidden`. DMD images have `role="img"` and a description.
- **Windows and dialogs:** use `BaseModal` or `AlertDialog`. They move focus in and back, keep Tab inside, close with Esc and make the page behind inert.
- **Contrast:** text at least 4.5:1 against its background, large text and borders of controls at least 3:1. On the dark backgrounds, use `--grey8` or lighter for text.
- **Messages** that appear after an action have `role="status"` (or `role="alert"` for errors), so they are read out.
- **Motion:** animations respect `prefers-reduced-motion`.
- **Tests:** a new view, window or dialog is added to `tests/screen/accessibility.spec.mjs` (axe) and, if it has new controls, to `tests/screen/keyboard.spec.mjs`. Keep `knownViolations` empty; the lint rules from `eslint-plugin-vuejs-accessibility` are errors.
- **Before a release:** try the app with VoiceOver (Cmd-F5 on a Mac) in Safari: tab through each view, open a window, and check that what is read out makes sense.

## Known issues

- Importing many changed strings at once takes time: a few seconds for every 100 changes, both when the file is checked and when it is imported. A way to make many changes in one go in WPCEdit.js would make it faster.
- Images that flip pixels with XOR (encoding 0x06 and 0x07) can be exported but not changed by an import, since WPCEdit.js can't write XOR images.
- BMP export does not work with some sprite dimensions. All sprites are now exported as full 128x32 frames.
- Sprite table adress propery is not fully working, seems to generate the same address for all tables.

## Inria Sans

- The font is [Inria Sans](https://github.com/BlackFoundryCom/InriaFonts) by Black[Foundry], from the package `@fontsource/inria-sans`. It comes with the app (`src/assets/fonts.css`), so nothing is fetched from another site. Its license (SIL Open Font License 1.1) is shown in Settings.

## WPCEdit.js

- This project is built upon my Javascript library WPCEdit.js, which is port of the original WPC Edit app. The repository for the library is here: https://github.com/permartinson/wpcedit.js

## DCSExplorer.js

- The sounds of games from 1993 and later are read with my library [DCSExplorer.js](https://github.com/permartinson/dcsexplorer.js), a port of the decoder in [DCSExplorer](https://github.com/mjrgh/DCSExplorer) by Michael J Roberts. It has a license of its own (BSD 3-Clause), which the app shows in Settings.
- `src/helpers/soundRomList.js` has the checksums of the sound ROMs of all WPC games, so that the app knows which game a file is for. They come from the list of games in [PinMAME](https://github.com/vpinball/pinmame).

## Pin2151Explorer.js

- The sounds of games from before DCS are read with my library [Pin2151Explorer.js](https://github.com/permartinson/pin2151explorer.js). It has ports of the sound chip in [ymfm](https://github.com/aaronsgiles/ymfm) by Aaron Giles and of the speech decoder in PinMAME. Its license (BSD 3-Clause) is also shown in Settings.
- The library gives the notes and what is written to the sound chip. The app makes the files for Furnace from that: `src/helpers/trackToFurnace.js` decides what goes into the song, and `src/helpers/furnaceFile.js` writes the file.
