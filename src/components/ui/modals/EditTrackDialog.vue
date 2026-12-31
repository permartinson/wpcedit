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
            <div class="tools">
                <div class="listen">
                    <SoundButton compact kind="" name="the changed track" :isPlaying="player.playing === 'new'" @toggle="toggleTrack('new', steps)">{{ isChanged ? 'Changed track' : 'Track' }}</SoundButton>
                    <SoundButton v-if="isChanged" compact kind="" name="the track as it is now" :isPlaying="player.playing === 'old'" @toggle="toggleTrack('old', original)">As it is now</SoundButton>
                </div>
                <div class="listen" role="group" aria-label="Add">
                    <label class="body-sm">Row
                        <select class="field body-sm row-choice" :value="String(fromId)" @change="chosen = $event.target.value">
                            <option value="null">The start of the track</option>
                            <option v-for="choice in choices" :key="choice.id" :value="String(choice.id)">{{ choice.text }}</option>
                        </select>
                    </label>
                    <StandardButton size="small" @click="addSound">Add sound after</StandardButton>
                    <StandardButton size="small" @click="addLevel">Add level</StandardButton>
                    <label class="body-sm">and up to
                        <select class="field body-sm row-choice" aria-label="Last row to repeat" :value="String(toId)" @change="chosenLast = $event.target.value">
                            <option v-for="choice in choices" :key="choice.id" :value="String(choice.id)">{{ choice.text }}</option>
                        </select>
                    </label>
                    <StandardButton size="small" :disabled="choices.length === 0" @click="addLoop">Repeat rows</StandardButton>
                </div>
                <p v-if="problem" class="body-sm message error" role="alert">{{ problem }}</p>
                <p class="body-sm message" role="status">{{ message }}</p>
            </div>
            <p class="body-sm">Times are in seconds from the start of the track, in steps of 7.68 ms. The up and down arrow keys move one step.</p>
            <div class="options">
                <CheckBox :checked="withRest" label="Also move everything that comes after" @change="withRest = $event"></CheckBox>
                <CheckBox :checked="withLevels" label="Show levels" @change="withLevels = $event"></CheckBox>
            </div>
            <p v-if="withLevels" class="body-sm">A level is how loud a channel is, up to 127. Most sounds have about 115, and ten steps are a little more than 2 dB. A level without a fade time changes at once, and it always moves alone.</p>
            <table class="steps" ref="table">
                <thead>
                    <tr>
                        <th scope="col" class="label-sm">Row</th>
                        <th scope="col" class="label-sm">Start</th>
                        <th scope="col" class="label-sm">Sound</th>
                        <th scope="col" class="label-sm">Length</th>
                        <th scope="col" class="label-sm">Times</th>
                        <th scope="col" class="label-sm">Channel</th>
                        <td></td>
                        <th scope="col" class="label-sm">Note</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(row, index) in rows" :key="row.id" :data-row="row.id">
                        <td class="body-sm marker">{{ index + 1 }}</td>
                        <td><input class="field body-sm time" type="text" inputmode="decimal" autocomplete="off" :aria-label="`Start of ${rowName(row, index)}`" :value="timeText(row.frame)"
                            @change="setTime(row, $event.target)" @keydown.enter.prevent="setTime(row, $event.target, true)" @keydown.up.prevent="nudge(row, $event.target, 1)" @keydown.down.prevent="nudge(row, $event.target, -1)"></td>
                        <template v-if="row.type === 'play'">
                            <td>
                                <div class="sound">
                                    <SoundButton :name="`${row.name}, row ${index + 1}`" :isPlaying="player.playing === row.id" @toggle="toggleSound(row)"></SoundButton>
                                    <input class="field body-sm mono address" type="text" list="track-sounds" autocomplete="off" spellcheck="false" :aria-label="`Sound in row ${index + 1}`" :value="row.name" @change="setSound(row, $event.target)">
                                </div>
                            </td>
                            <td class="body-sm">{{ formatDuration(row.duration) }}</td>
                            <td><input class="field body-sm times" type="number" min="0" max="255" :aria-label="`Times for ${rowName(row, index)}`" :value="row.repeats" @change="setTimes(row, 'repeats', $event.target)"></td>
                        </template>
                        <template v-else-if="isLevel(row)">
                            <td colspan="3">
                                <div class="sound">
                                    <select class="field body-sm" :aria-label="`What row ${index + 1} does`" :value="row.type" @change="change(row, { type: $event.target.value })">
                                        <option v-for="(name, type) in levelNames" :key="type" :value="type">{{ name }}</option>
                                    </select>
                                    <input class="field body-sm times level" type="number" min="-128" max="127" :aria-label="`Level in row ${index + 1}`" :value="row.level" @change="setLevel(row, $event.target)">
                                    <label class="body-sm fade">fade
                                        <input class="field body-sm times" type="text" inputmode="decimal" autocomplete="off" placeholder="none" :aria-label="`Fade time in row ${index + 1}, in seconds`" :value="row.fade ? timeText(row.fade) : ''" @change="setFade(row, $event.target)">
                                        s</label>
                                </div>
                            </td>
                        </template>
                        <template v-else>
                            <td class="body-sm marker" colspan="2">{{ markerNames[row.type] }}</td>
                            <td><input v-if="row.type === 'loop-start'" class="field body-sm times" type="number" min="0" max="255" :aria-label="`Times for ${rowName(row, index)}`" :value="row.passes" @change="setTimes(row, 'passes', $event.target)"></td>
                        </template>
                        <td>
                            <select v-if="row.channel !== undefined" class="field body-sm" :aria-label="`Channel in row ${index + 1}`" :value="row.channel" @change="setChannel(row, Number($event.target.value))">
                                <option v-for="channel in channelsFor(row)" :key="channel" :value="channel">{{ channel }}</option>
                            </select>
                        </td>
                        <td><StandardButton v-if="row.type !== 'end'" size="small" class="remove" :aria-label="`Remove ${rowName(row, index)}`" @click="remove(row, index)">Remove</StandardButton></td>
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
                <StandardButton size="small" :disabled="history.length === 0" @click="undo">Undo</StandardButton>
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
import { addLevel, addLoop, addSound, changeChannel, changeStep, gameNotes, isLevel, moveRow, parseTime, removeRow, timeText, trackRows, withIds, withoutIds } from '../../../helpers/trackEdit.js';

