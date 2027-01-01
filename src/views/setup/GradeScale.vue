<script setup lang="ts">
import { ref, watch } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Award, Trash2 } from 'lucide-vue-next'
import { school } from '../../api/endpoints'
import { GRADE_SCALES } from '../../lib/exams'
import { problemText } from '../../lib/format'
import LoadingPanel from '../../components/LoadingPanel.vue'

const queryClient = useQueryClient()
const scale = useQuery({ queryKey: ['school', 'grades'], queryFn: school.grades, retry: false })
const rows = ref<{ grade: string; from: number }[]>([])
const saved = ref(false)
watch(() => scale.data.value, (s) => { if (s) rows.value = s.data.map((g) => ({ ...g })) }, { immediate: true })

const start = (name: string) => {
  rows.value = GRADE_SCALES[name]!.map(([grade, from]) => ({ grade, from }))
  saved.value = false
}
const save = useMutation({
  mutationFn: () => school.saveGrades(rows.value.map((r) => ({ grade: r.grade.trim(), from: Number(r.from) }))),
  onSuccess: (fresh) => { queryClient.setQueryData(['school', 'grades'], fresh); saved.value = true },
})
</script>

<template>
  <article v-if="!scale.isError.value" class="panel">
    <div class="panel-head">
      <div><h3 class="title"><Award :size="16" /> Grades</h3><p>Used on report cards. A new scale applies to results you publish after the change.</p></div>
    </div>
    <LoadingPanel v-if="scale.isPending.value" :rows="3" />
    <form v-else @submit.prevent="save.mutate()" @input="saved = false">
      <div class="presets">
        <span>Start from</span>
        <button v-for="(_, name) in GRADE_SCALES" :key="name" type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="start(name)">{{ name }}</button>
      </div>
      <ul>
        <li v-for="(r, i) in rows" :key="i">
          <input v-model="r.grade" :aria-label="`Grade ${i + 1}`" required maxlength="10" />
          <span>from</span>
          <input v-model="r.from" :aria-label="`Grade ${i + 1} starts at, percent`" type="number" min="0" max="100" step="0.01" required />
          <span>%</span>
          <button type="button" class="remove" :aria-label="`Remove grade ${r.grade}`" @click="rows.splice(i, 1); saved = false"><Trash2 :size="15" /></button>
        </li>
      </ul>
      <p v-if="save.isError.value" class="ui-problem" role="alert">{{ problemText(save.error.value) }}</p>
      <p v-if="saved" class="ui-done" role="status">Grades saved.</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" @click="rows.push({ grade: '', from: 0 })">Add a grade</button>
        <button class="ui-btn ui-btn--small" :disabled="rows.length < 2 || save.isPending.value">Save grades</button>
      </div>
    </form>
  </article>
</template>

<style scoped>
.title { display: flex; align-items: center; gap: 8px; }
.presets { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; font-size: 0.88rem; }
ul { list-style: none; margin: 0 0 12px; padding: 0; display: grid; gap: 6px; }
li { display: flex; align-items: center; gap: 8px; font-size: 0.9rem; }
li input { width: 84px; padding: 8px 10px; border: 1px solid #c3cada; border-radius: 9px; background: #fff; font: inherit; }
.remove { display: grid; place-items: center; width: 32px; height: 32px; margin-left: auto; border: 1px solid var(--line); border-radius: 8px; background: none; color: #b91c1c; cursor: pointer; }
</style>
