<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMutation, useQuery, useQueryClient } from '@tanstack/vue-query'
import { Plus, X } from 'lucide-vue-next'
import { homework } from '../../api/endpoints'
import { dueLabel, problemText } from '../../lib/format'
import AppDialog from '../../components/AppDialog.vue'
import ErrorPanel from '../../components/ErrorPanel.vue'
import FileLinks from '../../components/FileLinks.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'
import type { Attachment, Homework, HomeworkOption } from '../../api/types'

const MAX_FILES = 3
const MAX_BYTES = 4 * 1024 * 1024
const TYPES = ['image/jpeg', 'image/png', 'application/pdf']

const queryClient = useQueryClient()
const refresh = () => queryClient.invalidateQueries({ queryKey: ['homework'] })

const list = useQuery({ queryKey: ['homework', 'list'], queryFn: () => homework.list() })
const options = useQuery({ queryKey: ['homework', 'options'], queryFn: homework.options })
const pairs = computed(() => options.data.value?.data ?? [])
const today = computed(() => list.data.value?.today ?? '')

const classFilter = ref('')
const classes = computed(() => {
  const seen = new Map<string, string>()
  for (const h of list.data.value?.data ?? []) seen.set(h.sectionId, `${h.className} ${h.sectionName}`)
  return [...seen].map(([id, label]) => ({ id, label }))
})
const rows = computed(() => (list.data.value?.data ?? []).filter((h) => !classFilter.value || h.sectionId === classFilter.value))
// The list arrives newest first; what is still due reads better soonest first.
const groups = computed(() => [
  { title: 'Still due', items: rows.value.filter((h) => h.dueDate >= today.value).reverse() },
  { title: 'Past', items: rows.value.filter((h) => h.dueDate < today.value) },
])

// ------------------------------------------------------------ write, edit

const open = ref(false)
const editing = ref<Homework | null>(null)
const form = ref({ pair: '', title: '', body: '', dueDate: '' })
const kept = ref<Attachment[]>([])
const added = ref<File[]>([])
const formError = ref('')
const notice = ref('')
const pairKey = (o: Pick<HomeworkOption, 'sectionId' | 'subjectId'>) => `${o.sectionId} ${o.subjectId}`

function start(h: Homework | null) {
  editing.value = h
  form.value = h
    ? { pair: pairKey(h), title: h.title, body: h.body, dueDate: h.dueDate }
    : { pair: pairs.value.length === 1 ? pairKey(pairs.value[0]!) : '', title: '', body: '', dueDate: '' }
  kept.value = h ? [...h.files] : []
  added.value = []
  formError.value = ''
  notice.value = ''
  open.value = true
}

function pick(event: Event) {
  const input = event.target as HTMLInputElement
  formError.value = ''
  for (const file of input.files ?? []) {
    if (!TYPES.includes(file.type)) formError.value = `${file.name} is not a JPG, PNG or PDF.`
    else if (file.size > MAX_BYTES) formError.value = `${file.name} is larger than 4 MB.`
    else if (kept.value.length + added.value.length >= MAX_FILES) formError.value = `Homework can have up to ${MAX_FILES} files.`
    else added.value.push(file)
  }
  input.value = ''
}

const save = useMutation({
  mutationFn: async () => {
    const f = form.value
    const text = { title: f.title.trim(), body: f.body.trim(), dueDate: f.dueDate }
    const [sectionId, subjectId] = f.pair.split(' ') as [string, string]
    const id = editing.value
      ? (await homework.update(editing.value.id, text)).id
      : (await homework.create({ sectionId, subjectId, ...text })).id
    const failed: string[] = []
    for (const old of editing.value?.files ?? []) {
      if (!kept.value.some((k) => k.id === old.id)) await homework.detach(old.id).catch(() => failed.push(old.name))
    }
    for (const file of added.value) await homework.attach(id, file).catch(() => failed.push(file.name))
    return failed
  },
  onSuccess: async (failed) => {
    open.value = false
    // The homework itself is saved by now, so sending it again would double it.
    notice.value = failed.length ? `Homework saved, but these files did not go through: ${failed.join(', ')}. Edit it to try again.` : ''
    await refresh()
  },
  onError: (e) => (formError.value = problemText(e)),
})

const removing = ref<Homework | null>(null)
const removeError = ref('')
const remove = useMutation({
  mutationFn: () => homework.remove(removing.value!.id),
  onSuccess: async () => { removing.value = null; await refresh() },
  onError: (e) => (removeError.value = problemText(e)),
})
</script>

