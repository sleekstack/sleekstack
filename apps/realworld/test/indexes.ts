import { Effect } from 'effect'
import { Db } from '../modules/shared/services/db'

/** Each table's index names in the connected database. */
export const indexNames = (table: string) =>
  Effect.flatMap(Db, (db) =>
    db.onDialectOrElse({
      pg: () => db<{ name: string }>`SELECT indexname AS name FROM pg_indexes
        WHERE schemaname = current_schema() AND tablename = ${table}`,
      // `c` is an index a statement created, not one a key or a UNIQUE column made.
      orElse: () => db<{ name: string }>`SELECT name FROM pragma_index_list(${table}) WHERE origin = 'c'`,
    }),
  ).pipe(Effect.map((rows) => rows.map(({ name }) => name)))
