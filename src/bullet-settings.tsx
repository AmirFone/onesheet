import { createSignal, For } from "solid-js"
import type { Bullets } from "./backend"
import { BULLET_COLORS, BULLET_SHAPES, BULLET_SIZES, shapeMask } from "./bullets"

const LEVELS = [["main", "Main points"], ["sub", "Subpoints"]] as const

/** Pick a level, then its shape and color. The two rows on top show the result. */
export function BulletSettings(props: { bullets: Bullets; onChange: (bullets: Bullets) => void; onBack: () => void }) {
  const [level, setLevel] = createSignal<"main" | "sub">("sub")
  const style = () => props.bullets[level()]
  const change = (change: Partial<Bullets["main"]>) =>
    props.onChange({ ...props.bullets, [level()]: { ...style(), ...change } })

  return (
    <div class="bullets">
      <button class="back" onClick={props.onBack}>‹ Settings</button>
      <div class="levels" role="group" aria-label="Which bullets">
        <For each={LEVELS}>
          {([key, name]) => (
            <button aria-pressed={level() === key} data-level={key} onClick={() => setLevel(key)}>
              <i class="mark" /> {name}
            </button>
          )}
        </For>
      </div>
      <div class="shapes" role="group" aria-label="Shape">
        <For each={BULLET_SHAPES}>
          {(shape) => (
            <button aria-label={shape} aria-pressed={style().shape === shape} onClick={() => change({ shape })}>
              <i class="mark" style={{ "--shape": shapeMask(shape), "--color": style().color }} />
            </button>
          )}
        </For>
      </div>
      <div class="hues" role="group" aria-label="Color">
        <For each={BULLET_COLORS}>
          {([name, color]) => (
            <button aria-label={name} aria-pressed={style().color === color} style={{ background: color }} onClick={() => change({ color })} />
          )}
        </For>
      </div>
      <input
        class="hue"
        type="range"
        min="0"
        max="359"
        aria-label="Any color"
        onInput={(event) => change({ color: `hsl(${event.currentTarget.value} 100% 70%)` })}
      />
      <div class="nag" role="group" aria-label="Size">
        <span>Size</span>
        <For each={Object.keys(BULLET_SIZES) as Bullets["size"][]}>
          {(size) => (
            <button aria-pressed={props.bullets.size === size} onClick={() => props.onChange({ ...props.bullets, size })}>{size}</button>
          )}
        </For>
      </div>
    </div>
  )
}
