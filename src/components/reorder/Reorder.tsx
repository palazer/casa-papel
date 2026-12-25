import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { AutoScroller, Cursor, PointerActivationConstraints, PointerSensor, PreventSelection } from '@dnd-kit/dom'
import { DragDropProvider, useDragDropMonitor } from '@dnd-kit/react'
import { txt } from '@/i18n'
import { ReorderContext, type Entry, type Movable, type ReorderApi } from './context'
import { listOf, spotAt, type Spot } from './spots'

const onGrip = (target: EventTarget | null) => target instanceof Element && target.closest('[data-reorder-grip]') !== null
/** A grip a finger can drag by at once: one that is always in view and does not scroll the page (`touch-none`). */
const forFinger = (target: EventTarget | null) => target instanceof Element && target.closest('[data-reorder-grip].touch-none') !== null

/**
 * What picks a line up. On its grip: the mouse, as soon as it moves, and a finger where the grip is made for one.
 * Anywhere else on the line: a finger (or a pen) that is held for a moment, so that a swipe still scrolls the page;
 * and not on the line's other buttons (the tick, the "…"), which keep their press however long it takes. A mouse only
 * ever drags by the grip.
 */
const SENSORS = [
  PointerSensor.configure({
    activationConstraints: (event) => ((event.pointerType === 'mouse' ? onGrip(event.target) : forFinger(event.target))
      ? [new PointerActivationConstraints.Distance({ value: 4 })]
      : [new PointerActivationConstraints.Delay({ value: 250, tolerance: 6 })]),
    preventActivation: (event) => {
      if (onGrip(event.target)) return false
      if (event.pointerType === 'mouse' || !(event.target instanceof Element)) return true
      const control = event.target.closest('button, a, input, select, textarea')
      return control !== null && !control.hasAttribute('data-reorder-hold')
    },
  }),
]
/** The page scrolls while the pointer is near its top or bottom, never sideways. */
const PLUGINS = [AutoScroller.configure({ threshold: { x: 0, y: 0.12 } }), Cursor, PreventSelection]

/**
 * Lines that are put in order by dragging (DESIGN.md §7). Everything inside that has a `DragGrip` can be picked up and
 * dropped among the lines of its scope. Nothing moves while a line is dragged: its name goes with the pointer, and a
 * thin line marks where it will land. The arrow keys on a grip move the line one place at a time.
 */
export function Reorder({ children }: { children: ReactNode }) {
  const entries = useRef(new Map<string, Entry>())
  const [said, setSaid] = useState('')
  /** One move after the other: each reads what the one before it saved. */
  const queue = useRef(Promise.resolve())
  /** The orders the page is still to show of a list the arrow keys are moving in, oldest first: the next press counts from the last. */
  const coming = useRef<{ list: string; orders: string[][] } | null>(null)
  const place = useCallback((item: Movable, shown: string[], group: string) => {
    queue.current = queue.current.then(() => item.place(shown, group)).catch(() => undefined)
    return queue.current
  }, [])
  const api = useMemo<ReorderApi>(() => ({
    add: (entry) => {
      entries.current.set(entry.item.id, entry)
      return () => {
        if (entries.current.get(entry.item.id) === entry) entries.current.delete(entry.item.id)
      }
    },
    step: (id, by) => {
      const entry = entries.current.get(id)
      if (!entry) return
      const { scope, group, name } = entry.item
      const list = `${scope} ${group}`
      const onPage = listOf(entries.current.values(), scope, group).map((e) => e.item.id)
      // pressed again before the page shows the last move: that move is where this one starts
      const orders = coming.current?.list === list && coming.current.orders.some((o) => o.join() === onPage.join()) ? coming.current.orders : [onPage]
      const ids = orders[orders.length - 1]
      const to = ids.indexOf(id) + by
      if (to >= 0 && to < ids.length) {
        const shown = ids.filter((x) => x !== id)
        shown.splice(to, 0, id)
        const mine = { list, orders: [...orders, shown] }
        coming.current = mine
        // the page follows a moment after the save; from then on it says itself how the lines stand
        void place(entry.item, shown, group).then(() => window.setTimeout(() => { if (coming.current === mine) coming.current = null }, 500))
      }
      setSaid(txt.common.placeSaid(name, Math.min(Math.max(to, 0), ids.length - 1) + 1, ids.length))
    },
  }), [place])
  const onPlaced = useCallback((entry: Entry, spot: Spot) => {
    setSaid(txt.common.placeSaid(entry.item.name, spot.shown.indexOf(entry.item.id) + 1, spot.shown.length))
    void place(entry.item, spot.shown, spot.group)
  }, [place])
  return (
    <ReorderContext value={api}>
      <DragDropProvider sensors={SENSORS} plugins={PLUGINS}>
        {children}
        <Marks entries={entries} onPlaced={onPlaced} />
        <div aria-live="polite" className="sr-only" data-testid="reorder-said">{said}</div>
      </DragDropProvider>
    </ReorderContext>
  )
}

