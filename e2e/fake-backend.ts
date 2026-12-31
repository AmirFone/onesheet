import { test as base, expect, type Page } from "@playwright/test"
import type { DueReminder, Settings, Sheet } from "../src/backend"
import type { Row } from "../src/schema"

export interface Call {
  command: string
  args: Record<string, unknown>
}

declare global {
  interface Window {
    calls: Call[]
    emit: (event: string, payload: unknown) => void
  }
}

const settings: Settings = {
  nagMinutes: 10,
  sound: true,
  hideFromCapture: true,
  showInDock: false,
  launchAtLogin: true,
  hideDone: false,
  sinkDone: true,
  movement: 50,
  bullets: {
    main: { shape: "dot", color: "#ffc05a" },
    sub: { shape: "ring", color: "#a5c8f2" },
    size: "medium",
  },
}

export const row = (text: string, indent = 0, extra: Partial<Row> = {}): Row => ({
  id: text.replace(/\W/g, "") || "empty",
  kind: "note",
  indent,
  checked: false,
  collapsed: false,
  blurred: false,
  content: text ? [{ text }] : [],
  ...extra,
})

/** Stands in for the Rust side: records calls and can send events. */
async function open(page: Page, path: string, sheet: Partial<Sheet>) {
  await page.addInitScript((initial: Sheet) => {
    const handlers = new Map<number, (event: unknown) => void>()
    const listeners: { event: string; handler: number }[] = []
    let next = 1
    window.calls = []
    window.emit = (event, payload) =>
      listeners.filter((l) => l.event === event).forEach((l) => handlers.get(l.handler)!({ event, payload, id: 0 }))
    const reminders = structuredClone(initial.reminders)
    Object.assign(window, {
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      __TAURI_INTERNALS__: {
        transformCallback: (handler: (event: unknown) => void) => (handlers.set(next, handler), next++),
        async invoke(command: string, args: Record<string, never>) {
          if (command === "plugin:event|listen") return listeners.push(args as never)
          window.calls.push({ command, args })
          if (command === "load") return initial
          if (command === "set_reminder") {
            reminders[args.id!] = { at: args.at!, nagMinutes: args.nagMinutes!, nextAt: args.at!, repeat: args.repeat }
            window.emit("reminders", { ...reminders })
          }
          if (command === "clear_reminder") {
            delete reminders[args.id!]
            window.emit("reminders", { ...reminders })
          }
        },
      },
    })
  }, { rows: [], reminders: {}, settings, ...sheet } as Sheet)
  await page.goto(path)
}

export const openSheet = async (page: Page, rows: Row[], extra: Partial<Sheet> = {}) => {
  await open(page, "/", { rows, ...extra })
  await page.locator(".sheet").waitFor()
}

export const openPanel = async (page: Page, due: DueReminder[]) => {
  await open(page, "/panel.html", {})
  await page.waitForFunction(() => window.calls !== undefined && document.querySelector(".due"))
  await page.evaluate((payload) => window.emit("due", payload), due)
}

export const calls = (page: Page, command: string) =>
  page.evaluate((name) => window.calls.filter((call) => call.command === name).map((call) => call.args), command)

/** The visible sheet, two spaces per level, as it looks on screen. */
export const screen = (page: Page) =>
  page.locator(".row").evaluateAll((elements) =>
    elements
      .filter((element) => element.getClientRects().length > 0)
      .map((element) => "  ".repeat(Number((element as HTMLElement).dataset.indent)) + element.querySelector(".text")!.textContent)
      .join("\n"),
  )

export const caretAtEndOf = async (page: Page, text: string) => {
  await page.locator(".row .text", { hasText: text }).first().click()
  await page.keyboard.press("Meta+ArrowRight")
}

export const test = base
export { expect }
