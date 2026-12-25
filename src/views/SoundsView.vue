<template>
    <div class="scroll-area">
        <div class="main-container">
            <div class="content-wrapper sounds">
                <p v-if="reason" class="body-sm notice"><LargeIcon type="info"></LargeIcon><span>{{ reason }}</span></p>
                <template v-else>
                    <p v-if="message" class="body-sm notice"><LargeIcon type="info"></LargeIcon><span>{{ message }}</span></p>
                    <p v-if="error" class="body-sm notice" role="alert"><LargeIcon type="warning"></LargeIcon><span>The sounds can't be read: {{ error }}</span></p>
                    <SoundRomLoader v-if="!isReady && !error" :files="files" :missing="missing" :needsFirst="needsFirst" @chosen="addFiles"></SoundRomLoader>

                    <div v-if="files.length > 0" class="about">
                        <p v-if="checkText" class="body-sm">{{ checkText }}</p>
                        <p v-if="damagedText" class="body-sm">{{ damagedText }}</p>
                        <StandardButton size="small" @click="replaceFiles">Replace sound ROMs</StandardButton>
                    </div>

                    <p v-if="isReady && sounds === null" class="label-md" role="status">Reading the sounds…</p>
                    <template v-if="isReady && sounds !== null">
                        <p class="body-sm">The game plays tracks. A track plays one or more sounds, and music often has an intro and a part that repeats. The ROM has no names for them, only numbers for the tracks and addresses for the sounds.</p>
                        <p v-if="!canReplace" class="body-sm">The sounds of this game can't be replaced yet, since it is from 1993 and has an older sound format. The tracks can be edited.</p>
                        <div class="tools">
                            <div class="kinds" role="group" aria-label="Show">
                                <StandardButton v-for="kind in kinds" :key="kind.key" size="small" :type="shown === kind.key ? 'primary' : ''" :aria-pressed="shown === kind.key" @click="shown = kind.key">{{ kind.name }} ({{ kind.count }})</StandardButton>
                            </div>
                            <div class="exports">
                                <StandardButton size="small" :disabled="progress !== null" @click="exportAll">Export all {{ shown }}</StandardButton>
                                <StandardButton size="small" @click="exportTrackList">Export track list</StandardButton>
                            </div>
                        </div>
                        <div class="changes">
                            <StandardButton v-if="canReplace" size="small" @click="chooseImport(null)">Import sounds</StandardButton>
                            <p class="label-md change-count">{{ changeCount }} {{ changeCount === 1 ? 'change' : 'changes' }}</p>
                            <StandardButton size="small" :disabled="changeCount === 0" @click="undo">Undo</StandardButton>
                            <StandardButton size="small" :disabled="changeCount === 0" @click="revertAll">Revert all</StandardButton>
                            <StandardButton v-if="changeCount > 0" size="small" type="primary" @click="isSaving = true">Save sound ROMs</StandardButton>
                            <input ref="importFiles" class="visually-hidden" type="file" accept="audio/*,.wav,.mp3" :multiple="importTo === null" tabindex="-1" aria-hidden="true" @change="importChosen">
                        </div>
                        <div class="search">
                            <p class="label-sm">Search</p>
                            <TextInput label="Search" placeholder="Address of a sound or number of a track" :value="query" @input="query = $event"></TextInput>
                        </div>
                        <p class="label-md status" role="status">{{ statusText }}</p>
                        <TrackList v-if="shown === 'tracks'" :tracks="foundTracks" :playing="player.playing" @toggle="toggleSound" @toggleTrack="toggleTrack" @edit="editTrack" @export="exportTrack" @exportParts="exportTrackParts"></TrackList>
                        <SoundTable v-else :sounds="foundSounds" :canReplace="canReplace" :playing="player.playing" @toggle="toggleSound" @export="exportSound" @replace="chooseImport"></SoundTable>
                    </template>
                </template>
            </div>
        </div>

        <ImportSoundsDialog :request="importing" :sounds="sounds ?? []" @close="importing = null" @replaced="soundsReplaced"></ImportSoundsDialog>
        <EditTrackDialog :track="editing" :sounds="sounds ?? []" @close="editing = null" @changed="trackChanged"></EditTrackDialog>
        <AlertDialog :show="isSaving" title="Save sound ROMs" @cancel="isSaving = false">
            <p class="body-sm">{{ savingText }}</p>
            <p class="body-sm">You run the saved ROMs in your game at your own risk. Test them carefully in an emulator, such as PinMAME, before you put them in a machine.</p>
            <div class="alert-footer">
                <StandardButton type="primary" @click="saveSoundRoms" data-autofocus>Save</StandardButton>
                <StandardButton @click="isSaving = false">Cancel</StandardButton>
            </div>
        </AlertDialog>
        <AlertDialog :show="isLeaving" title="Replace sound ROMs?" @cancel="isLeaving = false">
            <p class="body-sm">You have changed the sounds or tracks. The changes are lost if you haven't saved them.</p>
            <div class="alert-footer">
                <StandardButton type="primary" @click="isLeaving = false" data-autofocus>Cancel</StandardButton>
                <StandardButton @click="removeFiles">Replace sound ROMs</StandardButton>
            </div>
        </AlertDialog>
        <ChooseRomDialog title="Choose a version" text="There is more than one version of the sound here. Which one do you want to use?" :choices="choices" @choose="chooseVersion" @close="choices = []"></ChooseRomDialog>
        <AlertDialog :show="alert !== ''" title="Sound ROMs" @cancel="alert = ''">
            <p class="body-sm">{{ alert }}</p>
            <div class="alert-footer">
                <StandardButton type="primary" @click="alert = ''" data-autofocus>OK</StandardButton>
            </div>
        </AlertDialog>
        <AlertDialog :show="waiting !== null" title="Use these sound ROMs?" @cancel="waiting = null">
            <p v-for="text in questions" :key="text" class="body-sm">{{ text }}</p>
            <div class="alert-footer">
                <StandardButton type="primary" @click="waiting = null" data-autofocus>Cancel</StandardButton>
                <StandardButton @click="useWaiting">Use them</StandardButton>
            </div>
        </AlertDialog>
    </div>
