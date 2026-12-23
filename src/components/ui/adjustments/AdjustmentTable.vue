<template>
    <table class="adjustment-table">
        <thead>
            <tr>
                <th scope="col" class="label-sm">Name</th>
                <th scope="col" class="label-sm">Default</th>
                <th scope="col" class="label-sm">Possible values</th>
            </tr>
        </thead>
        <tbody>
            <tr v-for="adjustment in adjustments" :key="adjustment.number">
                <th scope="row" class="body-sm mono">{{ adjustment.name }}</th>
                <td class="body-sm">
                    <span class="mono">{{ adjustment.defaultText }}</span>
                    <span v-if="adjustment.dependsOnCountry" class="note">Depends on country<template v-if="adjustment.otherDefaults.length > 0">, also <span class="mono">{{ adjustment.otherDefaults.join(' · ') }}</span></template></span>
                </td>
                <td class="body-sm">
                    <span v-if="!Array.isArray(adjustment.values)" class="mono">{{ adjustment.values }}</span>
                    <span v-else-if="adjustment.values.length <= longestList" class="mono">{{ adjustment.values.join(' · ') }}</span>
                    <details v-else>
                        <summary>{{ adjustment.values.length }} values<span class="visually-hidden"> of {{ adjustment.name }}</span></summary>
                        <ul class="mono">
                            <li v-for="(value, index) in adjustment.values" :key="index">{{ value }}</li>
                        </ul>
                    </details>
                </td>
            </tr>
        </tbody>
    </table>
</template>

<script>
// Longer lists of values are closed until they are opened
const longestList = 10;

export default {
  name: 'AdjustmentTable',
  props: {
    // As in helpers/adjustments.js
    adjustments: Array
  },
  data() {
    return { longestList };
  }
}
</script>

<style scoped>
.adjustment-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    margin-bottom: var(--space-md);
}
.adjustment-table th,
.adjustment-table td {
    width: auto;
    padding: var(--space-xs) var(--space-sm);
    text-align: left;
    vertical-align: top;
    border-bottom: 1px solid var(--grey4);
    overflow-wrap: break-word;
}
.adjustment-table thead th {
    font-weight: 700;
    color: var(--grey8);
    border-bottom-color: var(--grey7);
}
.adjustment-table thead th:first-child,
.adjustment-table thead th:nth-child(2) {
    width: 28%;
}
.mono {
    font-family: ui-monospace, Menlo, Consolas, monospace;
}
.note {
    display: block;
    color: var(--grey8);
}
summary {
    display: list-item;
    min-height: 2.4rem;
    color: var(--accent);
    cursor: pointer;
}
summary:hover {
    text-decoration: underline;
    text-underline-offset: 0.3rem;
}
ul {
    margin: 0 0 var(--space-sm);
    padding-left: var(--space-md);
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
