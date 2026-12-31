import { Fragment, Slice } from "prosemirror-model"
import { TextSelection, type Command, type EditorState, type Transaction } from "prosemirror-state"
import { highlightType, newId, rowNode, rowType, type Highlight } from "./schema"
import { ancestors, DEEPEST_START, dropSpot, outline, subtreeEnd, type DropSpot, type OutlineRow } from "./outline"
import { caretAt, changeSheet, rowIndexAt, sheetState } from "./sheet-state"

export interface Block {
  rows: OutlineRow[]
  from: number
  /** Just past the last row the selection touches. */
  selectedTo: number
  /** Just past the last descendant of any selected row. */
  to: number
}

/** The selected rows plus everything nested under them, which moves along. */
function selectedBlock(state: EditorState): Block {
  const { rows } = sheetState(state)
  const from = rowIndexAt(rows, state.selection.from)
  const selectedTo = rowIndexAt(rows, state.selection.to) + 1
  let to = selectedTo
  for (let i = from; i < selectedTo; i++) to = Math.max(to, subtreeEnd(rows, i))
  return { rows, from, selectedTo, to }
}

const startOf = (rows: OutlineRow[], index: number) => rows[index]!.pos
const endOf = (rows: OutlineRow[], index: number) => rows[index]!.pos + rows[index]!.node.nodeSize
const textEnd = (row: OutlineRow) => row.pos + 1 + row.node.content.size

/** Rows after an outdented block can become its children. Never into a fold. */
function unfoldNewParents(tr: Transaction, rows: OutlineRow[], from: number, to: number) {
  let depth = rows[to]?.depth ?? -1
  for (let i = to - 1; i >= from; i--) {
    const row = rows[i]!
    if (row.depth - 1 >= depth) continue
    if (row.collapsed) tr.setNodeAttribute(row.pos, "collapsed", false)
    depth = row.depth - 1
  }
}

/** Moves the selection one level, section by section, so one that cannot move does not hold back the rest. */
function shift(by: 1 | -1): Command {
  return (state, dispatch) => {
    const { rows, from, to } = selectedBlock(state)
    const tr = state.tr
    for (let first = from, end; first < to; first = end) {
      end = first + 1
      if (rows[first]!.kind === "category") continue
      while (end < to && rows[end]!.kind === "note") end++
      const above = rows[first - 1]
      const limit = by === -1 ? 0 : above?.kind === "note" ? above.indent + 1 : DEEPEST_START
      if (rows[first]!.indent * by >= limit * by) continue
      for (const row of rows.slice(first, end)) tr.setNodeAttribute(row.pos, "indent", Math.max(0, row.indent + by))
      if (by === -1) unfoldNewParents(tr, rows, first, end)
    }
    if (tr.docChanged) dispatch?.(tr.scrollIntoView())
    return true
  }
}

/** Both always report handled, so Tab never moves focus out of the sheet. */
export const indent = shift(1)
export const outdent = shift(-1)

export const newRow: Command = (state, dispatch) => {
  if (!dispatch) return true
  const tr = state.tr
  if (!state.selection.empty) tr.deleteSelection()
  const working = state.apply(tr)
  const { rows } = sheetState(working)
  const { $head } = tr.selection
  const index = rowIndexAt(rows, $head.pos)
  const row = rows[index]!
  const atStart = $head.parentOffset === 0
  const atEnd = $head.parentOffset === $head.parent.content.size
  const empty = $head.parent.content.size === 0
  const nested = (rows[index + 1]?.depth ?? -1) > row.depth
  const below = rows[index + 1]
  const childIndent = row.kind === "note" ? row.indent : below?.kind === "note" ? below.indent : 0

  if (empty && row.kind === "note" && row.indent > 0 && state.selection.empty) return outdent(state, dispatch)

  if (atStart && !empty) {
    tr.insert(row.pos, rowNode({ indent: row.indent }))
  } else if (atEnd) {
    const hidesChildren = nested && row.collapsed && row.kind === "note"
    const after = hidesChildren ? subtreeEnd(rows, index) - 1 : index
    const intoChildren = nested && !hidesChildren && row.kind === "note"
    const pos = endOf(rows, after)
    tr.insert(pos, rowNode({ indent: childIndent + (intoChildren ? 1 : 0) }))
    caretAt(tr, pos + 1)
  } else {
    const attrs = { ...rowNode({ indent: childIndent }).attrs, collapsed: row.kind === "note" && row.collapsed }
    tr.split($head.pos, 1, [{ type: rowType, attrs }])
    if (row.collapsed && row.kind === "note") tr.setNodeAttribute(row.pos, "collapsed", false)
  }
  dispatch(tr.scrollIntoView())
  return true
}

