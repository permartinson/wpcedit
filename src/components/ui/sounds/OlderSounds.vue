<template>
    <div>
        <p v-if="lists === null && !alert" class="label-md" role="status">Reading the sounds…</p>
        <template v-if="lists !== null">
            <p class="body-sm">The game plays tracks: music, effects and speech. The sound chip YM2151 makes the notes, and the rest are recordings. The ROM has no names for them, only numbers for the tracks and addresses for the sounds. A track with notes can be opened in <a target="_blank" href="https://github.com/tildearrow/furnace">Furnace</a>, a program for music on old sound chips.</p>
            <div class="tools">
                <div class="group" role="group" aria-label="Show">
                    <StandardButton v-for="{ key, name, items } in kinds" :key="key" size="small" :type="shown === key ? 'primary' : ''" :aria-pressed="shown === key" @click="shown = key">{{ name }} ({{ items.length }})</StandardButton>
                </div>
                <div class="group">
                    <StandardButton ref="exportAll" size="small" :aria-disabled="isBusy" :disabled="kind.items.length === 0" @click="exportAll">Export all {{ kind.name.toLowerCase() }}</StandardButton>
                    <StandardButton size="small" :aria-disabled="isBusy" @click="exportTrackList">Export track list</StandardButton>
                </div>
            </div>
            <SoundChanges ref="changes" @chosen="importChosen" @done="done = $event"></SoundChanges>
            <div class="fields">
                <div class="search">
                    <p class="label-sm">Search</p>
                    <TextInput label="Search" placeholder="Address of a sound or number of a track" :value="query" @input="query = $event"></TextInput>
                </div>
                <div class="loops">
                    <p class="label-sm">Play the part that repeats</p>
                    <SelectInput name="loops" label="Play the part that repeats" :options="loopOptions" @change="setLoops"></SelectInput>
                </div>
            </div>
            <div class="status">
                <p class="label-md" role="status">{{ statusText }}</p>
                <StandardButton v-if="isBusy" ref="stop" size="small" @click="stopExport">Stop</StandardButton>
            </div>
            <SoundTable v-if="shown === 'sounds'" canReplace :sounds="found" :playing="playing" :isBusy="isBusy" @toggle="toggleSound" @export="exportSound" @replace="$refs.changes.choose($event)"></SoundTable>
            <TrackList v-else :tracks="found" :playing="playing" :isBusy="isBusy" @toggle="toggleSound" @toggleTrack="toggleTrack" @export="exportTrack" @exportFurnace="exportFurnace" @importFurnace="chooseFurnace" @exportParts="exportParts"></TrackList>
            <input ref="furnaceFile" class="visually-hidden" type="file" accept=".fur" tabindex="-1" aria-hidden="true" @change="furnaceChosen">
        </template>
        <ReplaceMusicDialog :request="replacing" :sounds="toPlay" @close="replacing = null" @replaced="musicReplaced"></ReplaceMusicDialog>
        <ImportSoundsDialog :request="importing" :sounds="lists?.sounds ?? []" @close="importing = null" @replaced="soundsReplaced"></ImportSoundsDialog>
        <AlertDialog :show="alert !== ''" title="Sounds" @cancel="alert = ''">
            <p class="body-sm">{{ alert }}</p>
            <div class="alert-footer">
                <StandardButton type="primary" @click="alert = ''" data-autofocus>OK</StandardButton>
            </div>
        </AlertDialog>
    </div>
</template>

