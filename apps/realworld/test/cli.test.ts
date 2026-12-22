// The `sleekstack` app commands against this app: each loads it through vite.config.ts, as `pnpm sleekstack <command>`
// does, over a database file of its own.
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { PassThrough } from 'node:stream'
import { main } from 'sleekstack/src/commands'
import { afterAll, expect, it, vi } from 'vitest'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'conduit-cli-'))
process.env.CONDUIT_DB = path.join(dir, 'conduit.db')
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

const cli = async (...argv: string[]) => {
  const out: string[] = []
  const code = await main(argv, { cwd: path.join(__dirname, '..'), out: (s) => out.push(s), err: (s) => out.push(s) })
  return { code, out }
}

/** `shell` given `line`, ended once its output matches `done`, as a person would type and wait. */
const shell = async (line: string, done: RegExp) => {
  const out: string[] = []
  const input = new PassThrough()
  const finished = main(['shell'], {
    cwd: path.join(__dirname, '..'),
    out: (s) => out.push(s),
    err: (s) => out.push(s),
    input,
  })
  input.write(`${line}\n`)
  await vi.waitFor(() => expect(out.join('\n')).toMatch(done), { timeout: 60_000 })
  input.end()
  return { code: await finished, out: out.join('\n') }
}

// Twelve app loads through Vite: about 25 s here, longer on a CI runner busy with the other packages' tests.
it('migrates, seeds once, starts fresh, and lists the schedules and routes', { timeout: 400_000 }, async () => {
  expect(await cli('db:migrate')).toEqual({ code: 0, out: ['migrated'] })
  expect(await cli('db:seed')).toEqual({ code: 0, out: ['seeded 0001_demo'] })
  expect(await cli('db:seed')).toEqual({ code: 0, out: ['nothing to seed'] })
  expect(await cli('db:fresh', '--seed')).toEqual({
    code: 0,
    out: ['dropped every table and migrated', 'seeded 0001_demo'],
  })
  // The status and the rollback build Db without migrating; 0009 has no `down`, so it stays.
  const status = await cli('db:status')
  expect(status.out.at(-1)).toBe('applied  0011_account_roles')
  expect(await cli('db:rollback')).toEqual({ code: 0, out: ['rolled back 0011_account_roles'] })
  expect(await cli('db:rollback')).toEqual({ code: 0, out: ['rolled back 0010_article_dates'] })
  expect((await cli('db:status')).out.slice(-2)).toEqual(['pending  0010_article_dates', 'pending  0011_account_roles'])
  expect(await cli('db:rollback')).toEqual({
    code: 1,
    out: ['db:rollback: 0009_foreign_key_indexes has no down Migration'],
  })
  expect(await cli('db:migrate')).toEqual({ code: 0, out: ['migrated'] })
  expect((await cli('db:status')).out.every((line) => line.startsWith('applied'))).toBe(true)
  const schedules = await cli('schedule:list')
  expect(schedules.out).toEqual([
    expect.stringMatching(/^PruneTags@0 3 \* \* \*  next \d{4}-\d\d-\d\dT03:00:00\.000Z$/),
    expect.stringMatching(/^SendDigests@0 8 \* \* 1  next /),
  ])
  const routes = await cli('routes:list')
  expect(routes.out).toEqual(
    expect.arrayContaining(['PAGE  /article/:slug', 'GET,PUT,PATCH,DELETE  /api/articles/:slug']),
  )
})

it('runs app commands, a shell over the app, and exports and loads rows', { timeout: 400_000 }, async () => {
  expect(await cli('db:fresh', '--seed')).toMatchObject({ code: 0 })
  expect((await cli('commands')).out).toEqual([
    'moderator  moderator <username> [--remove]: gives the account the moderator role, or takes it away',
  ])
  expect(await cli('run', 'moderator', 'ada')).toEqual({ code: 0, out: ['ada: moderator'] })
  expect(await cli('run', 'moderator', 'nobody')).toEqual({ code: 1, out: ['moderator: no account named nobody'] })
  expect((await cli('run', 'missing')).code).toBe(2)

  // The shell reads an article through its Repository, in the app's runtime.
  const { code, out } = await shell(
    "console.log('title: ' + (await run(Effect.flatMap((await load('/modules/articles/services/article-repository.ts')).ArticleRepository, (articles) => articles.get({ authorId: 1 })))).title)",
    /title: \S+/,
  )
  expect(code).toBe(0)

  const exported = await cli('db:export', 'users')
  const users = JSON.parse(exported.out.join('\n'))
  expect(users.find((u: { username: string }) => u.username === 'ada').roles).toContain('moderator')
  const articles = JSON.parse((await cli('db:export', 'articles')).out.join('\n'))
  const files = { users: path.join(dir, 'users.json'), articles: path.join(dir, 'articles.json') }
  fs.writeFileSync(files.users, JSON.stringify(users))
  fs.writeFileSync(files.articles, JSON.stringify(articles))
  expect((await cli('db:fresh')).code).toBe(0)
  expect(await cli('db:load', 'users', files.users)).toEqual({
    code: 0,
    out: [`loaded ${users.length} rows into users`],
  })
  expect((await cli('db:load', 'articles', files.articles)).code).toBe(0)
  expect(JSON.parse((await cli('db:export', 'articles')).out.join('\n'))).toEqual(articles)
  // A row that breaks a key loads nothing.
  expect((await cli('db:load', 'users', files.users)).code).toBe(1)
  expect(JSON.parse((await cli('db:export', 'users')).out.join('\n'))).toHaveLength(users.length)
  expect((await cli('db:export', 'drop table')).code).toBe(2)
})
