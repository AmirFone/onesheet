import { For } from "solid-js"
import type { Settings } from "./backend"
import { NagChoice } from "./nag-choice"

type Toggle = { [Key in keyof Settings]: Settings[Key] extends boolean ? Key : never }[keyof Settings]

const TOGGLES: { key: Toggle; label: string; detail: string }[] = [
  { key: "hideFromCapture", label: "Hide from screen sharing", detail: "Others see your screen without the notes or reminders" },
  { key: "launchAtLogin", label: "Open at login", detail: "Starts quietly in the menu bar" },
  { key: "sound", label: "Reminder sound", detail: "Plays each time a reminder appears" },
  { key: "showInDock", label: "Show in the Dock", detail: "Others can see the Dock icon when you share your screen" },
]

const SHORTCUTS = [
  ["Show or hide Onesheet", "⌃⌥N"],
  ["Indent, outdent", "⇥  ⇧⇥"],
  ["Cross off", "⌘↩"],
  ["Remind me", "⌘R"],
  ["Highlight", "⇧⌘H"],
  ["Move row up, down", "⌥↑  ⌥↓"],
  ["Fold row, fold all", "⌘.  ⇧⌘."],
  ["Make category", "# Space"],
  ["Find", "⌘F"],
  ["Hide done", "⇧⌘D"],
]

export function SettingsPanel(props: {
  settings: Settings
  onChange: (change: Partial<Settings>) => void
  onClose: () => void
}) {
  return (
    <div
      class="veil shade"
      onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}
      onKeyDown={(event) => event.key === "Escape" && props.onClose()}
    >
      <section class="card settings" role="dialog" aria-label="Settings">
        <header>
          <h2>Settings</h2>
          <button class="plain" ref={(button) => queueMicrotask(() => button.focus())} onClick={props.onClose}>Close</button>
        </header>
        <For each={TOGGLES}>
          {(toggle) => (
            <label>
              <span>{toggle.label}<small>{toggle.detail}</small></span>
              <input
                type="checkbox"
                role="switch"
                checked={props.settings[toggle.key]}
                onChange={(event) => props.onChange({ [toggle.key]: event.currentTarget.checked })}
              />
            </label>
          )}
        </For>
        <NagChoice minutes={props.settings.nagMinutes} onChange={(nagMinutes) => props.onChange({ nagMinutes })} />
        <h2>Shortcuts</h2>
        <dl>
          <For each={SHORTCUTS}>{([name, keys]) => <div><dt>{name}</dt><dd>{keys}</dd></div>}</For>
        </dl>
      </section>
    </div>
  )
}
