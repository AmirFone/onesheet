import "./styles.css"
import { createSignal, For, onMount } from "solid-js"
import { render } from "solid-js/web"
import { Backdrop, edgesOf, type Aim } from "./backdrop"
import { backend, on, type DueReminder } from "./backend"

const VISIBLE_FOR = 60_000
const SEE_IT_CROSSED_OFF = 450

/** Due rows, as they look on the sheet. Left alone, each slips away and returns on its own interval. */
function Panel() {
  const [due, setDue] = createSignal<DueReminder[]>([])
  const [crossed, setCrossed] = createSignal<string | null>(null)
  const [aim, setAim] = createSignal<Aim>({ y: 0, edges: [] })
  let list!: HTMLElement
  let timer: ReturnType<typeof setTimeout>

  const fit = () => {
    setAim({ y: 0, edges: edgesOf(list.querySelectorAll(".what, footer button")) })
    if (due().length) void backend.showPanel(Math.min(list.scrollHeight, 480))
    else void backend.hidePanel()
  }
  const settle = () => {
    clearTimeout(timer)
    timer = setTimeout(() => (setDue([]), fit()), VISIBLE_FOR)
  }
  const dismiss = (id: string) => {
    setDue(due().filter((reminder) => reminder.id !== id))
    fit()
  }
  const answer = (id: string, act: (id: string) => Promise<void>) => {
    void act(id)
    dismiss(id)
  }
  const crossOff = (id: string) => {
    setCrossed(id)
    void backend.completeRow(id)
    setTimeout(() => dismiss(id), SEE_IT_CROSSED_OFF)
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
      <Backdrop movement={50} aim={aim()} />
      <For each={due()}>
        {(reminder) => (
          <article classList={{ "is-crossed": crossed() === reminder.id }}>
            <button class="ring" aria-label="Cross off" onClick={() => crossOff(reminder.id)}>
              <svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" /><path d="M5 8.3l2.1 2.1 4-4.7" /></svg>
            </button>
            <button class="what" onClick={() => answer(reminder.id, backend.openRow)}>
              {reminder.text || "Untitled row"}
              <small>{reminder.category}</small>
            </button>
            <footer>
              <button onClick={() => answer(reminder.id, backend.clearReminder)}>Got it</button>
              <button onClick={() => answer(reminder.id, backend.postponeReminder)}>In {reminder.nagMinutes} min</button>
            </footer>
          </article>
        )}
      </For>
    </section>
  )
}

render(() => <Panel />, document.getElementById("app")!)
