import { calls, caretAtEndOf, expect, openSheet, row, screen, test } from "./fake-backend"

test("a list typed with Enter, Tab and Shift Tab looks the way it was typed", async ({ page }) => {
  await openSheet(page, [row("")])
  await page.locator(".row .text").click()
  await page.keyboard.type("Trip")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Tab")
  await page.keyboard.type("Book flights")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Tab")
  await page.keyboard.type("Window seat")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Shift+Tab")
  await page.keyboard.press("Shift+Tab")
  await page.keyboard.type("Call home")
  expect(await screen(page)).toBe("Trip\n  Book flights\n    Window seat\nCall home")

  await expect.poll(async () => (await calls(page, "save_rows")).at(-1)?.rows).toMatchObject([
    { indent: 0 }, { indent: 1 }, { indent: 2 }, { indent: 0, content: [{ text: "Call home" }] },
  ])
})

test("each level is drawn one step further right", async ({ page }) => {
  await openSheet(page, [row("a"), row("b", 1), row("c", 2)])
  const lefts = await page.locator(".row .text").evaluateAll((all) => all.map((e) => e.getBoundingClientRect().left))
  expect(lefts[1]! - lefts[0]!).toBe(26)
  expect(lefts[2]! - lefts[1]!).toBe(26)
})

test("empty Enter steps out, Backspace outdents, undo restores", async ({ page }) => {
  await openSheet(page, [row("a"), row("b", 1)])
  await caretAtEndOf(page, "b")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Enter")
  await page.keyboard.type("c")
  expect(await screen(page)).toBe("a\n  b\nc")
  await page.keyboard.press("Tab")
  expect(await screen(page)).toBe("a\n  b\n  c")
  await page.keyboard.press("Meta+ArrowLeft")
  await page.keyboard.press("Backspace")
  expect(await screen(page)).toBe("a\n  b\nc")
  await page.keyboard.press("Meta+z")
  expect(await screen(page)).toBe("a\n  b\n  c")
})

test("arrow keys walk past folded rows", async ({ page }) => {
  await openSheet(page, [row("a", 0, { collapsed: true }), row("hidden", 1), row("z")])
  await caretAtEndOf(page, "a")
  await page.keyboard.press("ArrowDown")
  await page.keyboard.type("!")
  expect(await screen(page)).toMatch(/^a\n(z!|!z)$/)
})

test("the arrow folds and the circle crosses off", async ({ page }) => {
  await openSheet(page, [row("a"), row("b", 1), row("c")])
  await page.locator('[data-id="a"] .fold').click()
  expect(await screen(page)).toBe("a\nc")
  await page.locator('[data-id="c"] .check').click()
  await expect(page.locator('[data-id="c"] .text')).toHaveCSS("text-decoration-line", "line-through")
  await page.getByRole("button", { name: "Hide done" }).click()
  await caretAtEndOf(page, "a")
  expect(await screen(page)).toBe("a")
})

test("typing in a parent row keeps its fold arrow", async ({ page }) => {
  await openSheet(page, [row("a"), row("b", 1)])
  await caretAtEndOf(page, "a")
  await page.keyboard.type("bc")
  await expect(page.locator('[data-id="a"] .fold')).toBeVisible()
})

test("selecting words offers highlight colors", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await page.locator(".row .text").dblclick({ position: { x: 14, y: 12 } })
  await page.getByRole("button", { name: "Highlight pink" }).click()
  await expect(page.locator("mark")).toHaveText("call")
  await expect(page.locator("mark")).toHaveAttribute("data-color", "pink")
})

test("typing # and a space makes a category", async ({ page }) => {
  await openSheet(page, [row("")])
  await page.locator(".row .text").click()
  await page.keyboard.type("# Work")
  await expect(page.locator(".row")).toHaveAttribute("data-kind", "category")
  await expect(page.locator(".row .text")).toHaveText("Work")
})

test("people are suggested while tagging, and filter the sheet", async ({ page }) => {
  await openSheet(page, [row("ask @sarah"), row("other"), row("tell ")])
  await caretAtEndOf(page, "tell")
  await page.keyboard.type("@s")
  await expect(page.getByRole("option", { name: "@sarah" })).toBeVisible()
  await page.keyboard.press("Enter")
  await page.keyboard.type("now")
  expect(await screen(page)).toBe("ask @sarah\nother\ntell @sarah now")

  await page.getByLabel("Find", { exact: true }).click()
  await page.getByRole("button", { name: "@sarah 2" }).click()
  expect(await screen(page)).toBe("ask @sarah\ntell @sarah now")
})

test("a reminder is set on a row from its margin", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await page.locator(".row").hover()
  await page.locator(".row .when").click()
  await page.getByLabel("When").fill("in 20m")
  await page.getByRole("button", { name: "15", exact: true }).click()
  await page.keyboard.press("Tab")
  await page.getByRole("button", { name: /^Remind me \w+day/ }).click()
  const [set] = await calls(page, "set_reminder")
  expect(set).toMatchObject({ id: "callthebank", nagMinutes: 15 })
  expect(Number(set!.at) - Date.now()).toBeGreaterThan(19 * 60_000)
  await expect(page.locator(".row .when")).toHaveClass(/is-set/)
})

test("crossing off from the reminder panel checks the row", async ({ page }) => {
  await openSheet(page, [row("call")], { reminders: { call: { at: 1, nagMinutes: 10, nextAt: 1 } } })
  await expect(page.locator(".when")).toHaveClass(/is-due/)
  await page.evaluate(() => window.emit("complete-row", "call"))
  await expect(page.locator(".row")).toHaveAttribute("data-checked", "true")
  await expect(page.locator(".when")).not.toHaveClass(/is-due/)
})

test("nothing opens a system menu or tooltip, which screen sharing would show", async ({ page }) => {
  await openSheet(page, [row("a")])
  await page.getByRole("button", { name: "Settings" }).click()
  expect(await page.locator("[title], select, input[type=date], input[type=time]").count()).toBe(0)
  const suppressed = await page.locator(".row .text").evaluate((element) =>
    !element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })))
  expect(suppressed).toBe(true)
})

test("typing stays quick on a sheet of 2,000 rows", async ({ page }) => {
  await openSheet(page, Array.from({ length: 2000 }, (_, i) => row(`row ${i} @sam`, i % 4)))
  await caretAtEndOf(page, "row 3 ")
  const started = Date.now()
  await page.keyboard.type("abcdefghijklmnopqrst")
  const perKey = (Date.now() - started) / 20
  console.log(`${perKey.toFixed(1)} ms per key`)
  expect(perKey).toBeLessThan(50)
})
