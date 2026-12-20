import { Db, isPostgres } from '@sleekstack/db'
import { canonicalJson, normalizeDatetime } from '@sleekstack/model'

const canonicalTags = (text: string): string => {
  const tags: unknown = JSON.parse(text)
  if (!Array.isArray(tags) || !tags.every((tag) => typeof tag === 'string')) throw new Error('Expected string tags')
  return canonicalJson(tags)
}

export default function* () {
  const sql = yield* Db
  const pg = isPostgres(sql)

  // Do not normalize legacy dates: the REST response must keep the original string.
  for (const row of yield* sql<{ id: number; created_at: string; updated_at: string }>`
    SELECT id, created_at, updated_at FROM comments ORDER BY id`) {
    for (const field of ['created_at', 'updated_at'] as const) {
      if (typeof row[field] !== 'string' || normalizeDatetime(row[field]) !== row[field])
        throw new Error(`0008_model_fields: comments.${field} at id=${row.id} is not a canonical UTC timestamp`)
    }
  }

  const drafts = yield* sql<{ author_id: number; target: string; tag_list: string }>`
    SELECT author_id, target, tag_list FROM drafts ORDER BY author_id, target`
  const rewritten = []
  for (const { author_id, target, tag_list } of drafts) {
    let canonical: string
    try {
      canonical = canonicalTags(tag_list)
    } catch {
      throw new Error(
        `0008_model_fields: drafts.tag_list at author_id=${author_id}, target=${JSON.stringify(target)} is not a portable JSON array of strings`,
      )
    }
    if (!pg && canonical !== tag_list) rewritten.push({ author_id, target, canonical })
  }

  if (pg) {
    yield* sql`ALTER TABLE comments
      ALTER COLUMN created_at TYPE TIMESTAMPTZ(3) USING created_at::TIMESTAMPTZ(3),
      ALTER COLUMN updated_at TYPE TIMESTAMPTZ(3) USING updated_at::TIMESTAMPTZ(3)`
    yield* sql`ALTER TABLE drafts ALTER COLUMN tag_list TYPE JSONB USING tag_list::JSONB`
    yield* sql`ALTER TABLE users ADD COLUMN weekly_digest BOOLEAN NOT NULL DEFAULT TRUE`
  } else {
    for (const { author_id, target, canonical } of rewritten)
      yield* sql`UPDATE drafts SET tag_list = ${canonical} WHERE author_id = ${author_id} AND target = ${target}`
    yield* sql`ALTER TABLE users ADD COLUMN weekly_digest INTEGER NOT NULL DEFAULT 1`
  }
}
