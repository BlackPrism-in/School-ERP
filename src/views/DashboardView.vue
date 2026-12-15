<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import {
  ArrowRight, CalendarCheck2, IndianRupee, LayoutGrid, Megaphone, Plus, ShieldAlert, UserCog, Users,
} from 'lucide-vue-next'
import { dashboard, notices } from '../api/endpoints'
import { can, currentUser, primaryRoleLabel } from '../session'
import LoadingPanel from '../components/LoadingPanel.vue'
import ErrorPanel from '../components/ErrorPanel.vue'

const user = currentUser

const { data, isPending, isError, error, refetch } = useQuery({
  queryKey: ['dashboard', 'summary'],
  queryFn: dashboard.summary,
  staleTime: 60_000,
})

const canReadNotices = computed(() => can('notice.read'))
const { data: latest } = useQuery({
  queryKey: ['dashboard', 'notices'],
  queryFn: () => notices.list({ status: 'published', pageSize: 3 }),
  enabled: canReadNotices,
  staleTime: 60_000,
})

const greeting = computed(() => {
  const hour = new Date().getHours()
  const part = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const name = user.value?.displayName?.trim() ?? ''
  return `${part}${name ? `, ${name}` : ''}`
})

const todayLabel = computed(() => {
  const iso = data.value?.today
  if (!iso) return ''
  // Parse as a calendar date (no timezone shift).
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y!, m! - 1, d!).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })
})

/** Indian grouping, no decimals when whole. Display only; arithmetic stays on the server. */
function rupees(value: string) {
  const n = Number(value)
  return '₹' + n.toLocaleString('en-IN', { maximumFractionDigits: n % 1 === 0 ? 0 : 2 })
}

const attendance = computed(() => data.value?.attendance ?? null)
const attendanceLeft = computed(() =>
  attendance.value ? attendance.value.sectionsTotal - attendance.value.sectionsMarked : 0,
)
const presentRate = computed(() => {
  const a = attendance.value
  if (!a) return null
  const counted = a.present + a.absent + a.other
  return counted ? Math.round((a.present / counted) * 100) : null
})

const fees = computed(() => data.value?.fees ?? null)

const people = computed(() => {
  const s = data.value
  if (!s) return []
  const rows: { label: string; value: number; note?: string; icon: typeof Users; to?: string }[] = []
  if (s.students) rows.push({ label: 'Students', value: s.students.total, note: `${s.students.active} active`, icon: Users, to: '/app/students' })
  if (s.staff) rows.push({ label: 'Staff', value: s.staff.total, icon: UserCog, to: '/app/staff' })
  if (s.sections) rows.push({ label: 'Sections', value: s.sections.total, note: s.session ? `Session ${s.session.name}` : undefined, icon: LayoutGrid })
  return rows
})

const isEmpty = computed(() => data.value?.students?.total === 0)

function ago(iso: string) {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return `${days} days ago`
}
</script>

