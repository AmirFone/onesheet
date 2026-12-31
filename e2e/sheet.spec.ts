import type { Page } from "@playwright/test"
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

test("a reminder is set from the row menu", async ({ page }) => {
  await openSheet(page, [row("call the bank")])
  await doubleClick(page, "callthebank")
  await menu(page).getByRole("button", { name: "Remind me" }).click()
  const popup = page.getByRole("dialog", { name: "Reminder" })
  expect(await popup.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0)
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

test("bullets stay out of sight until a row is pointed at", async ({ page }) => {
  await openSheet(page, sections)
  await page.mouse.move(600, 740)
  await expect(page.locator('[data-id="tiles"] .bullet')).toHaveCSS("opacity", "0")
  await page.locator('[data-id="tiles"]').hover()
  await expect(page.locator('[data-id="tiles"] .bullet')).toHaveCSS("opacity", "1")
})

test("names suggested while tagging sit on a solid card", async ({ page }) => {
  await openSheet(page, [row("ask @sarah"), row("tell ")])
  await caretAtEndOf(page, "tell")
  await page.keyboard.type("@s")
  await expect(page.getByRole("listbox")).toHaveCSS("background-color", "rgb(18, 25, 51)")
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
