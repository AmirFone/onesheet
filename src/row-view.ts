import type { Node } from "prosemirror-model"
import type { Decoration, EditorView, NodeView } from "prosemirror-view"
import type { Reminder } from "./backend"
import { foldRow } from "./commands"
import { pressBullet } from "./drag"
import { CLOCK } from "./icons"
import { attrsOf } from "./schema"
import { formatWhen } from "./time"

export type OpenReminder = (id: string, anchor: DOMRect) => void

const CHEVRON = '<svg viewBox="0 0 16 16"><path d="M6 4.5L9.5 8 6 11.5"/></svg>'
const BULLET =
  '<svg viewBox="0 0 16 16"><circle class="dot" cx="8" cy="8" r="2"/><circle class="ring" cx="8" cy="8" r="5.5"/><path class="tick" d="M3.8 8.6l2.9 2.9 5.6-6.6"/></svg>'

function control(className: string, label: string, content: string) {
  const button = document.createElement("button")
  button.type = "button"
  button.className = className
  button.contentEditable = "false"
  button.tabIndex = -1
  button.setAttribute("aria-label", label)
  button.innerHTML = content
  return button
}

export class RowNodeView implements NodeView {
  readonly dom = document.createElement("div")
  readonly contentDOM = document.createElement("div")
  private readonly fold = control("fold", "Fold", CHEVRON)
  private readonly bullet = control("bullet", "Cross off, or drag to move", BULLET)
  private readonly when = control("when", "Remind me", `${CLOCK}<span></span>`)
  private node: Node

  constructor(node: Node, view: EditorView, decorations: readonly Decoration[], openReminder: OpenReminder) {
    this.node = node
    this.dom.className = "row"
    this.contentDOM.className = "text"
    this.dom.append(this.fold, this.bullet, this.contentDOM, this.when)

    const onPress = (button: HTMLElement, act: (event: PointerEvent) => void) => {
      button.addEventListener("mousedown", (event) => event.preventDefault())
      button.addEventListener("pointerdown", (event) => event.button === 0 && act(event))
    }
    onPress(this.fold, () => foldRow(this.id)(view.state, view.dispatch))
    onPress(this.bullet, (event) => pressBullet(view, this.id, event))
    this.when.addEventListener("mousedown", (event) => event.preventDefault())
    this.when.addEventListener("click", () => openReminder(this.id, this.when.getBoundingClientRect()))
    this.render(decorations)
  }

  private get id() {
    return attrsOf(this.node).id!
  }

  private render(decorations: readonly Decoration[]) {
    const { id, kind, indent, checked, collapsed } = attrsOf(this.node)
    this.dom.dataset.id = id ?? ""
    this.dom.dataset.kind = kind
    this.dom.dataset.indent = String(indent)
    this.dom.dataset.checked = String(checked)
    this.dom.dataset.collapsed = String(collapsed)
    this.dom.style.setProperty("--indent", String(indent))
    this.bullet.setAttribute("aria-pressed", String(checked))
    this.fold.setAttribute("aria-expanded", String(!collapsed))

    const reminder = decorations.map((d) => d.spec.reminder as Reminder | undefined).find(Boolean)
    this.when.classList.toggle("is-set", Boolean(reminder))
    this.when.classList.toggle("is-due", Boolean(reminder && reminder.at <= Date.now()))
    this.when.lastElementChild!.textContent = reminder ? formatWhen(reminder.at) : "Remind me"
  }

  update(node: Node, decorations: readonly Decoration[]) {
    if (node.type !== this.node.type) return false
    this.node = node
    this.render(decorations)
    return true
  }

  stopEvent(event: Event) {
    return event.target instanceof Element && event.target.closest("button") !== null
  }

  ignoreMutation(mutation: { target: globalThis.Node; type: string }) {
    return mutation.type !== "selection" && !this.contentDOM.contains(mutation.target)
  }
}
