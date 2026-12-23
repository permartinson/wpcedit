<template>
    <div class="field">
        <label class="label-md field-label" :for="id">{{ label }}</label>
        <input :id="id" ref="input" class="text-field" :class="{ mono, invalid: problem }" type="text" autocomplete="off" spellcheck="false"
            :inputmode="inputmode" :value="value" :aria-describedby="describedBy" :aria-invalid="problem ? 'true' : 'false'" :data-autofocus="focusFirst ? '' : null"
            @input="$emit('input', $event.target.value)" @keydown.enter.prevent="$emit('enter')">
        <p v-if="hint" :id="`${id}-hint`" class="label-sm hint">{{ hint }}</p>
        <p v-if="problem" :id="`${id}-problem`" class="label-sm problem">{{ problem }}</p>
    </div>
</template>

<script>
// A text field in a window, with its name above it, and a hint and what is
// wrong with the text below it.
export default {
    name: 'LabelledField',
    props: {
        id: String,
        label: String,
        value: String,
        hint: String,
        // What is wrong, or an empty text
        problem: String,
        inputmode: { type: String, default: 'text' },
        mono: Boolean,
        // Whether the field has focus when its window opens (see modalFocus.js)
        focusFirst: Boolean
    },
    emits: ['input', 'enter'],
    computed: {
        describedBy() {
            const ids = [this.problem && `${this.id}-problem`, this.hint && `${this.id}-hint`].filter(Boolean);
            return ids.length > 0 ? ids.join(' ') : null;
        }
    },
    methods: {
        // Puts focus in the field, with the cursor at the end
        focus() {
            const { input } = this.$refs;
            input.focus();
            input.setSelectionRange(input.value.length, input.value.length);
        }
    }
}
</script>

<style scoped>
.field-label {
    display: block;
    color: var(--grey10);
}
.text-field {
    box-sizing: border-box;
    width: 100%;
    height: 3.6rem;
    margin-top: var(--space-xs);
    padding: 0 var(--space-sm);
    font-family: inherit;
    font-size: 1.5rem;
    color: var(--grey10);
    background: var(--grey2);
    border: 1px solid var(--grey7);
    border-radius: var(--radius-xs);
}
.text-field.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.text-field.invalid {
    border-color: var(--accent);
}
.hint {
    margin-top: var(--space-xs);
    color: var(--grey8);
}
.problem {
    margin-top: var(--space-xs);
    color: var(--accent);
    font-weight: 700;
}
</style>
