// The `sleekstack` app commands against this app: each loads it through vite.config.ts, as `pnpm sleekstack <command>`
// does, over a database file of its own.
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { main } from 'sleekstack/src/commands'
import { afterAll, expect, it } from 'vitest'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conduit-cli-'))
process.env.CONDUIT_DB = path.join(dir, 'conduit.db')
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const cli = async (...argv: string[]) => {
  const out: string[] = []
  const code = await main(argv, { cwd: path.join(__dirname, '..'), out: (s) => out.push(s), err: (s) => out.push(s) })
  return { code, out }
}

// Six app loads through Vite: about 13 s here, over 60 s on a CI runner busy with the other packages' tests.
it('migrates, seeds once, starts fresh, and lists the schedules and routes', { timeout: 240_000 }, async () => {
  expect(await cli('db:migrate')).toEqual({ code: 0, out: ['migrated'] })
  expect(await cli('db:seed')).toEqual({ code: 0, out: ['seeded 0001_demo'] })
  expect(await cli('db:seed')).toEqual({ code: 0, out: ['nothing to seed'] })
  expect(await cli('db:fresh', '--seed')).toEqual({
    code: 0,
    out: ['dropped every table and migrated', 'seeded 0001_demo'],
  })
  const schedules = await cli('schedule:list')
  expect(schedules.out).toEqual([
    expect.stringMatching(/^PruneTags@0 3 \* \* \*  next \d{4}-\d\d-\d\dT03:00:00\.000Z$/),
    expect.stringMatching(/^SendDigests@0 8 \* \* 1  next /),
  ])
  const routes = await cli('routes:list')
  expect(routes.out).toEqual(expect.arrayContaining(['PAGE  /article/:slug', 'GET,PUT,DELETE  /api/articles/:slug']))
})
