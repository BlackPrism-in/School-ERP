<script setup lang="ts">
/**
 * EduNova mark: an indigo tile with the Kanchenjunga ridge and a saffron sun.
 * The same ridge path is reused as the brand line (RidgeLine.vue).
 */
withDefaults(defineProps<{ size?: number; withWord?: boolean; light?: boolean }>(), {
  size: 36,
  withWord: true,
  light: false,
})
</script>

<template>
  <span class="brandmark" :class="{ light }">
    <svg :width="size" :height="size" viewBox="0 0 40 40" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#2E3A8C" />
      <circle cx="28.5" cy="12.5" r="4.2" fill="#F28C28" />
      <path
        d="M4 31 L11 23.5 L14.5 26.5 L20.5 15.5 L24 20 L27.5 17.5 L36 28"
        fill="none"
        stroke="#fff"
        stroke-width="3"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
    <span v-if="withWord" class="word">EduNova</span>
  </span>
</template>

<style scoped>
.brandmark {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  color: var(--ink, #1e2430);
  text-decoration: none;
}
.brandmark.light { color: #fff; }
.word {
  font-family: var(--font-head);
  font-weight: 700;
  font-size: 1.32rem;
  letter-spacing: -0.01em;
  line-height: 1;
  padding-top: 3px;
  /* the shell's legacy .brand span rule uppercases and shrinks spans */
  text-transform: none;
  color: inherit;
  margin: 0;
}
</style>
