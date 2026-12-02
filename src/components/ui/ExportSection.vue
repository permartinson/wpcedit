<template>
    <div class="export-section">
        <div class="option-section">
            <p class="label-sm" aria-hidden="true">Export as:</p>
            <SelectInput name="exportselect" label="Export as" :options="options" class="export-select" @change="changeSetting"></SelectInput>
        </div>
        <!-- One button when the format saves what the display shows (PNG
             always, Aseprite with "Blend with"); otherwise one per plane -->
        <StandardButton v-if="single" @click="this.$emit('export-blended');" size="small" class="btn">{{ single }}</StandardButton>
        <template v-else>
            <StandardButton @click="this.$emit('export-main');" size="small" class="btn">Export main plane</StandardButton>
            <StandardButton @click="this.$emit('export-blend');" size="small" class="btn">Export blend plane</StandardButton>
        </template>
        <!-- More controls for the chosen format, such as a range of images -->
        <slot></slot>
    </div>
</template>
  
<script>
import StandardButton from '../ui/buttons/StandardButton.vue';
import SelectInput from '../ui/inputs/SelectInput.vue';
import { storeToRefs } from 'pinia';
import store from "../../stores/store.js";
import { useMainStore } from '../../stores/mainStore.js';

const MainStore = useMainStore(store);

  export default {
    name: 'ExportSection',
    emits: ['export-main', 'export-blend', 'export-blended'],
    components: {
        StandardButton,
        SelectInput
    },
    props: {
        options: Object,
        // The label of the one button that replaces the plane buttons, or
        // empty for one button per plane
        single: String
    },
    setup() {
        const { exportOption } = storeToRefs(MainStore);
        return {
            exportOption
        };
    },
    methods: {
        changeSetting(event) {
            if(event.value != undefined) {
                MainStore.setExportOption(Number(event.value));
            }
        }
    }
  }
  
  </script>
  
  <style scoped>
  .export-section {
    display: flex;
    flex-flow: row;
    align-items: flex-end;
  }
  .option-section {
    display: flex;
    flex-flow: column;
    margin-right: var(--space-md);
  }
.btn {
    margin-right: var(--space-md);
}

  </style>