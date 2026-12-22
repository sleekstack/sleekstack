import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterAll, vi } from 'vitest'

// Import before the app so the browser and the independent observer share this file.
const dir = mkdtempSync(join(tmpdir(), 'conduit-reading-'))
process.env.CONDUIT_DB = join(dir, 'conduit.db')
const db = new DatabaseSync(process.env.CONDUIT_DB)
afterAll(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

export const counter = (slug: string, initial: number) => {
  const id = Number(db.prepare('UPDATE articles SET views = ? WHERE slug = ? RETURNING id').get(initial, slug)!.id)
  return {
    views: () => db.prepare('SELECT views FROM articles WHERE id = ?').get(id)!.views,
    rename: (name: string) => db.prepare('UPDATE articles SET slug = ? WHERE id = ?').run(name, id),
  }
}

export const holdResponse = (method: string) => {
  let release!: () => void
  let ready = false
  const wait = new Promise<void>((resolve) => (release = resolve))
  return {
    method,
    get received() {
      return vi.waitUntil(() => ready)
    },
    release,
    pause: async () => {
      ready = true
      await wait
    },
  }
}
