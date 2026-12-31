import { Schema, type Node } from "prosemirror-model"

export const HIGHLIGHTS = ["yellow", "green", "purple", "blue", "pink"] as const
export type Highlight = (typeof HIGHLIGHTS)[number]

/** What each looks like now. The keys stay, because saved notes contain them. */
export const HIGHLIGHT_NAMES: Record<Highlight, string> = {
  yellow: "amber",
  green: "cream",
  purple: "blue",
  blue: "sky",
  pink: "orange",
}

export interface RowAttrs {
  id: string | null
  kind: "note" | "category"
  indent: number
  checked: boolean
  collapsed: boolean
  /** On a section: the rows under it cannot be read until they are revealed. */
  blurred: boolean
}

export interface Span {
  text: string
  highlight?: Highlight
}

export interface Row extends RowAttrs {
  id: string
  content: Span[]
}

export const newId = () => crypto.randomUUID()

/**
 * The sheet is a flat list of rows. Nesting is only the `indent` number, so
 * indenting is arithmetic and there are no nested list nodes to repair.
 */
export const schema = new Schema({
  nodes: {
    doc: { content: "row+" },
    row: {
      content: "text*",
      attrs: {
        id: { default: null },
        kind: { default: "note" },
        indent: { default: 0 },
        checked: { default: false },
        collapsed: { default: false },
        blurred: { default: false },
      },
      parseDOM: [
        {
          tag: "div[data-row]",
          getAttrs: (dom) => ({
            id: dom.dataset.id ?? null,
            kind: dom.dataset.kind,
            indent: Number(dom.dataset.indent),
            checked: dom.dataset.checked === "true",
            collapsed: dom.dataset.collapsed === "true",
            blurred: dom.dataset.blurred === "true",
          }),
        },
      ],
      toDOM: ({ attrs }) => [
        "div",
        {
          "data-row": "",
          "data-id": attrs.id,
          "data-kind": attrs.kind,
          "data-indent": attrs.indent,
          "data-checked": attrs.checked,
          "data-collapsed": attrs.collapsed,
          "data-blurred": attrs.blurred,
        },
        0,
      ],
    },
    text: {},
  },
  marks: {
    highlight: {
      attrs: { color: { default: "yellow" } },
      inclusive: false,
      parseDOM: [{ tag: "mark[data-color]", getAttrs: (dom) => ({ color: dom.dataset.color }) }],
      toDOM: (mark) => ["mark", { "data-color": mark.attrs.color }, 0],
    },
  },
})

export const rowType = schema.nodes.row!
export const highlightType = schema.marks.highlight!

export const attrsOf = (node: Node) => node.attrs as RowAttrs

export function rowNode(attrs: Partial<RowAttrs>, content: Span[] = []): Node {
  const text = content
    .filter((span) => span.text)
    .map((span) =>
      schema.text(span.text, span.highlight ? [highlightType.create({ color: span.highlight })] : []),
    )
  return rowType.create({ id: newId(), ...attrs }, text)
}

export function docFromRows(rows: Row[]): Node {
  const nodes = rows.map(({ content, ...attrs }) => rowNode(attrs, content))
  return schema.nodes.doc!.create(null, nodes.length ? nodes : [rowNode({})])
}

export function rowsFromDoc(doc: Node): Row[] {
  const rows: Row[] = []
  doc.forEach((node) => {
    const content: Span[] = []
    node.forEach((child) => {
      const mark = highlightType.isInSet(child.marks)
      content.push(mark ? { text: child.text!, highlight: mark.attrs.color } : { text: child.text! })
    })
    const { id, kind, indent, checked, collapsed, blurred } = attrsOf(node)
    rows.push({ id: id ?? newId(), kind, indent, checked, collapsed, blurred, content })
  })
  return rows
}
