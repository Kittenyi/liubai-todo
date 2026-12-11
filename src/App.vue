<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import MainView from '@/views/MainView.vue'
import FloatingView from '@/views/FloatingView.vue'
import QuickCaptureView from '@/views/QuickCaptureView.vue'
import { onVaultChanged, windowLabel } from '@/services/bridge'
import { useTodoStore } from '@/store/todo'

const store = useTodoStore()
const label = ref(new URLSearchParams(location.search).get('window') ?? 'main')
let stopWatching: (() => void) | null = null

function applyTheme() {
  document.documentElement.dataset.theme = store.prefs.theme
  document.documentElement.style.setProperty('--accent', store.prefs.accentColor)
}

onMounted(async () => {
  label.value = await windowLabel()
  document.documentElement.dataset.window = label.value
  await store.initialize()
  applyTheme()
  stopWatching = await onVaultChanged(() => store.reloadFromDisk())
})

watch(() => [store.prefs.theme, store.prefs.accentColor], applyTheme)
onUnmounted(() => stopWatching?.())
</script>

<template>
  <div v-if="!store.ready" class="app-loading"><span>留</span><p>正在铺开纸张…</p></div>
  <QuickCaptureView v-else-if="label === 'quick-capture'" />
  <FloatingView v-else-if="label === 'floating'" />
  <MainView v-else />
</template>
