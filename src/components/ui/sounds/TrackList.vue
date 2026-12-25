<template>
    <ul class="tracks">
        <li v-for="track in tracks" :key="track.number" class="track">
            <div class="track-header">
                <h3 class="label-md">Track <span class="mono">{{ track.name }}</span></h3>
                <p class="label-sm">{{ track.parts.length > 0 ? `${formatDuration(track.duration)}, channel ${track.channel}` : `Channel ${track.channel}` }}</p>
                <StandardButton v-if="hasSounds(track)" size="small" class="export" :aria-label="`Export track ${track.name} as a zip file`" @click="$emit('export', track)">Export</StandardButton>
            </div>
            <p v-if="track.note" class="body-sm">{{ track.note }}</p>
            <p v-else-if="track.parts.length === 0" class="body-sm">Plays no sounds.</p>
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
import { formatDuration } from '../../../helpers/soundText.js';

// The tracks, with the sounds they play in order: intro, parts and loop
export default {
  name: 'TrackList',
  components: {
    SoundButton,
    StandardButton
  },
  props: {
    // As from describeTrack() in helpers/soundText.js
    tracks: Array,
    // The index of the sound that is playing, or null
    playing: Number
  },
  emits: ['toggle', 'export'],
  methods: {
    formatDuration,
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
.export {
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
.note {
    color: var(--grey8);
}
</style>