<template>
  <div class="ui-head">
    <div>
      <h1>Homework</h1>
      <p>Families see it on their phone as soon as you send it.</p>
    </div>
    <button type="button" class="ui-btn" :disabled="!pairs.length" @click="start(null)"><Plus :size="17" /> Set homework</button>
  </div>

  <p v-if="options.isSuccess.value && !pairs.length" class="ui-card ui-note">No teacher is assigned to a class and subject yet. Assign one under Staff first.</p>
  <p v-if="notice" class="ui-problem" role="alert">{{ notice }}</p>

  <LoadingPanel v-if="list.isPending.value" :rows="4" label="Loading homework…" />
  <ErrorPanel v-else-if="list.isError.value" :error="list.error.value" context="Could not load homework" @retry="list.refetch()" />
  <template v-else>
    <p v-if="classes.length > 1" class="filter">
      <label>Class
        <select v-model="classFilter" class="ui-select">
          <option value="">All classes</option>
          <option v-for="c in classes" :key="c.id" :value="c.id">{{ c.label }}</option>
        </select>
      </label>
    </p>
    <p v-if="!rows.length && pairs.length" class="ui-card ui-note">Nothing set yet.</p>
    <div class="ui-stack">
      <template v-for="g in groups" :key="g.title">
        <section v-if="g.items.length" class="ui-card" :aria-label="g.title">
          <div class="ui-card-head"><h2>{{ g.title }}</h2></div>
          <ul class="ui-rows ui-rows--tall">
            <li v-for="h in g.items" :key="h.id">
              <div>
                <strong>{{ h.title }}</strong>
                <small>{{ h.subjectName }}, {{ h.className }} {{ h.sectionName }}. {{ dueLabel(h.dueDate, today) }}<template v-if="h.createdBy">. Set by {{ h.createdBy }}</template></small>
                <p v-if="h.body" class="body">{{ h.body }}</p>
                <FileLinks :files="h.files" />
              </div>
              <span class="ui-chip" :class="{ 'ui-chip--good': h.studentCount && h.seenCount === h.studentCount }">Seen by {{ h.seenCount }} of {{ h.studentCount }}</span>
              <template v-if="h.canEdit">
                <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :aria-label="`Edit ${h.title}`" @click="start(h)">Edit</button>
                <button type="button" class="ui-btn ui-btn--danger ui-btn--small" :aria-label="`Take down ${h.title}`" @click="removeError = ''; removing = h">Take down</button>
              </template>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </template>

  <AppDialog v-if="open" :title="editing ? 'Edit homework' : 'Set homework'" @close="open = false">
    <form class="ui-form" @submit.prevent="save.mutate()">
      <p v-if="editing" class="ui-note">{{ editing.subjectName }}, {{ editing.className }} {{ editing.sectionName }}</p>
      <label v-else class="ui-field">Class and subject
        <select v-model="form.pair" required>
          <option value="" disabled>Choose…</option>
          <option v-for="o in pairs" :key="pairKey(o)" :value="pairKey(o)">{{ o.className }} {{ o.sectionName }}, {{ o.subjectName }}</option>
        </select>
      </label>
      <label class="ui-field">Due date<input v-model="form.dueDate" type="date" :min="editing ? undefined : today" required /></label>
      <label class="ui-field wide">What to do<input v-model="form.title" required maxlength="200" placeholder="Exercise 4.2, questions 1 to 10" /></label>
      <label class="ui-field wide">Details (optional)<textarea v-model="form.body" maxlength="5000"></textarea></label>
      <div class="wide">
        <ul v-if="kept.length || added.length" class="picked">
          <li v-for="(f, i) in kept" :key="f.id">{{ f.name }} <button type="button" :aria-label="`Remove ${f.name}`" @click="kept.splice(i, 1)"><X :size="16" /></button></li>
          <li v-for="(f, i) in added" :key="`${f.name}-${i}`">{{ f.name }} <button type="button" :aria-label="`Remove ${f.name}`" @click="added.splice(i, 1)"><X :size="16" /></button></li>
        </ul>
        <label v-if="kept.length + added.length < MAX_FILES" class="ui-field">Photo or PDF (optional)
          <input type="file" :accept="TYPES.join(',')" multiple @change="pick" />
          <small>Up to {{ MAX_FILES }} files, 4 MB each.</small>
        </label>
      </div>
      <p v-if="formError" class="ui-problem" role="alert">{{ formError }}</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="open = false">Cancel</button>
        <button class="ui-btn" :disabled="!form.pair || !form.title.trim() || !form.dueDate || save.isPending.value">{{ save.isPending.value ? 'Saving…' : editing ? 'Save changes' : 'Send to families' }}</button>
      </div>
    </form>
  </AppDialog>

  <AppDialog v-if="removing" title="Take down this homework?" @close="removing = null">
    <p class="ui-note">“{{ removing.title }}” disappears from every family’s list.</p>
    <p v-if="removeError" class="ui-problem" role="alert">{{ removeError }}</p>
    <div class="ui-actions">
      <button type="button" class="ui-btn ui-btn--quiet" @click="removing = null">Cancel</button>
      <button type="button" class="ui-btn ui-btn--danger" :disabled="remove.isPending.value" @click="remove.mutate()">Take down</button>
    </div>
  </AppDialog>
</template>

<style scoped>
.filter { margin: 0 0 14px; }
.filter label { display: inline-flex; align-items: center; gap: 10px; color: var(--slate); font-size: 0.92rem; }
.body { margin: 6px 0 0; color: var(--ink); font-size: 0.94rem; line-height: 1.55; white-space: pre-line; overflow-wrap: anywhere; }
.picked { list-style: none; margin: 0 0 10px; padding: 0; font-size: 0.92rem; }
.picked li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 0; overflow-wrap: anywhere; }
.picked button { display: grid; place-items: center; width: 36px; height: 36px; border: 0; border-radius: 50%; background: none; color: #b42318; cursor: pointer; }
</style>
