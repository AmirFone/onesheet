import { undo } from "prosemirror-history"
import { describe, expect, it } from "vitest"
import * as c from "../src/commands"
import { rowsFromDoc } from "../src/schema"
import { changeSheet, sheetState } from "../src/sheet-state"
import { ids, press, sheet, show, visible } from "./helpers"
import type { Command } from "prosemirror-state"

const cases = (name: string, command: Command, table: Record<string, [string[], string[]]>) =>
  describe(name, () => {
    for (const [title, [before, after]] of Object.entries(table)) {
      it(title, () => expect(show(press(sheet(before.join("\n")), command))).toBe(after.join("\n")))
    }
  })

cases("indent", c.indent, {
  "nests a row under the one above, from anywhere in the text": [["a", "b|c"], ["a", "  b|c"]],
  "takes the whole subtree along": [["a", "b|", "  c", "    d"], ["a", "  b|", "    c", "      d"]],
  "never goes more than one level below the row above": [["a", "  b|"], ["a", "  b|"]],
  "leaves the first row alone": [["a|", "b"], ["a|", "b"]],
  "leaves the first row of a category alone": [["# w", "a|"], ["# w", "a|"]],
  "moves every selected row together": [["a", "b|", "c|"], ["a", "  b|", "  c|"]],
  "keeps the shape of a selected block": [["a", "b|", "  c", "d|"], ["a", "  b|", "    c", "  d|"]],
  "is all or nothing when the block cannot move": [["|a", "b|"], ["|a", "b|"]],
  "opens a folded row it moves into": [["+ a", "  b", "c|"], ["a", "  b", "  c|"]],
  "carries hidden children of a folded row": [["a", "+ b|", "  c"], ["a", "  + b|", "    c"]],
})

cases("outdent", c.outdent, {
  "moves the subtree back": [["a", "  b|", "    c"], ["a", "b|", "  c"]],
  "stops at the left edge": [["a", "b|"], ["a", "b|"]],
  "never moves rows that were not touched": [["a", "  b|", "  c"], ["a", "b|", "  c"]],
  "does not swallow the next row into a fold": [["a", "  + b|", "    c", "  d"], ["a", "b|", "  c", "  d"]],
})

cases("Enter", c.newRow, {
  "adds a sibling": [["a|", "b"], ["a", "|_", "b"].map((l) => l.replace("|_", "|"))],
  "keeps the indent": [["a", "  b|"], ["a", "  b", "  |"]],
  "splits the text at the caret": [["ab|cd"], ["ab", "|cd"]],
  "adds a first child under an open parent": [["a|", "  b"], ["a", "  |", "  b"]],
  "skips past the hidden children of a folded parent": [["+ a|", "  b"], ["+ a", "  b", "|"]],
  "makes room above when pressed at the start": [["a", "|b"], ["a", "_", "|b"]],
  "steps out of the nesting on an empty row": [["a", "  _|"], ["a", "|"]],
  "starts a note under a category": [["# w|", "a"], ["# w", "|", "a"]],
  "opens a folded category to show the new note": [["# + w|", "a"], ["# w", "|", "a"]],
  "does not copy the tick to the new row": [["x a|"], ["x a", "|"]],
  "keeps hidden children with the second half of a split": [["+ a|b", "  c"], ["a", "+ |b", "  c"]],
  "replaces a selection": [["a|bc", "de|f"], ["a", "|f"]],
})

cases("Backspace at the start of a row", c.deleteBackward, {
  "outdents first": [["a", "  |b"], ["a", "|b"]],
  "then joins the row above": [["a", "|b"], ["a|b"]],
  "deletes an empty row at any depth": [["a", "  _|"], ["a|"]],
  "keeps siblings level when their empty parent goes": [["a", "_|", "  b", "  c"], ["a|", "  b", "  c"]],
  "turns a category back into a note": [["a", "# |w"], ["a", "|w"]],
  "removes an empty row above instead of losing this one's state": [["_", "x |b"], ["x |b"]],
  "does not join into hidden rows": [["+ a", "  b", "|c"], ["+ a", "  b", "|c"]],
  "leaves the caret on something visible": [["+ a", "  b", "_|"], ["+ a|", "  b"]],
})

cases("Delete at the end of a row", c.deleteForward, {
  "joins the next row": [["a|", "b"], ["a|b"]],
  "does not eat hidden rows": [["+ a|", "  b"], ["+ a|", "  b"]],
  "drops an empty row and keeps the next one's tick": [["_|", "x b"], ["x |b"]],
})

cases("move up", c.moveUp, {
  "swaps with the sibling above, subtrees included": [["a", "  b", "c|", "  d"], ["c|", "  d", "a", "  b"]],
  "stays inside its parent": [["a", "  b|"], ["a", "  b|"]],
  "crosses into the category above": [["# v", "a", "# w", "b|"], ["# v", "a", "b|", "# w"]],
  "moves a whole category": [["# v", "a", "# w|", "b"], ["# w|", "b", "# v", "a"]],
})

cases("move down", c.moveDown, {
  "swaps with the sibling below": [["a|", "  b", "c", "  d"], ["c", "  d", "a|", "  b"]],
  "crosses into the category below": [["# v", "a|", "# w", "b"], ["# v", "# w", "a|", "b"]],
  "stops at the end": [["a", "b|"], ["a", "b|"]],
})