<script>
import { markRaw } from 'vue';
import { storeToRefs } from 'pinia';
import AlertDialog from '../modals/AlertDialog.vue';
import ImportSoundsDialog from '../modals/ImportSoundsDialog.vue';
import ReplaceMusicDialog from '../modals/ReplaceMusicDialog.vue';
import SelectInput from '../inputs/SelectInput.vue';
import SoundChanges from './SoundChanges.vue';
import SoundTable from './SoundTable.vue';
import StandardButton from '../buttons/StandardButton.vue';
import TextInput from '../inputs/TextInput.vue';
import TrackList from './TrackList.vue';
import store from '../../../stores/store.js';
import { useSoundStore } from '../../../stores/soundStore.js';
import { saveDataAsFile, saveZipAsFile, textFile } from '../../../helpers/export.js';
import { createOlderSounds } from '../../../helpers/olderSoundsWorker.js';
import { createSoundPlayer } from '../../../helpers/soundPlayer.js';
import { searchSounds, searchTracks, soundFileName, soundsText, trackKey } from '../../../helpers/soundText.js';

const SoundStore = useSoundStore(store);

const trackKinds = [
    { key: 'music', name: 'Music' },
    { key: 'effect', name: 'Effects' },
    { key: 'speech', name: 'Speech' },
];

