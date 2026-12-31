import { newId, type Row, type Span } from "./schema"

const row = (indent: number, ...content: Span[]): Row => ({
  id: newId(),
  kind: "note",
  indent,
  checked: false,
  collapsed: false,
  content,
})
const category = (text: string): Row => ({ ...row(0, { text }), kind: "category" })

export const starterRows = (): Row[] => [
  category("Start here"),
  row(0, { text: "Press Tab to indent, Shift Tab to go back" }),
  row(1, { text: "Everything underneath moves along" }),
  row(1, { text: "Click the arrow on the left to fold this away" }),
  { ...row(0, { text: "Click the circle to cross a row off" }), checked: true },
  row(0, { text: "Select words to " }, { text: "highlight them", highlight: "yellow" }),
  row(0, { text: "Tag someone with @name, then ⌘ click the tag to see only their rows" }),
  row(0, { text: "Point at the right margin and click the bell to set a reminder" }),
  category("Work"),
  row(0),
  category("Personal"),
  row(0),
]