interface Drag { entry: Entry; touch: boolean; x: number; y: number; spot: Spot | null }

/** What is drawn while a line is dragged, apart from the lines so that none of them is drawn again for it. */
function Marks({ entries, onPlaced }: { entries: RefObject<Map<string, Entry>>; onPlaced: (entry: Entry, spot: Spot) => void }) {
  const [drag, setDrag] = useState<Drag | null>(null)
  /** The same without waiting for a render: a drop counts where the pointer is. */
  const now = useRef<Drag | null>(null)
  const show = useCallback((next: Drag | null) => {
    now.current = next
    setDrag(next)
  }, [])
  const dragging = drag !== null

  useDragDropMonitor({
    onDragStart: ({ operation }) => {
      const entry = entries.current.get(String(operation.source?.id))
      if (!entry) return
      const { x, y } = operation.position.current
      const touch = operation.activatorEvent instanceof PointerEvent && operation.activatorEvent.pointerType !== 'mouse'
      show({ entry, touch, x, y, spot: null })
    },
    onDragMove: ({ operation, to }) => {
      const at = now.current
      if (!at) return
      const { x, y } = to ?? operation.position.current
      show({ ...at, x, y, spot: spotAt(entries.current.values(), at.entry, x, y) })
    },
    onDragEnd: ({ canceled }) => {
      const at = now.current
      show(null)
      if (canceled || !at) return
      const spot = spotAt(entries.current.values(), at.entry, at.x, at.y)
      if (spot) onPlaced(at.entry, spot)
    },
  })

  // the page scrolls under a pointer that stands still: what it points at is another line then
  useEffect(() => {
    if (!dragging) return
    const again = () => {
      const at = now.current
      if (at) show({ ...at, spot: spotAt(entries.current.values(), at.entry, at.x, at.y) })
    }
    window.addEventListener('scroll', again, { capture: true, passive: true })
    return () => window.removeEventListener('scroll', again, { capture: true })
  }, [dragging, entries, show])

  // the line that is being dragged is faint where it still stands
  const block = drag?.entry.block
  useEffect(() => {
    if (!block) return
    block.setAttribute('data-dragged', '')
    return () => block.removeAttribute('data-dragged')
  }, [block])

  if (!drag) return null
  const mark = drag.spot?.mark
  return createPortal(
    <div className="pointer-events-none" aria-hidden>
      {mark?.kind === 'line' && <div data-testid="drop-line" className="fixed z-40 h-0.5 rounded-full bg-foreground" style={{ top: mark.top - 1, left: mark.left, width: Math.max(0, mark.right - mark.left) }} />}
      {mark?.kind === 'heading' && <div data-testid="drop-heading" className="fixed z-40 rounded ring-2 ring-inset ring-foreground" style={{ top: mark.top, left: mark.left, width: Math.max(0, mark.right - mark.left), height: mark.bottom - mark.top }} />}
      {/* beside a mouse pointer; above a finger, which would cover it */}
      <div
        data-testid="dragged" className="fixed z-50 max-w-60 truncate rounded-md border bg-card px-2 py-1 text-xs font-medium shadow-md"
        style={{ top: drag.touch ? drag.y - 52 : drag.y + 10, left: Math.max(8, drag.touch ? drag.x - 40 : drag.x + 12) }}
      >
        {drag.entry.item.name}
      </div>
    </div>,
    document.body,
  )
}
