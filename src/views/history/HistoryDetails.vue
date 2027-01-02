<script setup lang="ts">
import { useQuery } from '@tanstack/vue-query'
import { history } from '../../api/endpoints'
import ErrorPanel from '../../components/ErrorPanel.vue'
import type { HistoryFilters, HistorySave } from '../../api/types'

/** One save, record by record. The past does not change, so it is fetched once. */
const props = defineProps<{ save: HistorySave; filters: HistoryFilters }>()
const detail = useQuery({
  queryKey: ['history', 'save', props.save.at, props.save.byId, props.filters],
  queryFn: () => history.save(props.save, props.filters),
  staleTime: Infinity,
})
</script>

<template>
  <div class="detail">
    <p v-if="detail.isPending.value" class="ui-note" role="status">Loading the details…</p>
    <ErrorPanel v-else-if="detail.isError.value" :error="detail.error.value" @retry="detail.refetch()" />
    <template v-else-if="detail.data.value">
      <div v-for="r in detail.data.value.data" :key="r.id" class="record">
        <p v-if="detail.data.value.total > 1" class="name"><strong>{{ r.text }}</strong><template v-if="r.about">{{ r.about }}</template></p>
        <dl v-if="r.changes.length">
          <div v-for="c in r.changes" :key="c.label">
            <dt>{{ c.label }}</dt>
            <dd v-if="c.hidden">Private, so not shown here</dd>
            <dd v-else-if="r.verb === 'update'"><span :class="c.before ? 'was' : 'none'"><span class="sr-only">Before: </span>{{ c.before ?? 'Empty' }}</span> <span aria-hidden="true">to</span> <span class="now"><span class="sr-only">After: </span>{{ c.after ?? 'Empty' }}</span></dd>
            <dd v-else>{{ c.after ?? c.before }}</dd>
          </div>
        </dl>
      </div>
      <p v-if="detail.data.value.total > detail.data.value.data.length" class="ui-note">Showing the first {{ detail.data.value.data.length }} of {{ detail.data.value.total }}.</p>
    </template>
  </div>
</template>

<style scoped>
.detail { margin: 12px 0 0 90px; padding: 4px 16px; border-radius: 14px; background: var(--indigo-50); }
.record { padding: 11px 0; }
.record + .record { border-top: 1px solid var(--line); }
.name { margin: 0; color: var(--ink); font-size: 0.93rem; line-height: 1.5; overflow-wrap: anywhere; }
.name strong { margin-right: 8px; }
dl { margin: 5px 0 0; display: grid; gap: 3px; }
dl > div { display: grid; grid-template-columns: minmax(110px, 200px) minmax(0, 1fr); gap: 2px 14px; font-size: 0.92rem; line-height: 1.5; }
dt { color: var(--slate); }
dd { margin: 0; color: var(--ink); overflow-wrap: anywhere; white-space: pre-line; }
.none { color: var(--slate); }
.was { color: var(--slate); text-decoration: line-through; }
.now { font-weight: 600; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.ui-note { margin: 10px 0; }
@media (max-width: 600px) { .detail { margin-left: 0; } dl > div { grid-template-columns: minmax(0, 1fr); } }
</style>
