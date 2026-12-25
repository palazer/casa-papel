import { useContext, useLayoutEffect, useRef } from 'react'
import { useDraggable } from '@dnd-kit/react'
import { GripVertical } from 'lucide-react'
import { cn } from '@/lib/utils'
import { txt } from '@/i18n'
import { ReorderContext, type Entry, type Movable } from './context'

/**
 * The grip of a line that can be put in another place: a mouse drags the line by it, and Up and Down move the line
 * while it has the focus. It finds its line (`LINE`), which a finger can be held on, and the block that moves with it
 * (`BLOCK`) around itself, so a line only has to hold it. Put it last in the line: it is placed by its class, and the
 * line's own controls keep their order for the keyboard.
 */
export function DragGrip({ item, className }: { item: Movable; className?: string }) {
  const reorder = useContext(ReorderContext)
  const button = useRef<HTMLButtonElement>(null)
  const { ref } = useDraggable({ id: item.id })
  const entry = useRef<Entry | null>(null)

  useLayoutEffect(() => {
    const grip = button.current
    const line = grip?.closest<HTMLElement>('[data-reorder-line]')
    const block = grip?.closest<HTMLElement>('[data-reorder-block]')
    if (!reorder || !grip || !line || !block) return
    entry.current = { item, block, grip }
    const off = reorder.add(entry.current)
    ref(line)
    return () => {
      off()
      ref(null)
      entry.current = null
    }
    // the line is the same as long as the id is; what else changes on it is kept up to date below
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [reorder, ref, item.id])
  useLayoutEffect(() => {
    if (entry.current) entry.current.item = item
  })

  return (
    <button
      ref={button} type="button" data-reorder-grip aria-label={txt.common.moveNamed(item.name)} title={txt.common.moveHint}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
        e.preventDefault()
        e.stopPropagation()
        reorder?.step(item.id, e.key === 'ArrowUp' ? -1 : 1)
      }}
      className={cn('inline-flex cursor-grab items-center justify-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', className)}
    >
      <GripVertical className="size-3 shrink-0" aria-hidden />
    </button>
  )
}
