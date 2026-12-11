/**
 * 时间换算集中在这里：对外只暴露「日序号」和「当天分钟数」两种整数，
 * 避免各处 new Date() 各自算时区。
 */

const DAY_MS = 86_400_000
/** 1970-01-01 是星期四，日序号 0 对应星期 4。 */
const EPOCH_WEEKDAY = 4

export function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

/** 本地日期键，YYYY-MM-DD。 */
export function dayKey(when: Date = new Date()): string {
  return `${when.getFullYear()}-${pad2(when.getMonth() + 1)}-${pad2(when.getDate())}`
}

/** 把日期键折成一个整数，方便做加减和比较。 */
export function daySerial(key: string): number {
  const [year, month, day] = key.split('-').map(Number)
  return Math.floor(Date.UTC(year, month - 1, day) / DAY_MS)
}

export function serialDay(serial: number): string {
  const utc = new Date(serial * DAY_MS)
  return `${utc.getUTCFullYear()}-${pad2(utc.getUTCMonth() + 1)}-${pad2(utc.getUTCDate())}`
}

/** 从今天往后推 n 天（可为负）。 */
export function shiftDay(days: number, from: Date = new Date()): string {
  return serialDay(daySerial(dayKey(from)) + days)
}

/** 0 = 周日，6 = 周六。 */
export function weekdayOf(key: string): number {
  return (((daySerial(key) + EPOCH_WEEKDAY) % 7) + 7) % 7
}

/** 下一个指定星期几；今天就是那天时跳到下周。 */
export function upcomingWeekday(target: number, from: Date = new Date()): string {
  const today = weekdayOf(dayKey(from))
  const delta = (target - today + 7) % 7 || 7
  return shiftDay(delta, from)
}

/** 当天第几分钟。 */
export function minuteAt(hour: number, minute: number): number {
  return hour * 60 + minute
}

/** 把「14:30」解析成 870；不合法返回 null。 */
export function minuteFromText(text: string): number | null {
  const matched = /^(\d{1,2}):(\d{2})$/.exec(text.trim())
  if (!matched) return null
  const hour = Number(matched[1])
  const minute = Number(matched[2])
  if (hour > 23 || minute > 59) return null
  return minuteAt(hour, minute)
}

/** 870 → "14:30"。 */
export function minuteText(minute: number): string {
  return `${pad2(Math.floor(minute / 60))}:${pad2(minute % 60)}`
}

/** 某天的某个分钟对应的本地时刻，序列化成 ISO 交给界面。 */
export function isoAt(day: string, minute: number): string {
  const [year, month, date] = day.split('-').map(Number)
  return new Date(year, month - 1, date, Math.floor(minute / 60), minute % 60, 0, 0).toISOString()
}

/** ISO 时刻落在本地哪一天。 */
export function dayOfIso(value: string | null): string | null {
  if (!value) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : dayKey(parsed)
}

/** ISO 时刻是本地第几分钟。 */
export function minuteOfIso(value: string | null): number | null {
  if (!value) return null
  const parsed = new Date(value)
  return Number.isNaN(parsed.getTime()) ? null : minuteAt(parsed.getHours(), parsed.getMinutes())
}

export function stamp(when: Date = new Date()): string {
  return when.toISOString()
}

/** 「今天 / 明天 / 后天 / 3月8日」这类口语日期。 */
export function spokenDay(key: string, from: Date = new Date()): string {
  const delta = daySerial(key) - daySerial(dayKey(from))
  if (delta === 0) return '今天'
  if (delta === 1) return '明天'
  if (delta === 2) return '后天'
  const [, month, day] = key.split('-')
  return `${Number(month)}月${Number(day)}日`
}