<template>
  <div class="dash">
    <div class="dash-head">
      <div>
        <p class="dash-meta">{{ todayLabel || primaryRoleLabel }}</p>
        <h1>{{ greeting }}</h1>
      </div>
      <RouterLink v-if="can('student.write')" class="dash-btn" to="/app/students?new=1">
        <Plus :size="17" /> Add student
      </RouterLink>
    </div>

    <div v-if="user?.mfaEnrolmentRequired" class="callout">
      <ShieldAlert :size="20" />
      <div>
        <strong>Turn on two-step sign-in</strong>
        <p>Your account can open every student record. A password alone shouldn’t be enough.</p>
      </div>
      <RouterLink to="/app/security">Set it up <ArrowRight :size="15" /></RouterLink>
    </div>

    <LoadingPanel v-if="isPending" label="Loading today…" />
    <ErrorPanel v-else-if="isError" :error="error" @retry="refetch" />

    <template v-else-if="data">
      <div v-if="isEmpty" class="empty">
        <Users :size="34" />
        <h3>Add your students to get started</h3>
        <p>Import a spreadsheet or add them one by one. Today’s attendance and fees appear here once they’re in.</p>
        <div class="empty-actions">
          <RouterLink v-if="can('student.import')" class="dash-btn" to="/app/students/import">Import a spreadsheet</RouterLink>
          <RouterLink v-if="can('student.write')" class="dash-btn dash-btn--ghost" to="/app/students?new=1">Add one student</RouterLink>
        </div>
      </div>

      <section v-else class="today" aria-label="Today">
        <!-- Attendance -->
        <article v-if="attendance" class="tile tile--leaf">
          <div class="tile-head">
            <span class="tile-icon"><CalendarCheck2 :size="20" /></span>
            <h2>Attendance</h2>
          </div>
          <template v-if="attendance.sectionsMarked === 0">
            <p class="big">Not marked yet</p>
            <p class="sub">{{ attendance.sectionsTotal }} {{ attendance.sectionsTotal === 1 ? 'class is' : 'classes are' }} waiting for today’s register.</p>
          </template>
          <template v-else>
            <p class="big">{{ presentRate ?? 0 }}% present</p>
            <p class="sub">
              {{ attendance.present }} present, {{ attendance.absent }} absent<template v-if="attendance.other">, {{ attendance.other }} on leave or excused</template>.
            </p>
            <div class="meter" role="img" :aria-label="`${attendance.sectionsMarked} of ${attendance.sectionsTotal} classes marked`">
              <span :style="{ width: (attendance.sectionsMarked / Math.max(attendance.sectionsTotal, 1)) * 100 + '%' }" />
            </div>
            <p class="sub">
              {{ attendance.sectionsMarked }} of {{ attendance.sectionsTotal }} classes marked<template v-if="attendanceLeft">, {{ attendanceLeft }} to go</template>
            </p>
          </template>
          <RouterLink v-if="can('attendance.mark')" class="tile-action" to="/app/attendance">Mark attendance <ArrowRight :size="16" /></RouterLink>
          <RouterLink v-else class="tile-action" to="/app/attendance/report">See the report <ArrowRight :size="16" /></RouterLink>
        </article>

        <!-- Fees -->
        <article v-if="fees" class="tile tile--saffron">
          <div class="tile-head">
            <span class="tile-icon"><IndianRupee :size="20" /></span>
            <h2>Fees</h2>
          </div>
          <p class="big">{{ rupees(fees.collectedToday) }}</p>
          <p class="sub">collected today from {{ fees.paymentsToday }} {{ fees.paymentsToday === 1 ? 'payment' : 'payments' }}</p>
          <dl class="pair">
            <div><dt>Still due</dt><dd>{{ rupees(fees.outstanding) }}</dd></div>
            <div><dt>Overdue students</dt><dd :class="{ alert: fees.overdueStudents > 0 }">{{ fees.overdueStudents }}</dd></div>
          </dl>
          <RouterLink class="tile-action" to="/app/fees">
            {{ can('fee.collect') ? 'Collect a fee' : 'Open fees' }} <ArrowRight :size="16" />
          </RouterLink>
        </article>

        <!-- Notices -->
        <article v-if="canReadNotices" class="tile tile--indigo">
          <div class="tile-head">
            <span class="tile-icon"><Megaphone :size="20" /></span>
            <h2>Notices</h2>
          </div>
          <ul v-if="latest?.data?.length" class="notice-list">
            <li v-for="n in latest.data" :key="n.id">
              <RouterLink to="/app/notices">
                <span class="notice-title"><i v-if="!n.read" class="unread" aria-label="Unread" />{{ n.title }}</span>
                <small>{{ ago(n.publishAt) }}</small>
              </RouterLink>
            </li>
          </ul>
          <p v-else class="sub">No notices published yet.</p>
          <RouterLink class="tile-action" to="/app/notices">
            {{ can('notice.write') ? 'Write a notice' : 'All notices' }} <ArrowRight :size="16" />
          </RouterLink>
        </article>
      </section>

      <section v-if="people.length" class="people" aria-label="School at a glance">
        <component
          :is="p.to ? RouterLink : 'div'"
          v-for="p in people"
          :key="p.label"
          :to="p.to"
          class="person"
        >
          <component :is="p.icon" :size="18" />
          <span class="person-value">{{ p.value }}</span>
          <span class="person-label">{{ p.label }}<small v-if="p.note">{{ p.note }}</small></span>
        </component>
      </section>
    </template>
  </div>
</template>

<style scoped>
.dash { display: grid; gap: 22px; }
.dash h1, .dash h2, .dash h3 { font-family: var(--font-head); margin: 0; color: var(--ink); }

.dash-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.dash-meta { margin: 0 0 4px; color: var(--slate); font-size: 0.95rem; }
.dash-head h1 { font-size: clamp(1.7rem, 3vw, 2.3rem); font-weight: 800; line-height: 1.1; }

