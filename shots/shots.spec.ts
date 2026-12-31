import { openPanel, openSheet, test } from "../e2e/fake-backend"
import { reminders, rows } from "./sample"

const dir = "docs/screenshots"
for (const colorScheme of ["light", "dark"] as const) {
  test.describe(colorScheme, () => {
    test.use({ colorScheme, deviceScaleFactor: 2, viewport: { width: 720, height: 820 } })
    const shot = (name: string) => ({ path: `${dir}/${name}-${colorScheme}.png` })

    test("sheet", async ({ page }) => {
      await openSheet(page, rows, { reminders })
      await page.screenshot(shot("sheet"))
    })
    test("reminder", async ({ page }) => {
      await openSheet(page, rows, { reminders })
      await page.locator('[data-id="send"]').hover()
      await page.locator('[data-id="send"] .when').click()
      await page.screenshot(shot("reminder"))
    })
    test("settings", async ({ page }) => {
      await openSheet(page, rows, { reminders })
      await page.getByRole("button", { name: "Menu" }).click()
      await page.getByRole("button", { name: "Settings" }).click()
      await page.screenshot(shot("settings"))
    })
    test("drag", async ({ page }) => {
      await openSheet(page, rows, { reminders })
      const bullet = (await page.locator('[data-kind="note"]', { hasText: "What grows in" }).locator(".bullet").boundingBox())!
      const target = (await page.locator('[data-id="send"]').boundingBox())!
      await page.mouse.move(bullet.x + 11, bullet.y + 14)
      await page.mouse.down()
      await page.mouse.move(bullet.x + 20, target.y + 4, { steps: 6 })
      await page.waitForTimeout(100)
      await page.screenshot(shot("drag"))
    })
    test("menu", async ({ page }) => {
      await openSheet(page, rows, { reminders })
      await page.getByRole("button", { name: "Reminders" }).click()
      await page.screenshot(shot("menu"))
    })
    test("narrow", async ({ page }) => {
      await page.setViewportSize({ width: 420, height: 500 })
      await openSheet(page, rows, { reminders })
      await page.locator('[data-id="ask2"] .text').dblclick({ position: { x: 12, y: 14 } })
      await page.screenshot(shot("narrow"))
    })
    test("panel", async ({ page }) => {
      await page.setViewportSize({ width: 340, height: 200 })
      await openPanel(page, [
        { id: "a", text: "Ask @priya who did her counters", category: "Kitchen", at: Date.now(), nagMinutes: 10 },
        { id: "b", text: "Call the electrician", category: "Kitchen", at: Date.now(), nagMinutes: 30 },
      ])
      await page.getByRole("article").first().waitFor()
      await page.screenshot(shot("panel"))
    })
  })
}
