# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.21.0] - 2026-12-31

### Changed
- Tracks in games from before DCS start to play almost at once. The app made the whole track first, and that could take half a minute for the longest. Now it makes the rest while you listen, and keeps only some seconds of it in memory. Exported files are the same as before.
- Tracks in games with DCS sound are played in the same way, also when you edit a track. The app no longer stops for a moment when you play a long one.

## [0.20.0] - 2026-12-29

### Added
- The app tells if the browser can't keep your work, since its storage is full or turned off, so that you can save the ROM before you close the page.
- The app tells when there is a new version of it, and "Update now" changes to it. The ROM and the changes stay open. Before, the new version came only after every tab with the app had been closed.

### Changed
- The libraries are updated: WPCEdit.js to 1.14.0, DCSExplorer.js to 0.10.0 and Pin2151Explorer.js to 0.5.1. With WPCEdit.js 1.14.0, Addams Family Values and Hot Shot Basketball show more of the game (such as the high scores), and "GREG MCKAY" in Dirty Harry can be longer than before.
- The font comes with the app instead of from Google, so the app looks the same without internet and nothing is fetched from another site.

### Fixed
- Changes are not lost without a word when they can't be made again as the app starts, for example after an update. The app tells which they are, and keeps them until you remove them. When one change to the sounds couldn't be made, all of them were missing.
- Medieval Madness 1.09b and 1.09c can be opened.
- The sounds of Doctor Who, White Water and Hot Shot Basketball can be opened. The app said that U18 was missing.
- Harley-Davidson is played right. 67 of its tracks had wrong notes. A few tracks in most of the other games from before DCS sound a little different too, more as in the games.
- No Fear and Congo have the right sounds whatever order the files come in. 46 of them could be wrong.
- A game with a damaged track can be opened. The app tells which track it is.
- Images that are drawn in the lists no longer stop other things that the page is loading.
- If the browser has removed the ROM that was open, the app starts without a ROM and tells why. It looked as if the ROM was still open, but every view was empty.
- An Aseprite file that wasn't exported from WPC Edit can be imported also when a hidden layer has more colors.
- The buttons for the next page and the next image stop at the last one, and lists with several pages say which page is shown.
- "Export range" for full frame images no longer uses the last image that was chosen for another image.
- Settings tells that the warning messages have been reset every time, not only the first.
- The app knows which game the sound ROMs of Addams Family Values and Hot Shot Basketball are for. For Strike Master and League Champ it says that the sounds can't be read, instead of asking for more sound ROMs.

## [0.19.0] - 2026-12-26

### Added
- New characters, such as Å, Ä and Ö, can be added to the game's fonts with "Add characters" in "Sprites and fonts". The app suggests what they look like from the letters of each font, and shows which fonts have room and how much space it takes. The new characters can be drawn again in Aseprite, and adding them can be undone.
- The fonts for texts show the code and the character of each picture, how many characters they have, and whether there is room for more.
- The window for changing a text shows it in the font you choose, as the game draws it, and warns if a font doesn't have one of the characters.

### Changed
- Characters outside A-Z are shown and written as they are, such as Å instead of `\xC5`, in the list of strings, in the search, when you change a text and in the JSON export. Files with the codes can still be imported.

### Fixed
- In "Sprites and fonts" the keyboard focus stays where it is after an import, Undo or "Show only changed".

## [0.18.0] - 2026-12-26

### Added
- Sounds can be added to and removed from a track in the window where it is edited. A new sound comes after the row you choose, and what comes after can make room for it. When a sound is removed, everything else stays at its time, also the signals to the game and the places where other music can start.
- "Show levels" shows how loud the channels are. Levels can be changed, added and removed, with or without a fade.
- "Repeat rows" makes a part of a track repeat, a number of times or until the game starts something else. It can be removed again.
- The channel of a sound in a track can be changed, so that sounds can play at the same time. The sound keeps its level.
- "Undo" in the window where a track is edited takes back one change at a time.
- The window tells if a track starts or stops repeating, and if a sound may not be heard since its channel has no level.

### Changed
- The notes about sounds that are cut off are shorter, so that they fit in the window.

## [0.17.0] - 2026-12-26

