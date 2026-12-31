import type { EditorView } from "prosemirror-view"

const SMALLEST = 0.05
const LARGEST = 20
const STEP = 1.25
const GLIDE = 160
const WHEEL_SPEED = 0.0025
const KEPT_AS = "zoom"

/** Safari's trackpad pinch, which the DOM typings leave out. */
interface PinchEvent extends UIEvent {
  scale: number
  clientX: number
  clientY: number
}

interface Point {
  x: number
  y: number
}

export interface Zoom {
  in(): void
  out(): void
  /** Back to 100%. */
  reset(): void
  /** Small enough that every row is on screen. */
  seeEverything(): void
  destroy(): void
}

/** How large the sheet is drawn, 1 being its natural size. */
export const scaleOf = (view: EditorView) => view.dom.getBoundingClientRect().width / view.dom.offsetWidth || 1

/**
 * Scales the sheet like a drawing: lines never wrap differently, and the point
 * under the pointer stays put. `canvas` takes the scaled size, for scrolling.
 */
export function createZoom(view: EditorView, canvas: HTMLElement, changed: (zoom: number) => void): Zoom {
  const sheet = view.dom
  const page = canvas.parentElement!
  let zoom = 1
  let frame = 0
  let saving: ReturnType<typeof setTimeout> | undefined
  /** The spot being zoomed into. Scroll positions are whole pixels, so finding it anew each frame would drift. */
  let held: (Point & { sheetX: number; sheetY: number; left: number; top: number }) | null = null

  const fit = () => {
    sheet.style.transform = zoom === 1 ? "" : `scale(${zoom})`
    sheet.style.minHeight = `${page.clientHeight / zoom}px`
    canvas.style.width = `${page.clientWidth * zoom}px`
    canvas.style.height = `${sheet.offsetHeight * zoom}px`
  }

  const show = (next: number, { x, y }: Point) => {
    next = Math.min(LARGEST, Math.max(SMALLEST, next))
    if (Math.abs(next - 1) < 0.005) next = 1
    if (next === zoom) return
    const origin = page.getBoundingClientRect()
    if (held?.x !== x || held.y !== y || held.left !== page.scrollLeft || held.top !== page.scrollTop) {
      held = { x, y, left: 0, top: 0, sheetX: (x - origin.left + page.scrollLeft) / zoom, sheetY: (y - origin.top + page.scrollTop) / zoom }
    }
    zoom = next
    fit()
    page.scrollTo(held.sheetX * zoom - x + origin.left, held.sheetY * zoom - y + origin.top)
    held.left = page.scrollLeft
    held.top = page.scrollTop
    clearTimeout(saving)
    saving = setTimeout(() => localStorage.setItem(KEPT_AS, String(zoom)), 300)
    changed(zoom)
  }

  const stop = () => cancelAnimationFrame(frame)

  /** The caret's row, or the middle of the page when that is out of view. */
  const attention = (): Point => {
    const { left, top, bottom } = sheet.querySelector(".is-here > .text")!.getBoundingClientRect()
    const box = page.getBoundingClientRect()
    const y = (top + bottom) / 2
    return y > box.top && y < box.bottom && left >= 0 && left < box.right ? { x: left, y } : { x: box.width / 2, y: box.top + box.height / 2 }
  }

  let target = 1
  const glide = (to: number, at: Point) => {
    stop()
    target = Math.min(LARGEST, Math.max(SMALLEST, to))
    const from = zoom
    const start = performance.now()
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches
    const step = () => {
      const part = calm ? 1 : Math.min(1, (performance.now() - start) / GLIDE)
      show(part === 1 ? target : from * (target / from) ** (1 - (1 - part) ** 3), at)
      if (part < 1) frame = requestAnimationFrame(step)
      else frame = 0
    }
    step()
  }
  const settled = () => (frame ? target : zoom)

  let pinched = 1
  const pinchStart = (event: Event) => {
    event.preventDefault()
    stop()
    frame = 0
    pinched = zoom
  }
  const pinch = (event: Event) => {
    event.preventDefault()
    const { scale, clientX, clientY } = event as PinchEvent
    show(pinched * scale, { x: clientX, y: clientY })
  }
  const wheel = (event: WheelEvent) => {
    if (!event.metaKey) return
    event.preventDefault()
    stop()
    frame = 0
    show(zoom * Math.exp(-event.deltaY * WHEEL_SPEED), { x: event.clientX, y: event.clientY })
  }
  /** Listening all the time would make every ordinary scroll wait for this code. */
  const listenForWheel = (event: KeyboardEvent) => {
    if (event.key === "Meta") page.addEventListener("wheel", wheel, { passive: false })
  }
  const ignoreWheel = (event: Event) => {
    if (!(event instanceof KeyboardEvent) || event.key === "Meta") page.removeEventListener("wheel", wheel)
  }

  page.addEventListener("gesturestart", pinchStart)
  page.addEventListener("gesturechange", pinch)
  window.addEventListener("keydown", listenForWheel, true)
  window.addEventListener("keyup", ignoreWheel, true)
  window.addEventListener("blur", ignoreWheel)
  const sizes = new ResizeObserver(fit)
  sizes.observe(page)
  sizes.observe(sheet)
  fit()
  const kept = Number(localStorage.getItem(KEPT_AS))
  if (kept) show(kept, { x: 0, y: 0 })

  return {
    in: () => glide(settled() * STEP, attention()),
    out: () => glide(settled() / STEP, attention()),
    reset: () => glide(1, attention()),
    seeEverything() {
      const rows = sheet.querySelectorAll(".row:not(.is-hidden)")
      const height = (rows[rows.length - 1]!.getBoundingClientRect().bottom - sheet.getBoundingClientRect().top) / zoom
      glide(Math.min(1, page.clientHeight / (height + 24)), { x: 0, y: page.getBoundingClientRect().top })
    },
    destroy() {
      stop()
      sizes.disconnect()
      page.removeEventListener("gesturestart", pinchStart)
      page.removeEventListener("gesturechange", pinch)
      window.removeEventListener("keydown", listenForWheel, true)
      window.removeEventListener("keyup", ignoreWheel, true)
      window.removeEventListener("blur", ignoreWheel)
    },
  }
}
