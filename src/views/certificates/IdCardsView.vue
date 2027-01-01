<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { ArrowLeft, Printer } from 'lucide-vue-next'
import { fileUrl } from '../../api/client'
import { certificates, school } from '../../api/endpoints'
import { longDay } from '../../lib/certificates'
import { plural } from '../../lib/format'
import ErrorPanel from '../../components/ErrorPanel.vue'
import LoadingPanel from '../../components/LoadingPanel.vue'

/** ID cards at their real size (54 by 86 mm), nine to an A4 page, to cut out and laminate. */
const route = useRoute()
const studentId = computed(() => String(route.query.student ?? ''))
const sectionId = ref('')
const show = ref({ blood: true, address: false })

const sections = useQuery({ queryKey: ['school', 'sections'], queryFn: () => school.sections(), enabled: computed(() => !studentId.value) })
const { data, isFetching, isError, error, refetch } = useQuery({
  queryKey: computed(() => ['students', 'id-cards', studentId.value || sectionId.value]),
  queryFn: () => certificates.idCards(studentId.value ? { studentId: studentId.value } : { sectionId: sectionId.value }),
  enabled: computed(() => Boolean(studentId.value || sectionId.value)),
})
const cards = computed(() => data.value?.data ?? [])
const pages = computed(() => Array.from({ length: Math.ceil(cards.value.length / 9) }, (_, i) => cards.value.slice(i * 9, i * 9 + 9)))
const bare = computed(() => cards.value.filter((c) => !c.photoId).length)
const print = () => window.print()
</script>

<template>
  <main class="desk">
    <div class="tools">
      <RouterLink :to="studentId ? `/app/students/${studentId}` : '/app/certificates'" class="ui-back"><ArrowLeft :size="16" /> {{ studentId ? 'Back to the student' : 'Certificates' }}</RouterLink>
      <div class="ui-head">
        <div><h1>ID cards</h1><p>{{ cards.length ? `${plural(cards.length, 'card')} to print, nine to a page.` : 'Choose a class to print its cards.' }}</p></div>
        <button type="button" class="ui-btn" :disabled="!cards.length" @click="print"><Printer :size="17" /> Print or save as PDF</button>
      </div>
      <div class="choose">
        <label v-if="!studentId" class="ui-field">Class
          <select v-model="sectionId">
            <option value="" disabled>Choose a class</option>
            <option v-for="s in sections.data.value?.data ?? []" :key="s.id" :value="s.id">{{ s.className }} {{ s.name }}</option>
          </select>
        </label>
        <label class="ui-check"><input v-model="show.blood" type="checkbox" /> Blood group</label>
        <label class="ui-check"><input v-model="show.address" type="checkbox" /> Home address</label>
      </div>
      <p v-if="bare" class="ui-note hint">{{ plural(bare, 'student has', 'students have') }} no photo yet. Add it on the student’s page, or paste one on the printed card.</p>
      <LoadingPanel v-if="isFetching && !data" :rows="4" label="Getting the cards ready…" />
      <ErrorPanel v-else-if="isError" :error="error" context="Could not prepare the cards" @retry="refetch" />
      <p v-else-if="data && !cards.length" class="ui-card ui-note">Nobody to print a card for.</p>
    </div>

    <div v-if="data && cards.length" class="scroll" tabindex="0" role="region" aria-label="ID cards">
      <div v-for="(page, n) in pages" :key="n" class="page">
        <article v-for="c in page" :key="c.id" class="card" :aria-label="c.name">
          <p class="school">{{ data.school.name }}</p>
          <img v-if="c.photoId" :src="fileUrl(c.photoId)" :alt="`Photo of ${c.name}`" />
          <span v-else class="blank">Photo</span>
          <h2>{{ c.name }}</h2>
          <p class="class">{{ c.className }} {{ c.sectionName }}<template v-if="c.rollNo">, roll {{ c.rollNo }}</template></p>
          <dl>
            <div><dt>Admission</dt><dd>{{ c.admissionNo }}</dd></div>
            <div v-if="c.dateOfBirth"><dt>Born</dt><dd>{{ longDay(c.dateOfBirth) }}</dd></div>
            <div v-if="show.blood && c.bloodGroup"><dt>Blood</dt><dd>{{ c.bloodGroup }}</dd></div>
            <div v-if="c.parentName"><dt>Parent</dt><dd>{{ c.parentName }}</dd></div>
            <div v-if="c.parentPhone"><dt>Phone</dt><dd>{{ c.parentPhone }}</dd></div>
            <div v-if="show.address && c.address"><dt>Home</dt><dd class="home">{{ c.address }}</dd></div>
          </dl>
          <p class="foot"><span>Valid {{ c.sessionName }}</span><span class="sign">Principal</span></p>
          <p v-if="data.school.address || data.school.phone" class="found">{{ [data.school.address, data.school.phone].filter(Boolean).join(', ') }}</p>
        </article>
      </div>
    </div>
  </main>
