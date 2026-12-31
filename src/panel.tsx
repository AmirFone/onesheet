import "@fontsource-variable/atkinson-hyperlegible-next/wght.css"
import "./styles.css"
import { createSignal, For, onMount } from "solid-js"
import { render } from "solid-js/web"
import { backend, on, type DueReminder } from "./backend"
import { formatWhen } from "./time"

const VISIBLE_FOR = 60_000

/** Shows due reminders. Left alone, it slips away and each returns on its own interval. */
function Panel() {
  const [due, setDue] = createSignal<DueReminder[]>([])
  let list!: HTMLElement
  let timer: ReturnType<typeof setTimeout>

  const fit = () => {
    if (due().length) void backend.showPanel(Math.min(list.scrollHeight, 480))
    else void backend.hidePanel()
  }
  const settle = () => {
    clearTimeout(timer)
    timer = setTimeout(() => (setDue([]), fit()), VISIBLE_FOR)
  }
  const answer = (id: string, act: (id: string) => Promise<void>) => {
    void act(id)
    setDue(due().filter((reminder) => reminder.id !== id))
    fit()
  }

  onMount(() => {
    void on("due", (arrived) => {
      const fresh = new Set(arrived.map((reminder) => reminder.id))
      setDue([...arrived, ...due().filter((reminder) => !fresh.has(reminder.id))])
      fit()
      settle()
    })
  })

  return (
    <section ref={list} class="due" onMouseEnter={() => clearTimeout(timer)} onMouseLeave={settle}>
      <For each={due()}>
        {(reminder) => (
          <article>
            <button class="what" onClick={() => answer(reminder.id, backend.openRow)}>
              <strong>{reminder.text || "Untitled row"}</strong>
              <span>{[reminder.category, formatWhen(reminder.at)].filter(Boolean).join(", ")}</span>
            </button>
            <footer>
              <button class="primary" onClick={() => answer(reminder.id, backend.clearReminder)}>Got it</button>
              <button onClick={() => answer(reminder.id, backend.completeRow)}>Cross off</button>
              <button onClick={() => answer(reminder.id, backend.postponeReminder)}>In {reminder.nagMinutes} min</button>
            </footer>
          </article>
        )}
      </For>
    </section>
  )
}

render(() => <Panel />, document.getElementById("app")!)
