import type { Entry } from './context'

/** Where the dragged line would land, and what marks it on the page. */
export interface Spot {
  group: string
  /** The ids of that list with the dragged one in its new place. */
  shown: string[]
  mark: { kind: 'line'; top: number; left: number; right: number } | { kind: 'heading'; top: number; bottom: number; left: number; right: number }
}

/** How far beside a list, or above and below it, the pointer may be and still mean it. */
const REACH = { x: 32, y: 40 }

/** The lines of one list, in the order on the page. */
export function listOf(entries: Iterable<Entry>, scope: string, group?: string): Entry[] {
  return [...entries]
    .filter((e) => e.item.scope === scope && (group === undefined || e.item.group === group))
    .sort((a, b) => (a.block.compareDocumentPosition(b.block) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
}

/** The part of a line that can be seen inside the box it scrolls in, sideways. */
function sides(el: HTMLElement, from: number): { left: number; right: number } {
  const box = el.getBoundingClientRect()
  const frame = el.closest('[data-reorder-frame]')?.getBoundingClientRect()
  return { left: Math.max(from, frame?.left ?? 0), right: Math.min(box.right, frame?.right ?? Infinity) }
}

/**
 * Where a line dropped at this point lands: beside the line the pointer is on, over or under its middle; at the head
 * of an open list when it is on the list's heading, and at the end of one that is folded or empty. Null where it
 * cannot land, and where it stands already.
 */
export function spotAt(entries: Iterable<Entry>, dragged: Entry, x: number, y: number): Spot | null {
  const { scope, group: own, id } = dragged.item
  const lines = listOf(entries, scope)
  const headings = [...document.querySelectorAll<HTMLElement>('[data-takes-scope]')].filter((h) => h.dataset.takesScope === scope)
  interface Candidate { el: HTMLElement; entry?: Entry; top: number; bottom: number; left: number; right: number }
  const candidates: Candidate[] = [...lines.map((entry) => ({ el: entry.block, entry })), ...headings.map((el) => ({ el, entry: undefined }))].map((c) => {
    const r = c.el.getBoundingClientRect()
    return { ...c, top: r.top, bottom: r.bottom, left: r.left, right: r.right }
  })
  const away = (c: Candidate) => (y < c.top ? c.top - y : y > c.bottom ? y - c.bottom : 0)
  const hit = candidates.filter((c) => x >= c.left - REACH.x && x <= c.right + REACH.x && away(c) <= REACH.y).sort((a, b) => away(a) - away(b))[0]
  if (!hit || hit.entry === dragged) return null

  const idsOf = (group: string) => lines.filter((e) => e.item.group === group).map((e) => e.item.id)
  const at = (group: string, index: number, mark: Spot['mark']): Spot | null => {
    const others = idsOf(group).filter((other) => other !== id)
    const shown = [...others.slice(0, index), id, ...others.slice(index)]
    return group === own && idsOf(group).every((other, i) => other === shown[i]) ? null : { group, shown, mark }
  }
  if (hit.entry) {
    const { group } = hit.entry.item
    const under = y > (hit.top + hit.bottom) / 2
    const index = idsOf(group).filter((other) => other !== id).indexOf(hit.entry.item.id) + (under ? 1 : 0)
    return at(group, index, { kind: 'line', top: under ? hit.bottom : hit.top, ...sides(hit.entry.block, hit.entry.grip.getBoundingClientRect().left) })
  }
  const group = hit.el.dataset.takesGroup ?? ''
  const first = lines.find((e) => e.item.group === group)
  if (first) return at(group, 0, { kind: 'line', top: hit.bottom, ...sides(first.block, first.grip.getBoundingClientRect().left) })
  return at(group, 0, { kind: 'heading', top: hit.top, bottom: hit.bottom, ...sides(hit.el, hit.left) })
}
