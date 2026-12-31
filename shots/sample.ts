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
  row("Call the electrician", 0, { id: "send" }),
  category("Lisbon in May"),
  row("Leave on a Thursday, half the price", 0, { id: "here" }),
  lit("Passport runs out in June", 1, "purple"),
  row("Find a place near the river"),
  row("Dinner list from @marta", 1),
  category("Garden"),
  row("What grows in the shady corner?"),
  lit("Ferns and hostas", 1, "green"),
  mark("stakes", "", "Six more stakes", "yellow"),
  category("Someday"),
  row("Learn to bake bread"),
  lit("Fix the old bike", 0, "pink"),
  row("Swim lessons"),
]
export const reminders = {
  ask: remind(Date.now() - 60_000),
  send: remind(today(23, 30)),
}