</template>

<script>
    import StandardButton from '../components/ui/buttons/StandardButton.vue';
    import TextInput from '../components/ui/inputs/TextInput.vue';
    import LargeIcon from '../components/icons/LargeIcon.vue';
    import AlertDialog from '../components/ui/modals/AlertDialog.vue';
    import ChooseRomDialog from '../components/ui/modals/ChooseRomDialog.vue';
    import EditTrackDialog from '../components/ui/modals/EditTrackDialog.vue';
    import ImportSoundsDialog from '../components/ui/modals/ImportSoundsDialog.vue';
    import SoundRomLoader from '../components/ui/sounds/SoundRomLoader.vue';
    import SoundTable from '../components/ui/sounds/SoundTable.vue';
    import TrackList from '../components/ui/sounds/TrackList.vue';
    import store from "../stores/store.js";
    import { markRaw } from 'vue';
    import { storeToRefs } from 'pinia';
    import { useMainStore } from '../stores/mainStore.js';
    import { useSoundStore } from '../stores/soundStore.js';
    import { readRomFiles } from '../helpers/romFiles.js';
    import { findGame, listText, unsupportedReason } from '../helpers/soundRoms.js';
    import { describeTrack, searchSounds, searchTracks, soundsText, trackKey } from '../helpers/soundText.js';
    import { createSoundPlayer } from '../helpers/soundPlayer.js';
    import { saveDataAsFile } from '../helpers/export.js';
    import { writeZip } from '../helpers/zip.js';

    const MainStore = useMainStore(store);
    const SoundStore = useSoundStore(store);

    // How many sounds or tracks are decoded between the pauses in an export
    const exportedPerPause = 10;
    const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

    // The sounds of the game, from its sound ROMs. They can come with the
    // game ROM, or be added here.
    export default {
      name: 'SoundsView',
      components: {
        StandardButton,
        TextInput,
        LargeIcon,
        AlertDialog,
        ChooseRomDialog,
        EditTrackDialog,
        ImportSoundsDialog,
        SoundRomLoader,
        SoundTable,
        TrackList
      },
      data() {
        return {
          // What the store has read, or null until it is done
          sounds: null,
          tracks: [],
          shown: 'tracks',
          query: '',
          player: createSoundPlayer(),
          // The versions of the sound to choose from, when there are several
          choices: [],
          // A plan from the store that needs a yes, or null
          waiting: null,
          alert: '',
          // { done, count, name } while everything is exported, or null
          progress: null,
          // The sound that the file field is for, or null for several files
          importTo: null,
          // { files, sound } while the import window is open, or null
          importing: null,
          // The track that is edited, or null
          editing: null,
          isSaving: false,
          // Asks before other sound ROMs are loaded, when there are changes
          isLeaving: false,
          // What just happened, for the status text
          done: ''
        }
      },
      setup() {
        const { game, fileName } = storeToRefs(MainStore);
        const { files, missing, needsFirst, soundName, check, isReady, canReplace, error, message, revision, changeCount, soundRevision } = storeToRefs(SoundStore);
        return { game, fileName, files, missing, needsFirst, soundName, check, isReady, canReplace, error, message, revision, changeCount, soundRevision };
      },
      beforeRouteEnter() {
        MainStore.setViewTitle("Sounds");
        MainStore.isAtHomeView = false;
      },
      beforeUnmount() {
        this.player.stop();
      },
      watch: {
        revision: {
          immediate: true,
          async handler() {
            this.player.stop();
            this.sounds = null;
            this.query = '';
            this.done = '';
            await this.readLists();
          }
        },
        // The lists stay while they are read again, so that nothing jumps
        soundRevision() {
          this.player.stop();
          return this.readLists();
        },
        query() {
          this.done = '';
        },
        shown() {
          this.done = '';
        }
      },
      computed: {
        reason() {
          return unsupportedReason(this.game);
        },
        gameName() {
          return findGame(this.game?.number)?.name ?? this.game?.name?.trim() ?? 'the game';
        },
        checkText() {
          const names = listText(this.files.map(({ name }) => name));
          switch (this.check) {
            case 'other':
              return `These sound ROMs are for ${this.soundName}, not for ${this.gameName}: ${names}.`;
            case 'unknown':
              return `WPC Edit couldn't check that these sound ROMs are for ${this.gameName}: ${names}.`;
            default:
              return '';
          }
        },
        damagedText() {
          const damaged = this.files.filter(({ isDamaged }) => isDamaged).map(({ chip }) => chip);
          return damaged.length === 0 ? '' : `${listText(damaged)} ${damaged.length === 1 ? 'has' : 'have'} the wrong checksum, so something in ${damaged.length === 1 ? 'it' : 'them'} is changed or damaged.`;
        },
        questions() {
          if (!this.waiting) {
            return [];
          }
          const { check, soundName, replaced } = this.waiting;
          return [
            check === 'other' && `They are for ${soundName}, but the game you have opened is ${this.gameName}.`,
            replaced.length > 0 && `${listText(replaced)} ${replaced.length === 1 ? 'is' : 'are'} already loaded, in another version. The new ${replaced.length === 1 ? 'file replaces it' : 'files replace them'}.`
          ].filter(Boolean);
        },
        savingText() {
          const names = this.isSaving ? SoundStore.changedFiles().map(({ name }) => name) : [];
          if (names.length === 0) {
            return 'The sounds are the same as when they were loaded.';
          }
          return names.length === 1
            ? `The changes are in ${names[0]}. The other sound ROMs stay as they are.`
            : `The changes are in ${listText(names)}, which are saved in a zip file. Other sound ROMs stay as they are.`;
        },
        kinds() {
          return [
            { key: 'tracks', name: 'Tracks', count: this.tracks.length },
            { key: 'sounds', name: 'Sounds', count: this.sounds.length }
          ];
        },
        isSearching() {
          return this.query.trim() !== '';
        },
        foundSounds() {
          return this.isSearching ? searchSounds(this.sounds, this.query) : this.sounds;
        },
        foundTracks() {
          return this.isSearching ? searchTracks(this.tracks, this.query) : this.tracks;
        },
        statusText() {
          if (this.progress !== null) {
            const { done, count, name } = this.progress;
            return `Exporting: ${done} of ${count} ${name}`;
          }
          if (this.done) {
            return this.done;
          }
          const [count, name] = this.shown === 'sounds' ? [this.foundSounds.length, 'sound'] : [this.foundTracks.length, 'track'];
          return `${count} ${name}${count === 1 ? '' : 's'}${this.isSearching ? ' found' : ''}`;
        }
      },
      methods: {
        async readLists() {
          if (!this.isReady) {
            return;
          }
          const sounds = await SoundStore.readSounds();
          if (sounds) {
            // They are replaced when something changes, and there are many
            this.tracks = markRaw(SoundStore.readTracks().map(describeTrack));
            this.sounds = markRaw(sounds);
          }
        },
        // Opens the file field, for one sound or for files named as sounds
        async chooseImport(sound) {
          this.importTo = sound;
          await this.$nextTick();
          this.$refs.importFiles.value = '';
          this.$refs.importFiles.click();
        },
        importChosen(event) {
          const files = [...event.target.files];
          if (files.length > 0) {
            this.player.stop();
            this.importing = markRaw({ files, sound: this.importTo });
          }
        },
        soundsReplaced(names) {
          this.importing = null;
          this.done = names.length === 1 ? `Sound ${names[0]} is replaced.` : `${names.length} sounds are replaced.`;
        },
        editTrack(track) {
          this.player.stop();
          this.editing = track;
        },
        trackChanged({ name }) {
          this.editing = null;
          this.done = `Track ${name} is changed.`;
        },
        undo() {
          SoundStore.undo();
          this.done = 'The last change is undone.';
        },
        revertAll() {
          SoundStore.revertAll();
          this.done = 'All changes are undone.';
        },
        saveSoundRoms() {
          this.isSaving = false;
          const files = SoundStore.changedFiles();
          if (files.length === 1) {
            saveDataAsFile(files[0].bytes, files[0].name, 'application/octet-stream');
          } else if (files.length > 1) {
            this.saveZip(files, 'sound-roms');
          }
        },
        async addFiles(files) {
          let result;
          try {
            result = await readRomFiles(files);
          } catch (error) {
            result = { error: `The files could not be read: ${error.message}` };
          }
          if (result.error) {
            this.alert = result.error;
          } else {
            this.addRoms(result.roms);
          }
        },
        addRoms(roms) {
          const plan = SoundStore.plan(roms, this.game);
          if (plan.error) {
            this.alert = plan.error;
          } else if (plan.choices) {
            this.choices = markRaw(plan.choices);
          } else if (plan.check === 'other' && this.check !== 'other' || plan.replaced.length > 0) {
            this.waiting = markRaw(plan);
          } else {
            SoundStore.use(plan);
          }
        },
        chooseVersion({ incoming }) {
          this.choices = [];
          this.addRoms(incoming);
        },
        useWaiting() {
          SoundStore.use(this.waiting);
          this.waiting = null;
        },
        replaceFiles() {
          if (this.changeCount > 0) {
            this.isLeaving = true;
          } else {
            this.removeFiles();
          }
        },
        removeFiles() {
          this.isLeaving = false;
          SoundStore.clear();
          // The button is gone, so the keyboard goes on from the file field
          this.$nextTick(() => this.$el.querySelector('input[type=file]')?.focus());
        },
        toggleSound(index) {
          return this.toggle(index, () => SoundStore.wavOf(index));
        },
        toggleTrack(track) {
          return this.toggle(trackKey(track), () => this.trackWav(track));
        },
        // Null, with a message, if a sound in the track is damaged
        trackWav({ number, name }) {
          const wav = SoundStore.trackWavOf(number);
          if (!wav) {
            this.alert = `Track ${name} can't be played. It has no sounds, or one of them is damaged.`;
          }
          return wav;
        },
        async toggle(key, getWav) {
          if (this.player.playing === key) {
            this.player.stop();
            return;
          }
          const wav = getWav();
          if (!wav) {
            return;
          }
          try {
            await this.player.play(key, wav);
          } catch (error) {
            this.alert = `The browser can't play the sound: ${error.message}`;
          }
        },
        // The files have the address as their name, so that the sound can be
        // found again
        exportSound({ index, name }) {
          saveDataAsFile(SoundStore.wavOf(index), `${name}.wav`, 'audio/wav');
        },
        nameWithoutExtension() {
          return this.fileName.replace(/\.[^/.]+$/, "");
        },
        saveZip(files, suffix) {
          const zip = new Blob(writeZip(files));
          saveDataAsFile(zip, `${this.nameWithoutExtension()}-${suffix}.zip`, 'application/zip');
        },
        exportTrack(track) {
          const wav = this.trackWav(track);
          if (wav) {
            saveDataAsFile(wav, `${this.nameWithoutExtension()}-track-${track.name}.wav`, 'audio/wav');
          }
        },
        exportTrackParts({ number, name }) {
          const track = SoundStore.readTracks().find((other) => other.number === number);
          const sounds = this.sounds.filter(({ index }) => track.sounds.some(({ sound }) => sound === index));
          this.saveZip([...this.wavFiles(sounds), textFile(`track-${name}.txt`, track.toText())], `track-${name}-parts`);
        },
        exportTrackList() {
          saveDataAsFile(SoundStore.tracksText(), `${this.nameWithoutExtension()}-tracks.txt`, 'text/plain');
        },
        // Damaged sounds are left out
        wavFiles(sounds) {
          return sounds
            .map(({ index, name }) => ({ name: `${name}.wav`, bytes: SoundStore.wavOf(index) }))
            .filter(({ bytes }) => bytes !== null);
        },
        // The tracks or the sounds, whichever is shown
        async exportAll() {
          const { shown, sounds } = this;
          const files = shown === 'tracks'
            ? await this.convertAll(this.tracks.filter(({ isPlayable }) => isPlayable), shown, (tracks) => this.trackWavFiles(tracks))
            : await this.convertAll(sounds, shown, (some) => this.wavFiles(some));
          if (!files) {
            return;
          }
          if (shown === 'sounds') {
            files.push(textFile('sounds.txt', soundsText(sounds)));
          }
          files.push(textFile('tracks.txt', SoundStore.tracksText()));
          this.saveZip(files, shown);
        },
        trackWavFiles(tracks) {
          return tracks
            .map(({ number, name }) => ({ name: `track-${name}.wav`, bytes: SoundStore.trackWavOf(number) }))
            .filter(({ bytes }) => bytes !== null);
        },
        // Converts a few at a time, and shows how far it is. Returns null if
        // there are other sound ROMs or another view before it is done.
        async convertAll(items, name, convert) {
          const { revision } = this;
          const files = [];
          for (let start = 0; start < items.length; start += exportedPerPause) {
            this.progress = { done: start, count: items.length, name };
            await pause();
            if (this.revision !== revision || !this.$el?.isConnected) {
              this.progress = null;
              return null;
            }
            files.push(...convert(items.slice(start, start + exportedPerPause)));
          }
          this.progress = null;
          return files;
        }
      }
    }

    const textFile = (name, text) => ({ name, bytes: new TextEncoder().encode(text) });
</script>

<style scoped>
.sounds {
    padding-top: var(--space-md);
}
.notice {
    display: flex;
    align-items: center;
}
.notice .icon {
    flex-shrink: 0;
    margin-right: var(--space-sm);
    background-color: var(--accent);
}
.about {
    margin: var(--space-md) 0;
}
.tools {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: var(--space-sm) var(--space-md);
}
.kinds,
.exports {
    display: flex;
    gap: var(--space-sm);
}
.changes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-sm) var(--space-md);
    margin-top: var(--space-md);
}
/* The file field is opened with the buttons, as in the Strings view */
.visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
.search {
    max-width: 44rem;
    margin: var(--space-md) 0;
}
.status {
    margin-bottom: var(--space-sm);
}
.alert-footer {
    display: flex;
    justify-content: center;
    gap: var(--space-md);
    margin-top: var(--space-lg);
}
</style>
