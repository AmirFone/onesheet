import { For } from "solid-js"
import type { Settings } from "./backend"
import { NagChoice } from "./nag-choice"

type Toggle = { [Key in keyof Settings]: Settings[Key] extends boolean ? Key : never }[keyof Settings]

const TOGGLES: [Toggle, string][] = [
  ["hideFromCapture", "Hide from screen sharing"],
  ["launchAtLogin", "Open at login"],
  ["sound", "Reminder sound"],
  ["showInDock", "Show in the Dock"],
]

const APPEARANCES: [Settings["appearance"], string][] = [
  ["paper", "Paper"],
  ["dark", "Dark"],
  ["system", "Match Mac"],
]

const SHORTCUTS = [
  ["Show or hide from anywhere", "⌃⌥N"],
  ["Indent and outdent", "⇥  ⇧⇥"],
  ["Cross off", "⌘↩"],
  ["Highlight the row or selection", "⌘1 to ⌘5"],
  ["Remind me", "⌘R"],
  ["Move the row", "⌥↑  ⌥↓"],
  ["Fold", "⌘."],
  ["Start a section", "# then space"],
]

export function SettingsPanel(props: {
  settings: Settings
  onChange: (change: Partial<Settings>) => void
  onClose: () => void
}) {
  return (
    <div
      class="veil centered"
      onMouseDown={(event) => event.target === event.currentTarget && props.onClose()}
      onKeyDown={(event) => event.key === "Escape" && props.onClose()}
    >
      <section
        ref={(section) => queueMicrotask(() => section.focus())}
        class="slip settings"
        role="dialog"
        aria-label="Settings"
        tabIndex={-1}
      >
        <For each={TOGGLES}>
          {([key, label]) => (
            <label>
              {label}
              <input
                type="checkbox"
                role="switch"
                checked={props.settings[key]}
                onChange={(event) => props.onChange({ [key]: event.currentTarget.checked })}
              />
            </label>
          )}
        </For>
        <div class="choice" role="group" aria-label="Appearance">
          <For each={APPEARANCES}>
            {([value, label]) => (
              <button
                type="button"
                aria-pressed={value === props.settings.appearance}
                onClick={() => props.onChange({ appearance: value })}
              >
                {label}
              </button>
            )}
          </For>
        </div>
        <NagChoice minutes={props.settings.nagMinutes} onChange={(nagMinutes) => props.onChange({ nagMinutes })} />
        <dl>
          <For each={SHORTCUTS}>{([name, keys]) => <div><dt>{name}</dt><dd>{keys}</dd></div>}</For>
        </dl>
      </section>
    </div>
  )
}