const SoundStore = useSoundStore(store);
const mostTimes = 255;
const mostFade = 0xffff;
const newPasses = 2;
const nothingToPlay = 'it has no sounds, or one of them is damaged.';

// Changes the sounds, the levels and the repeated parts of a track. Nothing in the ROM changes before "Change track".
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
            // The steps before each change, for Undo
            history: [],
            // The row that was moved in the last change. Moving it again is
            // the same change.
            lastMoved: null,
            withRest: true,
            withLevels: false,
            // The ids of the rows chosen in the lists, as text
            chosen: '',
            chosenLast: '',
            channels: [],
            message: '',
            playError: '',
            player: createSoundPlayer(),
            markerNames: { 'loop-start': 'Start of the part that repeats', 'loop-end': 'End of the part that repeats', end: 'End of the track' },
            levelNames: { 'set-level': 'Set level to', 'raise-level': 'Raise level by', 'lower-level': 'Lower level by' }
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
            const old = new Map(trackRows(this.original, this.now, this.sounds, true).map(({ id, note }) => [id, note]));
            return trackRows(this.steps, this.preview.track, this.sounds, this.withLevels).map((row) => {
                const isNewNote = Boolean(row.note) && row.note !== old.get(row.id);
                return { ...row, isNewNote, note: row.note && !isNewNote ? `${row.note} Same as now.` : row.note };
            });
        },
        // The rows that can be chosen, as [{ id, text }]. Nothing comes after the end.
        choices() {
            return this.rows.map((row, index) => ({ id: row.id, type: row.type, text: `${index + 1}: ${row.name ?? this.levelNames[row.type] ?? this.markerNames[row.type]}, ${timeText(row.frame)} s` }))
                .filter(({ type }) => type !== 'end');
        },
        // The chosen row, or null for the start of the track. It is the last
        // sound until something is chosen.
        fromId() {
            return this.chosen === 'null' ? null : (this.choiceOf(this.chosen) ?? this.choices.findLast(({ type }) => type === 'play'))?.id ?? null;
        },
        toId() {
            return this.choiceOf(this.chosenLast)?.id ?? this.fromId ?? this.choices[0]?.id ?? null;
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
                this.withLevels = false;
                this.chosen = '';
                this.chosenLast = '';
                this.channels = track ? SoundStore.channels() : [];
                this.original = track ? markRaw(withIds(SoundStore.stepsOf(track.number))) : [];
                this.display(this.original);
                this.history = [];
            }
        }
    },
    beforeUnmount() {
        this.player.stop();
    },
    methods: {
        formatDuration,
        timeText,
        isLevel,
        choiceOf(text) {
            return this.choices.find(({ id }) => String(id) === text);
        },
        // The channels to choose from, and the one that the row has
        channelsFor({ channel }) {
            return this.channels.includes(channel) ? this.channels : [...this.channels, channel];
        },
        startOver() {
            this.use(this.original);
        },
        undo() {
            const [steps] = this.history.slice(-1);
            this.history = this.history.slice(0, -1);
            this.display(steps, 'The last change is undone.');
        },
        // Makes a change. `moved` is the row that it moves, if that is all.
        use(steps, message = '', moved = null) {
            if (moved === null || moved !== this.lastMoved) {
                this.history = markRaw([...this.history, this.steps]);
            }
            this.display(steps, message);
            this.lastMoved = moved;
        },
        change(row, changed) {
            this.use(changeStep(this.steps, row.id, changed));
        },
        display(steps, message = '') {
            this.lastMoved = null;
            if (this.player.playing === 'new') {
                this.player.stop();
            }
            this.steps = markRaw(steps);
            this.message = message;
            this.playError = '';
        },
        // What a screen reader calls the row
        rowName({ type, name }, index) {
            const marker = this.markerNames[type]?.toLowerCase();
            return marker ?? `${type === 'play' ? `sound ${name}` : 'level'}, row ${index + 1}`;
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
            this.use(steps, '', row.id);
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
                this.change(row, { sound: sound.index });
            } else {
                this.message = `There is no sound ${name} in the game.`;
            }
            field.value = sound?.name ?? row.name;
        },
        setTimes(row, key, field) {
            const times = field.valueAsNumber;
            if (Number.isInteger(times) && times >= 0 && times <= mostTimes) {
                this.change(row, { [key]: times });
            } else {
                this.message = `The number of times has to be from 0 to ${mostTimes}.`;
                field.value = row[key];
            }
        },
        setLevel(row, field) {
            const level = field.valueAsNumber;
            if (Number.isInteger(level) && level >= -128 && level <= 127) {
                this.change(row, { level });
            } else {
                this.message = 'The level has to be from -128 to 127.';
                field.value = row.level;
            }
        },
        // An empty field or 0 is a level that changes at once
        setFade(row, field) {
            const fade = field.value.trim() === '' ? 0 : parseTime(field.value);
            if (fade <= mostFade) {
                this.change(row, { fade: fade || undefined });
                field.value = fade ? timeText(fade) : '';
            } else {
                this.message = `"${field.value}" isn't a fade time in seconds.`;
                field.value = row.fade ? timeText(row.fade) : '';
            }
        },
        setChannel(row, channel) {
            if (isLevel(row)) {
                this.change(row, { channel });
                return;
            }
            const steps = changeChannel(this.steps, row.id, channel);
            this.use(steps, steps.length > this.steps.length ? `The level of the sound went along to channel ${channel}.` : '');
        },
        addSound() {
            const { steps, id } = addSound(this.steps, this.fromId, this.sounds, this.withRest);
            this.use(steps);
            this.chosen = String(id);
            this.showAdded(id, '.address', 'Sound');
        },
        addLevel() {
            const { steps, id } = addLevel(this.steps, this.fromId);
            this.withLevels = true;
            this.use(steps);
            this.showAdded(id, '.level', 'Level');
        },
        // Tells where the new row is, and puts the focus in its field
        async showAdded(id, field, name) {
            const index = this.rows.findIndex((row) => row.id === id);
            this.message = `${name} added in row ${index + 1}, at ${timeText(this.rows[index].frame)} s.`;
            await this.$nextTick();
            const input = this.$refs.table.querySelector(`[data-row="${id}"] ${field}`);
            input.focus();
            input.select();
        },
        addLoop() {
            const steps = addLoop(this.steps, this.fromId ?? this.choices[0].id, this.toId, newPasses, this.sounds);
            if (steps) {
                this.use(steps, `The rows are played ${newPasses} times. Change it under Times.`);
                this.chosenLast = '';
            } else {
                this.message = "These rows can't be repeated. A repeated part can't be empty, or have only the start or the end of another one.";
            }
        },
        async remove(row, index) {
            const left = {
                play: 'The sound is removed. Everything else stays at its time.',
                'loop-start': 'The rows are no longer repeated.',
                'loop-end': 'The rows are no longer repeated.'
            };
            this.use(removeRow(this.steps, row.id), left[row.type] ?? 'The level is removed.');
            await this.$nextTick();
            // The button is gone, so the focus goes to the row that took its place
            this.$refs.table.querySelectorAll('tbody tr')[Math.min(index, this.rows.length - 1)]?.querySelector('input').focus();
        },
        toggleSound({ id, sound }) {
            return this.toggle(id, () => {
                const wav = SoundStore.wavOf(sound);
                return wav ? this.player.play(id, wav) : false;
            });
        },
        toggleTrack(key, steps) {
            return this.toggle(key, () => this.player.playWhileMade(
                key, SoundStore.trackStreamOf(this.track.number, withoutIds(steps)), this.cantPlay));
        },
        cantPlay(error) {
            this.playError = `It can't be played: ${error.code === 'damaged' ? nothingToPlay : error.message}`;
        },
        // `start` starts to play it. It gives false if there is nothing to play.
        async toggle(key, start) {
            if (this.player.playing === key) {
                this.player.stop();
                return;
            }
            this.playError = '';
            try {
                if (await start() === false) {
                    throw new Error(nothingToPlay);
                }
            } catch (error) {
                this.cantPlay(error);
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
.options {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm) var(--space-lg);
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
    align-items: center;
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
.row-choice {
    width: 19rem;
}
.tools label,
.fade {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    width: auto;
    margin: 0;
    white-space: nowrap;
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
.tools {
    position: sticky;
    top: 0;
    z-index: 1;
    display: grid;
    gap: var(--space-sm);
    padding-bottom: var(--space-md);
    background: var(--grey1);
}
.message {
    margin: 0;
    /* Always there, so that a message doesn't move the table */
    min-height: 1.5em;
}
.listen {
    align-items: center;
}
.listen,
.button-container {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
}
/* There they would hide most of the table */
@media (max-width: 700px) {
    .tools {
        position: static;
    }
}
</style>
