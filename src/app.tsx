import type { Command, EditorState } from "prosemirror-state"
import type { EditorView } from "prosemirror-view"
import { createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { backend, createSaver, on, type Reminder, type Settings, type Sheet } from "./backend"
import { Backdrop } from "./backdrop"
import * as commands from "./commands"
import { createEditor } from "./editor"
import { CLOCK, MORE } from "./icons"
import { MentionList, mentionAt, type MentionTarget } from "./mention-list"
import { people, type Person } from "./outline"
import { Popover } from "./popover"
import { ReminderPicker } from "./reminder-picker"
import { HIGHLIGHTS, rowsFromDoc } from "./schema"
import { SettingsPanel } from "./settings-panel"
import { changeSheet, rowIndexAt, sheetState } from "./sheet-state"
import { starterRows } from "./starter"
import { formatWhen } from "./time"

interface ReminderTarget {
  id: string
  anchor: DOMRect
  current?: Reminder
}

interface Upcoming {
  id: string
  text: string
  at: number
}

type MenuKind = "main" | "reminders"

export function App(props: { sheet: Sheet }) {
  const [settings, setSettings] = createSignal(props.sheet.settings)
  const [query, setQuery] = createSignal("")
  const [finding, setFinding] = createSignal(false)
  const [typing, setTyping] = createSignal(false)
  const [menu, setMenu] = createSignal<{ kind: MenuKind; anchor: DOMRect } | null>(null)
  const [upcoming, setUpcoming] = createSignal<Upcoming[]>([])
  const [due, setDue] = createSignal(false)
  const [everyone, setEveryone] = createSignal<Person[]>([])
  const [reminderFor, setReminderFor] = createSignal<ReminderTarget | null>(null)
  const [mention, setMention] = createSignal<MentionTarget | null>(null)
  const [selection, setSelection] = createSignal<{ x: number; y: number } | null>(null)
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const [problem, setProblem] = createSignal<string | null>(null)

  let mount!: HTMLElement
  let search: HTMLInputElement | undefined
  let view!: EditorView
  let mentionKey: (event: KeyboardEvent) => boolean = () => false

  const save = createSaver(backend.saveRows, (error) => setProblem(String(error)))
  const run = (command: Command) => {
    command(view.state, view.dispatch, view)
    view.focus()
  }
  const attempt = (work: Promise<void>) => void work.catch((error) => setProblem(String(error)))

  const filter = (text: string) => {
    setQuery(text)
    const { options } = sheetState(view.state)
    view.dispatch(changeSheet(view.state.tr, { options: { ...options, query: text } }))
  }

  const startFinding = () => {
    setFinding(true)
    search?.select()
  }
  const stopFinding = () => {
    setFinding(false)
    filter("")
  }

  const openMenu = (kind: MenuKind, event: MouseEvent) =>
    setMenu({ kind, anchor: (event.currentTarget as HTMLElement).getBoundingClientRect() })
  const closeMenu = () => {
    setMenu(null)
    view.focus()
  }

  const updateSettings = (change: Partial<Settings>) => {
    const next = { ...settings(), ...change }
    setSettings(next)
    if (change.hideDone !== undefined) {
      const { options } = sheetState(view.state)
      view.dispatch(changeSheet(view.state.tr, { options: { ...options, hideDone: change.hideDone } }))
    }
    attempt(backend.setSettings(next))
  }

  const toggleDone = () => updateSettings({ hideDone: !settings().hideDone })
  const menuItems = (): [string, string, () => void][] => [
    ["Find", "⌘F", startFinding],
    [settings().hideDone ? "Show crossed off" : "Hide crossed off", "⇧⌘D", toggleDone],
    ["Fold everything", "⇧⌘.", () => run(commands.foldAll)],
    ["New section", "⇧⌘N", () => run(commands.addCategory)],
    ["Settings", "⌘,", () => setSettingsOpen(true)],
  ]

  const refreshUpcoming = (state: EditorState) => {
    const { rows, reminders } = sheetState(state)
    setUpcoming(
      rows
        .filter((row) => !row.checked && reminders[row.id!])
        .map((row) => ({ id: row.id!, text: row.node.textContent, at: reminders[row.id!]!.at }))
        .sort((a, b) => a.at - b.at),
    )
    setDue(upcoming().some((entry) => entry.at <= Date.now()))
  }

  const openReminder = (id: string, anchor: DOMRect) =>
    setReminderFor({ id, anchor, current: sheetState(view.state).reminders[id] })

  const remindCurrentRow: Command = (state, _, editor) => {
    const { rows } = sheetState(state)
    const row = rows[rowIndexAt(rows, state.selection.head)]!
    const element = editor!.nodeDOM(row.pos) as HTMLElement
    openReminder(row.id!, element.querySelector(".when")!.getBoundingClientRect())
    return true
  }

  const act = (action: () => void): Command => () => {
    action()
    return true
  }

  const refreshPopups = (state: EditorState) => {
    setMention(mentionAt(view, everyone()))
    if (state.selection.empty || !view.hasFocus()) return setSelection(null)
    const start = view.coordsAtPos(state.selection.from)
    const end = view.coordsAtPos(state.selection.to, -1)
    const x = start.top === end.top ? (start.left + end.right) / 2 : start.left + 60
    setSelection({ x: Math.min(Math.max(x, 80), innerWidth - 80), y: start.top })
  }

  onMount(() => {
    const firstRun = props.sheet.rows.length === 0
    const sheet = firstRun ? { ...props.sheet, rows: starterRows() } : props.sheet
    view = createEditor(mount, sheet, {
      openReminder,
      filterPerson: (name) => filter(`@${name}`),
      popupKey: (event) => mentionKey(event),
      changed(state, tr) {
        if (tr.docChanged) {
          save(() => rowsFromDoc(state.doc))
          setEveryone(people(sheetState(state).rows))
          setTyping(true)
        }
        refreshUpcoming(state)
        refreshPopups(state)
      },
      shortcuts: {
        "Mod-r": remindCurrentRow,
        "Mod-f": act(startFinding),
        "Mod-,": act(() => setSettingsOpen(true)),
        "Mod-Shift-d": act(toggleDone),
        "Mod-Shift-h": commands.highlight("yellow"),
        ...Object.fromEntries(HIGHLIGHTS.map((color, i) => [`Mod-${i + 1}`, commands.highlight(color)])),
        "Mod-Shift-c": commands.toggleCategory,
        "Mod-Shift-n": commands.addCategory,
      },
    })
    setEveryone(people(sheetState(view.state).rows))
    refreshUpcoming(view.state)
    if (firstRun) save(() => rowsFromDoc(view.state.doc))
    view.focus()

    const listeners = [
      on("reminders", (reminders) => view.dispatch(changeSheet(view.state.tr, { reminders }))),
      on("complete-row", (id) => commands.checkRow(id, true)(view.state, view.dispatch)),
      on("open-row", (id) => {
        filter("")
        run(commands.goToRow(id))
      }),
      on("save-error", setProblem),
    ]
    const relabel = () => view.dispatch(changeSheet(view.state.tr, {}))
    const timer = setInterval(relabel, 30_000)
    const blur = () => setSelection(null)
    /** Its menu is a separate system window that screen sharing would show. */
    const blockSystemMenu = (event: Event) => settings().hideFromCapture && event.preventDefault()
    const wake = () => setTyping(false)
    window.addEventListener("mousemove", wake)
    window.addEventListener("focus", relabel)
    document.addEventListener("contextmenu", blockSystemMenu)
    view.dom.addEventListener("blur", blur)
    onCleanup(() => {
      clearInterval(timer)
      window.removeEventListener("mousemove", wake)
      window.removeEventListener("focus", relabel)
      document.removeEventListener("contextmenu", blockSystemMenu)
      listeners.forEach((listener) => void listener.then((stop) => stop()))
      view.destroy()
    })
  })

  const closeReminder = () => {
    setReminderFor(null)
    view.focus()
  }

  return (
    <>
      <Backdrop glow={settings().glow} due={due()} />
      <header class="bar" classList={{ "is-quiet": typing() && !query() && !finding() }} data-tauri-drag-region>
        <Show when={finding() || query()}>
          <input
            ref={(input) => {
              search = input
              queueMicrotask(() => input.focus())
            }}
            class="find"
            value={query()}
            placeholder="Find a word or @someone"
            aria-label="Find"
            spellcheck={false}
            onInput={(event) => filter(event.currentTarget.value)}
            onBlur={() => setFinding(false)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" && event.key !== "Enter") return
              event.preventDefault()
              if (event.key === "Escape") stopFinding()
              view.focus()
            }}
          />
        </Show>
        <span class="spacer" data-tauri-drag-region />
        <Show when={upcoming().length}>
          <button class="icon" aria-label="Reminders" innerHTML={CLOCK} onClick={(event) => openMenu("reminders", event)} />
        </Show>
        <button class="icon" aria-label="Menu" innerHTML={MORE} onClick={(event) => openMenu("main", event)} />
      </header>

      <Show when={finding() && everyone().length}>
        <nav class="people" aria-label="People">
          <For each={everyone()}>
            {(person) => (
              <button
                onMouseDown={(event) => {
                  event.preventDefault()
                  filter(`@${person.name}`)
                }}
              >
                @{person.name} <span>{person.open}</span>
              </button>
            )}
          </For>
        </nav>
      </Show>

      <Show when={menu()} keyed>
        {({ kind, anchor }) => (
          <Popover
            label={kind === "main" ? "Menu" : "Reminders"}
            anchor={anchor}
            width={kind === "main" ? 220 : 320}
            onClose={closeMenu}
          >
            <Show
              when={kind === "main"}
              fallback={
                <For each={upcoming()}>
                  {(entry) => (
                    <button class="item" onClick={() => (closeMenu(), filter(""), run(commands.goToRow(entry.id)))}>
                      <b>{entry.text || "Untitled row"}</b> <span>{formatWhen(entry.at)}</span>
                    </button>
                  )}
                </For>
              }
            >
              <For each={menuItems()}>
                {([label, keys, act]) => (
                  <button class="item" onClick={() => (closeMenu(), act())}>
                    {label} <span>{keys}</span>
                  </button>
                )}
              </For>
            </Show>
          </Popover>
        )}
      </Show>

      <Show when={problem()}>
        <p class="problem" role="alert">
          Your latest changes are not saved yet: {problem()}
          <button class="plain" onClick={() => setProblem(null)}>Dismiss</button>
        </p>
      </Show>

      <main ref={mount} class="page" onScroll={() => (setSelection(null), setMention(null))} />

      <Show when={selection()}>
        {(at) => (
          <div class="slip swatches" style={{ left: `${at().x}px`, top: `${at().y}px` }}>
            <For each={HIGHLIGHTS}>
              {(color) => (
                <button
                  data-color={color}
                  aria-label={`Highlight ${color}`}
                  onMouseDown={(event) => {
                    event.preventDefault()
                    run(commands.highlight(color))
                  }}
                />
              )}
            </For>
          </div>
        )}
      </Show>

      <MentionList target={mention()} bindKeys={(handler) => (mentionKey = handler)} onClose={() => setMention(null)}
        onPick={(name, { from, to }) => {
          view.dispatch(view.state.tr.insertText(`@${name} `, from, to))
          view.focus()
        }}
      />

      <Show when={reminderFor()} keyed>
        {(target) => (
          <ReminderPicker
            anchor={target.anchor}
            current={target.current}
            nagMinutes={target.current?.nagMinutes ?? settings().nagMinutes}
            onSet={(at, nag) => {
              attempt(backend.setReminder(target.id, at.getTime(), nag))
              closeReminder()
            }}
            onClear={() => {
              attempt(backend.clearReminder(target.id))
              closeReminder()
            }}
            onClose={closeReminder}
          />
        )}
      </Show>

      <Show when={settingsOpen()}>
        <SettingsPanel
          settings={settings()}
          onChange={updateSettings}
          onClose={() => {
            setSettingsOpen(false)
            view.focus()
          }}
        />
      </Show>
    </>
  )
}

