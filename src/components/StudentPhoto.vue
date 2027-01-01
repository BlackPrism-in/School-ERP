<script setup lang="ts">
import { ref } from 'vue'
import { useMutation, useQueryClient } from '@tanstack/vue-query'
import { Camera } from 'lucide-vue-next'
import { fileUrl } from '../api/client'
import { students } from '../api/endpoints'
import { idPhoto } from '../lib/certificates'
import { problemText } from '../lib/format'
import { can } from '../session'

/** The photo on a student's ID card. */
const props = defineProps<{ studentId: string; studentName: string; photoId?: string | null }>()
const queryClient = useQueryClient()
const picker = ref<HTMLInputElement>()
const problem = ref('')

const options = {
  onMutate: () => void (problem.value = ''),
  onSuccess: () => queryClient.invalidateQueries({ queryKey: ['students'] }),
  onError: (e: unknown) => void (problem.value = problemText(e, 'That photo could not be read. Try another one.')),
}
const add = useMutation({ mutationFn: async (file: File) => students.setPhoto(props.studentId, await idPhoto(file)), ...options })
const remove = useMutation({ mutationFn: () => students.removePhoto(props.studentId), ...options })

function picked() {
  const file = picker.value?.files?.[0]
  if (file) add.mutate(file)
  if (picker.value) picker.value.value = ''
}
</script>

<template>
  <div v-if="photoId || can('student.write')" class="photo">
    <img v-if="photoId" :src="fileUrl(photoId)" :alt="`Photo of ${studentName}`" width="96" height="120" />
    <span v-else class="none" aria-hidden="true"><Camera :size="26" /></span>
    <div v-if="can('student.write')">
      <input ref="picker" type="file" accept="image/jpeg,image/png" class="ui-sr" :aria-label="`Photo of ${studentName}`" tabindex="-1" @change="picked" />
      <p class="ui-note">{{ photoId ? 'Printed on the ID card.' : 'For the ID card. Use a photo the family has agreed to.' }}</p>
      <div class="acts">
        <button type="button" class="ui-btn ui-btn--quiet ui-btn--small" :disabled="add.isPending.value" @click="picker?.click()">
          {{ add.isPending.value ? 'Saving…' : photoId ? 'Change photo' : 'Add photo' }}
        </button>
        <button v-if="photoId" type="button" class="ui-btn ui-btn--danger ui-btn--small" :disabled="remove.isPending.value" @click="remove.mutate()">Remove photo</button>
      </div>
      <p v-if="problem" class="ui-problem" role="alert">{{ problem }}</p>
    </div>
  </div>
</template>

<style scoped>
.photo { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 18px; margin-bottom: 18px; }
img, .none { flex: none; width: 96px; height: 120px; border-radius: 14px; object-fit: cover; }
.none { display: grid; place-items: center; border: 1px dashed #a9b1c6; background: #fff; color: var(--slate); }
.acts { display: flex; flex-wrap: wrap; gap: 8px; }
.ui-note { margin-bottom: 8px; }
</style>
