import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import {
  generateDrizzleJson,
  generateMigration,
  generateSQLiteDrizzleJson,
  generateSQLiteMigration,
} from 'drizzle-kit/api'
import { pgSchema, sqliteSchema } from '../modules/shared/services/article-schema.ts'

async function snapshots() {
  const pair = { sqlite: await generateSQLiteDrizzleJson(sqliteSchema), pg: generateDrizzleJson(pgSchema) }
  // Kit assigns random ids for its own journal. Db tracks order by filename instead.
  for (const schema of Object.values(pair)) schema.id = schema.prevId
  return JSON.stringify(pair, null, 2) + '\n'
}

type Pair = {
  sqlite: Awaited<ReturnType<typeof generateSQLiteDrizzleJson>>
  pg: ReturnType<typeof generateDrizzleJson>
}

function review(): never {
  throw new Error('Manual review required: expected one matching nullable text or integer addition to articles.')
}

async function generate() {
  const previous: Pair = JSON.parse(readFileSync('drizzle/baseline.json', 'utf8'))
  const json = await snapshots()
  const next: Pair = JSON.parse(json)
  if (isDeepStrictEqual(previous, next)) return console.log('No change to the article definitions.')

  // Reject removals and unrelated edits before Kit can prompt for rename resolution.
  const comparable = structuredClone(next)
  const sqlite = comparable.sqlite.tables.articles.columns
  const pg = comparable.pg.tables['public.articles'].columns
  const name = Object.keys(sqlite).find((key) => !Object.hasOwn(previous.sqlite.tables.articles.columns, key))
  if (!name || !/^[a-z][a-z0-9_]{0,62}$/.test(name) || !Object.hasOwn(pg, name)) review()
  const type = sqlite[name].type
  if (!['text', 'integer'].includes(type) || pg[name].type !== type) review()
  delete sqlite[name]
  delete pg[name]
  if (!isDeepStrictEqual(previous, comparable)) review()

  const sqliteSql = await generateSQLiteMigration(previous.sqlite, next.sqlite)
  const pgSql = await generateMigration(previous.pg, next.pg)
  if (
    sqliteSql.length !== 1 ||
    pgSql.length !== 1 ||
    sqliteSql[0] !== 'ALTER TABLE `articles` ADD `' + name + '` ' + type + ';' ||
    pgSql[0] !== `ALTER TABLE "articles" ADD COLUMN "${name}" ${type};`
  )
    review()

  const ids = readdirSync('modules/shared/services/migrations')
    .filter((file) => /^\d+_.*\.ts$/.test(file))
    .map((file) => parseInt(file, 10))
  const id = String(Math.max(...ids) + 1).padStart(4, '0')
  const file = `drizzle/pending/${id}_add_${name}.ts`
  mkdirSync('drizzle/pending')
  writeFileSync(
    file,
    `import { Db } from '@sleekstack/db'
import { Effect } from 'effect'

export default Effect.gen(function* () {
  const sql = yield* Db
  yield* sql.unsafe(sql.onDialectOrElse({
    pg: () => '${pgSql[0]}',
    orElse: () => '${sqliteSql[0]}',
  }))
})
`,
  )
  writeFileSync('drizzle/pending/baseline.json', json)
  console.log('Review before promotion:', file)
}

await generate()
