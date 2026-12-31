import type { Page } from "@playwright/test"
import type { Reminder } from "../src/backend"
import { calls, caretAtEndOf, expect, openSheet, row, screen, test } from "./fake-backend"

const category = (text: string, extra = {}) => row(text, 0, { kind: "category", ...extra })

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
  expect(lefts[1]! - lefts[0]!).toBe(30)
  expect(lefts[2]! - lefts[1]!).toBe(30)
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

const doubleClick = (page: Page, id: string) => page.locator(`[data-id="${id}"] .text`).dblclick({ position: { x: 5, y: 12 } })
const menu = (page: Page) => page.getByRole("dialog", { name: "Row" })

test("a double click offers highlight, reminder and moving for the whole row", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await doubleClick(page, "callthebank")
  for (const name of ["Remind me", "Cross off", "Move up", "Move down"]) {
    await expect(menu(page).getByRole("button", { name })).toBeVisible()
  }
  await page.getByRole("button", { name: "Highlight orange" }).click()
  await expect(page.locator("mark")).toHaveText("call the bank")
  await expect(menu(page)).toHaveCount(0)
})

test("nothing pops up when words are only selected or a row is only pointed at", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  const box = (await page.locator(".row .text").boundingBox())!
  await page.mouse.move(box.x + 2, box.y + 14)
  await page.mouse.down()
  await page.mouse.move(box.x + 60, box.y + 14, { steps: 4 })
  await page.mouse.up()
  await page.waitForTimeout(400)
  expect(await page.evaluate(() => getSelection()!.toString().length)).toBeGreaterThan(2)
  expect(await page.locator(".slip").count()).toBe(0)
  await expect(page.locator(".when")).toBeHidden()
})

test("a right click on selected words highlights only those words", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await doubleClick(page, "callthebank")
  await page.locator(".row .text").click({ button: "right", position: { x: 14, y: 12 } })
  await page.getByRole("button", { name: "Highlight amber" }).click()
  await expect(page.locator("mark")).toHaveText("call")
})

test("typing after a double click closes the menu and replaces the word", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await doubleClick(page, "callthebank")
  await expect(menu(page)).toBeVisible()
  await page.keyboard.type("visit")
  await expect(menu(page)).toHaveCount(0)
  expect(await screen(page)).toBe("visit the bank")
})

test("the menu moves a row line by line, across groups and sections", async ({ page }) => {
  await openSheet(page, [category("A"), row("a"), row("b", 1), category("B"), row("c")])
  await doubleClick(page, "b")
  await menu(page).getByRole("button", { name: "Move down" }).click()
  expect(await screen(page)).toBe("A\na\nB\nb\nc")
  await menu(page).getByRole("button", { name: "Move down" }).click()
  expect(await screen(page)).toBe("A\na\nB\nc\nb")
  await page.keyboard.press("Alt+ArrowUp")
  expect(await screen(page)).toBe("A\na\nB\nb\nc")
})

test("the menu opens beside a short row, so the rows under it stay in view", async ({ page }) => {
  await openSheet(page, [row("short"), row("below")])
  await doubleClick(page, "short")
  const box = (await menu(page).boundingBox())!
  const below = (await page.locator('[data-id="below"] .text').boundingBox())!
  expect(box.x).toBeGreaterThan(below.x + below.width)
})

