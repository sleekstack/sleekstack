# Research: Model relations

## R1. Declaration

`Model<Self>()(table, fields, { relations: { author: one(() => UserModel, 'authorId'), comments: many(() => CommentModel, 'articleId'), tags: through(() => ArticleTagModel, 'articleId', 'tagId', () => TagModel) } })`. Targets are thunks, since two Models may point at each other. `one`, `many` and `through` live in `@sleekstack/model` and load no driver.

## R2. Loading

`load(rows, names)` runs, per name: `one`: the target's rows whose primary key is in the rows' foreign keys; `many`: the target's rows whose foreign key is in the rows' keys, ordered by the target key; `through`: the target rows joined to the join table where `from` is in the rows' keys, with `from` as an extra column. Each list goes through 041's `in` slicing. Each related row decodes into its Model. A result row keeps its prototype (computed getters survive) and gains the relation field.

## R3. Where Conduit changes

`selectArticles` keeps its filters, flags and counts and stops selecting author columns and the tag aggregate. `Articles` calls `load(rows, ['author', 'tags'])` after it, and serializes `row.author` and the tags' names. The statement count for a page goes from two to four and stays constant.
