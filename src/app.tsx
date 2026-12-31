import type { Command, EditorState } from "prosemirror-state"
import type { EditorView } from "prosemirror-view"
import { createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { backend, createSaver, on, type Reminder, type Settings, type Sheet } from "./backend"
import * as commands from "./commands"
import { createEditor } from "./editor"
import { MentionList, mentionAt, type MentionTarget } from "./mention-list"
import { people, type Person } from "./outline"
import { ReminderPicker } from "./reminder-picker"
import { HIGHLIGHTS, rowsFromDoc } from "./schema"
import { SettingsPanel } from "./settings-panel"
import { changeSheet, rowIndexAt, sheetState } from "./sheet-state"
import { starterRows } from "./starter"

interface ReminderTarget {
  id: string
  anchor: DOMRect
  current?: Reminder
}

export function App(props: { sheet: Sheet }) {
  const [settings, setSettings] = createSignal(props.sheet.settings)
  const [query, setQuery] = createSignal("")
  const [searching, setSearching] = createSignal(false)
  const [everyone, setEveryone] = createSignal<Person[]>([])
  const [reminderFor, setReminderFor] = createSignal<ReminderTarget | null>(null)
  const [mention, setMention] = createSignal<MentionTarget | null>(null)
  const [selection, setSelection] = createSignal<{ x: number; y: number } | null>(null)
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const [problem, setProblem] = createSignal<string | null>(null)

  let mount!: HTMLElement
  let search!: HTMLInputElement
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

  const updateSettings = (change: Partial<Settings>) => {
    const next = { ...settings(), ...change }
    setSettings(next)
    if (change.hideDone !== undefined) {
      const { options } = sheetState(view.state)
      view.dispatch(changeSheet(view.state.tr, { options: { ...options, hideDone: change.hideDone } }))
    }
    attempt(backend.setSettings(next))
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
        }
        refreshPopups(state)
      },
      shortcuts: {
        "Mod-r": remindCurrentRow,
        "Mod-f": act(() => search.select()),
        "Mod-,": act(() => setSettingsOpen(true)),
        "Mod-Shift-d": act(() => updateSettings({ hideDone: !settings().hideDone })),
        "Mod-Shift-h": commands.highlight("yellow"),
        "Mod-Shift-c": commands.toggleCategory,
        "Mod-Shift-n": commands.addCategory,
      },
    })
    setEveryone(people(sheetState(view.state).rows))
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
    window.addEventListener("focus", relabel)
    document.addEventListener("contextmenu", blockSystemMenu)
    view.dom.addEventListener("blur", blur)
    onCleanup(() => {
      clearInterval(timer)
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
      <header class="bar" data-tauri-drag-region>
        <div class="find">
          <input
            ref={search}
            value={query()}
            placeholder="Find"
            aria-label="Find"
            spellcheck={false}
            onFocus={() => setSearching(true)}
            onBlur={() => setSearching(false)}
            onInput={(event) => filter(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape" && event.key !== "Enter") return
              event.preventDefault()
              if (event.key === "Escape") filter("")
              view.focus()
            }}
          />
          <Show when={query()}>
            <button class="plain" onClick={() => (filter(""), view.focus())}>Clear</button>
          </Show>
        </div>
        <button class="plain" aria-pressed={settings().hideDone} onClick={() => updateSettings({ hideDone: !settings().hideDone })}>
          {settings().hideDone ? "Show done" : "Hide done"}
        </button>
        <button class="plain" onClick={() => run(commands.foldAll)}>Fold</button>
        <button class="plain" onClick={() => setSettingsOpen(true)}>Settings</button>
      </header>

      <Show when={searching() && everyone().length}>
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

      <Show when={problem()}>
        <p class="problem" role="alert">
          Your latest changes are not saved yet: {problem()}
          <button class="plain" onClick={() => setProblem(null)}>Dismiss</button>
        </p>
      </Show>

      <main ref={mount} class="page" onScroll={() => (setSelection(null), setMention(null))}>
        <button class="add-category" onClick={() => run(commands.addCategory)}>Add category</button>
      </main>

      <Show when={selection()}>
        {(at) => (
          <div class="swatches" style={{ left: `${at().x}px`, top: `${at().y}px` }}>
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