cases("check off", c.toggleChecked, {
  "checks what is underneath too": [["a|", "  b", "c"], ["x a|", "  x b", "c"]],
  "reopens the parents of a reopened row": [["x a", "  x b|", "  x c"], ["a", "  b|", "  x c"]],
  "checks every selected row": [["|a", "x b|"], ["x |a", "x b|"]],
  "ignores categories": [["# w|", "a"], ["# w|", "a"]],
})

cases("fold", c.foldRow(), {
  "folds the row": [["a|", "  b"], ["+ a|", "  b"]],
  "folds the parent from inside and keeps the caret in view": [["a", "  b|"], ["+ a|", "  b"]],
  "does nothing without children": [["a|"], ["a|"]],
})

describe("fold all", () => {
  it("folds categories, then opens everything", () => {
    const folded = press(sheet("# v\na\n# w\nb|\n  c"), c.foldAll)
    expect(visible(folded)).toEqual(["v", "w"])
    expect(visible(press(folded, c.foldAll))).toEqual(["v", "a", "w", "b", "c"])
  })
})

describe("row identity", () => {
  it("stays with the text when Enter is pressed at its start", () => {
    const state = press(sheet("|call"), c.newRow)
    expect(ids(state)[1]).toBe("call")
  })

  it("survives a move and every edit is undone in one step", () => {
    const before = sheet("a\nb|\n  c")
    const moved = press(before, c.moveUp)
    expect(ids(moved)).toEqual(["b", "c", "a"])
    expect(show(press(moved, undo))).toBe(show(before))
  })

  it("is never shared by two rows", () => {
    const state = sheet("a\nb|")
    const copy = state.apply(state.tr.insert(state.doc.content.size, state.doc.firstChild!))
    expect(new Set(ids(copy)).size).toBe(3)
  })
})

describe("deleting a parent", () => {
  it("keeps its children level with each other", () => {
    const state = sheet("a\n  b\n    c\n  d")
    const { rows } = sheetState(state)
    expect(show(state.apply(state.tr.delete(0, rows[1]!.pos)))).toBe("|b\n  c\nd")
  })
})

describe("highlight", () => {
  it("covers the whole row when nothing is selected, and toggles off", () => {
    const on = press(sheet("ab|c"), c.highlight("green"))
    expect(rowsFromDoc(on.doc)[0]!.content).toEqual([{ text: "abc", highlight: "green" }])
    expect(rowsFromDoc(press(on, c.highlight("green")).doc)[0]!.content).toEqual([{ text: "abc" }])
  })

  it("changes color instead of stacking", () => {
    const state = press(sheet("|abc|"), c.highlight("green"), c.highlight("pink"))
    expect(rowsFromDoc(state.doc)[0]!.content).toEqual([{ text: "abc", highlight: "pink" }])
  })
})

describe("what is on screen", () => {
  const search = (source: string, query: string, hideDone = false) => {
    const state = sheet(source)
    return visible(state.apply(changeSheet(state.tr, { options: { query, hideDone } })))
  }

  it("shows matches with their parents and children, folded or not", () => {
    expect(search("|z\n# + w\na\n  bank\n    c\nd", "bank")).toEqual(["z", "w", "a", "bank", "c"])
  })

  it("matches a person exactly", () => {
    expect(search("|z\nask @sam\nask @samir\nmail sam@x.co", "@Sam")).toEqual(["z", "ask @sam"])
  })

  it("hides done rows but not open work under them", () => {
    expect(search("|z\nx a\nx b\n  c\nx d\n  x e", "", true)).toEqual(["z", "b", "c"])
  })

  it("keeps the row being edited", () => {
    expect(search("a\nx b|", "", true)).toEqual(["a", "b"])
  })
})

describe("any sequence of edits", () => {
  const all: Command[] = [c.indent, c.outdent, c.newRow, c.deleteBackward, c.deleteForward, c.moveUp, c.moveDown,
    c.toggleChecked, c.foldRow(), c.foldAll, c.toggleCategory, c.addCategory, undo]

  it("leaves a valid outline with the caret on a visible row", () => {
    let seed = 7
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below
    for (let run = 0; run < 60; run++) {
      let state = sheet("# w\na|\n  b\n    c\n  d\n+ e\n  f\n# v\ng\n_")
      for (let step = 0; step < 60; step++) {
        const { rows } = sheetState(state)
        if (random(3) === 0) {
          const visibleRows = rows.filter((_, i) => !sheetState(state).views[i]!.hidden)
          state = press(state, c.goToRow(visibleRows[random(visibleRows.length)]!.id!))
        }
        if (random(5) === 0) state = state.apply(state.tr.insertText("x"))
        state = press(state, all[random(all.length)]!)

        const after = sheetState(state)
        after.rows.forEach((row, i) => {
          const above = after.rows[i - 1]?.depth ?? -1
          expect(row.depth).toBeLessThanOrEqual(above + 1)
        })
        expect(new Set(ids(state)).size).toBe(after.rows.length)
        const caret = after.rows.findLastIndex((row) => row.pos < state.selection.head)
        expect(after.views[caret]!.hidden).toBe(false)
      }
    }
  })
})
