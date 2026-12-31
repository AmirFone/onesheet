import type { Page } from "@playwright/test"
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
  expect(lefts[1]! - lefts[0]!).toBe(24)
  expect(lefts[2]! - lefts[1]!).toBe(24)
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

test("the arrow folds and the bullet crosses off", async ({ page }) => {
  await openSheet(page, [row("a"), row("b", 1), row("c")])
  await page.locator('[data-id="a"]').hover()
  await page.locator('[data-id="a"] .fold').click()
  expect(await screen(page)).toBe("a\nc")
  await page.locator('[data-id="c"] .bullet').click()
  await expect(page.locator('[data-id="c"] .text')).toHaveCSS("text-decoration-line", "line-through")
  await page.getByRole("button", { name: "Menu" }).click()
  await page.getByRole("button", { name: "Hide crossed off" }).click()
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

  await page.keyboard.press("Meta+f")
  await page.getByRole("button", { name: "@sarah 2" }).click()
  expect(await screen(page)).toBe("ask @sarah\ntell @sarah now")
})

test("a reminder is set on a row from its clock", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await page.locator(".row").hover()
  await page.locator(".row .when").click()
  await page.getByLabel("When").fill("in 20m")
  await page.getByRole("button", { name: "15", exact: true }).click()
  await page.locator(".confirm").click()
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
  await page.getByRole("button", { name: "Menu" }).click()
  await page.getByRole("button", { name: "Settings" }).click()
  expect(await page.locator("[title], select, input[type=date], input[type=time]").count()).toBe(0)
  const suppressed = await page.locator(".row .text").evaluate((element) =>
    !element.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })))
  expect(suppressed).toBe(true)
})

/** Grabs one row's bullet and lets go just above another row, shifted sideways by `levels`. */
async function drag(page: Page, id: string, above: string, levels = 0) {
  const bullet = (await page.locator(`[data-id="${id}"] .bullet`).boundingBox())!
  const target = (await page.locator(`[data-id="${above}"]`).boundingBox())!
  const x = bullet.x + bullet.width / 2
  await page.mouse.move(x, bullet.y + bullet.height / 2)
  await page.mouse.down()
  await page.mouse.move(x + levels * 24, target.y + 4, { steps: 5 })
  await expect(page.locator(".drop-line")).toBeVisible()
}

const sample = [row("a"), row("b"), row("b2", 1), row("c"), row("c2", 1)]

test("dragging a bullet moves the row and everything under it", async ({ page }) => {
  await openSheet(page, sample)
  await drag(page, "c", "a")
  await page.mouse.up()
  expect(await screen(page)).toBe("c\n  c2\na\nb\n  b2")
  await expect(page.locator('[data-id="c"]')).toHaveAttribute("data-checked", "false")
  await expect.poll(async () => (await calls(page, "save_rows")).at(-1)?.rows).toMatchObject([{ id: "c" }, { id: "c2" }, {}, {}, {}])
  await page.keyboard.press("Meta+z")
  expect(await screen(page)).toBe("a\nb\n  b2\nc\n  c2")
})

test("dragging further right nests the row", async ({ page }) => {
  await openSheet(page, sample)
  await drag(page, "c", "b", 1)
  await page.mouse.up()
  expect(await screen(page)).toBe("a\n  c\n    c2\nb\n  b2")
})

test("Escape lets go of a dragged row without moving it", async ({ page }) => {
  await openSheet(page, sample)
  await drag(page, "c", "a")
  await page.keyboard.press("Escape")
  await page.mouse.up()
  expect(await screen(page)).toBe("a\nb\n  b2\nc\n  c2")
  await expect(page.locator(".drop-line")).toHaveCount(0)
  await expect(page.locator(".is-dragged")).toHaveCount(0)
})

test("a number key highlights the whole row without selecting anything", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await caretAtEndOf(page, "call")
  await page.keyboard.press("Meta+3")
  await expect(page.locator("mark")).toHaveText("call the bank")
  await expect(page.locator("mark")).toHaveAttribute("data-color", "purple")
  await page.keyboard.press("Meta+3")
  await expect(page.locator("mark")).toHaveCount(0)
})

test("a reminder time shows on hover, and always once it is due", async ({ page }) => {
  const later = Date.now() + 3_600_000
  await openSheet(page, [row("due"), row("later")], {
    reminders: { due: { at: 1, nagMinutes: 10, nextAt: 1 }, later: { at: later, nagMinutes: 10, nextAt: later } },
  })
  await expect(page.locator('[data-id="due"] .when span')).toHaveCSS("opacity", "1")
  await expect(page.locator('[data-id="later"] .when span')).toHaveCSS("opacity", "0")
  await page.locator('[data-id="later"]').hover()
  await expect(page.locator('[data-id="later"] .when span')).toHaveCSS("opacity", "1")
})

test("the toolbar steps back while typing and returns with the mouse", async ({ page }) => {
  await openSheet(page, [row("a")])
  await caretAtEndOf(page, "a")
  await page.keyboard.type("b")
  await expect(page.locator(".bar")).toHaveCSS("opacity", "0")
  await page.mouse.move(200, 300)
  await expect(page.locator(".bar")).toHaveCSS("opacity", "1")
})

test("the steel rod catches the light where the pointer is", async ({ page }) => {
  await openSheet(page, [row("a")])
  await page.mouse.move(210, 300)
  await expect.poll(() => page.locator(".rod").evaluate((rod) => rod.style.getPropertyValue("--light"))).toBe("210px")
})
