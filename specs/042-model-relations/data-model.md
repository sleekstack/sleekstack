# Data model: Model relations

| Model | Relation | Kind | Keys |
| --- | --- | --- | --- |
| `ArticleModel` | `author` | `one(UserModel)` | `articles.author_id` → `users.id` |
| `ArticleModel` | `tags` | `through(ArticleTagModel, TagModel)` | `article_tags.article_id`, `article_tags.tag_id` |

No table or Migration changes.