### Added
- The sounds of the games from before DCS, from 1990 to 1993, can be replaced with sound files of your own: the speech and the recordings that the music and the effects use. You can compare the sounds and adjust the volume before you replace. A sound that is longer than the old one is moved to empty space if there is any, and you see how much room there is.
- "Import sounds" replaces several of these sounds at once, by the names of the files.
- The music of these games can be replaced with a song from [Furnace](https://github.com/tildearrow/furnace). You see which channels are changed, what can't be used and how much space the song takes, and can play it as the game would. Channels that you haven't changed stay as they are.
- Changes to these sounds can be undone, or reverted all at once. They are kept if the app is closed, and "Save ROM" saves them.

### Changed
- The rows of the files for Furnace follow the rhythm of the music better, so most notes are at the start of a row.
- Slides and arpeggios that are added to an exported file sound as in a new song in Furnace.
- Export music to Furnace again before you change it, if you exported it with version 0.16.0. In many of the older files all channels would count as changed.
- The buttons for a track fit on small screens.

### Fixed
- The length of a fourth of the music in the games from before DCS was much too long, and its WAV files and files for Furnace had the same thing over and over.
- A sound effect in Funhouse was played wrong.
- In a few files for Furnace, some notes were longer than in the game.

## [0.16.0] - 2026-12-25

### Added
- The Sounds view opens the games from before DCS sound, from 1990 to 1993. It lists the music, the effects, the speech and the recordings that they use, and plays and exports them as WAV files. The part of the music that repeats can be played up to three times. The WAV file then has loop points. The sounds of these games can't be changed. It is tried with Funhouse, Slugfest, Terminator 2, The Addams Family, Creature from the Black Lagoon and Twilight Zone.
- "Furnace" exports a track from one of these games as a file for [Furnace](https://github.com/tildearrow/furnace), a program for music on old sound chips. It has the notes, the instruments, the recordings and the loop.
- Settings shows the license of the Pin2151Explorer.js library, which reads these sounds.

### Changed
- When sound ROMs of both kinds are opened together, those for the opened game are used.

## [0.15.0] - 2026-12-25

### Added
- Sounds can be replaced in the three games from 1993 too: Star Trek: The Next Generation, Indiana Jones and Judge Dredd. It works as for the other games, but their older sound formats give a little more noise in the same space.

### Changed
- Updated the DCSExplorer.js library from 0.6.0 to 0.7.0, which encodes sounds in the formats from 1993.

## [0.14.0] - 2026-12-25

### Added
- The Sounds view opens the three games from 1993 too: Star Trek: The Next Generation, Indiana Jones and Judge Dredd. Their sounds and tracks can be played and exported, and their tracks can be edited. Their sounds can't be replaced yet, so "Import sounds" and "Replace" aren't shown for them. Only Star Trek has been tried with all its sound ROMs.

### Changed
- "Save ROM" at the top saves everything that has changed, both the game ROM and the sound ROMs, and is shown in every view. If several files have changed they are saved in one zip file.
- Updated the DCSExplorer.js library from 0.5.0 to 0.6.0, which reads the sound format from 1993.

### Removed
- "Save sound ROMs" in the Sounds view. "Save ROM" does the same.

## [0.13.0] - 2026-12-25

### Added
- Tracks can be edited. Choose "Edit" for a track to change when each sound starts, which sound it is, how many times it is played, and when the track ends. The rest of the track can move with a sound or stay where it is. Levels, and signals that the track sends to the game, follow the sound they belong to.
- The whole track can be played before it is changed, and compared with how it is now. A note tells when a sound is cut off, and when the length of the track changes.
- Edited tracks are undone, kept and saved together with the replaced sounds. The checksums stay correct.

### Changed
- Updated the DCSExplorer.js library from 0.4.0 to 0.5.0, which changes the tracks.

## [0.12.0] - 2026-12-25

### Added
- Sounds can be replaced with sound files of your own, in any format that the browser can read. Choose "Replace" for a sound, or "Import sounds" for several files that are named as the sounds, such as the ones that the app exports. A new sound takes the same place in the ROM as the old one, with the best quality that fits.
- Before a sound is replaced you can listen to the old sound, your file and the result, and adjust the volume, the treble limit, and which parts of the sound and which frequencies get the best quality.
- Replaced sounds can be undone, one step at a time or all at once, and are kept if you reload the page. "Save sound ROMs" saves only the sound ROMs that have changed, with the same names and with correct checksums.

### Changed
- Updated the DCSExplorer.js library from 0.3.0 to 0.4.0, which encodes the sounds.

## [0.11.0] - 2026-12-25

### Added
- Whole tracks can be played and exported as one WAV file, with their sounds mixed together as in the game, with levels and fades. A part that repeats is played once and has loop points. All tracks can be exported as a zip file.

### Changed
- The Sounds view shows the tracks first, and the sounds after them.
- The export of the sounds in a track is called "Parts". "Export all" exports the tracks or the sounds, whichever are shown.
- Updated the DCSExplorer.js library from 0.2.0 to 0.3.0, which mixes the tracks.

## [0.10.0] - 2026-12-25

### Added
- A Sounds view, for games with DCS sound from 1994 and later. It lists every sound that the game plays, with its length, and plays one at a time when you press Play.
- The sound ROMs can come in the same zip file as the game, or be added in the Sounds view: all at once or a few at a time, as ROM files or zip files. The view shows which ones are missing, and asks before it uses sound ROMs for another game or replaces some with another version. They are kept in the browser until the game is unloaded. Files are recognized by their contents, so they can have any name.
- The tracks, which tell how the game puts its sounds together: which sounds each track plays, and its intro and loop.
- Sounds are exported as WAV files, one at a time, all sounds of a track, or all sounds of the game as a zip file with a list. A sound that repeats has loop points. The list of tracks can be exported as text.
- The license of the DCSExplorer.js library, in Settings under "About WPC Edit".

## [0.9.0] - 2026-12-25

### Added
- Zip files can be opened without unpacking them first, also old ones packed with the method "implode", which many zip files with ROMs use. Everything is unpacked in the browser, and the game keeps the file name it has in the zip.
- Several files can be chosen at once. The game ROM is found among them, and if there is more than one, for example several versions of a game, you choose which to open.

### Changed
- A file that isn't a game ROM, such as a sound ROM, gives a message that says so.

## [0.8.1] - 2026-12-24

### Added
- A disclaimer in the README, and in Settings under "About WPC Edit".

### Changed
- The text that you agree to when you load a ROM is clearer. It now says that you need to have the right to use the ROM, that no ROM images may be distributed, that texts, sounds and code are copyrighted as well as images, and that the project is independent of the copyright holders of the games. It is shown once more to everyone, also to those who agreed to the old text.

### Fixed
- Windows that are taller than the screen can be scrolled, and are not wider than the screen on a phone. The buttons of the disclaimer could end up outside the screen.

## [0.8.0] - 2026-12-23

### Added
- A Game adjustments view with the adjustments in the game's service menu, in two groups: the feature adjustments, which are the game's own, and the standard ones that all games have. It shows the factory value and the possible values of each, and has a search. Values that depend on the country are marked. The adjustments can't be changed.

### Changed
- Updated the WPCEdit.js library from 1.6.0 to 1.7.0, which reads the adjustments, and finds all strings of League Champ: 3,777 instead of 2,715. The export snapshots and the screen snapshots are unchanged.

## [0.7.1] - 2026-12-23

### Changed
- The first of the highscores is called "Grand Champion", as in the games.
- The version of a game is changed only under Metadata, and "Update checksum" is just a button. The checksum keeps following the version.

### Removed
- The version byte in the view "Checksum and metadata". It is still the last byte of the checksum shown there.

### Fixed
- "Update checksum" after "Disable checksum" gives the valid checksum back also when nothing else has changed.
- The windows for the highscores, name and version put focus in their first field at once, so that text typed right after opening can't end up in the wrong field.

## [0.7.0] - 2026-12-23

### Added
- A Highscores view with the champion and highscores 1-4 that the game starts with, which can be changed. If the game starts with other scores in some countries, they are listed. New highscores are used in every country, and show in the game after a factory reset.
- The name, number and version that the game shows in its service menu are under Checksum and metadata, where the name and version can be changed.
- The windows for the highscores, name and version show the limits, and what is wrong is written by the field. The changes are in the same list as the others, so they can be undone, and they are kept until the ROM is unloaded.
- The name of the game is shown at the top, above the file name.

### Changed
- The view "Checksum tool" is called "Checksum and metadata".
- Updated the WPCEdit.js library from 1.5.0 to 1.6.0, which reads and changes the name, version and highscores. The export snapshots and the screen snapshots are unchanged.
- The save dialog counts all changes, not only those to the strings.

### Fixed
- The checksum view said that the last byte of the checksum is the game version. Games with a version such as 1.0 show another one, and the view now says so.

## [0.6.0] - 2026-12-22

### Added
- ROMs of games with a segment display can be opened: Funhouse, Harley-Davidson and The Machine: Bride of Pin-Bot. Their strings can be read, changed and saved. They have no graphics, so the views for full frames and sprites are empty.

### Changed
- Updated the WPCEdit.js library from 1.4.0 to 1.5.0, which reads the images and fonts of every WPC game the way the game does (see Fixed). The screen snapshots are unchanged.

### Fixed
- All full frame images are shown in games where most or some were missing or wrong: Tales of the Arabian Nights (1,408, was 12), Black Rose (336, was 164), Gilligan's Island (294, was 0), The Party Zone (241, was 62), Slugfest (211, was 20), Terminator 2 (182, was 9), Doctor Who and Junk Yard 0.3.
- Sprite and font tables that were missing are shown (White Water, Corvette, No Good Gofers), and tables that were other data are gone (Black Rose, Star Trek: The Next Generation, Hurricane, Slugfest). In the export snapshots four sprites change in Medieval Madness (28/1, 28/4, 38/1 and 38/16), and in Cirqus Voltaire a character that was other data is gone (41/26).
- Changed images show in the game also in Road Show, where many didn't, and in games that store images in 0x0A and 0x0B, where a few came out wrong.

## [0.5.2] - 2026-12-22

### Changed
- Updated the WPCEdit.js library from 1.3.2 to 1.4.0, where the code is cleaned up and two errors are fixed (see Fixed). The screen snapshots are unchanged.

### Fixed
- Sprites in four shades that are taller than the display (33 to 64 rows) are shown and exported right. One of their two planes was read from the wrong place, so it was moved up and ended with parts of the next sprite. In the 11 test ROMs 37 sprites change: Fish Tales 12, Medieval Madness 8, Cirqus Voltaire 7, Monster Bash 6 and Attack from Mars 4. In the export snapshots one line changes in each of Fish Tales (sprite 21/1), Medieval Madness (36/1) and Cirqus Voltaire (47/1). Aseprite files of these sprites that were exported before have the old picture: export them again before you change them.
- A new checksum is found for every changed ROM and version. Before, the search failed for some of them.

## [0.5.1] - 2026-12-07

### Security
- `npm audit` reports 0 vulnerabilities (it reported 7). `cross-spawn` is held at 7.1.2 or later and `glob` at 15 or later with `overrides` in `package.json`, since eslint and vite-plugin-pwa (through workbox-build) still ask for older versions. Vue is updated from 3.5.x to 3.5.47 within the same range, for a fix in `@vue/server-renderer` (not used by the app). All of these are only used when building and testing, except Vue. The build has the same files and the same 45 precached entries as before.

### Changed
- Updated the WPCEdit.js library from 1.3.1 to 1.3.2. Glyphs right after their font table can now be changed where they are: the Aseprite import no longer has to write them in free space (in the 11 test ROMs, 1,746 of 16,054 glyphs were refused before, none now). The "Known issues" in the README no longer list it. The export snapshots and the screen snapshots are unchanged.
- `npm run check` runs faster: the Aseprite import test of every ROM is split into four files (`tests/asepriteImportRoms1-4.test.js`), and the axe screen test into six tests, so that they run at the same time. Here Vitest went from 93 to 63 seconds, and the longest axe test from 36 to 12 seconds. The tests check the same as before.
- The test folders and files are called snapshots instead of facit, as in the WPCEdit.js library: `tests/snapshots/` (the export), `tests/screen/snapshots/` (the screen tests) and `tests/exportSnapshot.test.js`. The files themselves are unchanged.

### Removed
- The `execa` development dependency. The deploy script (`npm run gh-pages-deploy`) uses Node's own `child_process` instead, which also removes the old `cross-spawn` 6 that `npm audit` reported. The script now goes back to the branch it started on (`main`) instead of `master`, which no longer exists.

## [0.5.0] - 2026-12-02

### Added
- The Aseprite import puts full frame images on the image chosen in the dialog ("Import to image"): frame 1 goes to that image and every later frame to the next one (in four shades each frame is an image and its blend image, so the images go two at a time). The number is filled in with the image the file was exported from, and as long as it is left as it is, every frame goes to the image it came from. Files drawn in Aseprite without data from WPC Edit can be imported too, if they are 128 × 32 pixels: the frames go to image 0 and on unless another number is chosen, transparent is transparent, and the other colors are ranked by brightness: a file with 2 colors is off and on, one with 4 is off, 40 %, 60 % and on. Another number of colors, or two colors that are equally bright, is refused with the reason.
- Changed images and sprites are marked (phase F.4): in the full frame list and the sprite list, an image or sprite that the changes have changed shows "Changed" in its top right corner, inside the frame of the image, and its name for screen readers ends in ", changed". "Show only changed" shows only those, with their number. The image windows show where the image is, its encoding and how many bytes it takes, and the same before the changes when they have changed it.
- Import of Aseprite files (phase F.3): "Import Aseprite file" above the full frame list and the sprite list reads a file from the Aseprite export and first shows what the import would do, as the strings import does: which images or glyphs get new pixels where they are, which are written in free space (and how many bytes, per page), which are the same as now, and what is left out and why. Nothing changes until "Start import"; the import is one change, so Undo (now also above the two lists, with "Revert all" and the number of changes) takes it back. What the file shows is what counts: an image is the same if it gives the frame the file shows, and in a stacked range each changed image is written so that the game, drawing the images on top of each other, shows each frame as Aseprite does. Transparent pixels are bytes the image skips; in an image that skips nothing they become off, and so do the transparent pixels of a group of 8 that is only partly transparent. Images that share their place are changed together when they all get the same pixels; otherwise the ones that change are written in free space. Left out, with the reason: frames without an image number (added in Aseprite) while the frames go to the images they came from, frames exported with images on top, XOR images that changed (the encoder can't write XOR), glyphs of another size, colors that are not DMD colors, and images that fit neither where they are nor in free space. A file from another ROM gets a warning. The changes are kept with the string changes, so they are made again when the app is opened.
- `src/helpers/aseprite.js` reads and writes Aseprite files (phase F, the ground for exporting and importing images): the header, layers, cels (raw, compressed and linked), palettes (the new palette chunk and the old one that Aseprite 1.3.5 writes when no color has alpha), user data with text, color and properties, and several frames. Tags, slices, tilemaps and other chunks are skipped. Files are written with indexed colors; RGBA and grayscale files can be read, and `indexedPixels()` turns their colors into palette indices. `layerImage()` places a cel in the sprite. zlib comes from the browser (`CompressionStream`), so no package is added. Checked with Vitest, and by reading ten files from Aseprite's own test sprites (indexed, RGBA, groups, linked cels, tags, slices, properties), writing the indexed ones again and comparing every layer in every frame.
- Export as Aseprite (phase F): "Aseprite file" in the "Export as" list of the image window and the sprite window. In the image window, "Export main and blend plane" (while "Blend with" is checked) writes both images in four shades, as the window shows them (the main image 60 %, the blend image 40 %), and "Export main plane" and "Export blend plane" write one image in two colors. Images placed on top are exported as shown, without a mask. "Export range" writes a range of images as frames of one file. In the sprite window, a sprite or the whole table ("Export whole table"), one frame per glyph in its own size; tables with bi-color sprites are in four shades. The palette is transparent, off, (40 %, 60 %,) on. Bytes that an image skips with its mask are transparent, and an image that flips pixels with XOR is written as it looks on an empty display. The file has the name and SHA-1 of the ROM and the number of each image or glyph, for the import. Vitest exports and reads back images and every font table of each ROM, and a screen test, the axe test and the keyboard test go through the export.

### Changed
- The export buttons of the image window and the sprite window: PNG has one button, "Export render", which saves what the display shows. Aseprite has one button, "Export blended planes", while "Blend with" is checked, and "Export main plane" and "Export blend plane" while it is not. The 1-bit formats always have the two plane buttons.
- "Export range" as Aseprite exports blended pairs while "Blend with" is checked (images 2+3, 4+5 and so on, in four shades, the file name ends in `-blended`), and single images in two colors while it is unchecked. The range starts at the image shown, so only the last image is chosen. When a range has images with transparent pixels, each frame gets its own layer and shows the layers of the frames before it, so the whole picture can be seen while drawing. Each later layer holds the pixels that change when the game draws its images on top of the frames before, each plane on its own and with masks and XOR, so every frame looks as in the game and as "Apply on top" shows it.
- Sprite tables are exported as Aseprite as one sprite map instead of one frame per glyph: the glyphs side by side, in rows about 200 pixels wide, with the place and size of each glyph in the user data. In the sprite window, "Export blended planes" as Aseprite writes the 128×32 view with the sprite and its blend sprite where they are placed.
- The screen facit has four sprites less in the sprite list of each game: the new import row above the list moves the last row out of view. The sprites shown are the same.
- Updated the WPCEdit.js library from 1.2.0 to 1.3.1, which can change, add and move images and glyphs and encode full frame images. The app looks and works the same; the export facit and the screen facit are unchanged.

### Fixed
- A changed full frame image is only written in an encoding that the ROM's own images have (WPCEdit.js 1.3.1). Before, the import could write the Williams logo of Junk Yard L-2 in encoding 0x04, which none of its images has, and the game skipped it (checked in WPC-EMU). Now it is written in 0x01, as before the change, and shows.
- Aseprite export of XOR images (encoding 06 and 07): pixels that the image doesn't flip are transparent instead of black, and flipped pixels are lit. Before, an image such as Junk Yard image 399 came out almost all black.

## [0.4.0] - 2026-11-30

### Added
- The store can change strings, as the ground for editing them in the Strings view: `editString(key, text)` writes new text where a string is (every string that shares the place changes too), `addString(key, text)` writes a longer text in free space and points only this string to it, and `moveString(key, to)` points a string to another string's place. Strings are found by the key of the JSON export, as the ROM was loaded. Every change is a line in a list of changes; `undo()` takes back the last one and `revertAll()` all of them. The ROM as it was loaded and the list are saved in the browser's cache, so the changes are made again when the app is opened later. The ROM being edited is never loaded again while it is edited, since the library keeps track of what has changed.
- "Save ROM" first opens a dialog with a short note that you run the saved ROM in your game at your own risk and should test it carefully in an emulator first, and, under the heading "Checksum", a line that says the checksum needs to be updated for the game to accept the ROM, with an "Update checksum" checkbox that is checked from the start. Unchecked, the checksum bytes are saved as they are. When the checksum test is already turned off, in the ROM or with "Disable checksum" in the checksum view, the dialog asks nothing about the checksum and keeps it turned off. The checksum is changed on a copy, and the file name has the checksum the saved file has. The dialog is in the accessibility and keyboard screen tests.
- Editing strings in the Strings view (phase E): the text of a string is an orange button, like a link, that opens a dialog with the string in every language, in boxes two by two, each with a field that starts with the text it has now. The fields line up, and Save and Cancel are on the left. A language that shares its text with another (often an untranslated text that shows the English one) follows it while "Same text as English" is checked; unchecked, it gets a text of its own. Lower case letters become upper case as they are typed in a text that is all upper case now (the game's codes, such as `%d`, stay as they are); almost every game has a few texts in lower case, so this is decided text by text. A character the game's own strings don't use stays in the field and is pointed out, and the text can't be saved until it is changed. Codes are written `\xNN`, as in the export. A counter under each field shows the bytes and how many fit in the string's place. A text that fits is written in place; a longer text, or a text that only some of the strings sharing a place get, is written in free space in the same page, and the dialog says how many bytes that takes and how many are free. When strings outside the dialog share the text, it asks whether to change them too (the default). All the changes of the dialog are one change. The dialog is in the accessibility and keyboard screen tests, and a screen test edits a string, undoes it, writes a longer one and checks the saved file with the library.
- A row of edit controls above the strings: the number of changes, Undo (takes back the last change), Revert all, and "Show only changed". Changed strings are marked "Changed", in grey after the text.
- "Import from JSON" in the Strings view (phase E): reads a file made with "Export all as JSON", for example after the texts have been changed or translated, and shows what the import will do before anything changes: how many strings get a new text in their place, how many get a longer text in free space and how many bytes that takes in each page, texts shared by strings that get different texts (the strings that change get the new text in free space, the others keep theirs), and the strings that are left out and why (a key that isn't in this ROM, a character the game can't show, the code `\x00`, an unfinished code, no free space). Lower case letters become upper case in a text that is all upper case now, as in the edit dialog. A file exported from another ROM gives a warning, and can still be imported. The import is one change, so one Undo takes it back. The dialog is in the accessibility and keyboard screen tests, and Vitest tests import changed exports of every ROM.

### Changed
- Updated the WPCEdit.js library from 1.1.0 to 1.2.0, which can change strings (`edit`, `move`, `add`) and maps the free space of a ROM (`rom.space`). The app looks and works the same; the export facit and the screen facit are unchanged.
- The checksum view no longer changes the ROM and loads it again. "Update checksum" and "Disable checksum" choose what the save dialog suggests, and the view shows the checksum the saved ROM will get.
- A checkbox (`CheckBox`) now only tells its parent the new value. Before, the input's own change event reached the parent too, as if the box had been checked.
- Primary buttons (orange text) are a shade darker, grey4 instead of grey5, so that the text has enough contrast (4.7:1 instead of 4.2:1). The accessibility test found it when it checked the views with "Save ROM" showing.
- "Export all as JSON" writes the keys and the SHA-1 of the ROM as it was loaded, also after strings have been changed or moved, so that the file can be imported again. The texts are those of the strings as they are now.
- The README describes editing and importing strings, and "Edit strings" is no longer on the wishlist.
- The number of strings and the table address in each table heading are right-aligned.

## [0.3.0] - 2026-11-30

### Added
- A Strings view ("Strings" on the home view): the texts the game shows, as WPCEdit.js 1.1 reads them from the ROM, in one long list for the chosen language (English, German, French and, in games with four languages, Spanish). The list is grouped by the tables in the ROM, numbered in order, with the text the code loads directly last. Each string has the game's own number where there is one (0x000F, 0x8001, 0xC010), the text, the length and how much fits at its address, and its ROM address. Codes such as `\x0A` and the thin comma `\` are dimmed. A search filters the list, and "Export all as JSON" downloads every table in every language (`rom.strings.toJSON()`). Like the images, the list is drawn in parts as you scroll. The view has its own accessibility and keyboard tests.

### Changed
- Updated the WPCEdit.js library from 0.7.0 to 1.1.0, and moved the app to its new API: the store loads the ROM with `WPCEdit.load()` and gets the images, fonts and checksum from the `Rom` it returns, instead of the old static API that 1.0 removed. The app looks and works the same; the export facit and the screen facit are unchanged.
- Updated the WPCEdit.js library from 0.6.0 to 0.7.0. The full frame list now ends at the last real image of the graphics table instead of showing the data after it (for example Fish Tales 806 images instead of 1482, Cactus Canyon 1453 instead of 2000). Bi-color sprites that hold both planes (header byte 0xFF) show their own first plane; before, it was a copy of the second. The export facit changes for 74 such sprites in 9 ROMs, and for the full frame images it picks from the middle and the end of the list, since the list is shorter. The app still uses the old API, which 0.7.0 keeps.
- Updated the WPCEdit.js library from 0.5.2 to 0.6.0. Full frame images with encoding 0x00, which were shown empty, now show their content; bi-color sprites with a pointer to their other plane (0xFE), which were empty, now show their image; a few 0x0A/0x0B images get the right last byte. The export facit changes for 34 sprites in 9 ROMs, all of them empty before.

## [0.2.0] - 2026-11-28

### Added
- An "Accessibility" section in the README with the rules every change follows (WCAG 2.2 AA), and how they are tested.
- A keyboard-only screen test (`tests/screen/keyboard.spec.mjs`) with Fish Tales and Medieval Madness: loads a ROM, opens and steps through full frame images and sprites, moves a sprite, disables the checksum and unloads the ROM using only Tab, Enter, Esc and the arrow keys. It checks that focus moves into each window, stays there and comes back when it closes.
- Arrow keys in the image windows: ← and → show the previous and next image or sprite, and with Shift they step 2.
- Accessibility checks (phase C): the screen tests run axe on every view, image window and dialog against WCAG 2.2 A and AA (`tests/screen/accessibility.spec.mjs`, with `@axe-core/playwright`). Problems that are known today are listed in the test and are fixed step by step; a new problem fails the test. ESLint also checks the templates with `eslint-plugin-vuejs-accessibility`.
- `npm run test:coverage`: a report of which parts of `src/` the Vitest tests run (with `@vitest/coverage-v8`). The components are mostly covered by the screen tests, which are not part of the report.
- GitHub Actions runs `npm run check` on every push and pull request. The tests that need a ROM are skipped there.
- A git hook (`.githooks/pre-push`) that runs `npm run check` with the ROM files before a push. Turn it on with `npm run hooks:on` and off with `npm run hooks:off`.
- Screen tests with Playwright (`npm run test:screen`, also part of `npm run check`): the built app is opened in Chromium, a ROM is loaded and every view is visited, including the image windows with blend, merge and moving a sprite, all display styles, the checksum view and a reload that restores the ROM from the cache. Every DMD is read back dot by dot and compared with a facit in `tests/screen/facit/`; the image lists are also compared with what the library decodes. Uses Fish Tales, The Shadow, Medieval Madness and Cactus Canyon. Run `npx playwright install chromium` once before the first run.
- More tests (phase R): export as data array, BMP and inverted BMP (every pixel checked), the blend export, merging planes, placing sprites in a full frame image, updating and disabling the checksum, loading the last ROM from the cache, and the file name of a downloaded ROM.
- Export facit (`tests/facit/`): a fingerprint of the data array, BMP and inverted BMP export of a selection of full frame images, merged images and sprites for each ROM, compared on every `npm test`. Regenerate with `npm run test:update` after an intended change. The files hold fingerprints only, never ROM data.
- Tests with Vitest (`npm test`): the formatting and export helpers, the main store's export functions, and a smoke test that loads every ROM file through the store. ROM files are read from `WPCEDIT_ROMS` or `../js/wpcedit.js/roms` and are never committed; without them the smoke test is skipped. `npm run check` runs lint, tests and build.
- `npm run dev:local` starts the app with the source code of the WPCEdit.js library in `../js/wpcedit.js` instead of the version from npm, so changes to the library show up in the app right away.
- This changelog.
- ESLint `camelcase` rule (`npm run lint`), the same naming standard as in the WPCEdit.js library. It only warns for now, while the old names are being renamed.

### Changed
- Accessibility (phase C): everything that can be reached with Tab shows an orange focus ring when it has keyboard focus (not on mouse clicks), the checkbox included. Grey text (the sprite table headings, the titles above the small images, "Position:" and the selected value in the select fields) is lighter, #BDBDBD instead of #828282, so the contrast is at least 4.5:1. With reduced motion turned on in the system settings, the fades between views are off. The accessibility lint rules are now errors, and the axe test has no known problems left.
- Accessibility (phase C): the DMD images have a description for screen readers, with the image number and its encoding, and in the image windows also what is blended, merged or placed on top. The images in the lists include the encoding too, for example "Full frame image 17, encoding 0x0B". Each view has its own page title, for example "Sprites and fonts – WPC Edit", and after moving to another view, focus goes to the view's heading. Messages in the checksum tool and the settings are read out when they appear.
- Updated the WPCEdit.js library from 0.5.1 to 0.5.2. A sprite moved past an edge of the image window is now cut off there; before, the part past the right edge came back on the left side one row down.
- Accessibility (phase C): the image windows, the disclaimer and the warning and error dialogs are dialogs for screen readers. When one opens, focus moves into it and the page behind it can no longer be reached; Tab stays inside the window; Esc closes it (in the warnings it means Cancel, the disclaimer still needs an answer), and focus goes back to where it was. The windows are moved to the end of the page (`<Teleport>`), which does not change how they look.
- Accessibility (phase C): the buttons on the home view are links, and the images in the full frame and sprite lists are buttons, so they can be reached with Tab and opened with Enter. Every image has a name for screen readers, for example "Full frame image 17" or "Sprite 0x41 (A), table 3". To keep Tab from passing hundreds of images, only 50 are in the Tab order at first; a button that is only visible when it has focus adds 50 more. Icon buttons (previous, next, close, move) and the form fields have names. A stray "¨" above the home view buttons is removed.
- The app is now built with Vite instead of Vue CLI, which is no longer actively maintained. Start it with `npm run dev` (`npm run serve` still works) at the same address as before, http://localhost:8080/wpcedit/. The app looks and works the same. Babel and `core-js` are no longer used, and ESLint is updated from 7 to 10 (`eslint.config.mjs`).
- `package-lock.json` now downloads all packages from the npm registry; most of them pointed to the mirror `registry.npmmirror.com`.
- Updated the WPCEdit.js library from 0.4.4 to 0.5.1. No change in how the app uses it.
- The plasma display is faster: it is only rendered when the image changes instead of 60 times per second, the filters are created once, and the PIXI app is no longer made reactive by Vue.

### Removed
- `node_modules/`, `dist/` and `.DS_Store` are no longer tracked in git; a `.gitignore` now keeps them out. Run `npm install` after cloning. The app is still deployed from the `gh-pages` branch.
- Five unused duplicate icons (`checksum 2.svg`, `fullframe 2.svg`, `hex 2.svg`, `settings 2.svg`, `sprites 2.svg`).
- Unused dependencies: `fabric`, `intersection-observer`, `vue-intersection-observer`, `vue-observe-visibility`, `pinia-plugin-persist`, `@pixi/filter-bloom`, `worker-plugin`, `sass` and `sass-loader`.

### Fixed
- "Export blend plane" did nothing for full frame images when exporting as BMP or data array, because of a misspelled method name (`blendImge`).
- Exporting an image as BMP or as a data array mirrored (and for inverted BMP, inverted) the bits of the image shown in the app, so the display could be wrong after an export. The export now works on a copy.
- Memory leak in the plasma display style: every time the large DMD view was redrawn (for example when stepping to the next image), 4,096 new dot sprites were added to the stage without removing the old ones. The dots are now created once and only change texture when the image changes.
- `register-service-worker` is now a direct dependency. The app imports it, but only got it through WPCEdit.js 0.4.4, and the library no longer includes it from 0.5.0.

[Unreleased]: https://github.com/permartinson/wpcedit/compare/v0.21.0...HEAD
[0.21.0]: https://github.com/permartinson/wpcedit/compare/v0.20.0...v0.21.0
[0.20.0]: https://github.com/permartinson/wpcedit/compare/v0.19.0...v0.20.0
[0.19.0]: https://github.com/permartinson/wpcedit/compare/v0.18.0...v0.19.0
[0.18.0]: https://github.com/permartinson/wpcedit/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/permartinson/wpcedit/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/permartinson/wpcedit/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/permartinson/wpcedit/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/permartinson/wpcedit/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/permartinson/wpcedit/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/permartinson/wpcedit/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/permartinson/wpcedit/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/permartinson/wpcedit/compare/v0.9.0...v0.10.0
[0.9.0]: https://github.com/permartinson/wpcedit/compare/v0.8.1...v0.9.0
[0.8.1]: https://github.com/permartinson/wpcedit/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/permartinson/wpcedit/compare/v0.7.1...v0.8.0
[0.7.1]: https://github.com/permartinson/wpcedit/compare/v0.7.0...v0.7.1
[0.7.0]: https://github.com/permartinson/wpcedit/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/permartinson/wpcedit/compare/v0.5.2...v0.6.0
[0.5.2]: https://github.com/permartinson/wpcedit/compare/v0.5.1...v0.5.2
[0.5.1]: https://github.com/permartinson/wpcedit/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/permartinson/wpcedit/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/permartinson/wpcedit/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/permartinson/wpcedit/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/permartinson/wpcedit/releases/tag/v0.2.0
