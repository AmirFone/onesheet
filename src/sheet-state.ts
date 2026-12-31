import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "prosemirror-state"
import { Decoration, DecorationSet } from "prosemirror-view"
import {
  ancestorCollapsed,
  ancestors,
  mentionsIn,
  normalize,
  outline,
  viewRows,
  type OutlineRow,
  type RowView,
  type ViewOptions,
} from "./outline"
import type { Reminder } from "./backend"

export interface SheetState {
  options: ViewOptions
  reminders: Record<string, Reminder>
  rows: OutlineRow[]
  views: RowView[]
  decorations: DecorationSet
  /** The first row of the section shown large. */
  focus: string | null
  /** Keeps `focus` as it is while the pointer is down. */
  held: boolean
}

type SheetChange = Partial<Pick<SheetState, "options" | "reminders" | "held">>

const key = new PluginKey<SheetState>("sheet")

export const sheetState = (state: EditorState): SheetState => key.getState(state)!

export const changeSheet = (tr: Transaction, change: SheetChange) => tr.setMeta(key, change)

export function rowIndexAt(rows: OutlineRow[], pos: number): number {
  let low = 0
  let high = rows.length - 1
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (rows[middle]!.pos <= pos) low = middle
    else high = middle - 1
  }
  return low
}

/** What a row's decorations depend on. A row keeps them for as long as this holds. */
interface RowLook {
  node: OutlineRow["node"]
  classes: string
  reminder?: Reminder
}

const sameLook = (a: RowLook, b: RowLook) => a.node === b.node && a.classes === b.classes && a.reminder === b.reminder

function decorateRow({ pos }: OutlineRow, look: RowLook, hidden: boolean): Decoration[] {
  const mentions = hidden ? [] : mentionsIn(look.node.textContent)
  return [
    Decoration.node(pos, pos + look.node.nodeSize, { class: look.classes }, look),
    ...mentions.map(({ name, from, to }) =>
      Decoration.inline(pos + 1 + from, pos + 1 + to, { class: "mention", "data-person": name }),
    ),
  ]
}

/**
 * Building a whole DecorationSet compares every row with every decoration, so a
 * keystroke on a long sheet would take most of a frame. Only changed rows are redone.
 */
function decorate(doc: EditorState["doc"], rows: OutlineRow[], views: RowView[], looks: RowLook[], carried: DecorationSet) {
  const current: Decoration[][] = rows.map(() => [])
  for (const decoration of carried.find()) current[rowIndexAt(rows, decoration.from)]!.push(decoration)
  const stale = rows.flatMap((_, i) => {
    const drawn = current[i]!.filter((decoration) => decoration.spec.node)
    return drawn.length === 1 && sameLook(drawn[0]!.spec as RowLook, looks[i]!) ? [] : [i]
  })
  const redraw = (indexes: number[]) => indexes.flatMap((i) => decorateRow(rows[i]!, looks[i]!, views[i]!.hidden))
  if (stale.length > rows.length / 2) return DecorationSet.create(doc, redraw([...rows.keys()]))
  return carried.remove(stale.flatMap((i) => current[i]!)).add(doc, redraw(stale))
}

function derive(
  { doc, selection }: Pick<EditorState, "doc" | "selection">,
  options: ViewOptions,
  reminders: SheetState["reminders"],
  carried = DecorationSet.empty,
  held = false,
  heldFocus: string | null = null,
): SheetState {
  const rows = outline(doc)
  const caret = rowIndexAt(rows, selection.head)
  const views = viewRows(rows, options, caret)
  let section = rows[0]!.id
  const sections = rows.map((row) => (section = row.kind === "category" ? row.id : section))
  const focus = held && sections.includes(heldFocus) ? heldFocus : sections[caret]!
  const looks = rows.map((row, i): RowLook => {
    const { hidden, hasChildren, context } = views[i]!
    const classes = [
      hidden && "is-hidden",
      hasChildren && "has-children",
      context && "is-context",
      !options.query.trim() && (sections[i] === focus ? "is-focus" : "is-far"),
      i === caret && "is-here",
      rows.length === 1 && !row.node.content.size && "is-placeholder",
    ].filter(Boolean).join(" ")
    return { node: row.node, classes, reminder: row.checked ? undefined : reminders[row.id!] }
  })
  return { options, reminders, rows, views, decorations: decorate(doc, rows, views, looks, carried), focus, held }
}

/** Holds what is visible and keeps the outline valid after every edit. */
export function sheetPlugin(options: ViewOptions, reminders: SheetState["reminders"]) {
  return new Plugin<SheetState>({
    key,
    state: {
      init: (_, state) => derive(state as EditorState, options, reminders),
      apply(tr, previous, _, state) {
        const change = tr.getMeta(key) as SheetChange | undefined
        if (!change && !tr.docChanged && !tr.selectionSet) return previous
        return derive(
          state,
          change?.options ?? previous.options,
          change?.reminders ?? previous.reminders,
          previous.decorations.map(tr.mapping, tr.doc),
          change?.held ?? previous.held,
          previous.focus,
        )
      },
    },
    props: { decorations: (state) => sheetState(state).decorations },
    appendTransaction(transactions, _, state) {
      const tr = state.tr
      let changed = false
      if (transactions.some((transaction) => transaction.docChanged)) changed = normalize(state.doc, tr)

      const rows = outline(tr.doc)
      const index = rowIndexAt(rows, state.selection.head)
      if (ancestorCollapsed(rows, index)) {
        for (const i of ancestors(rows, index)) tr.setNodeAttribute(rows[i]!.pos, "collapsed", false)
        changed = true
      }
      return changed ? tr : null
    },
  })
}

export const caretAt = (tr: Transaction, pos: number) => tr.setSelection(TextSelection.create(tr.doc, pos))