// The tracks and sounds of a game from before DCS. It is made again when other
// sound ROMs are loaded.
export default {
    name: 'OlderSounds',
    components: {
        AlertDialog,
        ImportSoundsDialog,
        ReplaceMusicDialog,
        SelectInput,
        SoundChanges,
        SoundTable,
        StandardButton,
        TextInput,
        TrackList
    },
    props: {
        // What the exported files are named after
        fileName: String
    },
    data() {
        return {
            // { tracks, sounds } from helpers/olderSounds.js, or null until they are read
            lists: null,
            shown: 'music',
            query: '',
            loops: 1,
            player: createSoundPlayer(),
            // What will be played when it is ready, { key, text }, or null
            loading: null,
            // A text about what is exported, or null
            exporting: null,
            // { track, file, name } for the window that replaces music, or null
            replacing: null,
            // { files, sound } for the window that imports sounds, or null
            importing: null,
            // What just happened, for the status text
            done: '',
            alert: ''
        };
    },
    setup() {
        const { soundRevision } = storeToRefs(SoundStore);
        return { soundRevision };
    },
    created() {
        // One worker each, so that the user can listen during a long export,
        // and the lists can be read while something is played
        const files = SoundStore.originalFiles();
        [this.toPlay, this.toExport, this.toRead] = Array.from({ length: 3 }, () => createOlderSounds(files, SoundStore.madeChanges()));
        this.readLists();
    },
    beforeUnmount() {
        this.player.stop();
        this.toPlay.close();
        this.toExport.close();
        this.toRead.close();
    },
    watch: {
        // The lists stay while they are read again, so that nothing jumps
        soundRevision() {
            this.player.stop();
            this.loading = null;
            if (this.isBusy) {
                this.stopExport();
            }
            for (const worker of [this.toPlay, this.toExport, this.toRead]) {
                worker.stop();
                worker.setChanges(SoundStore.madeChanges());
            }
            this.readLists();
        },
        query() {
            this.done = '';
        },
        shown() {
            this.done = '';
        }
    },
    computed: {
        kinds() {
            const { tracks, sounds } = this.lists;
            return [
                ...trackKinds.map((kind) => ({ ...kind, items: tracks.filter((track) => track.kind === kind.key) })),
                { key: 'sounds', name: 'Sounds', items: sounds }
            ];
        },
        kind() {
            return this.kinds.find(({ key }) => key === this.shown);
        },
        isSearching() {
            return this.query.trim() !== '';
        },
        found() {
            const { items } = this.kind;
            if (!this.isSearching) {
                return items;
            }
            return this.shown === 'sounds' ? searchSounds(items, this.query) : searchTracks(items, this.query);
        },
        loopOptions() {
            return ['Once', 'Twice', '3 times'].map((label, i) => ({ label, value: i + 1, selected: this.loops === i + 1 }));
        },
        isBusy() {
            return this.exporting !== null;
        },
        // What has a button that stops it: it is playing, or will be soon
        playing() {
            return this.loading?.key ?? this.player.playing;
        },
        statusText() {
            const now = this.exporting ?? this.loading?.text;
            if (now) {
                return now;
            }
            const name = this.shown === 'sounds' ? 'sound' : 'track';
            const { length } = this.found;
            return this.done || `${length} ${name}${length === 1 ? '' : 's'}${this.isSearching ? ' found' : ''}`;
        }
    },
    methods: {
        async readLists() {
            const lists = await this.read(this.toRead, 'lists');
            if (lists) {
                const isFirst = this.lists === null;
                this.lists = markRaw(lists);
                if (isFirst) {
                    this.shown = this.kinds.find(({ items }) => items.length > 0)?.key ?? 'music';
                }
            }
        },
        setLoops({ value }) {
            this.loops = Number(value);
        },
        // Resolves to undefined if it was stopped, or if it failed: then there
        // is a message
        async read(worker, method, ...args) {
            try {
                return await worker.run(method, ...args);
            } catch (error) {
                this.alert = `The sounds can't be read: ${error.message}`;
                return undefined;
            }
        },
        chooseFurnace(track) {
            this.replaceTrack = track;
            this.$refs.furnaceFile.click();
        },
        async furnaceChosen({ target }) {
            const [file] = target.files;
            const track = this.replaceTrack;
            if (file) {
                this.stopPlaying();
                this.replacing = markRaw({ track, name: file.name, file: new Uint8Array(await file.arrayBuffer()) });
            }
            // So that the same file can be chosen again
            target.value = '';
        },
        stopPlaying() {
            this.player.stop();
            this.toPlay.stop();
            this.loading = null;
            this.done = '';
        },
        musicReplaced({ name }) {
            this.replacing = null;
            this.done = `Track ${name} is replaced.`;
        },
        importChosen(request) {
            this.stopPlaying();
            this.importing = markRaw(request);
        },
        soundsReplaced(names) {
            this.importing = null;
            this.done = names.length === 1 ? `Sound ${names[0]} is replaced.` : `${names.length} sounds are replaced.`;
        },
        toggleSound(index) {
            return this.toggle(index, 'the sound', async () => {
                const wav = await this.toPlay.run('soundWav', index);
                if (wav === null) {
                    return false;
                }
                return wav && this.player.play(index, wav);
            });
        },
        toggleTrack(track) {
            const key = trackKey(track);
            return this.toggle(key, `track ${track.name}`, () => this.player.playWhileMade(
                key, this.toPlay.stream('trackChunks', track.number, this.loops), this.cantPlay));
        },
        cantPlay(error) {
            this.alert = `The sound can't be played: ${error.message}`;
        },
        // `start` starts to play it. It resolves to false if there is nothing to play.
        async toggle(key, name, start) {
            const { playing } = this;
            this.stopPlaying();
            if (playing === key) {
                return;
            }
            const loading = markRaw({ key, text: `Getting ${name} ready…` });
            this.loading = loading;
            try {
                const isPlaying = await start();
                // Something else can have been started meanwhile
                if (this.loading === loading && isPlaying === false) {
                    this.nothingIn(name);
                }
            } catch (error) {
                if (this.loading === loading) {
                    this.cantPlay(error);
                }
            } finally {
                if (this.loading === loading) {
                    this.loading = null;
                }
            }
        },
        stopExport() {
            this.toExport.stop();
            this.done = 'The export is stopped.';
        },
        // Runs an export, which can read with toExport and change the text.
        // There is one at a time.
        async whileExporting(text, run) {
            if (this.isBusy) {
                return;
            }
            this.done = '';
            this.exporting = text;
            try {
                await run();
            } finally {
                // The Stop button goes away, and the focus shouldn't
                if (this.$refs.stop?.$el === document.activeElement) {
                    this.$refs.exportAll.$el.focus();
                }
                this.exporting = null;
            }
        },
        // Whether there is nothing to use. Tells why, unless it was stopped.
        isMissing(data, name) {
            if (data === null) {
                this.nothingIn(name);
            }
            return !data;
        },
        nothingIn(name) {
            this.alert = `There is nothing to get from ${name}. It can be damaged.`;
        },
        save(name, method, args, fileName, type) {
            return this.whileExporting(`Exporting ${name}…`, async () => {
                const data = await this.read(this.toExport, method, ...args);
                if (!this.isMissing(data, name)) {
                    saveDataAsFile(data, fileName, type);
                }
            });
        },
        exportSound({ index, name }) {
            return this.save(`sound ${name}`, 'soundWav', [index], soundFileName(name), 'audio/wav');
        },
        exportTrack({ number, name }) {
            return this.save(`track ${name}`, 'trackWav', [number, this.loops], `${this.fileName}-track-${name}.wav`, 'audio/wav');
        },
        exportFurnace({ number, name }) {
            const title = `${this.fileName} track ${name}`;
            return this.save(`track ${name}`, 'trackFurnace', [number, title], `${this.fileName}-track-${name}.fur`, 'application/octet-stream');
        },
        exportTrackList() {
            return this.save('the track list', 'tracksText', [], `${this.fileName}-tracks.txt`, 'text/plain');
        },
        // The recordings, and the notes as text
        exportParts({ number, name, parts }) {
            const indexes = parts.flatMap(({ items }) => items.map(({ sound }) => sound));
            const sounds = this.lists.sounds.filter(({ index }) => indexes.includes(index));
            return this.whileExporting(`Exporting track ${name}…`, async () => {
                const wavs = await this.convertAll(sounds, 'sounds', this.soundJob);
                const text = wavs && await this.read(this.toExport, 'trackText', number);
                if (text) {
                    saveZipAsFile([...wavs, textFile(`track-${name}.txt`, text)], `${this.fileName}-track-${name}-parts.zip`);
                }
            });
        },
        exportAll() {
            const { key, name, items } = this.kind;
            const isSounds = key === 'sounds';
            return this.whileExporting(`Exporting all ${name.toLowerCase()}…`, async () => {
                const wavs = await this.convertAll(items, isSounds ? 'sounds' : 'tracks', isSounds ? this.soundJob : this.trackJob);
                const text = wavs && await this.read(this.toExport, 'tracksText');
                if (text) {
                    const about = isSounds ? [textFile('sounds.txt', soundsText(items))] : [];
                    saveZipAsFile([...wavs, ...about, textFile('tracks.txt', text)], `${this.fileName}-${name.toLowerCase()}.zip`);
                }
            });
        },
        soundJob({ index, name }) {
            return { method: 'soundWav', args: [index], fileName: soundFileName(name) };
        },
        trackJob({ number, name }) {
            return { method: 'trackWav', args: [number, this.loops], fileName: `track-${name}.wav` };
        },
        // The WAV files of all, or null if it was stopped. Damaged ones are left out.
        async convertAll(items, name, getJob) {
            const jobs = items.map(getJob);
            const files = [];
            for (const [i, { method, args, fileName }] of jobs.entries()) {
                this.exporting = `Exporting: ${i} of ${jobs.length} ${name}`;
                const bytes = await this.read(this.toExport, method, ...args);
                if (bytes === undefined) {
                    return null;
                }
                if (bytes !== null) {
                    files.push({ name: fileName, bytes });
                }
            }
            return files;
        }
    }
};
</script>

<style scoped>
.tools,
.fields {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-sm) var(--space-md);
}
.group {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
}
.fields {
    margin: var(--space-md) 0;
}
.search {
    flex: 1 1 24rem;
    max-width: 44rem;
}
.loops {
    flex: 0 0 18rem;
}
.status {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-height: 3.2rem;
    margin-bottom: var(--space-sm);
}
.status p {
    margin: 0;
}
.visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
.alert-footer {
    display: flex;
    justify-content: center;
    margin-top: var(--space-lg);
}
</style>
