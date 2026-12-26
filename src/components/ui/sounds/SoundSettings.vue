<template>
    <div class="settings">
        <div class="setting">
            <label class="label-md" for="sound-volume">Volume</label>
            <input id="sound-volume" type="range" min="-24" max="12" step="0.5" :value="settings.volume" :aria-valuetext="decibels(settings.volume)" @change="update({ volume: Number($event.target.value) })">
            <span class="body-sm value">{{ decibels(settings.volume) }}</span>
            <StandardButton size="small" @click="$emit('matchVolume')">Match the old sound</StandardButton>
        </div>
        <template v-if="hasTone">
            <div class="setting">
                <label class="label-md" for="sound-treble">Treble up to</label>
                <select id="sound-treble" class="field body-sm" :value="settings.highCut" @change="update({ highCut: Number($event.target.value) })">
                    <option :value="0">Automatic</option>
                    <option v-for="cut in highCuts" :key="cut.value" :value="cut.value">{{ cut.label }}</option>
                </select>
            </div>
            <p class="body-sm help">Everything shares the same space in the ROM. Less treble leaves more for the rest, so it gets less noise.</p>

            <details>
                <summary class="label-md">Parts of the sound{{ settings.sections.length > 0 ? ` (${settings.sections.length})` : '' }}</summary>
                <p class="body-sm help">Give a part of the sound better quality than the rest, or worse with a negative number. The times are in seconds.</p>
                <fieldset v-for="(section, index) in settings.sections" :key="index" class="section">
                    <legend class="visually-hidden">Part {{ index + 1 }}</legend>
                    <label v-for="field in sectionFields" :key="field.key" class="body-sm">{{ field.name }}
                        <input class="field number" type="number" :min="field.min" :max="field.max ?? duration.toFixed(2)" :step="field.step" :value="section[field.key]" @change="updateSection(index, field.key, $event.target.valueAsNumber)">
                    </label>
                    <StandardButton size="small" :aria-label="`Remove part ${index + 1}`" @click="removeSection(index)">Remove</StandardButton>
                </fieldset>
                <StandardButton ref="add" size="small" @click="addSection">Add a part</StandardButton>
            </details>

            <details>
                <summary class="label-md">Frequencies{{ changedBands > 0 ? ` (${changedBands} changed)` : '' }}</summary>
                <p class="body-sm help">Give some of the frequencies better quality than the others, or worse with a negative number. This doesn't make them louder.</p>
                <div v-for="(band, index) in bands" :key="index" class="setting band">
                    <label class="body-sm" :for="`sound-band-${index}`">{{ band.name }}</label>
                    <input :id="`sound-band-${index}`" type="range" min="-12" max="12" step="1" :value="settings.bandQuality[index]" :aria-valuetext="decibels(settings.bandQuality[index])" @change="updateBand(index, Number($event.target.value))">
                    <span class="body-sm value">{{ decibels(settings.bandQuality[index]) }}</span>
                </div>
            </details>
            <StandardButton class="reset" size="small" :disabled="isAutomatic" @click="$emit('change', automaticSettings())">Automatic settings</StandardButton>
        </template>
    </div>
</template>

<script>
import StandardButton from '../buttons/StandardButton.vue';
import { automaticSettings, bands, highCuts } from '../../../helpers/soundImport.js';

// How a new sound is encoded. `change` has all the settings, as from
// automaticSettings() in helpers/soundImport.js.
export default {
  name: 'SoundSettings',
  components: {
    StandardButton
  },
  props: {
    settings: Object,
    // Whether there are more settings than the volume
    hasTone: Boolean,
    // The length of the new sound in seconds
    duration: Number
  },
  emits: ['change', 'matchVolume'],
  data() {
    return {
      bands,
      highCuts,
      sectionFields: [
        { key: 'start', name: 'From', min: 0, step: 0.01 },
        { key: 'end', name: 'To', min: 0, step: 0.01 },
        { key: 'quality', name: 'Quality, dB', min: -12, max: 12, step: 1 }
      ]
    }
  },
  computed: {
    changedBands() {
      return this.settings.bandQuality.filter((quality) => quality !== 0).length;
    },
    isAutomatic() {
      return JSON.stringify(this.settings) === JSON.stringify(automaticSettings());
    }
  },
  methods: {
    automaticSettings,
    decibels(value) {
      return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)} dB`;
    },
    update(changed) {
      this.$emit('change', { ...this.settings, ...changed });
    },
    updateBand(index, quality) {
      this.update({ bandQuality: this.settings.bandQuality.map((old, i) => (i === index ? quality : old)) });
    },
    updateSection(index, key, value) {
      this.update({ sections: this.settings.sections.map((section, i) => (i === index ? { ...section, [key]: value } : section)) });
    },
    addSection() {
      const end = Number(this.duration.toFixed(2));
      this.update({ sections: [...this.settings.sections, { start: 0, end, quality: 3 }] });
    },
    removeSection(index) {
      this.update({ sections: this.settings.sections.filter((_, i) => i !== index) });
      // The button is gone, so the keyboard goes on from the one after it
      this.$nextTick(() => this.$refs.add.$el.focus());
    }
  }
}
</script>

<style scoped>
.setting {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs) var(--space-md);
    margin-bottom: var(--space-sm);
}
.setting > label {
    flex: 0 0 10rem;
    margin: 0;
}
.setting.band {
    margin-bottom: 0;
}
.setting.band > label {
    flex-basis: 18rem;
}
input[type=range] {
    flex: 1 1 14rem;
    max-width: 28rem;
    min-width: 0;
    height: 2.4rem;
    accent-color: var(--accent);
}
.value {
    flex: 0 0 5.6rem;
    margin: 0;
}
.field {
    box-sizing: border-box;
    width: auto;
    height: 3.2rem;
    margin: 0;
    padding: 0 var(--space-sm);
    font-family: inherit;
    color: var(--grey10);
    background: var(--grey2);
    border: 1px solid var(--grey7);
    border-radius: var(--radius-xs);
}
.number {
    width: 8rem;
}
.help {
    margin-bottom: var(--space-sm);
    color: var(--grey8);
}
details {
    margin-bottom: var(--space-sm);
}
summary {
    padding: var(--space-xs) 0;
    cursor: pointer;
}
.section {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs) var(--space-md);
    margin: 0 0 var(--space-sm);
    padding: 0;
    border: none;
}
.visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
</style>
