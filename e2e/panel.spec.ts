import { calls, expect, openPanel, test } from "./fake-backend"

const due = [
  { id: "a", text: "Call the bank", category: "Personal", blurred: false, at: Date.now(), nagMinutes: 10 },
  { id: "b", text: "Send the report", category: null, blurred: false, at: Date.now(), nagMinutes: 30 },
]

test("shows every due reminder and answers each on its own", async ({ page }) => {
  await openPanel(page, due)
  await expect(page.getByRole("article")).toHaveCount(2)
  await page.getByRole("article").first().getByRole("button", { name: "Got it" }).click()
  expect(await calls(page, "answer_reminder")).toEqual([{ id: "a" }])
  await expect(page.getByRole("article")).toHaveCount(1)
  await page.getByRole("button", { name: "In 30 min" }).click()
  expect(await calls(page, "postpone_reminder")).toEqual([{ id: "b" }])
  expect(await calls(page, "hide_panel")).toHaveLength(1)
})

test("a repeat does not stack a second copy", async ({ page }) => {
  await openPanel(page, due)
  await page.evaluate((payload) => window.emit("due", payload), [due[0]])
  await expect(page.getByRole("article")).toHaveCount(2)
})

test("crossing off in the panel completes the row", async ({ page }) => {
  await openPanel(page, due)
  await page.getByRole("button", { name: "Cross off" }).first().click()
  expect(await calls(page, "complete_row")).toEqual([{ id: "a" }])
  await expect(page.getByRole("article")).toHaveCount(1)
})

test("the reminder has its own light along the bottom, and the buttons stay above it", async ({ page }) => {
  await openPanel(page, due)
  await expect(page.locator(".backdrop")).toHaveCount(0)
  await expect(page.locator(".horizon")).toHaveCSS("background-image", /radial-gradient/)
  const button = (await page.getByRole("button", { name: "In 30 min" }).boundingBox())!
  const list = (await page.locator(".due").boundingBox())!
  expect(list.y + list.height - (button.y + button.height)).toBeGreaterThanOrEqual(36)
})

test("a reminder from a blurred section stays blurred until pointed at", async ({ page }) => {
  await openPanel(page, [{ ...due[0]!, blurred: true }])
  const text = page.getByText("Call the bank")
  await expect(text).toHaveCSS("filter", /blur/)
  await expect(page.getByText("Personal")).toHaveCSS("filter", "none")
  await text.hover()
  await expect(text).toHaveCSS("filter", "none")
})
