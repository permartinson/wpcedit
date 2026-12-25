<template>
    <div class="save-section">
        <StandardButton v-if="hasChanges" @click="this.$emit('save');" size="small" type="primary">Save ROM</StandardButton>
        <StandardButton v-if="romIsLoaded" @click="this.$emit('unload');" size="small" class="unload">Unload ROM</StandardButton>
        <div class="filename">
          <p class="label game-name" v-if="romIsLoaded && gameName" :title="gameName">{{ gameName }}</p>
          <p class="label" v-if="romIsLoaded" :title="fileName">{{ fileName }}</p>
        </div>
    </div>
  </template>
  
  <script>
  import StandardButton from '../ui/buttons/StandardButton.vue';
  
  export default {
    name: 'SaveSection',
    components: {
        StandardButton
    },
    props: {
      fileName: String,
      // The name in the game's service menu, if it can be found
      gameName: String,
      romIsLoaded: Boolean,
      // To the game ROM, the sounds or both
      hasChanges: Boolean
    }
  }
  
  </script>
  
  <style scoped>
  .save-section {
    display: flex;
    flex-flow: row;
    align-items: center;
  }
  .unload {
    margin-left: var(--space-sm);
  }
  .filename {
    position: relative;
    padding-left: var(--space-md);
    display: flex;
    flex-direction: column;
    justify-content: center;
    width: 160px;
  }
  .label {
    margin: 0;
    font-size: var(--text-sm);
    font-weight: 300;
    color: var(--grey10);
    text-overflow: ellipsis;
    overflow:hidden;
    white-space:nowrap;
}
  .game-name {
    font-weight: 700;
    margin-bottom: var(--space-xxs);
  }
@media screen and (max-width: 860px) {
    .save-section {
        flex-flow: column;
        align-items: end;
    }
    .unload {
      margin-top: var(--space-xs);
    }
    .label {
      display: none;
    }
}

  </style>