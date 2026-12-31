import { createSignal, For, Show } from "solid-js"
import { Popover } from "./popover"
import { HIGHLIGHT_NAMES, HIGHLIGHTS, type Highlight } from "./schema"

const WIDTH = 232
const SPACE = 20

export interface RowMenuTarget {
  /** The pointer, on the row. */
  x: number
  row: DOMRect
  /** A double click means the row. A right click on selected words means the words. */
  wholeRow: boolean
  isSection: boolean
  checked: boolean
  /** Whether the section it is in is blurred, or null outside any section. */
  blurred: boolean | null
  sections: { id: string; name: string }[]
}

/** Everything one row can do. The editor keeps the keyboard, so typing just carries on. */
export function RowMenu(props: {
  target: RowMenuTarget
  onHighlight: (color: Highlight) => void
  onRemind: () => void
  onCrossOff: () => void
  onMove: (direction: "up" | "down") => void
  onBlur: () => void
  onIndent: (by: 1 | -1) => void
  onMoveTo: (section: string) => void
  onClose: () => void
}) {
  const [choosing, setChoosing] = createSignal(false)
  const Item = (item: { label: string; keys?: string; act: () => void }) => (
    <button class="item" onClick={() => item.act()}>
      <b>{item.label}</b> <span>{item.keys}</span>
    </button>
  )
  const beside = () => props.target.row.right + SPACE + WIDTH + SPACE <= innerWidth
  const anchor = () => {
    const { x, row } = props.target
    return new DOMRect(beside() ? row.right + SPACE : x - SPACE, row.top, 0, row.height)
  }
  return (
    <Popover label="Row" anchor={anchor()} width={WIDTH} beside={beside()} keepsFocus onClose={props.onClose}>
      <Show
        when={!choosing()}
        fallback={<For each={props.target.sections}>{({ id, name }) => <Item label={name} act={() => props.onMoveTo(id)} />}</For>}
      >
        <div class="colors">
          <For each={HIGHLIGHTS}>
            {(color) => (
              <button data-color={color} aria-label={`Highlight ${HIGHLIGHT_NAMES[color]}`} onClick={() => props.onHighlight(color)} />
            )}
          </For>
        </div>
        <Item label="Remind me" keys="⌘R" act={props.onRemind} />
        <Show when={!props.target.isSection}>
          <Item label={props.target.checked ? "Bring back" : "Cross off"} keys="⌘↩" act={props.onCrossOff} />
        </Show>
        <Item label="Move up" keys="⌥↑" act={() => props.onMove("up")} />
        <Item label="Move down" keys="⌥↓" act={() => props.onMove("down")} />
        <Show when={!props.target.isSection}>
          <Item label="Indent" keys="⇥" act={() => props.onIndent(1)} />
          <Item label="Outdent" keys="⇧⇥" act={() => props.onIndent(-1)} />
        </Show>
        <Show when={props.target.blurred !== null}>
          <Item label={props.target.blurred ? "Stop blurring section" : "Blur section"} keys="⇧⌘B" act={props.onBlur} />
        </Show>
        <Show when={!props.target.isSection && props.target.sections.length}>
          <Item label="Move to section" keys="›" act={() => setChoosing(true)} />
        </Show>
      </Show>
    </Popover>
  )
}
