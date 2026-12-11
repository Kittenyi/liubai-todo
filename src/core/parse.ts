/**
 * 一句话录入的解析器。
 *
 * 做法是「切词 + 归类」而不是连续正则替换：先把输入按空白切成词，
 * 再给每个词贴一个标签（优先级 / 标签 / 日期 / 时刻 / 正文），
 * 最后一轮把正文按原顺序拼回去。这样每个词只判断一次，
 * 也不会因为替换顺序不同而吃掉相邻内容。
 */

import { minuteFromText, shiftDay, upcomingWeekday } from './clock'
import type { Weight } from './schema'

export interface Draft {
  /** 去掉标记后的正文。 */
  text: string
  labels: string[]
  weight: Weight
  /** 计划日期键，未指定为 null。 */
  day: string | null
  /** 当天第几分钟，未指定为 null。 */
  minute: number | null
}

const DAY_WORDS: Record<string, number> = {
  今天: 0,
  明天: 1,
  后天: 2,
  大后天: 3,
}

const WEEKDAY_CHARS: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
}

type Slot = 'text' | 'label' | 'day' | 'minute'

interface Piece {
  slot: Slot
  value: string
}

/** 开头连续感叹号表示紧急程度：! / !! / !!!。 */
function splitWeight(raw: string): { weight: Weight; rest: string } {
  let index = 0
  while (index < raw.length && index < 3 && raw[index] === '!') index += 1
  if (index === 0) return { weight: 0, rest: raw }
  // 三个以上的感叹号只算最高级，剩下的留作正文。
  let extra = 0
  while (index + extra < raw.length && raw[index + extra] === '!') extra += 1
  return {
    weight: Math.min(index, 3) as Weight,
    rest: raw.slice(index + extra),
  }
}

function classify(word: string, now: Date, seen: { day: boolean; minute: boolean }): Piece {
  if (word.length > 1 && word.startsWith('#')) {
    return { slot: 'label', value: word.slice(1) }
  }

  const weekday = /^(?:周|星期)([一二三四五六日天])$/.exec(word)
  if (weekday && !seen.day) {
    return { slot: 'day', value: upcomingWeekday(WEEKDAY_CHARS[weekday[1]], now) }
  }

  if (word in DAY_WORDS && !seen.day) {
    return { slot: 'day', value: shiftDay(DAY_WORDS[word], now) }
  }

  const minute = minuteFromText(word)
  if (minute !== null && !seen.minute) {
    return { slot: 'minute', value: String(minute) }
  }

  return { slot: 'text', value: word }
}

export function readDraft(raw: string, now: Date = new Date()): Draft {
  const { weight, rest } = splitWeight(raw.trim())
  const words = rest.split(/\s+/).filter(Boolean)
  const seen = { day: false, minute: false }
  const labels: string[] = []
  const body: string[] = []
  let day: string | null = null
  let minute: number | null = null

  for (const word of words) {
    const piece = classify(word, now, seen)
    switch (piece.slot) {
      case 'label':
        labels.push(piece.value)
        break
      case 'day':
        day = piece.value
        seen.day = true
        break
      case 'minute':
        minute = Number(piece.value)
        seen.minute = true
        break
      default:
        body.push(piece.value)
    }
  }

  return {
    text: body.join(' ').trim(),
    labels: [...new Set(labels)],
    weight,
    day,
    minute,
  }
}

/** 输入框下方的提示行：只挑出用户真正写了的标记。 */
export function draftHints(draft: Draft): { day: string | null; labels: string[]; weight: Weight; minute: number | null } {
  return { day: draft.day, labels: draft.labels, weight: draft.weight, minute: draft.minute }
}