const lastVisibleBefore = (state: EditorState, index: number) =>
  sheetState(state).views.findLastIndex((view, i) => i < index && !view.hidden)

export const deleteBackward: Command = (state, dispatch) => {
  const { selection } = state
  if (!selection.empty || selection.$head.parentOffset > 0) return false
  const { rows } = sheetState(state)
  const index = rowIndexAt(rows, selection.head)
  const row = rows[index]!
  const tr = state.tr

  if (row.kind === "category") {
    tr.setNodeAttribute(row.pos, "kind", "note")
  } else if (row.node.content.size === 0) {
    if (rows.length === 1) return row.indent > 0 ? outdent(state, dispatch) : true
    const above = lastVisibleBefore(state, index)
    tr.delete(row.pos, endOf(rows, index))
    caretAt(tr, above >= 0 ? textEnd(rows[above]!) : 1)
  } else if (row.indent > 0) {
    return outdent(state, dispatch)
  } else {
    const above = rows[index - 1]
    if (!above || sheetState(state).views[index - 1]!.hidden) return true
    if (above.node.content.size === 0) tr.delete(above.pos, row.pos)
    else tr.join(row.pos)
  }
  dispatch?.(tr.scrollIntoView())
  return true
}

export const deleteForward: Command = (state, dispatch) => {
  const { selection } = state
  const { $head } = selection
  if (!selection.empty || $head.parentOffset < $head.parent.content.size) return false
  const { rows, views } = sheetState(state)
  const index = rowIndexAt(rows, $head.pos)
  const next = rows[index + 1]
  if (!next || views[index + 1]!.hidden) return true
  const tr = state.tr
  if (rows[index]!.node.content.size === 0) {
    tr.delete(rows[index]!.pos, next.pos)
    caretAt(tr, rows[index]!.pos + 1)
  } else {
    tr.join(next.pos)
  }
  dispatch?.(tr.scrollIntoView())
  return true
}

/** Marks an edit that moves rows, so they slide to their new place. */
export const GLIDE = "glide"

/** One line up or down, into the next group or section when this one ends. */
function move(direction: -1 | 1): Command {
  return (state, dispatch) => {
    const { rows, from, to } = selectedBlock(state)
    const depth = rows[from]!.depth
    if (rows.slice(from, to).some((row) => row.depth < depth)) return true

    let target: number
    if (direction === -1) {
      target = from - 1
      while (target >= 0 && rows[target]!.depth > depth) target--
      if (target < 0) return true
    } else {
      if (to >= rows.length) return true
      target = rows[to]!.depth === depth ? subtreeEnd(rows, to) : to + 1
    }
    const neighbour = rows[direction === -1 ? target : to]!
    const crossesCategory = neighbour.kind === "category" && depth === 0
    const passesOrphans = direction === -1 && neighbour.kind === "category" && target < from - 1
    const entersSection = direction === 1 && crossesCategory
    if (depth >= 0 && (passesOrphans || entersSection || (neighbour.depth !== depth && !crossesCategory))) {
      const before = passesOrphans ? target + 1 : direction === -1 ? target : neighbour.collapsed && neighbour.kind === "note" ? subtreeEnd(rows, to) : to + 1
      const spot = dropSpot(rows, sheetState(state).views, from, to, before, rows[from]!.indent)
      return dropBlock({ rows, from, selectedTo: to, to }, spot)(state, dispatch && ((tr) => dispatch(tr.scrollIntoView())))
    }
    if (crossesCategory && direction === -1 && target === 0) return true

    const start = startOf(rows, from)
    const end = endOf(rows, to - 1)
    const block = state.doc.slice(start, end)
    const tr = state.tr.delete(start, end)
    const insertAt = direction === -1 ? startOf(rows, target) : endOf(rows, target - 1) - (end - start)
    tr.insert(insertAt, block.content)
    const offset = insertAt - start
    const { anchor, head } = state.selection
    tr.setSelection(TextSelection.create(tr.doc, anchor + offset, head + offset))
    dispatch?.(tr.setMeta(GLIDE, true).scrollIntoView())
    return true
  }
}

