<script setup lang="ts">
import { computed, ref } from 'vue'
import { useQuery } from '@tanstack/vue-query'
import { staffAttendance } from '../../api/endpoints'
import { ApiError } from '../../api/client'
import { clock, plural, shortDay } from '../../lib/format'
import { monthName, STAFF_STATUS, STAFF_STATUSES } from '../../lib/staff-attendance'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import MonthPicker from '../../components/MonthPicker.vue'
import type { MyStaffMonth, StaffStatus } from '../../api/types'

const picked = ref('')
const mine = useQuery({ queryKey: computed(() => ['staff-attendance', 'mine', picked.value]), queryFn: () => staffAttendance.mine(picked.value || undefined) })
const d = computed(() => mine.data.value)
const notReady = computed(() => mine.error.value instanceof ApiError && mine.error.value.status === 404)
const COUNT: Record<StaffStatus, 'present' | 'late' | 'halfDay' | 'absent' | 'leave'> = { present: 'present', late: 'late', half_day: 'halfDay', absent: 'absent', leave: 'leave' }

const detail = (r: MyStaffMonth['data'][number]) =>
  [r.checkIn && `Arrived ${clock(r.checkIn)}`, r.checkOut && `Left ${clock(r.checkOut)}`, r.note].filter(Boolean).join('. ')
</script>

<template>
  <div>
    <div class="ui-head">
      <div>
        <h1>My attendance</h1>
        <p>As the school office marked it. Speak to the office if a day is wrong.</p>
      </div>
    </div>
    <LoadingPanel v-if="mine.isPending.value" :rows="5" label="Loading your attendance…" />
    <p v-else-if="notReady" class="ui-note">This page starts working once the server is updated.</p>
    <ErrorPanel v-else-if="mine.isError.value" :error="mine.error.value" @retry="mine.refetch()" />
    <p v-else-if="d && !d.onStaff" class="ui-card ui-note">Your login is not linked to a staff record. Ask the office to add you under Staff.</p>
    <section v-else-if="d" class="ui-card" aria-labelledby="my-month">
      <div class="ui-card-head">
        <h2 id="my-month">{{ plural(d.worked, 'day') }} worked</h2>
        <MonthPicker :month="d.month" :last="d.today.slice(0, 7)" @pick="picked = $event" />
      </div>
      <p v-if="!d.data.length" class="ui-note">Nothing marked for you in {{ monthName(d.month) }}.</p>
      <template v-else>
        <p class="counts">
          <template v-for="s in STAFF_STATUSES" :key="s"><span v-if="d[COUNT[s]]" :class="['ui-chip', STAFF_STATUS[s].chip]">{{ STAFF_STATUS[s].label }} {{ d[COUNT[s]] }}</span></template>
        </p>
        <ul class="ui-rows">
          <li v-for="r in d.data" :key="r.date">
            <div><strong>{{ shortDay(r.date) }}</strong><small v-if="detail(r)">{{ detail(r) }}</small></div>
            <span :class="['ui-chip', STAFF_STATUS[r.status].chip]">{{ STAFF_STATUS[r.status].label }}</span>
          </li>
        </ul>
      </template>
    </section>
  </div>
</template>

<style scoped>
.counts { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 8px; }
</style>
