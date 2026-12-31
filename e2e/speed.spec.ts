import { caretAtEndOf, expect, openSheet, row, test } from "./fake-backend"

test("typing stays quick on a sheet of 2,000 rows", async ({ page }) => {
  await openSheet(page, Array.from({ length: 2000 }, (_, i) => row(`row ${i} @sam`, i % 4)))
  await caretAtEndOf(page, "row 3 ")
  const started = Date.now()
  await page.keyboard.type("abcdefghijklmnopqrst")
  const perKey = (Date.now() - started) / 20
  console.log(`${perKey.toFixed(1)} ms per key`)
  expect(perKey).toBeLessThan(50)
})