export const moveUp = move(-1)
export const moveDown = move(1)

/** What dragging the row's bullet picks up: the selection if it is in it. */
export function draggedBlock(state: EditorState, id: string): Block | null {
  const { rows } = sheetState(state)
  const index = indexOfId(state, id)
  if (index < 0) return null
  const selected = selectedBlock(state)
  const several = selected.selectedTo - selected.from > 1
  if (several && index >= selected.from && index < selected.selectedTo) {
    const depth = rows[selected.from]!.depth
    if (rows.slice(selected.from, selected.to).every((row) => row.depth >= depth)) return selected
  }
  return { rows, from: index, selectedTo: index + 1, to: subtreeEnd(rows, index) }
}

export const dropBlock =
  ({ rows, from, to }: Block, spot: DropSpot): Command =>
  (state, dispatch) => {
    const by = rows[from]!.kind === "category" ? 0 : spot.indent - rows[from]!.indent
    const tr = state.tr
    for (const row of rows.slice(from, to)) {
      if (row.kind === "note") tr.setNodeAttribute(row.pos, "indent", row.indent + by)
    }
    if (spot.index < from || spot.index > to) {
      const start = startOf(rows, from)
      const end = endOf(rows, to - 1)
      const content = tr.doc.slice(start, end).content
      const { anchor, head } = state.selection
      const carriesCaret = anchor > start && head > start && anchor < end && head < end
      const target = spot.index < rows.length ? startOf(rows, spot.index) : state.doc.content.size
      const insertAt = target > start ? target - (end - start) : target
      tr.delete(start, end).insert(insertAt, content)
      if (carriesCaret) {
        const offset = insertAt - start
        tr.setSelection(TextSelection.create(tr.doc, anchor + offset, head + offset))
      }
    }
    if (tr.docChanged) dispatch?.(tr.setMeta(GLIDE, true))
    return true
  }

/** Files the row at the end of another section. The caret stays behind, to carry on here. */
export const moveToSection =
  (id: string): Command =>
  (state, dispatch) => {
    const block = selectedBlock(state)
    const { rows, from, to } = block
    const section = indexOfId(state, id)
    if (section < 0 || rows[from]!.kind === "category") return false
    const stay = rows[to]?.kind === "note" ? to : from - 1
    const spot = dropSpot(rows, sheetState(state).views, from, to, subtreeEnd(rows, section), rows[section + 1]?.indent ?? 0)
    return dropBlock(block, spot)(state, dispatch && ((tr) => {
      const left = stay >= 0 && outline(tr.doc).find((row) => row.id === rows[stay]!.id)
      dispatch(left ? caretAt(tr, textEnd(left)) : tr)
    }))
  }

function setChecked(state: EditorState, indexes: number[], checked: boolean) {
  const { rows } = sheetState(state)
  const tr = state.tr
  for (const index of indexes) {
    if (rows[index]!.kind === "category") continue
    const related = checked
      ? Array.from({ length: subtreeEnd(rows, index) - index }, (_, i) => index + i)
      : [index, ...ancestors(rows, index).filter((i) => rows[i]!.kind === "note")]
    for (const i of related) tr.setNodeAttribute(rows[i]!.pos, "checked", checked)
  }
  if (sheetState(state).options.sinkDone) {
    for (const index of new Set(indexes.flatMap((i) => [i, ...ancestors(rows, i)]))) sinkDoneAround(tr, rows[index]!.id!)
  }
  return tr
}

