<template>
    <button type="button" class="list-item-sprite" @click="$emit('open',{index:index,tableIndex:tableIndex})" ref="target" :aria-label="spriteLabel" :tabindex="tabbable ? 0 : -1">
      <span class="list-item-inner">
        <ListDmd v-if="dmdIsVisible" :index="index" :table="tableIndex" :image="image" :worker="worker"></ListDmd>
        <span v-if="isFont" class="code-mark" aria-hidden="true">{{ code }}{{ character && ` (${character})` }}{{ ' ' }}</span>
        <span v-if="changed" class="changed-mark" aria-hidden="true">Changed</span>
      </span>
    </button>
</template>

<script>
import ListDmd from '../../dmd/ListDmd.vue'
import { spriteName, toHex } from '../../../helpers/formatting.js'
import { useIntersectionObserver } from '@vueuse/core'
import { ref } from 'vue'

export default {
  name: 'SpriteItem',
  props: {
    image: Uint8Array,
    index: Number,
    // false: the item can be clicked but is skipped by Tab (see the list views)
    tabbable: { type: Boolean, default: true },
    tableIndex: Number,
    worker: Worker,
    // In a font for texts: the character, or '' if it isn't known
    character: { type: String, default: '' },
    isFont: Boolean,
    // The changes have changed the sprite (the label says so too)
    changed: Boolean
  },
  components: {
    ListDmd
  },
  computed: {
    code() {
      return toHex(this.index);
    },
    spriteLabel() {
      // Has the words on the item in the same order (WCAG 2.5.3)
      return spriteName(this.index, this.tableIndex, this.character, this.changed);
    }
  },
  data() {
    return {
      isDrawn: false
    }
  },
  setup() {
    const target = ref(null);
    const dmdIsVisible = ref(false);
    // lazy-load the dmds by only rendering when they appear on screen:
    const { stop } = useIntersectionObserver(
      target,
      ([{ isIntersecting }]) => {
        // once it has been drawn, there is nothing more to wait for:
        if(isIntersecting) {
          dmdIsVisible.value = true;
          stop();
        }
      },
      {
        rootMargin: "200px",
        threshold: 0
      }
    )
    return {
      target,
      dmdIsVisible,
    }
  }
}

</script>

<style scoped>

.list-item-sprite {
  display: block;
  padding: 0;
  border: none;
  font: inherit;
  color: inherit;
  width: 100%;
  max-width: 23.5rem;
  height: 8.2rem;
  background: var(--grey5);
  border-radius: var(--radius-md);
  cursor: pointer;
  box-shadow: var(--shadow-btn-default);
  margin: 0 auto;
}

.list-item-sprite:hover {
  background: var(--grey4);
  box-shadow: var(--shadow-btn-hover);
}

.list-item-inner {
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
  
}


/* As in the Strings view, in the top right corner, inside the light grey
   frame of the image (ListDmd: the frame is --btn-outer-frame in, and 0.1rem
   wide) */
.changed-mark, .code-mark {
  position: absolute;
  top: calc(var(--btn-outer-frame) + 0.1rem + var(--space-xs));
  font-family: 'Inria Sans', sans-serif;
  font-size: var(--text-xs, 1.1rem);
  font-weight: 700;
  color: var(--grey10);
  background: var(--grey6);
  border-radius: var(--radius-xs);
  padding: 0 var(--space-xs);
}
.changed-mark {
  right: calc(var(--btn-outer-frame) + 0.1rem + var(--space-xs));
}
.code-mark {
  left: calc(var(--btn-outer-frame) + 0.1rem + var(--space-xs));
}
</style>