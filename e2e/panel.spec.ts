import { calls, expect, openPanel, test } from "./fake-backend"

const due = [
  { id: "a", text: "Call the bank", category: "Personal", at: Date.now(), nagMinutes: 10 },
  { id: "b", text: "Send the report", category: null, at: Date.now(), nagMinutes: 30 },
]

test("shows every due reminder and answers each on its own", async ({ page }) => {
  await openPanel(page, due)
  await expect(page.getByRole("article")).toHaveCount(2)
  await page.getByRole("article").first().getByRole("button", { name: "Got it" }).click()
  expect(await calls(page, "clear_reminder")).toEqual([{ id: "a" }])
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
