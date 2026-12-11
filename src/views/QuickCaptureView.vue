<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { CalendarDays, CornerDownLeft, Hash, X } from 'lucide-vue-next'
import { minuteText, spokenDay } from '@/core/clock'
import { readDraft } from '@/core/parse'
import { dismissCurrentWindow, onVaultChanged, onWindowFocus } from '@/services/bridge'
import { useTodoStore } from '@/store/todo'

const store = useTodoStore()
const value = ref('')
const input = ref<HTMLInputElement | null>(null)
const draft = computed(() => readDraft(value.value))
let stopFocus: (() => void) | null = null
let stopVault: (() => void) | null = null

function focusInput() {
  void nextTick(() => input.value?.focus({ preventScroll: true }))
}

function cancel() {
  if (!store.prefs.draftRecovery) value.value = ''
  void dismissCurrentWindow()
}

async function submit(keepOpen = false) {
  // 「现在要做什么？」问的就是今天，没写日期就落到今天，写完立刻能在今天里看到。
  const task = store.add(value.value, 'capture', store.todayKey)
  if (!task) return
  value.value = ''
  await store.persistNow()
  if (!keepOpen) await dismissCurrentWindow()
  else await nextTick(() => input.value?.focus())
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') cancel()
  if (event.key === 'Enter' && !event.isComposing) {
    event.preventDefault()
    void submit(event.shiftKey)
  }
}

onMounted(async () => {
  focusInput()
  stopFocus = await onWindowFocus((focused) => {
    if (focused) focusInput()
  })
  stopVault = await onVaultChanged(focusInput)
})

onUnmounted(() => {
  stopFocus?.()
  stopVault?.()
})
</script>

<template>
  <div class="capture-stage">
    <div class="capture-card">
      <div class="capture-card__top" data-tauri-drag-region>
        <span>册 · 快速记录</span>
        <button type="button" aria-label="关闭" @click="cancel"><X :size="14" /></button>
      </div>
      <div class="capture-input">
        <span class="capture-check"></span>
        <input
          ref="input"
          v-model="value"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="现在要做什么？"
          aria-label="现在要做什么"
          @keydown="onKeydown"
        />
        <button type="button" :disabled="!draft.text" @click="submit(false)"><CornerDownLeft :size="15" />记录</button>
      </div>
      <div class="capture-meta">
        <span v-if="draft.day"><CalendarDays :size="12" />{{ spokenDay(draft.day) }}</span>
        <span v-for="label in draft.labels" :key="label"><Hash :size="12" />{{ label }}</span>
        <span v-if="draft.weight" class="priority">{{ '!'.repeat(draft.weight) }} 优先</span>
        <span v-if="draft.minute !== null">{{ minuteText(draft.minute) }}</span>
        <span v-if="!draft.day && !draft.labels.length && !draft.weight && draft.minute === null">“明天”、“15:00”、#标签 或 !优先级</span>
        <kbd>Enter 记录 · Shift+Enter 继续 · Esc 关闭</kbd>
      </div>
    </div>
  </div>
</template>
