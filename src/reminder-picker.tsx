import { createSignal, For, onMount, Show } from "solid-js"
import type { Reminder } from "./backend"
import { NagChoice } from "./nag-choice"
import { Popover } from "./popover"
import { formatWhen, formatWhenInFull, parseWhen, presets } from "./time"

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

  const changeNag = (minutes: number) => {
    setNag(minutes)
    if (props.current && !text()) props.onSet(new Date(props.current.at), minutes)
  }

  return (
    <Popover label="Reminder" anchor={props.anchor} width={268} onClose={props.onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const at = parsed()
          if (at) props.onSet(at, nag())
        }}
      >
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
            <>
              <Show when={props.current}>
                {(current) => (
                  <button type="button" class="item" onClick={props.onClear}>
                    {current().at <= Date.now() ? "Got it" : "Remove"} <span>{formatWhen(current().at)}</span>
                  </button>
                )}
              </Show>
              <For each={presets()}>
                {(preset) => (
                  <button type="button" class="item" onClick={() => props.onSet(preset.at, nag())}>
                    {preset.label} <span>{formatWhen(+preset.at)}</span>
                  </button>
                )}
              </For>
            </>
          }
        >
          <button class="item confirm" disabled={!parsed()}>
            {parsed() ? formatWhenInFull(parsed()!) : "Keep typing a time"} <span>{parsed() ? "↩" : ""}</span>
          </button>
        </Show>
        <NagChoice minutes={nag()} onChange={changeNag} />
      </form>
    </Popover>
  )
}
