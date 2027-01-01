<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { addDays, shortDay } from '../lib/format'

/** Monday to Monday. `week` and `thisWeek` are Mondays, from the server. */
const props = defineProps<{ week: string; thisWeek: string }>()
const emit = defineEmits<{ change: [week: string] }>()

const name = () =>
  props.week === props.thisWeek ? 'This week' : props.week === addDays(props.thisWeek, 7) ? 'Next week' : props.week === addDays(props.thisWeek, -7) ? 'Last week' : ''
</script>

<template>
  <div class="week" role="group" aria-label="Week">
    <button type="button" aria-label="Week before" @click="emit('change', addDays(week, -7))"><ChevronLeft :size="20" /></button>
    <p aria-live="polite"><strong>{{ name() || 'Week of' }}</strong> {{ shortDay(week) }} to {{ shortDay(addDays(week, 5)) }}</p>
    <button type="button" aria-label="Week after" @click="emit('change', addDays(week, 7))"><ChevronRight :size="20" /></button>
    <button v-if="week !== thisWeek" type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="emit('change', thisWeek)">This week</button>
  </div>
</template>

<style scoped>
.week { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 14px; }
.week p { margin: 0; color: var(--slate); font-size: 0.96rem; }
.week strong { color: var(--ink); }
@media (max-width: 520px) { .week p { flex: 1; text-align: center; } .week strong { display: block; } }
.week > button:not(.ui-btn) { display: grid; place-items: center; width: 42px; height: 42px; border: 1px solid var(--line); border-radius: 50%; background: #fff; color: var(--indigo); cursor: pointer; }
.week > button:not(.ui-btn):hover { background: var(--indigo-50); }
.week > button:focus-visible { outline: 3px solid var(--saffron); outline-offset: 2px; }
</style>
