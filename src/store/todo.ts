/**
 * 界面状态。所有修改都通过 `dispatch` 交给 reducer，
 * 这里只做三件事：缓存当前存档、去抖落盘、把记录投影成视图对象。
 */

import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { dayKey } from '@/core/clock'
import { readDraft } from '@/core/parse'
import { reduce, type Command, type EditPatch } from '@/core/reduce'
import {
  doneTasks,
  inboxTasks,
  openTasks,
  openTodayCount as countOpenToday,
  shelfTasks,
  todayTasks,
  trashTasks,
} from '@/core/select'
import type { Bucket, Origin, Prefs, TaskRecord, Vault, Weight } from '@/core/schema'
import { archiveSettled, emptyVault, isLegacyArchive, purgeExpiredTrash, readVault } from '@/core/vault'
import {
  applyDesktop,
  broadcastChanged,
  exportVault,
  importVault,
  inDesktop,
  readVault as readVaultFromDisk,
  snapshotVault,
  writeVault,
} from '@/services/bridge'

const CACHE_KEY = 'roster.vault.v2'
const SAVE_DELAY = 120

/** 存档里原样的偏好块，用来判断读入时有没有被升级过。 */
function storedPrefs(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {}
  const source = raw as Record<string, unknown>
  const block = source.prefs ?? source.settings
  return block && typeof block === 'object' ? (block as Record<string, unknown>) : {}
}

/** 界面读取的投影：只带渲染需要的字段，不暴露 trail / plan 这类内部结构。 */
export interface TaskView {
  id: string
  text: string
  detail: string
  bucket: Bucket
  weight: Weight
  labels: string[]
  day: string | null
  minute: number | null
  pinned: boolean
  rank: number
  done: boolean
  created: string
  touched: string
  doneAt: string | null
  shelvedAt: string | null
  droppedAt: string | null
}

export function toView(task: TaskRecord): TaskView {
  return {
    id: task.id,
    text: task.text,
    detail: task.detail,
    bucket: task.bucket,
    weight: task.weight,
    labels: task.labels,
    day: task.plan.day,
    minute: task.plan.minute,
    pinned: task.pinned,
    rank: task.rank,
    done: task.bucket === 'done' || task.bucket === 'shelf',
    created: task.trail.created,
    touched: task.trail.touched,
    doneAt: task.trail.done,
    shelvedAt: task.trail.shelved,
    droppedAt: task.trail.dropped,
  }
}

