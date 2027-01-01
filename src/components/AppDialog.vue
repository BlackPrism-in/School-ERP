<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { X } from 'lucide-vue-next'

/** The browser's own dialog: it keeps the focus inside and closes on Escape. */
defineProps<{ title: string }>()
const emit = defineEmits<{ close: [] }>()

const el = ref<HTMLDialogElement>()
onMounted(() => el.value?.showModal())
// Closing, not just vanishing, is what hands the focus back.
onBeforeUnmount(() => el.value?.close())
</script>

<template>
  <dialog ref="el" :aria-label="title" @close="emit('close')" @click.self="el?.close()">
    <div class="inner">
      <div class="head">
        <h2>{{ title }}</h2>
        <button type="button" aria-label="Close" @click="el?.close()"><X :size="19" /></button>
      </div>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
dialog { width: min(600px, calc(100vw - 28px)); max-height: calc(100vh - 40px); padding: 0; border: 0; border-radius: 20px; background: #fff; color: var(--ink); box-shadow: 0 30px 70px #1f276640; }
dialog::backdrop { background: #1f276680; }
.inner { padding: 22px; }
.head { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
h2 { flex: 1; margin: 0; font: 700 1.25rem/1.3 var(--font-head); }
.head button { display: grid; place-items: center; width: 40px; height: 40px; border: 0; border-radius: 50%; background: none; color: var(--slate); cursor: pointer; }
.head button:hover { background: var(--indigo-50); }
.head button:focus-visible { outline: 3px solid var(--saffron); }
</style>
