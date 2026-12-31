import { Fragment, Slice } from "prosemirror-model"
import { describe, expect, it } from "vitest"
import { rowsFromText, textFromHtmlLists, textFromSlice } from "../src/clipboard"
import { insertRows } from "../src/commands"
import { ids, sheet, show } from "./helpers"

const paste = (into: string, text: string) => {
  const state = sheet(into)
  return show(state.apply(insertRows(state, new Slice(Fragment.from(rowsFromText(text)), 0, 0))))
}

describe("pasting text", () => {
  it.each([
    ["two spaces", "- a\n  - b\n    - c\n- d"],
    ["four spaces", "* a\n    * b\n        * c\n* d"],
    ["tabs", "• a\n\t• b\n\t\t• c\n• d"],
    ["numbers", "1. a\n   2. b\n      3) c\n4. d"],
  ])("reads the nesting from %s", (_, text) => {
    expect(paste("_|", text)).toBe("a\n  b\n    c\nd|")
  })

  it("nests relative to the row it lands on", () => {
    expect(paste("top\n  _|", "a\n  b")).toBe("top\n  a\n    b|")
  })

  it("continues the row when pasted into text", () => {
    expect(paste("to|day", "a\nb")).toBe("toa\nb|day")
  })

  it("understands checkboxes and headings", () => {
    expect(paste("_|", "# Work\n- [x] done\n- [ ] open")).toBe("# Work\nx done\nopen|")
  })
})

describe("copying and pasting rows", () => {
  it("gives a copy its own identity but lets a cut row keep its own", () => {
    const state = sheet("a\n_|")
    const copy = new Slice(Fragment.from(state.doc.firstChild!), 0, 0)
    const pasted = ids(state.apply(insertRows(state, copy)))
    expect(pasted[0]).toBe("a")
    expect(pasted[1]).not.toBe("a")

    const afterCut = sheet("z\n_|")
    expect(ids(afterCut.apply(insertRows(afterCut, copy)))).toEqual(["z", "a"])
  })

  it("writes an indented list other apps understand", () => {
    const { doc } = sheet("# w\na\n  x b")
    expect(textFromSlice(doc.slice(0, doc.content.size))).toBe("# w\n- a\n\t- [x] b")
  })
})

describe("copied web lists", () => {
  it("keep their nesting", () => {
    const html = "<p>Intro</p><ul><li>a<ul><li><b>b</b> bold</li></ul></li><li><p>c</p></li></ul>"
    expect(textFromHtmlLists(html)).toBe("Intro\n- a\n\t- b bold\n- c")
  })

  it("are left alone when there is no list", () => {
    expect(textFromHtmlLists("<b>hello</b>")).toBeNull()
  })
})
