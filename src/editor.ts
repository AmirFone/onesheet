import { history, redo, undo } from "prosemirror-history"
import { InputRule, inputRules } from "prosemirror-inputrules"
import { keymap } from "prosemirror-keymap"
import { EditorState, Plugin, type Command, type Transaction } from "prosemirror-state"
import { EditorView } from "prosemirror-view"
import type { Sheet } from "./backend"
import { sliceFromClipboard, textFromSlice } from "./clipboard"
import * as commands from "./commands"
import { updateInPlace } from "./focus"
import { RowNodeView, type OpenReminder } from "./row-view"
import { attrsOf, docFromRows } from "./schema"
import { caretAt, rowIndexAt, sheetPlugin, sheetState } from "./sheet-state"

export interface EditorHooks {
  openReminder: OpenReminder
  openRowMenu: (event: MouseEvent, wholeRow: boolean) => void
  filterPerson: (name: string) => void
  /** Sees keys first; returns true when an open popup used the key. */
  popupKey: (event: KeyboardEvent) => boolean
  changed: (state: EditorState, tr: Transaction) => void
  /** Runs on each frame while a section grows, then `settled` once. */
  moving: () => void
  settled: () => void
  shortcuts: Record<string, Command>
}

/** Habits from other editors: "# " makes a category, "- " adds nothing. */
const typingRules = inputRules({
  rules: [
    new InputRule(/^#\s$/, (state, _, start, end) =>
      attrsOf(state.doc.resolve(start).parent).kind === "note"
        ? state.tr.delete(start, end).setNodeAttribute(state.doc.resolve(start).before(), "kind", "category")
        : null,
    ),
    new InputRule(/^(?:[-*•]|\[ ?\])\s$/, (state, _, start, end) => state.tr.delete(start, end)),
  ],
})

export function createState(sheet: Sheet, shortcuts: Record<string, Command> = {}) {
  return EditorState.create({
    doc: docFromRows(sheet.rows),
    plugins: [
      typingRules,
      keymap(shortcuts),
      keymap({
        Tab: commands.indent,
        "Shift-Tab": commands.outdent,
        "Mod-]": commands.indent,
        "Mod-[": commands.outdent,
        Enter: commands.newRow,
        "Shift-Enter": commands.newRow,
        "Mod-Enter": commands.toggleChecked,
        Backspace: commands.deleteBackward,
        "Mod-Backspace": commands.deleteBackward,
        "Alt-Backspace": commands.deleteBackward,
        Delete: commands.deleteForward,
        "Alt-ArrowUp": commands.moveUp,
        "Alt-ArrowDown": commands.moveDown,
        "Mod-.": commands.foldRow(),
        "Mod-Shift-.": commands.foldAll,
        "Mod-Shift->": commands.foldAll,
        "Mod-z": undo,
        "Mod-Shift-z": redo,
      }),
      history(),
      sheetPlugin({ query: "", hideDone: sheet.settings.hideDone, sinkDone: sheet.settings.sinkDone }, sheet.reminders),
      new Plugin({
        props: {
          clipboardTextSerializer: textFromSlice,
          handlePaste(view, event, slice) {
            const internal = event.clipboardData?.types.includes("text/html")
              && event.clipboardData.getData("text/html").includes("data-pm-slice")
            const pasted = internal ? slice : event.clipboardData && sliceFromClipboard(event.clipboardData)
            if (!pasted) return true
            if (typeof pasted === "string") view.dispatch(view.state.tr.insertText(pasted).scrollIntoView())
            else if (internal && pasted.content.childCount === 1 && pasted.openStart) return false
            else view.dispatch(commands.insertRows(view.state, pasted))
            return true
          },
        },
      }),
    ],
  })
}

export function createEditor(mount: HTMLElement, sheet: Sheet, hooks: EditorHooks): EditorView {
  return new EditorView(mount, {
    state: createState(sheet, hooks.shortcuts),
    attributes: { class: "sheet", spellcheck: "true", "aria-label": "Notes" },
    nodeViews: {
      row: (node, view, _, decorations) => new RowNodeView(node, view, decorations, hooks.openReminder),
    },
    handleKeyDown: (_, event) => hooks.popupKey(event),
    handleDOMEvents: {
      dblclick(_, event) {
        if (!(event.target as HTMLElement).closest("button")) hooks.openRowMenu(event, true)
      },
      contextmenu(view, event) {
        event.preventDefault()
        const at = view.posAtCoords({ left: event.clientX, top: event.clientY })
        if (!at) return
        const { from, to, empty } = view.state.selection
        const onSelection = !empty && at.pos >= from && at.pos <= to
        if (!onSelection) view.dispatch(caretAt(view.state.tr, at.pos))
        hooks.openRowMenu(event, !onSelection)
      },
    },
    handleClick(view, pos, event) {
      const { rows, veiled } = sheetState(view.state)
      if (veiled[rowIndexAt(rows, pos)] && event.button === 0) return commands.reveal(pos)(view.state, view.dispatch)
      const person = (event.target as HTMLElement).closest<HTMLElement>(".mention")?.dataset.person
      if (!person || !event.metaKey) return false
      hooks.filterPerson(person)
      return true
    },
    dispatchTransaction(this: EditorView, tr) {
      updateInPlace(this, this.state.apply(tr), Boolean(tr.getMeta(commands.GLIDE)), hooks.moving, hooks.settled)
      hooks.changed(this.state, tr)
    },
  })
}
