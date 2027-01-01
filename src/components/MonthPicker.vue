<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { monthName, otherMonth } from '../lib/staff-attendance'

/** One month at a time, never past this one. */
const props = defineProps<{ month: string; last: string }>()
const emit = defineEmits<{ pick: [month: string] }>()
const go = (by: number) => emit('pick', otherMonth(props.month, by))
</script>

<template>
  <div class="months" role="group" aria-label="Month">
    <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" aria-label="Month before" @click="go(-1)"><ChevronLeft :size="18" /></button>
    <strong aria-live="polite">{{ monthName(month) }}</strong>
    <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" aria-label="Month after" :disabled="month >= last" @click="go(1)"><ChevronRight :size="18" /></button>
  </div>
</template>

<style scoped>
.months { display: inline-flex; align-items: center; gap: 12px; }
.months strong { min-width: 9.5em; text-align: center; color: var(--ink); }
</style>
