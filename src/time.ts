import * as chrono from "chrono-node"
import type { ReminderChoice, Repeat } from "./backend"

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** "at 3" means the afternoon; "at 7" and later can mean the morning. */
const WAKING_HOUR = 7

/** Understands "20m", "in 2 hours", "3pm", "tomorrow", "fri 2pm", "jan 5 10am". */
export function parseWhen(text: string, now = new Date()): Date | null {
  const input = text.trim().replace(/^(?:remind me|at|on)\s+/i, "")
  const short = /^(\d+(?:\.\d+)?)\s*(m|min|mins|h|hr|hrs|d)$/i.exec(input)
  if (short) {
    const unit = { m: MINUTE, h: 60 * MINUTE, d: DAY }[short[2]![0]!.toLowerCase()]!
    return new Date(now.getTime() + Number(short[1]) * unit)
  }
  const [result] = chrono.casual.parse(input, now, { forwardDate: true })
  if (!result) return null
  const date = result.start.date()
  if (!result.start.isCertain("hour") && !/\b(now|minutes?|mins?|hours?|hrs?|tonight|morning|afternoon|evening|noon|midnight)\b/i.test(input)) {
    date.setHours(9, 0, 0, 0)
  }
  if (result.start.isCertain("hour") && !result.start.isCertain("meridiem") && date.getHours() < WAKING_HOUR) {
    date.setHours(date.getHours() + 12)
  }
  if (date <= now && !result.start.isCertain("day") && !result.start.isCertain("weekday")) {
    date.setDate(date.getDate() + 1)
  }
  return date > now ? date : null
}

export const clock = (date: Date) =>
  date
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(":00", "")

export const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

export function formatWhen(at: number, now = new Date()): string {
  const date = new Date(at)
  const days = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / DAY)
  if (days === 0) return clock(date)
  if (days === 1) return `Tmrw ${clock(date)}`
  if (days > 1 && days < 7) return `${date.toLocaleDateString("en-US", { weekday: "short" })} ${clock(date)}`
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

export const formatReminder = ({ at, repeat }: ReminderChoice) => (repeat ? `${formatWhen(at)}, ${repeat}` : formatWhen(at))

/** A bare clock time, like "3", "3:30pm" or "1530", keeps the chosen day. Anything else, like "in 20m", names its own. */
export function readTime(text: string, day: Date, now = new Date()): Date | null {
  const match = /^(?:at\s+)?(\d{1,2}):?(\d{2})?\s*(?:([ap])\.?m?\.?)?$/i.exec(text.trim())
  if (!match) return parseWhen(text, now)
  let hour = Number(match[1])
  const minute = Number(match[2] ?? 0)
  const half = match[3]?.toLowerCase()
  if (hour > (half ? 12 : 23) || minute > 59 || (half && !hour)) return null
  if (half) hour = (hour % 12) + (half === "p" ? 12 : 0)
  else if (hour && hour < WAKING_HOUR) hour += 12
  return atMinute(day, hour * 60 + minute)
}

export const atMinute = (day: Date, minute: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minute)

export const nextHour = (now = new Date()) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1)

/** Six whole weeks, so the calendar keeps its height from month to month. */
export function weeksOf(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1)
  return Array.from({ length: 42 }, (_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay() + i))
}

/** Moves a weekend to Monday when only weekdays count. */
export function firstDate(at: Date, repeat: Repeat | null): Date {
  const wait = repeat === "weekdays" ? ({ 6: 2, 0: 1 }[at.getDay()] ?? 0) : 0
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() + wait, at.getHours(), at.getMinutes(), at.getSeconds())
}

export function repeatName(repeat: Repeat | null, at: Date): string {
  if (!repeat) return "Does not repeat"
  return {
    daily: "Daily",
    weekdays: "Every weekday",
    weekly: `Weekly on ${at.toLocaleDateString("en-US", { weekday: "long" })}`,
    monthly: `Monthly on day ${at.getDate()}`,
    yearly: `Yearly on ${at.toLocaleDateString("en-US", { month: "long", day: "numeric" })}`,
  }[repeat]
}
