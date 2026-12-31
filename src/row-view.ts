import type { Node } from "prosemirror-model"
import type { Decoration, EditorView, NodeView } from "prosemirror-view"
import type { Reminder } from "./backend"
import { checkRow, foldRow } from "./commands"
import { attrsOf } from "./schema"
import { formatWhen } from "./time"

export type OpenReminder = (id: string, anchor: DOMRect) => void

const ICONS = {
  fold: '<svg viewBox="0 0 16 16"><path d="M6 4l4 4-4 4"/></svg>',
  check: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M5.2 8.2l2 2 3.8-4.3"/></svg>',
  bell: '<svg viewBox="0 0 16 16"><path d="M4 11.5V7.2a4 4 0 018 0v4.3M2.8 11.5h10.4M6.8 13.8h2.4"/></svg>',
}

function control(className: string, label: string, icon: string) {
  const button = document.createElement("button")
  button.type = "button"
  button.className = className
  button.contentEditable = "false"
  button.tabIndex = -1
  button.setAttribute("aria-label", label)
  button.innerHTML = icon
  return button
}

export class RowNodeView implements NodeView {
  readonly dom = document.createElement("div")
  readonly contentDOM = document.createElement("div")
  private readonly fold = control("fold", "Fold", ICONS.fold)
  private readonly check = control("check", "Check off", ICONS.check)
  private readonly when = control("when", "Remind me", "")
  private node: Node

  constructor(node: Node, view: EditorView, decorations: readonly Decoration[], openReminder: OpenReminder) {
    this.node = node
    this.dom.className = "row"
    this.contentDOM.className = "text"
    this.dom.append(this.fold, this.check, this.contentDOM, this.when)

    const onPress = (button: HTMLElement, act: () => void) =>
      button.addEventListener("mousedown", (event) => {
        event.preventDefault()
        if (event.button === 0) act()
      })
    onPress(this.fold, () => foldRow(this.id)(view.state, view.dispatch))
    onPress(this.check, () => checkRow(this.id)(view.state, view.dispatch))
    onPress(this.when, () => openReminder(this.id, this.when.getBoundingClientRect()))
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
    this.check.setAttribute("aria-pressed", String(checked))
    this.fold.setAttribute("aria-expanded", String(!collapsed))

    const reminder = decorations.map((d) => d.spec.reminder as Reminder | undefined).find(Boolean)
    const label = reminder ? formatWhen(reminder.at) : ""
    this.when.classList.toggle("is-set", Boolean(reminder))
    this.when.classList.toggle("is-due", Boolean(reminder && reminder.at <= Date.now()))
    if (this.when.dataset.label !== label || !this.when.hasChildNodes()) {
      this.when.dataset.label = label
      if (label) this.when.textContent = label
      else this.when.innerHTML = ICONS.bell
    }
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
