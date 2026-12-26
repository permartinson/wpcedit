<template>
    <button type="button" class="std-btn" :class="getClass()"><slot></slot></button>
</template>

<script>
export default {
  name: 'StandardButton',
  props: {
    size: String,
    type: String
  },
  methods: {
    getClass() {
        let className = "small";
        if(this.size == "large") {
            className = "large";
        }
        if (this.type == "primary") {
            className = className + " primary";
        }
        return className;
    }
  }
}
</script>

<style scoped>
/* aria-disabled is for a button that can't be used for a moment, and that
   mustn't lose focus. What it does must be stopped where it is used. */
.std-btn:disabled,
.std-btn[aria-disabled="true"] {
    opacity: 0.5;
    cursor: default;
    pointer-events: none;
}
.std-btn {
    font-family: inherit;
    transition: var(--hover-anim);
    background: var(--grey5);
    border: none;
    color: var(--grey8);
    display: flex;
    justify-content: center;
    align-items: center;
    box-shadow: var(--shadow-btn-default);
}
.std-btn.large {
    height: 4.8rem;
    border-radius: var(--radius-md);
    font-size: var(--text-lg);
    font-weight: 700;
    padding: 0 var(--space-md);
}
.std-btn.small {
  height: 3.2rem;
  transition: var(--hover-anim);
  border-radius: var(--radius-sm);
  font-size: var(--text-sm);
  font-weight: 700;
  padding: 0 var(--space-sm);
}
.std-btn:hover {
    background: var(--grey4);
    box-shadow: var(--shadow-btn-hover);
}
.primary {
    color: var(--accent);
    /* Orange text on grey5 has too little contrast (4.2:1), so primary
       buttons are a shade darker */
    background: var(--grey4);
}
.primary:hover {
    background: var(--grey3);
}

</style>