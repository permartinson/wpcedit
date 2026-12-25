<template>
    <BaseModal :show="show" labelledBy="edit-track-title" @close="$emit('close')">
        <ModalHeader
            :stepBtns="false"
            :closeBtn="true"
            :title="title"
            titleId="edit-track-title"
            @close="$emit('close')">
        </ModalHeader>
        <div class="modal-body" v-if="show" tabindex="0" role="region" aria-label="Track">
            <div class="listen">
                <SoundButton compact kind="" name="the changed track" :isPlaying="player.playing === 'new'" @toggle="toggle('new', () => wavOfTrack(steps))">{{ isChanged ? 'Changed track' : 'Track' }}</SoundButton>
                <SoundButton v-if="isChanged" compact kind="" name="the track as it is now" :isPlaying="player.playing === 'old'" @toggle="toggle('old', () => wavOfTrack(original))">As it is now</SoundButton>
                <p v-if="problem" class="body-sm message error" role="alert">{{ problem }}</p>
                <p class="body-sm message" role="status">{{ message }}</p>
            </div>
            <p class="body-sm">Times are in seconds from the start of the track, in steps of 7.68 ms. The up and down arrow keys move one step.</p>
            <CheckBox class="with-rest" :checked="withRest" label="Also move everything that comes after" @change="withRest = $event"></CheckBox>
            <table class="steps">
                <thead>
                    <tr>
                        <th scope="col" class="label-sm">Start</th>
                        <th scope="col" class="label-sm">Sound</th>
                        <th scope="col" class="label-sm">Length</th>
                        <th scope="col" class="label-sm">Times</th>
                        <th scope="col" class="label-sm">Channel</th>
                        <th scope="col" class="label-sm">Note</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(row, index) in rows" :key="row.id">
                        <td><input class="field body-sm time" type="text" inputmode="decimal" autocomplete="off" :aria-label="`Start of ${rowName(row, index)}`" :value="timeText(row.frame)"
                            @change="setTime(row, $event.target)" @keydown.enter.prevent="setTime(row, $event.target, true)" @keydown.up.prevent="nudge(row, $event.target, 1)" @keydown.down.prevent="nudge(row, $event.target, -1)"></td>
                        <template v-if="row.type === 'play'">
                            <td>
                                <div class="sound">
                                    <SoundButton :name="`${row.name}, row ${index + 1}`" :isPlaying="player.playing === row.id" @toggle="toggle(row.id, () => wavOfSound(row))"></SoundButton>
                                    <input class="field body-sm mono address" type="text" list="track-sounds" autocomplete="off" spellcheck="false" :aria-label="`Sound in row ${index + 1}`" :value="row.name" @change="setSound(row, $event.target)">
                                </div>
                            </td>
                            <td class="body-sm">{{ formatDuration(row.duration) }}</td>
                            <td><input class="field body-sm times" type="number" min="0" max="255" :aria-label="`Times for ${rowName(row, index)}`" :value="row.repeats" @change="setTimes(row, 'repeats', $event.target)"></td>
                            <td class="body-sm">{{ row.channel }}</td>
                        </template>
                        <template v-else>
                            <td class="body-sm marker" colspan="2">{{ markerNames[row.type] }}</td>
                            <td><input v-if="row.type === 'loop-start'" class="field body-sm times" type="number" min="0" max="255" :aria-label="`Times for ${rowName(row, index)}`" :value="row.passes" @change="setTimes(row, 'passes', $event.target)"></td>
                            <td></td>
                        </template>
                        <td class="body-sm note" :class="{ new: row.isNewNote }">{{ row.note }}</td>
                    </tr>
                </tbody>
            </table>
            <datalist id="track-sounds">
                <option v-for="sound in sounds" :key="sound.index" :value="sound.name">{{ formatDuration(sound.duration) }}</option>
            </datalist>
            <p class="body-sm">0 times means until something else stops it.</p>
            <p v-for="note in notes" :key="note" class="body-sm">{{ note }}</p>
        </div>
        <ModalFooter>
            <div class="button-container">
                <StandardButton size="small" type="primary" :disabled="!isChanged || problem !== ''" @click="save">Change track</StandardButton>
                <StandardButton size="small" :disabled="!isChanged" @click="startOver">Start over</StandardButton>
                <StandardButton size="small" @click="$emit('close')">Cancel</StandardButton>
            </div>
        </ModalFooter>
    </BaseModal>
