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
}

type SheetChange = Partial<Pick<SheetState, "options" | "reminders">>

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

function derive(doc: EditorState["doc"], head: number, options: ViewOptions, reminders: SheetState["reminders"]): SheetState {
  const rows = outline(doc)
  const views = viewRows(rows, options, rowIndexAt(rows, head))
  const decorations: Decoration[] = []
  rows.forEach((row, i) => {
    const view = views[i]!
    const classes = [
      view.hidden && "is-hidden",
      view.hasChildren && "has-children",
      view.context && "is-context",
      rows.length === 1 && !row.node.content.size && "is-placeholder",
    ].filter(Boolean)
    const reminder = row.checked ? undefined : reminders[row.id!]
    decorations.push(
      Decoration.node(row.pos, row.pos + row.node.nodeSize, { class: classes.join(" ") }, { reminder }),
    )
    if (view.hidden) return
    for (const { name, from, to } of mentionsIn(row.node.textContent)) {
      const start = row.pos + 1
      decorations.push(Decoration.inline(start + from, start + to, { class: "mention", "data-person": name }))
    }
  })
  return { options, reminders, rows, views, decorations: DecorationSet.create(doc, decorations) }
}

/** Holds what is visible and keeps the outline valid after every edit. */
export function sheetPlugin(options: ViewOptions, reminders: SheetState["reminders"]) {
  return new Plugin<SheetState>({
    key,
    state: {
      init: (_, state) => derive(state.doc, state.selection.head, options, reminders),
      apply(tr, previous, _, state) {
        const change = tr.getMeta(key) as SheetChange | undefined
        if (!change && !tr.docChanged && !tr.selectionSet) return previous
        return derive(
          state.doc,
          state.selection.head,
          change?.options ?? previous.options,
          change?.reminders ?? previous.reminders,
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
