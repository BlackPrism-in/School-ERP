<script setup lang="ts">
import { computed } from 'vue'
import { encode } from 'uqr'

/** Drawn here, in the browser: the text may be a secret, so no outside service sees it. */
const props = defineProps<{ text: string; label: string }>()

// Scanners need four clear squares on every side.
const code = computed(() => encode(props.text, { ecc: 'M', border: 4 }))
const squares = computed(() =>
  code.value.data.flatMap((row, y) => row.flatMap((dark, x) => (dark ? [`M${x} ${y}h1v1h-1z`] : []))).join(''),
)
</script>

<template>
  <svg class="qr" role="img" :aria-label="label" :viewBox="`0 0 ${code.size} ${code.size}`" shape-rendering="crispEdges">
    <rect width="100%" height="100%" fill="#fff" />
    <path :d="squares" fill="#000" />
  </svg>
</template>

<style scoped>
.qr { display: block; width: 220px; max-width: 100%; border: 1px solid rgba(148, 163, 184, 0.34); border-radius: 12px; }
</style>
