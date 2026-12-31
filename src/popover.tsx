import { onCleanup, onMount, type JSX } from "solid-js"

const MARGIN = 12

/** A slip of paper next to whatever opened it. Clicking away closes it. */
export function Popover(props: {
  label: string
  anchor: DOMRect
  width: number
  /** Leaves the keyboard and the page to the editor instead of covering them. */
  keepsFocus?: boolean
  /** Starts level with the anchor instead of under it. */
  beside?: boolean
  onClose: () => void
  children: JSX.Element
}) {
  const place = (element: HTMLElement) =>
    queueMicrotask(() => {
      const { height } = element.getBoundingClientRect()
      const below = props.anchor.bottom + 6
      const above = props.anchor.top - height - 6
      const level = Math.max(MARGIN, Math.min(props.anchor.top, innerHeight - height - MARGIN))
      const top = props.beside ? level : below + height + MARGIN <= innerHeight ? below : Math.max(MARGIN, above)
      const left = Math.min(props.anchor.left, innerWidth - props.width - MARGIN)
      element.style.top = `${top}px`
      element.style.left = `${Math.max(MARGIN, left)}px`
    })

  let popover!: HTMLDivElement
  onMount(() => {
    if (!props.keepsFocus) return
    const outside = (event: PointerEvent) => popover.contains(event.target as Node) || props.onClose()
    window.addEventListener("pointerdown", outside, true)
    onCleanup(() => window.removeEventListener("pointerdown", outside, true))
  })

  return (
    <div
      class="veil"
      classList={{ "is-clear": props.keepsFocus }}
      onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}
      onKeyDown={(event) => event.key === "Escape" && props.onClose()}
    >
      <div
        ref={(element) => place((popover = element))}
        onMouseDown={(event) => props.keepsFocus && event.preventDefault()}
        class="slip popover" role="dialog" aria-label={props.label} style={{ width: `${props.width}px` }}>
        {props.children}
      </div>
    </div>
  )
}
