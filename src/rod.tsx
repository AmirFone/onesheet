import { onCleanup, onMount } from "solid-js"

/** The polished steel rod that holds the paper. Its glint stays under the pointer. */
export function Rod() {
  let rod!: HTMLDivElement
  const reflect = (event: PointerEvent) => rod.style.setProperty("--light", `${event.clientX}px`)
  onMount(() => window.addEventListener("pointermove", reflect))
  onCleanup(() => window.removeEventListener("pointermove", reflect))
  return <div ref={rod} class="rod" data-tauri-drag-region />
}