/** Puts open rows before crossed off ones among the row's siblings. Each brings what is under it. */
function sinkDoneAround(tr: Transaction, id: string) {
  const rows = outline(tr.doc)
  const index = rows.findIndex((row) => row.id === id)
  if (rows[index]!.kind === "category") return
  const parent = ancestors(rows, index)[0] ?? -1
  const end = parent < 0 ? rows.findIndex((row, i) => i > index && row.kind === "category") : subtreeEnd(rows, parent)
  const siblings: number[] = []
  for (let i = parent + 1; i < (end < 0 ? rows.length : end); i = subtreeEnd(rows, i)) siblings.push(i)
  if (siblings.some((i) => rows[i]!.depth !== rows[index]!.depth)) return

  const sorted = [...siblings.filter((i) => !rows[i]!.checked), ...siblings.filter((i) => rows[i]!.checked)]
  if (sorted.every((row, i) => row === siblings[i])) return
  const { anchor, head } = tr.selection
  const places = [anchor, head].map((pos) => {
    const row = rows[rowIndexAt(rows, pos)]!
    return { id: row.id, offset: pos - row.pos }
  })
  const blocks = sorted.flatMap((i) => rows.slice(i, subtreeEnd(rows, i)).map((row) => row.node))
  const last = subtreeEnd(rows, siblings.at(-1)!) - 1
  tr.replaceWith(startOf(rows, siblings[0]!), endOf(rows, last), blocks).setMeta(GLIDE, true)
  const moved = new Map(outline(tr.doc).map((row) => [row.id, row.pos]))
  const [from, to] = places.map((place) => moved.get(place.id)! + place.offset)
  tr.setSelection(TextSelection.create(tr.doc, from!, to!))
}

/**
 * Finishing a row finishes what is under it. Reopening one reopens the rows
 * above it, because a parent with open work is not done.
 */
export const toggleChecked: Command = (state, dispatch) => {
  const { rows, from, selectedTo } = selectedBlock(state)
  const notes = rows.map((_, i) => i).slice(from, selectedTo).filter((i) => rows[i]!.kind === "note")
  if (notes.length) dispatch?.(setChecked(state, notes, notes.some((i) => !rows[i]!.checked)))
  return true
}

const indexOfId = (state: EditorState, id: string) => sheetState(state).rows.findIndex((row) => row.id === id)

export const checkRow =
  (id: string, checked?: boolean): Command =>
  (state, dispatch) => {
    const index = indexOfId(state, id)
    if (index < 0) return false
    dispatch?.(setChecked(state, [index], checked ?? !sheetState(state).rows[index]!.checked))
    return true
  }

export const foldRow =
  (id?: string): Command =>
  (state, dispatch) => {
    const { rows, views } = sheetState(state)
    const caret = rowIndexAt(rows, state.selection.head)
    let index = id ? indexOfId(state, id) : caret
    if (!id && !views[index]!.hasChildren) index = ancestors(rows, index)[0] ?? -1
    if (index < 0 || !views[index]!.hasChildren) return true
    const row = rows[index]!
    const tr = state.tr.setNodeAttribute(row.pos, "collapsed", !row.collapsed)
    const end = subtreeEnd(rows, index)
    const touches = (pos: number) => rowIndexAt(rows, pos) > index && rowIndexAt(rows, pos) < end
    if (!row.collapsed && (touches(state.selection.head) || touches(state.selection.anchor))) {
      caretAt(tr, textEnd(row))
    }
    dispatch?.(tr)
    return true
  }

/** Folds every category, or unfolds everything if they are folded already. */
export const foldAll: Command = (state, dispatch) => {
  const { rows, views } = sheetState(state)
  const parents = rows.filter((_, i) => views[i]!.hasChildren)
  const categories = parents.filter((row) => row.kind === "category")
  const outer = categories.length ? categories : parents.filter((row) => row.depth === 0)
  const fold = outer.some((row) => !row.collapsed)
  const tr = state.tr
  for (const row of fold ? outer : parents) tr.setNodeAttribute(row.pos, "collapsed", fold)
  if (fold) {
    const outermost = [rowIndexAt(rows, state.selection.head)]
    outermost.push(...ancestors(rows, outermost[0]!))
    const holder = outermost.findLast((i) => outer.includes(rows[i]!))
    if (holder !== undefined) caretAt(tr, textEnd(rows[holder]!))
  }
  dispatch?.(tr)
  return true
}

