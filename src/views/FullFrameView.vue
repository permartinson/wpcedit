<template>
    <div class="scroll-area">
      <div class="main-container">
        <div class="content-wrapper">
        <ImageEditControls>
          <CheckBox label="Show only changed" :checked="onlyChanged" @change="setOnlyChanged"></CheckBox>
        </ImageEditControls>
        <p v-if="onlyChanged" class="label-md status" role="status">{{ statusText }}</p>
        <PaginationBlock v-if="settings.dmdsPerPage>0 && !onlyChanged" class="pagination" @next="nextPage" @prev="prevPage" @start="startPage"></PaginationBlock>
        <div class="fullframe-list" :key="`${currPage}-${romRevision}-${onlyChanged}`">
          <FullFrameItem v-for="(index, position) in shownIndices" v-bind="getFrame(index)" :key="index" :index="index" @open="openModal"
            :tabbable="position < tabLimit"></FullFrameItem>
        </div>
        <MoreInTabOrder :shown="tabLimit" :total="shownIndices.length" what="images" @more="showMoreInTabOrder('.list-item-fullframe')"></MoreInTabOrder>
      </div>
    </div>
      <FullFrameModal :show="showModal" @close="showModal = false" :index="activeIndex"></FullFrameModal>
    </div>
  </template>
  
  <script>
    import FullFrameModal from '../components/ui/modals/FullFrameModal.vue';
    import PaginationBlock from '../components/ui/PaginationBlock.vue';
    import MoreInTabOrder, { tabStep } from '../components/ui/MoreInTabOrder.vue';
    import ImageEditControls from '../components/ui/edits/ImageEditControls.vue';
    import CheckBox from '../components/ui/CheckBox.vue';
    import { toHex } from '../helpers/formatting.js';
    import store from "../stores/store.js";
    import { storeToRefs } from 'pinia';
    import { useMainStore } from '../stores/mainStore.js';
    import { defineAsyncComponent } from 'vue'
    
    const MainStore = useMainStore(store);

  export default {
    name: 'FullFrameView',
    components: {
        FullFrameItem : defineAsyncComponent(() =>
          import('../components/ui/list-items/FullFrameItem.vue')
        ),
        PaginationBlock,
        FullFrameModal,
        MoreInTabOrder,
        ImageEditControls,
        CheckBox
    },
    props: {
      
      },
    setup() {
      // romRevision: draw the images again after a change (an import)
      const { maxFullFrameIndex, settings, romRevision } = storeToRefs(MainStore);
      return {
        maxFullFrameIndex,
        settings,
        romRevision,
      }
    },
    data() {
        return {
          activeIndex: 0,
          currPage: 0,
          showModal: false,
          // Only the images that the changes have changed (phase F.4)
          onlyChanged: false,
          // Only this many images are reached with Tab, see MoreInTabOrder
          tabLimit: tabStep
          }
    },
    computed: {
      changed() {
        return this.romRevision >= 0 ? MainStore.changedImages() : new Set();
      },
      // The numbers of the images in the list: those of this page, or the
      // changed ones
      shownIndices() {
        if (this.onlyChanged) {
          return [...this.changed].sort((a, b) => a - b);
        }
        const offset = this.currPage*this.pageLength;
        const count = Math.max(0, Math.min(this.pageLength, this.maxFullFrameIndex - offset));
        return Array.from({ length: count }, (_, n) => offset + n);
      },
      statusText() {
        const count = this.shownIndices.length;
        return count == 0 ? 'No image has been changed.' : `${count} changed ${count == 1 ? 'image' : 'images'}`;
      },
      pageLength() {
        const setting = Number(this.settings.dmdsPerPage);
        if(setting == 0) {
          return this.maxFullFrameIndex;
        } else {
          if(setting == 1) { 
            // these values are also hardcoded in the settings view:
            return 16;
          } else if(this.settings.dmdsPerPage == 2) {
            return 24;
          } else {
            return 32;
          }
        }
      }
    },
    watch: {
      onlyChanged() {
        this.tabLimit = tabStep;
      },
      currPage() {
        this.tabLimit = tabStep;
      }
    },
    methods: {
      openModal(index) {
        this.activeIndex = index;
        this.showModal = true
      },
      getFrame(index) {
        const plane = MainStore.getFullFrameImageAt(index);
        const changed = this.changed.has(index);
        return {
          image: plane.planes[0],
          changed,
          label: `Full frame image ${index}, encoding ${toHex(plane.encoding)}${changed ? ', changed' : ''}`
        };
      },
      setOnlyChanged(state) {
        this.onlyChanged = state;
      },
      nextPage() {
        this.currPage++;
      },
      prevPage() {
        this.currPage = Math.max(0,this.currPage-1);
      },
      startPage() {
        this.currPage = 0;
      },
      showMoreInTabOrder(selector) {
        const first = this.tabLimit;
        this.tabLimit += tabStep;
        this.$nextTick(() => this.$el.querySelectorAll(selector)[first]?.focus());
      }
    },
    beforeRouteEnter() {
      MainStore.setViewTitle("Full frame graphics");
      MainStore.isAtHomeView = false;
    }
  }
  
  </script>
  
  <style scoped>
   .status {
    margin-bottom: var(--space-md);
   }
   .fullframe-list {
    display: grid;
    gap: var(--space-md);
    grid-template-columns: 1fr 1fr 1fr 1fr;
    margin-bottom: var(--space-lg);
    justify-content: center;
  }
  @media screen and (max-width: 1024px) {
    .fullframe-list {
      grid-template-columns: 1fr 1fr 1fr;
    }
  }
  @media screen and (max-width: 768px) {
    .fullframe-list {
      grid-template-columns: 1fr 1fr;
    }
  }
  @media screen and (max-width: 520px) {
    .fullframe-list {
      grid-template-columns: 1fr;
    }
  }
  </style>
  
  
  