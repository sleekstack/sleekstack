# Data model

Article.id is a generated integer. Article.author_id references users. Article.created_at is ISO text. Article.slug is unique. Article.tags is a distinct set, possibly empty. Selection.order is asc or desc (default desc). Selection.limit is 1..100; Selection.offset is nonnegative.
