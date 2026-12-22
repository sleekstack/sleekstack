import { Db } from '@sleekstack/db'

/** Account roles: written by `sleekstack make:migration` from the Models' changes. */
export default function* () {
  const sql = yield* Db
  const statements = sql.onDialectOrElse({
    pg: () => ['ALTER TABLE "users" ADD COLUMN "roles" JSONB NOT NULL DEFAULT \'[]\'::jsonb'],
    orElse: () => ['ALTER TABLE "users" ADD COLUMN "roles" TEXT NOT NULL DEFAULT \'[]\''],
  })
  for (const statement of statements) yield* sql.unsafe(statement)
}

/** Undoes it, for `sleekstack db:rollback`: a dropped table or column comes back empty. */
export function* down() {
  const sql = yield* Db
  const statements = sql.onDialectOrElse({
    pg: () => ['ALTER TABLE "users" DROP COLUMN "roles"'],
    orElse: () => ['ALTER TABLE "users" DROP COLUMN "roles"'],
  })
  for (const statement of statements) yield* sql.unsafe(statement)
}