test("a whole section selected with the mouse moves in and back with Tab", async ({ page }) => {
  await openSheet(page, [category("A"), row("one", 0, { content: [{ text: "one", highlight: "purple" }] }), row("two"), row("three", 1), row("four")])
  const from = (await page.locator('[data-id="one"] .text').boundingBox())!
  const to = (await page.locator('[data-id="four"] .text').boundingBox())!
  await page.mouse.move(from.x + 1, from.y + 12)
  await page.mouse.down()
  await page.mouse.move(to.x + to.width - 1, to.y + 14, { steps: 6 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  await page.keyboard.press("Tab")
  expect(await screen(page)).toBe("A\n  one\n  two\n    three\n  four")
  await page.keyboard.press("Tab")
  expect(await screen(page)).toBe("A\n    one\n    two\n      three\n    four")
  await page.keyboard.press("Shift+Tab")
  await page.keyboard.press("Shift+Tab")
  expect(await screen(page)).toBe("A\none\ntwo\n  three\nfour")
})

test("the menu indents and outdents", async ({ page }) => {
  await openSheet(page, [category("A"), row("a"), row("b")])
  await doubleClick(page, "b")
  await menu(page).getByRole("button", { name: "Indent" }).click()
  expect(await screen(page)).toBe("A\na\n  b")
  await menu(page).getByRole("button", { name: "Outdent" }).click()
  expect(await screen(page)).toBe("A\na\nb")
})

test("the menu files a row in another section", async ({ page }) => {
  await openSheet(page, [category("A"), row("a"), row("b"), category("B"), row("c")])
  await doubleClick(page, "a")
  await menu(page).getByRole("button", { name: "Move to section" }).click()
  await menu(page).getByRole("button", { name: "B" }).click()
  expect(await screen(page)).toBe("A\nb\nB\nc\na")
  await page.keyboard.press("Meta+z")
  expect(await screen(page)).toBe("A\na\nb\nB\nc")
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

const calendar = (page: Page) => page.getByRole("dialog", { name: "Reminder" })
const NOON = new Date(2026, 11, 30, 12, 10)
async function openCalendar(page: Page, reminder?: Omit<Reminder, "nextAt">) {
  await page.clock.setFixedTime(NOON)
  const reminders: Record<string, Reminder> = reminder ? { callthebank: { ...reminder, nextAt: reminder.at } } : {}
  await openSheet(page, [row("call the bank")], { reminders })
  await caretAtEndOf(page, "call")
  await page.keyboard.press("Meta+r")
  await expect(calendar(page)).toBeVisible()
}

test("Remind me opens a calendar, and a day, a time and a repeat are picked there", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await page.clock.setFixedTime(NOON)
  await doubleClick(page, "callthebank")
  await menu(page).getByRole("button", { name: "Remind me" }).click()
  await expect(calendar(page).getByText("December 2026")).toBeVisible()
  await calendar(page).getByRole("button", { name: "Next month" }).click()
  await calendar(page).getByRole("button", { name: "Thursday, January 14, 2027" }).click()
  await calendar(page).getByLabel("Time").click()
  await calendar(page).getByRole("button", { name: "3:30 PM", exact: true }).click()
  await calendar(page).getByRole("button", { name: "Does not repeat" }).click()
  await calendar(page).getByRole("button", { name: "Weekly on Thursday" }).click()
  await calendar(page).getByRole("button", { name: "15", exact: true }).last().click()
  await calendar(page).getByRole("button", { name: "Set" }).click()
  expect(await calls(page, "set_reminder")).toEqual([
    { id: "callthebank", at: +new Date(2027, 0, 14, 15, 30), nagMinutes: 15, repeat: "weekly" },
  ])
  await expect(calendar(page)).toHaveCount(0)
  await expect(page.locator(".row .when")).toHaveText("Jan 14, weekly")
})

test("the calendar works from the keyboard", async ({ page }) => {
  await openCalendar(page)
  await page.keyboard.press("ArrowDown")
  await page.keyboard.press("ArrowRight")
  await page.keyboard.press("Enter")
  expect((await calls(page, "set_reminder"))[0]).toMatchObject({ at: +new Date(2027, 0, 7, 13), repeat: null })
})

test("a time can be typed, on the chosen day or from now", async ({ page }) => {
  await openCalendar(page)
  await calendar(page).getByRole("button", { name: "Thursday, December 31, 2026" }).click()
  await calendar(page).getByLabel("Time").fill("4:15")
  await page.keyboard.press("Enter")
  expect((await calls(page, "set_reminder"))[0]).toMatchObject({ at: +new Date(2026, 11, 31, 16, 15) })
  await page.keyboard.press("Meta+r")
  await calendar(page).getByLabel("Time").fill("in 20m")
  await page.keyboard.press("Enter")
  expect((await calls(page, "set_reminder"))[1]).toMatchObject({ at: +NOON + 20 * 60_000 })
})

test("the calendar never sets a time that has passed", async ({ page }) => {
  await openCalendar(page)
  await expect(calendar(page).getByRole("button", { name: "Tuesday, December 29, 2026" })).toBeDisabled()
  await calendar(page).getByLabel("Time").fill("9am")
  await expect(calendar(page).getByRole("button", { name: "Already passed" })).toBeDisabled()
  await page.keyboard.press("Enter")
  expect(await calls(page, "set_reminder")).toEqual([])
})

test("a set reminder opens on its own day, and can be removed", async ({ page }) => {
  await openCalendar(page, { at: +new Date(2027, 1, 3, 9), nagMinutes: 30, repeat: "monthly" })
  await expect(calendar(page).getByText("February 2027")).toBeVisible()
  await expect(calendar(page).getByLabel("Time")).toHaveValue("9 AM")
  await expect(calendar(page).getByRole("button", { name: "Repeat Monthly on day 3" })).toBeVisible()
  await calendar(page).getByRole("button", { name: "Remove" }).click()
  expect(await calls(page, "clear_reminder")).toEqual([{ id: "callthebank" }])
})

test("a due reminder can be answered from its row", async ({ page }) => {
  await openCalendar(page, { at: +NOON - 60_000, nagMinutes: 10, repeat: "daily" })
  await calendar(page).getByRole("button", { name: "Got it" }).click()
  expect(await calls(page, "answer_reminder")).toEqual([{ id: "callthebank" }])
})

test("the calendar fits the smallest window and never jumps in height", async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 500 })
  await openCalendar(page, { at: +new Date(2027, 1, 3, 9), nagMinutes: 30, repeat: "yearly" })
  const size = async () => {
    await page.waitForTimeout(200)
    return calendar(page).evaluate((element) => {
      const { top, bottom, height } = element.getBoundingClientRect()
      return { inside: top >= 0 && bottom <= innerHeight, height, hidden: element.scrollHeight - element.clientHeight + element.scrollWidth - element.clientWidth }
    })
  }
  const first = await size()
  expect(first).toMatchObject({ inside: true, hidden: 0 })
  await calendar(page).getByRole("button", { name: "Next month" }).click()
  expect(await size()).toEqual(first)
  await calendar(page).getByLabel("Time").click()
  expect(await size()).toEqual(first)
  await calendar(page).getByRole("button", { name: /^Repeat/ }).click()
  expect(await size()).toEqual(first)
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
  await page.mouse.move(x + levels * 30, target.y + 4, { steps: 5 })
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

test("a reminder time is always beside its row", async ({ page }) => {
  const later = Date.now() + 3_600_000
  await openSheet(page, [row("due"), row("later")], {
    reminders: { due: { at: 1, nagMinutes: 10, nextAt: 1 }, later: { at: later, nagMinutes: 10, nextAt: later } },
  })
  await expect(page.locator('[data-id="due"] .when')).toHaveCSS("opacity", "1")
  await expect(page.locator('[data-id="later"] .when')).toHaveCSS("opacity", "1")
  await expect(page.locator('[data-id="later"] .when')).toHaveText(/\d/)
})

test("the toolbar steps back while typing and returns with the mouse", async ({ page }) => {
  await openSheet(page, [row("a")])
  await caretAtEndOf(page, "a")
  await page.keyboard.type("b")
  await expect(page.locator(".bar")).toHaveCSS("opacity", "0")
  await page.mouse.move(200, 300)
  await expect(page.locator(".bar")).toHaveCSS("opacity", "1")
})

const sections = [
  category("Kitchen"), row("tiles"), row("samples", 1),
  category("Lisbon"), row("flights to book soon"), row("passport", 1),
  category("Garden"), row("ferns"),
]
const LONG = "a long row that keeps going until it has to wrap onto another line because nobody writes short notes all day long"
const sizeOf = (page: Page, id: string) =>
  page.locator(`[data-id="${id}"] .text`).evaluate((element) => parseFloat(getComputedStyle(element).fontSize))

/** The brightest point of the painted light, 0 to 1, over the whole window or only behind text. */
const light = (page: Page, where: "window" | "text") =>
  page.evaluate((area) => {
    const canvas = document.querySelector<HTMLCanvasElement>(".backdrop canvas")!
    const context = canvas.getContext("2d")!
    const scale = canvas.width / innerWidth
    const boxes = area === "window"
      ? [new DOMRect(0, 0, innerWidth, innerHeight)]
      : [...document.querySelectorAll(".row > .text, .row > .when.is-set, .what")].map((element) => element.getBoundingClientRect())
    const linear = (value: number) => (value <= 10 ? value / 3295 : ((value / 255 + 0.055) / 1.055) ** 2.4)
    let brightest = 0
    for (const { left, top, right, bottom } of boxes) {
      const [y, end] = [Math.max(0, top), Math.min(innerHeight, bottom)]
      if (end - y < 1 || right - left < 1) continue
      const { data } = context.getImageData(left * scale, y * scale, (right - left) * scale, (end - y) * scale)
      for (let i = 0; i < data.length; i += 4) {
        brightest = Math.max(brightest, 0.2126 * linear(data[i]!) + 0.7152 * linear(data[i + 1]!) + 0.0722 * linear(data[i + 2]!))
      }
    }
    return brightest
  }, where)
const DARK_ENOUGH = 0.012

test("a blade of light crosses the midnight background", async ({ page }) => {
  await openSheet(page, sections)
  await expect.poll(() => light(page, "window")).toBeGreaterThan(0.3)
  expect(await light(page, "text")).toBeLessThan(DARK_ENOUGH)
})

for (const [width, height] of [[420, 500], [720, 820], [1500, 900]] as const) {
  test(`the light moves aside for long rows at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    const long = Array.from({ length: 30 }, (_, i) => row(`${i} ${LONG}`, i % 3))
    const at = Date.now() + 3_600_000
    await openSheet(page, [category("A long section title that wraps"), ...long], {
      reminders: Object.fromEntries(long.map(({ id }) => [id, { at, nagMinutes: 10, nextAt: at }])),
    })
    await expect.poll(() => light(page, "text")).toBeLessThan(DARK_ENOUGH)
    await page.locator(".page").evaluate((element) => element.scrollTo(0, 400))
    await expect.poll(() => light(page, "text")).toBeLessThan(DARK_ENOUGH)
  })
}

test("typing a row longer moves the light out of its way", async ({ page }) => {
  await openSheet(page, [row("a")])
  await caretAtEndOf(page, "a")
  await page.keyboard.type(LONG)
  await expect.poll(() => light(page, "text")).toBeLessThan(DARK_ENOUGH)
})

test("the background stays the same midnight blue whatever the movement setting", async ({ page }) => {
  await openSheet(page, sections)
  const ground = () => page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(".backdrop canvas")!
    const context = canvas.getContext("2d")!
    return [0, canvas.height - 1].map((y) => [...context.getImageData(2, y, 1, 1).data.slice(0, 3)])
  })
  const midnight = [7, 11, 29, 5, 7, 18]
  /** Gradients are dithered by one level. */
  const offBy = async () => Math.max(...(await ground()).flat().map((value, i) => Math.abs(value - midnight[i]!)))
  expect(await offBy()).toBeLessThanOrEqual(1)
  await setMovement(page, 100)
  expect(await offBy()).toBeLessThanOrEqual(1)
  await expect(page.locator(".backdrop")).toHaveCSS("filter", "none")
  expect((await calls(page, "set_settings")).at(-1)).toMatchObject({ settings: { movement: 100 } })
})

test("the dots barely show, so the page reads as dark blue", async ({ page }) => {
  await openSheet(page, sections)
  await page.waitForTimeout(300)
  const picture = (await page.screenshot({ clip: { x: 0, y: 120, width: 20, height: 500 } })).toString("base64")
  const blues = await page.evaluate(async (data) => {
    const image = new Image()
    image.src = `data:image/png;base64,${data}`
    await image.decode()
    const canvas = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height })
    const context = canvas.getContext("2d")!
    context.drawImage(image, 0, 0)
    const { data: pixels } = context.getImageData(0, 0, image.width, image.height)
    return Array.from({ length: pixels.length / 4 }, (_, i) => pixels[i * 4 + 2]!).sort((a, b) => a - b)
  }, picture)
  const page_ = blues[Math.floor(blues.length / 2)]!
  expect(blues.at(-1)! - page_).toBeGreaterThan(2)
  expect(blues.at(-1)! - page_).toBeLessThanOrEqual(12)
})

test("the blue beside the light never spreads wider than in the design", async ({ page }) => {
  await page.addInitScript(() => {
    const now = Date.now
    Object.assign(window, { later: 0 })
    Date.now = () => now() + (window as unknown as { later: number }).later
  })
  await openSheet(page, sections)
  await setMovement(page, 100)
  await page.waitForTimeout(1000)
  const widestAfter = (seconds: number) => page.evaluate(async (later) => {
    Object.assign(window, { later: later * 1000 })
    await new Promise((done) => setTimeout(done, 400))
    const canvas = document.querySelector<HTMLCanvasElement>(".backdrop canvas")!
    const { width, height } = canvas
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, width, height)
    let most = 0
    for (let y = 0; y < height; y += 10) {
      let x = 0
      const at = (channel: number) => data[(y * width + x) * 4 + channel]!
      while (x < width && at(2) < 38) x++
      const start = x
      while (x < width && at(0) < 150) x++
      if (x < width) most = Math.max(most, (x - start) / width)
    }
    return most
  }, seconds)
  const widths: number[] = []
  for (const seconds of [0, 20, 40, 60, 80, 100]) widths.push(await widestAfter(seconds))
  expect(Math.min(...widths)).toBeGreaterThan(0.02)
  expect(Math.max(...widths)).toBeLessThanOrEqual(0.075)
})

test("menus and settings are as dark as the page", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  const channels = (name: string) => page.getByRole("dialog", { name }).evaluate((element) =>
    getComputedStyle(element).backgroundColor.match(/\d+/g)!.map(Number))
  await doubleClick(page, "callthebank")
  const [red, green, blue] = await channels("Row")
  expect(red).toBeLessThanOrEqual(9)
  expect(green).toBeLessThanOrEqual(14)
  expect(blue).toBeLessThanOrEqual(34)
})

test("the section with the caret is large and the others step back", async ({ page }) => {
  await openSheet(page, sections)
  await page.locator('[data-id="passport"] .text').click()
  await expect.poll(() => sizeOf(page, "Lisbon")).toBeGreaterThan(40)
  await expect.poll(() => sizeOf(page, "Kitchen")).toBe(19)
  await expect.poll(() => sizeOf(page, "tiles")).toBe(13.5)
  await page.keyboard.press("ArrowDown")
  await expect.poll(() => sizeOf(page, "Garden")).toBeGreaterThan(40)
  await expect.poll(() => sizeOf(page, "Lisbon")).toBe(19)
})

test("a row clicked in a small section stays under the pointer while its section grows", async ({ page }) => {
  const many = ["One", "Two", "Three"].flatMap((name) => [
    category(name), ...Array.from({ length: 12 }, (_, i) => row(`${name} ${i}`)),
  ])
  await openSheet(page, many)
  await page.locator(".page").evaluate((element) => element.scrollTo(0, 250))
  const target = page.locator('[data-id="Two5"] .text')
  const before = (await target.boundingBox())!
  await page.mouse.click(before.x + 5, before.y + 8)
  await expect.poll(() => sizeOf(page, "Two5")).toBe(19)
  await page.waitForTimeout(500)
  const after = (await target.boundingBox())!
  expect(Math.abs(after.y - before.y)).toBeLessThan(10)
  await page.keyboard.type("!")
  expect(await target.textContent()).toContain("!")
})

test("a double click in a small section selects the word that was clicked", async ({ page }) => {
  await openSheet(page, sections)
  const box = (await page.locator('[data-id="flightstobooksoon"] .text').boundingBox())!
  await page.mouse.dblclick(box.x + box.width - 12, box.y + box.height / 2, { delay: 60 })
  await expect.poll(() => sizeOf(page, "flightstobooksoon")).toBe(19)
  expect(await page.evaluate(() => getSelection()!.toString().trim())).toBe("soon")
  await expect(menu(page)).toBeVisible()
})

test("search results are all the same size", async ({ page }) => {
  await openSheet(page, [category("A"), row("bank one"), category("B"), row("bank two")])
  await page.keyboard.press("Meta+f")
  await page.getByLabel("Find").fill("bank")
  await expect.poll(async () => [await sizeOf(page, "bankone"), await sizeOf(page, "banktwo")]).toEqual([15, 15])
})

const markOf = (page: Page, id: string) => page.locator(`[data-id="${id}"] .bullet .mark`).evaluate((mark) => {
  const { maskImage, webkitMaskImage, backgroundColor, width, opacity } = getComputedStyle(mark)
  const shown = opacity === "0" ? "0" : getComputedStyle(mark.parentElement!).opacity
  return { shape: maskImage || webkitMaskImage, color: backgroundColor, width, shown }
})

test("every point has a bullet without pointing at it, and subpoints have their own", async ({ page }) => {
  await openSheet(page, [row("main"), row("sub", 1), row("deeper", 2)])
  const [main, sub, deeper] = [await markOf(page, "main"), await markOf(page, "sub"), await markOf(page, "deeper")]
  for (const mark of [main, sub, deeper]) expect(mark.shown).toBe("1")
  expect(sub.shape).not.toBe(main.shape)
  expect(sub.color).not.toBe(main.color)
  expect(deeper).toEqual(sub)
})

test("a crossed off row shows a tick in place of its bullet", async ({ page }) => {
  await openSheet(page, [row("done", 0, { checked: true })])
  await expect(page.locator(".bullet .mark")).toHaveCSS("opacity", "0")
  await expect(page.locator(".bullet .tick")).toHaveCSS("opacity", "0.7")
})

test("bullets take the shape, color and size picked in settings", async ({ page }) => {
  await openSheet(page, [row("main"), row("sub", 1)])
  const before = { main: await markOf(page, "main"), sub: await markOf(page, "sub") }
  await page.getByRole("button", { name: "Menu" }).click()
  await page.getByRole("button", { name: "Settings" }).click()
  await page.getByRole("button", { name: "Bullets" }).click()
  await page.getByRole("button", { name: "diamond" }).click()
  await page.getByRole("button", { name: "Rose" }).click()
  const sub = await markOf(page, "sub")
  expect(sub.color).toBe("rgb(255, 111, 145)")
  expect(sub.shape).not.toBe(before.sub.shape)
  expect(await markOf(page, "main")).toEqual(before.main)

  await page.getByRole("button", { name: "Main points" }).click()
  await page.getByLabel("Any color").fill("120")
  await page.getByRole("button", { name: "large" }).click()
  expect(await markOf(page, "main")).toMatchObject({ color: "rgb(102, 255, 102)", width: "24px" })
  expect((await calls(page, "set_settings")).at(-1)).toMatchObject({ settings: { bullets: {
    main: { shape: "dot", color: "hsl(120 100% 70%)" }, sub: { shape: "diamond", color: "#ff6f91" }, size: "large",
  } } })
})

test("names suggested while tagging sit on a solid card", async ({ page }) => {
  await openSheet(page, [row("ask @sarah"), row("tell ")])
  await caretAtEndOf(page, "tell")
  await page.keyboard.type("@s")
  await expect(page.getByRole("listbox")).toHaveCSS("background-color", "rgb(8, 13, 32)")
})

test("a highlight is one rounded pill with dark text, even around a tagged person", async ({ page }) => {
  await openSheet(page, [row("ask @priya today")])
  await caretAtEndOf(page, "ask")
  await page.keyboard.press("Meta+1")
  const mark = page.locator("mark")
  await expect(mark).toHaveCount(1)
  await expect(mark).toHaveCSS("color", "rgb(12, 13, 18)")
  expect(await mark.evaluate((element) => parseFloat(getComputedStyle(element).borderTopLeftRadius))).toBeGreaterThan(5)
})

/** Where the light's bright edge is, in points, at a few heights. */
const edge = (page: Page) =>
  page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(".backdrop canvas")!
    const scale = canvas.width / innerWidth
    return [0.05, 0.2, 0.35].map((at) => {
      const { data } = canvas.getContext("2d")!.getImageData(0, Math.round(canvas.height * at), canvas.width, 1)
      let first = 0
      while (first < canvas.width && data[first * 4]! < 120) first++
      return first / scale
    })
  })
const furthest = (a: number[], b: number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i]!)))

async function setMovement(page: Page, value: number) {
  await page.getByRole("button", { name: "Menu" }).click()
  await page.getByRole("button", { name: "Settings" }).click()
  await page.getByLabel("Movement").fill(String(value))
  await page.keyboard.press("Escape")
}

test("the light drifts, too slowly to notice in a second but plainly within a minute", async ({ page }) => {
  await page.clock.install({ time: 0 })
  await openSheet(page, sections)
  await page.clock.runFor(3000)
  const seen = [await edge(page)]
  for (let i = 0; i < 40; i++) {
    await page.clock.runFor(1000)
    seen.push(await edge(page))
  }
  const steps = seen.slice(1).map((now, i) => furthest(now, seen[i]!))
  expect(Math.max(...steps)).toBeLessThan(5)
  expect(Math.max(...seen.map((now) => furthest(now, seen[0]!)))).toBeGreaterThan(12)
})

test("the light never drifts over the text", async ({ page }) => {
  await page.clock.install({ time: 0 })
  await openSheet(page, Array.from({ length: 12 }, (_, i) => row(`${i} ${LONG}`)))
  await setMovement(page, 100)
  for (let i = 0; i < 24; i++) {
    await page.clock.runFor(6000)
    expect(await light(page, "text")).toBeLessThan(DARK_ENOUGH)
  }
})

test("the light holds still when Reduce Motion is on", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.clock.install({ time: 0 })
  await openSheet(page, sections)
  await page.clock.runFor(2000)
  const before = await edge(page)
  await page.clock.runFor(40_000)
  expect(await edge(page)).toEqual(before)
})

test("the light holds still when movement is set to zero", async ({ page }) => {
  await page.clock.install({ time: 0 })
  await openSheet(page, sections)
  await setMovement(page, 0)
  await page.clock.runFor(3000)
  const before = await edge(page)
  await page.clock.runFor(40_000)
  expect(await edge(page)).toEqual(before)
})

for (const [name, rows] of [["short", sections], ["long", Array.from({ length: 12 }, (_, i) => row(`${i} ${LONG}`))]] as const) {
  test(`an idle sheet of ${name} rows redraws only a few times a second`, async ({ page }) => {
    await page.addInitScript(() => {
      const ask = window.requestAnimationFrame.bind(window)
      Object.assign(window, { frames_: 0 })
      window.requestAnimationFrame = (callback) => ask((now) => ((window as unknown as { frames_: number }).frames_++, callback(now)))
    })
    await openSheet(page, [...rows])
    await setMovement(page, 100)
    await page.waitForTimeout(1500)
    const count = () => page.evaluate(() => (window as unknown as { frames_: number }).frames_)
    const before = await count()
    await page.waitForTimeout(3000)
    expect((await count()) - before).toBeLessThan(3 * 8)
  })
}

const folded = [category("Trip", { collapsed: true }), row("book"), row("window seat", 1), row("pack", 0, { checked: true }), category("Other"), row("x")]
const peek = (page: Page) => page.getByRole("dialog", { name: "Folded rows" })

test("a folded section says what it holds, and an open one does not", async ({ page }) => {
  await openSheet(page, folded)
  await expect(page.locator('[data-id="Trip"] .count')).toHaveText("2 open, 1 done")
  await expect(page.locator('[data-id="Other"] .count')).toBeHidden()
})

test("resting the pointer on a folded section shows its rows until it leaves", async ({ page }) => {
  await openSheet(page, folded)
  await page.locator('[data-id="Trip"] .text').hover()
  await expect(peek(page).getByRole("button")).toHaveText(["book", "window seat", "pack"])
  await expect(peek(page).getByRole("button", { name: "pack" })).toHaveAttribute("data-checked", "true")
  await peek(page).getByRole("button", { name: "book" }).hover()
  await page.waitForTimeout(400)
  await expect(peek(page)).toBeVisible()
  await page.mouse.move(400, 780)
  await expect(peek(page)).toHaveCount(0)
  await expect(page.locator('[data-id="Trip"]')).toHaveAttribute("data-collapsed", "true")
})

test("passing over a folded section does not flash the preview", async ({ page }) => {
  await openSheet(page, folded)
  await page.locator('[data-id="Trip"] .text').hover()
  await page.waitForTimeout(80)
  await page.mouse.move(400, 780)
  await page.waitForTimeout(400)
  await expect(peek(page)).toHaveCount(0)
})

test("a line in the preview opens the section there", async ({ page }) => {
  await openSheet(page, folded)
  await page.locator('[data-id="Trip"] .count').hover()
  await peek(page).getByRole("button", { name: "book" }).click()
  await page.keyboard.type("!")
  expect(await screen(page)).toBe("Trip\nbook!\n  window seat\npack\nOther\nx")
  await expect(peek(page)).toHaveCount(0)
})

const many = [category("Top"), ...Array.from({ length: 60 }, (_, i) => row(`line ${i}`, i % 3))]
const boxOf = async (page: Page, text: string) => (await page.locator(".row > .text", { hasText: new RegExp(`^${text}$`) }).boundingBox())!
const pinch = (page: Page, x: number, y: number, scales: number[]) =>
  page.locator(".page").evaluate((element, { x, y, scales }) => {
    const send = (type: string, scale: number) =>
      element.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale, clientX: x, clientY: y }))
    send("gesturestart", 1)
    scales.forEach((scale) => send("gesturechange", scale))
  }, { x, y, scales })

test("a pinch zooms far in and far out, and keeps what is under the pointer there", async ({ page }) => {
  await openSheet(page, many)
  await page.locator(".page").evaluate((element) => element.scrollTo(0, 300))
  const before = await boxOf(page, "line 15")
  const x = before.x + 4
  const y = before.y + before.height / 2
  const steps = Array.from({ length: 80 }, (_, i) => 1 + (i + 1) / 10)
  await pinch(page, x, y, steps)
  const large = await boxOf(page, "line 15")
  expect(large.height / before.height).toBeCloseTo(9, 1)
  expect(Math.abs(large.y + large.height / 2 - y)).toBeLessThan(3)
  expect(Math.abs(large.x + 4 * 9 - x)).toBeLessThan(3)
  await pinch(page, x, y, [0.02])
  expect((await boxOf(page, "line 15")).height / before.height).toBeCloseTo(0.18, 1)
})

test("zooming never wraps a line differently", async ({ page }) => {
  await openSheet(page, [row("w", 0, { content: [{ text: "a few words that need more than one line ".repeat(4) }] })])
  const lines = () => page.locator(".row > .text").evaluate((element) => {
    const range = document.createRange()
    range.selectNodeContents(element)
    const scale = element.getBoundingClientRect().height / (element as HTMLElement).offsetHeight
    return [Math.round(range.getBoundingClientRect().height / scale), (element as HTMLElement).offsetWidth]
  })
  const before = await lines()
  await pinch(page, 100, 100, [2.37])
  expect(await lines()).toEqual(before)
  await pinch(page, 100, 100, [0.2])
  expect(await lines()).toEqual(before)
})

test("see everything fits every row, and the percentage goes back to full size", async ({ page }) => {
  await openSheet(page, many)
  await page.keyboard.press("Meta+Shift+0")
  await expect(page.locator(".scale")).toBeVisible()
  await expect.poll(async () => { const { y, height } = await boxOf(page, "line 59"); return y + height }).toBeLessThan(760)
  expect((await boxOf(page, "Top")).y).toBeGreaterThan(40)
  await page.locator(".scale").click()
  await expect(page.locator(".scale")).toHaveCount(0)
})

test("the keyboard and the wheel zoom, and it is kept for next time", async ({ page }) => {
  await openSheet(page, many)
  await page.keyboard.press("Meta+Equal")
  await page.keyboard.press("Meta+Equal")
  await expect(page.locator(".scale")).toHaveText("156%")
  await page.keyboard.press("Meta+Minus")
  await expect(page.locator(".scale")).toHaveText("125%")
  await page.waitForTimeout(400)
  await page.reload()
  await expect(page.locator(".scale")).toHaveText("125%")
  await page.keyboard.press("Meta+0")
  await expect(page.locator(".scale")).toHaveCount(0)
  await page.mouse.move(200, 300)
  await page.keyboard.down("Meta")
  await page.waitForTimeout(100)
  await page.mouse.wheel(0, 300)
  await expect(page.locator(".scale")).toHaveText("47%")
  await page.keyboard.up("Meta")
})

test("typing, clicking and dragging land in the right place at any zoom", async ({ page }) => {
  for (const scale of [0.5, 1.8]) {
    await page.goto("about:blank")
    await openSheet(page, [row("a"), row("b"), row("c")])
    await pinch(page, 60, 60, [scale])
    const b = await boxOf(page, "b")
    await page.mouse.click(b.x + b.width - 1, b.y + b.height / 2)
    await page.keyboard.type("!")
    expect(await screen(page)).toBe("a\nb!\nc")
    const bullet = (await page.locator('[data-id="c"] .bullet').boundingBox())!
    const a = await boxOf(page, "a")
    await page.mouse.move(bullet.x + bullet.width / 2, bullet.y + bullet.height / 2)
    await page.mouse.down()
    await page.mouse.move(bullet.x + bullet.width / 2, a.y + 2, { steps: 5 })
    await page.waitForTimeout(60)
    const line = (await page.locator(".drop-line").boundingBox())!
    expect(Math.abs(line.x - a.x)).toBeLessThan(2)
    expect(Math.abs(line.y - a.y)).toBeLessThan(12)
    await page.mouse.up()
    expect(await screen(page)).toBe("c\na\nb!")
  }
})

test("zooming keeps the dots as far apart or further, so the blue never gets lighter", async ({ page }) => {
  await openSheet(page, many)
  for (const scale of [0.3, 0.55, 1.7, 5]) {
    await pinch(page, 100, 100, [scale])
    const gap = await page.locator(".backdrop").evaluate((element) => parseFloat(getComputedStyle(element, "::after").backgroundSize))
    expect(gap).toBeGreaterThanOrEqual(9)
    expect(gap).toBeLessThan(18)
  }
})

const secret = [category("Private"), row("salary"), row("offer", 1), category("Open"), row("x")]
const textOf = (page: Page, id: string) => page.locator(`[data-id="${id}"] > .text`)

test("a blurred section keeps its name and shape, and clicking it lets you read and type", async ({ page }) => {
  await openSheet(page, secret)
  await doubleClick(page, "salary")
  await menu(page).getByRole("button", { name: "Blur section" }).click()
  await expect(textOf(page, "salary")).toHaveCSS("filter", /blur/)
  await expect(textOf(page, "offer")).toHaveCSS("filter", /blur/)
  await expect(textOf(page, "Private")).toHaveCSS("filter", "none")
  await expect(textOf(page, "x")).toHaveCSS("filter", "none")

  await textOf(page, "offer").click()
  await expect(textOf(page, "salary")).toHaveCSS("filter", "none")
  await page.keyboard.press("Meta+ArrowRight")
  await page.keyboard.type("!")
  await expect(textOf(page, "offer")).toHaveText("offer!")

  await textOf(page, "x").click()
  await expect(textOf(page, "salary")).toHaveCSS("filter", /blur/)
})

test("the eye beside the name reveals a blurred section and hides it again", async ({ page }) => {
  await openSheet(page, [category("Private", { blurred: true }), ...secret.slice(1)])
  await page.getByRole("button", { name: "Reveal" }).click()
  await expect(textOf(page, "salary")).toHaveCSS("filter", "none")
  await page.getByRole("button", { name: "Blur again" }).click()
  await expect(textOf(page, "salary")).toHaveCSS("filter", /blur/)
  await page.getByRole("button", { name: "Reveal" }).click()
  await page.evaluate(() => window.dispatchEvent(new Event("blur")))
  await expect(textOf(page, "salary")).toHaveCSS("filter", /blur/)
})

test("blurred rows stay blurred in the folded preview and the reminders list", async ({ page }) => {
  const at = Date.now() + 3_600_000
  await openSheet(page, [category("Private", { blurred: true, collapsed: true }), ...secret.slice(1)], {
    reminders: { salary: { at, nagMinutes: 10, nextAt: at } },
  })
  await textOf(page, "Private").hover()
  await expect(peek(page).getByText("salary")).toHaveCSS("filter", /blur/)
  await page.mouse.move(400, 740)
  await page.getByRole("button", { name: "Reminders" }).click()
  await expect(page.locator(".item b")).toHaveCSS("filter", /blur/)
})
