import { Fragment, Slice, type Node } from "prosemirror-model"
import { attrsOf, rowNode } from "./schema"

const BULLET = /^(?:[-*+•◦▪‣–—]|\d+[.)])\s+/
const CHECKBOX = /^\[([ xX]?)\]\s*/

/** Reads any indented list, whatever its bullets and indent width. */
export function rowsFromText(text: string): Node[] {
  const widths: number[] = []
  const rows: Node[] = []
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (!line.trim()) continue
    const leading = /^[ \t\u00a0]*/.exec(line)![0]
    let body = line.slice(leading.length).trimEnd()
    if (/^#{1,6}\s+\S/.test(body)) {
      widths.length = 0
      rows.push(rowNode({ kind: "category" }, [{ text: body.replace(/^#+\s+/, "") }]))
      continue
    }
    const width = leading.replaceAll("\t", "    ").length
    while (widths.length && widths.at(-1)! >= width) widths.pop()
    const indent = widths.length
    widths.push(width)

    body = body.replace(BULLET, "")
    const box = CHECKBOX.exec(body)
    if (box) body = body.slice(box[0].length)
    rows.push(rowNode({ indent, checked: box?.[1]?.toLowerCase() === "x" }, [{ text: body }]))
  }
  return rows
}

/** Turns a copied web or document list into indented text for `rowsFromText`. */
export function textFromHtmlLists(html: string): string | null {
  const body = new DOMParser().parseFromString(html, "text/html").body
  if (!body.querySelector("li")) return null
  const lines: string[] = []
  let line = ""
  let depth = 0
  const finish = () => {
    const text = line.replace(/\s+/g, " ").trim()
    if (text) lines.push("\t".repeat(Math.max(0, depth - 1)) + (depth ? "- " : "") + text)
    line = ""
  }
  const visit = (node: globalThis.Node) => {
    if (node.nodeType === 3) {
      line += node.textContent
      return
    }
    if (!(node instanceof HTMLElement) || /^(STYLE|SCRIPT)$/.test(node.tagName)) return
    const isList = /^(UL|OL)$/.test(node.tagName)
    const isBlock = isList || /^(LI|P|DIV|H[1-6]|BR|TR|BLOCKQUOTE)$/.test(node.tagName)
    if (isBlock) finish()
    if (isList) depth++
    node.childNodes.forEach(visit)
    if (isBlock) finish()
    if (isList) depth--
  }
  body.childNodes.forEach(visit)
  finish()
  return lines.join("\n")
}

export function textFromSlice(slice: Slice): string {
  if (slice.content.childCount === 1) return slice.content.firstChild!.textContent
  const lines: string[] = []
  slice.content.forEach((node) => {
    const { kind, indent, checked } = attrsOf(node)
    if (kind === "category") lines.push(`# ${node.textContent}`)
    else lines.push(`${"\t".repeat(indent)}- ${checked ? "[x] " : ""}${node.textContent}`)
  })
  return lines.join("\n")
}

/** Plain text for the clipboard's text side, or rows when there are several. */
export function sliceFromClipboard(data: DataTransfer): Slice | string | null {
  const html = data.getData("text/html")
  const text = (html && textFromHtmlLists(html)) || data.getData("text/plain")
  if (!text) return null
  const rows = rowsFromText(text)
  if (!rows.length) return null
  if (rows.length === 1 && !text.trimEnd().includes("\n")) return html ? rows[0]!.textContent : text
  return new Slice(Fragment.from(rows), 0, 0)
}
