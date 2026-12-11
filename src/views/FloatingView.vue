<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { AppWindow, ChevronDown, Lock, MoreHorizontal, Plus, Unlock, X } from 'lucide-vue-next'
import QuickAdd from '@/components/QuickAdd.vue'
import TaskRow from '@/components/TaskRow.vue'
import { beginWindowDrag, dismissCurrentWindow, orbCollapse, orbExpand, orbPassthrough, revealWindow } from '@/services/bridge'
import { useTodoStore } from '@/store/todo'

const store = useTodoStore()
const orb = ref(true)
const adding = ref(false)
const menuOpen = ref(false)
const expandedSize = ref({ width: 320, height: 430 })
const active = computed(() => store.todayTasks.filter((task) => task.bucket === 'plan'))
const completed = computed(() => store.todayTasks.filter((task) => task.done))

const now = new Date()
const dayNumber = String(now.getDate()).padStart(2, '0')
const monthLabel = now.toLocaleDateString('zh-CN', { month: 'long' })
const weekdayLabel = now.toLocaleDateString('zh-CN', { weekday: 'long' })
const total = computed(() => store.todayTasks.length)
const doneRatio = computed(() => (total.value ? completed.value.length / total.value : 0))
const headline = computed(() => {
  if (!total.value) return '还没有安排'
  if (!active.value.length) return '今天已清空'
  return `${active.value.length} 项待办`
})
const orbTitle = computed(() => {
  if (!total.value) return '今天还没有安排，点击添加'
  if (!active.value.length) return '今天的任务都完成了，点击查看'
  return `今天还有 ${active.value.length} 项待办，点击查看`
})

async function expand() {
  if (!orb.value) return
  orb.value = false
  await nextTick()
  await orbExpand(expandedSize.value)
}

async function collapseToOrb() {
  adding.value = false
  menuOpen.value = false
  expandedSize.value = await orbCollapse()
  orb.value = true
}

async function toggleLock() {
  const locked = !store.prefs.floatingLocked
  store.setPrefs({ floatingLocked: locked })
  if (locked && store.prefs.floatingClickThrough) await orbPassthrough(true)
}

async function disableClickThrough() {
  store.setPrefs({ floatingClickThrough: false })
  await orbPassthrough(false)
}

function finishAdd() {
  adding.value = false
}

/* 整框长按拖动：按钮、输入框等交互元素除外；标题/日期/空白处按下即拖，列表行需按住片刻。 */
let holdTimer: number | undefined
/* 悬浮球单独处理：移动超过阈值才拖动，否则保留单击展开。 */
let orbDragStart: { x: number; y: number } | null = null

function clearHold() {
  if (holdTimer !== undefined) {
    window.clearTimeout(holdTimer)
    holdTimer = undefined
  }
  orbDragStart = null
}

function scheduleHold() {
  clearHold()
  holdTimer = window.setTimeout(() => {
    holdTimer = undefined
    void beginWindowDrag()
  }, 160)
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0 || store.prefs.floatingLocked) return
  const target = event.target as HTMLElement | null
  if (!target) return

  if (target.closest('.floating-orb')) {
    orbDragStart = { x: event.clientX, y: event.clientY }
    return
  }
  if (target.closest('button, input, textarea, select, a, summary, [contenteditable="true"]')) return
  if (target.closest('.floating-header, .floating-date, .floating-progress, .floating-empty')) {
    void beginWindowDrag()
    return
  }
  scheduleHold()
}

function onPointerMove(event: PointerEvent) {
  if (!orbDragStart) return
  const distance = Math.hypot(event.clientX - orbDragStart.x, event.clientY - orbDragStart.y)
  if (distance < 5) return
  orbDragStart = null
  void beginWindowDrag()
}
</script>

<template>
  <div
    class="floating-shell"
    :class="{ 'is-orb': orb, 'is-compact': store.prefs.floatingCompact }"
    :style="{ '--floating-opacity': store.prefs.floatingOpacity }"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="clearHold"
    @pointerleave="clearHold"
    @pointercancel="clearHold"
  >
    <button
      v-if="orb"
      class="floating-orb"
      type="button"
      :title="orbTitle"
      :aria-label="orbTitle"
      @click="expand"
    >
      <span class="floating-orb__num">{{ dayNumber }}</span>
      <span v-if="active.length" class="floating-orb__dot">{{ active.length > 9 ? '9+' : active.length }}</span>
    </button>

    <template v-else>
      <header class="floating-header">
        <div class="floating-header__title">
          <span class="floating-logo">册</span>
          <div>
            <strong>今天</strong>
            <small>{{ headline }}</small>
          </div>
        </div>
        <div class="floating-header__actions">
          <button type="button" title="打开主窗口" aria-label="打开主窗口" @click="revealWindow('main')">
            <AppWindow :size="13" />
          </button>
          <button type="button" :title="store.prefs.floatingLocked ? '解锁位置' : '锁定位置'" :aria-label="store.prefs.floatingLocked ? '解锁位置' : '锁定位置'" @click="toggleLock">
            <Lock v-if="store.prefs.floatingLocked" :size="13" /><Unlock v-else :size="13" />
          </button>
          <button type="button" title="收起为悬浮球" aria-label="收起为悬浮球" @click="collapseToOrb">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="7" /></svg>
          </button>
          <button type="button" title="隐藏" aria-label="隐藏悬浮窗" @click="dismissCurrentWindow"><X :size="14" /></button>
        </div>
      </header>

      <QuickAdd
        v-if="adding"
        autofocus
        compact
        anchor="today"
        source="floating"
        @added="finishAdd"
        @cancel="finishAdd"
      />

      <template v-if="!adding">
        <div class="floating-date">
          <div class="floating-date__num">{{ dayNumber }}</div>
          <div class="floating-date__meta">
            <span>{{ monthLabel }}</span>
            <span>{{ weekdayLabel }}</span>
          </div>
          <div v-if="total" class="floating-date__count">{{ completed.length }}/{{ total }}</div>
        </div>

        <div class="floating-progress" aria-hidden="true">
          <span :style="{ width: `${doneRatio * 100}%` }"></span>
        </div>
      </template>

      <div class="floating-list">
        <TaskRow v-for="task in active" :key="task.id" :task="task" compact />
        <div v-if="!active.length && !adding" class="floating-empty">
          <template v-if="!total">
            <span class="floating-empty__mark">册</span>
            <strong>今天还没有安排</strong>
            <small>点下方「添加任务」记一件小事</small>
          </template>
          <template v-else>
            <span>✓</span>
            <strong>今天的任务都完成了</strong>
            <small>把今天记在一本册子上</small>
          </template>
        </div>
      </div>

      <div v-if="completed.length && store.prefs.showCompletedInFloating" class="floating-completed">
        <details>
          <summary><ChevronDown :size="12" />已完成 {{ completed.length }}</summary>
          <TaskRow v-for="task in completed" :key="task.id" :task="task" compact :show-actions="false" />
        </details>
      </div>

      <div class="floating-footer">
        <button v-if="!adding" class="floating-add" type="button" @click="adding = true"><Plus :size="14" />添加任务</button>
        <span v-else class="floating-add-hint">Enter 添加 · Esc 收起</span>
        <div v-if="store.prefs.floatingClickThrough" class="floating-more">
          <button type="button" aria-label="更多" @click="menuOpen = !menuOpen"><MoreHorizontal :size="15" /></button>
          <div v-if="menuOpen" class="floating-menu" @mouseleave="menuOpen = false">
            <button type="button" @click="disableClickThrough">关闭点击穿透</button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
