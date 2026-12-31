import type { Bullets, BulletShape } from "./backend"

const SHAPES: Record<BulletShape, string> = {
  dot: '<circle cx="8" cy="8" r="3.6"/>',
  ring: '<circle cx="8" cy="8" r="3.5" fill="none" stroke="#000" stroke-width="1.8"/>',
  square: '<rect x="4.7" y="4.7" width="6.6" height="6.6" rx="1.4"/>',
  box: '<rect x="4.2" y="4.2" width="7.6" height="7.6" rx="2" fill="none" stroke="#000" stroke-width="1.7"/>',
  diamond: '<rect x="4.8" y="4.8" width="6.4" height="6.4" rx="1" transform="rotate(45 8 8)"/>',
  dash: '<rect x="3" y="6.9" width="10" height="2.4" rx="1.2"/>',
  arrow: '<path d="M5.6 4.2 11.4 8l-5.8 3.8z" stroke="#000" stroke-width="1.2" stroke-linejoin="round"/>',
}
export const BULLET_SHAPES = Object.keys(SHAPES) as BulletShape[]

export const BULLET_COLORS: [name: string, color: string][] = [
  ["Amber", "#ffc05a"],
  ["Orange", "#ff8437"],
  ["Rose", "#ff6f91"],
  ["Violet", "#b793ff"],
  ["Blue", "#7393ff"],
  ["Sky", "#a5c8f2"],
  ["Mint", "#6fdcb0"],
  ["White", "#ffffff"],
]

export const BULLET_SIZES = { small: 15, medium: 19, large: 24 }

export const shapeMask = (shape: BulletShape) =>
  `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${SHAPES[shape]}</svg>`)}")`

/** Hands the look to the stylesheet, so a change repaints every row without touching any of them. */
export function wearBullets({ main, sub, size }: Bullets, root = document.documentElement) {
  const set = (name: string, value: string) => root.style.setProperty(name, value)
  set("--main-shape", shapeMask(main.shape))
  set("--main-color", main.color)
  set("--sub-shape", shapeMask(sub.shape))
  set("--sub-color", sub.color)
  set("--bullet-size", `${BULLET_SIZES[size]}px`)
}
