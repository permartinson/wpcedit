<template>
    <div class="export-section">
        <div class="option-section">
            <p class="label-sm" aria-hidden="true">Export as:</p>
            <SelectInput name="exportselect" label="Export as" :options="options" class="export-select" @change="changeSetting"></SelectInput>
        </div>
        <!-- Formats that save what the display shows have one button for
             the blended planes while "Blend with" is checked; the 1-bit
             formats always have one button per plane -->
        <StandardButton v-if="blended" @click="this.$emit('export-blended');" size="small" class="btn">Export blended planes</StandardButton>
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
        // Show one button for the blended planes instead of one per plane
        blended: Boolean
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