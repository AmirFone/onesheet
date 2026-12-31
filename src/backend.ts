import { invoke } from "@tauri-apps/api/core"
import { listen } from "@tauri-apps/api/event"
import type { Row } from "./schema"

export type Repeat = "daily" | "weekdays" | "weekly" | "monthly" | "yearly"

export interface ReminderChoice {
  at: number
  nagMinutes: number
  repeat?: Repeat | null
}

export interface Reminder extends ReminderChoice {
  nextAt: number
}

export type BulletShape = "dot" | "ring" | "square" | "box" | "diamond" | "dash" | "arrow"

export interface BulletStyle {
  shape: BulletShape
  /** Any CSS color. */
  color: string
}

export interface Bullets {
  main: BulletStyle
  sub: BulletStyle
  size: "small" | "medium" | "large"
}

export interface Settings {
  nagMinutes: number
  sound: boolean
  hideFromCapture: boolean
  showInDock: boolean
  launchAtLogin: boolean
  hideDone: boolean
  /** Crossing a row off moves it below the open rows around it. */
  sinkDone: boolean
  /** How far the light behind the notes wanders, 0 to 100. */
  movement: number
  bullets: Bullets
}

export interface DueReminder {
  id: string
  text: string
  category: string | null
  blurred: boolean
  at: number
  nagMinutes: number
}

export interface Sheet {
  rows: Row[]
  reminders: Record<string, Reminder>
  settings: Settings
}

interface Events {
  reminders: Record<string, Reminder>
  "complete-row": string
  "open-row": string
  "save-error": string | null
  due: DueReminder[]
}

export const on = <Name extends keyof Events>(name: Name, handle: (payload: Events[Name]) => void) =>
  listen<Events[Name]>(name, (event) => handle(event.payload))

export const backend = {
  load: () => invoke<Sheet>("load"),
  saveRows: (rows: Row[]) => invoke<void>("save_rows", { rows }),
  setReminder: (id: string, choice: ReminderChoice) => invoke<void>("set_reminder", { id, ...choice }),
  clearReminder: (id: string) => invoke<void>("clear_reminder", { id }),
  /** Ends it, or moves a repeating one to its next date. */
  answerReminder: (id: string) => invoke<void>("answer_reminder", { id }),
  postponeReminder: (id: string) => invoke<void>("postpone_reminder", { id }),
  completeRow: (id: string) => invoke<void>("complete_row", { id }),
  openRow: (id: string) => invoke<void>("open_row", { id }),
  showPanel: (height: number) => invoke<void>("show_panel", { height }),
  hidePanel: () => invoke<void>("hide_panel"),
  setSettings: (settings: Settings) => invoke<void>("set_settings", { settings }),
}

/**
 * Sends the newest rows as soon as the previous send lands. There is no timer
 * to lose on quit: the app holds every edit within milliseconds.
 */
export function createSaver(send: (rows: Row[]) => Promise<void>, onError: (error: unknown) => void) {
  let waiting: (() => Row[]) | null = null
  let sending = false
  return async function save(latest: () => Row[]) {
    waiting = latest
    if (sending) return
    sending = true
    while (waiting) {
      const next: () => Row[] = waiting
      waiting = null
      try {
        await send(next())
      } catch (error) {
        onError(error)
      }
    }
    sending = false
  }
}
