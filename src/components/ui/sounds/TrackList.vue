<template>
    <ul class="tracks">
        <li v-for="track in tracks" :key="track.number" class="track">
            <div class="track-header">
                <SoundButton v-if="track.isPlayable" kind="track" :name="track.name" :isPlaying="playing === trackKey(track)" @toggle="$emit('toggleTrack', track)"></SoundButton>
                <h3 class="label-md">Track <span class="mono">{{ track.name }}</span><span v-if="track.isEdited" class="changed"> changed</span></h3>
                <p class="label-sm">{{ track.about }}</p>
                <div class="exports">
                    <StandardButton v-if="track.canEdit" size="small" :aria-label="`Edit track ${track.name}`" @click="$emit('edit', track)">Edit</StandardButton>
                    <StandardButton v-if="track.isPlayable" size="small" :aria-disabled="isBusy" :aria-label="`Export track ${track.name} as WAV`" @click="$emit('export', track)">WAV</StandardButton>
                    <StandardButton v-if="track.hasNotes" size="small" :aria-disabled="isBusy" :aria-label="`Export track ${track.name} to Furnace`" @click="$emit('exportFurnace', track)">Furnace</StandardButton>
                    <StandardButton v-if="track.canImport" size="small" :aria-label="`Replace track ${track.name} with a file from Furnace`" @click="$emit('importFurnace', track)">Replace</StandardButton>
                    <StandardButton v-if="track.hasNotes || hasSounds(track)" size="small" :aria-disabled="isBusy" :aria-label="`Export the parts of track ${track.name} as a zip file`" @click="$emit('exportParts', track)">Parts</StandardButton>
                </div>
            </div>
            <p v-if="track.note" class="body-sm">{{ track.note }}</p>
            <p v-else-if="!track.isPlayable" class="body-sm">Plays no sounds.</p>
            <div v-for="part in track.parts" :key="part.title" class="part">
                <h4 v-if="part.title" class="label-sm part-title">{{ part.title }}</h4>
                <ol class="items">
                    <li v-for="item in part.items" :key="item.key" class="body-sm item">
                        <SoundButton v-if="item.sound !== undefined" compact :name="item.name" :isPlaying="playing === item.sound" @toggle="$emit('toggle', item.sound)">
                            <span class="mono">{{ item.name }}</span>
                        </SoundButton>
                        <span class="note">{{ item.sound === undefined ? item.text : [formatDuration(item.duration), item.note].filter(Boolean).join(', ') }}</span>
                    </li>
                </ol>
            </div>
        </li>
    </ul>
</template>

<script>
import SoundButton from './SoundButton.vue';
import StandardButton from '../buttons/StandardButton.vue';
import { formatDuration, trackKey } from '../../../helpers/soundText.js';

// The tracks, with the sounds they play in order: intro, parts and loop
export default {
  name: 'TrackList',
  components: {
    SoundButton,
    StandardButton
  },
  props: {
    // As from describeTrack() in helpers/soundText.js, or lists() in
    // helpers/olderSounds.js
    tracks: Array,
    // What is playing, see SoundsView.vue
    playing: [Number, String],
    // Whether something is exported already, so that the exports have to wait
    isBusy: Boolean
  },
  emits: ['toggle', 'toggleTrack', 'edit', 'export', 'exportFurnace', 'importFurnace', 'exportParts'],
  methods: {
    formatDuration,
    trackKey,
    hasSounds({ parts }) {
      return parts.some(({ items }) => items.some(({ sound }) => sound !== undefined));
    }
  }
}
</script>

<style scoped>
.tracks,
.items {
    margin: 0;
    padding: 0;
    list-style: none;
}
.track {
    padding: var(--space-sm) 0;
    border-bottom: 1px solid var(--grey4);
}
.track-header {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-height: 3.2rem;
    margin-bottom: var(--space-xs);
}
.track-header h3 {
    margin: 0;
}
.exports {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
    margin-left: auto;
}
.track .body-sm {
    margin-bottom: 0;
}
.part {
    display: flex;
    gap: var(--space-md);
    margin-bottom: var(--space-xs);
}
.part-title {
    flex: 0 0 4rem;
    line-height: 2.8rem;
    color: var(--grey8);
}
.items {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-xs) var(--space-md);
}
.item {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    width: auto;
    min-height: 2.8rem;
}
.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.changed {
    color: var(--accent);
}
.note {
    color: var(--grey8);
}
</style>
