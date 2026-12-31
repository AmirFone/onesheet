import { For, onCleanup, onMount, Show, createSignal } from "solid-js"
import type { EditorView } from "prosemirror-view"
import { subtreeEnd } from "./outline"
import { Popover } from "./popover"
import { rowsFromDoc, type Row } from "./schema"
import { sheetState } from "./sheet-state"

const OPENS_AFTER = 220
const CLOSES_AFTER = 180
const WIDTH = 320

interface Folded {
  id: string
  anchor: DOMRect
  rows: Row[]
  veiled: boolean[]
}

/** Rest the pointer on a folded row to glance at what it holds. Click a line to open the fold there. */
export function Peek(props: { view: EditorView; onOpen: (id: string) => void }) {
  const [folded, setFolded] = createSignal<Folded | null>(null)
  let timer: ReturnType<typeof setTimeout> | undefined
  let waitingFor: string | null = null

  const close = () => {
    clearTimeout(timer)
    waitingFor = null
    setFolded(null)
  }
  const look = (id: string, element: HTMLElement) => {
    if (!element.isConnected || document.querySelector(".veil")) return
    const { rows, veiled } = sheetState(props.view.state)
    const index = rows.findIndex((row) => row.id === id)
    const end = subtreeEnd(rows, index)
    const { left, top, bottom } = element.querySelector(".text")!.getBoundingClientRect()
    setFolded({
      id,
      anchor: new DOMRect(left - 14, top, 0, bottom - top),
      rows: rowsFromDoc(props.view.state.doc).slice(index + 1, end),
      veiled: veiled.slice(index + 1, end),
    })
  }
  const point = (event: MouseEvent) => {
    const target = event.target as Element
    if (target.closest(".peek")) return clearTimeout(timer)
    const over = event.buttons ? null : target.closest<HTMLElement>(".row.has-children[data-collapsed=true] > :is(.text, .count, .fold)")
    const element = over?.parentElement
    const id = element && getComputedStyle(element.querySelector(".count")!).display !== "none" ? element.dataset.id! : null
    if (id && (id === folded()?.id || id === waitingFor)) {
      if (id === folded()?.id) clearTimeout(timer)
      return
    }
    clearTimeout(timer)
    waitingFor = id
    if (id) timer = setTimeout(() => look(id, element!), OPENS_AFTER)
    else if (folded()) timer = setTimeout(close, CLOSES_AFTER)
  }

  onMount(() => {
    const page = props.view.dom.closest(".page")!
    document.addEventListener("mouseover", point)
    document.documentElement.addEventListener("mouseleave", close)
    document.addEventListener("keydown", close, true)
    page.addEventListener("pointerdown", close, true)
    page.addEventListener("scroll", close)
    onCleanup(() => {
      close()
      document.removeEventListener("mouseover", point)
      document.documentElement.removeEventListener("mouseleave", close)
      document.removeEventListener("keydown", close, true)
      page.removeEventListener("pointerdown", close, true)
      page.removeEventListener("scroll", close)
    })
  })

  return (
    <Show when={folded()} keyed>
      {({ anchor, rows, veiled }) => {
        const shallowest = Math.min(...rows.map((row) => row.indent))
        return (
          <Popover label="Folded rows" anchor={anchor} width={WIDTH} keepsFocus onClose={close}>
            <div class="peek">
              <For each={rows}>
                {(row, i) => (
                  <button
                    data-checked={row.checked}
                    data-level={row.indent ? "sub" : "main"}
                    style={{ "--indent": row.indent - shallowest }}
                    onClick={() => {
                      close()
                      props.onOpen(row.id)
                    }}
                  >
                    <Show when={!row.checked} fallback={<svg viewBox="0 0 16 16"><path d="M3.8 8.6l2.9 2.9 5.6-6.6" /></svg>}>
                      <i class="mark" />
                    </Show>
                    <span classList={{ "is-soft": veiled[i()] }}>
                      <For each={row.content}>
                        {(span) => (span.highlight ? <mark data-color={span.highlight}>{span.text}</mark> : span.text)}
                      </For>
                    </span>
                  </button>
                )}
              </For>
            </div>
          </Popover>
        )
      }}
    </Show>
  )
}