</template>

<script>
import { markRaw } from 'vue';
import BaseModal from './BaseModal.vue';
import ModalHeader from './ModalHeader.vue';
import ModalFooter from './ModalFooter.vue';
import StandardButton from '../buttons/StandardButton.vue';
import CheckBox from '../CheckBox.vue';
import SoundButton from '../sounds/SoundButton.vue';
import store from "../../../stores/store.js";
import { useSoundStore } from '../../../stores/soundStore.js';
import { createSoundPlayer } from '../../../helpers/soundPlayer.js';
import { formatDuration } from '../../../helpers/soundText.js';
import { changeStep, gameNotes, moveRow, parseTime, timeText, trackRows, withIds, withoutIds } from '../../../helpers/trackEdit.js';

const SoundStore = useSoundStore(store);
const mostTimes = 255;

// Changes when the sounds of a track start, which they are and how many times
// they are played. Nothing in the ROM changes before "Change track".
export default {
    name: 'EditTrackDialog',
    components: {
        BaseModal,
        ModalHeader,
        ModalFooter,
        StandardButton,
        CheckBox,
        SoundButton
    },
    props: {
        // The track to edit, as from describeTrack() in helpers/soundText.js,
        // or null when it is closed
        track: Object,
        // As from readSounds() in stores/soundStore.js
        sounds: Array
    },
    emits: ['close', 'changed'],
    data() {
        return {
            // See helpers/trackEdit.js. `original` is what the ROM has now.
            original: [],
            steps: [],
            withRest: true,
            message: '',
            playError: '',
            player: createSoundPlayer(),
            markerNames: { 'loop-start': 'Start of the part that repeats', 'loop-end': 'End of the part that repeats', end: 'End of the track' }
        }
    },
    computed: {
        show() {
            return this.track !== null;
        },
        title() {
            return this.track ? `Edit track ${this.track.name}` : '';
        },
        isChanged() {
            const text = (steps) => JSON.stringify(withoutIds(steps));
            return text(this.steps) !== text(this.original);
        },
        // { track, error }: the Track that the steps give, or why there is none
        preview() {
            try {
                return { track: markRaw(SoundStore.previewTrack(this.track.number, withoutIds(this.steps))), error: '' };
            } catch (error) {
                return { track: null, error: error.message };
            }
        },
        problem() {
            return this.preview.error || this.playError;
        },
        rows() {
            const old = new Map(trackRows(this.original, this.now, this.sounds).map(({ id, note }) => [id, note]));
            return trackRows(this.steps, this.preview.track, this.sounds).map((row) => {
                const isNewNote = Boolean(row.note) && row.note !== old.get(row.id);
                return { ...row, isNewNote, note: row.note && !isNewNote ? `${row.note} Same as now.` : row.note };
            });
        },
        // The Track that the ROM has now
        now() {
            return markRaw(SoundStore.previewTrack(this.track.number, withoutIds(this.original)));
        },
        notes() {
            return this.preview.track ? gameNotes(this.now, this.preview.track, this.steps) : [];
        }
    },
    watch: {
        track: {
            immediate: true,
            handler(track) {
                this.player.stop();
                this.withRest = true;
                this.original = track ? markRaw(withIds(SoundStore.stepsOf(track.number))) : [];
                this.startOver();
            }
        }
    },
    beforeUnmount() {
        this.player.stop();
    },
    methods: {
        formatDuration,
        timeText,
        startOver() {
            this.use(this.original);
        },
        use(steps, message = '') {
            if (this.player.playing === 'new') {
                this.player.stop();
            }
            this.steps = markRaw(steps);
            this.message = message;
            this.playError = '';
        },
        // What a screen reader calls the row
        rowName({ type, name }, index) {
            return type === 'play' ? `sound ${name}, row ${index + 1}` : this.markerNames[type].toLowerCase();
        },
        // The field shows what the row has again if the text can't be used
        setTime(row, field, keepFocus = false) {
            const frame = parseTime(field.value);
            if (Number.isNaN(frame)) {
                this.message = `"${field.value}" isn't a time in seconds.`;
                field.value = timeText(row.frame);
            } else {
                field.value = timeText(frame);
                if (frame !== row.frame) {
                    this.move(row, field, frame, keepFocus);
                }
            }
        },
        nudge(row, field, by) {
            const frame = parseTime(field.value);
            this.move(row, field, Math.max(0, (Number.isNaN(frame) ? row.frame : frame) + by), true);
        },
        async move(row, field, frame, keepFocus) {
            const { steps, isLimited } = moveRow(this.steps, row.id, frame, this.withRest);
            this.use(steps);
            await this.$nextTick();
            const now = timeText(this.rows.find(({ id }) => id === row.id).frame);
            // Vue leaves the text in the field when the time is the same as before
            field.value = now;
            // The row may have got another place in the table. After Tab the
            // focus is on its way to the next field, and is left alone.
            if (keepFocus) {
                field.focus();
            }
            if (isLimited) {
                this.message = `It can't be moved further than to ${now} s.`;
            }
        },
        setSound(row, field) {
            const name = field.value.trim().toUpperCase();
            const sound = this.sounds.find((other) => other.name === name && other.size !== undefined);
            if (sound) {
                this.use(changeStep(this.steps, row.id, { sound: sound.index }));
            } else {
                this.message = `There is no sound ${name} in the game.`;
            }
            field.value = sound?.name ?? row.name;
        },
        setTimes(row, key, field) {
            const times = field.valueAsNumber;
            if (Number.isInteger(times) && times >= 0 && times <= mostTimes) {
                this.use(changeStep(this.steps, row.id, { [key]: times }));
            } else {
                this.message = `The number of times has to be from 0 to ${mostTimes}.`;
                field.value = row[key];
            }
        },
        wavOfSound({ sound }) {
            return SoundStore.wavOf(sound);
        },
        wavOfTrack(steps) {
            return SoundStore.trackWavOf(this.track.number, withoutIds(steps));
        },
        async toggle(key, getWav) {
            if (this.player.playing === key) {
                this.player.stop();
                return;
            }
            this.playError = '';
            try {
                const wav = getWav();
                if (!wav) {
                    throw new Error('one of the sounds is damaged.');
                }
                await this.player.play(key, wav);
            } catch (error) {
                this.playError = `It can't be played: ${error.message}`;
            }
        },
        save() {
            try {
                SoundStore.editTrack(this.track.number, withoutIds(this.steps));
            } catch (error) {
                this.playError = error.message;
                return;
            }
            this.$emit('changed', this.track);
        }
    }
}
</script>

