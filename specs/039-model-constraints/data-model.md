# Data model: Model constraints

## Model statics

| Static    | Shape                                                                                                               |
| --------- | ------------------------------------------------------------------------------------------------------------------- |
| `indexes` | `{ [name]: { fields: ReadonlyArray<Field \| readonly [Field, 'asc' \| 'desc']>, unique?: boolean } }`, default `{}` |
| `checks`  | `{ [name]: string }`, an SQL expression over column names, default `{}`                                             |

## Snapshot

`TableSnapshot` adds, only when non-empty:

- `indexes`: `{ [name]: { columns: ReadonlyArray<readonly [column, 'asc' | 'desc']>, unique?: true } }`, declared and foreign key indexes.
- `checks`: `{ [name]: string }`.

## Conduit

| Table          | Declared                                                                  | Foreign key indexes added by `0009`                 |
| -------------- | ------------------------------------------------------------------------- | --------------------------------------------------- |
| `articles`     | `articles_feed (created_at DESC, id DESC)`, `articles_author (author_id)` | none: `author_id` leads `articles_author`           |
| `follows`      | check `follows_check: follower_id <> followed_id`                         | `follows_followed_id_idx`                           |
| `article_tags` |                                                                           | `article_tags_tag_id_idx`                           |
| `favorites`    |                                                                           | `favorites_article_id_idx`                          |
| `comments`     |                                                                           | `comments_article_id_idx`, `comments_author_id_idx` |
| `drafts`       |                                                                           | `drafts_article_id_idx`                             |
