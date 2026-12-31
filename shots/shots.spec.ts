import { openPanel, openSheet, row, test } from "../e2e/fake-backend"
import type { Highlight } from "../src/schema"

const dir = "docs/screenshots"
const DAY = 86_400_000
const today = (hour: number, minute = 0) => new Date().setHours(hour, minute, 0, 0)
const remind = (at: number) => ({ at, nagMinutes: 10, nextAt: at })
const category = (text: string, collapsed = false) => row(text, 0, { kind: "category", collapsed })
const mark = (id: string, before: string, text: string, highlight: Highlight, indent = 0) =>
  row(id, indent, { content: [{ text: before }, { text, highlight }] })

const rows = [
  category("Work"),
  row("Finish the quarterly report"),
  row("Pull the numbers from finance", 1, { checked: true }),
  row("Ask @priya about the March figures", 1, { id: "ask" }),
  mark("draft", "Draft summary, ", "keep it to one page", "yellow", 1),
  row("Lead with the change since autumn", 2),
  row("Leave the appendix out", 2),
  row("Review the hiring plan with @marcus", 0, { id: "review" }),
  row("Interview notes", 0, { collapsed: true }),
  row("hidden", 1),
  category("Home"),
  row("Renew the car registration", 0, { id: "renew" }),
  mark("gift", "Gift for Dana: ", "the blue teapot", "blue"),
  row("Book the dentist", 0, { checked: true }),
  category("Someday", true),
  row("Learn to bake bread"),
]
const reminders = {
  ask: remind(Date.now() - 60_000),
  review: remind(today(23, 30)),
  renew: remind(today(9) + DAY),
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme, deviceScaleFactor: 2 })

    test("sheet", async ({ page }) => {
      await openSheet(page, rows, { reminders })
      await page.screenshot({ path: `${dir}/sheet-${colorScheme}.png` })
    })
    test("reminder", async ({ page }) => {
      await openSheet(page, rows, { reminders })
      await page.locator('[data-id="renew"] .when').click()
      await page.screenshot({ path: `${dir}/reminder-${colorScheme}.png` })
    })
    test("settings", async ({ page }) => {
      await openSheet(page, rows, { reminders })
      await page.getByRole("button", { name: "Settings" }).click()
      await page.screenshot({ path: `${dir}/settings-${colorScheme}.png` })
    })
    test("narrow", async ({ page }) => {
      await page.setViewportSize({ width: 420, height: 500 })
      await openSheet(page, rows, { reminders })
      await page.locator('[data-id="draft"] mark').dblclick()
      await page.screenshot({ path: `${dir}/narrow-${colorScheme}.png` })
    })
    test("panel", async ({ page }) => {
      await page.setViewportSize({ width: 340, height: 220 })
      await openPanel(page, [
        { id: "a", text: "Ask @priya about the March figures", category: "Work", at: Date.now(), nagMinutes: 10 },
        { id: "b", text: "Renew the car registration", category: "Home", at: Date.now(), nagMinutes: 30 },
      ])
      await page.getByRole("article").first().waitFor()
      await page.screenshot({ path: `${dir}/panel-${colorScheme}.png` })
    })
  })
}
