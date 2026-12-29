<template>
    <div class="pagination">
        <StandardButton @click="goTo(page - 1)" size="small" :aria-disabled="page === 0"><SmallIcon type="left"></SmallIcon> Previous page</StandardButton>
        <StandardButton @click="goTo(page + 1)" size="small" :aria-disabled="page >= pageCount - 1">Next page<SmallIcon type="right"></SmallIcon></StandardButton>
        <MinimalButton @click="goTo(0)" size="small">Go to first page</MinimalButton>
        <p class="label-sm" role="status">Page {{ page + 1 }} of {{ pageCount }}</p>
    </div>
</template>

<script>
import MinimalButton from './buttons/MinimalButton.vue'
import StandardButton from './buttons/StandardButton.vue'
import SmallIcon from '../icons/SmallIcon.vue'
import { stepIndex } from '../../helpers/stepping.js'

export default {
  name: 'PaginationBlock',
  components: {
    MinimalButton,
        StandardButton,
        SmallIcon
    },
  props: {
    // From 0
    page: { type: Number, required: true },
    pageCount: { type: Number, required: true }
  },
  // `go` has the page to show
  emits: ['go'],
  methods: {
    goTo(page) {
      this.$emit('go', stepIndex(page, 0, this.pageCount));
    }
  }
}
</script>

<style scoped>
  .pagination {
    display: flex;
    flex-direction: row;
    margin: var(--space-md) 0;
    padding-bottom: var(--space-md);
    align-items: center;
  }
  .pagination button {
    margin-right: var(--space-md);
  }
</style>