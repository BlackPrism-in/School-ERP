<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useQuery } from '@tanstack/vue-query'
import { lessonPlans } from '../../api/endpoints'
import { can } from '../../session'
import MyPlansPanel from './MyPlansPanel.vue'
import ReviewPlansPanel from './ReviewPlansPanel.vue'

const route = useRoute()
const router = useRouter()

const office = computed(() => can('staff.write'))
// A principal who also teaches has plans of their own to write.
const mine = useQuery({ queryKey: ['lesson-plans', 'mine', ''], queryFn: () => lessonPlans.mine(), enabled: office })
const both = computed(() => office.value && !!mine.data.value?.data.length)
const TABS = [{ id: 'review', label: 'Teachers’ plans' }, { id: 'mine', label: 'My plans' }]
const tab = computed(() => (!office.value || (both.value && route.query.tab === 'mine') ? 'mine' : 'review'))
</script>

<template>
  <div>
    <div class="ui-head">
      <div>
        <h1>Lesson plans</h1>
        <p>{{ tab === 'review' ? 'Read what each class will learn, and answer the teacher.' : 'Write what each class will learn, and send it to the principal.' }}</p>
      </div>
    </div>
    <div v-if="both" class="ui-tabs" role="group" aria-label="Whose plans">
      <button v-for="t in TABS" :key="t.id" type="button" :aria-pressed="t.id === tab" @click="router.replace({ query: { tab: t.id } })">{{ t.label }}</button>
    </div>
    <ReviewPlansPanel v-if="tab === 'review'" />
    <MyPlansPanel v-else />
  </div>
</template>