export const toggleCategory: Command = (state, dispatch) => {
  const { rows } = sheetState(state)
  const row = rows[rowIndexAt(rows, state.selection.head)]!
  dispatch?.(state.tr.setNodeAttribute(row.pos, "kind", row.kind === "category" ? "note" : "category"))
  return true
}

export const addCategory: Command = (state, dispatch) => {
  const end = state.doc.content.size
  const tr = state.tr.insert(end, rowNode({ kind: "category" }))
  dispatch?.(caretAt(tr, end + 1).scrollIntoView())
  return true
}

const sectionAt = (rows: OutlineRow[], index: number) => rows.findLast((row, i) => i <= index && row.kind === "category")

/** Blurs the section the caret is in, or clears it for good. */
export const toggleBlur: Command = (state, dispatch) => {
  const { rows } = sheetState(state)
  const section = sectionAt(rows, rowIndexAt(rows, state.selection.head))
  if (section) dispatch?.(changeSheet(state.tr.setNodeAttribute(section.pos, "blurred", !section.blurred), { revealed: null }))
  return true
}

/** Lets a blurred section be read, with the caret at `pos` in it, until the caret leaves. */
export const reveal =
  (pos: number): Command =>
  (state, dispatch) => {
    const { rows } = sheetState(state)
    const section = sectionAt(rows, rowIndexAt(rows, pos))
    if (!section?.blurred) return false
    dispatch?.(changeSheet(caretAt(state.tr, pos), { revealed: section.id }))
    return true
  }

/** Blurs what is being read again. */
export const hideRevealed: Command = (state, dispatch) => {
  if (sheetState(state).revealed) dispatch?.(changeSheet(state.tr, { revealed: null }))
  return true
}

/** Highlights the selection, or the whole row when nothing is selected. */
export const highlight =
  (color: Highlight, wholeRow = false): Command =>
  (state, dispatch) => {
    let { from, to } = state.selection
    if (from === to || wholeRow) {
      const { $head } = state.selection
      from = $head.start()
      to = $head.end()
    }
    let allThisColor = true
    state.doc.nodesBetween(from, to, (node) => {
      if (node.isText && highlightType.isInSet(node.marks)?.attrs.color !== color) allThisColor = false
    })
    const tr = state.tr.removeMark(from, to, highlightType)
    if (!allThisColor) tr.addMark(from, to, highlightType.create({ color }))
    dispatch?.(tr)
    return true
  }

export const goToRow =
  (id: string): Command =>
  (state, dispatch) => {
    const index = indexOfId(state, id)
    if (index < 0) return false
    dispatch?.(caretAt(state.tr, textEnd(sheetState(state).rows[index]!)).scrollIntoView())
    return true
  }

/** Puts pasted rows at the caret, keeping their shape relative to its indent. */
export function insertRows(state: EditorState, pasted: Slice) {
  const tr = state.tr
  if (!state.selection.empty) tr.deleteSelection()
  const { rows } = sheetState(state.apply(tr))
  const taken = new Set(rows.map((row) => row.id))
  const index = rowIndexAt(rows, tr.selection.head)
  const row = rows[index]!
  const lowest = Math.min(...pasted.content.content.map((node) => node.attrs.indent as number))
  const base = row.kind === "category" ? 0 : row.indent

  const nodes = pasted.content.content.map((node) =>
    rowType.create(
      {
        ...node.attrs,
        id: taken.has(node.attrs.id) ? newId() : node.attrs.id,
        indent: node.attrs.indent - lowest + base,
      },
      node.content,
    ),
  )
  const content = Fragment.from(nodes)
  if (row.node.content.size === 0 && row.kind === "note") {
    tr.replaceWith(row.pos, endOf(rows, index), content)
    caretAt(tr, row.pos + content.size - 1)
  } else {
    tr.replaceSelection(new Slice(content, 1, 1))
  }
  return tr.scrollIntoView().setMeta("paste", true)
}
