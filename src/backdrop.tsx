import { createEffect, onCleanup, onMount } from "solid-js"

type Color = readonly [number, number, number]

const NIGHT: Color = [15, 25, 58]
const DEEP: Color = [9, 15, 37]
const BLUE: Color = [30, 48, 96]
const POWDER: Color = [138, 162, 208]
const CREAM: Color = [228, 184, 164]
const TANGERINE: Color = [214, 122, 76]
const SAND: Color = [176, 132, 114]
const HAZE: Color = [108, 124, 156]

const DOT_GAP = 18
/** The gradient is soft enough to work out on every third point and stretch. */
const COARSE = 3

const smooth = (from: number, to: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)))
  return t * t * (3 - 2 * t)
}
const mix = (a: Color, b: Color, t: number): Color => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
]
const dim = ([r, g, b]: Color, by: number): Color => [r * by, g * by, b * by]

/** Tangerine light over a midnight sweep. Even at full glow it stays dark enough for white text. */
function gradient(width: number, height: number, glow: number) {
  const light = 0.23 + (glow / 100) * 0.22
  const scale = Math.min(1, Math.max(0.3, height / 820))
  const powder = dim(POWDER, light)
  const cream = dim(CREAM, light)
  const tangerine = dim(TANGERINE, light * 1.12)
  const sand = dim(SAND, light * 0.85)
  const haze = dim(HAZE, light * 0.85)
  const edge = (x: number) => height * (0.5 - 0.37 * smooth(-0.08, 1.06, x / width))

  return (x: number, y: number) => {
    const slope = (edge(x + 2) - edge(x - 2)) / 4
    const above = (edge(x) - y) / Math.hypot(1, slope) / scale
    let color = mix(NIGHT, DEEP, smooth(-60, -460, above))
    color = mix(color, BLUE, smooth(-190, -40, above) * (0.45 + light))
    color = mix(color, powder, smooth(-76, -8, above))
    color = mix(color, cream, smooth(-20, 8, above))
    color = mix(color, tangerine, smooth(4, 56, above))
    color = mix(color, mix(sand, haze, smooth(0.1, 0.85, x / width)), smooth(66, 300, above))
    return { color, above }
  }
}

function paint(canvas: HTMLCanvasElement, glow: number) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const at = gradient(width, height, glow)

  const small = document.createElement("canvas")
  small.width = Math.ceil(width / COARSE)
  small.height = Math.ceil(height / COARSE)
  const image = new ImageData(small.width, small.height)
  for (let y = 0, i = 0; y < small.height; y++) {
    for (let x = 0; x < small.width; x++, i += 4) {
      const { color } = at((x + 0.5) * COARSE, (y + 0.5) * COARSE)
      const grain = Math.random() * 3
      image.data[i] = color[0] + grain
      image.data[i + 1] = color[1] + grain
      image.data[i + 2] = color[2] + grain
      image.data[i + 3] = 255
    }
  }
  small.getContext("2d")!.putImageData(image, 0, 0)

  canvas.width = Math.round(width * devicePixelRatio)
  canvas.height = Math.round(height * devicePixelRatio)
  const context = canvas.getContext("2d")!
  context.scale(devicePixelRatio, devicePixelRatio)
  context.imageSmoothingQuality = "high"
  context.drawImage(small, 0, 0, small.width * COARSE, small.height * COARSE)
  for (let y = DOT_GAP / 2; y < height; y += DOT_GAP) {
    for (let x = DOT_GAP / 2; x < width; x += DOT_GAP) {
      const lit = smooth(-170, 20, at(x, y).above)
      context.fillStyle = `rgb(255 236 214 / ${0.045 + lit * 0.13})`
      context.beginPath()
      context.arc(x, y, 0.8 + lit * 0.5, 0, Math.PI * 2)
      context.fill()
    }
  }
}

/** Painted only when its size or glow changes, so it costs nothing while typing. */
export function Backdrop(props: { glow: number; due?: boolean }) {
  let canvas!: HTMLCanvasElement
  const resized = new ResizeObserver(() => paint(canvas, props.glow))
  createEffect(() => paint(canvas, props.glow))
  onMount(() => resized.observe(canvas))
  onCleanup(() => resized.disconnect())
  return <canvas ref={canvas} class="backdrop" classList={{ "is-due": props.due }} aria-hidden="true" />
}
