import * as chrono from "chrono-node"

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

const clock = (date: Date) =>
  date
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(":00", "")

const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())

export function formatWhen(at: number, now = new Date()): string {
  const date = new Date(at)
  const days = Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / DAY)
  if (days === 0) return clock(date)
  if (days === 1) return `Tmrw ${clock(date)}`
  if (days > 1 && days < 7) return `${date.toLocaleDateString("en-US", { weekday: "short" })} ${clock(date)}`
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

export function formatWhenInFull(date: Date): string {
  const day = date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })
  return `${day}, ${clock(date)}`
}

export function presets(now = new Date()): { label: string; at: Date }[] {
  const at = (days: number, hour: number) =>
    new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour)
  const toMonday = ((8 - now.getDay()) % 7) || 7
  return [
    { label: "In 30 minutes", at: new Date(now.getTime() + 30 * MINUTE) },
    { label: "In 2 hours", at: new Date(now.getTime() + 120 * MINUTE) },
    { label: "This evening", at: at(0, 18) },
    { label: "Tomorrow morning", at: at(1, 9) },
    { label: "Monday morning", at: at(toMonday, 9) },
  ].filter((preset, i, all) => preset.at > now && all.findIndex((other) => +other.at === +preset.at) === i)
}
