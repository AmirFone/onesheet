import { createSignal, For, onMount, Show } from "solid-js"
import type { Reminder, ReminderChoice, Repeat } from "./backend"
import { NagChoice } from "./nag-choice"
import { Popover } from "./popover"
import { atMinute, clock, firstDate, nextHour, readTime, repeatName, startOfDay, weeksOf } from "./time"

const REPEATS: (Repeat | null)[] = [null, "daily", "weekdays", "weekly", "monthly", "yearly"]
const SOON = [["In 30 minutes", 30], ["In 1 hour", 60], ["In 2 hours", 120]] as const
const STEP = 30
const ARROWS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }

/** A month to pick the day from, with the time and the repeat under it. Their lists open in the month's place. */
export function ReminderPicker(props: {
  anchor: DOMRect
  current?: Reminder
  nagMinutes: number
  onSet: (choice: ReminderChoice) => void
  onAnswer: () => void
  onClear: () => void
  onClose: () => void
}) {
  const isDue = () => Boolean(props.current && props.current.at <= Date.now())
  const [picked, setPicked] = createSignal(props.current && !isDue() ? new Date(props.current.at) : nextHour())
  const [repeat, setRepeat] = createSignal(props.current?.repeat ?? null)
  const [nag, setNag] = createSignal(props.nagMinutes)
  const [typed, setTyped] = createSignal<string | null>(null)
  const [open, setOpen] = createSignal<"month" | "times" | "repeats">("month")
  const at = () => firstDate(picked(), repeat())
  const [month, setMonth] = createSignal(at())
  const today = startOfDay(new Date())
  let days!: HTMLDivElement

  const problem = () => {
    if (typed()?.trim() && !readTime(typed()!, picked())) return "Not a time yet"
    return +at() <= Date.now() ? "Already passed" : null
  }
  const pick = (date: Date) => {
    setPicked(date)
    setMonth(at())
  }
  const pickDay = (day: Date) => pick(atMinute(day, picked().getHours() * 60 + picked().getMinutes()))
  const pickTime = (time: Date) => {
    pick(time)
    setTyped(null)
    setOpen("month")
  }
  const type = (text: string) => {
    setTyped(text)
    const time = readTime(text, picked())
    if (time) pick(time)
  }
  const turn = (by: number) => setMonth(new Date(month().getFullYear(), month().getMonth() + by, 1))
  const focusDay = () => days.querySelector<HTMLElement>("[aria-pressed=true]")?.focus()
  const set = () => problem() || props.onSet({ at: +at(), nagMinutes: nag(), repeat: repeat() })

  const steer = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault()
      set()
    }
    const by = ARROWS[event.key]
    if (!by) return
    event.preventDefault()
    const day = new Date(at().getFullYear(), at().getMonth(), at().getDate() + by)
    if (day < today) return
    pickDay(day)
    focusDay()
  }

  const Month = () => {
    onMount(focusDay)
    return (
      <>
        <header>
          <b>{month().toLocaleDateString("en-US", { month: "long", year: "numeric" })}</b>
          <button type="button" aria-label="Previous month" disabled={month() <= new Date(today.getFullYear(), today.getMonth() + 1, 0)} onClick={() => turn(-1)}>‹</button>
          <button type="button" aria-label="Next month" onClick={() => turn(1)}>›</button>
        </header>
        <div class="days" ref={days} onKeyDown={steer}>
          <For each={[..."SMTWTFS"]}>{(letter) => <span>{letter}</span>}</For>
          <For each={weeksOf(month())}>
            {(day) => (
              <button
                type="button"
                aria-label={day.toLocaleDateString("en-US", { dateStyle: "full" })}
                aria-pressed={+day === +startOfDay(at())}
                classList={{ "is-today": +day === +today, "is-outside": day.getMonth() !== month().getMonth() }}
                disabled={day < today}
                onClick={() => pickDay(day)}
              >
                {day.getDate()}
              </button>
            )}
          </For>
        </div>
      </>
    )
  }

  const Times = () => {
    let list!: HTMLDivElement
    const slots = Array.from({ length: (24 * 60) / STEP }, (_, i) => atMinute(at(), i * STEP)).filter((time) => +time > Date.now())
    onMount(() => {
      const near = slots.findIndex((time) => time >= picked())
      const element = list.querySelectorAll<HTMLElement>(".slot")[near]
      if (element && +startOfDay(at()) !== +today) list.scrollTop = element.offsetTop - list.offsetTop
    })
    return (
      <div class="choices" ref={list}>
        <Show when={+startOfDay(at()) === +today}>
          <For each={SOON}>
            {([label, minutes]) => {
              const time = new Date(Date.now() + minutes * 60_000)
              return <button type="button" class="item" onClick={() => pickTime(time)}>{label} <span>{clock(time)}</span></button>
            }}
          </For>
        </Show>
        <For each={slots}>
          {(time) => <button type="button" class="item slot" onClick={() => pickTime(time)}>{clock(time)}</button>}
        </For>
      </div>
    )
  }

  const Repeats = () => (
    <div class="choices">
      <For each={REPEATS}>
        {(choice) => (
          <button
            type="button"
            class="item"
            aria-pressed={choice === repeat()}
            onClick={() => {
              setRepeat(choice)
              setMonth(at())
              setOpen("month")
            }}
          >
            {repeatName(choice, picked())}
          </button>
        )}
      </For>
    </div>
  )

  return (
    <Popover label="Reminder" anchor={props.anchor} width={300} onClose={props.onClose}>
      <form
        class="calendar"
        onSubmit={(event) => {
          event.preventDefault()
          set()
        }}
      >
        <div class="stage">
          <Show when={open() === "month"}><Month /></Show>
          <Show when={open() === "times"}><Times /></Show>
          <Show when={open() === "repeats"}><Repeats /></Show>
        </div>
        <label class="field">
          <span>Time</span>
          <input
            aria-label="Time"
            value={typed() ?? clock(at())}
            spellcheck={false}
            onFocus={(event) => {
              setOpen("times")
              event.currentTarget.select()
            }}
            onInput={(event) => type(event.currentTarget.value)}
          />
        </label>
        <button type="button" class="field" onClick={() => setOpen(open() === "repeats" ? "month" : "repeats")}>
          <span>Repeat</span> {repeatName(repeat(), at())}
        </button>
        <NagChoice minutes={nag()} onChange={setNag} />
        <footer>
          <Show when={props.current}>
            <button type="button" onClick={props.onClear}>Remove</button>
          </Show>
          <Show when={isDue()}>
            <button type="button" onClick={props.onAnswer}>Got it</button>
          </Show>
          <button class="confirm" disabled={Boolean(problem())}>{problem() ?? "Set"}</button>
        </footer>
      </form>
    </Popover>
  )
}
