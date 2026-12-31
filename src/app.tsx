import type { Command, EditorState } from "prosemirror-state"
import type { EditorView } from "prosemirror-view"
import { createEffect, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { wearBullets } from "./bullets"
import { backend, createSaver, on, type Reminder, type Settings, type Sheet } from "./backend"
import { Backdrop, edgesOf, type Aim } from "./backdrop"
import * as commands from "./commands"
import { createEditor } from "./editor"
import { holdFocusWhilePressed } from "./focus"
import { CLOCK, MORE } from "./icons"
import { MentionList, mentionAt, type MentionTarget } from "./mention-list"
import { people, type Person } from "./outline"
import { Popover } from "./popover"
import { RowMenu, type RowMenuTarget } from "./row-menu"
import { Peek } from "./peek"
import { ReminderPicker } from "./reminder-picker"
import { HIGHLIGHTS, rowsFromDoc } from "./schema"
import { SettingsPanel } from "./settings-panel"
import { changeSheet, rowIndexAt, sheetState } from "./sheet-state"
import { starterRows } from "./starter"
import { formatReminder } from "./time"
import { createZoom, type Zoom } from "./zoom"

interface ReminderTarget {
  id: string
  anchor: DOMRect
  current?: Reminder
}

interface Upcoming extends Reminder {
  id: string
  text: string
  veiled: boolean
}

type MenuKind = "main" | "reminders"

export function App(props: { sheet: Sheet }) {
  const [settings, setSettings] = createSignal(props.sheet.settings)
  createEffect(() => wearBullets(settings().bullets))
  const [query, setQuery] = createSignal("")
  const [finding, setFinding] = createSignal(false)
  const [typing, setTyping] = createSignal(false)
  const [menu, setMenu] = createSignal<{ kind: MenuKind; anchor: DOMRect } | null>(null)
  const [upcoming, setUpcoming] = createSignal<Upcoming[]>([])
  const [aim, setAim] = createSignal<Aim>({ y: 0, edges: [] })
  const [everyone, setEveryone] = createSignal<Person[]>([])
  const [reminderFor, setReminderFor] = createSignal<ReminderTarget | null>(null)
  const [mention, setMention] = createSignal<MentionTarget | null>(null)
  const [rowMenu, setRowMenu] = createSignal<RowMenuTarget | null>(null)
  const [settingsOpen, setSettingsOpen] = createSignal(false)
  const [problem, setProblem] = createSignal<string | null>(null)

  const [editor, setEditor] = createSignal<EditorView | null>(null)

  const [zoomed, setZoomed] = createSignal(1)

  let canvas!: HTMLDivElement
  let zoom!: Zoom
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
    if (change.hideDone !== undefined || change.sinkDone !== undefined) {
      const { options } = sheetState(view.state)
      view.dispatch(changeSheet(view.state.tr, { options: { ...options, hideDone: next.hideDone, sinkDone: next.sinkDone } }))
    }
    attempt(backend.setSettings(next))
  }

  const toggleDone = () => updateSettings({ hideDone: !settings().hideDone })
  const menuItems = (): [string, string, () => void][] => [
    ["Find", "⌘F", startFinding],
    [settings().hideDone ? "Show crossed off" : "Hide crossed off", "⇧⌘D", toggleDone],
    ["Fold everything", "⇧⌘.", () => run(commands.foldAll)],
    ["See everything", "⇧⌘0", () => zoom.seeEverything()],
    ["New section", "⇧⌘N", () => run(commands.addCategory)],
    ["Settings", "⌘,", () => setSettingsOpen(true)],
  ]

  const refreshUpcoming = (state: EditorState) => {
    const { rows, reminders, veiled } = sheetState(state)
    setUpcoming(
      rows
        .map((row, i) => ({ ...row, veiled: veiled[i]! }))
        .filter((row) => !row.checked && reminders[row.id!])
        .map((row) => ({ id: row.id!, text: row.node.textContent, veiled: row.veiled, ...reminders[row.id!]! }))
        .sort((a, b) => a.at - b.at),
    )
  }

  const openReminder = (id: string, anchor: DOMRect) =>
    setReminderFor({ id, anchor, current: sheetState(view.state).reminders[id] })

  const remindCurrentRow: Command = (state, _, editor) => {
    const { rows } = sheetState(state)
    const row = rows[rowIndexAt(rows, state.selection.head)]!
    const element = editor!.nodeDOM(row.pos) as HTMLElement
    openReminder(row.id!, element.querySelector(row.id! in sheetState(state).reminders ? ".when" : ".text")!.getBoundingClientRect())
    return true
  }

  const act = (action: () => void): Command => () => {
    action()
    return true
  }

  let growing = false
  const refreshPopups = () => {
    setMention(mentionAt(view, everyone()))
  }

  let showRowMenu: (() => void) | null = null
  const openRowMenu = (event: MouseEvent, wholeRow: boolean) => {
    const show = () => {
      showRowMenu = null
      const { rows } = sheetState(view.state)
      const caret = rowIndexAt(rows, view.state.selection.head)
      const row = rows[caret]!
      const element = view.nodeDOM(row.pos) as HTMLElement
      const home = rows.findLast((other, i) => i <= caret && other.kind === "category")
      setRowMenu({
        x: event.clientX,
        row: element.querySelector(".text")!.getBoundingClientRect(),
        wholeRow,
        isSection: row.kind === "category",
        checked: row.checked,
        blurred: home ? home.blurred : null,
        sections: rows
          .filter((other) => other.kind === "category" && other !== home)
          .map((other) => ({ id: other.id!, name: other.node.textContent || "New section" })),
      })
    }
    if (growing) showRowMenu = show
    else show()
  }
  const fromMenu = (command: Command) => {
    setRowMenu(null)
    run(command)
  }

  let aiming = 0
  const aimLight = () => {
    cancelAnimationFrame(aiming)
    aiming = requestAnimationFrame(() => {
      const here = view.dom.querySelector(".is-here")!.getBoundingClientRect()
      setAim({
        y: (here.top + here.bottom) / 2,
        edges: edgesOf(view.dom.querySelectorAll(".row:not(.is-hidden) > :is(.text, .when.is-set)")),
      })
    })
  }

  onMount(() => {
    const firstRun = props.sheet.rows.length === 0
    const sheet = firstRun ? { ...props.sheet, rows: starterRows() } : props.sheet
    view = createEditor(canvas, sheet, {
      openReminder,
      filterPerson: (name) => filter(`@${name}`),
      openRowMenu,
      popupKey: (event) => {
        const closes = rowMenu() && event.key === "Escape"
        if (!["Meta", "Alt", "Shift", "Control"].includes(event.key)) setRowMenu(null)
        return Boolean(closes) || mentionKey(event)
      },
      changed(state, tr) {
        if (tr.docChanged) {
          save(() => rowsFromDoc(state.doc))
          setEveryone(people(sheetState(state).rows))
          setTyping(true)
        }
        refreshUpcoming(state)
        refreshPopups()
        aimLight()
      },
      moving: () => {
        growing = true
        aimLight()
      },
      settled: () => {
        growing = false
        refreshPopups()
        showRowMenu?.()
      },
      shortcuts: {
        "Mod-r": remindCurrentRow,
        "Mod-f": act(startFinding),
        "Mod-,": act(() => setSettingsOpen(true)),
        "Mod-Shift-d": act(toggleDone),
        "Mod-Shift-h": commands.highlight("yellow"),
        ...Object.fromEntries(HIGHLIGHTS.map((color, i) => [`Mod-${i + 1}`, commands.highlight(color)])),
        "Mod-=": act(() => zoom.in()),
        "Mod-+": act(() => zoom.in()),
        "Mod--": act(() => zoom.out()),
        "Mod-0": act(() => zoom.reset()),
        "Mod-Shift-0": act(() => zoom.seeEverything()),
        "Mod-Shift-c": commands.toggleCategory,
        "Mod-Shift-b": commands.toggleBlur,
        "Mod-Shift-n": commands.addCategory,
      },
    })
    setEditor(view)
    zoom = createZoom(view, canvas, (next) => {
      setZoomed(next)
      setMention(null)
      setRowMenu(null)
      aimLight()
    })
    setEveryone(people(sheetState(view.state).rows))
    refreshUpcoming(view.state)
    if (firstRun) save(() => rowsFromDoc(view.state.doc))
    view.focus()
    const stopHolding = holdFocusWhilePressed(view)
    aimLight()
    void document.fonts.ready.then(aimLight)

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
    /** Its menu is a separate system window that screen sharing would show. */
    const blockSystemMenu = (event: Event) => settings().hideFromCapture && event.preventDefault()
    const wake = () => setTyping(false)
    window.addEventListener("mousemove", wake)
    const lookAway = () => commands.hideRevealed(view.state, view.dispatch)
    window.addEventListener("focus", relabel)
    window.addEventListener("blur", lookAway)
    window.addEventListener("resize", aimLight)
    document.addEventListener("contextmenu", blockSystemMenu)
    onCleanup(() => {
      clearInterval(timer)
      cancelAnimationFrame(aiming)
      stopHolding()
      zoom.destroy()
      window.removeEventListener("mousemove", wake)
      window.removeEventListener("focus", relabel)
      window.removeEventListener("blur", lookAway)
      window.removeEventListener("resize", aimLight)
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
      <Backdrop movement={settings().movement} aim={aim()} zoom={zoomed()} />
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
        <Show when={zoomed() !== 1}>
          <button class="scale" aria-label="Back to 100%" onClick={() => (zoom.reset(), view.focus())}>{Math.round(zoomed() * 100)}%</button>
        </Show>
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
                      <b classList={{ "is-soft": entry.veiled }}>{entry.text || "Untitled row"}</b> <span>{formatReminder(entry)}</span>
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

      <main class="page" onScroll={() => (setMention(null), aimLight())}>
        <div ref={canvas} class="canvas" />
      </main>

      <Show when={editor()}>{(view) => <Peek view={view()} onOpen={(id) => run(commands.goToRow(id))} />}</Show>

      <Show when={rowMenu()}>
        {(target) => (
          <RowMenu
            target={target()}
            onHighlight={(color) => fromMenu(commands.highlight(color, target().wholeRow))}
            onRemind={() => fromMenu(remindCurrentRow)}
            onCrossOff={() => fromMenu(commands.toggleChecked)}
            onMove={(direction) => run(direction === "up" ? commands.moveUp : commands.moveDown)}
            onBlur={() => fromMenu(commands.toggleBlur)}
            onIndent={(by) => run(by === 1 ? commands.indent : commands.outdent)}
            onMoveTo={(section) => fromMenu(commands.moveToSection(section))}
            onClose={() => setRowMenu(null)}
          />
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
            onSet={(choice) => {
              attempt(backend.setReminder(target.id, choice))
              closeReminder()
            }}
            onAnswer={() => {
              attempt(backend.answerReminder(target.id))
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

