import { expect, it } from "vitest"
import { createSaver } from "../src/backend"
import type { Row } from "../src/schema"

const version = (n: number) => () => [{ id: String(n) } as Row]

it("always ends on the newest edit, skipping ones already outdated", async () => {
  const sent: string[] = []
  const save = createSaver(async (rows) => {
    sent.push(rows[0]!.id)
    await Promise.resolve()
  }, () => {})
  const first = save(version(1))
  void save(version(2))
  void save(version(3))
  await first
  expect(sent).toEqual(["1", "3"])
})

it("reports a failed send and carries on", async () => {
  const errors: unknown[] = []
  let fail = true
  const save = createSaver(async () => {
    if (fail) throw new Error("no")
  }, (error) => errors.push(error))
  await save(version(1))
  fail = false
  await save(version(2))
  expect(errors).toHaveLength(1)
})
