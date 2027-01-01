<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { can, hasRole } from '../../session'
import ClassTimetable from './ClassTimetable.vue'
import CoverPanel from './CoverPanel.vue'
import MyWeek from './MyWeek.vue'

const route = useRoute()
const router = useRouter()

const office = computed(() => can('settings.manage'))
const tabs = computed(() => [
  ...(hasRole('teacher') || !office.value ? [{ id: 'mine', label: 'My week' }] : []),
  { id: 'classes', label: 'Class timetables' },
  ...(office.value ? [{ id: 'cover', label: 'Cover' }] : []),
])
const tab = computed(() => tabs.value.find((t) => t.id === route.query.tab)?.id ?? tabs.value[0]!.id)
const open = (id: string) => router.replace({ query: { tab: id } })
</script>

<template>
  <div class="ui-head">
    <div>
      <h1>Timetable</h1>
      <p v-if="office">Fill in each class’s week, and arrange cover when a teacher is on leave.</p>
      <p v-else>Your classes through the week, and any cover you have been given.</p>
    </div>
  </div>
  <div class="ui-tabs" role="group" aria-label="Timetable view">
    <button v-for="t in tabs" :key="t.id" type="button" :aria-pressed="t.id === tab" @click="open(t.id)">{{ t.label }}</button>
  </div>
  <MyWeek v-if="tab === 'mine'" />
  <ClassTimetable v-else-if="tab === 'classes'" :editable="office" />
  <CoverPanel v-else />
</template>
