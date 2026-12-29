<template>
    <button type="button" class="list-item-fullframe" @click="$emit('open',index)" ref="target" :aria-label="label" :tabindex="tabbable ? 0 : -1">
      <span class="list-item-inner">
        <ListDmd v-if="dmdIsVisible" :index="index" :image="image"></ListDmd>
        <span v-if="changed" class="changed-mark" aria-hidden="true">Changed</span>
      </span>
    </button>
</template>

<script>
import ListDmd from '../../dmd/ListDmd.vue'
import { useIntersectionObserver } from '@vueuse/core'
import { ref } from 'vue';

export default {
  name: 'FullFrameItem',
  props: {
    image: Uint8Array,
    index: Number,
    // The name a screen reader reads, for example "Full frame image 17"
    label: String,
    // false: the item can be clicked but is skipped by Tab (see the list views)
    tabbable: { type: Boolean, default: true },
    // The changes have changed the image (the label says so too)
    changed: Boolean,
  },
  components: {
    ListDmd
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

.list-item-fullframe {
  display: block;
  padding: 0;
  border: none;
  font: inherit;
  color: inherit;
  width: 23.5rem;
  height: 8.2rem;
  background: var(--grey5);
  border-radius: var(--radius-md);
  cursor: pointer;
  box-shadow: var(--shadow-btn-default);
  margin: 0 auto;
}

.list-item-fullframe:hover {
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
.changed-mark {
  position: absolute;
  top: calc(var(--btn-outer-frame) + 0.1rem + var(--space-xs));
  right: calc(var(--btn-outer-frame) + 0.1rem + var(--space-xs));
  font-family: 'Inria Sans', sans-serif;
  font-size: var(--text-xs, 1.1rem);
  font-weight: 700;
  color: var(--grey10);
  background: var(--grey6);
  border-radius: var(--radius-xs);
  padding: 0 var(--space-xs);
}

</style>