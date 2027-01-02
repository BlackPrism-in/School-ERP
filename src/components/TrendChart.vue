<script setup lang="ts">
import { computed, ref } from 'vue'

/**
 * A year of months, as columns or as a line. Point at a month, or move through
 * them with the arrow keys, to read it. The page gives the same numbers in a table.
 */
const props = defineProps<{
  kind: 'bars' | 'line'
  /** What the chart is of, for a screen reader. */
  label: string
  series: { name: string; color: string }[]
  points: { key: string; short: string; title: string; values: (number | null)[]; texts: string[] }[]
  ticks: number[]
  tickText: (n: number) => string
}>()

const low = computed(() => props.ticks[0]!)
const span = computed(() => props.ticks.at(-1)! - low.value || 1)
const height = (v: number | null) => (v === null ? 0 : Math.max(0, Math.min(100, ((v - low.value) / span.value) * 100)))
const x = (i: number) => ((i + 0.5) / props.points.length) * 100

/** The line, broken where a month has nothing. */
const path = computed(() => {
  let on = false
  return props.points.map((p, i) => {
    const v = p.values[0] ?? null
    if (v === null) { on = false; return '' }
    const step = `${on ? 'L' : 'M'}${x(i)} ${100 - height(v)}`
    on = true
    return step
  }).join('')
})

const at = ref<number | null>(null)
const open = computed(() => (at.value === null ? null : props.points[at.value] ?? null))
/** Beside the month, never over it. */
const side = computed(() => (at.value !== null && x(at.value) > 50 ? 'before' : 'after'))
const last = computed(() => props.points.length - 1)
function onKey(e: KeyboardEvent) {
  const to = { ArrowRight: (at.value ?? -1) + 1, ArrowLeft: (at.value ?? 1) - 1, Home: 0, End: last.value }[e.key]
  if (e.key === 'Escape') at.value = null
  if (to === undefined) return
  e.preventDefault()
  at.value = Math.max(0, Math.min(last.value, to))
}
</script>

<template>
  <div class="year-chart">
    <ul v-if="series.length > 1" class="keys" aria-hidden="true">
      <li v-for="s in series" :key="s.name"><i :style="{ background: s.color }" />{{ s.name }}</li>
    </ul>
    <div class="frame" role="group" tabindex="0" :aria-label="`${label}. Use the left and right arrow keys to read each month.`" @keydown="onKey" @focus="at ??= 0" @blur="at = null" @pointerleave="at = null">
      <div class="axis" aria-hidden="true"><span v-for="t in ticks" :key="t" :style="{ bottom: `${height(t)}%` }">{{ tickText(t) }}</span></div>
      <div class="plot" aria-hidden="true">
        <i v-for="t in ticks" :key="t" class="grid" :class="{ base: t === ticks[0] }" :style="{ bottom: `${height(t)}%` }" />
        <svg v-if="kind === 'line'" viewBox="0 0 100 100" preserveAspectRatio="none"><path :d="path" :stroke="series[0]!.color" /></svg>
        <div v-for="(p, i) in points" :key="p.key" class="slot" :class="{ on: at === i }" @pointerenter="at = i" @pointerdown="at = i">
          <div v-if="kind === 'bars'" class="stack">
            <!-- The first series stands on the line, so the last is written first. -->
            <template v-for="n in series.length" :key="n"><span v-if="p.values[series.length - n]" :style="{ height: `${height(p.values[series.length - n]!)}%`, background: series[series.length - n]!.color }" /></template>
          </div>
          <b v-else-if="p.values[0] !== null" :style="{ bottom: `${height(p.values[0]!)}%`, background: series[0]!.color }" />
        </div>
      </div>
      <div class="months" aria-hidden="true"><span v-for="p in points" :key="p.key">{{ p.short }}</span></div>
      <div class="tip-at" aria-live="polite">
        <div v-if="open" class="tip" :class="side" :style="{ left: `${x(at!)}%` }">
          <p>{{ open.title }}</p>
          <p v-for="(s, n) in series" :key="s.name"><i :style="{ background: s.color }" /><strong>{{ open.texts[n] }}</strong> {{ open.values[n] === null ? '' : s.name }}</p>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.year-chart { color: var(--slate); font-size: 0.82rem; }
.keys { display: flex; flex-wrap: wrap; gap: 6px 18px; margin: 0 0 12px; padding: 0; list-style: none; font-size: 0.9rem; }
.keys li { display: flex; align-items: center; gap: 7px; }
.keys i { width: 12px; height: 12px; border-radius: 3px; }
.frame { position: relative; display: grid; grid-template: 210px auto / auto minmax(0, 1fr); column-gap: 10px; padding-top: 8px; border-radius: 10px; }
.frame:focus-visible { outline: 3px solid var(--saffron); outline-offset: 6px; }
.axis { position: relative; min-width: 44px; font-variant-numeric: tabular-nums; }
.axis span { position: absolute; right: 0; transform: translateY(50%); line-height: 1; }
.plot { position: relative; display: flex; }
.grid { position: absolute; left: 0; right: 0; height: 1px; background: var(--line); }
.grid.base { background: #c3c9d8; }
svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
path { fill: none; stroke-width: 2px; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
.slot { position: relative; flex: 1; min-width: 0; display: flex; justify-content: center; }
.slot.on { background: #2e3a8c12; }
.stack { display: flex; flex-direction: column; justify-content: flex-end; gap: 2px; width: min(24px, 62%); height: 100%; }
.stack span { flex: none; min-height: 2px; }
.stack span:first-child { border-radius: 4px 4px 0 0; }
.slot b { position: absolute; left: 50%; width: 12px; height: 12px; border: 2px solid #fff; border-radius: 50%; transform: translate(-50%, 50%); }
.slot.on b { box-shadow: 0 0 0 2px var(--indigo); }
.months { grid-column: 2; display: flex; padding-top: 8px; }
.months span { flex: 1; min-width: 0; text-align: center; white-space: nowrap; }
.tip-at { position: absolute; left: 54px; right: 0; top: 0; height: 0; pointer-events: none; z-index: 2; }
.tip { position: absolute; top: 0; padding: 9px 12px; border: 1px solid var(--line); border-radius: 12px; background: #fff; box-shadow: 0 8px 24px #1e243022; color: var(--slate); font-size: 0.88rem; line-height: 1.5; white-space: nowrap; transform: translateX(18px); }
.tip.before { transform: translateX(calc(-100% - 18px)); }
.tip p { display: flex; align-items: center; gap: 7px; margin: 0; }
.tip strong { color: var(--ink); }
.tip i { width: 12px; height: 3px; border-radius: 2px; }
@media (max-width: 560px) { .months span:nth-child(even) { visibility: hidden; } }
</style>
