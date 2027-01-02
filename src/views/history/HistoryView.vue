<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useInfiniteQuery } from '@tanstack/vue-query'
import { ArrowLeft } from 'lucide-vue-next'
import { history } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { clock, fullDay, isoDay } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import HistoryDetails from './HistoryDetails.vue'
import type { HistoryFilters, HistorySave } from '../../api/types'

/** Who changed what, newest first. One line is one press of a Save button. */
const route = useRoute()
const studentId = computed(() => (typeof route.query.student === 'string' ? route.query.student : undefined))
const what = ref('all')
const who = ref('')
const day = ref('')
const filters = computed<HistoryFilters>(() => ({
  what: what.value,
  ...(who.value ? { who: who.value } : {}),
  ...(day.value ? { day: day.value } : {}),
  ...(studentId.value ? { studentId: studentId.value } : {}),
}))

const list = useInfiniteQuery({
  queryKey: computed(() => ['history', filters.value]),
  queryFn: ({ pageParam }) => history.list(filters.value, pageParam || undefined),
  initialPageParam: '',
  getNextPageParam: (last) => last.next,
  placeholderData: (old) => old,
})
const first = computed(() => list.data.value?.pages[0])
const notReady = computed(() => list.error.value instanceof ApiError && list.error.value.status === 404 && !studentId.value)

const keyOf = (s: HistorySave) => `${s.at} ${s.byId ?? ''}`
const opened = ref(new Set<string>())
const toggle = (s: HistorySave) => {
  const next = new Set(opened.value)
  if (!next.delete(keyOf(s))) next.add(keyOf(s))
  opened.value = next
}
watch(filters, () => { opened.value = new Set() })

const days = computed(() => {
  const out: { day: string; saves: HistorySave[] }[] = []
  for (const s of list.data.value?.pages.flatMap((p) => p.data) ?? []) {
    const on = isoDay(new Date(s.at))
    if (out.at(-1)?.day !== on) out.push({ day: on, saves: [] })
    out.at(-1)!.saves.push(s)
  }
  return out
})
const time = (iso: string) => { const t = new Date(iso); return clock(`${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`) }
const about = (p: { about: string; more: number }) => (p.about && p.more ? `${p.about} and ${p.more} more` : p.about)
const heading = (iso: string) => (iso === isoDay() ? 'Today' : fullDay(iso))
</script>

<template>
  <div>
    <RouterLink v-if="studentId" :to="`/app/students/${studentId}`" class="ui-back"><ArrowLeft :size="16" /> {{ first?.student?.name ?? 'Student' }}</RouterLink>
    <div class="ui-head">
      <div>
        <h1>Change history</h1>
        <p>{{ studentId ? `Every change to ${first?.student?.name ?? 'this student'}’s records.` : 'Who changed what, and when. Nobody at the school can edit or delete this list.' }}</p>
      </div>
    </div>

    <form v-if="!notReady" class="pick" @submit.prevent>
      <label class="ui-field">What
        <select v-model="what"><option v-for="a in first?.areas ?? [{ key: 'all', label: 'All changes' }]" :key="a.key" :value="a.key">{{ a.label }}</option></select>
      </label>
      <label class="ui-field">Who
        <select v-model="who"><option value="">Everyone</option><option v-for="p in first?.people" :key="p.id" :value="p.id">{{ p.name }}</option></select>
      </label>
      <label class="ui-field">Day<input v-model="day" type="date" /></label>
      <button v-if="day || who || what !== 'all'" type="button" class="ui-btn ui-btn--quiet" @click="day = ''; who = ''; what = 'all'">Show everything</button>
    </form>

    <LoadingPanel v-if="list.isPending.value" :rows="6" label="Loading the history…" />
    <p v-else-if="notReady" class="ui-note">This page starts working once the server is updated.</p>
    <ErrorPanel v-else-if="list.isError.value" :error="list.error.value" @retry="list.refetch()" />
    <div v-else class="ui-stack">
      <p v-if="!days.length" class="ui-card ui-note">Nothing was changed here{{ day ? ' on this day' : '' }}.</p>
      <section v-for="d in days" :key="d.day" class="ui-card" :aria-label="heading(d.day)">
        <h2>{{ heading(d.day) }}</h2>
        <ul class="saves">
          <li v-for="s in d.saves" :key="keyOf(s)">
            <div class="save">
              <time :datetime="s.at">{{ time(s.at) }}</time>
              <div class="what">
                <p v-for="(p, i) in s.parts.slice(0, 3)" :key="i"><strong>{{ p.text }}</strong><span v-if="p.about">{{ about(p) }}</span></p>
                <p v-if="s.parts.length > 3" class="rest">{{ s.parts.slice(3).map((p) => p.text).join(', ') }}</p>
                <small>{{ s.by }}<template v-if="s.role && s.role !== s.by">, {{ s.role }}</template></small>
              </div>
              <button v-if="s.canOpen" type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-expanded="opened.has(keyOf(s))" :aria-label="`${opened.has(keyOf(s)) ? 'Hide' : 'Show'} details: ${s.parts[0]?.text}, ${time(s.at)}`" @click="toggle(s)">
                {{ opened.has(keyOf(s)) ? 'Hide' : 'Details' }}
              </button>
            </div>
            <HistoryDetails v-if="opened.has(keyOf(s))" :save="s" :filters="filters" />
          </li>
        </ul>
      </section>
      <button v-if="list.hasNextPage.value" type="button" class="ui-btn ui-btn--quiet older" :disabled="list.isFetchingNextPage.value" @click="list.fetchNextPage()">
        {{ list.isFetchingNextPage.value ? 'Loading…' : 'Show older changes' }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.pick { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 16px; margin-bottom: 18px; }
.pick .ui-field { flex: 0 1 240px; }
.saves { list-style: none; margin: 8px 0 0; padding: 0; }
.saves > li { padding: 14px 0; border-top: 1px solid var(--line); }
.saves > li:first-child { border-top: 0; }
.saves > li:last-child { padding-bottom: 0; }
.save { display: grid; grid-template-columns: 76px minmax(0, 1fr) auto; gap: 4px 14px; align-items: start; }
time { color: var(--slate); font-size: 0.9rem; line-height: 1.5; white-space: nowrap; }
.what p { margin: 0 0 3px; line-height: 1.5; overflow-wrap: anywhere; color: var(--slate); font-size: 0.94rem; }
.what strong { margin-right: 8px; color: var(--ink); font-size: 1rem; }
.what small { color: var(--slate); font-size: 0.88rem; }
.older { justify-self: center; }
@media (max-width: 600px) {
  .pick .ui-field { flex: 1 1 140px; }
  .save { grid-template-columns: minmax(0, 1fr) auto; }
  .save time { grid-column: 1; }
  .save .what { grid-column: 1 / -1; grid-row: 2; }
  .what strong { display: block; }
}
</style>
