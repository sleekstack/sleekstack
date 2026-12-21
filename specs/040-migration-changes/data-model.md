# Data model: Migration changes

| Column                | Before                 | After                                                        |
| --------------------- | ---------------------- | ------------------------------------------------------------ |
| `articles.created_at` | `field.text()`: `TEXT` | `field.datetime()`: SQLite `TEXT`, Postgres `TIMESTAMPTZ(3)` |
| `articles.updated_at` | `field.text()`: `TEXT` | `field.datetime()`                                           |

Migration `0010_article_dates`: generated, with `down`. `effect_sql_migrations` keeps `migration_id`, `name` and `created_at`; rollback deletes the row of the rolled-back id.
