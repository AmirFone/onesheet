import type { EditorView } from "prosemirror-view"
import { changeSheet, rowIndexAt, sheetState, type SheetState } from "./sheet-state"
import type { EditorState } from "prosemirror-state"
import { scaleOf } from "./zoom"

const GROWING = 480
const DOUBLE_CLICK = 200
const GLIDING = 260

/**
 * The section with the caret is large. It waits for the pointer to let go, or
 * rows would move under a click, a double click, or a selection being dragged.
 */
export function holdFocusWhilePressed(view: EditorView) {
  let timer: ReturnType<typeof setTimeout>
  const hold = (held: boolean) => {
    if (sheetState(view.state).held !== held) view.dispatch(changeSheet(view.state.tr, { held }))
  }
  const press = () => {
    clearTimeout(timer)
    hold(true)
  }
  const release = () => {
    clearTimeout(timer)
    timer = setTimeout(() => hold(false), DOUBLE_CLICK)
  }
  const now = () => {
    clearTimeout(timer)
    hold(false)
  }
  view.dom.addEventListener("dblclick", now, true)
  view.dom.addEventListener("pointerdown", press, true)
  window.addEventListener("pointerup", release)
  window.addEventListener("pointercancel", release)
  return () => {
    clearTimeout(timer)
    view.dom.removeEventListener("dblclick", now, true)
    view.dom.removeEventListener("pointerdown", press, true)
    window.removeEventListener("pointerup", release)
    window.removeEventListener("pointercancel", release)
  }
}

/** Notes where rows are, and returns a function that slides them from there to where they are by then. */
function slideFrom(view: EditorView) {
  const shown = () =>
    [...view.dom.querySelectorAll<HTMLElement>(".row:not(.is-hidden)")].flatMap((element) => {
      const { top, bottom } = element.getBoundingClientRect()
      return bottom > 0 && top < innerHeight ? [{ element, id: element.dataset.id, top }] : []
    })
  const before = new Map(shown().map(({ id, top }) => [id, top]))
  return () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const scale = scaleOf(view)
    for (const { element, id, top } of shown()) {
      const by = ((before.get(id) ?? top) - top) / scale
      if (by) element.animate([{ transform: `translateY(${by}px)` }, { transform: "none" }], { duration: GLIDING, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" })
    }
  }
}

const caretRow = ({ rows }: SheetState, state: EditorState) => rows[rowIndexAt(rows, state.selection.head)]!

/** Applies `next`. If another section grows, the caret's row stays where it is on screen. */
export function updateInPlace(view: EditorView, next: EditorState, glide: boolean, eachFrame: () => void, done: () => void) {
  const sheet = sheetState(next)
  const { id } = caretRow(sheet, next)
  const moved = sheet.focus !== sheetState(view.state).focus
  const row = moved && view.dom.querySelector<HTMLElement>(`[data-id="${CSS.escape(id!)}"]`)
  const top = row ? row.getBoundingClientRect().top : 0
  const slide = glide ? slideFrom(view) : undefined
  view.updateState(next)
  slide?.()
  if (!row) return

  const page = view.dom.closest(".page")!
  const end = performance.now() + GROWING
  let steady = true
  const letGo = () => (steady = false)
  page.addEventListener("wheel", letGo, { once: true, passive: true })
  const follow = () => {
    if (view.isDestroyed) return
    if (steady && row.isConnected) page.scrollTop += row.getBoundingClientRect().top - top
    eachFrame()
    if (performance.now() < end) return void requestAnimationFrame(follow)
    page.removeEventListener("wheel", letGo)
    done()
  }
  follow()
}
