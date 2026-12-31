import { createEffect, onCleanup, onMount } from "solid-js"

export interface Aim {
  /** Where the current row is. A lower row draws the light further in. */
  y: number
  /** Text on screen, which the light never covers. */
  edges: { top: number; right: number }[]
}

/** The light from its dark side to its far side, as a share of the window's width from the bright edge. */
const LIGHT: [number, string][] = [
  [-0.105, "rgb(93 116 152 / 0)"],
  [-0.075, "rgb(93 116 152 / 0.1)"],
  [-0.06, "rgb(93 116 152 / 0.31)"],
  [-0.045, "rgb(93 116 152 / 0.64)"],
  [-0.03, "rgb(93 116 152)"],
  [-0.015, "rgb(160 154 151)"],
  [-0.002, "rgb(182 161 138)"],
  [0.015, "rgb(182 83 27)"],
  [0.03, "rgb(181 75 18)"],
  [0.06, "rgb(173 80 36)"],
  [0.09, "rgb(158 87 65)"],
  [0.12, "rgb(134 97 94)"],
  [0.15, "rgb(110 102 116)"],
  [0.18, "rgb(94 106 127)"],
  [0.2, "rgb(91 106 126)"],
]
const FROM = LIGHT[0]![0]
const TO = LIGHT.at(-1)![0]
const FADE = 0.08
const GAP = 8
const WIDEST = 1000
const STIFFNESS = 90
const DAMPING = 17

const DRIFT_FRAME = 160
/** Points per painted line. The light is a blur, so neither this nor a Retina canvas can be seen. */
const LINE = 2

/** A slow wave down the light. No two periods share a rhythm, so the shape never visibly repeats. */
const wave = (v: number, seconds: number, period: number, turns: number) =>
  Math.sin(2 * Math.PI * (seconds / period + v * turns))

/** When it is, and how far the light may wander: 0 is still, 1 is the default. */
interface Drift {
  seconds: number
  amount: number
}

const edgeAt = (y: number, width: number, height: number, { seconds, amount }: Drift) => {
  const v = y / Math.max(width, height)
  const drift = amount * (0.028 * wave(v, seconds, 71, 0.55) + 0.016 * wave(v, seconds, -113, 0.9))
  return width * (0.68 + 0.51 * v - 0.05 * v * v + drift)
}

/** How wide the bands of color are at `y`, around 1. They swell and thin like wax. */
const swellAt = (y: number, width: number, height: number, { seconds, amount }: Drift) => {
  const v = y / Math.max(width, height)
  return 1 + amount * (0.14 * wave(v, seconds, 89, 0.7) + 0.08 * wave(v, seconds, -137, 1.1))
}

export const edgesOf = (elements: Iterable<Element>): Aim["edges"] =>
  [...elements].flatMap((element) => {
    const { top, right, bottom, width } = element.getBoundingClientRect()
    return width && bottom > 0 && top < innerHeight ? [{ top: Math.max(0, top), right }] : []
  })

/** How far the light moves right to clear all text, or left to lean toward the current row. */
function restingPlace({ y, edges }: Aim, width: number, height: number, drift: Drift) {
  const lean = width * 0.1 * (0.4 - Math.min(1, Math.max(0, y / height)))
  const fade = FADE * Math.min(width, WIDEST)
  return Math.max(lean, ...edges.map(({ top, right }) =>
    right + GAP + fade * swellAt(top, width, height, drift) - edgeAt(top, width, height, drift)))
}

function strip(width: number) {
  const canvas = document.createElement("canvas")
  canvas.width = Math.ceil(width * (TO - FROM))
  canvas.height = 1
  const context = canvas.getContext("2d")!
  const gradient = context.createLinearGradient(0, 0, canvas.width, 0)
  for (const [at, color] of LIGHT) gradient.addColorStop((at - FROM) / (TO - FROM), color)
  context.fillStyle = gradient
  context.fillRect(0, 0, canvas.width, 1)
  return canvas
}

/** A blade of light on a midnight ground. It drifts far slower than a lava lamp, and holds still for Reduce Motion. */
export function Backdrop(props: { movement: number; aim: Aim }) {
  let canvas!: HTMLCanvasElement
  let light: HTMLCanvasElement | undefined
  let place: number | undefined
  /** How far the light still is from its resting place. The drift moves that place, never this. */
  let away = 0
  let speed = 0
  let last = 0
  let frame = 0
  let rest: ReturnType<typeof setTimeout> | undefined
  let drift: Drift = { seconds: 0, amount: 0 }

  const paint = () => {
    const { width, height } = canvas
    const context = canvas.getContext("2d")!
    const ground = context.createLinearGradient(0, 0, 0, height)
    ground.addColorStop(0, "rgb(7 11 29)")
    ground.addColorStop(1, "rgb(5 7 18)")
    context.fillStyle = ground
    context.fillRect(0, 0, width, height)
    context.fillStyle = LIGHT.at(-1)![1]
    const reach = FROM * Math.min(width, WIDEST)
    for (let y = 0; y < height; y += LINE) {
      const wide = light!.width * swellAt(y, width, height, drift)
      const x = edgeAt(y, width, height, drift) + place! + reach * (wide / light!.width)
      if (x > width) continue
      context.drawImage(light!, x, y, wide, LINE)
      const end = Math.floor(x + wide) - 1
      if (end < width) context.fillRect(end, y, width - end, LINE)
    }
  }

  const goal = () => restingPlace(props.aim, canvas.clientWidth, canvas.clientHeight, drift)

  const calm = matchMedia("(prefers-reduced-motion: reduce)")
  const readClock = () => (drift = { seconds: Date.now() / 1000, amount: calm.matches ? 0 : props.movement / 50 })

  const move = (now: number) => {
    const elapsed = Math.min(0.03, (now - last) / 1000)
    last = now
    readClock()
    speed -= (away * STIFFNESS + speed * DAMPING) * elapsed
    away += speed * elapsed
    const settled = calm.matches || (Math.abs(away) < 0.2 && Math.abs(speed) < 2)
    if (settled) away = speed = 0
    place = goal() + away
    paint()
    frame = settled ? 0 : requestAnimationFrame(move)
    if (settled && drift.amount) rest = setTimeout(wake, DRIFT_FRAME)
  }

  const wake = () => {
    clearTimeout(rest)
    if (frame || !light) return
    last = performance.now()
    frame = requestAnimationFrame(move)
  }

  const fit = () => {
    if (!canvas.clientWidth || !canvas.clientHeight) return
    canvas.width = canvas.clientWidth
    canvas.height = canvas.clientHeight
    light = strip(Math.min(canvas.width, WIDEST))
    readClock()
    away = speed = 0
    place = goal()
    paint()
    wake()
  }

  createEffect(() => {
    if (!light || !props.aim) return
    readClock()
    away = place! - goal()
    wake()
  })

  const resized = new ResizeObserver(fit)
  onMount(() => {
    resized.observe(canvas)
    calm.addEventListener("change", wake)
  })
  onCleanup(() => {
    resized.disconnect()
    calm.removeEventListener("change", wake)
    cancelAnimationFrame(frame)
    clearTimeout(rest)
  })
  return (
    <div class="backdrop" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  )
}
