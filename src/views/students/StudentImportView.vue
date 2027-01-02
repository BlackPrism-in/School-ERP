<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { useQueryClient } from '@tanstack/vue-query'
import { ArrowLeft } from 'lucide-vue-next'
import { onboarding } from '../../api/endpoints'
import { FIELDS, toStudents } from '../../lib/student-import'
import ImportSheet from '../../components/ImportSheet.vue'

const queryClient = useQueryClient()
const refresh = () => {
  void queryClient.invalidateQueries({ queryKey: ['students'] })
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] })
}
</script>

<template>
  <RouterLink to="/app/students" class="ui-back"><ArrowLeft :size="16" /> All students</RouterLink>

  <div class="ui-head">
    <div>
      <h1>Import students</h1>
      <p>Bring in your list from Excel. Nothing is saved until the whole file has been checked.</p>
    </div>
  </div>

  <ImportSheet row="student" template="Students to import" :fields="FIELDS" :read="toStudents" :send="onboarding.importStudents" @imported="refresh">
    <template #done="{ again }">
      <p class="ui-note">They are on the student list now, with their class and parent.</p>
      <div class="ui-actions">
        <button type="button" class="ui-btn ui-btn--quiet" @click="again">Import another file</button>
        <RouterLink class="ui-btn" to="/app/students">See the students</RouterLink>
      </div>
    </template>
  </ImportSheet>
</template>
