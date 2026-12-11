import { describe, expect, it } from 'vitest'
import { cleanHtml, hasContent, isImageSource, normalizeContent } from '@/core/clip'

const PNG = 'data:image/png;base64,iVBORw0KGgo='

describe('isImageSource', () => {
  it('accepts inline png data urls', () => {
    expect(isImageSource(PNG)).toBe(true)
  })

  it('rejects remote and svg sources', () => {
    expect(isImageSource('https://example.com/a.png')).toBe(false)
    expect(isImageSource('data:image/svg+xml;base64,AAAA')).toBe(false)
  })
})

describe('cleanHtml', () => {
  it('drops scripts together with their content', () => {
    expect(cleanHtml('<p>正文</p><script>alert(1)</script>')).toBe('<p>正文</p>')
  })

  it('keeps basic structure', () => {
    expect(cleanHtml('<div><b>粗</b><i>斜</i></div>')).toBe('<div><b>粗</b><i>斜</i></div>')
  })

  it('unwraps unknown tags but keeps their text', () => {
    expect(cleanHtml('<custom-tag>内容</custom-tag>')).toBe('内容')
  })

  it('preserves child order across nested elements', () => {
    expect(cleanHtml('<ul><li>一</li><li>二</li></ul>')).toBe('<ul><li>一</li><li>二</li></ul>')
  })

  it('drops inline styles that could load resources', () => {
    expect(cleanHtml('<p style="color: red; background-image: url(x)">红</p>')).toBe('<p style="color: red;">红</p>')
  })

  it('keeps only safe links', () => {
    expect(cleanHtml('<a href="https://example.com">站点</a>')).toBe('<a href="https://example.com">站点</a>')
    expect(cleanHtml('<a href="javascript:alert(1)">坏</a>')).toBe('<a>坏</a>')
  })

  it('replaces remote images with their alt text', () => {
    expect(cleanHtml('<img src="https://example.com/a.png" alt="插图">')).toBe('插图')
  })

  it('keeps inline images', () => {
    expect(cleanHtml(`<img src="${PNG}" alt="截图">`)).toBe(`<img src="${PNG}" alt="截图">`)
  })

  it('keeps table spans but not arbitrary attributes', () => {
    expect(cleanHtml('<td colspan="2" onclick="x()">格</td>')).toBe('<td colspan="2">格</td>')
  })
})

describe('normalizeContent', () => {
  it('falls back to flattened html when no plain text is given', () => {
    const content = normalizeContent({ text: '', html: '<p>第一段</p><p>第二段</p>', images: [] })
    expect(content.text).toBe('第一段\n第二段')
  })

  it('keeps paragraph breaks and cell tabs', () => {
    const content = normalizeContent({ text: '', html: '<p>甲</p><table><tr><td>乙</td><td>丙</td></tr></table>', images: [] })
    expect(content.text).toBe('甲\n乙\t丙')
  })

  it('prefers the plain text the clipboard provided', () => {
    const content = normalizeContent({ text: '手写正文', html: '<p>富文本</p>', images: [] })
    expect(content.text).toBe('手写正文')
  })

  it('filters out non-image attachments', () => {
    const content = normalizeContent({ text: 'x', html: '', images: ['https://a/b.png', PNG] })
    expect(content.images).toEqual([PNG])
  })
})

describe('hasContent', () => {
  it('is false for empty content', () => {
    expect(hasContent({ text: '  ', html: '', images: [] })).toBe(false)
  })

  it('is true when there is text or an image', () => {
    expect(hasContent({ text: 'a', html: '', images: [] })).toBe(true)
    expect(hasContent({ text: '', html: '', images: [PNG] })).toBe(true)
  })
})
