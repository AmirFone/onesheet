import { row } from "../e2e/fake-backend"
import type { Highlight } from "../src/schema"

const today = (hour: number, minute = 0) => new Date().setHours(hour, minute, 0, 0)
const remind = (at: number) => ({ at, nagMinutes: 10, nextAt: at })
const category = (text: string, collapsed = false) => row(text, 0, { kind: "category", collapsed })
const mark = (id: string, before: string, text: string, highlight: Highlight, indent = 0) =>
  row(id, indent, { content: [{ text: before }, { text, highlight }] })

const lit = (text: string, indent: number, highlight: Highlight) => row(text, indent, { content: [{ text, highlight }] })

export const rows = [
  category("Kitchen"),
  row("Pick a tile for the wall behind the stove"),
  row("Order two samples before deciding", 1),
  row("Ask @priya who did her counters", 1, { id: "ask" }),
  row("Measure the window", 0, { checked: true }),
  row("Return the wrong hinges", 0, { checked: true }),
  row("Call the electrician", 0, { id: "send" }),
  category("Lisbon in May"),
  row("Flights"),
  row("Leave on a Thursday, it is half the price", 1),
  lit("Passport runs out in June, renew it first", 1, "purple"),
  row("Find a place near the river", 0),
  row("Places to eat", 0, { collapsed: true }),
  row("hidden", 1),
  category("Garden"),
  row("What grows in the shady corner?"),
  lit("Ferns and hostas, the soil stays damp there", 1, "green"),
  row("Move the tomatoes to the south side once the nights stay above ten degrees for a full week"),
  mark("ask2", "Buy ", "six more stakes", "yellow", 1),
  category("Someday", true),
  row("Learn to bake bread"),
]
export const reminders = {
  ask: remind(Date.now() - 60_000),
  send: remind(today(23, 30)),
}
