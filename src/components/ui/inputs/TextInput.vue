<template>
    <input type="search" class="text-input" :aria-label="label" :placeholder="placeholder" :value="value"
        @input="$emit('input', $event.target.value)" />
</template>

<script>
export default {
  name: 'TextInput',
  props: {
    value: String,
    // The name a screen reader reads for the field
    label: String,
    placeholder: String
  },
  emits: ['input']
}
</script>

<style scoped>
.text-input {
    font-family: inherit;
    transition: var(--hover-anim);
    background: var(--grey1);
    box-sizing: border-box;
    border: 1px solid var(--grey7);
    border-radius: var(--radius-xs);
    height: 3.2rem;
    margin-top: var(--space-sm);
    width: 100%;
    font-size: 1.25rem;
    color: var(--grey9);
    padding: 0 var(--space-sm);
}
.text-input::placeholder {
    color: var(--grey8);
}
.text-input:hover {
    background: var(--grey2);
}
</style>
