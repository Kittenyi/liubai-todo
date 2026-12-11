/**
 * 剪贴板内容模型。
 *
 * 粘贴进来的 HTML 一律先过一遍白名单：保留排版，丢掉脚本、外链资源和一切
 * 可能执行的东西。清洗用显式栈遍历，避免深递归，也保证子节点顺序不变。
 */

export interface ClipContent {
  text: string
  html: string
  images: string[]
}

export interface ClipEntry extends ClipContent {
  id: string
  createdAt: string
}

const IMAGE_DATA_URL = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i

/** 整棵子树都丢掉。 */
const DROP_SUBTREE = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'link', 'meta', 'base',
  'form', 'input', 'button', 'textarea', 'select', 'svg', 'math', 'template', 'noscript',
])

/** 保留的标签，其余一律拆掉外壳、留下文字。 */
const KEEP_TAG = new Set([
  'p', 'div', 'span', 'br', 'hr', 'b', 'strong', 'i', 'em', 'u', 's', 'strike', 'del',
  'sub', 'sup', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'blockquote',
  'pre', 'code', 'table', 'caption', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
  'a', 'img', 'figure', 'figcaption',
])

const KEEP_STYLE = new Set([
  'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style',
  'text-decoration', 'text-align', 'vertical-align', 'white-space', 'line-height',
  'letter-spacing', 'word-spacing', 'border', 'border-top', 'border-right', 'border-bottom',
  'border-left', 'border-color', 'border-width', 'border-style', 'border-collapse',
  'border-spacing', 'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
  'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'list-style-type',
  'width', 'max-width',
])

const UNSAFE_STYLE = /url\s*\(|expression|javascript:|@import|var\s*\(|\\/i
const SAFE_LINK = /^(?:https?:\/\/|mailto:)/i

/** 块级元素在纯文本里要换行，单元格要制表符。 */
const BLOCK_TAG = new Set(['p', 'div', 'li', 'tr', 'blockquote', 'pre', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'])
const CELL_TAG = new Set(['td', 'th'])

export function isImageSource(value: string): boolean {
  return IMAGE_DATA_URL.test(value)
}

function cloneStyles(from: HTMLElement, to: HTMLElement): void {
  for (const name of Array.from(from.style)) {
    const value = from.style.getPropertyValue(name)
    if (!KEEP_STYLE.has(name) || UNSAFE_STYLE.test(value)) continue
    to.style.setProperty(name, value)
  }
}

function copySpan(from: HTMLElement, to: HTMLElement): void {
  for (const name of ['colspan', 'rowspan', 'start']) {
    const value = from.getAttribute(name)
    if (value && /^\d{1,3}$/.test(value)) to.setAttribute(name, value)
  }
}

/** 用显式栈重建 DOM：弹出即挂载，子节点逆序入栈，输出顺序与原文一致。 */
export function cleanHtml(source: string): string {
  const holder = document.createElement('template')
  holder.innerHTML = source
  const root = document.createElement('div')
  const stack: Array<{ node: Node; parent: Node }> = []

  for (let index = holder.content.childNodes.length - 1; index >= 0; index -= 1) {
    stack.push({ node: holder.content.childNodes[index], parent: root })
  }

  while (stack.length) {
    const current = stack.pop()
    if (!current) break
    const { node, parent } = current

    if (node.nodeType === Node.TEXT_NODE) {
      parent.appendChild(document.createTextNode(node.textContent ?? ''))
      continue
    }
    if (node.nodeType !== Node.ELEMENT_NODE) continue

    const element = node as HTMLElement
    const tag = element.tagName.toLowerCase()
    if (DROP_SUBTREE.has(tag)) continue

    const children = Array.from(element.childNodes)

    if (!KEEP_TAG.has(tag)) {
      // 不认识的标签：保留内容，丢掉标签本身。
      for (let index = children.length - 1; index >= 0; index -= 1) {
        stack.push({ node: children[index], parent })
      }
      continue
    }

    if (tag === 'img' && !isImageSource(element.getAttribute('src') ?? '')) {
      parent.appendChild(document.createTextNode(element.getAttribute('alt') || '［外部图片未保存］'))
      continue
    }

    const clean = document.createElement(tag)
    cloneStyles(element, clean)
    copySpan(element, clean)

    if (tag === 'a') {
      const href = element.getAttribute('href')
      if (href && SAFE_LINK.test(href)) clean.setAttribute('href', href)
    }
    if (tag === 'img') {
      clean.setAttribute('src', element.getAttribute('src') ?? '')
      clean.setAttribute('alt', element.getAttribute('alt') ?? '粘贴的图片')
      const width = element.getAttribute('width')
      if (width && /^\d{1,5}$/.test(width)) clean.setAttribute('width', width)
    }

    parent.appendChild(clean)
    for (let index = children.length - 1; index >= 0; index -= 1) {
      stack.push({ node: children[index], parent: clean })
    }
  }

  return root.innerHTML
}

/** 富文本降级成纯文本时补上段落与单元格的边界。 */
function flatten(html: string): string {
  const parsed = new DOMParser().parseFromString(html, 'text/html')
  const chunks: string[] = []

  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      chunks.push(node.textContent ?? '')
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return

    const tag = (node as HTMLElement).tagName.toLowerCase()
    if (tag === 'br') {
      chunks.push('\n')
      return
    }
    for (const child of Array.from(node.childNodes)) walk(child)
    if (BLOCK_TAG.has(tag)) chunks.push('\n')
    else if (CELL_TAG.has(tag)) chunks.push('\t')
  }

  walk(parsed.body)
  return chunks.join('')
}

export function normalizeContent(input: ClipContent): ClipContent {
  const html = cleanHtml(input.html)
  const fallback = flatten(html).replace(/\n{3,}/g, '\n\n').trim()
  return {
    text: input.text || fallback,
    html,
    images: input.images.filter(isImageSource),
  }
}

export function hasContent(content: ClipContent): boolean {
  return Boolean(content.text.trim() || content.images.length || /<img\b/i.test(content.html))
}
