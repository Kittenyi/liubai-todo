/**
 * 剪贴板列表状态。加载失败要说清是「打不开」还是「空」，
 * 所以 ready / loading / error 三个标记分开维护。
 */

import { ref } from 'vue'
import { defineStore } from 'pinia'
import { hasContent, normalizeContent, type ClipContent, type ClipEntry } from '@/core/clip'
import { listClips, putClip, removeClip } from '@/services/clipboard-db'

export const useClipboardStore = defineStore('clipboard', () => {
  const entries = ref<ClipEntry[]>([])
  const ready = ref(false)
  const loading = ref(false)
  const error = ref('')
  let inflight: Promise<void> | null = null

  function initialize(): Promise<void> {
    if (ready.value) return Promise.resolve()
    if (inflight) return inflight
    loading.value = true
    error.value = ''
    inflight = listClips()
      .then((loaded) => {
        entries.value = loaded
        ready.value = true
      })
      .catch(() => {
        error.value = '暂时无法加载剪贴板，请重试。'
      })
      .finally(() => {
        loading.value = false
        inflight = null
      })
    return inflight
  }

  async function add(content: ClipContent): Promise<void> {
    if (!ready.value) throw new Error('剪贴板尚未加载完成，请稍后重试。')
    const normalized = normalizeContent(content)
    if (!hasContent(normalized)) throw new Error('没有可保存的内容，请先复制文字、富文本或图片。')
    const entry: ClipEntry = { ...normalized, id: crypto.randomUUID(), createdAt: new Date().toISOString() }
    try {
      await putClip(entry)
    } catch {
      throw new Error('保存失败，可能是本地存储空间不足。请释放空间后重新粘贴。')
    }
    entries.value = [entry, ...entries.value]
  }

  async function remove(id: string): Promise<void> {
    try {
      await removeClip(id)
    } catch {
      throw new Error('删除失败，内容仍然保留，请重试。')
    }
    entries.value = entries.value.filter((entry) => entry.id !== id)
  }

  return { entries, ready, loading, error, initialize, add, remove }
})
