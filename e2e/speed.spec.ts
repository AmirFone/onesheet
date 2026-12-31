import { caretAtEndOf, expect, openSheet, row, test } from "./fake-backend"

test("typing stays quick on a sheet of 1,000 rows", async ({ page }) => {
  await openSheet(page, Array.from({ length: 1000 }, (_, i) => row(`row ${i} @sam`, i % 4)))
  await caretAtEndOf(page, "row 3 ")
  const started = Date.now()
  await page.keyboard.type("abcdefghijklmnopqrst")
  const perKey = (Date.now() - started) / 20
  console.log(`${perKey.toFixed(1)} ms per key`)
  expect(perKey).toBeLessThan(50)
})

test("moving between sections stays smooth on a sheet of 1,000 rows", async ({ page }) => {
  await openSheet(page, Array.from({ length: 1000 }, (_, i) => row(`row ${i}`, 0, i % 20 ? {} : { kind: "category" })))
  const frames = page.evaluate(() => new Promise<number>((resolve) => {
    let count = 0
    const end = performance.now() + 1000
    const tick = () => (count++, performance.now() < end ? requestAnimationFrame(tick) : resolve(count))
    tick()
  }))
  await page.locator('[data-id="row45"] .text').click()
  const perSecond = await frames
  console.log(`${perSecond} frames in a second`)
  expect(perSecond).toBeGreaterThan(20)
})