.dash-btn {
  display: inline-flex; align-items: center; gap: 7px;
  background: var(--indigo); color: #fff; text-decoration: none;
  font-weight: 600; padding: 11px 18px; border-radius: 999px; border: 2px solid var(--indigo);
}
.dash-btn:hover { background: var(--indigo-dark); }
.dash-btn--ghost { background: transparent; color: var(--indigo); border-color: #c9cfee; }
.dash-btn--ghost:hover { background: var(--indigo-50); }

.callout {
  display: flex; gap: 14px; align-items: center; padding: 16px 18px; border-radius: 18px;
  background: var(--saffron-50); color: var(--saffron-ink);
}
.callout > svg { flex: none; }
.callout strong { display: block; margin-bottom: 2px; color: var(--ink); }
.callout p { margin: 0; font-size: 0.9rem; color: #5b4630; }
.callout a {
  margin-left: auto; flex: none; display: inline-flex; align-items: center; gap: 6px;
  padding: 9px 16px; border-radius: 999px; font-weight: 600; text-decoration: none;
  background: var(--saffron); color: var(--ink);
}

/* ------------------------------------------------------------- today tiles */
.today { display: grid; grid-template-columns: repeat(auto-fit, minmax(270px, 1fr)); gap: 18px; }
.tile {
  background: #fff; border-radius: 24px; padding: 22px; display: flex; flex-direction: column;
  border: 1px solid var(--line); min-height: 250px;
}
.tile-head { display: flex; align-items: center; gap: 10px; margin-bottom: 16px; }
.tile-head h2 { font-size: 1.15rem; font-weight: 700; }
.tile-icon { width: 38px; height: 38px; border-radius: 12px; display: grid; place-items: center; }
.tile--leaf .tile-icon { background: var(--leaf-50); color: var(--leaf); }
.tile--saffron .tile-icon { background: var(--saffron-50); color: var(--saffron-ink); }
.tile--indigo .tile-icon { background: var(--indigo-50); color: var(--indigo); }

.big { font-family: var(--font-head); font-size: 2rem; font-weight: 800; line-height: 1.05; margin: 0; color: var(--ink); }
.sub { margin: 6px 0 0; color: var(--slate); font-size: 0.92rem; line-height: 1.5; }

.meter { height: 10px; border-radius: 999px; background: var(--leaf-50); margin-top: 16px; overflow: hidden; }
.meter span { display: block; height: 100%; background: var(--leaf); border-radius: 999px; }

.pair { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 18px 0 0; }
.pair div { background: var(--snow); border-radius: 14px; padding: 10px 12px; }
.pair dt { font-size: 0.8rem; color: var(--slate); }
.pair dd { margin: 2px 0 0; font-weight: 700; font-size: 1.1rem; color: var(--ink); }
.pair dd.alert { color: var(--rose); }

.notice-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.notice-list a {
  display: flex; justify-content: space-between; gap: 10px; align-items: baseline;
  padding: 9px 10px; margin: 0 -10px; border-radius: 12px; text-decoration: none; color: var(--ink);
}
.notice-list a:hover { background: var(--snow); }
.notice-title { font-weight: 600; font-size: 0.95rem; display: flex; align-items: center; gap: 8px; }
.notice-list small { color: var(--slate); white-space: nowrap; font-size: 0.8rem; }
.unread { width: 8px; height: 8px; border-radius: 50%; background: var(--saffron); flex: none; }

.tile-action {
  margin-top: auto; padding-top: 18px; align-self: flex-start;
  display: inline-flex; align-items: center; gap: 6px;
  color: var(--indigo); font-weight: 700; text-decoration: none;
}
.tile-action:hover { text-decoration: underline; text-underline-offset: 4px; }

/* -------------------------------------------------------------- people */
.people { display: flex; flex-wrap: wrap; gap: 12px; }
.person {
  display: inline-flex; align-items: center; gap: 10px; padding: 12px 18px;
  background: #fff; border: 1px solid var(--line); border-radius: 999px;
  color: var(--slate); text-decoration: none;
}
a.person:hover { border-color: #c9cfee; }
.person-value { font-family: var(--font-head); font-weight: 800; font-size: 1.25rem; color: var(--ink); }
.person-label { font-weight: 600; color: var(--ink); font-size: 0.92rem; }
.person-label small { color: var(--slate); font-weight: 400; margin-left: 6px; }

.empty {
  display: grid; justify-items: center; gap: 10px; padding: 48px 24px; text-align: center;
  border-radius: 24px; background: #fff; border: 2px dashed #c9cfee;
}
.empty svg { color: var(--indigo); }
.empty p { margin: 0; max-width: 46ch; color: var(--slate); line-height: 1.55; }
.empty-actions { display: flex; gap: 10px; flex-wrap: wrap; justify-content: center; margin-top: 8px; }

.dash a:focus-visible { outline: 3px solid var(--saffron); outline-offset: 3px; }
</style>
