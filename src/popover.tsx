import type { JSX } from "solid-js"

const MARGIN = 12

/** A slip of paper next to whatever opened it. Clicking away closes it. */
export function Popover(props: {
  label: string
  anchor: DOMRect
  width: number
  onClose: () => void
  children: JSX.Element
}) {
  const place = (element: HTMLElement) =>
    queueMicrotask(() => {
      const { height } = element.getBoundingClientRect()
      const below = props.anchor.bottom + 6
      const above = props.anchor.top - height - 6
      const top = below + height + MARGIN <= innerHeight ? below : Math.max(MARGIN, above)
      const left = Math.min(props.anchor.left, innerWidth - props.width - MARGIN)
      element.style.top = `${top}px`
      element.style.left = `${Math.max(MARGIN, left)}px`
    })

  return (
    <div
      class="veil"
      onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}
      onKeyDown={(event) => event.key === "Escape" && props.onClose()}
    >
      <div ref={place} class="slip popover" role="dialog" aria-label={props.label} style={{ width: `${props.width}px` }}>
        {props.children}
      </div>
    </div>
  )
}
