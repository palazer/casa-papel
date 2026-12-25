/**
 * Where a thing stands among those beside it: a row, a category, an account and a virtual account are put in a new
 * place by dragging them, or with the arrow keys on their grip (`src/components/reorder`).
 *
 * Every action takes `shown`: the ids of the lines on screen in their new order, with the moved one in it. What the
 * screen does not show (a row that has nothing this month) keeps its place, and the moved thing goes right after the
 * line above it. Each writes one undoable step, and nothing when the thing stands there already.
 */
import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'
import { txt } from '@/i18n'
import { AccountSchema, CategorySchema, PoolSchema, RowSchema, type Tables } from '@/model'
import { categoryPlacement, groupKey, groupRows, loadTables } from './actions'
import type { Mutation, Store } from './store'

interface Placed { id: string; order: string }

const byOrder = (a: Placed, b: Placed) => (a.order < b.order ? -1 : a.order > b.order ? 1 : 0)

/**
 * The new `order` of whatever has to change so that `id` stands where `shown` has it. `all` is everything that sorts
 * together, in order. Only the moved one changes, unless the two it goes between have the same key (records from an
 * import can): then all of them get fresh ones, so the move always shows.
 */
function ordersFor<T extends Placed>(all: T[], item: T, shown: string[]): Array<{ item: T; order: string }> {
  const others = all.filter((x) => x.id !== item.id)
  const beside = shown.filter((id) => id === item.id || others.some((x) => x.id === id))
  const at = beside.indexOf(item.id)
  if (at < 0) return []
  const above = others.findIndex((x) => x.id === beside[at - 1])
  const below = others.findIndex((x) => x.id === beside[at + 1])
  const here = all.some((x) => x.id === item.id)
  // nothing beside it on screen says where: it stays, or joins the end of the list it comes to
  if (above < 0 && below < 0 && here) return []
  const to = above >= 0 ? above + 1 : below >= 0 ? below : others.length
  const next = [...others.slice(0, to), item, ...others.slice(to)]
  if (here && next.every((x, i) => x.id === all[i].id)) return []
  const before = others[to - 1]?.order ?? null
  const after = others[to]?.order ?? null
  if (before === null || after === null || before < after) return [{ item, order: generateKeyBetween(before, after) }]
  const fresh = generateNKeysBetween(null, null, next.length)
  // the moved one is always written: a row may come with a new category
  return next.map((x, i) => ({ item: x, order: fresh[i] })).filter((x) => x.item === item || x.order !== x.item.order)
}

/**
 * Put a row where `shown` has it, among the rows of its category; with `categoryId` (null for none) it goes to that
 * category of its section first, as "Category…" does.
 */
export async function placeRow(store: Store, id: string, shown: string[], categoryId?: string | null): Promise<void> {
  const tables = await loadTables(store)
  const row = tables.rows.find((r) => r.id === id && !r.deletedAt)
  if (!row) throw new Error(txt.errors.rowNotFound)
  const from = groupKey(tables, row)
  const to = categoryId === undefined ? from : categoryId
  // refuses a category that is gone or in another section, and an estimate, which stays with its category
  if (to !== from) categoryPlacement(tables, row, to)
  const moved = to === from ? row : { ...row, categoryId: to }
  const orders = ordersFor(groupRows(tables, moved), moved, shown)
  const ts = Date.now()
  const mutations: Mutation[] = orders.map(({ item, order }) => ({ op: 'put', table: 'rows', record: RowSchema.parse({ ...item, order, updatedAt: ts }) }))
  if (mutations.length) await store.commit(mutations)
}

/**
 * The category a row belongs to once it stands where `shown` has it, for a list that shows rows of several categories
 * without their headings ("From what is left"). Rows sort by category first, so between two rows of another one it can
 * only stand as one of them; beside a row of its own category it keeps its own.
 */
export function categoryBeside(tables: Tables, id: string, shown: string[]): string | null {
  const keyOf = (rowId: string | undefined) => {
    const row = tables.rows.find((r) => r.id === rowId && !r.deletedAt)
    return row ? groupKey(tables, row) : undefined
  }
  const at = shown.indexOf(id)
  const own = keyOf(id) ?? null
  const beside = [keyOf(shown[at - 1]), keyOf(shown[at + 1])].filter((k) => k !== undefined)
  return beside.length === 0 || beside.includes(own) ? own : beside[0]
}

/** Put a category where `shown` has it, among the categories of its section; its rows go with it. */
export async function placeCategory(store: Store, id: string, shown: string[]): Promise<void> {
  const tables = await loadTables(store)
  const category = tables.categories.find((c) => c.id === id && !c.deletedAt)
  if (!category) throw new Error(txt.errors.categoryNoLongerExists)
  const all = tables.categories.filter((c) => !c.deletedAt && c.section === category.section).sort(byOrder)
  const ts = Date.now()
  const mutations: Mutation[] = ordersFor(all, category, shown).map(({ item, order }) => ({ op: 'put', table: 'categories', record: CategorySchema.parse({ ...item, order, updatedAt: ts }) }))
  if (mutations.length) await store.commit(mutations)
}

/** Put an account where `shown` has it, among those under the same heading of the Statement. Every list of accounts follows. */
export async function placeAccount(store: Store, id: string, shown: string[]): Promise<void> {
  const tables = await loadTables(store)
  const account = tables.accounts.find((a) => a.id === id && !a.deletedAt)
  if (!account) throw new Error(txt.errors.notFound)
  const ts = Date.now()
  const mutations: Mutation[] = ordersFor(tables.accounts.filter((a) => !a.deletedAt).sort(byOrder), account, shown)
    .map(({ item, order }) => ({ op: 'put', table: 'accounts', record: AccountSchema.parse({ ...item, order, updatedAt: ts }) }))
  if (mutations.length) await store.commit(mutations)
}

/** The same for a virtual account among those of its savings account. */
export async function placePool(store: Store, id: string, shown: string[]): Promise<void> {
  const tables = await loadTables(store)
  const pool = tables.pools.find((p) => p.id === id && !p.deletedAt)
  if (!pool) throw new Error(txt.errors.notFound)
  const ts = Date.now()
  const mutations: Mutation[] = ordersFor(tables.pools.filter((p) => !p.deletedAt && p.accountId === pool.accountId).sort(byOrder), pool, shown)
    .map(({ item, order }) => ({ op: 'put', table: 'pools', record: PoolSchema.parse({ ...item, order, updatedAt: ts }) }))
  if (mutations.length) await store.commit(mutations)
}
