import { Db } from '@sleekstack/db'

/** Foreign key indexes: written by `sleekstack make:migration` from the Models' changes. */
export default function* () {
  const sql = yield* Db
  const statements = sql.onDialectOrElse({
    pg: () => [
      'CREATE INDEX "follows_followed_id_idx" ON "follows" ("followed_id")',
      'CREATE INDEX "article_tags_tag_id_idx" ON "article_tags" ("tag_id")',
      'CREATE INDEX "favorites_article_id_idx" ON "favorites" ("article_id")',
      'CREATE INDEX "comments_article_id_idx" ON "comments" ("article_id")',
      'CREATE INDEX "comments_author_id_idx" ON "comments" ("author_id")',
      'CREATE INDEX "drafts_article_id_idx" ON "drafts" ("article_id")',
    ],
    orElse: () => [
      'CREATE INDEX "follows_followed_id_idx" ON "follows" ("followed_id")',
      'CREATE INDEX "article_tags_tag_id_idx" ON "article_tags" ("tag_id")',
      'CREATE INDEX "favorites_article_id_idx" ON "favorites" ("article_id")',
      'CREATE INDEX "comments_article_id_idx" ON "comments" ("article_id")',
      'CREATE INDEX "comments_author_id_idx" ON "comments" ("author_id")',
      'CREATE INDEX "drafts_article_id_idx" ON "drafts" ("article_id")',
    ],
  })
  for (const statement of statements) yield* sql.unsafe(statement)
}
