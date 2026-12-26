<template>
    <table class="sound-table">
        <thead>
            <tr>
                <th scope="col" class="label-sm play-column">Play</th>
                <th scope="col" class="label-sm">Sound</th>
                <th scope="col" class="label-sm">Length</th>
                <th scope="col" class="label-sm">Size in ROM</th>
                <th scope="col" class="label-sm tracks">Tracks</th>
                <th scope="col" class="label-sm">Export</th>
                <th v-if="canReplace" scope="col" class="label-sm">Import</th>
            </tr>
        </thead>
        <tbody>
            <tr v-for="sound in sounds" :key="sound.index">
                <td><SoundButton v-if="sound.size !== undefined" :name="sound.name" :isPlaying="playing === sound.index" @toggle="$emit('toggle', sound.index)"></SoundButton></td>
                <th scope="row" class="body-sm"><span class="mono">{{ sound.name }}</span><span v-if="sound.isLooped" class="note"> repeats</span><span v-if="sound.isEdited" class="changed"> changed</span></th>
                <td class="body-sm">{{ formatDuration(sound.duration) }}</td>
                <td class="body-sm">{{ sound.size === undefined ? 'Damaged' : `${sound.size.toLocaleString('en-US')} bytes` }}</td>
                <td class="body-sm mono tracks">{{ tracksText(sound) }}</td>
                <td><StandardButton v-if="sound.size !== undefined" size="small" :aria-disabled="isBusy" :aria-label="`Export sound ${sound.name} as WAV`" @click="$emit('export', sound)">WAV</StandardButton></td>
                <td v-if="canReplace"><StandardButton v-if="sound.size !== undefined" size="small" :aria-label="`Replace sound ${sound.name}`" @click="$emit('replace', sound)">Replace</StandardButton></td>
            </tr>
        </tbody>
    </table>
</template>

<script>
import SoundButton from './SoundButton.vue';
import StandardButton from '../buttons/StandardButton.vue';
import { formatDuration } from '../../../helpers/soundText.js';

// A sound can be in very many tracks
const tracksShown = 6;

export default {
  name: 'SoundTable',
  components: {
    SoundButton,
    StandardButton
  },
  props: {
    // As from readSounds() in stores/soundStore.js, or lists() in
    // helpers/olderSounds.js
    sounds: Array,
    canReplace: Boolean,
    // What is playing, see SoundsView.vue
    playing: [Number, String],
    // Whether something is exported already, so that the exports have to wait
    isBusy: Boolean
  },
  emits: ['toggle', 'export', 'replace'],
  methods: {
    formatDuration,
    tracksText({ trackNames }) {
      const shown = trackNames.slice(0, tracksShown).join(' ');
      return trackNames.length > tracksShown ? `${shown} and ${trackNames.length - tracksShown} more` : shown;
    }
  }
}
</script>

<style scoped>
.sound-table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: var(--space-md);
}
.sound-table th,
.sound-table td {
    width: auto;
    padding: var(--space-xs) var(--space-sm);
    text-align: left;
    vertical-align: middle;
    border-bottom: 1px solid var(--grey4);
}
.sound-table thead th {
    font-weight: 700;
    color: var(--grey8);
    border-bottom-color: var(--grey7);
}
.sound-table .play-column {
    width: 4.8rem;
}
.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.note {
    color: var(--grey8);
}
.changed {
    color: var(--accent);
}
@media screen and (max-width: 600px) {
    .tracks {
        display: none;
    }
}
</style>
