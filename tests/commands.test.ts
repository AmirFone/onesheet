import { EditorState } from "prosemirror-state"
import { undo } from "prosemirror-history"
import { describe, expect, it } from "vitest"
import * as c from "../src/commands"
import { rowsFromDoc } from "../src/schema"
import { changeSheet, sheetState } from "../src/sheet-state"
import { DEEPEST_START, dropSpot } from "../src/outline"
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
  "moves the first row of a section in too": [["# w", "a|", "b"], ["# w", "  a|", "b"]],
  "moves a whole section in and keeps its shape": [["# v", "z", "# w", "|a", "b", "  c", "d|"], ["# v", "z", "# w", "  |a", "  b", "    c", "  d|"]],
  "moves the rows of a section selected with its heading": [["# |w", "a", "  b|"], ["# |w", "  a", "    b|"]],
  "moves every selected section": [["# v", "|a", "# w", "b|"], ["# v", "  |a", "# w", "  b|"]],
  "moves every selected row together": [["a", "b|", "c|"], ["a", "  b|", "  c|"]],
  "keeps the shape of a selected block": [["a", "b|", "  c", "d|"], ["a", "  b|", "    c", "  d|"]],
  "opens a folded row it moves into": [["+ a", "  b", "c|"], ["a", "  b", "  c|"]],
  "carries hidden children of a folded row": [["a", "+ b|", "  c"], ["a", "  + b|", "    c"]],
})

cases("outdent", c.outdent, {
  "moves the subtree back": [["a", "  b|", "    c"], ["a", "b|", "  c"]],
  "stops at the left edge": [["a", "b|"], ["a", "b|"]],
  "moves a whole section back": [["# w", "  |a", "    b", "  c|"], ["# w", "|a", "  b", "c|"]],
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
  "starts level with an indented section": [["# w|", "  a"], ["# w", "  |", "  a"]],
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
  "leaves its parent at the top of the sheet": [["a", "  b|"], ["b|", "a"]],
  "joins the group above, at the same level": [["a", "  a2", "b", "  c|", "  d"], ["a", "  a2", "  c|", "b", "  d"]],
  "crosses into the category above": [["# v", "a", "# w", "b|"], ["# v", "a", "b|", "# w"]],
  "stops above indented rows without adopting them": [["# v", "  a", "b|"], ["# v", "  b|", "  a"]],
  "moves a whole category": [["# v", "a", "# w|", "b"], ["# w|", "b", "# v", "a"]],
})

cases("move down", c.moveDown, {
  "swaps with the sibling below": [["a|", "  b", "c", "  d"], ["c", "  d", "a|", "  b"]],
  "crosses into the category below": [["# v", "a|", "# w", "b"], ["# v", "# w", "a|", "b"]],
  "stops at the end": [["a", "b|"], ["a", "b|"]],
  "lines up with an indented section below": [["# v", "a|", "# w", "  b"], ["# v", "# w", "  a|", "  b"]],
  "joins the group below, at the same level": [["a", "  b|", "c", "  d"], ["a", "c", "  b|", "  d"]],
  "leaves its group for the next section": [["# v", "a", "  b|", "# w", "c"], ["# v", "a", "# w", "b|", "c"]],
  "passes a folded row instead of vanishing into it": [["a", "  b|", "+ c", "  d", "e"], ["a", "+ c", "  d", "b|", "e"]],
})

