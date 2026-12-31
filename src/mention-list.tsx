import type { EditorView } from "prosemirror-view"
import { createEffect, createSignal, For, on, Show } from "solid-js"
import type { Person } from "./outline"

export interface MentionTarget {
  from: number
  to: number
  x: number
  y: number
  names: string[]
}

const MAX_NAMES = 6

/** The people a half-typed "@na" at the caret could mean. */
export function mentionAt(view: EditorView, everyone: Person[]): MentionTarget | null {
  const { $head, empty } = view.state.selection
  if (!empty || !view.hasFocus()) return null
  const before = $head.parent.textBetween(0, $head.parentOffset)
  const typed = /(?:^|[\s(])@([\p{L}\p{N}_.-]*)$/u.exec(before)?.[1]
  if (typed === undefined) return null
  const lower = typed.toLowerCase()
  const names = everyone
    .map((person) => person.name)
    .filter((name) => name.toLowerCase().startsWith(lower) && name.toLowerCase() !== lower)
    .slice(0, MAX_NAMES)
  if (!names.length) return null
  const from = $head.pos - typed.length - 1
  const { left, bottom } = view.coordsAtPos(from)
  return { from, to: $head.pos, x: left, y: bottom, names }
}

export function MentionList(props: {
  target: MentionTarget | null
  onPick: (name: string, target: MentionTarget) => void
  onClose: () => void
  bindKeys: (handler: (event: KeyboardEvent) => boolean) => void
}) {
  const [active, setActive] = createSignal(0)
  createEffect(on(() => props.target?.names.join(), () => setActive(0)))

  props.bindKeys((event) => {
    const { target } = props
    if (!target || event.metaKey || event.shiftKey) return false
    const count = target.names.length
    if (event.key === "ArrowDown") setActive((active() + 1) % count)
    else if (event.key === "ArrowUp") setActive((active() + count - 1) % count)
    else if (event.key === "Enter" || event.key === "Tab") props.onPick(target.names[active()]!, target)
    else if (event.key === "Escape") props.onClose()
    else return false
    return true
  })

  return (
    <Show when={props.target}>
      {(target) => (
        <ul class="slip mention-list" role="listbox" style={{ left: `${target().x}px`, top: `${target().y + 4}px` }}>
          <For each={target().names}>
            {(name, i) => (
              <li
                role="option"
                aria-selected={i() === active()}
                onMouseDown={(event) => {
                  event.preventDefault()
                  props.onPick(name, target())
                }}
              >
                @{name}
              </li>
            )}
          </For>
        </ul>
      )}
    </Show>
  )
}
