import { describe, expect, it } from "vitest"
import { formatWhen, parseWhen, readTime, firstDate, repeatName, weeksOf } from "../src/time"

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

describe("readTime", () => {
  const friday = at(1, 8, 0, 0, 2027)
  it.each([
    ["3", at(1, 8, 15, 0, 2027)],
    ["3:30pm", at(1, 8, 15, 30, 2027)],
    ["330p", at(1, 8, 15, 30, 2027)],
    ["9", at(1, 8, 9, 0, 2027)],
    ["12am", at(1, 8, 0, 0, 2027)],
    ["1530", at(1, 8, 15, 30, 2027)],
    ["in 20m", at(12, 30, 14, 20)],
    ["tomorrow 9am", at(12, 31, 9)],
  ])("reads %s", (text, expected) => {
    expect(readTime(text, friday, now)).toEqual(expected)
  })
  it.each(["", "25", "13pm", "3:75", "soon"])("rejects %j", (text) => {
    expect(readTime(text, friday, now)).toBeNull()
  })
})

describe("the calendar", () => {
  it("shows six whole weeks from a Sunday", () => {
    const days = weeksOf(at(12, 30, 9))
    expect(days).toHaveLength(42)
    expect(days[0]).toEqual(at(11, 29, 0))
    expect(days[41]).toEqual(at(1, 9, 0, 0, 2027))
  })
  it("starts a weekday reminder on Monday when a weekend is picked", () => {
    expect(firstDate(at(1, 2, 9, 0, 2027), "weekdays")).toEqual(at(1, 4, 9, 0, 2027))
    expect(firstDate(at(1, 3, 9, 0, 2027), "weekdays")).toEqual(at(1, 4, 9, 0, 2027))
    expect(firstDate(at(1, 2, 9, 0, 2027), "weekly")).toEqual(at(1, 2, 9, 0, 2027))
  })
  it("names repeats after the chosen date", () => {
    expect(repeatName("weekly", at(12, 31, 9))).toBe("Weekly on Thursday")
    expect(repeatName("yearly", at(12, 31, 9))).toBe("Yearly on December 31")
  })
})
