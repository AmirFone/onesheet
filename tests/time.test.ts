import { describe, expect, it } from "vitest"
import { formatWhen, parseWhen, presets } from "../src/time"

const now = new Date(2026, 11, 30, 14, 0)
const at = (month: number, day: number, hour: number, minute = 0, year = 2026) => new Date(year, month - 1, day, hour, minute)

describe("parseWhen", () => {
  it.each([
    ["20m", at(12, 30, 14, 20)],
    ["in 20m", at(12, 30, 14, 20)],
    ["in 20 minutes", at(12, 30, 14, 20)],
    ["2h", at(12, 30, 16)],
    ["in an hour", at(12, 30, 15)],
    ["3pm", at(12, 30, 15)],
    ["at 3:30 pm", at(12, 30, 15, 30)],
    ["9am", at(12, 31, 9)],
    ["tomorrow", at(12, 31, 9)],
    ["tomorrow at 3", at(12, 31, 15)],
    ["tomorrow at 8", at(12, 31, 8)],
    ["3am", at(12, 31, 3)],
    ["tomorrow 9am", at(12, 31, 9)],
    ["fri 2pm", at(1, 1, 14, 0, 2027)],
    ["monday", at(1, 4, 9, 0, 2027)],
    ["jan 5 10am", at(1, 5, 10, 0, 2027)],
    ["remind me tomorrow at 3pm", at(12, 31, 15)],
  ])("reads %s", (text, expected) => {
    expect(parseWhen(text, now)).toEqual(expected)
  })

  it.each(["", "banana", "yesterday"])("rejects %j", (text) => {
    expect(parseWhen(text, now)).toBeNull()
  })
})

describe("formatWhen", () => {
  it.each([
    [at(12, 30, 15), "3 PM"],
    [at(12, 30, 9, 5), "9:05 AM"],
    [at(12, 31, 9), "Tmrw 9 AM"],
    [at(1, 1, 14, 0, 2027), "Fri 2 PM"],
    [at(1, 20, 14, 0, 2027), "Jan 20"],
  ])("writes %s as %s", (date, expected) => {
    expect(formatWhen(+date, now)).toBe(expected)
  })
})

it("offers only times still ahead", () => {
  const evening = new Date(2026, 11, 30, 19, 0)
  expect(presets(evening).every((preset) => preset.at > evening)).toBe(true)
  expect(presets(evening).map((preset) => preset.label)).not.toContain("This evening")
})
