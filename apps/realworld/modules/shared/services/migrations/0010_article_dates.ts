import { Db } from '@sleekstack/db'

/** Article dates: written by `sleekstack make:migration` from the Models' changes. */
export default function* () {
  const sql = yield* Db
  const statements = sql.onDialectOrElse({
    pg: () => [
      'ALTER TABLE "articles" ALTER COLUMN "created_at" TYPE TIMESTAMPTZ(3) USING "created_at"::TIMESTAMPTZ(3)',
      'ALTER TABLE "articles" ALTER COLUMN "updated_at" TYPE TIMESTAMPTZ(3) USING "updated_at"::TIMESTAMPTZ(3)',
    ],
    orElse: () => [
      'UPDATE "articles" SET "created_at" = strftime(\'%Y-%m-%dT%H:%M:%fZ\', "created_at")',
      'UPDATE "articles" SET "updated_at" = strftime(\'%Y-%m-%dT%H:%M:%fZ\', "updated_at")',
    ],
  })
  for (const statement of statements) yield* sql.unsafe(statement)
}

/** Undoes it, for `sleekstack db:rollback`: a dropped table or column comes back empty. */
export function* down() {
  const sql = yield* Db
  const statements = sql.onDialectOrElse({
    pg: () => [
      'ALTER TABLE "articles" ALTER COLUMN "created_at" TYPE TEXT USING to_char("created_at" AT TIME ZONE \'UTC\', \'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"\')',
      'ALTER TABLE "articles" ALTER COLUMN "updated_at" TYPE TEXT USING to_char("updated_at" AT TIME ZONE \'UTC\', \'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"\')',
    ],
    orElse: () => [],
  })
  for (const statement of statements) yield* sql.unsafe(statement)
}
