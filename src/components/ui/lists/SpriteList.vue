<template>
    <div class="sprite-list">
        <div class="table-header">
            <p class="label-md">Table {{ tableIndex }}</p>
            <p v-if="fontText" class="body-sm font-info">{{ fontText }}</p>
        </div>
        <SpriteItem v-for="(n, position) in table" :image="getFrame(n)" :key="n" :index="n" :tableIndex="tableIndex" :character="characterOf(n)" :isFont="font !== null" :changed="changed.has(`${tableIndex}:${n}`)" @open="openModal"
            :tabbable="tabStart + position < tabLimit"></SpriteItem>
    </div>
</template>

<script>
import { useMainStore } from '../../../stores/mainStore.js';
import { defineAsyncComponent } from 'vue'
import store from "../../../stores/store.js";

const MainStore = useMainStore(store);

export default {
  name: 'SpriteList',
  components: {
    SpriteItem : defineAsyncComponent(() =>
          import('../list-items/SpriteItem.vue')
        ),
  },
  props: {
    show: Boolean,
    table: Array,
    tableIndex: Number,
    tableAddress: String,
    // The place of this table's first sprite in the whole list, and how
    // many sprites are reached with Tab (see MoreInTabOrder)
    tabStart: { type: Number, default: 0 },
    tabLimit: { type: Number, default: Infinity },
    // The changed sprites, as keys "table:index"
    changed: { type: Set, default: () => new Set() }
  },
  data() {
    return {
    }
  },
  computed: {
    // The table is drawn again after every change (the key in SpritesView)
    font() {
        return MainStore.fontInfo(this.tableIndex);
    },
    fontText() {
        if (!this.font) {
            return '';
        }
        const { height, count, most, room } = this.font;
        const rooms = {
            page: 'There is room for more.',
            move: 'There is room for more if the font is moved, which is done when they are added.',
            full: `Characters can't be added to a font that gets more than ${most}.`,
            none: 'There is no room for more in the ROM.'
        };
        return `Font for texts, ${height} dots high. ${count} characters${room === 'full' ? '' : ` of at most ${most}`}. ${rooms[room]}`;
    }
  },
  methods: {
    // The character of a code in a font for texts, to show on the item
    characterOf(index) {
        if (!this.font || index === 0x20) {
            return '';
        }
        return index > 0x20 && index < 0x7f ? String.fromCharCode(index) : MainStore.characterName(index);
    },
    openModal(event) {
        this.$emit('openModal',{index:event.index,tableIndex:event.tableIndex});
      },
    getFrame(index) {
        return MainStore.getSpriteCentered(this.tableIndex,index).planes[0];
      }
  }
}
</script>

<style scoped>
.sprite-list {
    border: 0.1rem solid var(--grey7);
    border-radius: var(--radius-md);
    padding: var(--space-md);
    max-width: 102rem;
    display: grid;
    gap: var(--space-md);
    grid-template-columns: 1fr 1fr 1fr 1fr;
    margin-bottom: var(--space-lg);
}

.table-header {
  width: 100%;
  color: var(--grey8);
  grid-column: 1 / -1;
}
.table-header p {
  margin: 0;
}
.font-info {
  margin-top: var(--space-xs);
}
@media screen and (max-width: 1024px) {
    .sprite-list {
      grid-template-columns: 1fr 1fr 1fr;
    }
  }
  @media screen and (max-width: 768px) {
    .sprite-list {
      grid-template-columns: 1fr 1fr;
    }
  }
  @media screen and (max-width: 570px) {
    .sprite-list {
      grid-template-columns: 1fr;
    }
  }

</style>