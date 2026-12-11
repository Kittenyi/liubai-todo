/**
 * 剪贴板条目的本地库。用 IndexedDB 而不是 localStorage，
 * 因为图片是 base64，几张大图就能把 5MB 配额撑爆。
 */

import { hasContent, normalizeContent, type ClipEntry } from '@/core/clip'

const DB_NAME = 'roster-clipboard'
const STORE = 'clips'
const DB_VERSION = 1

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('剪贴板存储正被其他窗口占用，请关闭其他窗口后重试。'))
  })
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const request = work(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(request.result)
      tx.onerror = () => reject(tx.error ?? request.error)
      tx.onabort = () => reject(tx.error ?? new Error('剪贴板保存已中断。'))
    })
  } finally {
    db.close()
  }
}

function revive(raw: unknown): ClipEntry | null {
  const item = (raw ?? {}) as Record<string, unknown>
  if (typeof item.id !== 'string' || typeof item.createdAt !== 'string') return null
  const content = normalizeContent({
    text: typeof item.text === 'string' ? item.text : '',
    html: typeof item.html === 'string' ? item.html : '',
    images: Array.isArray(item.images) ? item.images.filter((one): one is string => typeof one === 'string') : [],
  })
  if (!hasContent(content)) return null
  return { ...content, id: item.id, createdAt: item.createdAt }
}

export async function listClips(): Promise<ClipEntry[]> {
  const records = await run<unknown[]>('readonly', (store) => store.getAll())
  return records
    .map(revive)
    .filter((entry): entry is ClipEntry => entry !== null)
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
}

export async function putClip(entry: ClipEntry): Promise<void> {
  await run('readwrite', (store) => store.put(entry))
}

export async function removeClip(id: string): Promise<void> {
  await run('readwrite', (store) => store.delete(id))
}
