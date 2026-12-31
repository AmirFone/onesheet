import type { Page } from "@playwright/test"
import { openPanel, openSheet, test } from "../e2e/fake-backend"
import { reminders, rows } from "./sample"

async function openSample(page: Page) {
  await openSheet(page, rows, { reminders })
  await page.locator('[data-id="here"] .text').click()
  await page.waitForTimeout(1500)
}

const dir = "docs/screenshots"
test.use({ deviceScaleFactor: 2, viewport: { width: 720, height: 820 } })
const shot = (name: string) => ({ path: `${dir}/${name}.png` })

test("sheet", async ({ page }) => {
  await openSample(page)
  await page.screenshot(shot("sheet"))
})
test("reminder", async ({ page }) => {
  await openSample(page)
  await page.locator('[data-id="send"]').hover()
  await page.locator('[data-id="send"] .when').click()
  await page.waitForTimeout(300)
  await page.screenshot(shot("reminder"))
})
test("settings", async ({ page }) => {
  await openSample(page)
  await page.getByRole("button", { name: "Menu" }).click()
  await page.getByRole("button", { name: "Settings" }).click()
  await page.waitForTimeout(300)
  await page.screenshot(shot("settings"))
})
test("bullets", async ({ page }) => {
  await openSample(page)
  await page.getByRole("button", { name: "Menu" }).click()
  await page.getByRole("button", { name: "Settings" }).click()
  await page.getByRole("button", { name: "Bullets" }).click()
  await page.waitForTimeout(300)
  await page.screenshot(shot("bullets"))
})
test("folded", async ({ page }) => {
  await openSample(page)
  await page.locator('[data-kind="category"]', { hasText: "Kitchen" }).hover()
  await page.locator('[data-kind="category"]', { hasText: "Kitchen" }).locator(".fold").click()
  await page.mouse.move(600, 700)
  await page.waitForTimeout(100)
  await page.locator('[data-kind="category"] .text', { hasText: "Kitchen" }).hover()
  await page.waitForTimeout(700)
  await page.screenshot(shot("folded"))
})
for (const [name, steps] of [["zoomed-out", -3], ["zoomed-in", 5]] as const) {
  test(name, async ({ page }) => {
    await openSample(page)
    for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(steps < 0 ? "Meta+Minus" : "Meta+Equal")
    await page.waitForTimeout(1500)
    await page.screenshot(shot(name))
  })
}
test("blurred", async ({ page }) => {
  await openSample(page)
  await page.keyboard.press("Meta+Shift+B")
  await page.waitForTimeout(1500)
  await page.screenshot(shot("blurred"))
})
test("drag", async ({ page }) => {
  await openSample(page)
  const bullet = (await page.locator('[data-kind="note"]', { hasText: "Find a place" }).locator(".bullet").boundingBox())!
  const target = (await page.locator('[data-id="send"]').boundingBox())!
  await page.mouse.move(bullet.x + 11, bullet.y + 14)
  await page.mouse.down()
  await page.mouse.move(bullet.x + 20, target.y + 4, { steps: 6 })
  await page.waitForTimeout(100)
  await page.screenshot(shot("drag"))
})
test("menu", async ({ page }) => {
  await openSample(page)
  await page.locator('[data-id="here"] .text').dblclick({ position: { x: 60, y: 14 } })
  await page.waitForTimeout(300)
  await page.screenshot(shot("menu"))
})
test("narrow", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 500 })
  await openSample(page)
  await page.locator('[data-id="here"] .text').dblclick({ position: { x: 12, y: 14 } })
  await page.waitForTimeout(500)
  await page.screenshot(shot("narrow"))
})
test("panel", async ({ page }) => {
  await page.setViewportSize({ width: 340, height: 200 })
  await openPanel(page, [
    { id: "a", text: "Ask @priya who did her counters", category: "Kitchen", blurred: false, at: Date.now(), nagMinutes: 10 },
    { id: "b", text: "Call the electrician", category: "Kitchen", blurred: false, at: Date.now(), nagMinutes: 30 },
  ])
  await page.getByRole("article").first().waitFor()
  const { height } = (await page.locator(".due").boundingBox())!
  await page.setViewportSize({ width: 340, height: Math.ceil(height) })
  await page.waitForTimeout(800)
  await page.screenshot(shot("panel"))
})
