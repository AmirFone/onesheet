import type { EditorView } from "prosemirror-view"
import { checkRow, draggedBlock, dropBlock } from "./commands"
import { dropSpot, type DropSpot } from "./outline"
import { sheetState } from "./sheet-state"
import { scaleOf } from "./zoom"

const DRAG_DISTANCE = 4
const SCROLL_EDGE = 48
const SCROLL_STEP = 10

/** A bullet does two things: a click crosses the row off, a drag moves it. */
export function pressBullet(view: EditorView, id: string, press: PointerEvent) {
  const canvas = view.dom.parentElement!
  const page = canvas.parentElement!
  const line = document.createElement("div")
  line.className = "drop-line"
  let pointer = press
  let spot: DropSpot | null = null
  let block: ReturnType<typeof draggedBlock> = null
  let frame = 0

  const elementOf = (pos: number) => view.nodeDOM(pos) as HTMLElement

  const begin = () => {
    block = draggedBlock(view.state, id)
    if (!block) return
    for (const row of block.rows.slice(block.from, block.to)) elementOf(row.pos).classList.add("is-dragged")
    document.body.classList.add("is-dragging")
    canvas.append(line)
    frame = requestAnimationFrame(follow)
  }

  /** Runs every frame so the target keeps up while the page scrolls itself. */
  const follow = () => {
    const { top, bottom } = page.getBoundingClientRect()
    if (pointer.clientY < top + SCROLL_EDGE) page.scrollTop -= SCROLL_STEP
    else if (pointer.clientY > bottom - SCROLL_EDGE) page.scrollTop += SCROLL_STEP
    aim()
    frame = requestAnimationFrame(follow)
  }

  const aim = () => {
    const { rows, views } = sheetState(view.state)
    const { from, to } = block!
    const targets = rows.flatMap((row, i) =>
      views[i]!.hidden || (i >= from && i < to) ? [] : [{ i, box: elementOf(row.pos).getBoundingClientRect() }],
    )
    if (!targets.length) return
    const step = parseFloat(getComputedStyle(view.dom).getPropertyValue("--step")) * scaleOf(view)
    const startIndent = rows[from]!.indent
    const wanted = Math.round(startIndent + (pointer.clientX - press.clientX) / step)
    const under = targets.find(({ box }) => pointer.clientY < box.top + box.height / 2)
    spot = dropSpot(rows, views, from, to, under?.i ?? rows.length, wanted)

    const below = targets.find(({ i }) => i >= spot!.index)
    const edge = below ? below.box.top : targets.at(-1)!.box.bottom
    line.style.top = `${edge - canvas.getBoundingClientRect().top}px`
    line.style.left = `${parseFloat(getComputedStyle(view.dom).paddingLeft) * scaleOf(view) + spot.indent * step}px`
  }

  const move = (event: PointerEvent) => {
    pointer = event
    const distance = Math.hypot(event.clientX - press.clientX, event.clientY - press.clientY)
    if (!block && distance > DRAG_DISTANCE) begin()
  }

  const finish = () => {
    cancelAnimationFrame(frame)
    line.remove()
    document.body.classList.remove("is-dragging")
    view.dom.querySelectorAll(".is-dragged").forEach((element) => element.classList.remove("is-dragged"))
    window.removeEventListener("pointermove", move)
    window.removeEventListener("pointerup", release)
    window.removeEventListener("pointercancel", finish)
    window.removeEventListener("keydown", cancel, true)
  }

  const release = (event: PointerEvent) => {
    pointer = event
    if (block) aim()
    finish()
    if (!block) checkRow(id)(view.state, view.dispatch)
    else if (spot) dropBlock(block, spot)(view.state, view.dispatch)
  }

  const cancel = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return
    event.preventDefault()
    event.stopPropagation()
    finish()
  }

  window.addEventListener("pointermove", move)
  window.addEventListener("pointerup", release)
  window.addEventListener("pointercancel", finish)
  window.addEventListener("keydown", cancel, true)
}
