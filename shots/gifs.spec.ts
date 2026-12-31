import type { Locator, Page } from "@playwright/test"
import { execFileSync } from "node:child_process"
import { mkdirSync, writeFileSync } from "node:fs"
import { openPanel, openSheet, test } from "../e2e/fake-backend"
import { reminders, rows } from "./sample"

/** Records the page while `act` runs, each frame shown for as long as it really lasted. Needs ffmpeg. */
async function record(page: Page, name: string, width: number, folder: string, act: () => Promise<void>) {
  mkdirSync(folder, { recursive: true })
  const taken: number[] = []
  let recording = true
  const camera = (async () => {
    while (recording) {
      taken.push(Date.now())
      await page.screenshot({ path: `${folder}/${taken.length - 1}.png`, caret: "initial" })
    }
  })()
  await act()
  recording = false
  await camera
  taken.push(Date.now())
  const list = taken.slice(0, -1).map((at, i) => `file ${i}.png\nduration ${(taken[i + 1]! - at) / 1000}`)
  writeFileSync(`${folder}/frames.txt`, list.join("\n"))
  const colors = `fps=14,scale=${width}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle`
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-i", `${folder}/frames.txt`, "-vf", colors, `docs/screenshots/${name}.gif`])
}

/** Screenshots leave the pointer out, so this draws one. */
async function pointer(page: Page) {
  await page.evaluate(() => {
    const arrow = document.createElement("div")
    arrow.innerHTML = '<svg width="20" height="24" viewBox="0 0 20 24" style="fill:#fff;stroke:#05070f;stroke-width:1.5"><path d="M2 2v17l4.5-4 3 6.5 3-1.4-3-6.3H16z"/></svg>'
    arrow.style.cssText = "position:fixed;left:0;top:0;z-index:99;pointer-events:none;transition:transform 380ms cubic-bezier(.3,.8,.3,1);transform:translate(380px,520px)"
    document.documentElement.append(arrow)
    window.addEventListener("mousemove", ({ clientX, clientY }) => (arrow.style.transform = `translate(${clientX - 2}px, ${clientY - 2}px)`), true)
  })
  const go = async (target: Locator, across = 0.5) => {
    const box = (await target.boundingBox())!
    await page.mouse.move(box.x + box.width * across, box.y + box.height / 2)
    await page.waitForTimeout(430)
  }
  const click = async (target: Locator, across?: number) => {
    await go(target, across)
    await page.mouse.down()
    await page.mouse.up()
  }
  return { go, click }
}

test.describe("gifs", () => {
  test.use({ deviceScaleFactor: 1.5, viewport: { width: 720, height: 760 } })
  test.setTimeout(90_000)

  test("notes", async ({ page }, info) => {
    await openSheet(page, rows, { reminders })
    await page.locator('[data-id="here"] .text').click()
    const { go, click } = await pointer(page)
    await page.waitForTimeout(1500)
    const line = (text: string) => page.locator(".row > .text", { hasText: text })
    const type = (text: string) => page.keyboard.type(text, { delay: 45 })
    await record(page, "notes", 800, info.outputPath("frames"), async () => {
      await page.waitForTimeout(700)
      await click(line("What grows"), 0.99)
      await page.waitForTimeout(700)
      await page.keyboard.press("Meta+ArrowRight")
      await page.keyboard.press("Enter")
      await type("Ask at the nursery")
      await page.keyboard.press("Enter")
      await page.keyboard.press("Tab")
      await type("They open at nine")
      await page.waitForTimeout(500)
      await click(page.locator(".row", { hasText: "What grows" }).locator(".bullet"))
      await page.waitForTimeout(1200)
      await click(page.locator(".row", { hasText: "Kitchen" }).locator(".fold"))
      await page.mouse.move(500, 600)
      await page.waitForTimeout(500)
      await go(line("Kitchen"))
      await page.waitForTimeout(1700)
      await page.mouse.move(500, 640)
      await page.waitForTimeout(400)
      await click(line("Leave on a Thursday"), 0.6)
      await page.waitForTimeout(800)
      await page.keyboard.press("Meta+Shift+B")
      await page.waitForTimeout(1400)
      await click(line("Find a place"), 0.4)
      await page.waitForTimeout(1200)
      await page.keyboard.press("Meta+Minus")
      await page.waitForTimeout(160)
      await page.keyboard.press("Meta+Minus")
      await page.waitForTimeout(160)
      await page.keyboard.press("Meta+Minus")
      await page.waitForTimeout(1100)
      await page.keyboard.press("Meta+0")
      await page.waitForTimeout(1300)
    })
  })

  test("notification", async ({ page }, info) => {
    await page.setViewportSize({ width: 460, height: 300 })
    await openPanel(page, [])
    await page.addStyleTag({
      content: `body.panel { height: 100%; background: linear-gradient(160deg, #39445e, #1c2336); }
        #app { position: absolute; top: 24px; right: 24px; width: 340px; border-radius: 16px; overflow: hidden; transform: translateZ(0); box-shadow: 0 12px 40px rgb(0 0 0 / 0.35); }
        #app:not(:has(article)) { visibility: hidden; }`,
    })
    const { click } = await pointer(page)
    const due = [
      { id: "a", text: "Ask @priya who did her counters", category: "Kitchen", blurred: false, at: Date.now(), nagMinutes: 10 },
      { id: "b", text: "Call the electrician", category: "Kitchen", blurred: false, at: Date.now(), nagMinutes: 30 },
    ]
    await record(page, "notification", 690, info.outputPath("frames"), async () => {
      await page.waitForTimeout(600)
      await page.evaluate((payload) => window.emit("due", payload), due)
      await page.waitForTimeout(1500)
      await click(page.locator(".ring").first())
      await page.waitForTimeout(1300)
      await click(page.getByRole("button", { name: "Got it" }))
      await page.waitForTimeout(1000)
    })
  })
})
