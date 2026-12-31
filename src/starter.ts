import { newId, type Row, type Span } from "./schema"

const row = (indent: number, ...content: Span[]): Row => ({
  id: newId(),
  kind: "note",
  indent,
  checked: false,
  collapsed: false,
  blurred: false,
  content,
})
const category = (text: string): Row => ({ ...row(0, { text }), kind: "category" })

export const starterRows = (): Row[] => [
  category("Start here"),
  row(0, { text: "Press Tab to indent, Shift Tab to go back" }),
  row(1, { text: "Everything underneath moves along" }),
  row(1, { text: "Point to the left of a row and click the arrow to fold it" }),
  { ...row(0, { text: "Click a bullet to cross the row off" }), checked: true },
  row(0, { text: "Double click a row to highlight it, set a reminder, or move it" }),
  row(0, { text: "Or drag its bullet. Everything under it comes along" }),
  row(0, { text: "Press ⌘1 to ⌘5 to " }, { text: "highlight a row", highlight: "green" }, { text: ", or select just a few words" }),
  row(0, { text: "Tag someone with @name, then ⌘ click the tag to see only their rows" }),
  category("Work"),
  row(0),
  category("Personal"),
  row(0),
]
