/**
 * 剪贴板的读写。读取只在你主动粘贴时发生，写入按「保真度」从高到低依次尝试。
 */

import type { ClipContent } from '@/core/clip'

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform)
const PASTE_HINT = IS_MAC ? '请点击粘贴区域，然后按 ⌘V 保存内容。' : '请点击粘贴区域，然后按 Ctrl+V 保存内容。'

function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败，请重新粘贴。'))
    reader.readAsDataURL(blob)
  })
}

function imageType(types: readonly string[]): string | undefined {
  return types.find((type) => IMAGE_TYPES.includes(type))
}

export async function fromPaste(board: DataTransfer): Promise<ClipContent> {
  // 事件对象在 await 之后会被浏览器回收，先把同步部分取干净。
  const text = board.getData('text/plain')
  const html = board.getData('text/html')
  const files = Array.from(board.files).filter((file) => IMAGE_TYPES.includes(file.type))
  const images = await Promise.all(files.map(toDataUrl))
  return { text, html, images }
}

export async function readClipboard(): Promise<ClipContent> {
  if (!navigator.clipboard?.read) throw new Error(PASTE_HINT)

  const collected: ClipContent = { text: '', html: '', images: [] }
  for (const item of await navigator.clipboard.read()) {
    if (item.types.includes('text/plain')) collected.text += await (await item.getType('text/plain')).text()
    if (item.types.includes('text/html')) collected.html += await (await item.getType('text/html')).text()
    const type = imageType(item.types)
    if (type) collected.images.push(await toDataUrl(await item.getType(type)))
  }
  return collected
}

/** 把文本与图片拼成一份可写进剪贴板的 HTML。 */
function assemble(content: ClipContent): string {
  const holder = document.createElement('div')
  holder.innerHTML = content.html
  if (!content.html && content.text) {
    const block = document.createElement('div')
    block.style.whiteSpace = 'pre-wrap'
    block.textContent = content.text
    holder.append(block)
  }
  for (const source of content.images) {
    const image = document.createElement('img')
    image.src = source
    holder.append(image)
  }
  return holder.innerHTML
}

/** 老式 execCommand 通道：借一次真实的 copy 事件把富文本塞进剪贴板。 */
function viaCopyEvent(content: ClipContent): boolean {
  const focused = document.activeElement as HTMLElement | null
  const selection = window.getSelection()
  const saved = selection ? Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index).cloneRange()) : []
  const stage = document.createElement('div')
  stage.contentEditable = 'true'
  stage.style.cssText = 'position:fixed;left:-10000px;top:0;white-space:pre-wrap'
  const rich = Boolean(content.html || content.images.length)
  if (rich) stage.innerHTML = assemble(content)
  else stage.textContent = content.text
  document.body.append(stage)

  const onCopy = (event: ClipboardEvent) => {
    if (!event.clipboardData) return
    event.clipboardData.setData('text/plain', content.text)
    if (rich) event.clipboardData.setData('text/html', stage.innerHTML)
    event.preventDefault()
  }

  try {
    stage.focus()
    const range = document.createRange()
    range.selectNodeContents(stage)
    selection?.removeAllRanges()
    selection?.addRange(range)
    document.addEventListener('copy', onCopy)
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.removeEventListener('copy', onCopy)
    stage.remove()
    focused?.focus({ preventScroll: true })
    selection?.removeAllRanges()
    saved.forEach((range) => selection?.addRange(range))
  }
}

async function viaImageApi(content: ClipContent): Promise<boolean> {
  const onlyPng = !content.text && !content.html && content.images.length === 1 && content.images[0].startsWith('data:image/png;')
  if (!onlyPng || !navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false
  try {
    const base64 = content.images[0].split(',')[1] ?? ''
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) })])
    return true
  } catch {
    return false
  }
}

async function viaClipboardItem(content: ClipContent): Promise<boolean> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') return false
  const html = content.html || content.images.length ? assemble(content) : ''
  const payload: Record<string, Blob> = { 'text/plain': new Blob([content.text], { type: 'text/plain' }) }
  if (html) payload['text/html'] = new Blob([html], { type: 'text/html' })
  await navigator.clipboard.write([new ClipboardItem(payload)])
  return true
}

export async function writeClipboard(content: ClipContent): Promise<void> {
  if (await viaImageApi(content)) return
  if (viaCopyEvent(content)) return
  if (await viaClipboardItem(content)) return
  if (!content.html && !content.images.length && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(content.text)
    return
  }
  throw new Error('复制失败，请重试，或选中内容后按 ⌘C / Ctrl+C。')
}
