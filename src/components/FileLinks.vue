<script setup lang="ts">
import { FileText, Image as ImageIcon } from 'lucide-vue-next'
import { fileUrl } from '../api/client'
import type { Attachment } from '../api/types'

defineProps<{ files: Attachment[] }>()
const size = (bytes: number) => (bytes < 1_048_576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1_048_576).toFixed(1)} MB`)
</script>

<template>
  <p v-if="files.length" class="files">
    <a v-for="f in files" :key="f.id" :href="fileUrl(f.id)" target="_blank" rel="noopener">
      <component :is="f.type === 'application/pdf' ? FileText : ImageIcon" :size="16" /> {{ f.name }} <small>{{ size(f.size) }}</small>
    </a>
  </p>
</template>

<style scoped>
.files { display: flex; flex-wrap: wrap; gap: 8px; margin: 10px 0 0; }
a { display: inline-flex; align-items: center; gap: 7px; max-width: 100%; padding: 8px 13px; border: 1px solid #c9cfee; border-radius: 999px; color: var(--indigo); font-size: 0.9rem; font-weight: 600; text-decoration: none; overflow-wrap: anywhere; }
a:hover { background: var(--indigo-50); }
small { color: var(--slate); font-weight: 400; white-space: nowrap; }
</style>
