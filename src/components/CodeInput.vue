<script setup lang="ts">
import { nextTick, ref } from 'vue'

/**
 * A 6-digit code shown as six boxes. Underneath is one ordinary input, so
 * pasting, phone autofill, backspace and screen readers all work as usual.
 */
defineProps<{ label: string; busy?: boolean; invalid?: boolean }>()
const emit = defineEmits<{ complete: [] }>()
const code = defineModel<string>({ required: true })

const LENGTH = 6
const input = ref<HTMLInputElement | null>(null)
const focused = ref(false)

async function onInput(event: Event) {
  const el = event.target as HTMLInputElement
  const digits = el.value.replace(/\D/g, '').slice(0, LENGTH)
  const isNew = digits !== code.value
  el.value = digits
  code.value = digits
  if (isNew && digits.length === LENGTH) {
    await nextTick()
    emit('complete')
  }
}

/** The boxes fill left to right, so typing always continues at the end. */
function caretToEnd() {
  const el = input.value
  if (el && el.selectionStart === el.selectionEnd) el.setSelectionRange(el.value.length, el.value.length)
}

defineExpose({ focus: () => input.value?.focus() })
</script>

<template>
  <div class="code-input" :class="{ invalid }">
    <input
      ref="input"
      :value="code"
      :aria-label="label"
      :aria-invalid="invalid || undefined"
      :readonly="busy"
      type="text"
      inputmode="numeric"
      autocomplete="one-time-code"
      required
      @input="onInput"
      @focus="focused = true"
      @blur="focused = false"
      @click="caretToEnd"
    />
    <span
      v-for="i in LENGTH"
      :key="i"
      class="box"
      :class="{ filled: code.length >= i, active: focused && Math.min(code.length, LENGTH - 1) === i - 1 }"
      aria-hidden="true"
    >{{ code[i - 1] }}</span>
  </div>
</template>

<style scoped>
.code-input { position: relative; display: grid; grid-template-columns: repeat(6, 1fr); gap: 10px; }
.code-input input {
  position: absolute;
  inset: 0;
  z-index: 1;
  width: 100%;
  padding: 0;
  border: 0;
  outline: 0;
  background: none;
  color: transparent;
  caret-color: transparent;
  font-size: 16px;
  cursor: text;
}
.code-input input::selection { background: transparent; }
/* Chrome paints autofilled inputs; keep the boxes visible through it. */
.code-input input:autofill { -webkit-text-fill-color: transparent; transition: background-color 99999s; }
.box {
  display: grid;
  place-items: center;
  height: 58px;
  border: 1.5px solid #c9ccda;
  border-radius: 10px;
  background: #fff;
  color: #1f2766;
  font: 700 24px var(--font-head);
  font-variant-numeric: tabular-nums;
}
.box.filled { border-color: #2e3a8c; }
.invalid .box { border-color: #c84856; }
.code-input .box.active { border-color: #2e3a8c; box-shadow: inset 0 0 0 1px #2e3a8c, 0 0 0 4px #2e3a8c33; }
@media (max-width: 420px) { .code-input { gap: 7px; } .box { height: 52px; } }
</style>
