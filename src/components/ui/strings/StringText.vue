<template>
    <span class="string-text"><span v-for="(part, n) in parts" :key="n" :class="{ code: part.code }">{{ part.text }}</span></span>
</template>

<script>
import { textParts } from '../../../helpers/strings.js';

// A string from the ROM, with the \xNN codes (layout codes and letters
// outside ASCII) dimmed
export default {
  name: 'StringText',
  props: {
    text: String
  },
  computed: {
    parts() {
      return textParts(this.text);
    }
  }
}
</script>

<style scoped>
.string-text {
    white-space: pre-wrap;
    word-break: break-word;
}
.code {
    color: var(--grey8);
    font-weight: 300;
}
</style>