cases("check off", c.toggleChecked, {
  "checks what is underneath too": [["a|", "  b", "c"], ["c", "x a|", "  x b"]],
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

describe("move to section", () => {
  const to = (source: string, name: string) => {
    const state = sheet(source)
    return show(press(state, c.moveToSection(sheetState(state).rows.find((row) => row.node.textContent === name)!.id!)))
  }
  it("files the row and what is under it at the end, and leaves the caret behind", () => {
    expect(to("# v\na|\n  a2\nb\n# w\nc\n  c2\n# y\nd", "w")).toBe("# v\nb|\n# w\nc\n  c2\na\n  a2\n# y\nd")
  })
  it("brings a nested row to the top level", () => {
    expect(to("# v\na\n  b|\n# w", "w")).toBe("# v\na|\n# w\nb")
  })
  it("lines up with an indented section", () => {
    expect(to("# v\na|\n# w\n  b", "w")).toBe("# v|\n# w\n  b\n  a")
  })
  it("works upward too", () => {
    expect(to("# v\na\n# w\nb|", "v")).toBe("# v\na\nb\n# w|")
  })
})

describe("dragging a row by its bullet", () => {
  /** Drops `id` in front of the row called `before` (or at the end), aiming for `depth`. */
  const drag = (source: string, id: string, before: string | null, depth = 0) => {
    const state = sheet(source)
    const { rows, views } = sheetState(state)
    const block = c.draggedBlock(state, id)!
    const index = before ? rows.findIndex((row) => row.id === before) : rows.length
    return press(state, c.dropBlock(block, dropSpot(rows, views, block.from, block.to, index, depth)))
  }
  const result = (...args: Parameters<typeof drag>) => show(drag(...args)).replaceAll("|", "")

  it("moves a row to the top with everything under it", () => {
    expect(result("a\nb\n  b2\nc\n  c2", "c", "a")).toBe("c\n  c2\na\nb\n  b2")
  })
  it("moves a row down", () => {
    expect(result("a\n  a2\nb\nc", "a", "c")).toBe("b\na\n  a2\nc")
  })
  it("nests under the row above when aimed further right", () => {
    expect(result("a\nb\nc", "c", "b", 1)).toBe("a\n  c\nb")
  })
  it("changes only the indent when dropped in place", () => {
    expect(result("a\nb\n  b2", "b", null, 1)).toBe("a\n  b\n    b2")
  })
  it("cannot land deeper than the row above allows", () => {
    expect(result("a\nb\nc", "c", "b", 9)).toBe("a\n  c\nb")
  })
  it("cannot pull the next row's nesting apart", () => {
    expect(result("a\n  a2\nz", "z", "a2", 0)).toBe("a\n  z\n  a2")
  })
  it("lands after a folded row, never inside it", () => {
    expect(result("+ a\n  a2\nb\nz", "z", "b", 1)).toBe("+ a\n  a2\nz\nb")
  })
  it("lines up at the top of an indented section", () => {
    expect(result("# v\na\n# w\n  b", "a", "b")).toBe("# v\n# w\n  a\n  b")
  })
  it("moves between categories", () => {
    expect(result("# v\na\n# w\nb", "b", "a")).toBe("# v\nb\na\n# w")
  })
  it("moves a whole category, only between categories", () => {
    expect(result("# v\na\na3\n# w\nb", "w", "a3")).toBe("# v\na\na3\n# w\nb")
    expect(result("# v\na\n# w\nb", "w", "v")).toBe("# w\nb\n# v\na")
  })
  it("takes every selected row along", () => {
    expect(result("z\na|\nb|\nc", "b", "z")).toBe("a\nb\nz\nc")
  })
  it("keeps the row's identity and undoes in one step", () => {
    const state = drag("a\nb\nc", "c", "a")
    expect(ids(state)).toEqual(["c", "a", "b"])
    expect(ids(press(state, undo))).toEqual(["a", "b", "c"])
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

describe("turning a parent into a section", () => {
  it("moves its children to the left edge", () => {
    expect(show(press(sheet("a|\n  b\n  c"), c.toggleCategory)).replace("|", "")).toBe("# a\nb\nc")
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

cases("crossing off", c.toggleChecked, {
  "slides the row below the open ones, with what is under it": [["a|", "  a2", "b", "x c"], ["b", "x a|", "  x a2", "x c"]],
  "slides it back up when reopened": [["a", "x b", "x c|"], ["a", "c|", "x b"]],
  "stays inside its parent": [["a", "  b|", "  c", "d"], ["a", "  c", "  x b|", "d"]],
  "stays inside its section": [["# v", "a|", "b", "# w", "c"], ["# v", "b", "x a|", "# w", "c"]],
  "brings a reopened parent up as well": [["a", "x b", "x c", "  x d|"], ["a", "c", "  d|", "x b"]],
  "keeps several rows in order": [["a|", "b|", "c"], ["c", "x a|", "x b|"]],
})

describe("blurring a section", () => {
  const veiled = (state: EditorState) => {
    const { rows, veiled } = sheetState(state)
    return rows.filter((_, i) => veiled[i]).map((row) => row.node.textContent)
  }

  it("covers its rows, not its name or other sections", () => {
    const state = press(sheet("# v\na|\n  b\n# w\nc"), c.toggleBlur)
    expect(show(state)).toBe("# ~ v\na|\n  b\n# w\nc")
    expect(veiled(state)).toEqual(["a", "b"])
    expect(veiled(press(state, c.toggleBlur))).toEqual([])
  })

  it("can be read until the caret leaves the section", () => {
    const blurred = sheet("# ~ v\na\n# w\nc|")
    const read = press(blurred, c.reveal(sheetState(blurred).rows[1]!.pos + 1))
    expect(veiled(read)).toEqual([])
    expect(veiled(press(read, c.goToRow("c")))).toEqual(["a"])
  })

  it("blurs again when the window is left", () => {
    const blurred = sheet("# ~ v\na|")
    const read = press(blurred, c.reveal(sheetState(blurred).rows[1]!.pos + 1))
    expect(veiled(press(read, c.hideRevealed))).toEqual(["a"])
  })

  it("does nothing outside any section", () => {
    expect(show(press(sheet("a|"), c.toggleBlur))).toBe("a|")
  })
})

it("leaves finished rows in place when that is switched off", () => {
  expect(show(press(sheet("a|\nb", { sinkDone: false }), c.toggleChecked))).toBe("x a|\nb")
})

it("crossing off and moving down is one step to undo", () => {
  expect(show(press(sheet("a|\nb"), c.toggleChecked, undo))).toBe("a|\nb")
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
        if (random(5) === 0) state = state.apply(state.tr.insertText(random(2) ? "x" : " @sam "))
        state = press(state, all[random(all.length)]!)

        const after = sheetState(state)
        const drawn = (set: typeof after.decorations) =>
          set.find().map((d) => `${d.from}-${d.to} ${d.spec.classes ?? "mention"}`).sort()
        const rebuilt = EditorState.create({ doc: state.doc, selection: state.selection, plugins: state.plugins })
        expect(drawn(after.decorations)).toEqual(drawn(sheetState(rebuilt).decorations))
        after.rows.forEach((row, i) => {
          const above = after.rows[i - 1]
          expect(row.depth).toBeLessThanOrEqual(above?.kind === "note" ? above.depth + 1 : DEEPEST_START)
        })
        expect(new Set(ids(state)).size).toBe(after.rows.length)
        const caret = after.rows.findLastIndex((row) => row.pos < state.selection.head)
        expect(after.views[caret]!.hidden).toBe(false)
      }
    }
  })
})
