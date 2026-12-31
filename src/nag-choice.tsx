import { For } from "solid-js"

const CHOICES = [5, 10, 15, 30, 60]

export function NagChoice(props: { minutes: number; onChange: (minutes: number) => void }) {
  return (
    <div class="nag" role="group" aria-label="Minutes between repeats">
      <span>Repeat every</span>
      <For each={CHOICES}>
        {(minutes) => (
          <button type="button" aria-pressed={minutes === props.minutes} onClick={() => props.onChange(minutes)}>
            {minutes}
          </button>
        )}
      </For>
      <span>min</span>
    </div>
  )
}
