<template>
    <div>
        <p class="body-sm">{{ introText }}</p>
        <div v-if="files.length > 0" class="loaded" role="status">
            <p class="label-md">{{ statusText }}</p>
            <ul class="body-sm">
                <li v-for="file in files" :key="file.chip">{{ file.chip }}: {{ file.name }}</li>
            </ul>
        </div>
        <FileDrop :label="files.length > 0 ? 'Drop more sound ROMs here' : 'Drop the sound ROMs here'" inputLabel="Choose sound ROM files or zip files" @chosen="$emit('chosen', $event)"></FileDrop>
    </div>
</template>

<script>
import FileDrop from '../FileDrop.vue';
import { listText } from '../../../helpers/soundRoms.js';

// Asks for the sound ROMs, and tells which are there and which are missing
export default {
  name: 'SoundRomLoader',
  components: {
    FileDrop
  },
  props: {
    // As in stores/soundStore.js
    files: Array,
    missing: Array,
    needsFirst: Boolean
  },
  emits: ['chosen'],
  computed: {
    introText() {
      return 'The sounds are in ROMs of their own, usually several for a game. Choose them all at once or a few at a time, as ROM files or zip files. Nothing is sent anywhere.';
    },
    statusText() {
      const loaded = `${listText(this.files.map(({ chip }) => chip))} loaded`;
      if (this.needsFirst) {
        return `${loaded}. U2 is missing (it can also be called S2). It tells how many there are.`;
      }
      return `${loaded}, ${listText(this.missing)} ${this.missing.length === 1 ? 'is' : 'are'} missing`;
    }
  }
}
</script>

<style scoped>
.loaded {
    margin-bottom: var(--space-md);
}
.loaded ul {
    margin: var(--space-xs) 0 0;
    padding-left: var(--space-md);
}
</style>
