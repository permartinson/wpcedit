<template>
    <button type="button" class="play" :class="{ playing: isPlaying, compact }" :aria-label="[isPlaying ? 'Stop' : 'Play', kind, name].filter(Boolean).join(' ')" @click="$emit('toggle')">
        <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect v-if="isPlaying" x="4" y="4" width="8" height="8" />
            <path v-else d="M5 3v10l8-5z" />
        </svg>
        <slot></slot>
    </button>
</template>

<script>
// Plays a sound or a whole track, or stops it
export default {
  name: 'SoundButton',
  props: {
    // The address of the sound or the number of the track, as text, or what
    // the sound is called in a window
    name: String,
    kind: { type: String, default: 'sound' },
    isPlaying: Boolean,
    // For a button with text in it, in a track
    compact: Boolean
  },
  emits: ['toggle']
}
</script>

<style scoped>
.play {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-xs);
    min-width: 3.2rem;
    height: 3.2rem;
    padding: 0;
    font-family: inherit;
    font-size: var(--text-sm);
    color: var(--grey9);
    background: var(--grey4);
    border: 1px solid transparent;
    border-radius: var(--radius-sm);
    cursor: pointer;
}
.compact {
    height: 2.8rem;
    padding: 0 var(--space-sm) 0 var(--space-xs);
}
.play:hover {
    background: var(--grey3);
}
.playing {
    border-color: var(--accent);
}
svg {
    width: 1.6rem;
    height: 1.6rem;
    fill: var(--accent);
}
</style>