export const useTodoStore = defineStore('todo', () => {
  const vault = ref<Vault>(emptyVault())
  const ready = ref(false)
  const error = ref<string | null>(null)
  const today = ref(dayKey())
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  let clockTimer: ReturnType<typeof setInterval> | null = null

  const prefs = computed(() => vault.value.prefs)
  const todayKey = computed(() => today.value)
  const openList = computed(() => openTasks(vault.value).map(toView))
  const inboxList = computed(() => inboxTasks(vault.value).map(toView))
  const todayList = computed(() => todayTasks(vault.value, today.value).map(toView))
  const doneList = computed(() => doneTasks(vault.value).map(toView))
  const shelfList = computed(() => shelfTasks(vault.value).map(toView))
  const trashList = computed(() => trashTasks(vault.value).map(toView))
  const openTodayCount = computed(() => countOpenToday(vault.value, today.value))

  function cacheLocally() {
    localStorage.setItem(CACHE_KEY, JSON.stringify(vault.value))
  }

  function schedulePersist() {
    cacheLocally()
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = setTimeout(() => {
      saveTimer = null
      void persistNow()
    }, SAVE_DELAY)
  }

  async function persistNow(notify = true) {
    vault.value = { ...vault.value, savedAt: new Date().toISOString() }
    cacheLocally()
    if (inDesktop()) await writeVault(vault.value)
    if (notify) await broadcastChanged(vault.value.tasks.length)
  }

  /** 归档到期的完成项、清掉过期的回收站记录；有变动才写盘。 */
  function sweep() {
    const next = purgeExpiredTrash(archiveSettled(vault.value))
    if (next === vault.value) return
    vault.value = next
    void persistNow(false)
  }

  function dispatch(command: Command) {
    const next = reduce(vault.value, command)
    if (next === vault.value) return
    vault.value = next
    if (command.type !== 'replace') schedulePersist()
  }

  async function initialize(force = false) {
    if (ready.value && !force) return
    error.value = null
    try {
      let loaded: unknown = null
      if (inDesktop()) loaded = await readVaultFromDisk()
      if (!loaded) {
        const cached = localStorage.getItem(CACHE_KEY)
        loaded = cached ? JSON.parse(cached) : null
      }
      const migrated = isLegacyArchive(loaded)
      const next = purgeExpiredTrash(archiveSettled(readVault(loaded)))
      // 偏好里旧默认热键会被翻译成新的一组，文件里也得跟着改，不然下次看又是旧的。
      const prefsDrifted = JSON.stringify(storedPrefs(loaded)) !== JSON.stringify(next.prefs)
      vault.value = next
      ready.value = true
      cacheLocally()
      // 旧格式读进来只是内存里翻译过，得立刻写回新文件，否则关掉应用就白迁移了。
      if (migrated || prefsDrifted) await persistNow(false)
      // 桌面层启动时只绑了 Rust 里的默认值，把存档里的偏好（热键、置顶、穿透）推过去。
      if (inDesktop()) {
        await applyDesktop(vault.value.prefs).catch((cause) => {
          error.value = cause instanceof Error ? cause.message : String(cause)
        })
      }
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : String(cause)
      vault.value = emptyVault()
      ready.value = true
    }
    if (clockTimer) clearInterval(clockTimer)
    clockTimer = setInterval(() => {
      const key = dayKey()
      if (key !== today.value) today.value = key
      // 每分钟看一眼，保留期到了就清，不用等到下次启动。
      sweep()
    }, 60_000)
  }

  async function reloadFromDisk() {
    if (!inDesktop()) return
    const loaded = await readVaultFromDisk()
    const next = purgeExpiredTrash(archiveSettled(readVault(loaded)))
    if (next.savedAt !== vault.value.savedAt) vault.value = next
  }

  /* ------------------------------- 命令封装 ------------------------------- */

  /** `day` 是没写日期时的落脚日：在今天视图里录入就排到今天，否则留在收集箱。 */
  function add(raw: string, origin: Origin = 'main', day: string | null = null): TaskView | null {
    const draft = readDraft(raw)
    if (!draft.text) return null
    const before = vault.value.tasks.length
    dispatch({ type: 'add', draft, origin, day })
    const created = vault.value.tasks[vault.value.tasks.length - 1]
    return vault.value.tasks.length > before && created ? toView(created) : null
  }

  const toggle = (id: string) => dispatch({ type: 'toggle', id })
  const edit = (id: string, patch: EditPatch) => dispatch({ type: 'edit', id, patch })
  const move = (id: string, to: 'inbox' | 'today') => dispatch({ type: 'move', id, to })
  const shelve = (id: string) => dispatch({ type: 'shelve', id })
  const drop = (id: string) => dispatch({ type: 'drop', id })
  const dropMany = (ids: string[]) => dispatch({ type: 'drop-many', ids })
  const revive = (id: string) => dispatch({ type: 'revive', id })
  const pin = (id: string) => dispatch({ type: 'pin', id })
  const rank = (id: string, beforeId: string | null) => dispatch({ type: 'rank', id, beforeId })
  const purge = (id: string) => dispatch({ type: 'purge', id })

  async function clearTrash() {
    if (!trashList.value.length) return
    dispatch({ type: 'clear-trash' })
    await persistNow()
  }

  function setPrefs(patch: Partial<Prefs>) {
    dispatch({ type: 'prefs', patch })
    // 把保留期调短时，已经超期的不该再留在回收站里。
    sweep()
    void applyDesktop(vault.value.prefs).catch((cause) => {
      error.value = cause instanceof Error ? cause.message : String(cause)
    })
  }

  async function exportData() {
    return exportVault(vault.value)
  }

  async function importData() {
    const raw = await importVault()
    if (!raw) return false
    vault.value = purgeExpiredTrash(archiveSettled(readVault(raw)))
    await persistNow()
    return true
  }

  async function backupData() {
    return snapshotVault(vault.value)
  }

  return {
    vault,
    ready,
    error,
    todayKey,
    prefs,
    openTasks: openList,
    inboxTasks: inboxList,
    todayTasks: todayList,
    doneTasks: doneList,
    shelfTasks: shelfList,
    trashTasks: trashList,
    openTodayCount,
    initialize,
    reloadFromDisk,
    persistNow,
    dispatch,
    add,
    toggle,
    edit,
    move,
    shelve,
    drop,
    dropMany,
    revive,
    pin,
    rank,
    purge,
    clearTrash,
    setPrefs,
    exportData,
    importData,
    backupData,
  }
})
