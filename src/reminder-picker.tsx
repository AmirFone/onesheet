import { createSignal, For, onMount, Show } from "solid-js"
import type { Reminder } from "./backend"
import { NagChoice } from "./nag-choice"
import { formatWhen, formatWhenInFull, parseWhen, presets } from "./time"

const CARD_HEIGHT = 380

export function ReminderPicker(props: {
  anchor: DOMRect
  current?: Reminder
  nagMinutes: number
  onSet: (at: Date, nagMinutes: number) => void
  onClear: () => void
  onClose: () => void
}) {
  const [text, setText] = createSignal("")
  const [nag, setNag] = createSignal(props.nagMinutes)
  const parsed = () => parseWhen(text())
  let input!: HTMLInputElement
  onMount(() => input.focus())

  const submit = () => {
    const at = parsed()
    if (at) props.onSet(at, nag())
  }
  const changeNag = (minutes: number) => {
    setNag(minutes)
    if (props.current && !text()) props.onSet(new Date(props.current.at), minutes)
  }
  const top = () => Math.max(48, Math.min(props.anchor.bottom + 6, innerHeight - CARD_HEIGHT - 12))

  return (
    <div class="veil" onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}>
      <form
        class="card reminder"
        role="dialog"
        aria-label="Reminder"
        style={{ top: `${top()}px` }}
        onSubmit={(event) => (event.preventDefault(), submit())}
        onKeyDown={(event) => event.key === "Escape" && props.onClose()}
      >
        <Show when={props.current}>
          {(current) => (
            <div class="current">
              <span>{current().at <= Date.now() ? "Due" : "Set for"} {formatWhenInFull(new Date(current().at))}</span>
              <button type="button" onClick={props.onClear}>{current().at <= Date.now() ? "Got it" : "Remove"}</button>
            </div>
          )}
        </Show>
        <input
          ref={input}
          value={text()}
          placeholder="3pm, in 20m, fri 2pm"
          aria-label="When"
          spellcheck={false}
          onInput={(event) => setText(event.currentTarget.value)}
        />
        <Show
          when={text().trim()}
          fallback={
            <ul>
              <For each={presets()}>
                {(preset) => (
                  <li>
                    <button type="button" onClick={() => props.onSet(preset.at, nag())}>
                      {preset.label} <time>{formatWhen(+preset.at)}</time>
                    </button>
                  </li>
                )}
              </For>
            </ul>
          }
        >
          <button class="confirm" disabled={!parsed()}>
            {parsed() ? `Remind me ${formatWhenInFull(parsed()!)}` : "Try “tomorrow 9am” or “in 20m”"}
          </button>
        </Show>
        <NagChoice minutes={nag()} onChange={changeNag} />
      </form>
    </div>
  )
}
