<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { ArrowRight, Check } from 'lucide-vue-next'
import type { ClassToday, MarksToEnter } from '../api/types'

/** A teacher's working list: every class they teach, then every paper still short of marks. */
defineProps<{ classes: ClassToday[]; marks: MarksToEnter[]; holiday: string | null }>()

const done = (c: ClassToday) => c.students > 0 && c.marked >= c.students
</script>

<template>
  <section class="work" aria-labelledby="my-classes">
    <h2 id="my-classes">My classes</h2>
    <p v-if="holiday" class="note">Today is a holiday: {{ holiday }}. No register to mark.</p>
    <p v-if="!classes.length" class="note">You have no classes yet. Ask the school office to assign you.</p>
    <ul v-else>
      <li v-for="c in classes" :key="c.sectionId">
        <div>
          <strong>{{ c.className }} {{ c.sectionName }}<span v-if="c.cover" class="ui-chip ui-chip--warn">Cover today</span></strong>
          <small v-if="!c.students">No students enrolled</small>
          <small v-else-if="!c.marked">{{ c.students }} {{ c.students === 1 ? 'student' : 'students' }}</small>
          <small v-else>{{ c.present }} present, {{ c.absent }} absent, of {{ c.students }}</small>
        </div>
        <span v-if="done(c)" class="done"><Check :size="16" /> Marked</span>
        <RouterLink
          v-if="c.students && !holiday"
          :class="['go', { quiet: done(c) }]"
          :to="{ path: '/app/attendance', query: { section: c.sectionId } }"
          :aria-label="`${done(c) ? 'Open register' : 'Mark register'} for ${c.className} ${c.sectionName}`"
        >
          {{ done(c) ? 'Open' : c.marked ? 'Finish register' : 'Mark register' }}
        </RouterLink>
      </li>
    </ul>
  </section>

  <section v-if="marks.length" class="work" aria-labelledby="my-marks">
    <h2 id="my-marks">Marks to enter</h2>
    <ul>
      <li v-for="m in marks" :key="`${m.examId}-${m.subjectName}-${m.className}-${m.sectionName}`">
        <div>
          <strong>{{ m.subjectName }}, {{ m.className }} {{ m.sectionName }}</strong>
          <small>{{ m.examName }}. {{ m.left }} {{ m.left === 1 ? 'student' : 'students' }} left</small>
        </div>
        <RouterLink class="go" :to="`/app/exams/${m.examId}`" :aria-label="`Enter ${m.subjectName} marks for ${m.className} ${m.sectionName}`">
          Enter marks <ArrowRight :size="15" />
        </RouterLink>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.work { background: #fff; border: 1px solid var(--line); border-radius: 24px; padding: 22px; }
h2 { font-family: var(--font-head); font-size: 1.15rem; margin: 0 0 8px; color: var(--ink); }
.note { margin: 0 0 6px; color: var(--slate); }
ul { list-style: none; margin: 0; padding: 0; }
li { display: flex; align-items: center; gap: 14px; padding: 14px 0; border-top: 1px solid var(--line); }
li:first-child { border-top: 0; }
li > div { flex: 1; min-width: 0; }
strong { display: block; color: var(--ink); }
.ui-chip { margin-left: 8px; }
small { color: var(--slate); font-size: 0.88rem; }
.done { display: inline-flex; align-items: center; gap: 5px; color: #166534; font-weight: 600; font-size: 0.9rem; }
.go {
  display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; text-decoration: none;
  padding: 10px 16px; border-radius: 999px; font-weight: 600; background: var(--indigo); color: #fff;
}
.go.quiet { background: var(--indigo-50); color: var(--indigo); }
.go:focus-visible { outline: 3px solid var(--saffron); outline-offset: 3px; }
@media (max-width: 480px) { .done { display: none; } }
</style>
