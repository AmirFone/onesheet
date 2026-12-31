import type { Node } from "prosemirror-model"
import { attrsOf, newId, type RowAttrs } from "./schema"
import type { Transaction } from "prosemirror-state"

export interface OutlineRow extends RowAttrs {
  pos: number
  node: Node
  /** Categories sit above every note, so one rule covers both kinds of nesting. */
  depth: number
}

export function outline(doc: Node): OutlineRow[] {
  const rows: OutlineRow[] = []
  doc.forEach((node, pos) => {
    const attrs = attrsOf(node)
    rows.push({ ...attrs, pos, node, depth: attrs.kind === "category" ? -1 : attrs.indent })
  })
  return rows
}

/** How far in the first row of a section can start. Every other row is limited by the row above it. */
export const DEEPEST_START = 4

/** Index just past the last descendant of `rows[index]`. */
export function subtreeEnd(rows: OutlineRow[], index: number): number {
  let end = index + 1
  while (end < rows.length && rows[end]!.depth > rows[index]!.depth) end++
  return end
}

export function ancestors(rows: OutlineRow[], index: number): number[] {
  const found: number[] = []
  let depth = rows[index]!.depth
  for (let i = index - 1; i >= 0 && depth > -1; i--) {
    if (rows[i]!.depth < depth) {
      found.push(i)
      depth = rows[i]!.depth
    }
  }
  return found
}

/** Rows whose parent was deleted, or became a section. */
function lostTheirParent(before: Node, after: Node): Set<string> {
  const notes = new Set(outline(after).flatMap((row) => (row.kind === "note" ? [row.id] : [])))
  const lost = new Set<string>()
  const path: OutlineRow[] = []
  for (const row of outline(before)) {
    while (path.length && path.at(-1)!.depth >= row.depth) path.pop()
    const parent = path.at(-1)
    if (row.id && parent?.kind === "note" && !notes.has(parent.id)) lost.add(row.id)
    path.push(row)
  }
  return lost
}

/**
 * Restores the outline invariants after any edit: every row has a unique id,
 * and no row is more than one level deeper than its parent. A row that
 * lost its parent moves back to the left. One that never had any stays put, so
 * a whole section can be indented.
 */
export function normalize(doc: Node, tr: Transaction, before: Node): boolean {
  let lost: Set<string> | undefined
  const seen = new Set<string>()
  const stack: { was: number; now: number }[] = []
  let changed = false
  const startOf = ({ id, indent }: OutlineRow) => {
    if (!indent) return 0
    lost ??= lostTheirParent(before, doc)
    return id && lost.has(id) ? 0 : Math.min(indent, DEEPEST_START)
  }

  for (const row of outline(doc)) {
    const set = (name: keyof RowAttrs, value: unknown) => {
      if (row[name] === value) return
      tr.setNodeAttribute(row.pos, name, value)
      changed = true
    }
    if (!row.id || seen.has(row.id)) {
      const id = newId()
      set("id", id)
      seen.add(id)
    } else {
      seen.add(row.id)
    }
    if (row.kind === "category") {
      stack.length = 0
      set("indent", 0)
      set("checked", false)
      continue
    }
    while (stack.length && stack.at(-1)!.was >= row.indent) stack.pop()
    const now = stack.length ? stack.at(-1)!.now + 1 : startOf(row)
    stack.push({ was: row.indent, now })
    set("indent", now)
  }
  return changed
}

export interface ViewOptions {
  query: string
  hideDone: boolean
  /** Crossed off rows go below the open ones. */
  sinkDone?: boolean
}

export interface RowView {
  hidden: boolean
  hasChildren: boolean
  /** Shown only to give a search match its place in the outline. */
  context: boolean
}

