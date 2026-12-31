import type { Command, EditorState } from "prosemirror-state"
import { TextSelection } from "prosemirror-state"
import type { Settings } from "../src/backend"
import { createState } from "../src/editor"
import { rowsFromDoc, type Row } from "../src/schema"
import { sheetState } from "../src/sheet-state"

export const settings: Settings = {
  nagMinutes: 10,
  sound: true,
  hideFromCapture: true,
  showInDock: false,
  launchAtLogin: true,
  hideDone: false,
  sinkDone: true,
  movement: 50,
  bullets: {
    main: { shape: "dot", color: "#ffc05a" },
    sub: { shape: "ring", color: "#a5c8f2" },
    size: "medium",
  },
}

/**
 * One row per line, two spaces per level. "# " is a category, "x " is checked,
 * "+ " is folded, "~ " is blurred, and "|" marks the caret or, twice, the ends of a selection.
 */
export function sheet(source: string, options: Partial<Settings> = {}): EditorState {
  const lines = source.split("\n").filter((line) => line.trim())
  const base = Math.min(...lines.map((line) => /^ */.exec(line)![0].length))
  const carets: [number, number][] = []
  const rows: Row[] = lines.map((line, index) => {
    const indent = (/^ */.exec(line)![0].length - base) / 2
    let text = line.trim()
    const flags = { "# ": false, "x ": false, "+ ": false, "~ ": false }
    for (let flag; (flag = Object.keys(flags).find((prefix) => `${text} `.startsWith(prefix))); ) {
      flags[flag as keyof typeof flags] = true
      text = text.slice(2)
    }
    if (text === "_") text = ""
    if (text === "_|") text = "|"
    for (let at; (at = text.indexOf("|")) >= 0; ) {
      carets.push([index, at])
      text = text.replace("|", "")
    }
    return {
      id: text.replace(/\W/g, "") || `row${index}`,
      kind: flags["# "] ? "category" : "note",
      indent,
      checked: flags["x "],
      collapsed: flags["+ "],
      blurred: flags["~ "],
      content: text ? [{ text }] : [],
    }
  })
  const state = createState({ rows, reminders: {}, settings: { ...settings, ...options } })
  if (!carets.length) return state
  const positions = carets.map(([row, offset]) => sheetState(state).rows[row]!.pos + 1 + offset)
  return state.apply(
    state.tr.setSelection(TextSelection.create(state.doc, positions[0]!, positions.at(-1)!)),
  )
}

export function show(state: EditorState): string {
  const { rows } = sheetState(state)
  const { from, to, empty } = state.selection
  return rows
    .map((row) => {
      let text = row.node.textContent
      const start = row.pos + 1
      const inside = (pos: number) => pos >= start && pos <= start + text.length
      if (!empty && inside(to)) text = `${text.slice(0, to - start)}|${text.slice(to - start)}`
      if (inside(from) && from <= start + row.node.content.size) text = `${text.slice(0, from - start)}|${text.slice(from - start)}`
      const flags = (row.kind === "category" ? "# " : "") + (row.checked ? "x " : "") + (row.collapsed ? "+ " : "") + (row.blurred ? "~ " : "")
      return "  ".repeat(row.indent) + flags + (text || "_")
    })
    .join("\n")
}

export function press(state: EditorState, ...commands: Command[]): EditorState {
  for (const command of commands) command(state, (tr) => (state = state.apply(tr)))
  return state
}

export const visible = (state: EditorState) => {
  const { rows, views } = sheetState(state)
  return rows.filter((_, i) => !views[i]!.hidden).map((row) => row.node.textContent)
}

export const ids = (state: EditorState) => rowsFromDoc(state.doc).map((row) => row.id)
