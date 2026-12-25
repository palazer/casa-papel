import { createContext } from 'react'

/** Something that can be put in another place among the lines beside it. */
export interface Movable {
  /** The id of the record the line stands for: what `place` gets back. */
  id: string
  name: string
  /** Lines of one scope can stand among each other; a drop anywhere else does nothing. */
  scope: string
  /** The list inside the scope the line is in now: a row's category. The arrow keys stay inside it. */
  group: string
  /** Put it there: the ids of the lines of `group` in their new order, this one among them. Settles once it is saved, or refused. */
  place: (shown: string[], group: string) => Promise<void>
}

/** A heading that takes a line in: what stands under it is the list `group` of `scope`. */
export interface TakesIn { scope: string; group: string }

/** A movable line that is on the page. */
export interface Entry {
  item: Movable
  /** Everything that moves with it: the line, and what is open under it. */
  block: HTMLElement
  grip: HTMLElement
}

export interface ReorderApi {
  /** A line came onto the page; the way to take it off again comes back. */
  add: (entry: Entry) => () => void
  /** One place up or down inside its own list, for the arrow keys. */
  step: (id: string, by: -1 | 1) => void
}

export const ReorderContext = createContext<ReorderApi | null>(null)

/** What a line needs in the page for its grip to find it: the line itself, and the block that moves with it. */
export const LINE = { 'data-reorder-line': '' } as const
export const BLOCK = { 'data-reorder-block': '' } as const
/** The button of a line that a finger may be held on; held on any other button, a line is not picked up. */
export const HOLD = { 'data-reorder-hold': '' } as const
/** A box that scrolls by itself: the mark of a landing place stays inside it. */
export const FRAME = { 'data-reorder-frame': '' } as const
export const takesIn = (to: TakesIn | null | undefined) => (to ? { 'data-takes-scope': to.scope, 'data-takes-group': to.group } : {})

/** On a line that can be held with a finger: no text gets selected and no callout opens while it is. */
export const HOLDABLE = 'pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]'
