import { For } from "solid-js"

const CHOICES = [5, 10, 15, 30, 60]

export function NagChoice(props: { minutes: number; onChange: (minutes: number) => void }) {
  return (
    <fieldset class="nag">
      <legend>Ask again every (minutes)</legend>
      <For each={CHOICES}>
        {(minutes) => (
          <button type="button" aria-pressed={minutes === props.minutes} onClick={() => props.onChange(minutes)}>
            {minutes}
          </button>
        )}
      </For>
    </fieldset>
  )
}