</template>

<style scoped>
.desk { min-height: 100vh; padding: 24px 18px 60px; background: #e9ecf3; }
.tools { max-width: 210mm; margin: 0 auto 20px; }
.choose { display: flex; flex-wrap: wrap; align-items: end; gap: 12px 20px; }
.choose .ui-field { flex: 0 1 240px; }
.choose .ui-check { min-height: 42px; }
.hint { margin-top: 12px; }
.scroll { overflow-x: auto; display: grid; gap: 18px; justify-content: safe center; }
.page { display: grid; grid-template-columns: repeat(3, 54mm); grid-auto-rows: 86mm; gap: 4mm; align-content: start; padding: 10mm 20mm; background: #fff; }

.card { display: flex; flex-direction: column; align-items: center; width: 54mm; height: 86mm; overflow: hidden; border: 0.25mm solid #a9afc4; border-radius: 3mm; background: #fff; color: #171a2b; font: 400 7.5pt/1.3 var(--font-body); text-align: center; break-inside: avoid; }
.card p { margin: 0; }
.school { display: grid; place-items: center; width: 100%; min-height: 11mm; max-height: 11mm; padding: 1mm 2.5mm; overflow: hidden; background: var(--indigo); color: #fff; font: 700 9pt/1.15 var(--font-head); print-color-adjust: exact; -webkit-print-color-adjust: exact; }
img, .blank { flex: none; width: 20mm; height: 25mm; margin: 2mm 0 1.2mm; border-radius: 1.5mm; object-fit: cover; }
.blank { display: grid; place-items: center; border: 0.25mm dashed #6b7186; color: #4b5166; }
h2 { max-width: 50mm; margin: 0; max-height: 2.3em; overflow: hidden; font: 700 10pt/1.15 var(--font-head); overflow-wrap: anywhere; }
.class { font-weight: 600; color: var(--indigo); }
dl { width: 100%; margin: 1.2mm 0 0; padding: 0 3mm; text-align: left; }
dl > div { display: flex; gap: 1.5mm; }
dt { flex: 0 0 13mm; color: #4b5166; }
dd { margin: 0; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.home { white-space: normal; max-height: 2.6em; }
.foot { display: flex; align-items: flex-end; justify-content: space-between; width: 100%; margin-top: auto !important; padding: 0 3mm 1mm; font-size: 7pt; }
.sign { min-width: 17mm; padding-top: 0.5mm; border-top: 0.2mm solid #171a2b; }
.found { width: 100%; padding: 0.8mm 2mm; background: var(--indigo-50); font-size: 6.5pt; line-height: 1.25; max-height: 6.2mm; overflow: hidden; print-color-adjust: exact; -webkit-print-color-adjust: exact; }

@page cards { size: A4; margin: 8mm; }
@media print {
  .tools { display: none; }
  .desk { min-height: 0; padding: 0; background: none; }
  .scroll { display: block; overflow: visible; }
  .page { page: cards; justify-content: center; padding: 0; break-after: page; }
  .page:last-child { break-after: auto; }
}
</style>
