# Data model

Article.author_id refers to one user. Article.tags follows article_tags to tags by a unique (article_id, tag_id) pair. Empty links produce an empty list. Page.articlesCount counts matching articles, not links.
