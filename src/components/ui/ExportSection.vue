<template>
    <div class="export-section">
        <div class="option-section">
            <p class="label-sm" aria-hidden="true">Export as:</p>
            <SelectInput name="exportselect" label="Export as" :options="options" class="export-select" @change="changeSetting"></SelectInput>
        </div>
        <StandardButton @click="this.$emit('export-main');" size="small" class="btn">{{ mainLabel }}</StandardButton>
        <StandardButton @click="this.$emit('export-blend');" size="small" class="btn">{{ blendLabel }}</StandardButton>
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
    components: {
        StandardButton,
        SelectInput
    },
    props: {
        options: Object,
        mainLabel: { type: String, default: 'Export main plane' },
        blendLabel: { type: String, default: 'Export blend plane' }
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