<style scoped>
.modal-body {
    padding: 0 var(--space-md) var(--space-md);
    /* The same height all the time. Clicking a button also changes the field
       that was being edited, and the button must not move away then. */
    height: min(calc(100vh - 20rem), 56rem);
    overflow: auto;
}
.with-rest {
    margin-bottom: var(--space-md);
}
.steps {
    border-collapse: collapse;
    margin-bottom: var(--space-md);
}
.steps th,
.steps td {
    width: auto;
    padding: var(--space-xs) var(--space-md) var(--space-xs) 0;
    text-align: left;
    vertical-align: middle;
}
.steps th {
    font-weight: 700;
    color: var(--grey8);
}
.sound {
    display: flex;
    gap: var(--space-xs);
}
.field {
    box-sizing: border-box;
    height: 3.2rem;
    margin: 0;
    padding: 0 var(--space-sm);
    font-family: inherit;
    color: var(--grey10);
    background: var(--grey2);
    border: 1px solid var(--grey7);
    border-radius: var(--radius-xs);
}
.time {
    width: 8rem;
}
.times {
    width: 6.4rem;
}
.field.mono {
    width: 11rem;
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.marker {
    color: var(--grey8);
}
.note {
    white-space: nowrap;
}
.new,
.error {
    color: var(--accent);
}
.error {
    font-weight: 700;
}
.listen {
    position: sticky;
    top: 0;
    z-index: 1;
    align-items: center;
    padding-bottom: var(--space-md);
    background: var(--grey1);
}
.message {
    margin: 0;
}
.listen,
.button-container {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
}
</style>
