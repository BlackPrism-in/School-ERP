<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { timetable } from '../../api/endpoints'
import { clock, shortDay } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import WeekTable from '../../components/WeekTable.vue'

const week = useQuery({ queryKey: ['timetable', 'mine'], queryFn: timetable.mine })
const entries = computed(() => week.data.value?.entries ?? [])
const covers = computed(() => week.data.value?.covers ?? [])
</script>

<template>
  <LoadingPanel v-if="week.isPending.value" :rows="4" label="Loading your week…" />
  <ErrorPanel v-else-if="week.isError.value" :error="week.error.value" @retry="week.refetch()" />
  <div v-else class="ui-stack">
    <section v-if="covers.length" class="ui-card" aria-labelledby="my-cover">
      <div class="ui-card-head"><h2 id="my-cover">Cover for you to take</h2></div>
      <ul class="ui-rows">
        <li v-for="c in covers" :key="c.id">
          <div>
            <strong>{{ shortDay(c.date) }}, {{ c.periodName }} ({{ clock(c.startTime) }})</strong>
            <small>{{ c.subjectName }}, {{ c.className }} {{ c.sectionName }}<template v-if="c.insteadOf">, for {{ c.insteadOf }}</template></small>
          </div>
        </li>
      </ul>
    </section>
    <section class="ui-card">
      <p v-if="!entries.length" class="ui-note">No classes on your timetable yet. The school office fills it in.</p>
      <WeekTable v-else :entries="entries" :today="week.data.value!.today" label="My week">
        <template #default="{ entries: here }">
          <template v-for="e in here" :key="e.id"><strong>{{ e.className }} {{ e.sectionName }}</strong><br /><small>{{ e.subjectName }}</small></template>
        </template>
      </WeekTable>
    </section>
  </div>
</template>