export const MENTION = /(^|[\s(])@([\p{L}\p{N}](?:[\p{L}\p{N}_.-]*[\p{L}\p{N}])?)/gu

export function mentionsIn(text: string): { name: string; from: number; to: number }[] {
  return [...text.matchAll(MENTION)].map((match) => {
    const from = match.index + match[1]!.length
    return { name: match[2]!, from, to: from + match[2]!.length + 1 }
  })
}

function matches(text: string, query: string): boolean {
  if (/^@\S+$/.test(query)) {
    const name = query.slice(1)
    return mentionsIn(text).some((mention) => mention.name.toLowerCase() === name)
  }
  const lower = text.toLowerCase()
  return query.split(/\s+/).every((word) => lower.includes(word))
}

/** Decides what is on screen. `current` (the caret's row) never vanishes mid-edit. */
export function viewRows(rows: OutlineRow[], options: ViewOptions, current = -1): RowView[] {
  const query = options.query.trim().toLowerCase()
  const views: RowView[] = rows.map((row, i) => ({
    hidden: false,
    hasChildren: (rows[i + 1]?.depth ?? -1) > row.depth,
    context: false,
  }))

  if (query) {
    for (const view of views) view.hidden = true
    for (let i = 0; i < rows.length; i++) {
      if (!matches(rows[i]!.node.textContent, query)) continue
      for (let j = i; j < subtreeEnd(rows, i); j++) {
        views[j]!.hidden = false
        views[j]!.context = false
      }
      for (const j of ancestors(rows, i)) {
        if (views[j]!.hidden) Object.assign(views[j]!, { hidden: false, context: true })
      }
    }
  } else {
    for (let i = 0; i < rows.length; i++) {
      if (!rows[i]!.collapsed || !views[i]!.hasChildren) continue
      const end = subtreeEnd(rows, i)
      for (let j = i + 1; j < end; j++) views[j]!.hidden = true
      i = end - 1
    }
  }

  if (options.hideDone) {
    const openDepths: number[] = []
    for (let i = rows.length - 1; i >= 0; i--) {
      const { depth, checked } = rows[i]!
      let openBelow = false
      while (openDepths.length && openDepths.at(-1)! > depth) {
        openDepths.pop()
        openBelow = true
      }
      if (checked && !openBelow) views[i]!.hidden = true
      else openDepths.push(depth)
    }
  }

  const caret = views[current]
  if (caret && !ancestorCollapsed(rows, current)) caret.hidden = false
  return views
}

export function ancestorCollapsed(rows: OutlineRow[], index: number): boolean {
  return ancestors(rows, index).some((i) => rows[i]!.collapsed)
}

export interface DropSpot {
  /** The row the block lands in front of, or the row count for the end. */
  index: number
  indent: number
}

/**
 * Where rows `from` to `to` land when dropped in front of visible row `before`
 * with the pointer at depth `wanted`. The depth is limited so that a drop never
 * changes the nesting of the rows around it or disappears into a fold.
 */
export function dropSpot(rows: OutlineRow[], views: RowView[], from: number, to: number, before: number, wanted: number): DropSpot {
  if (rows[from]!.kind === "category") {
    const next = rows.findIndex((row, i) => i >= before && (i < from || i >= to) && row.kind === "category")
    return { index: next < 0 ? rows.length : next, indent: 0 }
  }
  const above = rows.findLastIndex((_, i) => i < before && (i < from || i >= to) && !views[i]!.hidden)
  const folded = above >= 0 && rows[above]!.collapsed && views[above]!.hasChildren
  const below = Math.max(0, rows[before]?.depth ?? 0)
  const startsSection = above < 0 || rows[above]!.kind === "category"
  const deepest = startsSection ? below : rows[above]!.depth + (folded ? 0 : 1)
  const shallowest = Math.min(deepest, below)
  return { index: before, indent: Math.min(deepest, Math.max(shallowest, wanted)) }
}

export interface Person {
  name: string
  open: number
}

/** Everyone tagged on the sheet, those with the most open rows first. */
export function people(rows: OutlineRow[]): Person[] {
  const found = new Map<string, Person>()
  for (const row of rows) {
    const names = new Set(mentionsIn(row.node.textContent).map((mention) => mention.name))
    for (const name of names) {
      const person = found.get(name.toLowerCase()) ?? { name, open: 0 }
      if (!row.checked) person.open++
      found.set(name.toLowerCase(), person)
    }
  }
  return [...found.values()].sort((a, b) => b.open - a.open || a.name.localeCompare(b.name))
}
